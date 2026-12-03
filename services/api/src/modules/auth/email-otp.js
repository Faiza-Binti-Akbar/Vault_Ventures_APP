const { createHmac, randomInt, randomUUID, timingSafeEqual } = require('node:crypto');
const { ApiError } = require('../../middleware/api-error');

const VERSION = '20261130120000_participant_email_otp';
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const TTL = 10 * MINUTE;
const unavailable = () => new ApiError(503, 'EMAIL_DELIVERY_UNAVAILABLE', 'Email verification is currently unavailable.');

function createEmailOtpHandlers({ getPool, delivery, key }) {
  function mac(accountId, email, nonce, code) {
    return createHmac('sha256', key).update(JSON.stringify(['email-verification', String(accountId), email, nonce, code])).digest();
  }

  async function transaction(req, operation) {
    if (!delivery.available || !Buffer.isBuffer(key) || key.length < 32) throw unavailable();
    const pool = getPool();
    const [ready] = await pool.execute('SELECT version FROM schema_migrations WHERE version = ?', [VERSION]);
    if (!ready.length) throw unavailable();
    const connection = await pool.getConnection();
    const id = req.auth.participant.account_db_id;
    try {
      await connection.beginTransaction();
      const [[account]] = await connection.execute(
        'SELECT email, email_verified_at, status FROM accounts WHERE id = ? FOR UPDATE', [id],
      );
      if (account?.status !== 'active') throw new ApiError(403, 'ACCOUNT_UNAVAILABLE', 'Account is unavailable.');
      const [[clock]] = await connection.query('SELECT FLOOR(UNIX_TIMESTAMP(CURRENT_TIMESTAMP(3)) * 1000) AS now_ms');
      const result = account.email_verified_at
        ? { verified: true }
        : await operation(connection, id, account.email, Number(clock.now_ms));
      await connection.commit();
      return result;
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
  }

  async function recordAttempt(db, id, kind, now, limit, cooldown = 0) {
    await db.execute('DELETE FROM participant_email_otp_events WHERE account_id = ? AND event_kind = ? AND occurred_ms <= ?', [id, kind, now - HOUR]);
    const [events] = await db.execute('SELECT occurred_ms FROM participant_email_otp_events WHERE account_id = ? AND event_kind = ? ORDER BY occurred_ms', [id, kind]);
    const quotaUntil = events.length >= limit ? Number(events[0].occurred_ms) + HOUR : now;
    const cooldownUntil = events.length ? Number(events.at(-1).occurred_ms) + cooldown : now;
    const retry = retryAfter(Math.max(quotaUntil, cooldownUntil), now);
    if (retry) return retry;
    await db.execute('INSERT INTO participant_email_otp_events (account_id, event_kind, occurred_ms) VALUES (?, ?, ?)', [id, kind, now]);
    return 0;
  }

  function retryAfter(until, now) {
    return Math.max(0, Math.ceil((until - now) / 1000));
  }

  function respondLimited(res, retry) {
    res.setHeader('Retry-After', String(retry));
    res.setHeader('Access-Control-Expose-Headers', 'Retry-After');
    throw new ApiError(429, 'RATE_LIMITED', 'Too many verification attempts. Try again later.');
  }

  async function request(req, res, next) {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const result = await transaction(req, async (db, id, email, now) => {
        const retry = await recordAttempt(db, id, 'delivery', now, 5, MINUTE);
        if (retry) return { retry };
        const [[prior]] = await db.execute('SELECT nonce, code_mac FROM participant_email_otps WHERE account_id = ?', [id]);
        const nonce = randomUUID();
        let code;
        do {
          code = String(randomInt(1_000_000)).padStart(6, '0');
        } while (prior && timingSafeEqual(prior.code_mac, mac(id, email, prior.nonce, code)));
        await db.execute('DELETE FROM participant_email_otps WHERE account_id = ?', [id]);
        await db.execute(
          'INSERT INTO participant_email_otps (account_id, email, nonce, code_mac, expires_ms) VALUES (?, ?, ?, ?, ?)',
          [id, email, nonce, mac(id, email, nonce, code), now + TTL],
        );
        return { email, code };
      });
      if (result.retry) return respondLimited(res, result.retry);
      if (result.verified) return res.json({ data: { emailVerified: true } });
      try {
        await delivery.send({
          to: result.email,
          subject: 'Verify your Vault Ventures email',
          text: `Your verification code is ${result.code}. It expires 10 minutes after it was requested. If you did not request this code, ignore this email.`,
        });
      } catch {
        throw unavailable();
      }
      return res.status(202).json({ data: { expiresIn: 600, resendAfter: 60 } });
    } catch (error) {
      next(error);
    }
  }

  async function confirm(req, res, next) {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const code = req.body?.code;
      if (typeof code !== 'string' || !/^[0-9]{6}$/.test(code)) {
        throw new ApiError(400, 'VALIDATION_FAILED', 'Enter a six-digit code.');
      }
      const result = await transaction(req, async (db, id, email, now) => {
        const retry = await recordAttempt(db, id, 'confirm', now, 10);
        if (retry) return { retry };
        const [[otp]] = await db.execute('SELECT * FROM participant_email_otps WHERE account_id = ?', [id]);
        if (!otp || otp.email !== email || Number(otp.expires_ms) <= now) return {};
        if (otp.attempts >= 5) return { retry: retryAfter(Number(otp.expires_ms), now) };
        await db.execute('UPDATE participant_email_otps SET attempts = attempts + 1 WHERE account_id = ?', [id]);
        if (!timingSafeEqual(otp.code_mac, mac(id, email, otp.nonce, code))) return {};
        await db.execute('DELETE FROM participant_email_otps WHERE account_id = ?', [id]);
        await db.execute('UPDATE accounts SET email_verified_at = UTC_TIMESTAMP(3) WHERE id = ?', [id]);
        return { verified: true };
      });
      if (result.retry) return respondLimited(res, result.retry);
      if (!result.verified) throw new ApiError(400, 'INVALID_EMAIL_CODE', 'The code is invalid or expired.');
      return res.json({ data: { emailVerified: true } });
    } catch (error) {
      next(error);
    }
  }

  return { request, confirm };
}

module.exports = { createEmailOtpHandlers };
