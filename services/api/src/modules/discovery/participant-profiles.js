const { createHash, createHmac, timingSafeEqual } = require('node:crypto');
const express = require('express');
const { ApiError } = require('../../middleware/api-error');
const { participantAuth } = require('../auth/auth.controller');
const { accountRoles, resolveRole } = require('../profiles/profile.roles');
const { currentBusinessConsent } = require('../matching/routes');
const { PROJECTION_VERSION } = require('../matching/projection');
const { consentState, DISCOVERY_PURPOSE } = require('./participant-consent');

const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const DEFAULT_LIMIT = 10;
const MAX_LIMIT = 20;
const MAX_QUERY = 100;

function invalid(message, field = 'query') {
  throw new ApiError(400, 'VALIDATION_FAILED', message, [{ field, message }]);
}

function testFixturesEnabled() {
  return process.env.NODE_ENV === 'test' && process.env.MATCHING_TEST_FIXTURES === 'true' &&
    /^vault_matching_qa_[a-f0-9]{12}$/.test(process.env.DB_NAME ?? '');
}

function cursorSecret() {
  const secret = process.env.JWT_ACCESS_SECRET;
  return typeof secret === 'string' && secret.length >= 32 ? secret : null;
}

function filterFingerprint(filters) {
  return createHash('sha256').update(JSON.stringify(filters)).digest('hex');
}

function encodeCursor(payload, secret) {
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const signature = createHmac('sha256', secret).update(body).digest('base64url');
  return `${body}.${signature}`;
}

function decodeCursor(value, secret, expected) {
  if (typeof value !== 'string' || value.length > 2048 || !/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(value)) invalid('Invalid or expired cursor.', 'cursor');
  const [body, signature] = value.split('.');
  let payload;
  let supplied;
  try {
    payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    supplied = Buffer.from(signature, 'base64url');
  } catch { invalid('Invalid or expired cursor.', 'cursor'); }
  const actual = createHmac('sha256', secret).update(body).digest();
  if (supplied.length !== actual.length || !timingSafeEqual(supplied, actual) ||
      payload?.v !== 1 || payload.scope !== expected.scope || payload.filters !== expected.filters ||
      payload.epoch !== expected.epoch || typeof payload.name !== 'string' || !UUID.test(payload.accountPublicId ?? '')) {
    invalid('Invalid or expired cursor.', 'cursor');
  }
  return payload;
}

function parseQuery(query) {
  const allowed = ['businessId', 'role', 'q', 'industry', 'skill', 'cursor', 'limit'];
  for (const [key, value] of Object.entries(query)) if (!allowed.includes(key) || typeof value !== 'string') invalid('Unsupported or repeated participant discovery parameter.', key);
  if (!UUID.test(query.businessId ?? '')) invalid('Select an eligible Business.', 'businessId');
  if (!['investor', 'professional'].includes(query.role)) invalid('Choose Investor or Skilled Professional discovery.', 'role');
  const q = (query.q ?? '').normalize('NFKC').trim();
  if ([...q].length > MAX_QUERY) invalid(`Search text must be at most ${MAX_QUERY} characters.`, 'q');
  const industry = (query.industry ?? '').normalize('NFKC').trim().toLocaleLowerCase('en-US');
  const skill = (query.skill ?? '').normalize('NFKC').trim().toLocaleLowerCase('en-US');
  if ([...industry].length > 60) invalid('Industry filter is too long.', 'industry');
  if (query.role === 'investor' && skill) invalid('Skill filters apply only to Skilled Professionals.', 'skill');
  if ([...skill].length > 60) invalid('Skill filter is too long.', 'skill');
  const limitText = query.limit ?? String(DEFAULT_LIMIT);
  if (!/^(?:[1-9]|1\d|20)$/.test(limitText)) invalid(`Page size must be between 1 and ${MAX_LIMIT}.`, 'limit');
  return { businessId: query.businessId, role: query.role, q, industry, skill, limit: Number(limitText), cursor: query.cursor };
}

async function actorFor(db, req) {
  const accountId = req.auth?.participant?.account_db_id;
  if (!Number.isSafeInteger(accountId) || accountId < 1) throw new ApiError(401, 'UNAUTHENTICATED', 'Participant session required.');
  const [role] = resolveRole(await accountRoles(db, accountId));
  if (!role || role.role_code !== 'founder') throw new ApiError(403, 'FORBIDDEN', 'Founder discovery is unavailable for this workspace.');
  const [[account]] = await db.execute('SELECT public_id,status FROM accounts WHERE id=? LIMIT 1', [accountId]);
  if (account?.status !== 'active') throw new ApiError(403, 'ACCOUNT_SUSPENDED', 'Account is unavailable.');
  return { accountId, roleId: role.id, role: role.role_code, publicId: account.public_id };
}

