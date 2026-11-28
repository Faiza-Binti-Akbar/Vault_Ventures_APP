const {
  AdminTotpVerificationService,
  AdminRecoveryCodeService,
  createAdminPasswordVerificationService,
} = require('./admin-auth.domain');
const {
  MySqlAdminAccountRepository,
  MySqlAdminTotpRepository,
  MySqlAdminRecoveryCodeRepository,
  MySqlAdminUnitOfWork,
} = require('./admin-auth.repository.mysql');
const { createAdminTotpCipher } = require('./admin-auth.totp-crypto');

function createMySqlAdminSecurity({
  pool, auditRepository, clock, dummyPasswordHash, keyProvider, totpVerifier,
  recoveryCodeGenerator, recoveryCodeHasher, revokeSessionsForRecovery,
}) {
  if (typeof revokeSessionsForRecovery !== 'function') {
    throw new TypeError('Transactional session revocation is required for MySQL Admin recovery');
  }
  const adminAccountRepository = new MySqlAdminAccountRepository({ pool });
  const factors = new MySqlAdminTotpRepository({ pool });
  const recoveryCodeRepository = new MySqlAdminRecoveryCodeRepository({ pool });
  const unitOfWork = new MySqlAdminUnitOfWork({ pool });
  const secretCipher = createAdminTotpCipher({ keyProvider });
  const dependencies = { adminAccountRepository, auditRepository, unitOfWork, clock };

  return {
    adminAccountRepository,
    factors,
    unitOfWork,
    secretCipher,
    passwords: createAdminPasswordVerificationService({ ...dependencies, dummyPasswordHash }),
    totp: new AdminTotpVerificationService({
      ...dependencies, secretCipher, totpVerifier, totpSecretRepository: factors, replayRepository: factors,
    }),
    recovery: new AdminRecoveryCodeService({
      ...dependencies, recoveryCodeRepository, recoveryCodeGenerator, recoveryCodeHasher, revokeSessionsForRecovery,
    }),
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
