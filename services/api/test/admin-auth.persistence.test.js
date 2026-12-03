const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const { test } = require('node:test');
const { createAdminTotpCipher } = require('../src/modules/admin-auth/admin-auth.totp-crypto');
const { createMySqlAdminSecurity } = require('../src/modules/admin-auth/admin-auth.persistence');
const {
  MySqlAdminAccountRepository, MySqlAdminTotpRepository, MySqlAdminRecoveryCodeRepository,
} = require('../src/modules/admin-auth/admin-auth.repository.mysql');
const { createAdminBrowserSecurity, createAtomicAdminLoginLimiter } = require('../src/modules/admin-auth/admin-auth.runtime-security');

const adminId = 'synthetic-admin-id';
const versionOne = 'fixture-v1';
const versionTwo = 'fixture-v2';
const factorId = 'ab'.repeat(16);
const date = new Date('2026-11-28T10:30:00.123Z');
const active = { id: '9007199254740993', status: 'active', reenrollmentRequired: 0 };

function keyFixture() {
  let version = versionOne;
  const keys = new Map([[versionOne, randomBytes(32)], [versionTwo, randomBytes(32)]]);
  return {
    provider: { async getCurrentKey() { return { version, key: keys.get(version) }; }, async getKey(v) { return keys.get(v); } },
    select: (next) => { version = next; },
  };
}

function sqlFixture(responses = []) {
  const calls = [];
  return {
    calls,
    async execute(sql, bindings) {
      calls.push({ sql, bindings });
      assert.ok(responses.length, 'Unexpected query');
      return [responses.shift()];
    },
  };
}

test('versioned AES-GCM rejects ciphertext tampering and context changes and rotates using the current key', async () => {
  const keys = keyFixture();
  const cipher = createAdminTotpCipher({ keyProvider: keys.provider });
  const secret = randomBytes(20);
  const first = await cipher.encrypt(secret, { adminId, factorId });
  const second = await cipher.encrypt(secret, { adminId, factorId });
  assert.notDeepEqual(second.nonce, first.nonce);
  assert.equal(first.keyVersion, versionOne);
  assert.deepEqual(await cipher.decrypt(first, { adminId }), secret);
  await assert.rejects(cipher.decrypt(first, { adminId: 'different-admin' }));
  await assert.rejects(cipher.decrypt({ ...first, factorId: 'cd'.repeat(16) }, { adminId }));
  const tampered = Buffer.from(first.ciphertext);
  tampered[0] ^= 1;
  await assert.rejects(cipher.decrypt({ ...first, ciphertext: tampered }, { adminId }));
  await assert.rejects(cipher.decrypt({ ...first, keyVersion: 'retired' }, { adminId }), /key is unavailable/);
  keys.select(versionTwo);
  const rotated = await cipher.rotate(first, { adminId });
  assert.equal(rotated.keyVersion, versionTwo);
  assert.equal(rotated.factorId, factorId);
  assert.deepEqual(await cipher.decrypt(rotated, { adminId }), secret);
});

test('enrollment locks the active account and rejects a changed predecessor or re-enrollment state', async () => {
  const cipher = createAdminTotpCipher({ keyProvider: keyFixture().provider });
  const sealed = await cipher.encrypt(randomBytes(20), { adminId, factorId });
  const repository = new MySqlAdminTotpRepository({ pool: {} });
  const input = { adminId, expectedFactorId: null, expectedReenrollmentRequired: true, sealed, enrolledAt: date, acceptedStep: 42 };
  const stale = sqlFixture([[{ ...active, reenrollmentRequired: 1 }], [{ factorId: 'cd'.repeat(16) }]]);
  assert.equal(await repository.activateFactorAtomically(input, stale), false);
  assert.equal(stale.calls.length, 2);
  const txn = sqlFixture([[{ ...active, reenrollmentRequired: 1 }], [], { affectedRows: 1 }, { affectedRows: 1 }]);
  assert.equal(await repository.activateFactorAtomically(input, txn), true);
  assert.match(txn.calls[0].sql, /FOR UPDATE/);
  assert.match(txn.calls[2].sql, /INSERT INTO admin_totp_factors/);
  assert.deepEqual(txn.calls[2].bindings, [Buffer.from(factorId, 'hex'), sealed.ciphertext, sealed.nonce, sealed.tag,
    versionOne, 42, '2026-11-28 10:30:00.123', active.id]);
  assert.match(txn.calls[3].sql, /reenrollment_required = FALSE/);
  const disabled = sqlFixture([[{ ...active, status: 'disabled' }]]);
  assert.equal(await repository.activateFactorAtomically(input, disabled), false);
});

