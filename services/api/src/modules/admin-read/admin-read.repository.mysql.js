const { createAdminReadRouter } = require('./admin-read.routes');

const roleCodes = ['founder', 'investor', 'professional'];
const activeRole = 'r.account_id = a.id AND r.removed_at IS NULL';
const roleList = `
  (SELECT GROUP_CONCAT(r.role_code ORDER BY r.role_code SEPARATOR ',')
     FROM account_roles r
    WHERE ${activeRole} AND r.role_code IN ('founder', 'investor', 'professional')) AS roleCodes`;
const accountColumns = `
  a.public_id AS accountId, a.display_name AS displayName, a.status,
  a.verification_tier AS verificationTier,
  DATE_FORMAT(a.created_at, '%Y-%m-%dT%H:%i:%s.%f') AS createdAtUtc,
  ${roleList}`;

function safeCount(value) {
  const count = Number(value);
  if (value === null || !Number.isSafeInteger(count) || count < 0) throw new Error('Invalid participant count');
  return count;
}

function utcParameter(value) {
  return value.toISOString().replace('T', ' ').replace('Z', '');
}

function accountSummary(row) {
  return {
    accountId: row.accountId,
    displayName: row.displayName,
    status: row.status,
    verificationTier: Number(row.verificationTier),
    createdAt: new Date(row.createdAtUtc.slice(0, 23) + 'Z').toISOString(),
    roles: row.roleCodes ? row.roleCodes.split(',').filter((role) => roleCodes.includes(role)) : [],
  };
}

class MySqlParticipantDirectory {
  constructor({ pool }) {
    this.pool = pool;
  }

  async list({ name, role, tier, status, offset, limit }) {
    const predicates = [];
    const bindings = [];
    if (name) {
      predicates.push('LOCATE(CAST(LOWER(?) AS BINARY), CAST(LOWER(a.display_name) AS BINARY)) > 0');
      bindings.push(name);
    }
    if (role) {
      predicates.push(`EXISTS (SELECT 1 FROM account_roles r WHERE ${activeRole} AND r.role_code = ?)`);
      bindings.push(role);
    }
    if (tier !== undefined) {
      predicates.push('a.verification_tier = ?');
      bindings.push(tier);
    }
    if (status) {
      predicates.push('a.status = ?');
      bindings.push(status);
    }
    const where = predicates.length ? 'WHERE ' + predicates.join(' AND ') : '';
    const [rows] = await this.pool.execute(
      `SELECT ${accountColumns}
         FROM accounts a
         ${where}
        ORDER BY a.created_at DESC, a.public_id ASC
        LIMIT ? OFFSET ?`,
      [...bindings, limit, offset],
    );
    return rows.map(accountSummary);
  }

  async findByPublicId(accountId) {
    const [rows] = await this.pool.execute(
      `SELECT ${accountColumns},
              a.email_verified_at IS NOT NULL AS emailVerified,
              a.phone_verified_at IS NOT NULL AS phoneVerified
         FROM accounts a
        WHERE a.public_id = ?
        LIMIT 1`,
      [accountId],
    );
    const row = rows[0];
    return row ? {
      ...accountSummary(row),
      emailVerified: Number(row.emailVerified) === 1,
      phoneVerified: Number(row.phoneVerified) === 1,
    } : null;
  }

  async countCreatedBetween(from, to) {
    const [[row]] = await this.pool.execute(
      'SELECT COUNT(*) AS count FROM accounts WHERE created_at >= ? AND created_at < ?',
      [utcParameter(from), utcParameter(to)],
    );
    return safeCount(row.count);
  }

  async getParticipantSummary() {
    const [[row]] = await this.pool.execute(
      `SELECT COUNT(*) AS total,
              COUNT(CASE WHEN a.status = 'active' THEN 1 END) AS activeCount,
              COUNT(CASE WHEN a.status = 'suspended' THEN 1 END) AS suspendedCount,
              ${roleCodes.map((role) => `COUNT(CASE WHEN EXISTS (
                SELECT 1 FROM account_roles r WHERE ${activeRole} AND r.role_code = ?
              ) THEN 1 END) AS ${role}Count`).join(',\n              ')}
         FROM accounts a`,
      roleCodes,
    );
    return {
      totalParticipants: safeCount(row.total),
      accountCounts: { active: safeCount(row.activeCount), suspended: safeCount(row.suspendedCount) },
      roles: Object.fromEntries(roleCodes.map((role) => [role, safeCount(row[role + 'Count'])])),
    };
  }
}

function createMySqlAdminReadRouter({ pool, verification, session, clock }) {
  return createAdminReadRouter({ participants: new MySqlParticipantDirectory({ pool }), verification, session, clock });
}

module.exports = { MySqlParticipantDirectory, createMySqlAdminReadRouter };
