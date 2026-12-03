const { ApiError } = require('../../middleware/api-error');

const businessActions = Object.freeze({
  flag: { code: 'flag', event: 'AD-EVT-014' },
  suspend: { code: 'suspend_listing', event: 'AD-EVT-015' },
  restore: { code: 'restore_listing', event: 'AD-EVT-016' },
});

function mysqlDate(value) {
  const date = value instanceof Date ? value : new Date(value);
  if (!Number.isFinite(date.getTime())) throw new TypeError('Invalid Admin operation timestamp');
  return date.toISOString().replace('T', ' ').replace('Z', '');
}

function businessFromRow(row) {
  if (!row) return null;
  return {
    businessId: row.businessId,
    name: row.name,
    teaser: row.teaser,
    status: row.status,
    flagged: Number(row.flagged) === 1,
    version: String(row.version),
    lastReason: row.lastReason,
  };
}

const businessProjection = `
  b.public_id AS businessId, b.title AS name, b.summary AS teaser,
  CASE WHEN b.listing_suspended_at IS NULL THEN b.status ELSE 'suspended' END AS status,
  EXISTS (SELECT 1 FROM business_moderation_actions flag
           WHERE flag.business_id = b.id AND flag.action_code = 'flag') AS flagged,
  CAST(b.listing_row_version AS CHAR) AS version,
  (SELECT history.reason FROM business_moderation_actions history
    WHERE history.business_id = b.id ORDER BY history.id DESC LIMIT 1) AS lastReason`;

class MySqlAdminOperationsRepository {
  constructor({ pool }) {
    this.pool = pool;
  }

  async findParticipantForUpdate(accountId, transaction) {
    const [rows] = await transaction.execute(
      `SELECT id, public_id AS accountId, status,
              CAST(admin_status_version AS CHAR) AS version
         FROM accounts
        WHERE public_id = ?
        LIMIT 1 FOR UPDATE`,
      [accountId],
    );
    return rows[0] ?? null;
  }

  async setParticipantStatus({ id, expectedVersion, fromStatus, toStatus, at }, transaction) {
    const timestamp = mysqlDate(at);
    const [result] = await transaction.execute(
      `UPDATE accounts
          SET status = ?, suspended_at = ?, admin_status_version = admin_status_version + 1
        WHERE id = ? AND status = ? AND admin_status_version = ?`,
      [toStatus, toStatus === 'suspended' ? timestamp : null, id, fromStatus, expectedVersion],
    );
    return result.affectedRows === 1;
  }

  async revokeParticipantSessions({ accountDbId, revokedAt }, transaction) {
    const [result] = await transaction.execute(
      `UPDATE auth_sessions
          SET revoked_at = ?, revoked_reason = 'admin_suspension'
        WHERE account_id = ? AND revoked_at IS NULL`,
      [mysqlDate(revokedAt), accountDbId],
    );
    return result.affectedRows;
  }

  async getBusinessForUpdate(businessId, transaction) {
    const [rows] = await transaction.execute(
      `SELECT b.id, b.public_id AS businessId, b.title AS name, b.summary AS teaser,
              b.status AS lifecycleStatus,
              b.listing_suspended_at AS listingSuspendedAt,
              CAST(b.listing_row_version AS CHAR) AS version,
              EXISTS (SELECT 1 FROM business_moderation_actions flag
                       WHERE flag.business_id = b.id AND flag.action_code = 'flag') AS flagged
         FROM businesses b
        WHERE b.public_id = ? AND b.status = 'published'
        LIMIT 1 FOR UPDATE`,
      [businessId],
    );
    const row = rows[0];
    if (!row) return null;
    return {
      ...row,
      status: row.listingSuspendedAt === null ? row.lifecycleStatus : 'suspended',
      flagged: Number(row.flagged) === 1,
    };
  }

