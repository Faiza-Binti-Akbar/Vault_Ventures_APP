const assert = require('node:assert/strict');
const { test } = require('node:test');
const {
  MySqlAdminOperationsRepository,
  MySqlAdminOperationsService,
} = require('../src/modules/admin-read/admin-operations.repository.mysql');

function fixture(responses) {
  const calls = [];
  return {
    calls,
    async execute(sql, params = []) {
      calls.push({ sql, params });
      assert.ok(responses.length, 'Unexpected SQL call');
      return [responses.shift()];
    },
  };
}

test('participant suspension persistence locks the participant and revokes only its sessions', async () => {
  const transaction = fixture([
    [{ id: '32', accountId: 'participant-public', status: 'active', version: '4' }],
    { affectedRows: 1 },
    { affectedRows: 2 },
  ]);
  const repository = new MySqlAdminOperationsRepository({ pool: {} });
  assert.deepEqual(await repository.findParticipantForUpdate('participant-public', transaction), {
    id: '32', accountId: 'participant-public', status: 'active', version: '4',
  });
  assert.match(transaction.calls[0].sql, /FROM accounts[\s\S]+FOR UPDATE/);
  assert.equal(await repository.setParticipantStatus({
    id: '32', expectedVersion: '4', fromStatus: 'active', toStatus: 'suspended',
    at: '2026-11-28T10:00:00.123Z',
  }, transaction), true);
  assert.match(transaction.calls[1].sql, /admin_status_version = admin_status_version \+ 1/);
  assert.deepEqual(transaction.calls[1].params, [
    'suspended', '2026-11-28 10:00:00.123', '32', 'active', '4',
  ]);
  assert.equal(await repository.revokeParticipantSessions({
    accountDbId: '32', revokedAt: '2026-11-28T10:00:00.123Z',
  }, transaction), 2);
  assert.match(transaction.calls[2].sql, /WHERE account_id = \? AND revoked_at IS NULL/);
});

test('Business reads project only title, Stage 1 summary and listing moderation state', async () => {
  const pool = fixture([[
    {
      businessId: 'business-public',
      name: 'Synthetic Business',
      teaser: 'Approved Stage 1 summary',
      status: 'suspended',
      flagged: '1',
      version: '2',
      lastReason: 'Review reason',
      confidential: 'must not escape',
    },
  ]]);
  const repository = new MySqlAdminOperationsRepository({ pool });
  assert.deepEqual(await repository.listBusinesses({ offset: 0, limit: 26 }), [{
    businessId: 'business-public',
    name: 'Synthetic Business',
    teaser: 'Approved Stage 1 summary',
    status: 'suspended',
    flagged: true,
    version: '2',
    lastReason: 'Review reason',
  }]);
  assert.match(pool.calls[0].sql, /b\.title AS name, b\.summary AS teaser/);
  assert.match(pool.calls[0].sql, /b\.status = 'published'/);
  assert.doesNotMatch(pool.calls[0].sql, /business_sections|business_documents|stage_3|stage_4/);
});

test('Business moderation records approved action codes and changes listing visibility only', async () => {
  const transaction = fixture([
    [{ id: '99' }],
    { affectedRows: 1 },
    { affectedRows: 1 },
  ]);
  const repository = new MySqlAdminOperationsRepository({ pool: {} });
  assert.equal(await repository.applyBusinessAction({
    businessDbId: '22',
    adminId: 'admin-public',
    action: 'suspend',
    expectedVersion: '3',
    reason: 'Policy reason',
    at: '2026-11-28T10:00:00.000Z',
  }, transaction), true);
  assert.match(transaction.calls[1].sql, /SET listing_suspended_at = \?, listing_row_version = listing_row_version \+ 1/);
  assert.doesNotMatch(transaction.calls[1].sql, /SET status/);
  assert.deepEqual(transaction.calls[1].params, ['2026-11-28 10:00:00.000', '22', '3']);
  assert.deepEqual(transaction.calls[2].params, [
    '22', '99', 'suspend_listing', 'Policy reason', '2026-11-28 10:00:00.000',
  ]);
});

test('MySQL Admin operations commit status, session revocation and audits together', async () => {
  const calls = [];
  const account = { id: '32', accountId: 'participant-public', status: 'active', version: '4' };
  const repository = {
    async findParticipantForUpdate(id, tx) {
      calls.push(['lock', id, tx]);
      return account;
    },
    async setParticipantStatus(input, tx) {
      calls.push(['status', input, tx]);
      return true;
    },
    async revokeParticipantSessions(input, tx) {
      calls.push(['revoke', input, tx]);
      return 2;
    },
    async getBusinessForUpdate() {},
    async applyBusinessAction() {},
    async listBusinesses() {},
    async findBusiness() {},
    async countDecisions() {},
  };
  const transaction = {};
  const auditRepository = {
    async record(event, tx) { calls.push(['audit', event, tx]); },
    async listRedacted() { return []; },
  };
  const service = new MySqlAdminOperationsService({
    repository,
    unitOfWork: { async run(work) { return work(transaction); } },
    auditRepository,
    clock: { now: () => new Date('2026-11-28T10:00:00.000Z') },
  });
  const result = await service.changeParticipantStatus({
    accountId: 'participant-public',
    adminId: 'admin-public',
    action: 'suspension',
    reason: 'Reason',
    expectedVersion: '4',
    requestRef: 'request-ref',
    reauthorize: async (tx) => {
      assert.equal(tx, transaction);
      return 'admin-public';
    },
  });
  assert.deepEqual(result, { accountId: 'participant-public', status: 'suspended', version: '5' });
  assert.deepEqual(calls.filter(([kind]) => kind === 'audit').map(([, event]) => event.event), [
    'AD-EVT-004', 'AD-EVT-012',
  ]);
  assert.equal(calls.filter(([kind]) => kind === 'audit').every(([, , tx]) => tx === transaction), true);
  assert.equal(calls.filter(([kind]) => kind === 'revoke').length, 1);
});

test('stale status version fails before writes or audit', async () => {
  const calls = [];
  const service = new MySqlAdminOperationsService({
    repository: {
      async findParticipantForUpdate() { return { id: '32', status: 'active', version: '8' }; },
      async setParticipantStatus() { calls.push('status'); },
      async revokeParticipantSessions() { calls.push('revoke'); },
      async getBusinessForUpdate() {},
      async applyBusinessAction() {},
      async listBusinesses() {},
      async findBusiness() {},
      async countDecisions() {},
    },
    unitOfWork: { async run(work) { return work({}); } },
    auditRepository: { async record() { calls.push('audit'); }, async listRedacted() {} },
    clock: { now: () => new Date() },
  });
  await assert.rejects(service.changeParticipantStatus({
    accountId: 'participant-public',
    adminId: 'admin-public',
    action: 'suspension',
    reason: 'Reason',
    expectedVersion: '7',
    reauthorize: async () => 'admin-public',
  }), (error) => error.status === 409 && error.code === 'STALE_VERSION');
  assert.deepEqual(calls, []);
});
