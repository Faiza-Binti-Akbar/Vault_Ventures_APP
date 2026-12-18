const { createHash } = require('node:crypto');
const { ApiError } = require('../../middleware/api-error');
const { accountRoles, resolveRole } = require('../profiles/profile.roles');
const { project } = require('../businesses/lifecycle/projection');

const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const ROLE_CODES = new Set(['founder', 'investor', 'professional']);

function invalid(field, message) {
  throw new ApiError(400, 'VALIDATION_FAILED', message, [{ field, message }]);
}

async function actorFor(db, req) {
  const accountId = req.auth?.participant?.account_db_id;
  if (!Number.isSafeInteger(accountId) || accountId < 1) throw new ApiError(401, 'UNAUTHENTICATED', 'Participant session required.');
  const [role] = resolveRole(await accountRoles(db, accountId));
  if (!role || !ROLE_CODES.has(role.role_code)) throw new ApiError(403, 'FORBIDDEN', 'Active Participant workspace is unavailable.');
  const [[account]] = await db.execute('SELECT public_id,status FROM accounts WHERE id=?', [accountId]);
  if (account?.status !== 'active') throw new ApiError(403, 'ACCOUNT_SUSPENDED', 'Account is unavailable.');
  return { accountId, accountPublicId: account.public_id, roleId: Number(role.id), role: role.role_code };
}

async function eligibleBusiness(db, businessPublicId, expectedOwner) {
  const [[row]] = await db.execute(`SELECT b.id,b.public_id AS businessId,b.owner_account_role_id AS founderRoleId,
      founder.account_id AS founderAccountId,founder.role_code AS founderRoleCode,founder.removed_at AS founderRemoved,
      founderAccount.status AS founderStatus,b.status AS businessStatus,b.content_revision AS contentRevision,
      b.lifecycle_revision AS lifecycleRevision,s.id AS submissionId,s.status AS submissionStatus,
      s.content_revision AS submissionRevision,s.projection_version AS projectionVersion,
      s.snapshot_json AS snapshotJson,s.snapshot_sha256 AS snapshotHash,e.public_id AS eventPublicId
    FROM businesses b
    JOIN account_roles founder ON founder.id=b.owner_account_role_id
    JOIN accounts founderAccount ON founderAccount.id=founder.account_id
    JOIN business_submissions s ON s.business_id=b.id AND s.id=(SELECT MAX(x.id) FROM business_submissions x WHERE x.business_id=b.id)
    JOIN business_status_events e ON e.business_id=b.id AND e.submission_id=s.id
      AND e.event_type='publish' AND e.new_status='published' AND e.actor_account_role_id=b.owner_account_role_id
      AND e.content_revision=b.content_revision AND e.lifecycle_revision=b.lifecycle_revision
    WHERE b.public_id=? AND b.status='published' AND s.status='approved'
      AND s.projection_version='business-teaser-v1' AND s.content_revision=b.content_revision
      AND founder.role_code='founder' AND founder.removed_at IS NULL AND founderAccount.status='active'
      ${expectedOwner ? 'AND b.owner_account_role_id=?' : ''}
    LIMIT 1`, expectedOwner ? [businessPublicId, expectedOwner.roleId] : [businessPublicId]);
  if (!row) return null;
  let stored;
  try { stored = typeof row.snapshotJson === 'string' ? JSON.parse(row.snapshotJson) : row.snapshotJson; }
  catch { throw new ApiError(503, 'BUSINESS_UNAVAILABLE', 'Business eligibility could not be verified.'); }
  const safe = project(stored);
  const digest = createHash('sha256').update(JSON.stringify(safe)).digest('hex');
  if (!stored || stored.id !== row.businessId || digest !== row.snapshotHash || !safe.businessName?.trim()) {
    throw new ApiError(503, 'BUSINESS_UNAVAILABLE', 'Business eligibility could not be verified.');
  }
  if (expectedOwner && Number(row.founderAccountId) !== expectedOwner.accountId) return null;
  return { ...row, snapshot: safe };
}

async function visibleCounterparty(db, accountPublicId, role) {
  if (!UUID.test(accountPublicId ?? '') || !['investor', 'professional'].includes(role)) return null;
  const table = role === 'investor' ? 'investor_profiles' : 'professional_profiles';
  const headline = role === 'investor' ? 'p.headline' : 'p.professional_title';
  const [[row]] = await db.execute(`SELECT a.id AS accountId,a.public_id AS accountPublicId,a.status AS accountStatus,
      ar.id AS accountRoleId,ar.role_code AS roleCode,ar.removed_at AS roleRemoved,
      a.display_name AS displayName,${headline} AS headline,p.bio
    FROM accounts a JOIN account_roles ar ON ar.account_id=a.id
    JOIN ${table} p ON p.account_role_id=ar.id
    WHERE a.public_id=? AND ar.role_code=? LIMIT 1`, [accountPublicId, role]);
  if (!row || row.accountStatus !== 'active' || row.roleRemoved != null) return null;
  const [[consent]] = await db.execute(`SELECT event_type FROM participant_discoverability_consent_events
    WHERE account_role_id=? AND purpose_code='general_discovery' ORDER BY id DESC LIMIT 1`, [row.accountRoleId]);
  if (consent?.event_type !== 'grant') return null;
  return row;
}

async function roleContext(db, roleId) {
  const [[row]] = await db.execute(`SELECT ar.id,ar.role_code,ar.removed_at,a.id AS accountId,a.public_id AS accountPublicId,a.status
    FROM account_roles ar JOIN accounts a ON a.id=ar.account_id WHERE ar.id=?`, [roleId]);
  return row;
}

function assertEligibleProduction(req) {
  if (process.env.NODE_ENV === 'production') {
    throw new ApiError(503, 'RELATIONSHIP_INTEGRATION_REQUIRED', 'Participant relationship actions are unavailable until genuine publication integration is enabled.');
  }
  if (req.auth?.participant?.status !== 'active') throw new ApiError(403, 'ACCOUNT_SUSPENDED', 'Account is unavailable.');
}

module.exports = { UUID, ROLE_CODES, invalid, actorFor, eligibleBusiness, visibleCounterparty, roleContext, assertEligibleProduction };