  async applyBusinessAction({ businessDbId, adminId, action, expectedVersion, reason, at }, transaction) {
    const policy = businessActions[action];
    if (!policy) throw new TypeError('Unsupported Business moderation action');
    const [admins] = await transaction.execute(
      'SELECT id FROM admin_accounts WHERE public_id = ? LIMIT 2',
      [adminId],
    );
    if (admins.length !== 1) throw new Error('Business moderator could not be resolved');
    const timestamp = mysqlDate(at);
    let updateSql;
    let updateBindings;
    if (action === 'suspend') {
      updateSql = `UPDATE businesses SET listing_suspended_at = ?, listing_row_version = listing_row_version + 1
                    WHERE id = ? AND status = 'published' AND listing_suspended_at IS NULL
                      AND listing_row_version = ?`;
      updateBindings = [timestamp, businessDbId, expectedVersion];
    } else if (action === 'restore') {
      updateSql = `UPDATE businesses SET listing_suspended_at = NULL, listing_row_version = listing_row_version + 1
                    WHERE id = ? AND status = 'published' AND listing_suspended_at IS NOT NULL
                      AND listing_row_version = ?`;
      updateBindings = [businessDbId, expectedVersion];
    } else {
      updateSql = `UPDATE businesses SET listing_row_version = listing_row_version + 1
                    WHERE id = ? AND status = 'published' AND listing_row_version = ?`;
      updateBindings = [businessDbId, expectedVersion];
    }
    const [updated] = await transaction.execute(updateSql, updateBindings);
    if (updated.affectedRows !== 1) return false;
    const [inserted] = await transaction.execute(
      `INSERT INTO business_moderation_actions
         (business_id, admin_account_id, action_code, reason, created_at)
       VALUES (?, ?, ?, ?, ?)`,
      [businessDbId, admins[0].id, policy.code, reason, timestamp],
    );
    if (inserted.affectedRows !== 1) throw new Error('Business moderation history was not recorded');
    return true;
  }

  async findBusiness(businessId) {
    const [rows] = await this.pool.execute(
      `SELECT ${businessProjection}
         FROM businesses b
        WHERE b.public_id = ? AND b.status = 'published'
        LIMIT 1`,
      [businessId],
    );
    return businessFromRow(rows[0]);
  }

  async listBusinesses({ offset, limit }) {
    if (!Number.isSafeInteger(offset) || offset < 0 ||
        !Number.isSafeInteger(limit) || limit < 1 || limit > 101) {
      throw new TypeError('Invalid Business page');
    }
    const [rows] = await this.pool.execute(
      `SELECT ${businessProjection}
         FROM businesses b
        WHERE b.status = 'published'
        ORDER BY b.published_at DESC, b.public_id ASC
        LIMIT ? OFFSET ?`,
      [limit, offset],
    );
    return rows.map(businessFromRow);
  }

  async countDecisions(from, to) {
    const [rows] = await this.pool.execute(
      `SELECT COUNT(CASE WHEN status = 'approved' THEN 1 END) AS approved,
              COUNT(CASE WHEN status = 'rejected' THEN 1 END) AS rejected
         FROM verification_requests
        WHERE requested_tier = 1 AND decided_at >= ? AND decided_at < ?`,
      [mysqlDate(from), mysqlDate(to)],
    );
    const approved = Number(rows[0].approved);
    const rejected = Number(rows[0].rejected);
    if (!Number.isSafeInteger(approved) || approved < 0 ||
        !Number.isSafeInteger(rejected) || rejected < 0) {
      throw new Error('Invalid Admin verification metric');
    }
    return { approved, rejected };
  }
}

class MySqlAdminOperationsService {
  constructor({ repository, unitOfWork, auditRepository, clock }) {
    for (const [name, dependency, methods] of [
      ['repository', repository, ['findParticipantForUpdate', 'setParticipantStatus', 'revokeParticipantSessions',
        'getBusinessForUpdate', 'applyBusinessAction', 'listBusinesses', 'findBusiness', 'countDecisions']],
      ['unitOfWork', unitOfWork, ['run']],
      ['auditRepository', auditRepository, ['record', 'listRedacted']],
      ['clock', clock, ['now']],
    ]) {
      if (methods.some((method) => typeof dependency?.[method] !== 'function')) {
        throw new TypeError(`Invalid ${name} dependency`);
      }
    }
    this.repository = repository;
    this.unitOfWork = unitOfWork;
    this.auditRepository = auditRepository;
    this.clock = clock;
  }

  async listBusinesses({ offset, limit }) {
    return this.repository.listBusinesses({ offset, limit });
  }

  async findBusiness(businessId) {
    return this.repository.findBusiness(businessId);
  }

  async listAudit(input) {
    return this.auditRepository.listRedacted(input);
  }

  async countDecisions(from, to) {
    return this.repository.countDecisions(from, to);
  }

