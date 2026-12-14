const { createHash, createHmac, randomUUID, timingSafeEqual } = require('node:crypto');
const express = require('express');
const { ApiError } = require('../../middleware/api-error');
const { participantAuth } = require('../auth/auth.controller');
const { accountRoles, resolveRole } = require('../profiles/profile.roles');
const { snapshotFromRow } = require('../discovery/businesses');
const { FORMULA_VERSION, MIN_COMPLETENESS, rank, scoreInvestor, scoreProfessional } = require('./engine');
const { MIGRATION_VERSION, PROJECTION_VERSION, parseAndVerify } = require('./projection');
const { consentState, DISCOVERY_PURPOSE, MATCH_CANDIDATE_PURPOSE, MATCH_CANDIDATE_VERSION } = require('../discovery/participant-consent');

const DISCLOSURE_VERSION = 'matching-disclosure-v1';
const PROFILE_DISCLOSURES = {
  investor: 'Matching uses your selected industries, Business stage and risk preferences, location preference, and structured involvement preference. Available capital, minimums, maximums, investor type, and investment mode are not used. Compatibility, completeness, ranking, and broad factor explanations can reveal aspects of these preferences even when raw values are hidden. Consent is versioned and may be withdrawn at any time.',
  professional: 'Matching uses your selected catalogue skills, industries explicitly declared on experience records, professional experience level, availability commitment and weekly hours, profile location, and compensation model. Skill proficiency, compensation amounts, and available-from dates are not used. Compatibility, completeness, ranking, and broad factor explanations can reveal aspects of these preferences even when raw values are hidden. Consent is versioned and may be withdrawn at any time.',
};
const BUSINESS_DISCLOSURES = {
  business_investor: 'For Investor recommendations, this published Business revision contributes industry, stage, location, risk category, and expected involvement. Funding targets, private investment terms, documents, Readiness, and unpublished draft data are not used. Compatibility, completeness, ranking, and broad factor explanations may reveal aspects of these fields even though raw matching inputs are hidden. This Business-specific consent is revision-bound and can be withdrawn.',
  business_professional: 'For Skilled Professional recommendations, this published Business revision contributes industry, required skill categories (including unresolved requirements as unknown evidence), required experience level, availability commitment, location, and compensation model. Funding targets, private investment terms, documents, Readiness, and unpublished draft data are not used. Compatibility, completeness, ranking, and broad factor explanations may reveal aspects of these fields even though raw matching inputs are hidden. This Business-specific consent is revision-bound and can be withdrawn.',
};
const MAX_CANDIDATES = 500;
const DISCOVERABILITY_MIGRATION = '20261214130000_participant_discovery_bookmarks';
const DEFAULT_LIMIT = 10;
const MAX_LIMIT = 20;
const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const PURPOSE_BY_ROLE = { investor: 'profile_investor', professional: 'profile_professional' };
const BUSINESS_PURPOSE = { investor: 'business_investor', professional: 'business_professional' };
const FACTOR_LABELS = {
  industry: 'Industry', fundingFeasibility: 'Funding feasibility', businessStage: 'Business stage', risk: 'Risk',
  location: 'Location', involvement: 'Involvement', skills: 'Required skills', industryExperience: 'Industry experience',
  experienceLevel: 'Experience level', availability: 'Availability', compensation: 'Compensation model',
};
const LOCKED_REASON = 'ADMIN_PUBLICATION_INTEGRATION_REQUIRED';

function invalid(message, field = 'query') {
  throw new ApiError(400, 'VALIDATION_FAILED', message, [{ field, message }]);
}

function fixtureIntegrationEnabled() {
  return process.env.NODE_ENV === 'test' && process.env.MATCHING_TEST_FIXTURES === 'true' &&
    /^vault_matching_qa_[a-f0-9]{12}$/.test(process.env.DB_NAME ?? '');
}

function cursorKey() {
  const value = process.env.JWT_ACCESS_SECRET;
  return typeof value === 'string' && value.length >= 32 ? value : null;
}

function encodeCursor(payload, secret) {
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const signature = createHmac('sha256', secret).update(body).digest('base64url');
  return `${body}.${signature}`;
}

function decodeCursor(value, secret, scope) {
  if (typeof value !== 'string' || value.length > 2048 || !/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(value)) invalid('Invalid or expired cursor.', 'cursor');
  const [body, signature] = value.split('.');
  const expected = createHmac('sha256', secret).update(body).digest();
  let supplied;
  let data;
  try {
    supplied = Buffer.from(signature, 'base64url');
    data = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
  } catch {
    invalid('Invalid or expired cursor.', 'cursor');
  }
  if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected) || !data ||
      data.v !== 1 || data.accountId !== scope.accountId || data.role !== scope.role ||
      data.profileDigest !== scope.profileDigest || data.consentEpoch !== scope.consentEpoch ||
      data.projectionHighWater !== scope.projectionHighWater || data.candidateDigest !== scope.candidateDigest || !UUID.test(data.lastPublicId ?? '')) {
    invalid('Invalid or expired cursor.', 'cursor');
  }
  return data;
}

function parseListQuery(query) {
  for (const [key, value] of Object.entries(query)) {
    if (!['limit', 'cursor'].includes(key) || typeof value !== 'string') invalid('Unsupported or repeated matching parameter.', key);
  }
  const limitText = query.limit ?? String(DEFAULT_LIMIT);
  if (!/^(?:[1-9]|1\d|20)$/.test(limitText)) invalid(`Page size must be between 1 and ${MAX_LIMIT}.`, 'limit');
  if (query.cursor !== undefined && !query.cursor) invalid('Invalid or expired cursor.', 'cursor');
  return { limit: Number(limitText), cursor: query.cursor };
}

function parseFounderListQuery(query) {
  for (const [key, value] of Object.entries(query)) {
    if (!['businessId','role','limit','cursor'].includes(key) || typeof value !== 'string') invalid('Unsupported or repeated Founder matching parameter.', key);
  }
  if (!UUID.test(query.businessId ?? '') || !['investor','professional'].includes(query.role)) invalid('Select an owned Business and an Investor or Skilled Professional role.');
  const paging = {};
  if (query.limit !== undefined) paging.limit = query.limit;
  if (query.cursor !== undefined) paging.cursor = query.cursor;
  return { ...parseListQuery(paging), businessId: query.businessId, role: query.role };
}

async function schemaReady(db) {
  const [rows] = await db.execute('SELECT version FROM schema_migrations WHERE version=? LIMIT 1', [MIGRATION_VERSION]);
  return rows.length === 1;
}

