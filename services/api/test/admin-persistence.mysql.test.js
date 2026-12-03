const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const { test } = require('node:test');
const { createMySqlAdminPersistence } = require('../src/modules/admin-persistence.mysql');

test('Admin MySQL composition injects repositories without opening a connection', () => {
  let queries = 0;
  const pool = {
    async execute() { queries++; throw new Error('Unexpected database query'); },
    async getConnection() { queries++; throw new Error('Unexpected database connection'); },
  };
  const persistence = createMySqlAdminPersistence({
    pool, clock: { now: () => new Date('2026-11-28T10:00:00.000Z') },
  });
  assert.equal(typeof persistence.adminAccountRepository.findByEmail, 'function');
  assert.equal(typeof persistence.sessionRepository.findByCredentialHash, 'function');
  assert.equal(typeof persistence.verificationRepository.getForUpdate, 'function');
  assert.equal(typeof persistence.operations.moderateBusiness, 'function');
  assert.equal(typeof persistence.auditRepository.listRedacted, 'function');

  const security = persistence.createAdminSecurity({
    dummyPasswordHash: 'synthetic-dummy-hash',
    keyProvider: {
      async getCurrentKey() { return { version: 'test-v1', key: randomBytes(32) }; },
      async getKey() { return randomBytes(32); },
    },
    totpVerifier: { async verify() { return null; } },
    recoveryCodeGenerator: { generate: () => 'synthetic-code' },
    recoveryCodeHasher: { hash: async () => 'synthetic-hash', verify: async () => false },
    sessionCredentialGenerator: { generate: () => 'opaque-fixture' },
    sessionCredentialHasher: { hash: async () => 'ab'.repeat(32) },
  });
  assert.equal(typeof security.sessions.create, 'function');
  assert.equal(typeof security.createChallengeService, 'function');
  assert.equal(typeof security.createLoginLimiter, 'function');
  assert.equal(queries, 0);
});

test('incomplete Admin database and time dependencies are rejected before use', () => {
  assert.throws(() => createMySqlAdminPersistence({
    pool: {}, clock: { now: () => new Date() },
  }), /injected MySQL pool/);
  assert.throws(() => createMySqlAdminPersistence({
    pool: { execute() {}, getConnection() {} }, clock: {},
  }), /injected clock/);
});
