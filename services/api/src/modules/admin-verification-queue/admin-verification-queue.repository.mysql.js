function safeCount(value) {
  const count = Number(value);
  if (value === null || !Number.isSafeInteger(count) || count < 0) {
    throw new Error('Invalid verification count');
  }
  return count;
}

function toMysqlDate(value) {
  const date = value instanceof Date ? value : new Date(value);
  if (!Number.isFinite(date.getTime())) throw new TypeError('Invalid verification timestamp');
  return date.toISOString().replace('T', ' ').replace('Z', '');
}

function mapRequest(row) {
  if (!row) return null;
  return {
    requestId: row.requestId,
    applicantDisplayName: row.applicantDisplayName,
    applicantSuspended: row.applicantStatus === 'suspended',
    applicantTier: Number(row.applicantTier),
    requestedTier: Number(row.requestedTier),
    status: row.status,
    submittedAt: new Date(row.submittedAtUtc.slice(0, 23) + 'Z').toISOString(),
    applicantNotes: row.applicantNotes,
    decisionReason: row.decisionReason,
    decidedAt: row.decidedAtUtc
      ? new Date(row.decidedAtUtc.slice(0, 23) + 'Z').toISOString()
      : null,
    version: row.version,
  };
}

const requestProjection = `
  r.public_id AS requestId, a.display_name AS applicantDisplayName, a.status AS applicantStatus,
  a.verification_tier AS applicantTier, r.requested_tier AS requestedTier, r.status,
  DATE_FORMAT(r.submitted_at, '%Y-%m-%dT%H:%i:%s.%fZ') AS submittedAtUtc,
  r.applicant_notes AS applicantNotes, r.decision_reason AS decisionReason,
  CASE WHEN r.decided_at IS NULL THEN NULL
       ELSE DATE_FORMAT(r.decided_at, '%Y-%m-%dT%H:%i:%s.%fZ') END AS decidedAtUtc,
  CAST(r.row_version AS CHAR) AS version`;

class MySqlAdminVerificationRepository {
  constructor({ pool }) {
    this.pool = pool;
  }

  async listPending({ from, to, after, limit }) {
    if (!Number.isSafeInteger(limit) || limit < 1 || limit > 101) {
      throw new TypeError('Invalid verification page size');
    }
    const predicates = ["r.requested_tier = 1", "r.status = 'pending'"];
    const bindings = [];
    if (from) {
      predicates.push('r.submitted_at >= ?');
      bindings.push(toMysqlDate(from));
    }
    if (to) {
      predicates.push('r.submitted_at < ?');
      bindings.push(toMysqlDate(to));
    }
    if (after) {
      if (typeof after.requestId !== 'string' || typeof after.submittedAt !== 'string') {
        throw new TypeError('Invalid verification cursor position');
      }
      predicates.push('(r.submitted_at > ? OR (r.submitted_at = ? AND r.public_id > ?))');
      bindings.push(toMysqlDate(after.submittedAt), toMysqlDate(after.submittedAt), after.requestId);
    }
    const [rows] = await this.pool.execute(
      `SELECT ${requestProjection}
         FROM verification_requests r
         JOIN accounts a ON a.id = r.account_id
        WHERE ${predicates.join(' AND ')}
        ORDER BY r.submitted_at ASC, r.public_id ASC
        LIMIT ?`,
      [...bindings, limit],
    );
    return rows.map(mapRequest);
  }

  async findById(requestId) {
    const [rows] = await this.pool.execute(
      `SELECT ${requestProjection}
         FROM verification_requests r
         JOIN accounts a ON a.id = r.account_id
        WHERE r.public_id = ?
        LIMIT 1`,
      [requestId],
    );
    return mapRequest(rows[0]);
  }