async function founderMatchingSchemaReady(db) {
  const [rows]=await db.execute('SELECT version FROM schema_migrations WHERE version IN (?,?)',
    [MIGRATION_VERSION,DISCOVERABILITY_MIGRATION]);
  return rows.length===2;
}

async function actorFor(db, req) {
  const accountId = req.auth?.participant?.account_db_id;
  if (!Number.isSafeInteger(accountId) || accountId < 1) throw new ApiError(401, 'UNAUTHENTICATED', 'Participant session required.');
  const [active] = resolveRole(await accountRoles(db, accountId));
  if (!active || !['founder', 'investor', 'professional'].includes(active.role_code)) throw new ApiError(403, 'FORBIDDEN', 'Participant matching is unavailable for this role.');
  return { accountId, roleId: active.id, role: active.role_code };
}

async function latestProfileConsent(db, actor) {
  const purpose = PURPOSE_BY_ROLE[actor.role];
  if (!purpose) return null;
  const [[row]] = await db.execute(`SELECT id,event_type,disclosure_version
    FROM participant_matching_consent_events
    WHERE account_id=? AND account_role_id=? AND role_code=? AND purpose_code=? AND business_id IS NULL
    ORDER BY id DESC LIMIT 1`, [actor.accountId, actor.roleId, actor.role, purpose]);
  return row ?? null;
}

async function currentProfileInput(db, actor) {
  if (actor.role === 'investor') {
    const [[profile]] = await db.execute(`SELECT p.location_preference AS locationPreference,
        p.involvement_preference AS involvementPreference, r.value_code AS riskTolerance,
        s.value_code AS stagePreference, p.updated_at AS updatedAt
      FROM account_roles ar JOIN investor_profiles p ON p.account_role_id=ar.id
      LEFT JOIN reference_list_entries r ON r.id=p.risk_level_entry_id
      LEFT JOIN reference_list_entries s ON s.id=p.stage_preference_entry_id
      WHERE ar.id=? AND ar.account_id=? LIMIT 1`, [actor.roleId, actor.accountId]);
    const [industries] = await db.execute(`SELECT e.value_code AS code
      FROM investor_preference_industries pi JOIN reference_list_entries e ON e.id=pi.industry_entry_id
      WHERE pi.investor_profile_id=(SELECT id FROM investor_profiles WHERE account_role_id=?) ORDER BY e.value_code`, [actor.roleId]);
    const values = { industries: industries.map(({ code }) => code), stages: profile?.stagePreference ? [profile.stagePreference] : [],
      riskTolerance: profile?.riskTolerance ?? null, locationPreference: profile?.locationPreference ?? null,
      involvementPreference: profile?.involvementPreference ?? null };
    return { values, digest: createHash('sha256').update(JSON.stringify(values)).digest('hex') };
  }
  if (actor.role === 'professional') {
    const [[profile]] = await db.execute(`SELECT p.professional_experience_level AS professionalExperienceLevel,
        p.availability_commitment AS availabilityCommitment,p.availability_hours_per_week AS availabilityHoursPerWeek,
        p.compensation_type AS compensationType,p.updated_at AS updatedAt,a.location AS locationPreference
      FROM account_roles ar JOIN professional_profiles p ON p.account_role_id=ar.id
      JOIN accounts a ON a.id=ar.account_id WHERE ar.id=? AND ar.account_id=? LIMIT 1`, [actor.roleId, actor.accountId]);
    const [skills] = await db.execute(`SELECT e.value_code AS code FROM professional_skills s
      JOIN reference_list_entries e ON e.id=s.skill_entry_id WHERE s.professional_profile_id=
      (SELECT id FROM professional_profiles WHERE account_role_id=?) ORDER BY e.value_code`, [actor.roleId]);
    const [industries] = await db.execute(`SELECT DISTINCT e.value_code AS code FROM professional_experiences x
      JOIN reference_list_entries e ON e.id=x.industry_entry_id WHERE x.professional_profile_id=
      (SELECT id FROM professional_profiles WHERE account_role_id=?) AND x.industry_entry_id IS NOT NULL ORDER BY e.value_code`, [actor.roleId]);
    const values = { skills: skills.map(({ code }) => code).map((code) => ({ code })), skillsDeclared: skills.length > 0,
      declaredIndustryCodes: industries.map(({ code }) => code), professionalExperienceLevel: profile?.professionalExperienceLevel ?? null,
      availabilityCommitment: profile?.availabilityCommitment ?? null,
      availabilityHoursPerWeek: profile?.availabilityHoursPerWeek == null ? null : Number(profile.availabilityHoursPerWeek),
      locationPreference: profile?.locationPreference ?? null, compensationType: profile?.compensationType ?? null };
    return { values, digest: createHash('sha256').update(JSON.stringify(values)).digest('hex') };
  }
  return { values: null, digest: null };
}