test('replay and rotation compare factor identity without resetting the replay step during rotation', async () => {
  const keys = keyFixture();
  const cipher = createAdminTotpCipher({ keyProvider: keys.provider });
  const first = await cipher.encrypt(randomBytes(20), { adminId, factorId });
  keys.select(versionTwo);
  const sealed = await cipher.rotate(first, { adminId });
  const repository = new MySqlAdminTotpRepository({ pool: {} });
  const txn = sqlFixture([[active], { affectedRows: 1 }, [active], { affectedRows: 0 }, [active], { affectedRows: 1 }]);
  assert.equal(await repository.consumeStepAtomically({ adminId, factorId, step: 42 }, txn), true);
  assert.equal(await repository.consumeStepAtomically({ adminId, factorId, step: 42 }, txn), false);
  assert.match(txn.calls[1].sql, /factor_id = \?\s+AND \(last_accepted_step IS NULL OR last_accepted_step < \?\)/);
  assert.deepEqual(txn.calls[1].bindings, [42, active.id, Buffer.from(factorId, 'hex'), 42]);
  assert.equal(await repository.rotateCiphertextAtomically({ adminId, expectedKeyVersion: versionOne, sealed }, txn), true);
  assert.match(txn.calls[5].sql, /factor_id = \? AND key_version = \?/);
  assert.doesNotMatch(txn.calls[5].sql, /last_accepted_step/);
  assert.equal(txn.calls[5].bindings.at(-1), versionOne);
});

test('recovery replacement serializes under account lock and binds precisely ten hash records', async () => {
  const repository = new MySqlAdminRecoveryCodeRepository({ pool: {} });
  const codeHashes = Array.from({ length: 10 }, (_, i) => 'synthetic-hash-' + i);
  const txn = sqlFixture([[active], { affectedRows: 3 }, { affectedRows: 10 }]);
  await assert.rejects(repository.replaceCodesAtomically({ adminId, codeHashes: codeHashes.slice(1), issuedAt: date }, txn), /ten distinct/);
  assert.equal(txn.calls.length, 0);
  await repository.replaceCodesAtomically({ adminId, codeHashes, issuedAt: date }, txn);
  assert.match(txn.calls[0].sql, /FOR UPDATE/);
  assert.match(txn.calls[1].sql, /SET revoked_at/);
  const values = txn.calls[2].bindings;
  assert.equal(values.length, 50);
  assert.equal(values[1].length, 16);
  assert.deepEqual(values.filter((_, i) => i % 5 === 3), codeHashes);
  const restricted = sqlFixture([[{ ...active, reenrollmentRequired: 1 }]]);
  await assert.rejects(repository.replaceCodesAtomically({ adminId, codeHashes, issuedAt: date }, restricted), /enrolled Admin/);
  assert.equal(restricted.calls.length, 1);

  const claim = sqlFixture([[active], { affectedRows: 1 }, [active], { affectedRows: 0 }]);
  const inputs = { adminId, codeHash: codeHashes[0], consumedAt: date };
  assert.equal(await repository.consumeCodeAtomically(inputs, claim), true);
  assert.equal(await repository.consumeCodeAtomically(inputs, claim), false);
  assert.match(claim.calls[1].sql, /consumed_at IS NULL AND revoked_at IS NULL/);
});

test('re-enrollment invalidates the factor and session dependencies must be injected as a pair', async () => {
  const txn = sqlFixture([[active], { affectedRows: 1 }, { affectedRows: 1 }]);
  const repository = new MySqlAdminAccountRepository({ pool: {} });
  assert.equal(await repository.setTotpReenrollmentRequiredAtomically({ adminId }, txn), true);
  assert.match(txn.calls[1].sql, /reenrollment_required = TRUE/);
  assert.match(txn.calls[2].sql, /DELETE FROM admin_totp_factors/);
  assert.throws(() => createMySqlAdminSecurity({
    sessionCredentialGenerator: { generate: async () => 'unused' },
  }), /Both Admin session credential dependencies/);
});

