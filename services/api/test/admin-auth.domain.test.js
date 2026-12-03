const assert = require('node:assert/strict');
const { test } = require('node:test');

const {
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
} = require('../src/modules/admin-auth/admin-auth.domain');
const { Argon2PasswordHasher } = require('../src/modules/auth/password-hasher');

function createClock(initial = '2026-11-21T17:00:00.000Z') {
  let current = new Date(initial);
  return {
    now: () => new Date(current),
    advance: (milliseconds) => {
      current = new Date(current.getTime() + milliseconds);
    },
  };
}

function createAudit() {
  const events = [];
  return { events, record: async (event) => events.push(event) };
}

const unitOfWork = { run: async (work) => work({}) };

function createRollbackUnitOfWork(snapshot, restore) {
  return {
    run: async (work) => {
      const state = snapshot();
      try {
        return await work({});
      } catch (error) {
        restore(state);
        throw error;
      }
    },
  };
}

test('Admin password verification reuses Argon2id and does not reveal unknown accounts', async () => {
  const hasher = new Argon2PasswordHasher();
  const storedHash = await hasher.hash('synthetic-test-password');
  const audit = createAudit();
  const clock = createClock();
  const service = createAdminPasswordVerificationService({
    adminAccountRepository: {
      findByEmail: async (email) => email === 'admin@example.test'
        ? { id: 'admin-1', status: 'active', passwordHash: storedHash }
        : null,
    },
    dummyPasswordHash: storedHash,
    auditRepository: audit,
    clock,
  });

  assert.ok(service instanceof AdminPasswordVerificationService);
  assert.deepEqual(
    await service.verifyCredentials({
      email: 'admin@example.test',
      password: 'synthetic-test-password',
    }),
    { adminId: 'admin-1' },
  );
  assert.equal(
    await service.verifyCredentials({
      email: 'missing@example.test',
      password: 'synthetic-test-password',
    }),
    null,
  );
  assert.equal(audit.events[1].adminId, null);
});

test('password verification rejects inactive accounts even with a valid password', async () => {
  const calls = [];
  const service = new AdminPasswordVerificationService({
    adminAccountRepository: {
      findByEmail: async () => ({
        id: 'admin-disabled',
        status: 'disabled',
        passwordHash: 'stored-hash',
      }),
    },
    passwordHasher: {
      verify: async (hash, password) => {
        calls.push({ hash, password });
        return true;
      },
    },
    dummyPasswordHash: 'dummy-hash',
    auditRepository: createAudit(),
    clock: createClock(),
  });

  assert.equal(
    await service.verifyCredentials({ email: 'admin@example.test', password: 'test-password' }),
    null,
  );
  assert.deepEqual(calls, [{ hash: 'stored-hash', password: 'test-password' }]);
});

test('MFA challenges expire and can be consumed only once', async () => {
  const clock = createClock();
  let challenge;
  let tokenNumber = 0;
  const service = new AdminMfaChallengeService({
    challengeRepository: {
      createChallenge: async (record) => { challenge = { ...record, consumed: false }; },
      consumeActiveChallenge: async ({ tokenHash, purpose, consumedAt }) => {
        if (!challenge || challenge.tokenHash !== tokenHash ||
            challenge.purpose !== purpose || challenge.consumed ||
            challenge.expiresAt <= consumedAt) return null;
        challenge.consumed = true;
        return challenge;
      },
    },
    challengeTokenGenerator: { generate: async () => `challenge-${++tokenNumber}` },
    challengeTokenHasher: { hash: async (token) => `hash:${token}` },
    unitOfWork,
    auditRepository: createAudit(),
    clock,
  });

  const issued = await service.create({
    adminId: 'admin-1',
    purpose: 'mfa',
    expiresAt: new Date(clock.now().getTime() + 1000),
  });
  assert.deepEqual(await service.consume({ token: issued.token, purpose: 'mfa' }), {
    adminId: 'admin-1',
    purpose: 'mfa',
    expiresAt: issued.expiresAt,
  });
  assert.equal(await service.consume({ token: issued.token, purpose: 'mfa' }), null);

  const expiring = await service.create({
    adminId: 'admin-1',
    purpose: 'mfa',
    expiresAt: new Date(clock.now().getTime() + 1000),
  });
  clock.advance(1000);
  assert.equal(await service.consume({ token: expiring.token, purpose: 'mfa' }), null);
});

