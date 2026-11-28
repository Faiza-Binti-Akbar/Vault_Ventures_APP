const SESSION_IDLE_MS = 15 * 60 * 1000;
const SESSION_ABSOLUTE_MS = 8 * 60 * 60 * 1000;
const ACCOUNT_FAILURE_WINDOW_MS = 15 * 60 * 1000;
const ACCOUNT_FAILURE_THRESHOLD = 5;
const IP_FAILURE_WINDOW_MS = 5 * 60 * 1000;
const IP_FAILURE_THRESHOLD = 10;
const RECOVERY_CODE_COUNT = 10;

function assertMethods(name, dependency, methods) {
  const missing = methods.filter(
    (method) => !dependency || typeof dependency[method] !== 'function',
  );
  if (missing.length > 0) {
    throw new TypeError(`Invalid ${name}: missing ${missing.join(', ')}`);
  }
}

function requireString(value, name) {
  if (typeof value !== 'string' || value.length === 0) {
    throw new TypeError(`${name} must be a non-empty string`);
  }
}

function asDate(value, name) {
  const date = value instanceof Date ? new Date(value.getTime()) : new Date(value);
  if (!Number.isFinite(date.getTime())) {
    throw new TypeError(`${name} must be a valid date`);
  }
  return date;
}

function now(clock) {
  return asDate(clock.now(), 'clock.now()');
}

function requireTransaction(transaction) {
  if (transaction === null || transaction === undefined) {
    throw new TypeError('unitOfWork must provide a transaction context');
  }
  return transaction;
}

async function auditedTransaction(unitOfWork, auditRepository, event, work) {
  return unitOfWork.run(async (transaction) => {
    requireTransaction(transaction);
    const result = await work(transaction);
    await auditRepository.record(event, transaction);
    return result;
  });
}

class AdminPasswordVerificationService {
  constructor({
    adminAccountRepository,
    passwordHasher,
    dummyPasswordHash,
    auditRepository,
    clock,
  }) {
    assertMethods('adminAccountRepository', adminAccountRepository, ['findByEmail']);
    assertMethods('passwordHasher', passwordHasher, ['verify']);
    assertMethods('auditRepository', auditRepository, ['record']);
    assertMethods('clock', clock, ['now']);
    requireString(dummyPasswordHash, 'dummyPasswordHash');

    this.adminAccountRepository = adminAccountRepository;
    this.passwordHasher = passwordHasher;
    this.dummyPasswordHash = dummyPasswordHash;
    this.auditRepository = auditRepository;
    this.clock = clock;
  }

  async verifyCredentials({ email, password }) {
    requireString(email, 'email');
    requireString(password, 'password');

    const account = await this.adminAccountRepository.findByEmail(email);
    const candidateHash = account ? account.passwordHash : this.dummyPasswordHash;
    const passwordMatches = await this.passwordHasher.verify(candidateHash, password);
    const authenticated = Boolean(
      account && account.status === 'active' && passwordMatches,
    );

    await this.auditRepository.record({
      event: authenticated ? 'admin.auth.password.accepted' : 'admin.auth.password.rejected',
      adminId: account ? account.id : null,
      occurredAt: now(this.clock),
    });

    return authenticated ? { adminId: account.id } : null;
  }
}

function createAdminPasswordVerificationService(options) {
  const { Argon2PasswordHasher } = require('../auth/password-hasher');
  return new AdminPasswordVerificationService({
    ...options,
    passwordHasher: new Argon2PasswordHasher(),
  });
}

class AdminMfaChallengeService {
  constructor({
    challengeRepository,
    challengeTokenGenerator,
    challengeTokenHasher,
    unitOfWork,
    auditRepository,
    clock,
  }) {
    assertMethods('challengeRepository', challengeRepository, [
      'createChallenge',
      'consumeActiveChallenge',
    ]);
    assertMethods('challengeTokenGenerator', challengeTokenGenerator, ['generate']);
    assertMethods('challengeTokenHasher', challengeTokenHasher, ['hash']);
    assertMethods('unitOfWork', unitOfWork, ['run']);
    assertMethods('auditRepository', auditRepository, ['record']);
    assertMethods('clock', clock, ['now']);

    this.challengeRepository = challengeRepository;
    this.challengeTokenGenerator = challengeTokenGenerator;
    this.challengeTokenHasher = challengeTokenHasher;
    this.unitOfWork = unitOfWork;
    this.auditRepository = auditRepository;
    this.clock = clock;
  }

