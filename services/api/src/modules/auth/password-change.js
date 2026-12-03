const { ApiError } = require('../../middleware/api-error');
const { Argon2PasswordHasher } = require('./password-hasher');

function createPasswordChange({ getPool, hasher = new Argon2PasswordHasher() }) {
  return async function changePassword(req, res, next) {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const { currentPassword, newPassword, confirmPassword } = req.body ?? {};
      const fields = [];
      if (typeof currentPassword !== 'string' || !currentPassword) fields.push({ field: 'currentPassword', message: 'Enter your current password.' });
      if (typeof newPassword !== 'string' || newPassword.length < 12 || !/[A-Z]/.test(newPassword) || !/[a-z]/.test(newPassword) || !/\d/.test(newPassword)) {
        fields.push({ field: 'newPassword', message: 'Use at least 12 characters with uppercase, lowercase and a number.' });
      } else if (newPassword === currentPassword) {
        fields.push({ field: 'newPassword', message: 'Choose a different new password.' });
      }
      if (typeof confirmPassword !== 'string' || !confirmPassword || confirmPassword !== newPassword) fields.push({ field: 'confirmPassword', message: 'Passwords do not match.' });
      if (fields.length) throw new ApiError(400, 'VALIDATION_FAILED', 'Check your password fields.', fields);
      const accountId = req.auth.participant.account_db_id;
      const connection = await getPool().getConnection();
      try {
        await connection.beginTransaction();
        // Same lock order as login, refresh and password recovery.
        const [[account]] = await connection.execute('SELECT password_hash, status FROM accounts WHERE id = ? FOR UPDATE', [accountId]);
        const [[session]] = await connection.execute(
          'SELECT id FROM auth_sessions WHERE account_id = ? AND public_id = ? AND revoked_at IS NULL AND expires_at > UTC_TIMESTAMP(3) FOR UPDATE',
          [accountId, req.auth.sessionId],
        );
        if (!session || account?.status !== 'active') throw new ApiError(401, 'SESSION_INVALID', 'Sign in again to continue.');
        if (!(await hasher.verify(account.password_hash, currentPassword))) {
          throw new ApiError(400, 'CURRENT_PASSWORD_INCORRECT', 'The current password is incorrect.', [
            { field: 'currentPassword', message: 'The current password is incorrect.' },
          ]);
        }
        const passwordHash = await hasher.hash(newPassword);
        await connection.execute('UPDATE accounts SET password_hash = ? WHERE id = ?', [passwordHash, accountId]);
        const [recoverySchema] = await connection.execute(
          'SELECT version FROM schema_migrations WHERE version = ?', ['20261130130000_participant_password_recovery'],
        );
        if (recoverySchema.length) await connection.execute('DELETE FROM participant_password_reset_codes WHERE account_id = ?', [accountId]);
        await connection.execute(
          "UPDATE auth_sessions SET revoked_at = UTC_TIMESTAMP(3), revoked_reason = 'password_change' WHERE account_id = ? AND revoked_at IS NULL",
          [accountId],
        );
        await connection.commit();
      } catch (error) {
        await connection.rollback();
        throw error;
      } finally {
        connection.release();
      }
      res.status(204).end();
    } catch (error) { next(error); }
  };
}

module.exports = { createPasswordChange };