test('MySQL recovery runs consumption, re-enrollment, session revocation and audit on one transaction', async () => {
  const pool = sqlFixture([
    [{ id: adminId, status: 'active', totpReenrollmentRequired: 0 }], [{ codeHash: 'fixture-hash' }],
  ]);
  const tx = sqlFixture([[active], { affectedRows: 1 }, [active], { affectedRows: 1 }, { affectedRows: 1 }]);
  const steps = [];
  const connection = { ...tx, beginTransaction: async () => steps.push('begin'),
    commit: async () => steps.push('commit'), release: () => steps.push('release') };
  const security = createMySqlAdminSecurity({
    pool: { ...pool, getConnection: async () => connection },
    auditRepository: { async record(event, actual) {
      assert.equal(actual, connection);
      assert.equal(event.event, 'admin.auth.recovery_code.consumed');
      steps.push('audit');
    } },
    clock: { now: () => date }, dummyPasswordHash: 'unused-fixture',
    keyProvider: keyFixture().provider, totpVerifier: { verify: async () => null },
    recoveryCodeGenerator: { generate: () => 'unused-fixture' },
    recoveryCodeHasher: { hash: async () => 'fixture-hash', verify: async (_, hash) => hash === 'fixture-hash' },
    async revokeSessionsForRecovery(event, actual) {
      assert.equal(actual, connection);
      assert.equal(event.reason, 'recovery');
      steps.push('revoke');
    },
  });
  assert.deepEqual(await security.recovery.consume({ adminId, code: 'fixture-code' }), {
    consumed: true, requiresTotpReenrollment: true,
  });
  assert.deepEqual(steps, ['begin', 'revoke', 'audit', 'commit', 'release']);
});

test('MySQL recovery defaults to Admin-only session revocation on the recovery transaction', async () => {
  const { provider } = keyFixture();
  const pool = sqlFixture([
    [{ id: adminId, status: 'active', totpReenrollmentRequired: 0 }],
    [{ codeHash: 'fixture-hash' }],
  ]);
  const tx = sqlFixture([
    [active], { affectedRows: 1 },
    [active], { affectedRows: 1 }, { affectedRows: 1 },
    [active], { affectedRows: 2 },
  ]);
  const steps = [];
  const connection = {
    ...tx,
    beginTransaction: async () => steps.push('begin'),
    commit: async () => steps.push('commit'),
    release: () => steps.push('release'),
  };
  const security = createMySqlAdminSecurity({
    pool: { ...pool, getConnection: async () => connection },
    auditRepository: { async record(_event, actual) {
      assert.equal(actual, connection);
      steps.push('audit');
    } },
    clock: { now: () => date }, dummyPasswordHash: 'unused-fixture',
    keyProvider: provider, totpVerifier: { verify: async () => null },
    recoveryCodeGenerator: { generate: () => 'unused-fixture' },
    recoveryCodeHasher: { hash: async () => 'fixture-hash', verify: async () => true },
  });
  assert.deepEqual(await security.recovery.consume({ adminId, code: 'fixture-code' }), {
    consumed: true, requiresTotpReenrollment: true,
  });
  assert.match(tx.calls[5].sql, /WHERE public_id = \?[\s\S]+FOR UPDATE/);
  assert.match(tx.calls[6].sql, /WHERE admin_account_id = \?[\s\S]+revoked_at IS NULL/);
  assert.deepEqual(steps, ['begin', 'audit', 'commit', 'release']);
});

test('MySQL TOTP composition binds a verified code to its factor and audits a stale claim', async () => {
  const { provider } = keyFixture();
  const secret = randomBytes(20);
  const sealed = await createAdminTotpCipher({ keyProvider: provider }).encrypt(secret, { adminId, factorId });
  const pool = sqlFixture([[sealed]]);
  const tx = sqlFixture([[active], { affectedRows: 0 }]);
  const events = [];
  const connection = { ...tx, beginTransaction: async () => {}, commit: async () => {}, release() {} };
  let verified;
  const security = createMySqlAdminSecurity({
    pool: { ...pool, getConnection: async () => connection },
    auditRepository: { async record(event, actual) {
      assert.equal(actual, connection);
      events.push(event);
    } },
    clock: { now: () => date }, dummyPasswordHash: 'unused-fixture', keyProvider: provider,
    totpVerifier: { async verify(input) {
      verified = input.secret;
      assert.deepEqual(verified, secret);
      return { matchedStep: 42 };
    } },
    recoveryCodeGenerator: { generate: () => 'unused-fixture' },
    recoveryCodeHasher: { hash: async () => 'unused-fixture', verify: async () => false },
    revokeSessionsForRecovery: async () => {},
  });
  assert.equal(await security.totp.verify({ adminId, code: '000042' }), false);
  assert.deepEqual(tx.calls[1].bindings, [42, active.id, Buffer.from(factorId, 'hex'), 42]);
  assert.deepEqual(verified, Buffer.alloc(secret.length));
  assert.deepEqual(events, [{ event: 'admin.auth.totp.replay_rejected', adminId, occurredAt: date }]);
});