  async create({ adminId, purpose, expiresAt }) {
    requireString(adminId, 'adminId');
    requireString(purpose, 'purpose');
    const issuedAt = now(this.clock);
    const expiry = asDate(expiresAt, 'expiresAt');
    if (expiry <= issuedAt) {
      throw new TypeError('expiresAt must be in the future');
    }

    const token = await this.challengeTokenGenerator.generate();
    requireString(token, 'generated challenge token');
    const tokenHash = await this.challengeTokenHasher.hash(token);

    await auditedTransaction(
      this.unitOfWork,
      this.auditRepository,
      { event: 'admin.auth.challenge.created', adminId, purpose, occurredAt: issuedAt },
      (transaction) => this.challengeRepository.createChallenge(
        { adminId, purpose, tokenHash, expiresAt: expiry },
        transaction,
      ),
    );

    return { token, expiresAt: expiry };
  }

  async consume({ token, purpose }) {
    requireString(token, 'token');
    requireString(purpose, 'purpose');
    const tokenHash = await this.challengeTokenHasher.hash(token);
    const consumedAt = now(this.clock);

    return this.unitOfWork.run(async (transaction) => {
      const challenge = await this.challengeRepository.consumeActiveChallenge(
        { tokenHash, purpose, consumedAt },
        transaction,
      );
      if (!challenge) {
        return null;
      }

      const expiry = asDate(challenge.expiresAt, 'challenge.expiresAt');
      if (expiry <= consumedAt) {
        throw new Error('Challenge repository returned an expired challenge');
      }

      await this.auditRepository.record({
        event: 'admin.auth.challenge.consumed',
        adminId: challenge.adminId,
        purpose,
        occurredAt: consumedAt,
      }, transaction);
      return {
        adminId: challenge.adminId,
        purpose: challenge.purpose,
        expiresAt: expiry,
      };
    });
  }
}

class AdminTotpVerificationService {
  constructor({
    totpSecretRepository,
    secretCipher,
    totpVerifier,
    replayRepository,
    unitOfWork,
    auditRepository,
    clock,
  }) {
    assertMethods('totpSecretRepository', totpSecretRepository, ['findEncryptedSecret']);
    assertMethods('secretCipher', secretCipher, ['decrypt']);
    assertMethods('totpVerifier', totpVerifier, ['verify']);
    assertMethods('replayRepository', replayRepository, ['consumeStepAtomically']);
    assertMethods('unitOfWork', unitOfWork, ['run']);
    assertMethods('auditRepository', auditRepository, ['record']);
    assertMethods('clock', clock, ['now']);

    this.totpSecretRepository = totpSecretRepository;
    this.secretCipher = secretCipher;
    this.totpVerifier = totpVerifier;
    this.replayRepository = replayRepository;
    this.unitOfWork = unitOfWork;
    this.auditRepository = auditRepository;
    this.clock = clock;
  }

  async verify({ adminId, code }) {
    requireString(adminId, 'adminId');
    if (typeof code !== 'string' || !/^[0-9]{6}$/.test(code)) {
      return false;
    }

    const verifiedAt = now(this.clock);
    const encryptedSecret = await this.totpSecretRepository.findEncryptedSecret(adminId);
    if (!encryptedSecret) {
      await this.auditRepository.record({
        event: 'admin.auth.totp.rejected',
        adminId,
        occurredAt: verifiedAt,
      });
      return false;
    }

    const secret = await this.secretCipher.decrypt(encryptedSecret, { adminId });
    let match;
    try {
      match = await this.totpVerifier.verify({ secret, code, at: verifiedAt });
    } finally {
      if (Buffer.isBuffer(secret)) secret.fill(0);
    }
    const matchedStep = match && match.matchedStep;
    const hasValidStep = Number.isSafeInteger(matchedStep) && matchedStep >= 0;
    if (!hasValidStep) {
      await this.auditRepository.record({
        event: 'admin.auth.totp.rejected',
        adminId,
        occurredAt: verifiedAt,
      });
      return false;
    }

    return this.unitOfWork.run(async (transaction) => {
      requireTransaction(transaction);
      const accepted = await this.replayRepository.consumeStepAtomically({
        adminId,
        ...(encryptedSecret.factorId && { factorId: encryptedSecret.factorId }),
        step: matchedStep,
        at: verifiedAt,
      }, transaction);
      if (typeof accepted !== 'boolean') {
        throw new TypeError('Replay repository must return a boolean result');
      }
      await this.auditRepository.record({
        event: accepted ? 'admin.auth.totp.accepted' : 'admin.auth.totp.replay_rejected',
        adminId,
        occurredAt: verifiedAt,
      }, transaction);
      return Boolean(accepted);
    });
  }
}

