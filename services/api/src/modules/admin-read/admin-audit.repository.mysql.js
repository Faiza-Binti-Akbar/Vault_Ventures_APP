const eventCodes = new Map([
  ['admin.auth.session.created', 'AD-EVT-001'],
  ['admin.auth.password.rejected', 'AD-EVT-002'],
  ['admin.auth.totp.rejected', 'AD-EVT-002'],
  ['admin.auth.totp.replay_rejected', 'AD-EVT-002'],
  ['admin.auth.recovery_code.rejected', 'AD-EVT-002'],
  ['admin.auth.session.revoked:logout', 'AD-EVT-003'],
  ['admin.auth.session.revoked', 'AD-EVT-004'],
  ['admin.auth.sessions.revoked', 'AD-EVT-004'],
]);

const targetTables = Object.freeze({
  admin: 'admin_accounts',
  participant: 'accounts',
  business: 'businesses',
  verification: 'verification_requests',
});

const summaryKeys = ['fromStatus', 'toStatus', 'fromTier', 'toTier', 'count', 'revoked'];
const summaryTypes = {
  fromStatus: 'string',
  toStatus: 'string',
  fromTier: 'number',
  toTier: 'number',
  count: 'number',
  revoked: 'number',
};

function requiredString(value, name, maximum = 255) {
  if (typeof value !== 'string' || value.length < 1 || value.length > maximum) {
    throw new TypeError(`Invalid ${name}`);
  }
  return value;
}

function mysqlDate(value) {
  const date = value instanceof Date ? value : new Date(value);
  if (!Number.isFinite(date.getTime())) throw new TypeError('Invalid audit timestamp');
  return date.toISOString().replace('T', ' ').replace('Z', '');
}

function normalizedSummary(event) {
  const result = {};
  for (const key of summaryKeys) {
    if (event[key] === undefined) continue;
    if (typeof event[key] !== summaryTypes[key] ||
        (typeof event[key] === 'number' && !Number.isSafeInteger(event[key]))) {
      throw new TypeError(`Invalid audit summary field: ${key}`);
    }
    result[key] = event[key];
  }
  return Object.keys(result).length ? JSON.stringify(result) : null;
}

function actionCode(event) {
  const key = `${event.event}:${event.reason === 'logout' ? 'logout' : ''}`;
  return eventCodes.get(key) ?? eventCodes.get(event.event) ?? requiredString(event.event, 'audit action', 60);
}

function resultCode(event) {
  if (event.result !== undefined) return requiredString(event.result, 'audit result', 20);
  return /(?:rejected|failed|denied|rate_limited)$/.test(event.event) ? 'failure' : 'success';
}

function targetOf(event) {
  if (event.targetId !== undefined && event.targetId !== null) {
    const type = requiredString(event.targetType, 'audit target type', 40);
    if (!Object.hasOwn(targetTables, type)) throw new TypeError('Unsupported audit target type');
    return { type, publicId: requiredString(event.targetId, 'audit target reference') };
  }
  if (event.requestId !== undefined && event.requestId !== null) {
    return { type: 'verification', publicId: requiredString(event.requestId, 'verification reference') };
  }
  if (event.adminId) return { type: 'admin', publicId: requiredString(event.adminId, 'Admin reference') };
  return { type: 'admin', publicId: null };
}

class MySqlAdminAuditRepository {
  constructor({ pool }) {
    this.pool = pool;
  }