test('TOTP replay is rejected through an atomic consumed-step port', async () => {
  const acceptedSteps = new Map();
  const audit = createAudit();
  const service = new AdminTotpVerificationService({
    totpSecretRepository: {
      findEncryptedSecret: async () => ({ ciphertext: 'encrypted-test-secret' }),
    },
    secretCipher: { decrypt: async () => 'synthetic-test-secret' },
    totpVerifier: {
      verify: async ({ code }) => code === '123456' ? { matchedStep: 42 } : null,
    },
    replayRepository: {
      consumeStepAtomically: async ({ adminId, step }, transaction) => {
        assert.ok(transaction);
        const previousStep = acceptedSteps.get(adminId) ?? -1;
        if (step <= previousStep) return false;
        acceptedSteps.set(adminId, step);
        return true;
      },
    },
    unitOfWork,
    auditRepository: audit,
    clock: createClock(),
  });

  const concurrentResults = await Promise.all([
    service.verify({ adminId: 'admin-1', code: '123456' }),
    service.verify({ adminId: 'admin-1', code: '123456' }),
  ]);
  assert.deepEqual(concurrentResults.sort(), [false, true]);
  assert.equal(await service.verify({ adminId: 'admin-1', code: '123456' }), false);
  assert.equal(await service.verify({ adminId: 'admin-1', code: 'abcdef' }), false);
  assert.equal(audit.events.filter((event) => event.event === 'admin.auth.totp.accepted').length, 1);
});

test('TOTP replay marker rolls back if its audit write fails', async () => {
  const acceptedSteps = new Map();
  const service = new AdminTotpVerificationService({
    totpSecretRepository: {
      findEncryptedSecret: async () => ({ ciphertext: 'encrypted-test-secret' }),
    },
    secretCipher: { decrypt: async () => 'synthetic-test-secret' },
    totpVerifier: { verify: async () => ({ matchedStep: 99 }) },
    replayRepository: {
      consumeStepAtomically: async ({ adminId, step }, transaction) => {
        assert.ok(transaction);
        acceptedSteps.set(adminId, step);
        return true;
      },
    },
    unitOfWork: {
      run: async (work) => {
        const snapshot = new Map(acceptedSteps);
        try {
          return await work({});
        } catch (error) {
          acceptedSteps.clear();
          for (const [adminId, step] of snapshot) acceptedSteps.set(adminId, step);
          throw error;
        }
      },
    },
    auditRepository: {
      record: async () => {
        throw new Error('injected audit failure');
      },
    },
    clock: createClock(),
  });

  await assert.rejects(
    service.verify({ adminId: 'admin-1', code: '123456' }),
    /injected audit failure/,
  );
  assert.equal(acceptedSteps.has('admin-1'), false);
});

