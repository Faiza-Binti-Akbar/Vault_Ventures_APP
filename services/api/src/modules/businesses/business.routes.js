const { createHash, randomUUID } = require('node:crypto');
const router = require('express').Router();
const { participantAuth } = require('../auth/auth.controller');
const { operation } = require('./business.operation');
const { ApiError } = require('../../middleware/api-error');
const readiness = require('./readiness/repository');
const {demandColumns,demandValue}=require('./business.demand');
const { demandContext } = require('./business.demand-context');
const unlisted = require('./business.unlisted-skills');
const investment = require('./business.investment');

const basics = { businessName: 160, description: 5000, industry: 60, businessStage: 60, location: 160 };
const extensions = {
  microProposedTerms:'micro_proposed_terms',largeStandardProposedTerms:'large_standard_proposed_terms',
  declaredTeamSize: 'declared_team_size',
  industryDetail: 'industry_detail', stageDetail: 'stage_detail',
  problemStatement:'problem_statement',proposedSolution:'proposed_solution',targetCustomer:'target_customer',revenueMethod:'revenue_method',
  ...demandColumns,
  businessModelSummary: 'business_model_summary',
  marketCompetitionSummary: 'market_competition_summary',
  teamCapabilitySummary: 'team_capability_summary',
  tractionValidationSummary: 'traction_validation_summary',
  wizardResumeStep: 'wizard_resume_step',
  fundingTargetBdt: 'funding_target_bdt',
  fundingPurpose: 'funding_purpose',
  professionalRequirementsNote: 'professional_requirements_note',
};
const steps = new Set(['basics', 'business_model', 'market_competition', 'team_capability', 'funding_requirement', 'traction_validation', 'review']);
const fields = { ...basics, industryDetail:160,stageDetail:500,problemStatement:2000,proposedSolution:2000,targetCustomer:2000,revenueMethod:2000,businessModelSummary: 2000, marketCompetitionSummary: 2000,
  microProposedTerms:5000,largeStandardProposedTerms:5000,
  teamCapabilitySummary: 2000, tractionValidationSummary: 2000, wizardResumeStep: 24,
  fundingPurpose: 2000, professionalRequirementsNote: 2000 };
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const projection = `SELECT b.id AS internalId, b.public_id AS id, b.business_name AS businessName, b.description,
  i.value_code AS industry, i.label AS industryLabel, s.value_code AS businessStage,
  s.label AS stageLabel, b.location, b.status, b.revision, b.created_at AS createdAt,
  b.content_revision AS contentRevision, b.lifecycle_revision AS lifecycleRevision,
  b.updated_at AS updatedAt, ((SELECT COUNT(*) FROM business_required_skills rs WHERE rs.business_id = b.id) + (SELECT COUNT(*) FROM business_unlisted_skills us WHERE us.business_id=b.id)) AS requiredSkillCount,
  ${Object.entries(extensions).map(([api, column]) => `${api === 'declaredTeamSize' ? `CAST(b.${column} AS CHAR)` : `b.${column}`} AS ${api}`).join(', ')}
  FROM businesses b
  LEFT JOIN reference_list_entries i ON i.id = b.industry_entry_id
  LEFT JOIN reference_list_entries s ON s.id = b.stage_entry_id
  WHERE b.owner_account_role_id = ?`;

function invalid(field, message) {
  return new ApiError(400, 'VALIDATION_FAILED', message, [{ field, message }]);
}

function fundingAmount(value) {
  if (value === null || (typeof value === 'string' && !value.trim())) return null;
  if (typeof value !== 'string' || !/^\d{1,16}(?:\.\d{1,2})?$/.test(value.trim())) {
    throw invalid('fundingTargetBdt', 'Use up to 16 whole digits and 2 decimal places in BDT.');
  }
  const [whole, decimals = ''] = value.trim().split('.');
  return `${whole.replace(/^0+(?=\d)/, '')}.${decimals.padEnd(2, '0')}`;
}

function skillCodes(value) {
  if (!Array.isArray(value) || value.length > 50
      || value.some((code) => typeof code !== 'string' || !code || code.length > 60)
      || new Set(value).size !== value.length) {
    throw invalid('requiredSkillCodes', 'Select up to 50 distinct skills from the catalogue.');
  }
  return [...value].sort();
}

