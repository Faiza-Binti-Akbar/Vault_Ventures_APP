const assert = require('node:assert/strict');
const test = require('node:test');
const {
  MySqlAdminAccountRepository,
  MySqlAdminSessionRepository,
  MySqlAdminUnitOfWork,
  createMySqlAdminPasswordVerificationService,
} = require('../src/modules/admin-auth/admin-auth.repository.mysql');
const { Argon2PasswordHasher } = require('../src/modules/auth/password-hasher');

test('Admin lookup binds email and fails closed on missing or ambiguous results', async () => {
  const email = 'admin@example.test';
  const account = { id: 'test-admin', passwordHash: 'fixture-hash', status: 'active' };
  let rows = [account];
  const repository = new MySqlAdminAccountRepository({
    pool: {
      async execute(sql, params) {
        assert.match(sql, /FROM admin_accounts\s+WHERE email = \?/);
        assert.deepEqual(params, [email]);
        return [rows];
      },
    },
  });

  assert.deepEqual(await repository.findByEmail(email), account);
  rows = [];
  assert.equal(await repository.findByEmail(email), null);
  rows = [account, account];
  assert.equal(await repository.findByEmail(email), null);
});

test('Admin password domain accepts an injected MySQL lookup and audits only the identity', async () => {
  const password = 'synthetic-password';
  const passwordHash = await new Argon2PasswordHasher().hash(password);
  const occurredAt = new Date('2026-11-28T00:00:00Z');
  const events = [];
  const service = createMySqlAdminPasswordVerificationService({
    pool: { execute: async () => [[{ id: 'test-admin', status: 'active', passwordHash }]] },
    auditRepository: { record: async (event) => events.push(event) },
    clock: { now: () => occurredAt },
    dummyPasswordHash: passwordHash,
  });

  assert.deepEqual(
    await service.verifyCredentials({ email: 'admin@example.test', password }),
    { adminId: 'test-admin' },
  );
  assert.deepEqual(events, [{
    event: 'admin.auth.password.accepted',
    adminId: 'test-admin',
    occurredAt,
  }]);
});

test('Admin sessions use only the Admin principal and store a binary credential digest', async () => {
  const issuedAt = new Date('2026-11-28T10:00:00.000Z');
  const hash = 'a1'.repeat(32);
  const transaction = {
    calls: [],
    async execute(sql, params) {
      this.calls.push({ sql, params });
      if (this.calls.length === 1) return [[{ id: '9007199254740993', status: 'active', reenrollmentRequired: 0 }]];
      return [{ insertId: '44', affectedRows: 1 }];
    },
  };
  const repository = new MySqlAdminSessionRepository({ pool: {} });
  const created = await repository.createSession({
    adminId: 'admin-public-id',
    credentialHash: hash,
    issuedAt,
    lastSeenAt: issuedAt,
    absoluteExpiresAt: new Date('2026-11-28T18:00:00.000Z'),
  }, transaction);
  assert.match(created.id, /^[0-9a-f-]{36}$/);
  assert.match(transaction.calls[0].sql, /FROM admin_accounts[\s\S]+FOR UPDATE/);
  assert.match(transaction.calls[1].sql, /admin_account_id,[\s\S]+admin_credential_hash,[\s\S]+admin_last_seen_at/);
  assert.match(transaction.calls[1].sql, /VALUES \(\?, NULL, NULL, NULL, \?, \?, \?, \?, \?\)/);
  assert.deepEqual(transaction.calls[1].params.slice(1, 4), [
    '9007199254740993', Buffer.from(hash, 'hex'), '2026-11-28 10:00:00.000',
  ]);
  await assert.rejects(repository.createSession({
    adminId: 'admin-public-id', credentialHash: 'plaintext',
    issuedAt, lastSeenAt: issuedAt, absoluteExpiresAt: issuedAt,
  }, transaction), /SHA-256/);
});

test('Admin session validation locks Admin first and applies idle and absolute deadlines', async () => {
  const at = new Date('2026-11-28T10:10:00.000Z');
  const transaction = {
    calls: [],
    async execute(sql, params) {
      this.calls.push({ sql, params });
      if (this.calls.length === 1) return [[{ id: '7', status: 'active', reenrollmentRequired: 0 }]];
      if (this.calls.length === 2) return [[{
        lastSeenAt: new Date('2026-11-28T10:09:00.000Z'),
        expiresAt: new Date('2026-11-28T18:00:00.000Z'),
      }]];
      return [{ affectedRows: 1 }];
    },
  };
  const repository = new MySqlAdminSessionRepository({ pool: {} });
  assert.equal(await repository.touchIfActiveAtomically({
    sessionId: 'session-public-id',
    adminId: 'admin-public-id',
    at,
    absoluteExpiresAt: new Date('2026-11-28T18:00:00.000Z'),
  }, transaction), true);
  assert.match(transaction.calls[0].sql, /FROM admin_accounts[\s\S]+FOR UPDATE/);
  assert.match(transaction.calls[1].sql, /FROM auth_sessions[\s\S]+FOR UPDATE/);
  assert.deepEqual(transaction.calls[2].params, [
    '2026-11-28 10:10:00.000', 'session-public-id', '7',
  ]);
  await assert.rejects(repository.findByCredentialHash('not-a-digest'), /SHA-256/);
});

function transactionFixture({ beginError, rollbackError } = {}) {
  const calls = [];
  const connection = {
    beginTransaction: async () => {
      calls.push('begin');
      if (beginError) throw beginError;
    },
    commit: async () => calls.push('commit'),
    rollback: async () => {
      calls.push('rollback');
      if (rollbackError) throw rollbackError;
    },
    release: () => calls.push('release'),
    destroy: () => calls.push('destroy'),
  };
  const unitOfWork = new MySqlAdminUnitOfWork({ pool: { getConnection: async () => connection } });
  return { calls, connection, unitOfWork };
}

test('Admin unit of work commits on success and releases its connection', async () => {
  const { calls, connection, unitOfWork } = transactionFixture();
  const result = await unitOfWork.run(async (transaction) => {
    assert.equal(transaction, connection);
    calls.push('work');
    return 'finished';
  });
  assert.equal(result, 'finished');
  assert.deepEqual(calls, ['begin', 'work', 'commit', 'release']);
});

test('Admin unit of work rolls back and releases on work failure', async () => {
  const { calls, unitOfWork } = transactionFixture();
  const failure = new Error('synthetic audit failure');
  await assert.rejects(unitOfWork.run(async () => { throw failure; }), (error) => error === failure);
  assert.deepEqual(calls, ['begin', 'rollback', 'release']);
});

test('Admin unit of work discards the connection when rollback fails', async () => {
  const rollbackError = new Error('synthetic rollback failure');
  const { calls, unitOfWork } = transactionFixture({ rollbackError });
  const failure = new Error('synthetic write failure');
  await assert.rejects(unitOfWork.run(async () => { throw failure; }), (error) => {
    assert.deepEqual(error.errors, [failure, rollbackError]);
    return true;
  });
  assert.deepEqual(calls, ['begin', 'rollback', 'destroy']);
});

test('Admin unit of work discards the connection when transaction start fails', async () => {
  const failure = new Error('Synthetic begin failure');
  const { calls, unitOfWork } = transactionFixture({ beginError: failure });
  await assert.rejects(unitOfWork.run(() => assert.fail('Work must not run')), (error) => error === failure);
  assert.deepEqual(calls, ['begin', 'destroy']);
});