async function eligibleBusiness(db, actor, businessId) {
  const [[business]] = await db.execute(`SELECT b.id,b.public_id AS publicId,b.content_revision AS contentRevision,
      b.lifecycle_revision AS lifecycleRevision,s.id AS submissionId,s.content_revision AS submissionRevision,
      projection.id AS projectionId,event.id AS publicationEventId
    FROM businesses b JOIN account_roles owner_role ON owner_role.id=b.owner_account_role_id
    JOIN accounts owner ON owner.id=owner_role.account_id
    JOIN business_submissions s ON s.business_id=b.id AND s.id=(SELECT MAX(x.id) FROM business_submissions x WHERE x.business_id=b.id)
    JOIN business_matching_projections projection ON projection.business_id=b.id AND projection.submission_id=s.id
      AND projection.content_revision=b.content_revision AND projection.lifecycle_revision=b.lifecycle_revision
      AND projection.projection_version=?
    JOIN business_status_events event ON event.business_id=b.id AND event.submission_id=s.id
      AND event.public_id COLLATE utf8mb4_unicode_ci=projection.published_event_public_id AND event.event_type='publish'
      AND event.new_status='published' AND event.actor_account_role_id=b.owner_account_role_id
      AND event.content_revision=b.content_revision AND event.lifecycle_revision=b.lifecycle_revision
    WHERE b.public_id=? AND owner_role.account_id=? AND owner_role.id=? AND owner_role.role_code='founder'
      AND owner_role.removed_at IS NULL AND owner.status='active' AND b.status='published' AND s.status='approved'
      AND s.projection_version='business-teaser-v1' AND s.content_revision=b.content_revision LIMIT 1`,
  [PROJECTION_VERSION,businessId,actor.accountId,actor.roleId]);
  return business ? { ...business, available: true, granted: true } : null;
}

async function consentEpoch(db) {
  const [[row]] = await db.execute('SELECT COALESCE(MAX(id),0) AS epoch FROM participant_discoverability_consent_events');
  return Number(row.epoch);
}

function baseQuery(role) {
  const profileTable = role === 'investor' ? 'investor_profiles' : 'professional_profiles';
  const headlineExpr = role === 'investor' ? 'p.headline' : 'p.professional_title';
  return { profileTable, headlineExpr };
}

function candidateConditions(filters, viewerAccountId) {
  const { role, q, industry, skill } = filters;
  const profile = baseQuery(role);
  const clauses = [
    'ar.role_code=?', 'ar.removed_at IS NULL', "a.status='active'", 'a.id<>?',
    'EXISTS (SELECT 1 FROM participant_discoverability_consent_events dc WHERE dc.account_role_id=ar.id AND dc.role_code=ar.role_code AND dc.purpose_code=? AND dc.disclosure_version=? AND dc.event_type=\'grant\' AND dc.id=(SELECT MAX(last_dc.id) FROM participant_discoverability_consent_events last_dc WHERE last_dc.account_role_id=dc.account_role_id AND last_dc.purpose_code=dc.purpose_code))',
  ];
  const params = [role, viewerAccountId, DISCOVERY_PURPOSE, require('./participant-consent').DISCLOSURE_VERSION];
  if (q) {
    clauses.push(`(INSTR(LOWER(COALESCE(a.display_name,'')),?)>0 OR INSTR(LOWER(COALESCE(${profile.headlineExpr},'')),?)>0 OR INSTR(LOWER(COALESCE(p.bio,'')),?)>0 OR EXISTS (${role === 'investor'
      ? "SELECT 1 FROM investor_preference_industries pi JOIN reference_list_entries e ON e.id=pi.industry_entry_id WHERE pi.investor_profile_id=p.id AND (INSTR(LOWER(e.label),?)>0 OR INSTR(LOWER(e.value_code),?)>0)"
      : "SELECT 1 FROM professional_skills ps JOIN reference_list_entries e ON e.id=ps.skill_entry_id WHERE ps.professional_profile_id=p.id AND (INSTR(LOWER(e.label),?)>0 OR INSTR(LOWER(e.value_code),?)>0) UNION ALL SELECT 1 FROM professional_experiences x JOIN reference_list_entries ei ON ei.id=x.industry_entry_id WHERE x.professional_profile_id=p.id AND (INSTR(LOWER(ei.label),?)>0 OR INSTR(LOWER(ei.value_code),?)>0)"}))`);
    const term = q.toLocaleLowerCase('en-US');
    params.push(term, term, term, term, term, ...(role === 'professional' ? [term,term] : []));
  }
  if (industry) {
    clauses.push(role === 'investor'
      ? 'EXISTS (SELECT 1 FROM investor_preference_industries pi JOIN reference_list_entries e ON e.id=pi.industry_entry_id WHERE pi.investor_profile_id=p.id AND e.value_code=?)'
      : 'EXISTS (SELECT 1 FROM professional_experiences x JOIN reference_list_entries e ON e.id=x.industry_entry_id WHERE x.professional_profile_id=p.id AND e.value_code=?)');
    params.push(industry);
  }
  if (skill) {
    clauses.push('EXISTS (SELECT 1 FROM professional_skills ps JOIN reference_list_entries e ON e.id=ps.skill_entry_id WHERE ps.professional_profile_id=p.id AND e.value_code=?)');
    params.push(skill);
  }
  return { clauses, params };
}