async function currentCounterpartyProfileInputs(db, rows, role) {
  if (!rows.length) return new Map();
  const roleIds = rows.map(row => Number(row.accountRoleId));
  const marks = roleIds.map(() => '?').join(',');
  const inputs = new Map();
  if (role === 'investor') {
    const [profiles] = await db.execute(`SELECT p.id AS profileId,p.account_role_id AS roleId,
        p.location_preference AS locationPreference,p.involvement_preference AS involvementPreference,
        risk.value_code AS riskTolerance,stage.value_code AS stagePreference
      FROM investor_profiles p LEFT JOIN reference_list_entries risk ON risk.id=p.risk_level_entry_id
      LEFT JOIN reference_list_entries stage ON stage.id=p.stage_preference_entry_id
      WHERE p.account_role_id IN (${marks})`, roleIds);
    if (!profiles.length) return inputs;
    const profileIds = profiles.map(row => Number(row.profileId));
    const profileMarks = profileIds.map(() => '?').join(',');
    const [industries] = await db.execute(`SELECT pi.investor_profile_id AS profileId,e.value_code AS code
      FROM investor_preference_industries pi JOIN reference_list_entries e ON e.id=pi.industry_entry_id
      WHERE pi.investor_profile_id IN (${profileMarks}) ORDER BY pi.investor_profile_id,e.value_code`, profileIds);
    const byProfile = new Map(profiles.map(row => [Number(row.profileId), row]));
    const byRole = new Map(profiles.map(row => [Number(row.roleId), []]));
    for (const item of industries) byRole.get(Number(byProfile.get(Number(item.profileId))?.roleId))?.push(item.code);
    for (const profile of profiles) {
      const values = { industries: byRole.get(Number(profile.roleId)) ?? [],
        stages: profile.stagePreference ? [profile.stagePreference] : [], riskTolerance: profile.riskTolerance ?? null,
        locationPreference: profile.locationPreference ?? null, involvementPreference: profile.involvementPreference ?? null };
      inputs.set(Number(profile.roleId), { values, digest: createHash('sha256').update(JSON.stringify(values)).digest('hex') });
    }
    return inputs;
  }
  if (role !== 'professional') return inputs;
  const [profiles] = await db.execute(`SELECT p.id AS profileId,p.account_role_id AS roleId,
      p.professional_experience_level AS professionalExperienceLevel,p.availability_commitment AS availabilityCommitment,
      p.availability_hours_per_week AS availabilityHoursPerWeek,p.compensation_type AS compensationType,
      a.location AS locationPreference
    FROM professional_profiles p JOIN account_roles ar ON ar.id=p.account_role_id
    JOIN accounts a ON a.id=ar.account_id WHERE p.account_role_id IN (${marks})`, roleIds);
  if (!profiles.length) return inputs;
  const profileIds = profiles.map(row => Number(row.profileId));
  const profileMarks = profileIds.map(() => '?').join(',');
  const [skills] = await db.execute(`SELECT s.professional_profile_id AS profileId,e.value_code AS code
    FROM professional_skills s JOIN reference_list_entries e ON e.id=s.skill_entry_id
    WHERE s.professional_profile_id IN (${profileMarks}) ORDER BY s.professional_profile_id,e.value_code`, profileIds);
  const [industries] = await db.execute(`SELECT DISTINCT x.professional_profile_id AS profileId,e.value_code AS code
    FROM professional_experiences x JOIN reference_list_entries e ON e.id=x.industry_entry_id
    WHERE x.professional_profile_id IN (${profileMarks}) AND x.industry_entry_id IS NOT NULL
    ORDER BY x.professional_profile_id,e.value_code`, profileIds);
  const byProfile = new Map(profiles.map(row => [Number(row.profileId), row]));
  const byRole = new Map(profiles.map(row => [Number(row.roleId), { skills: [], industries: [] }]));
  for (const item of skills) byRole.get(Number(byProfile.get(Number(item.profileId))?.roleId))?.skills.push({ code: item.code });
  for (const item of industries) byRole.get(Number(byProfile.get(Number(item.profileId))?.roleId))?.industries.push(item.code);
  for (const profile of profiles) {
    const declared = byRole.get(Number(profile.roleId));
    const values = { skills: declared.skills, skillsDeclared: declared.skills.length > 0,
      declaredIndustryCodes: declared.industries, professionalExperienceLevel: profile.professionalExperienceLevel ?? null,
      availabilityCommitment: profile.availabilityCommitment ?? null,
      availabilityHoursPerWeek: profile.availabilityHoursPerWeek == null ? null : Number(profile.availabilityHoursPerWeek),
      locationPreference: profile.locationPreference ?? null, compensationType: profile.compensationType ?? null };
    inputs.set(Number(profile.roleId), { values, digest: createHash('sha256').update(JSON.stringify(values)).digest('hex') });
  }
  return inputs;
}

async function currentBusinessConsent(db, actor, businessId, purpose) {
  const [[business]] = await db.execute(`SELECT b.id,b.public_id,b.status,b.content_revision AS contentRevision,
      b.lifecycle_revision AS lifecycleRevision, owner.id AS ownerAccountId, owner.status AS ownerStatus,
      submission.id AS submissionId, submission.status AS submissionStatus,
      submission.content_revision AS submissionRevision, projection.id AS projectionId,
      projection.lifecycle_revision AS projectionLifecycleRevision, projection.published_event_public_id AS publicationEventId,
      projection.projection_version AS projectionVersion, projection.snapshot_json AS matchingJson,
      projection.snapshot_sha256 AS matchingHash,pub_event.id AS publicationEventDbId,
      pub_event.actor_account_role_id AS publicationActorRoleId,pub_event.content_revision AS publicationContentRevision,
      pub_event.lifecycle_revision AS publicationLifecycleRevision
    FROM businesses b JOIN account_roles owner_role ON owner_role.id=b.owner_account_role_id
    JOIN accounts owner ON owner.id=owner_role.account_id
    LEFT JOIN business_submissions submission ON submission.business_id=b.id AND submission.id=(SELECT MAX(x.id) FROM business_submissions x WHERE x.business_id=b.id)
    LEFT JOIN business_matching_projections projection ON projection.business_id=b.id AND projection.submission_id=submission.id
      AND projection.content_revision=submission.content_revision AND projection.lifecycle_revision=b.lifecycle_revision
      AND projection.projection_version=?
    LEFT JOIN business_status_events pub_event ON pub_event.business_id=b.id AND pub_event.submission_id=submission.id
      AND pub_event.public_id COLLATE utf8mb4_unicode_ci=projection.published_event_public_id
      AND pub_event.event_type='publish' AND pub_event.new_status='published'
    WHERE b.public_id=? AND owner.id=? AND owner_role.role_code='founder' AND owner_role.removed_at IS NULL LIMIT 1`,
  [PROJECTION_VERSION, businessId, actor.accountId]);
  if (!business) throw new ApiError(404, 'NOT_FOUND', 'Business not found.');
  const matchingProjection = parseAndVerify({ snapshotJson: business.matchingJson, snapshotHash: business.matchingHash,
    projectionVersion: business.projectionVersion });
  const available = business.ownerStatus === 'active' && business.status === 'published' && business.submissionStatus === 'approved' &&
    Number(business.contentRevision) === Number(business.submissionRevision) &&
    Number(business.lifecycleRevision) === Number(business.projectionLifecycleRevision) && Boolean(business.projectionId) &&
    Boolean(business.publicationEventDbId) && Number(business.publicationActorRoleId) === Number(actor.roleId) &&
    Number(business.publicationContentRevision) === Number(business.contentRevision) &&
    Number(business.publicationLifecycleRevision) === Number(business.lifecycleRevision) && Boolean(matchingProjection);
  if (!available) return { available: false, granted: false, business };
  const [[latest]] = await db.execute(`SELECT id,event_type,disclosure_version FROM participant_matching_consent_events
    WHERE account_id=? AND account_role_id=? AND role_code='founder' AND purpose_code=? AND business_id=?
      AND submission_id=? AND content_revision=? AND lifecycle_revision=? ORDER BY id DESC LIMIT 1`,
  [actor.accountId, actor.roleId, purpose, business.id, business.submissionId, business.contentRevision, business.lifecycleRevision]);
  return { available: true, granted: latest?.event_type === 'grant' && latest?.disclosure_version === DISCLOSURE_VERSION,
    business, latestEventId: latest?.id ?? null };
}

