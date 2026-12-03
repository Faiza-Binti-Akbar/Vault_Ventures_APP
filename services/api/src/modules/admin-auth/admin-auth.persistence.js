const {
  AdminTotpVerificationService,
  AdminRecoveryCodeService,
  AdminSessionService,
  AdminMfaChallengeService,
  createAdminPasswordVerificationService,
} = require('./admin-auth.domain');
const { createAtomicAdminLoginLimiter } = require('./admin-auth.runtime-security');
const {
  MySqlAdminAccountRepository,
  MySqlAdminTotpRepository,
  MySqlAdminRecoveryCodeRepository,
  MySqlAdminSessionRepository,
  MySqlAdminUnitOfWork,
} = require('./admin-auth.repository.mysql');
const { createAdminTotpCipher } = require('./admin-auth.totp-crypto');

function createMySqlAdminSecurity({
  pool, auditRepository, clock, dummyPasswordHash, keyProvider, totpVerifier,
  recoveryCodeGenerator, recoveryCodeHasher, sessionCredentialGenerator,
  sessionCredentialHasher, revokeSessionsForRecovery,
}) {
  if (Boolean(sessionCredentialGenerator) !== Boolean(sessionCredentialHasher)) {
    throw new TypeError('Both Admin session credential dependencies are required');
  }
  const adminAccountRepository = new MySqlAdminAccountRepository({ pool });
  const factors = new MySqlAdminTotpRepository({ pool });
  const recoveryCodeRepository = new MySqlAdminRecoveryCodeRepository({ pool });
  const sessionRepository = new MySqlAdminSessionRepository({ pool });
  const unitOfWork = new MySqlAdminUnitOfWork({ pool });
  const secretCipher = createAdminTotpCipher({ keyProvider });
  const dependencies = { adminAccountRepository, auditRepository, unitOfWork, clock };
  const revokeRecoverySessions = revokeSessionsForRecovery ??
    ((input, transaction) => sessionRepository.revokeAllForAdmin(input, transaction));

  return {
    adminAccountRepository,
    factors,
    sessionRepository,
    unitOfWork,
    secretCipher,
    passwords: createAdminPasswordVerificationService({ ...dependencies, dummyPasswordHash }),
    totp: new AdminTotpVerificationService({
      ...dependencies, secretCipher, totpVerifier, totpSecretRepository: factors, replayRepository: factors,
    }),
    recovery: new AdminRecoveryCodeService({
      ...dependencies, recoveryCodeRepository, recoveryCodeGenerator, recoveryCodeHasher,
      revokeSessionsForRecovery: revokeRecoverySessions,
    }),
    ...(sessionCredentialGenerator && sessionCredentialHasher ? {
      sessions: new AdminSessionService({
        ...dependencies, sessionRepository, sessionCredentialGenerator, sessionCredentialHasher,
      }),
    } : {}),
    createChallengeService({ challengeRepository, challengeTokenGenerator, challengeTokenHasher }) {
      return new AdminMfaChallengeService({
        ...dependencies, challengeRepository, challengeTokenGenerator, challengeTokenHasher,
      });
    },
    createLoginLimiter({ attemptStore, delay, accountDelayPolicy }) {
      return createAtomicAdminLoginLimiter({
        attemptStore,
        delay,
        accountDelayPolicy,
        clock,
        auditRepository,
      });
    },
    async rotateTotpKey({ adminId }) {
      const previous = await factors.findEncryptedSecret(adminId);
      if (!previous) return false;
      const sealed = await secretCipher.rotate(previous, { adminId });
      return unitOfWork.run(async (transaction) => {
        const rotated = await factors.rotateCiphertextAtomically({
          adminId, expectedKeyVersion: previous.keyVersion, sealed,
        }, transaction);
        if (rotated) {
          await auditRepository.record({
            event: 'admin.auth.totp.key_rotated', adminId, occurredAt: clock.now(),
          }, transaction);
        }
        return rotated;
      });
    },
  };
}

module.exports = { createMySqlAdminSecurity };