function input(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw invalid('body', 'Send a JSON object.');
  const result = {};
  for (const key of Object.keys(body).sort()) {
    const value = body[key];
    if(key==='acceptedInvestmentTypes'){result[key]=investment.normalize(value);continue;}
    if (key === 'declaredTeamSize') {
      if (value === null || (typeof value === 'string' && !value.trim())) result[key] = null;
      else if (typeof value !== 'string' || !/^\d{1,10}$/.test(value.trim()) || BigInt(value.trim()) > 4294967295n) throw invalid(key, 'Enter a whole headcount, or leave it blank.');
      else result[key] = BigInt(value.trim()).toString();
      continue;
    }
    if (key === 'unlistedRequiredSkills') { result[key] = unlisted.normalize(value); continue; }
    if(Object.hasOwn(demandColumns,key)){result[key]=demandValue(key,value);continue;}
    if (key === 'fundingTargetBdt') {
      result[key] = fundingAmount(value);
      continue;
    }
    if (key === 'requiredSkillCodes') {
      result[key] = skillCodes(value);
      continue;
    }
    if (!Object.hasOwn(fields, key)) throw invalid(key, 'This field cannot be changed.');
    if (key === 'wizardResumeStep' && value !== null && !steps.has(value)) {
      throw invalid(key, 'Choose a supported draft step.');
    }
    if (value !== null && (typeof value !== 'string' || [...value.trim()].length > fields[key])) {
      throw invalid(key, `Use at most ${fields[key]} characters.`);
    }
    result[key] = value?.trim() || null;
  }
  return result;
}

function withProgress(row) {
  const { internalId, ...publicFields } = row;
  return { ...publicFields, populatedGroups: [
    Object.keys(basics).some((field) => row[field]) && 'basics',
    (row.businessModelSummary || row.problemStatement || row.proposedSolution || row.targetCustomer || row.revenueMethod) && 'business_model',
    (row.marketCompetitionSummary || row.riskLevel) && 'market_competition',
    (row.teamCapabilitySummary || row.expectedInvolvement || row.declaredTeamSize !== null) && 'team_capability',
    (row.requiredSkillCount > 0 || row.professionalRequirementsNote || row.requiredExperienceLevel || row.requiredAvailability || row.compensationPreference) && 'professional_requirements',
    (row.fundingTargetBdt !== null || row.fundingPurpose) && 'funding_requirement',
    row.tractionValidationSummary && 'traction_validation',
  ].filter(Boolean) };
}

function listItem(row) {
  const item = withProgress(row);
  for (const field of Object.keys(extensions)) {
    if (field !== 'wizardResumeStep' && field !== 'fundingTargetBdt') delete item[field];
  }
  return item;
}

router.use(participantAuth);
async function findBusiness(db, owner, id, lock = false) {
  if (!uuid.test(id)) throw invalid('businessId', 'Invalid Business identifier.');
  const [[row]] = await db.execute(projection + ' AND b.public_id = ?' + (lock ? ' FOR UPDATE' : ''), [owner, id]);
  if (!row) throw new ApiError(404, 'NOT_FOUND', 'Business not found.');
  return row;
}

async function read(db, owner, id) {
  const row = await findBusiness(db, owner, id);
  const [skills] = await db.execute(`SELECT e.value_code AS code, e.label, e.is_active AS active
    FROM business_required_skills rs JOIN reference_list_entries e ON e.id = rs.skill_entry_id
    WHERE rs.business_id = ? AND e.list_code = 'skill' ORDER BY e.sort_order, e.value_code`, [row.internalId]);
  const [summary] = await readiness.summaries(db, [row]);
  const unlistedRequiredSkills = await unlisted.read(db, row.internalId);
  return { ...withProgress(row), acceptedInvestmentTypes:await investment.read(db,row.internalId), unlistedRequiredSkills, demandContext: { ...demandContext(row, skills), unlistedSkills: unlistedRequiredSkills }, readiness: summary, requiredSkills: skills.map((skill) => ({ ...skill, active: Boolean(skill.active) })) };
}

async function replaceSkills(db, businessId, codes) {
  if (codes === undefined) return;
  const ids = [];
  for (const code of codes) {
    const [[entry]] = await db.execute(`SELECT e.id, e.value_code, e.is_active, rs.business_id AS retained
      FROM reference_list_entries e LEFT JOIN business_required_skills rs
        ON rs.skill_entry_id = e.id AND rs.business_id = ?
      WHERE e.list_code = 'skill' AND e.value_code = ?`, [businessId, code]);
    if (!entry || entry.value_code !== code || (!entry.is_active && !entry.retained)) {
      throw invalid('requiredSkillCodes', 'Choose available catalogue skills. Previously saved inactive skills may be kept or removed.');
    }
    ids.push(entry.id);
  }
  await db.execute('DELETE FROM business_required_skills WHERE business_id = ?', [businessId]);
  if (ids.length) {
    await db.query('INSERT INTO business_required_skills (business_id, skill_entry_id) VALUES ?', [ids.map((id) => [businessId, id])]);
  }
}