function publicFactor(code, factor) {
  const coverage = factor.coverage === 100 ? 'full' : factor.coverage > 0 ? 'partial' : 'unknown';
  const state = factor.state === 'aligned' ? 'aligned' : factor.state === 'mismatch' ? 'gap'
    : factor.state === 'partial' ? 'partial' : 'unknown';
  return { factor: FACTOR_LABELS[code] ?? 'Other', state, evidence: coverage };
}

function publicResult(candidate, scored) {
  const factors = Object.entries(scored.factors).map(([code, value]) => publicFactor(code, value));
  const labels = key => scored.explanation[key].map(code => FACTOR_LABELS[code] ?? 'Other');
  return {
    publicId: candidate.publicId,
    business: candidate.teaser,
    compatibility: scored.rankable ? scored.compatibility : null,
    completeness: scored.rankable ? scored.completeness : null,
    grade: scored.rankable ? scored.grade : null,
    rankable: scored.rankable,
    formulaVersion: FORMULA_VERSION,
    explanation: { factors, alignments: labels('alignments'), gaps: labels('gaps'), unknown: labels('unknown'),
      improve: scored.rankable ? scored.explanation.improve.map(({ factor: code }) => `Review your ${FACTOR_LABELS[code] ?? 'matching'} preferences if they no longer reflect your intent.`) : [] },
  };
}

async function matchingScope(db, actor, profileInput, highWater) {
  const purpose = BUSINESS_PURPOSE[actor.role];
  const [rows] = await db.execute(`SELECT b.id AS businessDbId,b.public_id AS publicId,
      b.content_revision AS contentRevision,b.lifecycle_revision AS lifecycleRevision,
      s.id AS submissionId,s.status AS submissionStatus,s.content_revision AS submissionRevision,
      s.snapshot_json AS snapshotJson,s.snapshot_sha256 AS snapshotHash,
      projection.id AS projectionDbId,projection.public_id AS projectionId,
      projection.projection_version AS projectionVersion,projection.snapshot_json AS matchingJson,
      projection.snapshot_sha256 AS matchingHash
    FROM business_matching_projections projection
    JOIN businesses b ON b.id=projection.business_id
    JOIN business_submissions s ON s.id=projection.submission_id AND s.business_id=b.id
    JOIN business_status_events publication ON publication.business_id=b.id AND publication.submission_id=s.id
      AND publication.public_id COLLATE utf8mb4_unicode_ci=projection.published_event_public_id AND publication.event_type='publish'
      AND publication.new_status='published' AND publication.actor_account_role_id=b.owner_account_role_id
      AND publication.content_revision=b.content_revision AND publication.lifecycle_revision=b.lifecycle_revision
    JOIN account_roles owner_role ON owner_role.id=b.owner_account_role_id
    JOIN accounts owner ON owner.id=owner_role.account_id
    WHERE projection.id<=? AND projection.projection_version=? AND b.status='published'
      AND s.status='approved' AND s.projection_version='business-teaser-v1'
      AND b.content_revision=s.content_revision AND projection.content_revision=b.content_revision
      AND projection.lifecycle_revision=b.lifecycle_revision
      AND s.id=(SELECT MAX(latest.id) FROM business_submissions latest WHERE latest.business_id=b.id)
      AND owner_role.role_code='founder' AND owner_role.removed_at IS NULL AND owner.status='active'
      AND owner.id<>? AND EXISTS (
        SELECT 1 FROM participant_matching_consent_events consent
        WHERE consent.account_id=owner.id AND consent.account_role_id=owner_role.id AND consent.role_code='founder'
          AND consent.purpose_code=? AND consent.business_id=b.id AND consent.submission_id=s.id
          AND consent.content_revision=b.content_revision AND consent.lifecycle_revision=b.lifecycle_revision
          AND consent.disclosure_version=? AND consent.event_type='grant'
          AND consent.id=(SELECT MAX(latest_consent.id) FROM participant_matching_consent_events latest_consent
            WHERE latest_consent.account_id=consent.account_id AND latest_consent.purpose_code=consent.purpose_code
              AND latest_consent.business_id=consent.business_id AND latest_consent.submission_id=consent.submission_id
              AND latest_consent.lifecycle_revision=consent.lifecycle_revision)
      ) ORDER BY projection.id LIMIT ?`, [highWater, PROJECTION_VERSION, actor.accountId, purpose, DISCLOSURE_VERSION, MAX_CANDIDATES + 1]);
  if (rows.length > MAX_CANDIDATES) throw new ApiError(503, 'MATCHING_SCOPE_UNAVAILABLE', 'Recommendations are temporarily unavailable.');
  return rows.map(row => {
    if (Number(row.contentRevision) !== Number(row.submissionRevision) || row.submissionStatus !== 'approved') return null;
    const teaser = snapshotFromRow({ businessId: row.publicId, snapshotJson: row.snapshotJson, snapshotHash: row.snapshotHash });
    const projection = parseAndVerify({ snapshotJson: row.matchingJson, snapshotHash: row.matchingHash, projectionVersion: row.projectionVersion });
    if (!projection) throw new ApiError(503, 'MATCHING_PROJECTION_INVALID', 'Recommendations are temporarily unavailable.');
    return { publicId: row.publicId, teaser, projection, projectionId: row.projectionId, projectionDbId: Number(row.projectionDbId),
      contentRevision: Number(row.contentRevision), lifecycleRevision: Number(row.lifecycleRevision), submissionId: Number(row.submissionId) };
  }).filter(Boolean);
}

function candidateDigest(candidates) {
  return createHash('sha256').update(JSON.stringify(candidates.map(item => [item.publicId, item.projectionId,
    item.contentRevision, item.lifecycleRevision, item.submissionId]))).digest('hex');
}

async function latestConsentEpoch(db) {
  const [[row]] = await db.execute('SELECT COALESCE(MAX(id),0) AS epoch FROM participant_matching_consent_events');
  return Number(row.epoch);
}

async function highWater(db) {
  const [[row]] = await db.execute('SELECT COALESCE(MAX(id),0) AS highWater FROM business_matching_projections');
  return Number(row.highWater);
}

async function eligible(actor, db, profile, maxProjectionId, sources) {
  const rows = sources ?? await matchingScope(db, actor, profile.values, maxProjectionId);
  const scored = rows.map(candidate => {
    const result = actor.role === 'investor'
      ? scoreInvestor(candidate.projection, profile.values, candidate.projectionId)
      : scoreProfessional(candidate.projection, profile.values, candidate.projectionId);
    return { ...result, publicId: candidate.publicId, candidate };
  });
  return rank(scored);
}

function businessScopeDigest(business) {
  return createHash('sha256').update(JSON.stringify([business.id,business.submissionId,business.contentRevision,
    business.lifecycleRevision,business.projectionId,business.matchingHash,business.latestEventId])).digest('hex');
}