class AdminSessionService {
  constructor({
    sessionRepository,
    sessionCredentialGenerator,
    sessionCredentialHasher,
    adminAccountRepository,
    unitOfWork,
    auditRepository,
    clock,
  }) {
    assertMethods('sessionRepository', sessionRepository, [
      'createSession',
      'findByCredentialHash',
      'touchIfActiveAtomically',
      'revokeSession',
      'revokeAllForAdmin',
    ]);
    assertMethods('sessionCredentialGenerator', sessionCredentialGenerator, ['generate']);
    assertMethods('sessionCredentialHasher', sessionCredentialHasher, ['hash']);
    assertMethods('adminAccountRepository', adminAccountRepository, ['findById']);
    assertMethods('unitOfWork', unitOfWork, ['run']);
    assertMethods('auditRepository', auditRepository, ['record']);
    assertMethods('clock', clock, ['now']);

    this.sessionRepository = sessionRepository;
    this.sessionCredentialGenerator = sessionCredentialGenerator;
    this.sessionCredentialHasher = sessionCredentialHasher;
    this.adminAccountRepository = adminAccountRepository;
    this.unitOfWork = unitOfWork;
    this.auditRepository = auditRepository;
    this.clock = clock;
  }

  async create({ adminId }) {
    requireString(adminId, 'adminId');
    const account = await this.adminAccountRepository.findById(adminId);
    if (!account || account.status !== 'active') {
      return null;
    }

    const issuedAt = now(this.clock);
    const absoluteExpiresAt = new Date(issuedAt.getTime() + SESSION_ABSOLUTE_MS);
    const idleExpiresAt = new Date(
      Math.min(issuedAt.getTime() + SESSION_IDLE_MS, absoluteExpiresAt.getTime()),
    );
    const credential = await this.sessionCredentialGenerator.generate();
    requireString(credential, 'generated session credential');
    const credentialHash = await this.sessionCredentialHasher.hash(credential);

    const session = await auditedTransaction(
      this.unitOfWork,
      this.auditRepository,
      { event: 'admin.auth.session.created', adminId, occurredAt: issuedAt },
      (transaction) => this.sessionRepository.createSession({
        adminId,
        credentialHash,
        issuedAt,
        lastSeenAt: issuedAt,
        idleExpiresAt,
        absoluteExpiresAt,
      }, transaction),
    );

    return {
      credential,
      sessionId: session.id,
      adminId,
      issuedAt,
      idleExpiresAt,
      absoluteExpiresAt,
    };
  }

  async validate(credential) {
    requireString(credential, 'credential');
    const credentialHash = await this.sessionCredentialHasher.hash(credential);
    const session = await this.sessionRepository.findByCredentialHash(credentialHash);
    if (!session || session.revokedAt) {
      return null;
    }

    const validatedAt = now(this.clock);
    const absoluteExpiresAt = asDate(session.absoluteExpiresAt, 'session.absoluteExpiresAt');
    const idleExpiresAt = asDate(session.idleExpiresAt, 'session.idleExpiresAt');
    if (validatedAt >= absoluteExpiresAt || validatedAt >= idleExpiresAt) {
      await this.revokeSessionRecord(session, validatedAt, 'expired');
      return null;
    }

    const nextIdleExpiry = new Date(
      Math.min(validatedAt.getTime() + SESSION_IDLE_MS, absoluteExpiresAt.getTime()),
    );
    const touchResult = await this.unitOfWork.run(async (transaction) => {
      requireTransaction(transaction);
      const account = await this.adminAccountRepository.findById(session.adminId, transaction);
      if (!account || account.status !== 'active') {
        const revoked = await this.sessionRepository.revokeSession({
          sessionId: session.id,
          revokedAt: validatedAt,
          reason: 'admin_inactive',
        }, transaction);
        if (revoked) {
          await this.auditRepository.record({
            event: 'admin.auth.session.revoked',
            adminId: session.adminId,
            reason: 'admin_inactive',
            occurredAt: validatedAt,
          }, transaction);
        }
        return { active: false, touched: false, reenrollmentRequired: false };
      }

      const touched = await this.sessionRepository.touchIfActiveAtomically({
        sessionId: session.id,
        adminId: session.adminId,
        at: validatedAt,
        idleExpiresAt: nextIdleExpiry,
        absoluteExpiresAt,
      }, transaction);
      if (typeof touched !== 'boolean') {
        throw new TypeError('Session repository must return a boolean touch result');
      }
      return {
        active: true,
        touched,
        reenrollmentRequired: Boolean(account.totpReenrollmentRequired),
      };
    });
    if (!touchResult.active || !touchResult.touched) {
      return null;
    }

    return {
      sessionId: session.id,
      adminId: session.adminId,
      lastSeenAt: validatedAt,
      idleExpiresAt: nextIdleExpiry,
      absoluteExpiresAt,
      totpReenrollmentRequired: touchResult.reenrollmentRequired,
    };
  }

