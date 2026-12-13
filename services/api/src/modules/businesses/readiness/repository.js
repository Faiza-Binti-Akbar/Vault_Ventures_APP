const { assertWeights, definitionHash, hash, rubric } = require('./scoring');
const { evidence, provenance } = require('./evidence');

const json = (value) => typeof value === 'string' ? JSON.parse(value) : value;

async function activeRubric(db) {
  const [[row]] = await db.execute(`SELECT id, input_schema_version, definition_json, definition_sha256
    FROM scoring_weight_sets WHERE domain = 'readiness' AND version = ?`, [rubric.version]);
  if (row?.input_schema_version !== rubric.inputSchemaVersion || row.definition_sha256 !== definitionHash
      || hash(JSON.stringify(json(row.definition_json))) !== definitionHash) {
    throw new Error('Invalid Readiness rubric definition');
  }
  const [weights] = await db.execute('SELECT factor_code, weight_bps FROM scoring_weight_items WHERE weight_set_id = ?', [row.id]);
  assertWeights(weights);
  return row.id;
}

async function inputs(db, businessId) {
  const [[row]] = await db.execute(`SELECT v.id, v.revision, v.answers_json, i.resume_factor
    FROM readiness_inputs i LEFT JOIN readiness_input_versions v ON v.id = i.current_version_id
    WHERE i.business_id = ?`, [businessId]);
  return { versionId: row?.id ?? null, revision: row?.revision ?? 0,
    answers: row?.answers_json ? json(row.answers_json) : {}, resumeFactor: row?.resume_factor ?? null };
}

async function saveInputs(db, businessId, previous, answers, resumeFactor) {
  let { versionId, revision } = previous;
  if (JSON.stringify(answers) !== JSON.stringify(previous.answers)) {
    revision += 1;
    const [insert] = await db.execute(`INSERT INTO readiness_input_versions
      (business_id, revision, schema_version, answers_json, resume_factor) VALUES (?, ?, ?, ?, ?)`,
    [businessId, revision, rubric.inputSchemaVersion, JSON.stringify(answers), resumeFactor]);
    versionId = insert.insertId;
  }
  if (revision !== previous.revision || resumeFactor !== previous.resumeFactor) {
    await db.execute(`INSERT INTO readiness_inputs (business_id, current_version_id, resume_factor)
      VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE current_version_id = VALUES(current_version_id), resume_factor = VALUES(resume_factor)`,
    [businessId, versionId, resumeFactor]);
  }
  return { revision, answers, resumeFactor };
}

const assessmentColumns = `a.id AS internalId, a.public_id AS id, a.overall_score AS overallScore,
  a.incomplete, a.recommendations_json, a.created_at AS createdAt, s.version AS rubricVersion,
  v.revision AS inputRevision, a.funding_target_bdt AS fundingTargetBdt`;
const assessmentJoins = `JOIN scoring_weight_sets s ON s.id = a.weight_set_id
  JOIN readiness_input_versions v ON v.id = a.input_version_id`;

async function summaries(db, businesses) {
  if (!businesses.length) return [];
  const ids = businesses.map((business) => business.internalId);
  const [rows] = await db.query(`SELECT b.id AS businessId, v0.revision AS latestRevision, ${assessmentColumns}
    FROM businesses b
    LEFT JOIN readiness_inputs i ON i.business_id = b.id
    LEFT JOIN readiness_input_versions v0 ON v0.id = i.current_version_id
    LEFT JOIN scoring_weight_sets active ON active.domain = 'readiness' AND active.version = ?
    LEFT JOIN readiness_assessments a ON a.id = COALESCE(
      (SELECT exact.id FROM readiness_assessments exact WHERE exact.business_id = b.id
        AND exact.input_version_id = i.current_version_id AND exact.weight_set_id = active.id
        AND exact.funding_target_bdt <=> b.funding_target_bdt ORDER BY exact.id DESC LIMIT 1),
      (SELECT recent.id FROM readiness_assessments recent WHERE recent.business_id = b.id ORDER BY recent.id DESC LIMIT 1))
    LEFT JOIN scoring_weight_sets s ON s.id = a.weight_set_id
    LEFT JOIN readiness_input_versions v ON v.id = a.input_version_id WHERE b.id IN (?)`, [rubric.version, ids]);
  const byId = new Map(rows.map((row) => [row.businessId, row]));
  return businesses.map((business) => {
    const row = byId.get(business.internalId);
    if (!row?.id) return { status: 'unassessed' };
    const staleReasons = [];
    if (row.inputRevision !== row.latestRevision) staleReasons.push('inputs');
    if (row.fundingTargetBdt !== business.fundingTargetBdt) staleReasons.push('funding');
    if (row.rubricVersion !== rubric.version) staleReasons.push('rubric');
    return { status: staleReasons.length ? 'stale' : row.incomplete ? 'incomplete' : 'current',
      assessmentId: row.id, overallScore: row.overallScore, createdAt: row.createdAt,
      recommendation: json(row.recommendations_json)[0]?.message ?? null, staleReasons };
  });
}