async function counterpartyConsentEpoch(db) {
  const [[row]] = await db.execute(`SELECT GREATEST(
      COALESCE((SELECT MAX(id) FROM participant_matching_consent_events),0),
      COALESCE((SELECT MAX(id) FROM participant_discoverability_consent_events),0)) AS epoch`);
  return Number(row.epoch);
}

async function founderCounterpartyScope(db, actor, business, role) {
  const { candidateConditions,loadPublicProfiles }=require('../discovery/participant-profiles');
  const filters = { role, q: '', industry: '', skill: '' };
  const { clauses, params } = candidateConditions(filters, actor.accountId);
  clauses.push(`EXISTS (SELECT 1 FROM participant_discoverability_consent_events mc
    WHERE mc.account_role_id=ar.id AND mc.role_code=ar.role_code AND mc.purpose_code=? AND mc.disclosure_version=? AND mc.event_type='grant'
      AND mc.id=(SELECT MAX(last_mc.id) FROM participant_discoverability_consent_events last_mc
        WHERE last_mc.account_role_id=mc.account_role_id AND last_mc.purpose_code=mc.purpose_code))`);
  params.push(MATCH_CANDIDATE_PURPOSE, MATCH_CANDIDATE_VERSION);
  const table = role === 'investor' ? 'investor_profiles' : 'professional_profiles';
  const headline = role === 'investor' ? 'p.headline' : 'p.professional_title';
  const [rows] = await db.execute(`SELECT a.id AS accountId,a.public_id AS accountPublicId,a.display_name AS displayName,
      ${headline} AS headline,p.bio,ar.id AS accountRoleId,p.id AS profileId
    FROM accounts a JOIN account_roles ar ON ar.account_id=a.id JOIN ${table} p ON p.account_role_id=ar.id
    WHERE ${clauses.join(' AND ')} ORDER BY LOWER(COALESCE(a.display_name,'')),a.public_id LIMIT ?`, [...params, MAX_CANDIDATES + 1]);
  if (rows.length > MAX_CANDIDATES) throw new ApiError(503,'MATCHING_SCOPE_UNAVAILABLE','Recommendations are temporarily unavailable.');
  const publicProfiles = await loadPublicProfiles(db,rows,role);
  const profileInputs = await currentCounterpartyProfileInputs(db,rows,role);
  const businessProjection = parseAndVerify({ snapshotJson: business.matchingJson, snapshotHash: business.matchingHash,
    projectionVersion: business.projectionVersion });
  if (!businessProjection) throw new ApiError(503,'MATCHING_PROJECTION_INVALID','Recommendations are temporarily unavailable.');
  const candidates = [];
  for (let index=0; index<rows.length; index++) {
    const row=rows[index];
    const profile=profileInputs.get(Number(row.accountRoleId));
    if (!profile) throw new ApiError(503,'MATCHING_PROFILE_UNAVAILABLE','Recommendations are temporarily unavailable.');
    const score=role==='investor'
      ? scoreInvestor(businessProjection,profile.values,profile.digest)
      : scoreProfessional(businessProjection,profile.values,profile.digest);
    const { accountId: _accountId,role: _role, ...publicProfile }=publicProfiles[index];
    candidates.push({ ...score, publicId:row.accountPublicId, candidate:{ profile:publicProfile }, profileDigest:profile.digest });
  }
  const digest=createHash('sha256').update(JSON.stringify(candidates.map(item=>[item.publicId,item.profileDigest]))).digest('hex');
  return { candidates:rank(candidates), digest, businessProjection };
}

function publicCounterpartyResult(candidate, role) {
  const scored=candidate;
  const factors=Object.entries(scored.factors).map(([code,value])=>publicFactor(code,value));
  const labels=key=>scored.explanation[key].map(code=>FACTOR_LABELS[code]??'Other');
  return { publicId:candidate.publicId,role,participant:candidate.candidate.profile,
    compatibility:scored.rankable?scored.compatibility:null,completeness:scored.rankable?scored.completeness:null,
    grade:scored.rankable?scored.grade:null,rankable:scored.rankable,formulaVersion:FORMULA_VERSION,
    explanation:{factors,alignments:labels('alignments'),gaps:labels('gaps'),unknown:labels('unknown'),improve:[]} };
}

async function founderResults(database, actor, businessId, role, limit, cursorToken) {
  const purpose=BUSINESS_PURPOSE[role];
  const state=await currentBusinessConsent(database,actor,businessId,purpose);
  if(!state.available) return { status:'locked',reason:'BUSINESS_NOT_ELIGIBLE',results:[],nextCursor:null };
  if(!state.granted) return { status:'consent_required',reason:'BUSINESS_MATCHING_CONSENT_REQUIRED',results:[],nextCursor:null };
  const business=state.business;
  const profileDigest=businessScopeDigest(business);
  const consentEpoch=await counterpartyConsentEpoch(database);
  const source=await founderCounterpartyScope(database,actor,business,role);
  const scope={accountId:actor.accountId,role:`founder:${role}`,profileDigest,consentEpoch,
    projectionHighWater:Number(business.projectionId),candidateDigest:source.digest};
  const cursor=cursorToken?decodeCursor(cursorToken,cursorKey(),scope):null;
  let start=0;
  if(cursor){const index=source.candidates.findIndex(item=>item.publicId===cursor.lastPublicId);if(index<0)invalid('Invalid or expired cursor.','cursor');start=index+1;}
  const selected=source.candidates.slice(start,start+limit);
  const more=source.candidates.length>start+limit;
  if(selected.length){
    const currentActor=await actorFor(database,{auth:{participant:{account_db_id:actor.accountId}}});
    const freshState=await currentBusinessConsent(database,currentActor,businessId,purpose);
    const fresh= freshState.available&&freshState.granted ? await founderCounterpartyScope(database,currentActor,freshState.business,role) : null;
    if(currentActor.roleId!==actor.roleId||!fresh||businessScopeDigest(freshState.business)!==profileDigest||
      fresh.digest!==source.digest||await counterpartyConsentEpoch(database)!==consentEpoch||!(await currentAccountRole(database,actor))) {
      throw new ApiError(409,'MATCHING_SCOPE_CHANGED','Matching eligibility changed. Reload recommendations.');
    }
  }
  const nextCursor=more?encodeCursor({v:1,...scope,lastPublicId:selected.at(-1).publicId},cursorKey()):null;
  return {status:'ready',reason:null,formulaVersion:FORMULA_VERSION,results:selected.map(item=>publicCounterpartyResult(item,role)),nextCursor};
}