function createSessionService(clock, accountStatus = 'active') {
  const sessions = new Map();
  const audit = createAudit();
  let nextId = 0;
  const service = new AdminSessionService({
    sessionRepository: {
      createSession: async (record) => {
        const session = { ...record, id: `session-${++nextId}`, revokedAt: null };
        sessions.set(record.credentialHash, session);
        return session;
      },
      findByCredentialHash: async (hash) => sessions.get(hash) || null,
      touchIfActiveAtomically: async (
        { sessionId, adminId, at, idleExpiresAt, absoluteExpiresAt },
        transaction,
      ) => {
        assert.ok(transaction);
        const session = [...sessions.values()].find(
          (item) => item.id === sessionId && item.adminId === adminId,
        );
        if (!session || session.revokedAt || at >= session.idleExpiresAt ||
            at >= session.absoluteExpiresAt) return false;
        session.lastSeenAt = at;
        session.idleExpiresAt = idleExpiresAt;
        return true;
      },
      revokeSession: async ({ sessionId, revokedAt, reason }) => {
        const session = [...sessions.values()].find((item) => item.id === sessionId);
        if (!session || session.revokedAt) return false;
        session.revokedAt = revokedAt;
        session.revokedReason = reason;
        return true;
      },
      revokeAllForAdmin: async ({ adminId, revokedAt, reason }) => {
        let count = 0;
        for (const session of sessions.values()) {
          if (session.adminId === adminId && !session.revokedAt) {
            session.revokedAt = revokedAt;
            session.revokedReason = reason;
            count += 1;
          }
        }
        return count;
      },
    },
    sessionCredentialGenerator: { generate: async () => `session-token-${nextId + 1}` },
    sessionCredentialHasher: { hash: async (credential) => `hash:${credential}` },
    adminAccountRepository: {
      findById: async (adminId) => ({ id: adminId, status: accountStatus }),
    },
    unitOfWork,
    auditRepository: audit,
    clock,
  });
  return {
    service,
    sessions,
    audit,
    setAccountStatus: (status) => { accountStatus = status; },
  };
}

test('opaque sessions slide at 15-minute idle limit and expire at that boundary', async () => {
  const clock = createClock();
  const { service, sessions } = createSessionService(clock);
  const created = await service.create({ adminId: 'admin-1' });
  assert.equal(created.idleExpiresAt.getTime() - created.issuedAt.getTime(), SESSION_IDLE_MS);
  assert.equal(created.absoluteExpiresAt.getTime() - created.issuedAt.getTime(), SESSION_ABSOLUTE_MS);

  clock.advance(SESSION_IDLE_MS - 1);
  assert.ok(await service.validate(created.credential));
  clock.advance(SESSION_IDLE_MS);
  assert.equal(await service.validate(created.credential), null);
  assert.ok([...sessions.values()][0].revokedAt);
});

test('opaque sessions never extend beyond eight-hour absolute expiry and revoke explicitly', async () => {
  const clock = createClock();
  const { service, sessions } = createSessionService(clock);
  const created = await service.create({ adminId: 'admin-1' });
  while (clock.now().getTime() < created.absoluteExpiresAt.getTime() - 1) {
    const remaining = created.absoluteExpiresAt.getTime() - 1 - clock.now().getTime();
    clock.advance(Math.min(SESSION_IDLE_MS - 1, remaining));
    assert.ok(await service.validate(created.credential));
  }
  const lastValid = await service.validate(created.credential);
  assert.equal(lastValid.absoluteExpiresAt.getTime(), created.absoluteExpiresAt.getTime());
  assert.equal(lastValid.idleExpiresAt.getTime(), created.absoluteExpiresAt.getTime());
  clock.advance(1);
  assert.equal(await service.validate(created.credential), null);
  assert.equal([...sessions.values()][0].revokedReason, 'expired');

  const next = await service.create({ adminId: 'admin-1' });
  assert.equal(await service.revoke(next.credential), true);
  assert.equal(await service.validate(next.credential), null);
});

test('inactive Admin accounts cannot create or retain sessions', async () => {
  const { service } = createSessionService(createClock(), 'disabled');
  assert.equal(await service.create({ adminId: 'admin-1' }), null);
});

test('session validation rechecks Admin status inside the atomic touch transaction', async () => {
  const { service, sessions, setAccountStatus } = createSessionService(createClock());
  const created = await service.create({ adminId: 'admin-1' });
  setAccountStatus('disabled');

  assert.equal(await service.validate(created.credential), null);
  assert.equal([...sessions.values()][0].revokedReason, 'admin_inactive');
});