  async record(event, transaction = this.pool) {
    if (!event || typeof event !== 'object' || Array.isArray(event)) {
      throw new TypeError('An Admin audit event is required');
    }
    const action = actionCode(event);
    const actorType = event.adminId ? 'admin' : 'system';
    const target = targetOf(event);
    let actorRef = null;
    let targetRef = null;

    if (event.adminId) {
      const [actors] = await transaction.execute(
        'SELECT id FROM admin_accounts WHERE public_id = ? LIMIT 2',
        [requiredString(event.adminId, 'Admin reference')],
      );
      if (actors.length !== 1) throw new Error('Admin audit actor could not be resolved');
      actorRef = actors[0].id;
    }
    if (target.publicId !== null) {
      const table = targetTables[target.type];
      const [targets] = await transaction.execute(
        `SELECT id FROM ${table} WHERE public_id = ? LIMIT 2`,
        [target.publicId],
      );
      if (targets.length !== 1) throw new Error('Admin audit target could not be resolved');
      targetRef = targets[0].id;
    }

    const reason = event.reason === undefined || event.reason === null
      ? null
      : requiredString(event.reason, 'audit reason', 65535);
    const requestRef = event.requestRef === undefined || event.requestRef === null
      ? null
      : requiredString(event.requestRef, 'audit request reference', 64);
    const [insert] = await transaction.execute(
      `INSERT INTO audit_log_entries
         (actor_type, actor_ref, actor_active_role, action_code, target_type, target_ref,
          result, reason, change_summary, request_ref, occurred_at)
       VALUES (?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [actorType, actorRef, action, target.type, targetRef, resultCode(event), reason,
        normalizedSummary(event), requestRef, mysqlDate(event.occurredAt)],
    );
    return { insertId: insert.insertId };
  }

  async listRedacted({ q = '', event, targetType, from, to, page = 1, limit = 25 }) {
    if (!Number.isSafeInteger(page) || page < 1 || !Number.isSafeInteger(limit) ||
        limit < 1 || limit > 100) throw new TypeError('Invalid audit pagination');
    if (typeof q !== 'string' || [...q].length > 120) throw new TypeError('Invalid audit search');
    const clauses = [];
    const bindings = [];
    if (q) {
      clauses.push(`(LOCATE(LOWER(?), LOWER(l.action_code)) > 0
        OR LOCATE(LOWER(?), LOWER(COALESCE(actor_admin.public_id, actor_account.public_id, ''))) > 0
        OR LOCATE(LOWER(?), LOWER(COALESCE(target_admin.public_id, target_account.public_id,
             target_business.public_id, target_verification.public_id, ''))) > 0)`);
      bindings.push(q, q, q);
    }
    if (event) {
      clauses.push('l.action_code = ?');
      bindings.push(requiredString(event, 'audit event', 60));
    }
    if (targetType) {
      if (!Object.hasOwn(targetTables, targetType)) throw new TypeError('Unsupported audit target filter');
      clauses.push('l.target_type = ?');
      bindings.push(targetType);
    }
    if (from) {
      clauses.push('l.occurred_at >= ?');
      bindings.push(mysqlDate(from));
    }
    if (to) {
      clauses.push('l.occurred_at < ?');
      bindings.push(mysqlDate(to));
    }
    const where = clauses.length ? 'WHERE ' + clauses.join(' AND ') : '';
    const offset = (page - 1) * limit;
    if (!Number.isSafeInteger(offset)) throw new TypeError('Invalid audit page');
    const [rows] = await this.pool.execute(
      `SELECT l.action_code AS event,
              COALESCE(actor_admin.public_id, actor_account.public_id) AS actor,
              CASE l.target_type
                WHEN 'admin' THEN target_admin.public_id
                WHEN 'participant' THEN target_account.public_id
                WHEN 'business' THEN target_business.public_id
                WHEN 'verification' THEN target_verification.public_id
                ELSE NULL END AS targetId,
              l.target_type AS targetType,
              DATE_FORMAT(l.occurred_at, '%Y-%m-%dT%H:%i:%s.%fZ') AS occurredAtUtc,
              JSON_UNQUOTE(JSON_EXTRACT(l.change_summary, '$.fromStatus')) AS fromStatus,
              JSON_UNQUOTE(JSON_EXTRACT(l.change_summary, '$.toStatus')) AS toStatus
         FROM audit_log_entries l
         LEFT JOIN admin_accounts actor_admin
           ON l.actor_type = 'admin' AND actor_admin.id = l.actor_ref
         LEFT JOIN accounts actor_account
           ON l.actor_type = 'account' AND actor_account.id = l.actor_ref
         LEFT JOIN admin_accounts target_admin
           ON l.target_type = 'admin' AND target_admin.id = l.target_ref
         LEFT JOIN accounts target_account
           ON l.target_type = 'participant' AND target_account.id = l.target_ref
         LEFT JOIN businesses target_business
           ON l.target_type = 'business' AND target_business.id = l.target_ref
         LEFT JOIN verification_requests target_verification
           ON l.target_type = 'verification' AND target_verification.id = l.target_ref
        ${where}
        ORDER BY l.occurred_at DESC, l.id DESC
        LIMIT ? OFFSET ?`,
      [...bindings, limit + 1, offset],
    );
    return rows.map((row) => ({
      event: row.event,
      actor: row.actor ?? null,
      targetId: row.targetId ?? null,
      targetType: row.targetType,
      occurredAt: new Date(row.occurredAtUtc.slice(0, 23) + 'Z').toISOString(),
      ...(row.fromStatus !== null && row.fromStatus !== undefined && { fromStatus: row.fromStatus }),
      ...(row.toStatus !== null && row.toStatus !== undefined && { toStatus: row.toStatus }),
    }));
  }

  async latestFive() {
    const rows = await this.listRedacted({ limit: 5 });
    return rows.slice(0, 5);
  }
}

module.exports = { MySqlAdminAuditRepository };