async function catalog(db, list, value) {
  if (value == null) return null;
  const [[entry]] = await db.execute(
    'SELECT id FROM reference_list_entries WHERE list_code = ? AND value_code = ? AND is_active = 1', [list, value],
  );
  if (!entry) throw invalid(list === 'industry' ? 'industry' : 'businessStage', 'Choose an available catalogue value.');
  return entry.id;
}

router.post('/', operation(async (req, db, owner) => {
  const key = req.get('Idempotency-Key');
  if (!key || !/^[a-zA-Z0-9_-]{1,128}$/.test(key)) throw invalid('Idempotency-Key', 'Provide a valid operation key.');
  const values = input(req.body);
  const normalized = Object.fromEntries(Object.keys(basics).map((field) => [field, values[field] ?? null]));
  for (const field of Object.keys(extensions)) {
    if (values[field] != null) normalized[field] = values[field];
  }
  if (values.requiredSkillCodes?.length) normalized.requiredSkillCodes = values.requiredSkillCodes;
  if (values.unlistedRequiredSkills?.length) normalized.unlistedRequiredSkills = values.unlistedRequiredSkills;
  if(values.acceptedInvestmentTypes?.length) normalized.acceptedInvestmentTypes=values.acceptedInvestmentTypes;
  investment.validate(values.acceptedInvestmentTypes??[],values);
  const hash = createHash('sha256').update(JSON.stringify(normalized)).digest('hex');
  const [[previous]] = await db.execute(
    'SELECT public_id, operation_hash FROM businesses WHERE owner_account_role_id = ? AND operation_key = ?', [owner, key],
  );
  if (previous) {
    if (previous.operation_hash !== hash) throw new ApiError(409, 'IDEMPOTENCY_CONFLICT', 'This operation key already saved a different draft.');
    return { data: await read(db, owner, previous.public_id) };
  }
  const id = randomUUID();
  const [insert] = await db.execute(`INSERT INTO businesses
    (public_id, owner_account_role_id, operation_key, operation_hash, business_name, description,
      industry_entry_id, stage_entry_id, location, ${Object.values(extensions).join(', ')})
    VALUES (${Array(9 + Object.keys(extensions).length).fill('?').join(', ')})`, [
    id, owner, key, hash, normalized.businessName, normalized.description,
    await catalog(db, 'industry', normalized.industry), await catalog(db, 'business_stage', normalized.businessStage), normalized.location,
    ...Object.keys(extensions).map((field) => normalized[field] ?? null),
  ]);
  await replaceSkills(db, insert.insertId, values.requiredSkillCodes);
  await unlisted.replace(db, insert.insertId, values.unlistedRequiredSkills);
  await unlisted.assertTotal(db, insert.insertId);
  await investment.replace(db,insert.insertId,values.acceptedInvestmentTypes);
  return { status: 201, data: await read(db, owner, id) };
}));

const businessFiles = require('./business.files');
businessFiles.mount(router, operation, findBusiness);
require('./readiness/routes').mount(router, operation, findBusiness);
require('./lifecycle/routes').mount(router, operation, findBusiness);
require('./analysis/sources').mount(router,operation,findBusiness);

async function listWithReadiness(db, req, rows) {
  const summaries = await readiness.summaries(db, rows);
  return businessFiles.addLogos(db, req, rows.map((row, index) => ({ ...listItem(row), readiness: summaries[index] })));
}

router.get('/', operation(async (req, db, owner) => {
  const { cursor, limit: pageSize = '20' } = req.query;
  if (typeof pageSize !== 'string' || !/^(?:[1-9]|[1-4][0-9]|50)$/.test(pageSize)
      || (cursor !== undefined && (typeof cursor !== 'string' || !uuid.test(cursor)))) {
    throw invalid('page', 'Provide a valid cursor and a page size from 1 through 50.');
  }
  const limit = Number(pageSize);
  const params = [owner];
  let query = projection;
  if (cursor) {
    const anchor = await findBusiness(db, owner, cursor);
    query += ' AND (b.created_at < ? OR (b.created_at = ? AND b.public_id < ?))';
    params.push(anchor.createdAt, anchor.createdAt, anchor.id);
  }
  const [rows] = await db.query(query + ' ORDER BY b.created_at DESC, b.public_id DESC LIMIT ?', [...params, limit + 1]);
  const data = await listWithReadiness(db, req, rows.slice(0, limit));
  return { data, page: { cursor: cursor ?? null, nextCursor: rows.length > limit ? data.at(-1).id : null, limit } };
}));

