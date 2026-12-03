const { createHmac, randomInt, randomUUID, timingSafeEqual } = require('node:crypto');
const { ApiError } = require('../../middleware/api-error');
const { Argon2PasswordHasher } = require('./password-hasher');

const VERSION = '20261130130000_participant_password_recovery';
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const TTL = 10 * MINUTE;
const RESEND_COOLDOWN = MINUTE;
const DELIVERY_LIMIT = 5;

const unavailable = () => new ApiError(
  503,
  'EMAIL_DELIVERY_UNAVAILABLE',
  'Password recovery is temporarily unavailable.',
);

function createPasswordRecoveryHandlers({ getPool, delivery, key, reportDeliveryFailure }) {
  function mac(accountId, email, nonce, code) {
    return createHmac('sha256', key)
      .update(JSON.stringify(['password-recovery', String(accountId), email, nonce, code]))
      .digest();
  }

  async function request(req, res, next) {
    res.setHeader('Cache-Control', 'no-store');
    try {
      if (!delivery.available || !Buffer.isBuffer(key) || key.length < 32) throw unavailable();
      const pool = getPool();
      const [ready] = await pool.execute('SELECT version FROM schema_migrations WHERE version = ?', [VERSION]);
      if (!ready.length) throw unavailable();

      const email = req.body.email.trim().toLowerCase();
      const connection = await pool.getConnection();
      let issued;
      try {
        await connection.beginTransaction();
        const [[account]] = await connection.execute(
          "SELECT id, email, status FROM accounts WHERE email = ? FOR UPDATE",
          [email],
        );
        if (account?.status === 'active') {
          const [[clock]] = await connection.query(
            'SELECT FLOOR(UNIX_TIMESTAMP(CURRENT_TIMESTAMP(3)) * 1000) AS now_ms',
          );
          const now = Number(clock.now_ms);
          await connection.execute(
            'DELETE FROM participant_password_recovery_events WHERE account_id = ? AND event_kind = ? AND occurred_ms <= ?',
            [account.id, 'delivery', now - HOUR],
          );
          const [events] = await connection.execute(
            'SELECT occurred_ms FROM participant_password_recovery_events WHERE account_id = ? AND event_kind = ? ORDER BY occurred_ms',
            [account.id, 'delivery'],
          );
          const lastDelivery = events.length ? Number(events[events.length - 1].occurred_ms) : 0;
          const allowed = events.length < DELIVERY_LIMIT && now >= lastDelivery + RESEND_COOLDOWN;

          if (allowed) {
            const [[prior]] = await connection.execute(
              'SELECT nonce, code_mac FROM participant_password_reset_codes WHERE account_id = ?',
              [account.id],
            );
            const nonce = randomUUID();
            let code;
            do {
              code = String(randomInt(1_000_000)).padStart(6, '0');
            } while (prior && timingSafeEqual(prior.code_mac, mac(account.id, account.email, prior.nonce, code)));

            await connection.execute(
              'DELETE FROM participant_password_reset_codes WHERE account_id = ?',
              [account.id],
            );
            await connection.execute(
              'INSERT INTO participant_password_reset_codes (account_id, email, nonce, code_mac, expires_ms) VALUES (?, ?, ?, ?, ?)',
              [account.id, account.email, nonce, mac(account.id, account.email, nonce, code), now + TTL],
            );
            await connection.execute(
              'INSERT INTO participant_password_recovery_events (account_id, event_kind, occurred_ms) VALUES (?, ?, ?)',
              [account.id, 'delivery', now],
            );
            issued = {
              to: account.email,
              subject: 'Your Vault Ventures password recovery code',
              text: `Your password recovery code is ${code}. It expires in 10 minutes. If you did not request this code, you can ignore this email.`,
            };
          }
        }
        await connection.commit();
      } catch (error) {
        await connection.rollback();
        throw error;
      } finally {
        connection.release();
      }

      if (issued) {
        try {
          await delivery.send(issued);
        } catch {
          const report = reportDeliveryFailure ?? ((requestId) => {
            console.error('Password recovery email delivery failed', { requestId });
          });
          report(req.requestId);
        }
      }

      return res.status(202).json({
        data: { expiresIn: TTL / 1000, resendAfter: RESEND_COOLDOWN / 1000 },
        meta: { requestId: req.requestId },
      });
    } catch (error) {
      return next(error);
    }
  }

  async function complete(req, res, next) {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const { email, code, newPassword } = req.body ?? {};
      if (typeof email !== 'string' || email.trim().length > 254 ||
          !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) ||
          typeof code !== 'string' || !/^\d{6}$/.test(code) ||
          typeof newPassword !== 'string' || newPassword.length < 12 ||
          !/[A-Z]/.test(newPassword) || !/[a-z]/.test(newPassword) || !/[0-9]/.test(newPassword)) {
        throw new ApiError(400, 'VALIDATION_FAILED', 'Enter a valid email, six-digit code and a password with at least 12 characters, uppercase, lowercase and a number.');
      }
      if (!delivery.available || !Buffer.isBuffer(key) || key.length < 32) throw unavailable();
      const pool = getPool();
      const [ready] = await pool.execute('SELECT version FROM schema_migrations WHERE version = ?', [VERSION]);
      if (!ready.length) throw unavailable();
      const connection = await pool.getConnection();
      let changedAt;
      try {
        await connection.beginTransaction();
        const [[account]] = await connection.execute(
          'SELECT id, email, status FROM accounts WHERE email = ? FOR UPDATE', [email.trim().toLowerCase()],
        );
        if (account?.status === 'active') {
          const [[clock]] = await connection.query('SELECT FLOOR(UNIX_TIMESTAMP(CURRENT_TIMESTAMP(3)) * 1000) AS now_ms');
          const now = Number(clock.now_ms);
          await connection.execute(
            "DELETE FROM participant_password_recovery_events WHERE account_id = ? AND event_kind = 'confirmation' AND occurred_ms <= ?",
            [account.id, now - HOUR],
          );
          const [[quota]] = await connection.execute(
            "SELECT COUNT(*) AS total FROM participant_password_recovery_events WHERE account_id = ? AND event_kind = 'confirmation'",
            [account.id],
          );
          if (Number(quota.total) < 10) {
            await connection.execute(
              "INSERT INTO participant_password_recovery_events (account_id, event_kind, occurred_ms) VALUES (?, 'confirmation', ?)",
              [account.id, now],
            );
            const [[challenge]] = await connection.execute(
              'SELECT email, nonce, code_mac, expires_ms, attempts FROM participant_password_reset_codes WHERE account_id = ?',
              [account.id],
            );
            if (challenge && challenge.email === account.email && Number(challenge.expires_ms) > now && challenge.attempts < 5) {
              if (timingSafeEqual(challenge.code_mac, mac(account.id, account.email, challenge.nonce, code))) {
                const passwordHash = await new Argon2PasswordHasher().hash(newPassword);
                await connection.execute('UPDATE accounts SET password_hash = ? WHERE id = ?', [passwordHash, account.id]);
                await connection.execute('DELETE FROM participant_password_reset_codes WHERE account_id = ?', [account.id]);
                await connection.execute(
                  "UPDATE auth_sessions SET revoked_at = UTC_TIMESTAMP(3), revoked_reason = 'password_reset' WHERE account_id = ? AND revoked_at IS NULL",
                  [account.id],
                );
                changedAt = new Date().toISOString();
              } else {
                await connection.execute('UPDATE participant_password_reset_codes SET attempts = attempts + 1 WHERE account_id = ?', [account.id]);
              }
            }
          }
        }
        await connection.commit();
      } catch (error) {
        await connection.rollback();
        throw error;
      } finally {
        connection.release();
      }
      if (!changedAt) throw new ApiError(400, 'RECOVERY_CODE_INVALID', 'This recovery code could not be used. Check the code or request a new one.');
      return res.status(200).json({ data: { changedAt }, meta: { requestId: req.requestId } });
    } catch (error) {
      return next(error);
    }
  }

  return { request, complete };
}

module.exports = { createPasswordRecoveryHandlers };
