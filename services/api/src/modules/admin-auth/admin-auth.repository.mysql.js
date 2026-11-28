const { createAdminPasswordVerificationService } = require('./admin-auth.domain');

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
}

class MySqlAdminUnitOfWork {
  constructor({ pool }) {
    this.pool = pool;
  }

  async run(work) {
    const connection = await this.pool.getConnection();
    let reusable = true;
    try {
      await connection.beginTransaction();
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
  MySqlAdminUnitOfWork,
  createMySqlAdminPasswordVerificationService,
};