test('browser security emits host-only TLS cookies and validates exact Origin and session-bound CSRF', async () => {
  const origin = 'https://admin.example.test';
  const cookieName = '__Host-fixture-admin';
  const browser = createAdminBrowserSecurity({ origin, cookieName, sameSite: 'strict', csrfHeader: 'x-fixture-csrf',
    csrfTokens: { async getExpected(id) { return id === 'session-a' ? 'fixture-csrf-a' : 'fixture-csrf-b'; } },
  });
  const req = (headers) => ({ get: (name) => headers[name] });
  const headers = { origin, 'x-fixture-csrf': 'fixture-csrf-a' };
  assert.equal(await browser.verifyMutation(req(headers), { sessionId: 'session-a' }), true);
  assert.equal(await browser.verifyMutation(req(headers), { sessionId: 'session-b' }), false);
  assert.equal(await browser.verifyMutation(req({ ...headers, origin: origin + '.evil.test' }), { sessionId: 'session-a' }), false);
  assert.equal(await browser.verifyMutation(req({ ...headers, origin: undefined }), { sessionId: 'session-a' }), false);
  assert.equal(browser.readSessionCookie(req({ cookie: cookieName + '=opaque_fixture' })), 'opaque_fixture');
  assert.equal(browser.readSessionCookie(req({ cookie: cookieName + '=first; ' + cookieName + '=second' })), null);
  const options = { secure: true, httpOnly: true, sameSite: 'strict', path: '/' };
  browser.setSessionCookie({ cookie(...args) { assert.deepEqual(args, [cookieName, 'fixture_opaque', options]); } }, 'fixture_opaque');
  browser.clearSessionCookie({ clearCookie(...args) { assert.deepEqual(args, [cookieName, options]); } });
  assert.throws(() => createAdminBrowserSecurity({ origin: 'http://admin.example.test' }), /exact HTTPS/);
});

test('atomic limiter commits the threshold failure and fails closed if storage or acknowledgement fails', async () => {
  let failures = 9;
  let authenticated = 0;
  let commits = 0;
  const repo = {
    async getFailureCounts() { return { accountFailures: failures, ipFailures: failures }; },
    async recordFailedLoginAtomically() {
      failures++;
      return { accountFailures: failures, ipFailures: failures };
    },
  };
  const dependencies = {
    accountDelayPolicy: { getDelayMs: () => 1, getMaximumDelayMs: () => 2 },
    delay: { async wait() {} }, clock: { now: () => date }, auditRepository: { async record() {} },
  };
  const attempt = { accountKey: 'fixture-account', ipKey: 'fixture-ip', async authenticate() { authenticated++; return null; } };
  const limiter = createAtomicAdminLoginLimiter({ ...dependencies, attemptStore: {
    async run(keys, work) {
      assert.deepEqual(keys, { accountKey: attempt.accountKey, ipKey: attempt.ipKey });
      const result = await work(repo);
      commits++;
      return result;
    },
  } });
  await assert.rejects(limiter.runLoginAttempt(attempt), (error) => error.status === 429 && commits === 1);
  await assert.rejects(limiter.runLoginAttempt(attempt), (error) => error.status === 429 && commits === 2);
  assert.equal(authenticated, 1);
  const badStores = [
    { async run() { throw new Error('fixture store unavailable'); } },
    { async run() { return { identity: { adminId } }; } },
  ];
  for (const attemptStore of badStores) {
    const invalid = createAtomicAdminLoginLimiter({ ...dependencies, attemptStore });
    await assert.rejects(invalid.runLoginAttempt(attempt), (error) => error.status === 503);
  }
  assert.equal(authenticated, 1);
});