async function currentAccountRole(db, actor) {
  const [[row]] = await db.execute(`SELECT a.status,ar.role_code FROM accounts a
    JOIN account_roles ar ON ar.account_id=a.id WHERE a.id=? AND ar.id=? AND ar.removed_at IS NULL`, [actor.accountId, actor.roleId]);
  return row?.status === 'active' && row.role_code === actor.role;
}

async function appendConsent(db, actor, purpose, action, business) {
  await db.execute(`INSERT INTO participant_matching_consent_events
    (public_id,account_id,account_role_id,role_code,purpose_code,business_id,submission_id,content_revision,lifecycle_revision,disclosure_version,event_type)
    VALUES(?,?,?,?,?,?,?,?,?,?,?)`, [randomUUID(), actor.accountId, actor.roleId, actor.role, purpose,
    business?.id ?? null, business?.submissionId ?? null, business?.contentRevision ?? null,
    business?.lifecycleRevision ?? null, DISCLOSURE_VERSION, action]);
}

async function withLockedActor(database, req, handler) {
  const connection = await database.getConnection();
  try {
    await connection.beginTransaction();
    const accountId = req.auth?.participant?.account_db_id;
    if (!Number.isSafeInteger(accountId) || accountId < 1) throw new ApiError(401, 'UNAUTHENTICATED', 'Participant session required.');
    const [[account]] = await connection.execute('SELECT status FROM accounts WHERE id=? FOR UPDATE', [accountId]);
    if (account?.status !== 'active') throw new ApiError(403, 'ACCOUNT_SUSPENDED', 'Account is unavailable.');
    const actor = await actorFor(connection, req);
    const result = await handler(connection, actor);
    await connection.commit();
    return result;
  } catch (error) {
    await connection.rollback().catch(() => {});
    throw error;
  } finally {
    connection.release();
  }
}

async function latestBusinessConsentForRevoke(db, actor, businessId, purpose) {
  const [[row]] = await db.execute(`SELECT b.id,b.public_id,b.content_revision AS contentRevision,
      b.lifecycle_revision AS lifecycleRevision,submission.id AS submissionId
    FROM businesses b JOIN account_roles owner_role ON owner_role.id=b.owner_account_role_id
    LEFT JOIN business_submissions submission ON submission.business_id=b.id AND submission.id=(
      SELECT MAX(x.id) FROM business_submissions x WHERE x.business_id=b.id)
    WHERE b.public_id=? AND owner_role.account_id=? AND owner_role.id=? AND owner_role.role_code='founder'
      AND owner_role.removed_at IS NULL LIMIT 1`, [businessId, actor.accountId, actor.roleId]);
  if (!row) throw new ApiError(404, 'NOT_FOUND', 'Business not found.');
  const [[last]] = await db.execute(`SELECT id,event_type,submission_id AS submissionId,
      content_revision AS contentRevision,lifecycle_revision AS lifecycleRevision
    FROM participant_matching_consent_events WHERE account_id=? AND role_code='founder'
      AND purpose_code=? AND business_id=? ORDER BY id DESC LIMIT 1`, [actor.accountId, purpose, row.id]);
  return { business: { ...row, submissionId: last?.submissionId ?? row.submissionId,
    contentRevision: last?.contentRevision ?? row.contentRevision,
    lifecycleRevision: last?.lifecycleRevision ?? row.lifecycleRevision }, last };
}