  async changeParticipantStatus(input) {
    const { accountId, adminId, action, reason, expectedVersion, requestRef, reauthorize } = input;
    const transition = {
      suspension: { from: 'active', to: 'suspended', event: 'AD-EVT-012' },
      restoration: { from: 'suspended', to: 'active', event: 'AD-EVT-013' },
    }[action];
    if (!transition) throw new TypeError('Unsupported participant status action');
    if (typeof reauthorize !== 'function') throw new TypeError('A transactional authorization check is required');

    return this.unitOfWork.run(async (transaction) => {
      if (await reauthorize(transaction) !== adminId) {
        throw new ApiError(403, 'FORBIDDEN', 'Admin session changed');
      }
      const account = await this.repository.findParticipantForUpdate(accountId, transaction);
      if (!account) throw new ApiError(404, 'NOT_FOUND', 'Participant not found');
      if (String(account.version) !== expectedVersion) {
        throw new ApiError(409, 'STALE_VERSION', 'Reload this account before trying again');
      }
      if (account.status !== transition.from) {
        throw new ApiError(409, 'CONFLICT', 'This account cannot be moved to the requested status');
      }
      const occurredAt = this.clock.now();
      const changed = await this.repository.setParticipantStatus({
        id: account.id, expectedVersion, fromStatus: transition.from, toStatus: transition.to, at: occurredAt,
      }, transaction);
      if (!changed) throw new ApiError(409, 'CONFLICT', 'Participant status changed concurrently');
      if (action === 'suspension') {
        const revoked = await this.repository.revokeParticipantSessions({
          accountDbId: account.id, revokedAt: occurredAt,
        }, transaction);
        if (revoked) {
          await this.auditRepository.record({
            event: 'AD-EVT-004', adminId, targetType: 'participant', targetId: accountId,
            reason: 'account_suspension', revoked, occurredAt, requestRef,
          }, transaction);
        }
      }
      await this.auditRepository.record({
        event: transition.event, adminId, targetType: 'participant', targetId: accountId,
        reason, fromStatus: transition.from, toStatus: transition.to, occurredAt, requestRef,
      }, transaction);
      if (await reauthorize(transaction) !== adminId) {
        throw new ApiError(403, 'FORBIDDEN', 'Admin session changed');
      }
      return { accountId, status: transition.to, version: String(Number(account.version) + 1) };
    });
  }

  async moderateBusiness(input) {
    const { businessId, adminId, action, reason, expectedVersion, requestRef, reauthorize } = input;
    const policy = businessActions[action];
    if (!policy) throw new TypeError('Unsupported Business moderation action');
    if (typeof reauthorize !== 'function') throw new TypeError('A transactional authorization check is required');

    return this.unitOfWork.run(async (transaction) => {
      if (await reauthorize(transaction) !== adminId) {
        throw new ApiError(403, 'FORBIDDEN', 'Admin session changed');
      }
      const business = await this.repository.getBusinessForUpdate(businessId, transaction);
      if (!business) throw new ApiError(404, 'NOT_FOUND', 'Business not found');
      if (String(business.version) !== expectedVersion) {
        throw new ApiError(409, 'STALE_VERSION', 'Reload this Business before trying again');
      }
      if ((action === 'flag' && business.flagged) ||
          (action === 'suspend' && business.status !== 'published') ||
          (action === 'restore' && business.status !== 'suspended')) {
        throw new ApiError(409, 'CONFLICT', 'This moderation action is not available');
      }
      const occurredAt = this.clock.now();
      const applied = await this.repository.applyBusinessAction({
        businessDbId: business.id, adminId, action, expectedVersion, reason, at: occurredAt,
      }, transaction);
      if (!applied) throw new ApiError(409, 'CONFLICT', 'Business listing changed concurrently');
      await this.auditRepository.record({
        event: policy.event, adminId, targetType: 'business', targetId: businessId,
        reason, fromStatus: business.status,
        toStatus: action === 'suspend' ? 'suspended' : action === 'restore' ? 'published' : business.status,
        occurredAt, requestRef,
      }, transaction);
      if (await reauthorize(transaction) !== adminId) {
        throw new ApiError(403, 'FORBIDDEN', 'Admin session changed');
      }
      const status = action === 'suspend' ? 'suspended' : action === 'restore' ? 'published' : business.status;
      return {
        businessId, name: business.name ?? null, teaser: business.teaser ?? null, status,
        flagged: business.flagged || action === 'flag',
        version: String(Number(business.version) + 1), lastReason: reason,
      };
    });
  }
}

module.exports = {
  MySqlAdminOperationsRepository,
  MySqlAdminOperationsService,
  businessActions,
};
