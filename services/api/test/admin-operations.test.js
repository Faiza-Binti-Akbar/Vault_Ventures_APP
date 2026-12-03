const assert = require('node:assert/strict');
const { test } = require('node:test');
const express = require('express');
const { errorHandler } = require('../src/middleware/error-handler');
const { createAdminOperationsRouter } = require('../src/modules/admin-read/admin-operations.routes');
const { createMemoryParticipantDirectory } = require('../src/modules/admin-read/admin-read.memory');
const { createMemoryVerificationStore } = require('../src/modules/admin-verification-queue/admin-verification-queue.memory');

const date = '2026-11-28T12:00:00.000Z';
const admin = {
  adminId: 'fixture-admin', active: true, fullAdmin: true, mfaComplete: true,
  permissions: ['participants:manage', 'businesses:read', 'businesses:moderate', 'audit:read', 'overview:read'],
};
const reason = 'Fixture private reason';
const mutation = (version = '0', other = {}) => ({ expectedVersion: version, reason, ...other });

async function fixture(t, options = {}) {
  const store = createMemoryVerificationStore([
    { requestId: 'pending', accountId: 'a', status: 'pending', version: 0, requestedTier: 1 },
    { requestId: 'approved', status: 'approved', requestedTier: 1, decidedAt: '2026-11-28T00:00:00.000Z' },
    { requestId: 'rejected', status: 'rejected', requestedTier: 1, decidedAt: '2026-11-29T00:00:00.000Z' },
    { requestId: 'other', status: 'rejected', requestedTier: 2, decidedAt: date },
  ], {
    accounts: new Map([
      ['a', { roles: ['founder', 'founder', 'investor'], status: 'active', version: 0 }],
      ['b', { roles: ['professional'], status: 'suspended', version: 0 }],
    ]),
    businesses: new Map([['firm', {
      businessId: 'firm', name: 'Fixture Firm', teaser: 'Stage 1', status: 'published', flagged: false,
      version: 0, lastReason: null, confidential: 'Fixture private document',
    }]]),
    participantSessions: new Map([['a-old', { accountId: 'a', revokedAt: null }], ['b-old', { accountId: 'b', revokedAt: null }]]),
  });
  const session = {
    resolve: async (req) => {
      const type = req.get('x-fixture-session');
      if (type === 'none') return null;
      if (type === 'non-admin') return { ...admin, fullAdmin: false };
      if (type === 'no-audit') return { ...admin, permissions: ['overview:read'] };
      return admin;
    },
    verifyMutation: async (req) => req.get('x-fixture-origin') === 'allowed',
  };
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => { req.requestId = 'req_test'; next(); });
  const accounts = [...store.readAdminState().accounts.entries()].map(([accountId, record]) => ({ accountId, ...record }));
  const participants = createMemoryParticipantDirectory(accounts.map((record) => ({ ...record, createdAt: date })), {
    getAccountState: (id) => store.readAdminState().accounts.get(id),
  });
  app.use(createAdminOperationsRouter({ store, participants, session, unitOfWork: store.unitOfWork,
    clock: { now: () => new Date(date) }, ...options }));
  app.use(errorHandler);
  const listener = await new Promise((resolve) => { const server = app.listen(0, '127.0.0.1', () => resolve(server)); });
  t.after(() => new Promise((resolve) => listener.close(resolve)));

  async function send(path, { body, identity = 'admin', origin = 'allowed' } = {}) {
    const reply = await fetch('http://127.0.0.1:' + listener.address().port + path, {
      method: body ? 'POST' : 'GET',
      headers: { 'x-fixture-session': identity, 'x-fixture-origin': origin, 'Content-Type': 'application/json' },
      body: body && JSON.stringify(body),
    });
    return { status: reply.status, ...await reply.json() };
  }
  return { store, send };
}

test('suspension revokes synthetic sessions, blocks linked review, and restore leaves sessions revoked', async (t) => {
  const { store, send } = await fixture(t);
  const body = mutation();
  assert.equal((await send('/users/a/suspension', { body: { ...body, reason: '   ' } })).status, 400);
  const results = await Promise.all([send('/users/a/suspension', { body }), send('/users/a/suspension', { body })]);
  assert.deepEqual(results.map(({ status }) => status).sort(), [200, 409]);
  assert.equal(store.readAdminState().participantSessions.get('a-old').revokedAt, date);
  assert.equal(store.readAdminState().participantSessions.get('b-old').revokedAt, null);
  assert.equal((await store.repository.findById('pending')).applicantSuspended, true);
  assert.equal((await send('/users/a/restoration', { body: mutation('1') })).data.status, 'active');
  assert.equal((await store.repository.findById('pending')).applicantSuspended, false);
  assert.equal(store.readAdminState().participantSessions.get('a-old').revokedAt, date);
  assert.deepEqual(store.auditEvents().map(({ event }) => event), ['AD-EVT-004', 'AD-EVT-012', 'AD-EVT-013']);
});