async function loadPublicProfiles(db, rows, role) {
  if (!rows.length) return [];
  const roleIds = rows.map(row => row.accountRoleId);
  const marks = roleIds.map(() => '?').join(',');
  const tags = new Map(roleIds.map(id => [Number(id), { industries: [], skills: [] }]));
  const byProfile = new Map(rows.map(row => [Number(row.profileId), Number(row.accountRoleId)]));
  if (role === 'investor') {
    const [items] = await db.execute(`SELECT pi.investor_profile_id AS profileId,e.value_code AS code,e.label
      FROM investor_preference_industries pi JOIN reference_list_entries e ON e.id=pi.industry_entry_id
      WHERE pi.investor_profile_id IN (${marks}) ORDER BY e.sort_order,e.label`, roleIds);
    for (const item of items) tags.get(byProfile.get(Number(item.profileId)))?.industries.push({ code: item.code, label: item.label });
  } else {
    const [items] = await db.execute(`SELECT ps.professional_profile_id AS profileId,e.value_code AS code,e.label
      FROM professional_skills ps JOIN reference_list_entries e ON e.id=ps.skill_entry_id AND e.list_code='skill'
      WHERE ps.professional_profile_id IN (${marks}) ORDER BY e.sort_order,e.label`, rows.map(row => row.profileId));
    for (const item of items) tags.get(byProfile.get(Number(item.profileId)))?.skills.push({ code: item.code, label: item.label });
    const [industries] = await db.execute(`SELECT DISTINCT x.professional_profile_id AS profileId,e.value_code AS code,e.label
      FROM professional_experiences x JOIN reference_list_entries e ON e.id=x.industry_entry_id AND e.list_code='industry'
      WHERE x.professional_profile_id IN (${marks}) ORDER BY e.sort_order,e.label`, rows.map(row => row.profileId));
    for (const item of industries) tags.get(byProfile.get(Number(item.profileId)))?.industries.push({ code: item.code, label: item.label });
  }
  return rows.map(row => ({ accountId: row.accountPublicId, role, displayName: row.displayName ?? null,
    headline: row.headline ?? null, bio: row.bio ?? null, industries: tags.get(Number(row.accountRoleId))?.industries ?? [],
    ...(role === 'professional' ? { skills: tags.get(Number(row.accountRoleId))?.skills ?? [] } : {}) }));
}

async function getRows(db, filters, viewerAccountId, cursorPayload) {
  const { clauses, params } = candidateConditions(filters, viewerAccountId);
  const { headlineExpr } = baseQuery(filters.role);
  const nameExpr = "LOWER(COALESCE(a.display_name,''))";
  if (cursorPayload) {
    clauses.push(`(${nameExpr}>? OR (${nameExpr}=? AND a.public_id>?))`);
    params.push(cursorPayload.name, cursorPayload.name, cursorPayload.accountPublicId);
  }
  const [rows] = await db.execute(`SELECT a.public_id AS accountPublicId,a.display_name AS displayName,${nameExpr} AS sortName,${headlineExpr} AS headline,
      p.bio,ar.id AS accountRoleId,p.id AS profileId
    FROM accounts a JOIN account_roles ar ON ar.account_id=a.id
    JOIN ${baseQuery(filters.role).profileTable} p ON p.account_role_id=ar.id
    WHERE ${clauses.join(' AND ')} ORDER BY ${nameExpr},a.public_id LIMIT ?`, [...params, filters.limit + 1]);
  return rows;
}