test('recovery codes replace the old set, are consumed once and require TOTP reenrollment', async () => {
  const activeHashes = new Map();
  const reenrollmentRequired = new Set();
  const audit = createAudit();
  let codeNumber = 0;
  const service = new AdminRecoveryCodeService({
    recoveryCodeRepository: {
      replaceCodesAtomically: async ({ adminId, codeHashes }, transaction) => {
        assert.ok(transaction);
        activeHashes.set(adminId, new Set(codeHashes));
      },
      listActiveCodeHashes: async (adminId) => [...(activeHashes.get(adminId) || [])],
      consumeCodeAtomically: async ({ adminId, codeHash }, transaction) => {
        assert.ok(transaction);
        const hashes = activeHashes.get(adminId);
        if (!hashes || !hashes.has(codeHash)) return false;
        hashes.delete(codeHash);
        return true;
      },
    },
    recoveryCodeGenerator: { generate: async () => `recovery-${++codeNumber}` },
    recoveryCodeHasher: {
      hash: async (code) => `hash:${code}`,
      verify: async (code, hash) => hash === `hash:${code}`,
    },
    adminAccountRepository: {
      findById: async (adminId) => ({ id: adminId, status: 'active' }),
      setTotpReenrollmentRequiredAtomically: async ({ adminId }) => {
        reenrollmentRequired.add(adminId);
        return true;
      },
    },
    unitOfWork,
    auditRepository: audit,
    clock: createClock(),
  });

  const firstSet = await service.issue({ adminId: 'admin-1' });
  assert.equal(firstSet.length, RECOVERY_CODE_COUNT);
  const firstHash = 'hash:recovery-1';
  const secondSet = await service.issue({ adminId: 'admin-1' });
  assert.equal(secondSet.length, RECOVERY_CODE_COUNT);
  assert.equal(activeHashes.get('admin-1').has(firstHash), false);

  const consumeResults = await Promise.all([
    service.consume({ adminId: 'admin-1', code: 'recovery-11' }),
    service.consume({ adminId: 'admin-1', code: 'recovery-11' }),
  ]);
  assert.equal(consumeResults.filter((result) => result.consumed).length, 1);
  assert.equal(consumeResults.filter((result) => result.requiresTotpReenrollment).length, 1);
  assert.equal(audit.events.filter(({ event }) => event === 'admin.auth.recovery_code.consumed').length, 1);
  assert.equal(audit.events.filter(({ event }) => event === 'admin.auth.recovery_code.rejected').length, 1);
  assert.equal(reenrollmentRequired.has('admin-1'), true);
  assert.deepEqual(await service.consume({ adminId: 'admin-1', code: 'recovery-11' }), {
    consumed: false,
  });
});

test('recovery replacement and consumption roll back when audit or reenrollment fails', async () => {
  const activeHashes = new Map([['admin-1', new Set(['hash:old-code'])]]);
  const reenrollmentRequired = new Set();
  const snapshot = () => ({
    hashes: new Map([...activeHashes].map(([key, values]) => [key, new Set(values)])),
    reenrollment: new Set(reenrollmentRequired),
  });
  const restore = (state) => {
    activeHashes.clear();
    for (const [key, values] of state.hashes) activeHashes.set(key, values);
    reenrollmentRequired.clear();
    for (const key of state.reenrollment) reenrollmentRequired.add(key);
  };
  let auditFailure = false;
  const audit = {
    record: async (event) => {
      if (auditFailure) throw new Error('injected audit failure');
      return event;
    },
  };
  let codeNumber = 0;
  const service = new AdminRecoveryCodeService({
    recoveryCodeRepository: {
      replaceCodesAtomically: async ({ adminId, codeHashes }, transaction) => {
        assert.ok(transaction);
        activeHashes.set(adminId, new Set(codeHashes));
      },
      listActiveCodeHashes: async (adminId) => [...(activeHashes.get(adminId) || [])],
      consumeCodeAtomically: async ({ adminId, codeHash }, transaction) => {
        assert.ok(transaction);
        const codes = activeHashes.get(adminId);
        if (!codes || !codes.has(codeHash)) return false;
        codes.delete(codeHash);
        return true;
      },
    },
    recoveryCodeGenerator: { generate: async () => `new-code-${++codeNumber}` },
    recoveryCodeHasher: {
      hash: async (code) => `hash:${code}`,
      verify: async (code, hash) => hash === `hash:${code}`,
    },
    adminAccountRepository: {
      findById: async () => ({ id: 'admin-1', status: 'active' }),
      setTotpReenrollmentRequiredAtomically: async () => {
        throw new Error('injected reenrollment failure');
      },
    },
    unitOfWork: createRollbackUnitOfWork(snapshot, restore),
    auditRepository: audit,
    clock: createClock(),
  });

  auditFailure = true;
  await assert.rejects(service.issue({ adminId: 'admin-1' }), /injected audit failure/);
  assert.deepEqual([...activeHashes.get('admin-1')], ['hash:old-code']);

  auditFailure = false;
  await assert.rejects(
    service.consume({ adminId: 'admin-1', code: 'old-code' }),
    /injected reenrollment failure/,
  );
  assert.deepEqual([...activeHashes.get('admin-1')], ['hash:old-code']);
  assert.equal(reenrollmentRequired.has('admin-1'), false);
});

