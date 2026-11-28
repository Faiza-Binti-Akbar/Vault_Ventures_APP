const assert = require('node:assert/strict');
const test = require('node:test');
const {
  MySqlAdminAccountRepository,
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
