const { test } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const { createAdminReadRouter } = require('../src/modules/admin-read/admin-read.routes');
const { createMemoryParticipantDirectory } = require('../src/modules/admin-read/admin-read.memory');
const { createMemoryVerificationStore } = require('../src/modules/admin-verification-queue/admin-verification-queue.memory');
const { errorHandler } = require('../src/middleware/error-handler');

const now = new Date('2026-11-28T00:00:00.000Z');
const principal = {
  adminId: 'test-admin', active: true, fullAdmin: true, mfaComplete: true,
  permissions: ['participants:list', 'participants:read', 'overview:read'],
};
const records = [
  { accountId: 'a', displayName: 'Alpha', roles: ['founder', 'investor'], status: 'active', verificationTier: 0, createdAt: '2026-11-21T00:00:00.000Z', emailVerified: true, phoneVerified: false, email: 'redacted@example.test', profile: { confidential: true } },
  { accountId: 'b', displayName: 'alpha two', roles: ['professional'], status: 'suspended', verificationTier: 1, createdAt: '2026-11-21T00:00:00.000Z', emailVerified: false, phoneVerified: false },
  { accountId: 'c', displayName: null, roles: ['investor'], status: 'active', verificationTier: 0, createdAt: '2026-11-20T23:59:59.999Z', emailVerified: false, phoneVerified: true },
  { accountId: 'd', displayName: 'Upper bound', roles: ['founder'], status: 'active', verificationTier: 0, createdAt: now.toISOString() },
];

async function setup(t, overrides = {}) {
  const store = createMemoryVerificationStore([
    { requestId: 'v1', status: 'pending', requestedTier: 1, submittedAt: '2026-11-27T23:00:00.000Z', applicantTier: 0, version: 0 },
    { requestId: 'v2', status: 'rejected', requestedTier: 1, submittedAt: '2026-11-25T23:00:00.000Z' },
  ]);
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => { req.requestId = 'req_admin_read'; next(); });
  app.use(createAdminReadRouter({
    participants: createMemoryParticipantDirectory(records, {
      getVerificationTier: async (id) => id === 'a' ? (await store.repository.findById('v1')).applicantTier : null,
    }),
    verification: store.repository,
    session: {
      resolve: async (req) => ({
        admin: principal,
        participant: { ...principal, fullAdmin: false },
        recovery: { ...principal, reenrollmentRequired: true },
        incomplete: { ...principal, mfaComplete: false },
        inactive: { ...principal, active: false },
        listOnly: { ...principal, permissions: ['participants:list'] },
      })[req.get('x-session')] ?? null,
    },
    clock: { now: () => now },
    ...overrides,
  }));
  app.use(errorHandler);
  const server = await new Promise((resolve) => {
    const listener = app.listen(0, '127.0.0.1', () => resolve(listener));
  });
  t.after(() => new Promise((resolve) => server.close(resolve)));
  async function send(path, session = 'admin', method = 'GET') {
    const res = await fetch('http://127.0.0.1:' + server.address().port + path, {
      method, headers: { 'x-session': session },
    });
    return { status: res.status, headers: res.headers, ...await res.json().catch(() => ({})) };
  }
  return { send, store };
}

test('directory combines case-insensitive name, role, tier and status and pages deterministically', async (t) => {
  const { send } = await setup(t);
  const first = await send('/users?q=%20ALPHA%20&limit=1');
  assert.equal(first.status, 200);
  assert.equal(first.headers.get('cache-control'), 'no-store');
  assert.deepEqual(first.meta, { requestId: 'req_admin_read' });
  assert.deepEqual(first.data, {
    items: [{ accountId: 'a', displayName: 'Alpha', roles: ['founder', 'investor'], status: 'active', verificationTier: 0, createdAt: '2026-11-21T00:00:00.000Z' }],
    page: 1, hasNext: true,
  });
  const second = (await send('/users?q=alpha&limit=1&page=2')).data;
  assert.deepEqual(second.items.map(({ accountId }) => accountId), ['b']);
  assert.equal(second.hasNext, false);
  const filtered = (await send('/users?q=ALPHA&role=professional&tier=1&status=suspended')).data;
  assert.deepEqual(filtered.items.map(({ accountId }) => accountId), ['b']);
  assert.deepEqual((await send('/users?q=alpha&tier=1&status=active')).data.items, []);
});

test('detail exposes verification indicators and excludes contact and profile content', async (t) => {
  const { send } = await setup(t);
  const { data } = await send('/users/a');
  assert.equal(data.emailVerified, true);
  assert.equal(data.phoneVerified, false);
  assert.equal('email' in data, false);
  assert.equal('profile' in data, false);
  assert.equal((await send('/users/missing')).status, 404);
  assert.equal((await send('/users/a/suspension', 'admin', 'POST')).status, 404);
});

test('malformed filters, repeated values and invalid pagination fail validation', async (t) => {
  const { send } = await setup(t);
  for (const query of ['q=a&q=b', 'sort=name', 'role=admin', 'status=deleted', 'tier=-1', 'limit=101', 'page=0', 'page=99999999999999999', 'q=' + 'x'.repeat(121)]) {
    const result = await send('/users?' + query);
    assert.equal(result.status, 400, query);
    assert.equal(result.error.code, 'VALIDATION_FAILED');
  }
  assert.equal((await send('/users/a?verbose=true')).status, 400);
  assert.equal((await send('/overview?date=today')).status, 400);
});

test('only session principals with read permissions reach participant or metric repositories', async (t) => {
  let reads = 0;
  const { send } = await setup(t, {
    participants: { async list() { reads++; return []; }, async findByPublicId() { reads++; } },
    verification: { async getPendingSummary() { reads++; } },
  });
  assert.equal((await send('/users', 'missing')).status, 401);
  for (const role of ['participant', 'recovery', 'incomplete', 'inactive']) {
    assert.equal((await send('/users', role)).status, 403);
    assert.equal((await send('/users/a', role)).status, 404);
    assert.equal((await send('/overview', role)).status, 403);
  }
  assert.equal((await send('/users/a', 'listOnly')).status, 404);
  assert.equal((await send('/overview', 'listOnly')).status, 403);
  assert.equal(reads, 0);
});

test('Overview and directory reflect shared verification updates and the seven-day account window', async (t) => {
  const { send, store } = await setup(t);
  assert.deepEqual((await send('/overview')).data, {
    pendingVerifications: 1, oldestPendingSeconds: 3600, newParticipants: 2,
  });
  await store.unitOfWork.run((tx) => store.repository.applyDecision({
    requestId: 'v1', status: 'approved',
  }, tx));
  assert.deepEqual((await send('/overview')).data, {
    pendingVerifications: 0, oldestPendingSeconds: null, newParticipants: 2,
  });
  assert.equal((await send('/users/a')).data.verificationTier, 1);
  assert.deepEqual((await send('/users?tier=1&q=alpha')).data.items.map(({ accountId }) => accountId), ['a', 'b']);
});

test('Overview preserves zero and marks independently failed sources unavailable', async (t) => {
  const noQueue = await setup(t, {
    participants: { async countCreatedBetween() { return 0; } },
    verification: { async getPendingSummary() { throw new Error('unavailable'); } },
  });
  assert.deepEqual((await noQueue.send('/overview')).data, {
    pendingVerifications: null, oldestPendingSeconds: null, newParticipants: 0,
  });
  const noAccounts = await setup(t, { participants: { async countCreatedBetween() { throw new Error('unavailable'); } } });
  assert.deepEqual((await noAccounts.send('/overview')).data, {
    pendingVerifications: 1, oldestPendingSeconds: 3600, newParticipants: null,
  });
});