test('authorization denies inactive Admins and actions rejected by the injected policy', async () => {
  const audit = createAudit();
  let policyCalls = 0;
  const service = new AdminAuthorizationService({
    adminAccountRepository: {
      findById: async (adminId) => adminId === 'disabled'
        ? { id: adminId, status: 'disabled' }
        : { id: adminId, status: 'active' },
    },
    authorizationPolicy: {
      isAllowed: async () => {
        policyCalls += 1;
        return false;
      },
      isAllowedDuringTotpReenrollment: async () => false,
    },
    auditRepository: audit,
    clock: createClock(),
  });

  assert.equal(await service.isAllowed({ adminId: 'active', action: 'test.action' }), false);
  assert.equal(await service.isAllowed({ adminId: 'disabled', action: 'test.action' }), false);
  assert.equal(policyCalls, 1);
  assert.equal(audit.events.filter((event) => event.event === 'admin.authz.denied').length, 2);
});

test('a recovery-restricted Admin is authorized only through the injected reenrollment policy', async () => {
  const actions = [];
  const service = new AdminAuthorizationService({
    adminAccountRepository: {
      findById: async () => ({
        id: 'admin-1',
        status: 'active',
        totpReenrollmentRequired: true,
      }),
    },
    authorizationPolicy: {
      isAllowed: async () => {
        throw new Error('full-access policy must not run for recovery-restricted accounts');
      },
      isAllowedDuringTotpReenrollment: async ({ action }) => {
        actions.push(action);
        return action === 'approved-reenrollment-action';
      },
    },
    auditRepository: createAudit(),
    clock: createClock(),
  });

  assert.equal(
    await service.isAllowed({ adminId: 'admin-1', action: 'admin.dashboard.read' }),
    false,
  );
  assert.equal(
    await service.isAllowed({ adminId: 'admin-1', action: 'approved-reenrollment-action' }),
    true,
  );
  assert.deepEqual(actions, ['admin.dashboard.read', 'approved-reenrollment-action']);
});

