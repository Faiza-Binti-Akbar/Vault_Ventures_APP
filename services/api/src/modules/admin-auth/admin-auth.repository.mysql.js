const { randomBytes, randomUUID } = require('node:crypto');
const { createAdminPasswordVerificationService, RECOVERY_CODE_COUNT } = require('./admin-auth.domain');

const utc = (date) => date.toISOString().replace('T', ' ').replace('Z', '');
const ADMIN_SESSION_IDLE_MS = 15 * 60 * 1000;

function credentialHashBytes(value) {
  if (typeof value !== 'string' || !/^[a-f0-9]{64}$/.test(value)) {
    throw new TypeError('Admin session credential hash must be a SHA-256 digest');
  }
  return Buffer.from(value, 'hex');
}

function sessionDate(value, name) {
  const date = value instanceof Date
    ? value
    : new Date(typeof value === 'string' && /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}(?:\.\d{1,3})?$/.test(value)
      ? value.replace(' ', 'T') + 'Z'
      : value);
  if (!Number.isFinite(date.getTime())) throw new TypeError(`Invalid ${name}`);
  return date;
}

function mysqlDate(value, name) {
  return utc(sessionDate(value, name));
}

function absoluteDate(value) {
  return sessionDate(value, 'session expiry');
}

function idleExpiry(lastSeenAt, expiresAt) {
  return new Date(Math.min(
    sessionDate(lastSeenAt, 'last seen').getTime() + ADMIN_SESSION_IDLE_MS,
    absoluteDate(expiresAt).getTime(),
  ));
}

async function lockActiveAccount(transaction, adminId) {
  const account = await lockAccount(transaction, adminId);
  return account?.status === 'active' ? account : null;
}

async function lockAccount(transaction, adminId) {
  const [[account]] = await transaction.execute(
    `SELECT CAST(id AS CHAR) AS id, status, totp_reenrollment_required AS reenrollmentRequired
       FROM admin_accounts
      WHERE public_id = ?
      FOR UPDATE`,
    [adminId],
  );
  return account ?? null;
}

function factorBinding(factorId) {
  if (typeof factorId !== 'string' || !/^[0-9a-f]{32}$/.test(factorId)) throw new TypeError('Invalid factor identifier');
  return Buffer.from(factorId, 'hex');
}

function envelopeBindings({ factorId, ciphertext, nonce, tag, keyVersion }) {
  if (!Buffer.isBuffer(ciphertext) || ciphertext.length < 1 || ciphertext.length > 512 ||
      !Buffer.isBuffer(nonce) || nonce.length !== 12 || !Buffer.isBuffer(tag) || tag.length !== 16 ||
      typeof keyVersion !== 'string' || !keyVersion.length || [...keyVersion].length > 64) {
    throw new TypeError('Invalid sealed factor');
  }
  return [factorBinding(factorId), ciphertext, nonce, tag, keyVersion];
}

function stepValue(step) {
  if (!Number.isSafeInteger(step) || step < 0) throw new TypeError('Invalid TOTP step');
  return step;
}

class MySqlAdminAccountRepository {
  constructor({ pool }) {
    this.pool = pool;
  }

  async findByEmail(email) {
    const [rows] = await this.pool.execute(
      `SELECT public_id AS id, password_hash AS passwordHash, status
         FROM admin_accounts
        WHERE email = ?
        LIMIT 2`,
      [email],
    );
    return rows.length === 1 ? rows[0] : null;
  }

  async findById(adminId, transaction = this.pool) {
    const [[row]] = await transaction.execute(
      `SELECT public_id AS id, status, totp_reenrollment_required AS totpReenrollmentRequired
         FROM admin_accounts WHERE public_id = ? LIMIT 1`,
      [adminId],
    );
    return row ? { ...row, totpReenrollmentRequired: Number(row.totpReenrollmentRequired) === 1 } : null;
  }

  async setTotpReenrollmentRequiredAtomically({ adminId }, transaction) {
    const account = await lockActiveAccount(transaction, adminId);
    if (!account) return false;
    await transaction.execute('UPDATE admin_accounts SET totp_reenrollment_required = TRUE WHERE id = ?', [account.id]);
    await transaction.execute('DELETE FROM admin_totp_factors WHERE admin_account_id = ?', [account.id]);
    return true;
  }
}

class MySqlAdminTotpRepository {
  constructor({ pool }) {
    this.pool = pool;
  }