  async revoke(credential, reason = 'logout') {
    requireString(credential, 'credential');
    requireString(reason, 'reason');
    const credentialHash = await this.sessionCredentialHasher.hash(credential);
    const session = await this.sessionRepository.findByCredentialHash(credentialHash);
    if (!session || session.revokedAt) {
      return false;
    }

    return this.revokeSessionRecord(session, now(this.clock), reason);
  }

  async revokeAllForAdmin({ adminId, reason }) {
    requireString(adminId, 'adminId');
    requireString(reason, 'reason');
    const revokedAt = now(this.clock);
    return auditedTransaction(
      this.unitOfWork,
      this.auditRepository,
      { event: 'admin.auth.sessions.revoked', adminId, reason, occurredAt: revokedAt },
      (transaction) => this.sessionRepository.revokeAllForAdmin(
        { adminId, revokedAt, reason },
        transaction,
      ),
    );
  }

  async revokeSessionRecord(session, revokedAt, reason) {
    return auditedTransaction(
      this.unitOfWork,
      this.auditRepository,
      {
        event: 'admin.auth.session.revoked',
        adminId: session.adminId,
        reason,
        occurredAt: revokedAt,
      },
      (transaction) => this.sessionRepository.revokeSession(
        { sessionId: session.id, revokedAt, reason },
        transaction,
      ),
    );
  }
}

class AdminRecoveryCodeService {
  constructor({
    recoveryCodeRepository,
    recoveryCodeGenerator,
    recoveryCodeHasher,
    adminAccountRepository,
    unitOfWork,
    auditRepository,
    clock,
    revokeSessionsForRecovery,
  }) {
    assertMethods('recoveryCodeRepository', recoveryCodeRepository, [
      'replaceCodesAtomically',
      'listActiveCodeHashes',
      'consumeCodeAtomically',
    ]);
    assertMethods('recoveryCodeGenerator', recoveryCodeGenerator, ['generate']);
    assertMethods('recoveryCodeHasher', recoveryCodeHasher, ['hash', 'verify']);
    assertMethods('adminAccountRepository', adminAccountRepository, [
      'findById',
      'setTotpReenrollmentRequiredAtomically',
    ]);
    assertMethods('unitOfWork', unitOfWork, ['run']);
    assertMethods('auditRepository', auditRepository, ['record']);
    assertMethods('clock', clock, ['now']);

    this.recoveryCodeRepository = recoveryCodeRepository;
    this.recoveryCodeGenerator = recoveryCodeGenerator;
    this.recoveryCodeHasher = recoveryCodeHasher;
    this.adminAccountRepository = adminAccountRepository;
    this.unitOfWork = unitOfWork;
    this.auditRepository = auditRepository;
    this.clock = clock;
    this.revokeSessionsForRecovery = revokeSessionsForRecovery;
  }

  async issue({ adminId }) {
    requireString(adminId, 'adminId');
    const account = await this.adminAccountRepository.findById(adminId);
    if (!account || account.status !== 'active') {
      return null;
    }

    const codes = [];
    const hashes = [];
    for (let index = 0; index < RECOVERY_CODE_COUNT; index += 1) {
      const code = await this.recoveryCodeGenerator.generate();
      requireString(code, 'generated recovery code');
      if (codes.includes(code)) throw new Error('Recovery generator returned a duplicate code');
      codes.push(code);
      const hash = await this.recoveryCodeHasher.hash(code);
      requireString(hash, 'generated recovery hash');
      hashes.push(hash);
    }

    const issuedAt = now(this.clock);
    await auditedTransaction(
      this.unitOfWork,
      this.auditRepository,
      {
        event: 'admin.auth.recovery_codes.issued',
        adminId,
        count: RECOVERY_CODE_COUNT,
        occurredAt: issuedAt,
      },
      (transaction) => this.recoveryCodeRepository.replaceCodesAtomically(
        { adminId, codeHashes: hashes, issuedAt },
        transaction,
      ),
    );

    return codes;
  }

