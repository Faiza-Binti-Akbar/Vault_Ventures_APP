const { createHash, randomUUID } = require('node:crypto');
const investment = require('../businesses/business.investment');

const VERSION = 'business-stage2-v1';

function compact(value) {
  return Object.fromEntries(Object.entries(value).filter(([, item]) =>
    item !== null && item !== undefined && item !== '' && (!Array.isArray(item) || item.length > 0)));
}

function digest(value) {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex');
}

function audienceDigest(submission, role, common, specific) {
  return digest([VERSION, role, submission.contentRevision, submission.snapshotHash,
    submission.lifecycleRevision, submission.publicationEventPublicId, common, specific]);
}

async function captureSubmissionProjection(db, business, submission) {
  const [[row]] = await db.execute(`SELECT problem_statement AS problemStatement,
      proposed_solution AS proposedSolution,target_customer AS targetCustomer,revenue_method AS revenueMethod,
      funding_target_bdt AS fundingTargetBdt,funding_purpose AS fundingPurpose,risk_level AS riskLevel,
      expected_involvement AS expectedInvolvement,required_experience_level AS requiredExperienceLevel,
      required_availability AS requiredAvailability,compensation_preference AS compensationPreference,
      team_capability_summary AS teamCapabilitySummary
    FROM businesses WHERE id=? AND content_revision=? FOR UPDATE`, [business.internalId, business.contentRevision]);
  if (!row) throw new Error('Business changed while its disclosure snapshot was being created.');

  const [skills] = await db.execute(`SELECT e.value_code AS code,e.label
    FROM business_required_skills x JOIN reference_list_entries e ON e.id=x.skill_entry_id
    WHERE x.business_id=? AND e.list_code='skill' AND e.is_active=1 ORDER BY e.value_code`, [business.internalId]);
  const acceptedInvestmentTypes = await investment.read(db, business.internalId);

  const common = compact({
    problemStatement: row.problemStatement,
    proposedSolution: row.proposedSolution,
    targetCustomer: row.targetCustomer,
    revenueMethod: row.revenueMethod,
  });
  const investor = compact({
    fundingTargetBdt: row.fundingTargetBdt === null ? null : String(row.fundingTargetBdt),
    fundingPurpose: row.fundingPurpose,
    acceptedInvestmentTypes,
    riskLevel: row.riskLevel,
    expectedInvolvement: row.expectedInvolvement,
  });
  const professional = compact({
    requiredSkills: skills.map(({ code, label }) => ({ code, label })),
    requiredExperienceLevel: row.requiredExperienceLevel,
    requiredAvailability: row.requiredAvailability,
    compensationPreference: row.compensationPreference,
    teamCapabilitySummary: row.teamCapabilitySummary,
  });
  const commonJson = JSON.stringify(common);
  const investorJson = JSON.stringify(investor);
  const professionalJson = JSON.stringify(professional);
  const [insert] = await db.execute(`INSERT INTO business_submission_disclosure_projections
      (public_id,business_id,submission_id,content_revision,projection_version,common_json,common_sha256,
       investor_json,investor_sha256,professional_json,professional_sha256)
    VALUES(?,?,?,?,?,?,?, ?,?,?,?)`, [randomUUID(), business.internalId, submission.id,
    business.contentRevision, VERSION, commonJson, digest(common), investorJson, digest(investor), professionalJson, digest(professional)]);
  return { id: insert.insertId, version: VERSION, common, investor, professional,
    commonDigest: digest(common), investorDigest: digest(investor), professionalDigest: digest(professional) };
}

function parseJson(value) {
  try { return typeof value === 'string' ? JSON.parse(value) : value; }
  catch { return null; }
}

function verifiedProjection(row, business) {
  if (!row || row.projectionVersion !== VERSION || Number(row.contentRevision) !== Number(business.contentRevision)
      || Number(row.submissionId) !== Number(business.submissionId)) return null;
  const common = parseJson(row.commonJson);
  const investor = parseJson(row.investorJson);
  const professional = parseJson(row.professionalJson);
  if (!common || !investor || !professional || Array.isArray(common) || Array.isArray(investor) || Array.isArray(professional)
      || digest(common) !== row.commonHash || digest(investor) !== row.investorHash || digest(professional) !== row.professionalHash) return null;
  return { common, investor, professional, version: VERSION };
}

function forAudience(base, approved, role) {
  const specific = role === 'investor' ? approved.investor : role === 'professional' ? approved.professional : null;
  if (!specific) return null;
  return { ...base, ...approved.common, ...specific };
}

module.exports = { VERSION, audienceDigest, captureSubmissionProjection, digest, forAudience, verifiedProjection };
