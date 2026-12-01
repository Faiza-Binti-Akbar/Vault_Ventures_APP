const { createHmac, randomInt, randomUUID, timingSafeEqual } = require('node:crypto');
const { ApiError } = require('../../middleware/api-error');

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

  return { request };
}

module.exports = { createPasswordRecoveryHandlers };