function createParticipantDiscoveryRouter({ db, authenticate = participantAuth } = {}) {
  const database = db ?? { execute: (...args) => require('../../config/database').execute(...args) };
  const router = express.Router();
  router.use(authenticate);
  router.use((_req,res,next) => { res.set('Cache-Control','private, no-store'); next(); });

  router.get('/participants', async (req,res,next) => {
    try {
      const filters = parseQuery(req.query);
      const actor = await actorFor(database,req);
      if (!testFixturesEnabled() || process.env.NODE_ENV === 'production') return res.status(200).json({ data:{status:'locked',reason:'ADMIN_PUBLICATION_INTEGRATION_REQUIRED',items:[],nextCursor:null},meta:{requestId:req.requestId} });
      const business = await eligibleBusiness(database,actor,filters.businessId);
      if (!business) return res.status(200).json({ data:{status:'locked',reason:'BUSINESS_NOT_ELIGIBLE',items:[],nextCursor:null},meta:{requestId:req.requestId} });
      const secret = cursorSecret();
      if (!secret) throw new ApiError(503,'DISCOVERY_UNAVAILABLE','Participant discovery is temporarily unavailable.');
      const epoch = await consentEpoch(database);
      const scope = `${actor.accountId}:${actor.roleId}:${filters.businessId}:${filters.role}`;
      const fingerprint = filterFingerprint([filters.businessId,filters.role,filters.q,filters.industry,filters.skill,filters.limit]);
      const cursor = filters.cursor ? decodeCursor(filters.cursor,secret,{scope,filters:fingerprint,epoch}) : null;
      const rows = await getRows(database,filters,actor.accountId,cursor);
      const selected = rows.slice(0,filters.limit);
      const hasMore = rows.length > filters.limit;
      const items = await loadPublicProfiles(database,selected,filters.role);
      if (await consentEpoch(database)!==epoch || !(await eligibleBusiness(database,actor,filters.businessId))) throw new ApiError(409,'DISCOVERY_SCOPE_CHANGED','Discovery eligibility changed. Reload results.');
      const last = selected.at(-1);
      const nextCursor = hasMore && last ? encodeCursor({v:1,scope,filters:fingerprint,epoch,
        name:last.sortName,accountPublicId:last.accountPublicId},secret) : null;
      return res.status(200).json({data:{status:'ready',role:filters.role,items,nextCursor},meta:{requestId:req.requestId}});
    } catch(error) { next(error); }
  });

  router.get('/participants/:role/:accountPublicId', async (req,res,next) => {
    try {
      if (Object.keys(req.query).sort().join(',')!=='businessId' || !UUID.test(req.query.businessId ?? '') ||
          !['investor','professional'].includes(req.params.role) || !UUID.test(req.params.accountPublicId)) throw new ApiError(404,'NOT_FOUND','Participant not found.');
      const actor=await actorFor(database,req);
      if (!testFixturesEnabled() || process.env.NODE_ENV==='production') throw new ApiError(404,'NOT_FOUND','Participant not found.');
      if (!(await eligibleBusiness(database,actor,req.query.businessId))) throw new ApiError(404,'NOT_FOUND','Participant not found.');
      const epoch=await consentEpoch(database);
      const {clauses,params}=candidateConditions({role:req.params.role,q:'',industry:'',skill:''},actor.accountId);
      clauses.push('a.public_id=?'); params.push(req.params.accountPublicId);
      const {headlineExpr}=baseQuery(req.params.role);
      const [rows]=await database.execute(`SELECT a.public_id AS accountPublicId,a.display_name AS displayName,LOWER(COALESCE(a.display_name,'')) AS sortName,${headlineExpr} AS headline,
          p.bio,ar.id AS accountRoleId,p.id AS profileId
        FROM accounts a JOIN account_roles ar ON ar.account_id=a.id
        JOIN ${baseQuery(req.params.role).profileTable} p ON p.account_role_id=ar.id
        WHERE ${clauses.join(' AND ')} LIMIT 1`,params);
      if(!rows.length) throw new ApiError(404,'NOT_FOUND','Participant not found.');
      const [profile]=await loadPublicProfiles(database,rows,req.params.role);
      if(await consentEpoch(database)!==epoch || !(await eligibleBusiness(database,actor,req.query.businessId))) throw new ApiError(404,'NOT_FOUND','Participant not found.');
      return res.status(200).json({data:profile,meta:{requestId:req.requestId}});
    } catch(error) { next(error); }
  });
  return router;
}

module.exports={createParticipantDiscoveryRouter,parseQuery,decodeCursor,encodeCursor,filterFingerprint,candidateConditions,loadPublicProfiles,testFixturesEnabled,actorFor,baseQuery,eligibleBusiness};
