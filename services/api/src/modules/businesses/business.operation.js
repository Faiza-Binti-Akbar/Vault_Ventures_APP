const { ApiError } = require('../../middleware/api-error');
const { accountRoles, resolveRole } = require('../profiles/profile.roles');

async function authorize(db, req) {
  const accountId = req.auth.participant.account_db_id;
  const [[account]] = await db.execute('SELECT status FROM accounts WHERE id = ? FOR UPDATE', [accountId]);
  if (account?.status !== 'active') throw new ApiError(403, 'ACCOUNT_SUSPENDED', 'Account is unavailable.');
  const [[session]] = await db.execute(`SELECT id FROM auth_sessions WHERE public_id = ? AND account_id = ?
    AND revoked_at IS NULL AND expires_at > UTC_TIMESTAMP(3) FOR UPDATE`, [req.auth.sessionId, accountId]);
  if (!session) throw new ApiError(401, 'SESSION_INVALID', 'Session is expired, revoked, or invalid.');
  const rows = await accountRoles(db, accountId, true);
  const active = process.env.PROFILE_ROLES_DEMO_ENABLED === 'true'
    ? resolveRole(rows)[0]?.role_code
    : rows.filter(row => !row.removed_at).length === 1 ? rows.find(row => !row.removed_at)?.role_code : null;
  const owner = rows.find(row => row.role_code === 'founder' && !row.removed_at);
  if (active !== 'founder' || !owner) throw new ApiError(403, 'FORBIDDEN', 'Switch to your Founder workspace.');
  return owner.id;
}

// Slow request intake must not retain a connection or account/session write lock.
// Both preflight and final mutation reauthorize in the same lock order.
function operation(handler, options = {}) {
  return async (req, res, next) => {
    let db;
    let committing = false;
    const lifecycle = {};
    res.set('Cache-Control', 'private, no-store');
    const begin = async () => {
      db = await require('../../config/database').getConnection();
      await db.beginTransaction();
      return authorize(db, req);
    };
    try {
      let owner = await begin();
      if (options.prepare) {
        await options.preflight(req, db, owner);
        await db.commit();
        db.release();
        db = undefined;
        lifecycle.prepared = await options.prepare(req);
        owner = await begin();
      }
      const result = await handler(req, db, owner, lifecycle);
      committing = true;
      await db.commit();
      if (result.content) return res.set(result.headers).send(result.content);
      const { status = 200, ...payload } = result;
      res.status(status).json({ ...payload, meta: { requestId: req.requestId } });
    } catch (error) {
      if (db) await db.rollback().catch(() => {});
      if (!committing) await lifecycle.rollback?.().catch(() => {});
      next(error);
    } finally {
      await lifecycle.release?.().catch(() => {});
      db?.release();
    }
  };
}

module.exports = { operation };