test('login rate limiting applies approved windows and thresholds with injected bounded delay', async () => {
  const audit = createAudit();
  let queried;
  let recordedFailure;
  let counts = { accountFailures: ACCOUNT_FAILURE_THRESHOLD - 1, ipFailures: IP_FAILURE_THRESHOLD - 1 };
  const service = new AdminLoginRateLimitService({
    rateLimitRepository: {
      getFailureCounts: async (input) => {
        queried = input;
        return counts;
      },
      recordFailedLoginAtomically: async (input) => {
        recordedFailure = input;
        counts = {
          accountFailures: ACCOUNT_FAILURE_THRESHOLD,
          ipFailures: IP_FAILURE_THRESHOLD,
        };
        return counts;
      },
    },
    accountDelayPolicy: {
      getDelayMs: () => 5000,
      getMaximumDelayMs: () => 750,
    },
    delay: { wait: async () => {} },
    auditRepository: audit,
    clock: createClock(),
  });

  await assert.rejects(
    service.runLoginAttempt({
      accountKey: 'opaque-account-key',
      ipKey: 'opaque-ip-key',
      authenticate: async () => null,
    }),
    AdminLoginRateLimitedError,
  );
  assert.equal(queried.accountWindowMs, ACCOUNT_FAILURE_WINDOW_MS);
  assert.equal(queried.ipWindowMs, IP_FAILURE_WINDOW_MS);
  assert.equal(recordedFailure.accountWindowMs, ACCOUNT_FAILURE_WINDOW_MS);
  assert.equal(recordedFailure.ipWindowMs, IP_FAILURE_WINDOW_MS);
});

test('login attempt applies account delay before verification and blocks an IP at its threshold', async () => {
  const delayed = [];
  let counts = { accountFailures: ACCOUNT_FAILURE_THRESHOLD, ipFailures: 0 };
  const audit = createAudit();
  const service = new AdminLoginRateLimitService({
    rateLimitRepository: {
      getFailureCounts: async ({ accountWindowMs, ipWindowMs }) => {
        assert.equal(accountWindowMs, ACCOUNT_FAILURE_WINDOW_MS);
        assert.equal(ipWindowMs, IP_FAILURE_WINDOW_MS);
        return counts;
      },
      recordFailedLoginAtomically: async () => counts,
    },
    accountDelayPolicy: {
      getDelayMs: () => 5000,
      getMaximumDelayMs: () => 750,
    },
    delay: { wait: async (milliseconds) => delayed.push(milliseconds) },
    auditRepository: audit,
    clock: createClock(),
  });

  assert.deepEqual(
    await service.runLoginAttempt({
      accountKey: 'opaque-account-key',
      ipKey: 'opaque-ip-key',
      authenticate: async () => ({ adminId: 'admin-1' }),
    }),
    { adminId: 'admin-1' },
  );
  assert.deepEqual(delayed, [750]);

  counts = { accountFailures: ACCOUNT_FAILURE_THRESHOLD, ipFailures: IP_FAILURE_THRESHOLD };
  let authenticationInvoked = false;
  await assert.rejects(
    service.runLoginAttempt({
      accountKey: 'opaque-account-key',
      ipKey: 'opaque-ip-key',
      authenticate: async () => {
        authenticationInvoked = true;
        return null;
      },
    }),
    (error) => error instanceof AdminLoginRateLimitedError &&
      error.code === 'RATE_LIMITED' && error.status === 429,
  );
  assert.equal(authenticationInvoked, false);
  assert.deepEqual(delayed, [750]);
});

test('the tenth failed IP attempt is blocked and recorded as rate limited', async () => {
  let counts = { accountFailures: 0, ipFailures: IP_FAILURE_THRESHOLD - 1 };
  let recorded = false;
  const service = new AdminLoginRateLimitService({
    rateLimitRepository: {
      getFailureCounts: async () => counts,
      recordFailedLoginAtomically: async () => {
        recorded = true;
        counts = { accountFailures: 1, ipFailures: IP_FAILURE_THRESHOLD };
        return counts;
      },
    },
    accountDelayPolicy: {
      getDelayMs: () => 0,
      getMaximumDelayMs: () => 100,
    },
    delay: { wait: async () => {} },
    auditRepository: createAudit(),
    clock: createClock(),
  });

  await assert.rejects(
    service.runLoginAttempt({
      accountKey: 'opaque-account-key',
      ipKey: 'opaque-ip-key',
      authenticate: async () => null,
    }),
    AdminLoginRateLimitedError,
  );
  assert.equal(recorded, true);
});
