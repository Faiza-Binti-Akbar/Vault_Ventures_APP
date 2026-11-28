const { ApiError } = require('../../middleware/api-error');

const ROLE_TABLES = Object.freeze({
  founder: 'founder_profiles', investor: 'investor_profiles', professional: 'professional_profiles',
});
const VERSION = '20261128120300_participant_active_role';

function validateRoleBody(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body) ||
      Object.keys(body).length !== 1 || typeof body.roleCode !== 'string' ||
      !Object.hasOwn(ROLE_TABLES, body.roleCode)) {
    throw new ApiError(400, 'VALIDATION_FAILED', 'Select a valid participant role.');
  }
  return body.roleCode;
}

function resolveRole(rows) {
  const allowed = rows.filter((row) => row.removed_at == null && Object.hasOwn(ROLE_TABLES, row.role_code));
  const activeId = rows[0]?.active_role_id;
  const selected = activeId == null
    ? (allowed.length === 1 ? allowed[0] : undefined)
    : allowed.find((row) => String(row.id) === String(activeId));
  return selected ? [selected] : [];
}

async function accountRoles(connection, accountId, lock = false) {
  const [rows] = await connection.execute(
    'SELECT r.id, r.role_code, r.removed_at, a.active_role_id FROM accounts a JOIN account_roles r ON r.account_id = a.id WHERE a.id = ? ORDER BY r.id' +
      (lock ? ' FOR UPDATE' : ''), [accountId],
  );
  return rows;
}

async function mutateRole(pool, accountId, body, enrollment) {
  const roleCode = validateRoleBody(body);
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [[account]] = await connection.execute('SELECT id FROM accounts WHERE id = ? FOR UPDATE', [accountId]);
    if (!account) throw new ApiError(404, 'NOT_FOUND', 'Participant account not found.');
    const roles = await accountRoles(connection, accountId, true);
    const held = roles.find((row) => row.role_code === roleCode);
    if (enrollment) {
      if (held) throw new ApiError(409, 'ROLE_ALREADY_ENROLLED', 'This role is already enrolled or unavailable for enrollment.');
      const [previous] = resolveRole(roles);
      if (previous && previous.active_role_id == null) {
        await connection.execute('UPDATE accounts SET active_role_id = ? WHERE id = ?', [previous.id, accountId]);
      }
      const [insert] = await connection.execute(
        'INSERT INTO account_roles (account_id, role_code, enrolled_at) VALUES (?, ?, CURRENT_TIMESTAMP(3))', [accountId, roleCode],
      );
      await connection.execute(
        `INSERT INTO ${ROLE_TABLES[roleCode]} (account_role_id) VALUES (?) ON DUPLICATE KEY UPDATE account_role_id = account_role_id`,
        [insert.insertId],
      );
    } else {
      if (!held || held.removed_at != null) throw new ApiError(403, 'ROLE_NOT_ENROLLED', 'This role is not available for your account.');
      await connection.execute('UPDATE accounts SET active_role_id = ? WHERE id = ?', [held.id, accountId]);
    }
    await connection.commit();
    return { roleCode };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

module.exports = { VERSION, resolveRole, accountRoles, mutateRole };