  async consume({ adminId, code }) {
    requireString(adminId, 'adminId');
    requireString(code, 'code');
    const account = await this.adminAccountRepository.findById(adminId);
    if (!account || account.status !== 'active') {
      return { consumed: false };
    }

    const activeHashes = await this.recoveryCodeRepository.listActiveCodeHashes(adminId);
    let matchedHash = null;
    for (const codeHash of activeHashes) {
      if (await this.recoveryCodeHasher.verify(code, codeHash)) {
        matchedHash = codeHash;
      }
    }

    if (!matchedHash) {
      await this.auditRepository.record({
        event: 'admin.auth.recovery_code.rejected',
        adminId,
        occurredAt: now(this.clock),
      });
      return { consumed: false };
    }

    const consumedAt = now(this.clock);
    const consumed = await this.unitOfWork.run(async (transaction) => {
      requireTransaction(transaction);
      const didConsume = await this.recoveryCodeRepository.consumeCodeAtomically(
        { adminId, codeHash: matchedHash, consumedAt },
        transaction,
      );
      if (typeof didConsume !== 'boolean') {
        throw new TypeError('Recovery repository must return a boolean consume result');
      }
      if (didConsume) {
        const reenrollmentRequired = await this.adminAccountRepository.setTotpReenrollmentRequiredAtomically(
          { adminId, at: consumedAt },
          transaction,
        );
        if (reenrollmentRequired !== true) {
          throw new Error('Admin TOTP reenrollment state was not updated');
        }
        await this.revokeSessionsForRecovery?.({ adminId, revokedAt: consumedAt, reason: 'recovery' }, transaction);
      }
      await this.auditRepository.record({
        event: didConsume ? 'admin.auth.recovery_code.consumed' : 'admin.auth.recovery_code.rejected',
        adminId,
        occurredAt: consumedAt,
      }, transaction);
      return didConsume;
    });

    return { consumed, requiresTotpReenrollment: consumed };
  }
}

class AdminAuthorizationService {
  constructor({ adminAccountRepository, authorizationPolicy, auditRepository, clock }) {
    assertMethods('adminAccountRepository', adminAccountRepository, ['findById']);
    assertMethods('authorizationPolicy', authorizationPolicy, [
      'isAllowed',
      'isAllowedDuringTotpReenrollment',
    ]);
    assertMethods('auditRepository', auditRepository, ['record']);
    assertMethods('clock', clock, ['now']);

    this.adminAccountRepository = adminAccountRepository;
    this.authorizationPolicy = authorizationPolicy;
    this.auditRepository = auditRepository;
    this.clock = clock;
  }

  async isAllowed({ adminId, action, resource }) {
    requireString(adminId, 'adminId');
    requireString(action, 'action');
    const account = await this.adminAccountRepository.findById(adminId);
    let allowed = false;
    if (account && account.status === 'active') {
      allowed = Boolean(account.totpReenrollmentRequired
        ? await this.authorizationPolicy.isAllowedDuringTotpReenrollment({
          admin: account,
          action,
          resource,
        })
        : await this.authorizationPolicy.isAllowed({ admin: account, action, resource }));
    }

    await this.auditRepository.record({
      event: allowed ? 'admin.authz.allowed' : 'admin.authz.denied',
      adminId,
      action,
      occurredAt: now(this.clock),
    });
    return allowed;
  }
}

class AdminLoginRateLimitService {
  constructor({ rateLimitRepository, accountDelayPolicy, delay, auditRepository, clock }) {
    assertMethods('rateLimitRepository', rateLimitRepository, [
      'getFailureCounts',
      'recordFailedLoginAtomically',
    ]);
    assertMethods('accountDelayPolicy', accountDelayPolicy, [
      'getDelayMs',
      'getMaximumDelayMs',
    ]);
    assertMethods('delay', delay, ['wait']);
    assertMethods('auditRepository', auditRepository, ['record']);
    assertMethods('clock', clock, ['now']);

    this.rateLimitRepository = rateLimitRepository;
    this.accountDelayPolicy = accountDelayPolicy;
    this.delay = delay;
    this.auditRepository = auditRepository;
    this.clock = clock;
  }

