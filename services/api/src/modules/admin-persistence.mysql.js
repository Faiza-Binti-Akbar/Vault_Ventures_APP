const {
  MySqlAdminAccountRepository,
  MySqlAdminRecoveryCodeRepository,
  MySqlAdminSessionRepository,
  MySqlAdminTotpRepository,
  MySqlAdminUnitOfWork,
} = require('./admin-auth/admin-auth.repository.mysql');
const { createMySqlAdminSecurity } = require('./admin-auth/admin-auth.persistence');
const { createAdminOperationsRouter } = require('./admin-read/admin-operations.routes');
const { createMySqlAdminReadRouter } = require('./admin-read/admin-read.repository.mysql');
const { MySqlAdminAuditRepository } = require('./admin-read/admin-audit.repository.mysql');
const {
  MySqlAdminOperationsRepository,
  MySqlAdminOperationsService,
} = require('./admin-read/admin-operations.repository.mysql');
const { MySqlParticipantDirectory } = require('./admin-read/admin-read.repository.mysql');
const { MySqlAdminVerificationRepository } =
  require('./admin-verification-queue/admin-verification-queue.repository.mysql');
const { createVerificationWorkflow } =
  require('./admin-verification-queue/admin-verification-queue.workflow');

function createMySqlAdminPersistence({ pool, clock }) {
  if (typeof pool?.execute !== 'function' || typeof pool?.getConnection !== 'function') {
    throw new TypeError('An injected MySQL pool is required');
  }
  if (typeof clock?.now !== 'function') throw new TypeError('An injected clock is required');

  const unitOfWork = new MySqlAdminUnitOfWork({ pool });
  const auditRepository = new MySqlAdminAuditRepository({ pool });
  const adminAccountRepository = new MySqlAdminAccountRepository({ pool });
  const totpRepository = new MySqlAdminTotpRepository({ pool });
  const recoveryCodeRepository = new MySqlAdminRecoveryCodeRepository({ pool });
  const sessionRepository = new MySqlAdminSessionRepository({ pool });
  const participantDirectory = new MySqlParticipantDirectory({ pool });
  const verificationRepository = new MySqlAdminVerificationRepository({ pool });
  const operationsRepository = new MySqlAdminOperationsRepository({ pool });
  const operations = new MySqlAdminOperationsService({
    repository: operationsRepository, unitOfWork, auditRepository, clock,
  });

  return Object.freeze({
    unitOfWork,
    auditRepository,
    adminAccountRepository,
    totpRepository,
    recoveryCodeRepository,
    sessionRepository,
    participantDirectory,
    verificationRepository,
    operationsRepository,
    operations,
    createReadRouter({ session }) {
      return createMySqlAdminReadRouter({
        pool, verification: verificationRepository, session, clock,
      });
    },
    createOperationsRouter({ session }) {
      return createAdminOperationsRouter({
        operations,
        participants: participantDirectory,
        unitOfWork,
        session,
        clock,
      });
    },
    createAdminSecurity(options) {
      return createMySqlAdminSecurity({
        ...options,
        pool,
        auditRepository,
        clock,
      });
    },
    createVerificationWorkflow({ session, cursorKey }) {
      return createVerificationWorkflow({
        repository: verificationRepository,
        unitOfWork,
        auditRepository,
        session,
        cursorKey,
        clock,
      });
    },
  });
}

module.exports = { createMySqlAdminPersistence };