  async getForUpdate(requestId, transaction) {
    const [requestRows] = await transaction.execute(
      'SELECT id, account_id AS accountId FROM verification_requests WHERE public_id = ? LIMIT 1',
      [requestId],
    );
    const request = requestRows[0];
    if (!request) return null;

    const [accountRows] = await transaction.execute(
      'SELECT id FROM accounts WHERE id = ? FOR UPDATE',
      [request.accountId],
    );
    if (!accountRows[0]) return null;
    const [lockedRequestRows] = await transaction.execute(
      `SELECT id FROM verification_requests
        WHERE id = ? AND account_id = ? LIMIT 1 FOR UPDATE`,
      [request.id, request.accountId],
    );
    if (!lockedRequestRows[0]) return null;
    const [rows] = await transaction.execute(
      `SELECT ${requestProjection}
         FROM verification_requests r
         JOIN accounts a ON a.id = r.account_id
        WHERE r.id = ?`,
      [request.id],
    );
    return mapRequest(rows[0]);
  }

  async applyDecision({ requestId, expectedVersion, status, reason, decidedAt, adminId }, transaction) {
    const [requestRows] = await transaction.execute(
      `SELECT r.id, r.account_id AS accountId
         FROM verification_requests r
        WHERE r.public_id = ? LIMIT 1`,
      [requestId],
    );
    const request = requestRows[0];
    if (!request) throw new Error('Locked verification request disappeared');
    const [adminRows] = await transaction.execute(
      'SELECT id FROM admin_accounts WHERE public_id = ? LIMIT 2',
      [adminId],
    );
    if (adminRows.length !== 1) throw new Error('Verification reviewer could not be resolved');

    if (status === 'approved') {
      const [tierResult] = await transaction.execute(
        `UPDATE accounts SET verification_tier = 1
          WHERE id = ? AND status = 'active' AND verification_tier = 0`,
        [request.accountId],
      );
      if (tierResult.affectedRows !== 1) throw new Error('Locked applicant tier changed unexpectedly');
    } else if (status !== 'rejected' && status !== 'more_information_requested') {
      throw new TypeError('Unsupported Admin verification decision');
    }

    const [result] = await transaction.execute(
      `UPDATE verification_requests
          SET status = ?, decided_at = ?, decided_by_admin_id = ?,
              decision_reason = ?, row_version = row_version + 1
        WHERE id = ? AND row_version = ? AND status = 'pending'`,
      [status, toMysqlDate(decidedAt), adminRows[0].id, reason, request.id, expectedVersion],
    );
    if (result.affectedRows !== 1) throw new Error('Locked verification decision did not apply');

    const [rows] = await transaction.execute(
      `SELECT ${requestProjection}
         FROM verification_requests r
         JOIN accounts a ON a.id = r.account_id
        WHERE r.id = ?`,
      [request.id],
    );
    return mapRequest(rows[0]);
  }

  async getPendingSummary() {
    const [[row]] = await this.pool.execute(
      `SELECT COUNT(*) AS count,
              DATE_FORMAT(MIN(submitted_at), '%Y-%m-%dT%H:%i:%s.%fZ') AS oldestSubmittedAtUtc
         FROM verification_requests
        WHERE requested_tier = 1 AND status = 'pending'`,
    );
    return {
      count: safeCount(row.count),
      oldestSubmittedAt: row.oldestSubmittedAtUtc
        ? new Date(row.oldestSubmittedAtUtc.slice(0, 23) + 'Z').toISOString()
        : null,
    };
  }

  async countDecisions(from, to) {
    const [[row]] = await this.pool.execute(
      `SELECT COUNT(CASE WHEN status = 'approved' THEN 1 END) AS approved,
              COUNT(CASE WHEN status = 'rejected' THEN 1 END) AS rejected
         FROM verification_requests
        WHERE requested_tier = 1 AND decided_at >= ? AND decided_at < ?`,
      [toMysqlDate(from), toMysqlDate(to)],
    );
    return { approved: safeCount(row.approved), rejected: safeCount(row.rejected) };
  }
}

module.exports = { MySqlAdminVerificationRepository };