async function history(db, businessId, limit, cursor) {
  const params = [businessId];
  let where = 'a.business_id = ?';
  if (cursor) {
    where += ' AND a.id < ?';
    params.push(cursor);
  }
  const [rows] = await db.query(`SELECT ${assessmentColumns} FROM readiness_assessments a
    ${assessmentJoins} WHERE ${where} ORDER BY a.id DESC LIMIT ?`, [...params, limit]);
  return rows;
}

async function findAssessment(db, businessId, publicId) {
  const [[row]] = await db.execute(`SELECT ${assessmentColumns} FROM readiness_assessments a
    ${assessmentJoins} WHERE a.business_id = ? AND a.public_id = ?`, [businessId, publicId]);
  return row;
}

function publicAssessment(row) {
  const { internalId, recommendations_json, ...data } = row;
  return { ...data, incomplete: Boolean(data.incomplete), recommendations: json(recommendations_json) };
}

async function detail(db, row) {
  const [[snapshot]] = await db.execute(`SELECT s.definition_json, s.definition_sha256, v.answers_json,
    v.schema_version, v.created_at AS inputCreatedAt, a.funding_target_bdt
    FROM readiness_assessments a JOIN scoring_weight_sets s ON s.id = a.weight_set_id
    JOIN readiness_input_versions v ON v.id = a.input_version_id WHERE a.id = ?`, [row.internalId]);
  const { definition, answers, source } = provenance(snapshot);
  const [factors] = await db.execute(`SELECT f.factor_code AS code, f.numerator, f.weight_bps AS weightBps,
    f.incomplete, f.weak, f.missing_json FROM readiness_factor_scores f
    WHERE f.assessment_id = ?`, [row.internalId]);
  const byCode = new Map(factors.map((factor) => [factor.code, factor]));
  return { ...publicAssessment(row), source, factors: definition.factors.map((definitionFactor) => {
    const { code, label } = definitionFactor;
    const f = byCode.get(code);
    return { code, label, score: f.incomplete ? null : Math.floor((f.numerator + 1) / 2),
      evidence: evidence(definition, answers, definitionFactor),
      contribution: f.incomplete ? null : { numerator: f.numerator * f.weightBps, denominator: 20000 },
      weightBps: f.weightBps, incomplete: Boolean(f.incomplete), weak: Boolean(f.weak), missing: json(f.missing_json) };
  }) };
}

async function inputVersion(db, businessId, revision) {
  const [[row]] = await db.execute(`SELECT revision, schema_version AS schemaVersion, answers_json,
    created_at AS createdAt FROM readiness_input_versions WHERE business_id = ? AND revision = ?`, [businessId, revision]);
  return row && { revision: row.revision, schemaVersion: row.schemaVersion, answers: json(row.answers_json), createdAt: row.createdAt };
}

async function storeAssessment(db, snapshot, result) {
  const { businessId, versionId, weightSetId, fingerprint, target, publicId } = snapshot;
  const [[existing]] = await db.execute('SELECT public_id FROM readiness_assessments WHERE business_id = ? AND fingerprint = ?',
    [businessId, fingerprint]);
  if (existing) return { id: existing.public_id, created: false };
  const [insert] = await db.execute(`INSERT INTO readiness_assessments
    (public_id, business_id, input_version_id, weight_set_id, fingerprint, funding_target_bdt, overall_score, incomplete, recommendations_json)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  [publicId, businessId, versionId, weightSetId, fingerprint, target, result.overallScore, result.incomplete,
    JSON.stringify(result.recommendations)]);
  await db.query(`INSERT INTO readiness_factor_scores
    (assessment_id, factor_code, numerator, weight_bps, incomplete, weak, missing_json) VALUES ?`,
  [result.factors.map((f) => [insert.insertId, f.code, f.numerator, f.weightBps, f.incomplete, f.weak, JSON.stringify(f.missing)])]);
  return { id: publicId, created: true };
}

module.exports = { activeRubric, inputs, inputVersion, saveInputs, summaries, history, findAssessment, publicAssessment, detail, storeAssessment };