  async findEncryptedSecret(adminId) {
    const [[factor]] = await this.pool.execute(
      `SELECT LOWER(HEX(f.factor_id)) AS factorId, f.secret_ciphertext AS ciphertext,
              f.nonce, f.authentication_tag AS tag, f.key_version AS keyVersion
         FROM admin_totp_factors f
         JOIN admin_accounts a ON a.id = f.admin_account_id
        WHERE a.public_id = ? AND a.status = 'active' AND a.totp_reenrollment_required = FALSE
        LIMIT 1`,
      [adminId],
    );
    return factor ?? null;
  }

  async consumeStepAtomically({ adminId, factorId, step }, transaction) {
    const id = factorBinding(factorId);
    const value = stepValue(step);
    const account = await lockActiveAccount(transaction, adminId);
    if (!account || Number(account.reenrollmentRequired) !== 0) return false;
    const [result] = await transaction.execute(
      `UPDATE admin_totp_factors SET last_accepted_step = ?
        WHERE admin_account_id = ? AND factor_id = ?
          AND (last_accepted_step IS NULL OR last_accepted_step < ?)`,
      [value, account.id, id, value],
    );
    return result.affectedRows === 1;
  }

  async activateFactorAtomically(input, transaction) {
    // The caller must claim a verified, single-use enrollment proof in this transaction.
    const { adminId, expectedFactorId, expectedReenrollmentRequired, sealed, enrolledAt, acceptedStep } = input;
    const fields = envelopeBindings(sealed);
    if (typeof expectedReenrollmentRequired !== 'boolean' || expectedFactorId === sealed.factorId ||
        (expectedFactorId !== null && (typeof expectedFactorId !== 'string' || !/^[a-f0-9]{32}$/.test(expectedFactorId)))) {
      throw new TypeError('Invalid TOTP enrollment precondition');
    }
    const enrollmentFields = [...fields, stepValue(acceptedStep), utc(enrolledAt)];
    const account = await lockActiveAccount(transaction, adminId);
    if (!account || Number(account.reenrollmentRequired) !== Number(expectedReenrollmentRequired)) return false;
    const [[current]] = await transaction.execute(
      'SELECT LOWER(HEX(factor_id)) AS factorId FROM admin_totp_factors WHERE admin_account_id = ? FOR UPDATE',
      [account.id],
    );
    if ((current?.factorId ?? null) !== expectedFactorId) return false;
    if (current) {
      await transaction.execute(
        `UPDATE admin_totp_factors
            SET factor_id = ?, secret_ciphertext = ?, nonce = ?, authentication_tag = ?,
                key_version = ?, last_accepted_step = ?, enrolled_at = ?
          WHERE admin_account_id = ?`,
        [...enrollmentFields, account.id],
      );
    } else {
      await transaction.execute(
        `INSERT INTO admin_totp_factors
           (factor_id, secret_ciphertext, nonce, authentication_tag, key_version,
            last_accepted_step, enrolled_at, admin_account_id)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [...enrollmentFields, account.id],
      );
    }
    await transaction.execute('UPDATE admin_accounts SET totp_reenrollment_required = FALSE WHERE id = ?', [account.id]);
    return true;
  }

  async rotateCiphertextAtomically({ adminId, expectedKeyVersion, sealed }, transaction) {
    const [factorId, ciphertext, nonce, tag, keyVersion] = envelopeBindings(sealed);
    if (typeof expectedKeyVersion !== 'string' || !expectedKeyVersion.length) throw new TypeError('Previous key version is required');
    if (expectedKeyVersion === keyVersion) return false;
    const account = await lockActiveAccount(transaction, adminId);
    if (!account || Number(account.reenrollmentRequired) !== 0) return false;
    const [result] = await transaction.execute(
      `UPDATE admin_totp_factors
          SET secret_ciphertext = ?, nonce = ?, authentication_tag = ?, key_version = ?
        WHERE admin_account_id = ? AND factor_id = ? AND key_version = ?`,
      [ciphertext, nonce, tag, keyVersion, account.id, factorId, expectedKeyVersion],
    );
    return result.affectedRows === 1;
  }
}

class MySqlAdminRecoveryCodeRepository {
  constructor({ pool }) {
    this.pool = pool;
  }

  async replaceCodesAtomically({ adminId, codeHashes, issuedAt }, transaction) {
    if (!Array.isArray(codeHashes) || codeHashes.length !== RECOVERY_CODE_COUNT ||
        new Set(codeHashes).size !== RECOVERY_CODE_COUNT ||
        codeHashes.some((hash) => typeof hash !== 'string' || !hash.length || [...hash].length > 255)) {
      throw new TypeError('Exactly ten distinct recovery hashes are required');
    }
    const timestamp = utc(issuedAt);
    const generation = randomBytes(16);
    const account = await lockActiveAccount(transaction, adminId);
    if (!account || Number(account.reenrollmentRequired) !== 0) {
      throw new Error('Active, enrolled Admin account is required for recovery generation');
    }
    await transaction.execute(
      'UPDATE admin_recovery_codes SET revoked_at = ? WHERE admin_account_id = ? AND revoked_at IS NULL',
      [timestamp, account.id],
    );
    const [result] = await transaction.execute(
      `INSERT INTO admin_recovery_codes (admin_account_id, generation_id, slot, code_hash, issued_at)
       VALUES ${codeHashes.map(() => '(?, ?, ?, ?, ?)').join(', ')}`,
      codeHashes.flatMap((hash, index) => [account.id, generation, index + 1, hash, timestamp]),
    );
    if (result.affectedRows !== RECOVERY_CODE_COUNT) throw new Error('Incomplete recovery generation');
  }

  async listActiveCodeHashes(adminId) {
    const [rows] = await this.pool.execute(
      `SELECT r.code_hash AS codeHash
         FROM admin_recovery_codes r JOIN admin_accounts a ON a.id = r.admin_account_id
        WHERE a.public_id = ? AND a.status = 'active' AND r.consumed_at IS NULL AND r.revoked_at IS NULL
        LIMIT ?`,
      [adminId, RECOVERY_CODE_COUNT + 1],
    );
    if (rows.length > RECOVERY_CODE_COUNT) throw new Error('Invalid active recovery generation');
    return rows.map(({ codeHash }) => codeHash);
  }

  async consumeCodeAtomically({ adminId, codeHash, consumedAt }, transaction) {
    const account = await lockActiveAccount(transaction, adminId);
    if (!account) return false;
    const [result] = await transaction.execute(
      `UPDATE admin_recovery_codes SET consumed_at = ?
        WHERE admin_account_id = ? AND code_hash = ?
          AND consumed_at IS NULL AND revoked_at IS NULL`,
      [utc(consumedAt), account.id, codeHash],
    );
    if (result.affectedRows > 1) throw new Error('Multiple recovery rows matched');
    return result.affectedRows === 1;
  }
}

class MySqlAdminSessionRepository {
  constructor({ pool }) {
    this.pool = pool;
  }

  async createSession({ adminId, credentialHash, issuedAt, lastSeenAt, absoluteExpiresAt }, transaction) {
    const hash = credentialHashBytes(credentialHash);
    const account = await lockActiveAccount(transaction, adminId);
    if (!account) return null;
    const id = randomUUID();
    await transaction.execute(
      `INSERT INTO auth_sessions
         (public_id, family_id, account_id, refresh_token_hash, admin_account_id,
          admin_credential_hash, admin_last_seen_at, issued_at, expires_at)
       VALUES (?, NULL, NULL, NULL, ?, ?, ?, ?, ?)`,
      [id, account.id, hash, mysqlDate(lastSeenAt, 'last seen'),
        mysqlDate(issuedAt, 'issued at'), mysqlDate(absoluteExpiresAt, 'absolute expiry')],
    );
    return { id };
  }

  async findByCredentialHash(credentialHash) {
    const [rows] = await this.pool.execute(
      `SELECT s.public_id AS id, a.public_id AS adminId,
              DATE_FORMAT(s.admin_last_seen_at, '%Y-%m-%d %H:%i:%s.%f') AS lastSeenAt,
              DATE_FORMAT(s.expires_at, '%Y-%m-%d %H:%i:%s.%f') AS absoluteExpiresAt,
              CASE WHEN s.revoked_at IS NULL THEN NULL
                   ELSE DATE_FORMAT(s.revoked_at, '%Y-%m-%d %H:%i:%s.%f') END AS revokedAt
         FROM auth_sessions s
         JOIN admin_accounts a ON a.id = s.admin_account_id
        WHERE s.admin_credential_hash = ? AND s.admin_account_id IS NOT NULL
        LIMIT 2`,
      [credentialHashBytes(credentialHash)],
    );
    if (rows.length > 1) throw new Error('Admin session credential is not unique');
    const row = rows[0];
    if (!row) return null;
    return {
      ...row,
      lastSeenAt: sessionDate(row.lastSeenAt, 'last seen'),
      absoluteExpiresAt: absoluteDate(row.absoluteExpiresAt),
      idleExpiresAt: idleExpiry(row.lastSeenAt, row.absoluteExpiresAt),
      revokedAt: row.revokedAt === null ? null : sessionDate(row.revokedAt, 'revocation time'),
    };
  }

  async touchIfActiveAtomically({
    sessionId, adminId, at, absoluteExpiresAt,
  }, transaction) {
    const account = await lockActiveAccount(transaction, adminId);
    if (!account) return false;
    const timestamp = mysqlDate(at, 'session activity');
    const [[session]] = await transaction.execute(
      `SELECT DATE_FORMAT(admin_last_seen_at, '%Y-%m-%d %H:%i:%s.%f') AS lastSeenAt,
              DATE_FORMAT(expires_at, '%Y-%m-%d %H:%i:%s.%f') AS expiresAt
         FROM auth_sessions
        WHERE public_id = ? AND admin_account_id = ?
          AND admin_credential_hash IS NOT NULL AND revoked_at IS NULL
        LIMIT 1 FOR UPDATE`,
      [sessionId, account.id],
    );
    if (!session) return false;
    const expiresAt = sessionDate(session.expiresAt, 'session expiry');
    const lastSeenAt = sessionDate(session.lastSeenAt, 'last seen');
    const nowAt = sessionDate(at, 'session activity');
    if (expiresAt.getTime() !== absoluteDate(absoluteExpiresAt).getTime() ||
        expiresAt <= nowAt || lastSeenAt.getTime() + ADMIN_SESSION_IDLE_MS <= nowAt.getTime()) return false;
    if (lastSeenAt < nowAt) {
      const [result] = await transaction.execute(
        `UPDATE auth_sessions SET admin_last_seen_at = ?
          WHERE public_id = ? AND admin_account_id = ? AND revoked_at IS NULL`,
        [timestamp, sessionId, account.id],
      );
      return result.affectedRows === 1;
    }
    return true;
  }

  async revokeSession({ sessionId, revokedAt, reason }, transaction) {
    if (typeof reason !== 'string' || !reason.length || reason.length > 40) {
      throw new TypeError('Invalid Admin session revocation reason');
    }
    const [rows] = await transaction.execute(
      `SELECT admin_account_id AS adminAccountId
         FROM auth_sessions
        WHERE public_id = ? AND admin_account_id IS NOT NULL
        LIMIT 1`,
      [sessionId],
    );
    const accountId = rows[0]?.adminAccountId;
    if (accountId === undefined) return false;
    const [[account]] = await transaction.execute(
      'SELECT id FROM admin_accounts WHERE id = ? FOR UPDATE',
      [accountId],
    );
    if (!account) return false;
    const [result] = await transaction.execute(
      `UPDATE auth_sessions
          SET revoked_at = ?, revoked_reason = ?
        WHERE public_id = ? AND admin_account_id = ? AND revoked_at IS NULL`,
      [mysqlDate(revokedAt, 'revocation time'), reason, sessionId, account.id],
    );
    return result.affectedRows === 1;
  }

  async revokeAllForAdmin({ adminId, revokedAt, reason }, transaction) {
    if (typeof reason !== 'string' || !reason.length || reason.length > 40) {
      throw new TypeError('Invalid Admin session revocation reason');
    }
    const account = await lockAccount(transaction, adminId);
    if (!account) return 0;
    const [result] = await transaction.execute(
      `UPDATE auth_sessions
          SET revoked_at = ?, revoked_reason = ?
        WHERE admin_account_id = ? AND admin_credential_hash IS NOT NULL
          AND revoked_at IS NULL`,
      [mysqlDate(revokedAt, 'revocation time'), reason, account.id],
    );
    return result.affectedRows;
  }
}

class MySqlAdminUnitOfWork {
  constructor({ pool }) {
    this.pool = pool;
  }

  async run(work) {
    const connection = await this.pool.getConnection();
    let reusable = true;
    try {
      try {
        await connection.beginTransaction();
      } catch (error) {
        reusable = false;
        connection.destroy();
        throw error;
      }
      try {
        const result = await work(connection);
        await connection.commit();
        return result;
      } catch (error) {
        try {
          await connection.rollback();
        } catch (rollbackError) {
          reusable = false;
          connection.destroy();
          throw new AggregateError([error, rollbackError], 'Admin transaction rollback failed');
        }
        throw error;
      }
    } finally {
      if (reusable) connection.release();
    }
  }
}

function createMySqlAdminPasswordVerificationService({ pool, auditRepository, clock, dummyPasswordHash }) {
  return createAdminPasswordVerificationService({
    adminAccountRepository: new MySqlAdminAccountRepository({ pool }),
    auditRepository,
    clock,
    dummyPasswordHash,
  });
}

module.exports = {
  MySqlAdminAccountRepository,
  MySqlAdminTotpRepository,
  MySqlAdminRecoveryCodeRepository,
  MySqlAdminSessionRepository,
  MySqlAdminUnitOfWork,
  createMySqlAdminPasswordVerificationService,
};
