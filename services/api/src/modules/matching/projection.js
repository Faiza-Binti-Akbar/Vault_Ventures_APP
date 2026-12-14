const { createHash, randomUUID } = require('node:crypto');

const PROJECTION_VERSION = 'participant-match-input-v1';
const MIGRATION_VERSION = '20261214120000_participant_matching_foundation';

async function schemaReady(db) {
  const [rows] = await db.execute('SELECT version FROM schema_migrations WHERE version = ? LIMIT 1', [MIGRATION_VERSION]);
  return rows.length === 1;
}

async function createForSubmission(db, business, submissionId) {
  const [skills] = await db.execute(`SELECT e.value_code AS code, e.is_active AS active
    FROM business_required_skills required
    JOIN reference_list_entries e ON e.id = required.skill_entry_id AND e.list_code = 'skill'
    WHERE required.business_id = ? ORDER BY e.value_code`, [business.internalId]);
  const [[unlisted]] = await db.execute(
    'SELECT COUNT(*) AS total FROM business_unlisted_skills WHERE business_id = ?', [business.internalId],
  );
  const snapshot = {
    industryCode: business.industry,
    stageCode: business.businessStage,
    locationText: business.location,
    risk: business.riskLevel,
    involvement: business.expectedInvolvement,
    requiredExperienceLevel: business.requiredExperienceLevel,
    requiredAvailability: business.requiredAvailability,
    compensationPreference: business.compensationPreference,
    requiredSkills: [
      ...skills.map(({ code, active }) => ({ code, active: Boolean(active) })),
      ...Array.from({ length: Number(unlisted.total) }, () => ({ code: null, active: true })),
    ],
  };
  const serialized = JSON.stringify(snapshot);
  const digest = createHash('sha256').update(serialized).digest('hex');
  await db.execute(`INSERT INTO business_submission_matching_inputs
    (public_id, business_id, submission_id, content_revision, projection_version, snapshot_json, snapshot_sha256)
    VALUES (?, ?, ?, ?, ?, ?, ?)`, [randomUUID(), business.internalId, submissionId, business.contentRevision,
    PROJECTION_VERSION, serialized, digest]);
  return { projectionVersion: PROJECTION_VERSION, digest };
}

async function materializeAfterPublication(db, businessId, publicationEventPublicId) {
  const [[source]] = await db.execute(`SELECT b.id AS businessId,b.content_revision AS contentRevision,
      b.lifecycle_revision AS lifecycleRevision,b.status,owner.status AS ownerStatus,
      owner_role.id AS ownerRoleId,submission.id AS submissionId,submission.status AS submissionStatus,
      submission.content_revision AS submissionRevision,input.projection_version AS projectionVersion,
      input.snapshot_json AS snapshotJson,input.snapshot_sha256 AS snapshotHash,event.public_id AS publicationEventPublicId
    FROM businesses b JOIN account_roles owner_role ON owner_role.id=b.owner_account_role_id
    JOIN accounts owner ON owner.id=owner_role.account_id
    JOIN business_submissions submission ON submission.business_id=b.id AND submission.id=(
      SELECT MAX(latest.id) FROM business_submissions latest WHERE latest.business_id=b.id)
    JOIN business_submission_matching_inputs input ON input.business_id=b.id AND input.submission_id=submission.id
    JOIN business_status_events event ON event.business_id=b.id AND event.submission_id=submission.id
      AND event.public_id=? AND event.event_type='publish' AND event.new_status='published'
    WHERE b.id=? FOR UPDATE`, [publicationEventPublicId, businessId]);
  if (!source || source.status !== 'published' || source.ownerStatus !== 'active' || source.submissionStatus !== 'approved' ||
      Number(source.contentRevision) !== Number(source.submissionRevision) || Number(source.lifecycleRevision) < 1) {
    throw new Error('A current, approved and explicitly published Business revision is required to create a matching projection.');
  }
  const [[event]] = await db.execute(`SELECT id,actor_account_role_id,content_revision,lifecycle_revision FROM business_status_events
    WHERE business_id=? AND public_id=? AND event_type='publish' AND new_status='published' LIMIT 1`, [businessId, publicationEventPublicId]);
  if (!event || Number(event.actor_account_role_id) !== Number(source.ownerRoleId) ||
      Number(event.content_revision) !== Number(source.contentRevision) || Number(event.lifecycle_revision) !== Number(source.lifecycleRevision)) {
    throw new Error('Founder publication event does not bind to the current approved Business revision.');
  }
  const snapshot = parseAndVerify(source);
  if (!snapshot) throw new Error('The matching input snapshot failed integrity verification.');
  const [result] = await db.execute(`INSERT INTO business_matching_projections
    (public_id,business_id,submission_id,content_revision,lifecycle_revision,published_event_public_id,projection_version,snapshot_json,snapshot_sha256)
    VALUES(?,?,?,?,?,?,?,?,?)`, [randomUUID(), businessId, source.submissionId, source.contentRevision, source.lifecycleRevision,
    publicationEventPublicId, source.projectionVersion, JSON.stringify(snapshot), source.snapshotHash]);
  return { projectionId: result.insertId, projectionVersion: source.projectionVersion, digest: source.snapshotHash };
}

function parseAndVerify(row) {
  let snapshot;
  try {
    snapshot = typeof row.snapshotJson === 'string' ? JSON.parse(row.snapshotJson) : row.snapshotJson;
  } catch {
    return null;
  }
  if (!snapshot || typeof snapshot !== 'object' || Array.isArray(snapshot) ||
      createHash('sha256').update(JSON.stringify(snapshot)).digest('hex') !== row.snapshotHash ||
      row.projectionVersion !== PROJECTION_VERSION) return null;
  if (!Array.isArray(snapshot.requiredSkills)) return null;
  return snapshot;
}

module.exports = { MIGRATION_VERSION, PROJECTION_VERSION, createForSubmission, materializeAfterPublication, parseAndVerify, schemaReady };