  async runLoginAttempt({ accountKey, ipKey, authenticate }) {
    requireString(accountKey, 'accountKey');
    requireString(ipKey, 'ipKey');
    if (typeof authenticate !== 'function') {
      throw new TypeError('authenticate must be a function');
    }

    const attemptedAt = now(this.clock);
    const counts = await this.getFailureCounts(accountKey, ipKey, attemptedAt);
    if (counts.ipFailures >= IP_FAILURE_THRESHOLD) {
      await this.auditRepository.record({
        event: 'admin.auth.login.ip_rate_limited',
        occurredAt: attemptedAt,
      });
      throw new AdminLoginRateLimitedError();
    }

    if (counts.accountFailures >= ACCOUNT_FAILURE_THRESHOLD) {
      await this.delay.wait(this.getBoundedAccountDelay(counts.accountFailures));
    }

    const result = await authenticate();
    if (result === undefined) {
      throw new TypeError('authenticate must return a result or null');
    }
    if (result !== null && result !== false) {
      if (typeof result !== 'object' || Array.isArray(result)) {
        throw new TypeError('authenticate must return an Admin identity or null');
      }
      requireString(result.adminId, 'authenticated adminId');
      return { adminId: result.adminId };
    }

    const failure = await this._recordFailedLogin({ accountKey, ipKey });
    if (failure.ipLimited) {
      throw new AdminLoginRateLimitedError();
    }
    return null;
  }

  async _recordFailedLogin({ accountKey, ipKey }) {
    requireString(accountKey, 'accountKey');
    requireString(ipKey, 'ipKey');
    const attemptedAt = now(this.clock);
    const counts = await this.rateLimitRepository.recordFailedLoginAtomically({
      accountKey,
      ipKey,
      at: attemptedAt,
      accountWindowMs: ACCOUNT_FAILURE_WINDOW_MS,
      ipWindowMs: IP_FAILURE_WINDOW_MS,
    });

    this.validateFailureCounts(counts);
    const { accountFailures, ipFailures } = counts;

    const accountThrottled = accountFailures >= ACCOUNT_FAILURE_THRESHOLD;
    const ipLimited = ipFailures >= IP_FAILURE_THRESHOLD;
    const accountDelayMs = accountThrottled
      ? this.getBoundedAccountDelay(accountFailures)
      : 0;

    await this.auditRepository.record({
      event: 'admin.auth.login.failure_recorded',
      accountThrottled,
      ipLimited,
      occurredAt: attemptedAt,
    });

    return { accountDelayMs, ipLimited };
  }

  async getFailureCounts(accountKey, ipKey, at) {
    const counts = await this.rateLimitRepository.getFailureCounts({
      accountKey,
      ipKey,
      at,
      accountWindowMs: ACCOUNT_FAILURE_WINDOW_MS,
      ipWindowMs: IP_FAILURE_WINDOW_MS,
    });
    this.validateFailureCounts(counts);
    return counts;
  }

  validateFailureCounts(counts) {
    if (!counts ||
        !Number.isSafeInteger(counts.accountFailures) || counts.accountFailures < 0 ||
        !Number.isSafeInteger(counts.ipFailures) || counts.ipFailures < 0) {
      throw new TypeError('Rate-limit repository returned invalid failure counts');
    }
  }

  getBoundedAccountDelay(accountFailures) {
    const requestedDelayMs = this.accountDelayPolicy.getDelayMs(accountFailures);
    const maximumDelayMs = this.accountDelayPolicy.getMaximumDelayMs();
    if (!Number.isFinite(requestedDelayMs) || requestedDelayMs < 0 ||
        !Number.isFinite(maximumDelayMs) || maximumDelayMs < 0) {
      throw new TypeError('Account delay policy returned invalid delay values');
    }
    return Math.min(requestedDelayMs, maximumDelayMs);
  }
}

class AdminLoginRateLimitedError extends Error {
  constructor() {
    super('Admin login rate limit exceeded');
    this.name = 'AdminLoginRateLimitedError';
    this.code = 'RATE_LIMITED';
    this.status = 429;
  }
}

module.exports = {
  AdminAuthorizationService,
  AdminLoginRateLimitService,
  AdminLoginRateLimitedError,
  AdminMfaChallengeService,
  AdminPasswordVerificationService,
  AdminRecoveryCodeService,
  AdminSessionService,
  AdminTotpVerificationService,
  ACCOUNT_FAILURE_THRESHOLD,
  ACCOUNT_FAILURE_WINDOW_MS,
  IP_FAILURE_THRESHOLD,
  IP_FAILURE_WINDOW_MS,
  RECOVERY_CODE_COUNT,
  SESSION_ABSOLUTE_MS,
  SESSION_IDLE_MS,
  createAdminPasswordVerificationService,
};