router.get('/summary', operation(async (_req, db, owner) => {
  const [[counts]] = await db.execute(`SELECT COUNT(*) AS totalBusinesses,
    COUNT(CASE WHEN status = 'draft' THEN 1 END) AS draftBusinesses,
    COUNT(CASE WHEN status = 'pending_review' THEN 1 END) AS pendingBusinesses,
    COUNT(CASE WHEN status = 'published' THEN 1 END) AS publishedBusinesses
    FROM businesses WHERE owner_account_role_id = ?`, [owner]);
  const [preview] = await db.query(projection + ' ORDER BY b.updated_at DESC, b.id DESC LIMIT 3', [owner]);
  return { data: { ...counts, preview: await listWithReadiness(db, _req, preview) } };
}));

router.get('/:businessId', operation(async (req, db, owner) => ({ data: await read(db, owner, req.params.businessId) })));

router.patch('/:businessId', operation(async (req, db, owner) => {
  const current = await findBusiness(db, owner, req.params.businessId, true);
  const match = req.get('If-Match');
  if (!/^"[1-9][0-9]*"$/.test(match ?? '')) throw invalid('If-Match', 'Provide the quoted draft revision.');
  if (match !== `"${current.revision}"`) throw new ApiError(409, 'STALE_VERSION', 'This draft changed. Reload it before saving.');
  const values = input(req.body);
  const savedModes=await investment.read(db,current.internalId);
  investment.validate(values.acceptedInvestmentTypes??savedModes,{...current,...values});
  const modesChanged=values.acceptedInvestmentTypes!==undefined&&JSON.stringify(values.acceptedInvestmentTypes)!==JSON.stringify(savedModes);
  const semantic = Object.entries(values).some(([field,value]) => !['wizardResumeStep','requiredSkillCodes','unlistedRequiredSkills','acceptedInvestmentTypes'].includes(field) && value !== current[field]);
  const [savedSkills] = await db.execute(`SELECT e.value_code FROM business_required_skills r JOIN reference_list_entries e ON e.id=r.skill_entry_id WHERE r.business_id=? ORDER BY e.value_code`,[current.internalId]);
  const skillsChanged = values.requiredSkillCodes !== undefined && JSON.stringify(values.requiredSkillCodes) !== JSON.stringify(savedSkills.map(row=>row.value_code));
  const unlistedChanged = values.unlistedRequiredSkills !== undefined && JSON.stringify(values.unlistedRequiredSkills) !== JSON.stringify(await unlisted.read(db,current.internalId));
  const contentChanged = semantic || skillsChanged || unlistedChanged || modesChanged;
  if(contentChanged && ['pending_review','published'].includes(current.status)) throw new ApiError(409,'LIFECYCLE_LOCKED','Withdraw or unpublish before editing Business content.');
  const columns = { businessName: 'business_name', description: 'description', industry: 'industry_entry_id',
    businessStage: 'stage_entry_id', location: 'location', ...extensions };
  const assignments = [];
  const params = [];
  for (const [field, value] of Object.entries(values)) {
    if (field === 'requiredSkillCodes' || field === 'unlistedRequiredSkills' || field === 'acceptedInvestmentTypes') continue;
    assignments.push(`${columns[field]} = ?`);
    params.push(field === 'industry' ? await catalog(db, 'industry', value)
      : field === 'businessStage' ? await catalog(db, 'business_stage', value) : value);
  }
  if (assignments.length || values.requiredSkillCodes !== undefined || values.unlistedRequiredSkills !== undefined || values.acceptedInvestmentTypes !== undefined) {
    assignments.push('revision = revision + 1');
    if(contentChanged) assignments.push('content_revision = content_revision + 1');
    if(contentChanged && ['approved','unpublished','rejected'].includes(current.status)) {
      assignments.push("status = 'draft'",'lifecycle_revision = lifecycle_revision + 1');
      await db.execute(`INSERT INTO business_status_events(public_id,business_id,actor_account_role_id,operation_key,request_hash,previous_status,new_status,event_type,content_revision,lifecycle_revision) VALUES(?,?,?,?,?,?,'draft','content_edit',?,?)`,[randomUUID(),current.internalId,owner,randomUUID(),createHash('sha256').update(JSON.stringify(values)).digest('hex'),current.status,current.contentRevision+1,current.lifecycleRevision+1]);
    }
    await db.execute(`UPDATE businesses SET ${assignments.join(', ')}
      WHERE owner_account_role_id = ? AND public_id = ?`, [...params, owner, current.id]);
    await replaceSkills(db, current.internalId, values.requiredSkillCodes);
    await unlisted.replace(db, current.internalId, values.unlistedRequiredSkills);
    await unlisted.assertTotal(db, current.internalId);
    await investment.replace(db,current.internalId,values.acceptedInvestmentTypes);
  }
  return { data: await read(db, owner, current.id) };
}));

module.exports = router;