test('failed audit rolls back account suspension, revocation and listing changes', async (t) => {
  const { store, send } = await fixture(t, {
    auditRepository: { async record(event, tx) { tx.audit.push(event); throw new Error('Synthetic failure'); } },
  });
  assert.equal((await send('/users/a/suspension', { body: mutation() })).status, 500);
  assert.equal(store.readAdminState().accounts.get('a').status, 'active');
  assert.equal(store.readAdminState().participantSessions.get('a-old').revokedAt, null);
  assert.equal((await send('/businesses/firm/moderation-actions', { body: mutation('0', { action: 'suspend' }) })).status, 500);
  assert.equal(store.readAdminState().businesses.get('firm').status, 'published');
  assert.deepEqual(store.auditEvents(), []);
});

test('business review exposes Stage 1 only and applies each guarded moderation action', async (t) => {
  const { send } = await fixture(t);
  const item = (await send('/businesses')).data.items[0];
  assert.equal(item.teaser, 'Stage 1');
  assert.equal('confidential' in item, false);
  const path = '/businesses/firm/moderation-actions';
  assert.equal((await send(path, { body: mutation('0', { action: 'approve' }) })).status, 400);
  const flagged = (await send(path, { body: mutation('0', { action: 'flag' }) })).data;
  assert.equal(flagged.flagged, true);
  assert.equal(flagged.status, 'published');
  assert.equal((await send(path, { body: mutation('1', { action: 'flag' }) })).status, 409);
  assert.equal((await send(path, { body: mutation('1', { action: 'suspend' }) })).data.status, 'suspended');
  const restored = (await send(path, { body: mutation('2', { action: 'restore' }) })).data;
  assert.equal(restored.status, 'published');
  assert.equal(restored.flagged, true);
});

test('audit is authorized, redacted, filterable and newest-first with bounded pages', async (t) => {
  const { send, store } = await fixture(t);
  for (let i = 0; i < 7; i++) {
    await store.unitOfWork.run((tx) => store.auditRepository.record({
      adminId: 'fixture-admin', event: 'AD-EVT-008', requestId: 'req-' + i,
      occurredAt: '2026-11-28T0' + i + ':00:00.000Z', reason, credential: 'Fixture secret', payload: 'private',
    }, tx));
  }
  assert.equal((await send('/audit?limit=5', { identity: 'no-audit' })).status, 403);
  const latest = (await send('/audit?limit=5')).data;
  assert.deepEqual(latest.items.map(({ targetId }) => targetId), ['req-6', 'req-5', 'req-4', 'req-3', 'req-2']);
  assert.equal(latest.hasNext, true);
  assert.equal(JSON.stringify(latest).includes(reason), false);
  assert.equal(JSON.stringify(latest).includes('Fixture secret'), false);
  assert.equal((await send('/audit?event=AD-EVT-008&targetType=verification&q=REQ-0&from=2026-11-28&to=2026-11-29')).data.items.length, 1);
  assert.equal((await send('/audit?limit=5&page=2')).data.items.length, 2);
  assert.equal((await send('/audit?limit=101')).status, 400);
});

test('metrics de-duplicate roles and count only Tier 1 decisions in the explicit UTC interval', async (t) => {
  const { send } = await fixture(t);
  const path = '/overview/additional';
  assert.deepEqual((await send(path + '?from=2026-11-28&to=2026-11-29')).data, {
    totalParticipants: 2, accountCounts: { active: 1, suspended: 1 },
    roles: { founder: 1, investor: 1, professional: 1 }, verification: { approved: 1, rejected: 0 },
  });
  assert.equal((await send(path + '?from=2026-11-29&to=2026-11-30')).data.verification.rejected, 1);
  assert.equal((await send(path + '?from=2026-02-30&to=2026-04-01')).status, 400);
  assert.equal((await send(path + '?from=2026-11-28')).status, 400);
});

test('mutations require an authorized MFA Admin and a verified origin', async (t) => {
  const { send, store } = await fixture(t);
  const path = '/users/a/suspension';
  assert.equal((await send(path, { body: mutation(), identity: 'none' })).status, 401);
  assert.equal((await send(path, { body: mutation(), identity: 'non-admin' })).status, 404);
  assert.equal((await send(path, { body: mutation(), origin: 'denied' })).status, 403);
  assert.deepEqual(store.auditEvents(), []);
});