function createMatchingRouter({ db, authenticate = participantAuth } = {}) {
  const database = db ?? { execute: (...args) => require('../../config/database').execute(...args),
    getConnection: (...args) => require('../../config/database').getConnection(...args) };
  const router = express.Router();
  router.use(authenticate);
  router.use((_req, res, next) => { res.set('Cache-Control', 'private, no-store'); next(); });
  const readRequests = new Map();
  const consentWrites = new Map();
  function boundedRate(map, maximum, windowMs, code) {
    return (req, _res, next) => {
      const key = req.auth?.participant?.account_db_id;
      if (!Number.isSafeInteger(key)) return next(new ApiError(401, 'UNAUTHENTICATED', 'Participant session required.'));
      const now = Date.now();
      const current = map.get(key);
      const bucket = !current || now - current.startedAt >= windowMs ? { startedAt: now, count: 0 } : current;
      bucket.count++;
      map.set(key, bucket);
      if (map.size > 2000) for (const [id, item] of map) if (now - item.startedAt >= windowMs) map.delete(id);
      if (bucket.count > maximum) return next(new ApiError(429, code, 'Matching is temporarily rate limited. Try again later.'));
      return next();
    };
  }
  const limitReads = boundedRate(readRequests, 30, 60_000, 'MATCHING_RATE_LIMITED');
  const limitConsentWrites = boundedRate(consentWrites, 10, 60_000, 'MATCHING_CONSENT_RATE_LIMITED');

  router.get('/counterparties', limitReads, async (req, res, next) => {
    try {
      const actor = await actorFor(database, req);
      if (actor.role !== 'founder') throw new ApiError(403, 'FORBIDDEN', 'Business recommendations are available to Founders.');
      const keys = Object.keys(req.query).sort();
      if (keys.join(',') !== 'businessId,limit,role' || typeof req.query.businessId !== 'string' || !UUID.test(req.query.businessId) ||
          !['investor', 'professional'].includes(req.query.role)) invalid('Select one owned Business and an Investor or Professional recommendation.');
      const limit = req.query.limit === undefined ? DEFAULT_LIMIT : /^(?:[1-9]|1\d|20)$/.test(req.query.limit) ? Number(req.query.limit) : null;
      if (!limit) invalid(`Page size must be between 1 and ${MAX_LIMIT}.`, 'limit');
      const business = await currentBusinessConsent(database, actor, req.query.businessId, 'business_investor');
      if (!business.available) return res.status(200).json({ data: { status: 'locked', reason: LOCKED_REASON, formulaVersion: FORMULA_VERSION, results: [], nextCursor: null }, meta: { requestId: req.requestId } });
      return res.status(200).json({ data: { status: 'locked', reason: 'COUNTERPARTY_MATCHING_CONTRACT_REQUIRED', formulaVersion: FORMULA_VERSION,
        message: 'The approved participant-match-v1 formula scores participants against published Business projections. A reverse Founder-to-counterparty scoring policy has not been approved.', results: [], nextCursor: null }, meta: { requestId: req.requestId } });
    } catch (error) { next(error); }
  });

  router.get('/consents', limitReads, async (req, res, next) => {
    try {
      const actor = await actorFor(database, req);
      if (!(await schemaReady(database))) throw new ApiError(503, 'MATCHING_SCHEMA_REQUIRED', 'Matching consent is temporarily unavailable.');
      if (actor.role === 'founder') {
        if (Object.keys(req.query).length !== 1 || typeof req.query.businessId !== 'string' || !UUID.test(req.query.businessId)) invalid('Select one of your Businesses.', 'businessId');
        const purposes = ['business_investor', 'business_professional'];
        const states = {};
        for (const purpose of purposes) {
          const state = await currentBusinessConsent(database, actor, req.query.businessId, purpose);
          states[purpose] = { available: state.available, granted: state.granted };
        }
        return res.status(200).json({ data: { disclosureVersion: DISCLOSURE_VERSION, scope: 'business', purposes: states, disclosure: BUSINESS_DISCLOSURES }, meta: { requestId: req.requestId } });
      }
      if (Object.keys(req.query).length) invalid('Profile consent does not accept query parameters.');
      const latest = await latestProfileConsent(database, actor);
      return res.status(200).json({ data: { disclosureVersion: DISCLOSURE_VERSION, scope: 'profile',
        granted: latest?.event_type === 'grant' && latest.disclosure_version === DISCLOSURE_VERSION,
        status: latest?.event_type === 'grant' ? 'granted' : latest ? 'withdrawn' : 'not_granted',
        disclosure: PROFILE_DISCLOSURES[actor.role] }, meta: { requestId: req.requestId } });
    } catch (error) { next(error); }
  });

  router.put('/consents', limitConsentWrites, async (req, res, next) => {
    try {
      const result = await withLockedActor(database, req, async (connection, actor) => {
        if (!(await schemaReady(connection))) throw new ApiError(503, 'MATCHING_SCHEMA_REQUIRED', 'Matching consent is temporarily unavailable.');
        if (req.body?.confirm !== true || req.body?.disclosureVersion !== DISCLOSURE_VERSION ||
            Object.keys(req.body ?? {}).some(key => !['confirm','disclosureVersion','purpose','businessId'].includes(key))) invalid('Review and accept the current matching disclosure.');
        let purpose;
        let business = null;
        if (actor.role === 'founder') {
          purpose = req.body.purpose;
          if (!['business_investor','business_professional'].includes(purpose) || typeof req.body.businessId !== 'string' || !UUID.test(req.body.businessId)) invalid('Choose a matching purpose for an owned published Business.');
          const state = await currentBusinessConsent(connection, actor, req.body.businessId, purpose);
          if (!state.available) throw new ApiError(409, 'BUSINESS_NOT_PUBLISHED', 'This Business is not currently eligible for matching consent.');
          business = { id: state.business.id, submissionId: state.business.submissionId,
            contentRevision: state.business.contentRevision, lifecycleRevision: state.business.lifecycleRevision };
          if (state.granted) return { status: 'granted', purpose };
        } else {
          purpose = PURPOSE_BY_ROLE[actor.role];
          if (!purpose || req.body.purpose !== purpose || req.body.businessId !== undefined) invalid('Consent purpose does not match the active role.');
          const latest = await latestProfileConsent(connection, actor);
          if (latest?.event_type === 'grant' && latest.disclosure_version === DISCLOSURE_VERSION) return { status: 'granted', purpose };
        }
        await appendConsent(connection, actor, purpose, 'grant', business);
        return { status: 'granted', purpose };
      });
      return res.status(200).json({ data: { ...result, disclosureVersion: DISCLOSURE_VERSION }, meta: { requestId: req.requestId } });
    } catch (error) { next(error); }
  });

  router.delete('/consents', limitConsentWrites, async (req, res, next) => {
    try {
      const result = await withLockedActor(database, req, async (connection, actor) => {
        if (!(await schemaReady(connection))) throw new ApiError(503, 'MATCHING_SCHEMA_REQUIRED', 'Matching consent is temporarily unavailable.');
        if (actor.role === 'founder') {
          if (Object.keys(req.query).sort().join(',') !== 'businessId,purpose' || typeof req.query.businessId !== 'string' || !UUID.test(req.query.businessId) ||
              !['business_investor','business_professional'].includes(req.query.purpose)) invalid('Select an owned Business and matching purpose.');
          const { business, last } = await latestBusinessConsentForRevoke(connection, actor, req.query.businessId, req.query.purpose);
          if (last?.event_type !== 'revoke') await appendConsent(connection, actor, req.query.purpose, 'revoke', business);
          return { status: 'withdrawn', purpose: req.query.purpose };
        }
        if (Object.keys(req.query).length) invalid('Profile consent does not accept query parameters.');
        const purpose = PURPOSE_BY_ROLE[actor.role];
        if (!purpose) throw new ApiError(403, 'FORBIDDEN', 'Matching consent is unavailable for this role.');
        const latest = await latestProfileConsent(connection, actor);
        if (latest?.event_type !== 'revoke') await appendConsent(connection, actor, purpose, 'revoke', null);
        return { status: 'withdrawn', purpose };
      });
      return res.status(200).json({ data: { ...result, disclosureVersion: DISCLOSURE_VERSION }, meta: { requestId: req.requestId } });
    } catch (error) { next(error); }
  });

  router.get('/', limitReads, async (req, res, next) => {
    try {
      const actor = await actorFor(database, req);
      if (actor.role === 'founder') {
        const query=parseFounderListQuery(req.query);
        const [[owned]] = await database.execute(`SELECT 1 FROM businesses b JOIN account_roles r ON r.id=b.owner_account_role_id
          WHERE b.public_id=? AND r.account_id=? AND r.id=? AND r.role_code='founder' AND r.removed_at IS NULL LIMIT 1`, [query.businessId, actor.accountId,actor.roleId]);
        if (!owned) throw new ApiError(404, 'NOT_FOUND', 'Business not found.');
        if (!fixtureIntegrationEnabled() || process.env.NODE_ENV==='production') return res.status(200).json({data:{status:'locked',reason:LOCKED_REASON,formulaVersion:FORMULA_VERSION,results:[],nextCursor:null},meta:{requestId:req.requestId}});
        if(!(await founderMatchingSchemaReady(database))) throw new ApiError(503,'MATCHING_SCHEMA_REQUIRED','Recommendations are temporarily unavailable.');
        const result=await founderResults(database,actor,query.businessId,query.role,query.limit,query.cursor);
        return res.status(200).json({data:result,meta:{requestId:req.requestId}});
      }
      const query = parseListQuery(req.query);
      if (!fixtureIntegrationEnabled() || process.env.NODE_ENV === 'production') {
        return res.status(200).json({ data: { status: 'locked', reason: LOCKED_REASON, formulaVersion: FORMULA_VERSION, results: [], nextCursor: null }, meta: { requestId: req.requestId } });
      }
      if (!(await schemaReady(database))) throw new ApiError(503, 'MATCHING_SCHEMA_REQUIRED', 'Recommendations are temporarily unavailable.');
      const latest = await latestProfileConsent(database, actor);
      if (latest?.event_type !== 'grant' || latest.disclosure_version !== DISCLOSURE_VERSION) {
        return res.status(200).json({ data: { status: 'consent_required', reason: 'PROFILE_MATCHING_CONSENT_REQUIRED', formulaVersion: FORMULA_VERSION, results: [], nextCursor: null }, meta: { requestId: req.requestId } });
      }
      if (!cursorKey()) throw new ApiError(503, 'MATCHING_UNAVAILABLE', 'Recommendations are temporarily unavailable.');
      const profile = await currentProfileInput(database, actor);
      const projectionHighWater = await highWater(database);
      const sources = await matchingScope(database, actor, profile.values, projectionHighWater);
      const scope = { accountId: actor.accountId, role: actor.role, profileDigest: profile.digest,
        consentEpoch: await latestConsentEpoch(database), projectionHighWater,
        candidateDigest: candidateDigest(sources) };
      const cursor = query.cursor ? decodeCursor(query.cursor, cursorKey(), scope) : null;
      const results = await eligible(actor, database, profile, scope.projectionHighWater, sources);
      let start = 0;
      if (cursor) {
        const index = results.findIndex(item => item.publicId === cursor.lastPublicId);
        if (index < 0) invalid('Invalid or expired cursor.', 'cursor');
        start = index + 1;
      }
      const selected = results.slice(start, start + query.limit);
      const more = results.length > start + query.limit;
      if (selected.length) {
        const currentEpoch = await latestConsentEpoch(database);
        const currentRole = await actorFor(database, req);
        const currentProfile = await currentProfileInput(database, currentRole);
        if (currentEpoch !== scope.consentEpoch || currentRole.roleId !== actor.roleId || currentProfile.digest !== profile.digest ||
            !(await currentAccountRole(database, actor))) throw new ApiError(409, 'MATCHING_SCOPE_CHANGED', 'Matching eligibility changed. Reload recommendations.');
        const freshSources = await matchingScope(database, actor, currentProfile.values, scope.projectionHighWater);
        if (candidateDigest(freshSources) !== scope.candidateDigest || await latestConsentEpoch(database) !== scope.consentEpoch ||
            !(await currentAccountRole(database, actor))) throw new ApiError(409, 'MATCHING_SCOPE_CHANGED', 'Matching eligibility changed. Reload recommendations.');
      }
      const nextCursor = more ? encodeCursor({ v: 1, ...scope, lastPublicId: selected.at(-1).publicId }, cursorKey()) : null;
      return res.status(200).json({ data: { status: 'ready', reason: null, formulaVersion: FORMULA_VERSION,
        results: selected.map(item => publicResult(item.candidate, item)), nextCursor }, meta: { requestId: req.requestId } });
    } catch (error) { next(error); }
  });

  router.get('/:matchId', limitReads, async (req, res, next) => {
    try {
      const actor = await actorFor(database, req);
      if(actor.role==='founder'){
        if(!UUID.test(req.params.matchId)||Object.keys(req.query).sort().join(',')!=='businessId,role'||
          !UUID.test(req.query.businessId??'')||!['investor','professional'].includes(req.query.role)) throw new ApiError(404,'NOT_FOUND','Match not found.');
        if(!fixtureIntegrationEnabled()||process.env.NODE_ENV==='production') throw new ApiError(404,'NOT_FOUND','Match not found.');
        if(!(await founderMatchingSchemaReady(database))) throw new ApiError(404,'NOT_FOUND','Match not found.');
        const page=await founderResults(database,actor,req.query.businessId,req.query.role,MAX_CANDIDATES,null);
        const result=page.status==='ready'?page.results.find(item=>item.publicId===req.params.matchId):null;
        if(!result) throw new ApiError(404,'NOT_FOUND','Match not found.');
        return res.status(200).json({data:{status:'ready',result,minimumEvidence:MIN_COMPLETENESS,formulaVersion:FORMULA_VERSION},meta:{requestId:req.requestId}});
      }
      if (Object.keys(req.query).length) invalid('Match detail does not accept query parameters.');
      if (!UUID.test(req.params.matchId)) throw new ApiError(404, 'NOT_FOUND', 'Match not found.');
      if (!fixtureIntegrationEnabled() || process.env.NODE_ENV === 'production') throw new ApiError(404, 'NOT_FOUND', 'Match not found.');
      if (!(await schemaReady(database))) throw new ApiError(404, 'NOT_FOUND', 'Match not found.');
      const latest = await latestProfileConsent(database, actor);
      if (latest?.event_type !== 'grant' || latest.disclosure_version !== DISCLOSURE_VERSION) throw new ApiError(404, 'NOT_FOUND', 'Match not found.');
      const profile = await currentProfileInput(database, actor);
      const maxId = await highWater(database);
      const sources = await matchingScope(database, actor, profile.values, maxId);
      const result = (await eligible(actor, database, profile, maxId, sources)).find(item => item.publicId === req.params.matchId);
      if (!result) throw new ApiError(404, 'NOT_FOUND', 'Match not found.');
      const epoch = await latestConsentEpoch(database);
      const freshProfile = await currentProfileInput(database, actor);
      const freshSources = await matchingScope(database, actor, freshProfile.values, maxId);
      const fresh = candidateDigest(freshSources) === candidateDigest(sources) && freshSources.some(item => item.publicId === result.publicId);
      const freshConsent = await latestProfileConsent(database, actor);
      if (!fresh || freshProfile.digest !== profile.digest || freshConsent?.event_type !== 'grant' ||
          epoch !== await latestConsentEpoch(database) || !(await currentAccountRole(database, actor))) throw new ApiError(404, 'NOT_FOUND', 'Match not found.');
      const candidate = sources.find(item => item.publicId === result.publicId);
      const matching = candidate?.publicId === result.publicId ? candidate : null;
      if (!matching) throw new ApiError(404, 'NOT_FOUND', 'Match not found.');
      return res.status(200).json({ data: { status: 'ready', result: publicResult(matching, result), minimumEvidence: MIN_COMPLETENESS,
        formulaVersion: FORMULA_VERSION }, meta: { requestId: req.requestId } });
    } catch (error) { next(error); }
  });
  return router;
}

module.exports = { DISCLOSURE_VERSION, createMatchingRouter, decodeCursor, encodeCursor, fixtureIntegrationEnabled, parseListQuery,
  currentBusinessConsent, currentAccountRole };

