const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const { test } = require('node:test');
const express = require('express');
const { errorHandler } = require('../src/middleware/error-handler');
const { createInjectedVerificationRouter } = require('../src/modules/admin-verification-queue/admin-verification-queue.injected.routes');
const { createMemoryVerificationStore } = require('../src/modules/admin-verification-queue/admin-verification-queue.memory');

const fullAdmin = {
  adminId: 'admin-test',
  active: true,
  fullAdmin: true,
  mfaComplete: true,
  permissions: ['verification:list', 'verification:read', 'verification:decide'],
};
const fixture = (requestId, fields = {}) => ({
  requestId, applicantDisplayName: 'Applicant ' + requestId,
  applicantSuspended: false, applicantTier: 0, requestedTier: 1, status: 'pending',
  submittedAt: '2026-11-20T00:00:00.000Z', applicantNotes: 'Synthetic notes',
  decisionReason: null, decidedAt: null, version: 0,
  ...fields,
});

async function setup(t, overrides = {}) {
  const store = createMemoryVerificationStore([
    fixture('b'), fixture('a'), fixture('later', { submittedAt: '2026-11-21T00:00:00.000Z' }),
    fixture('suspended', { applicantSuspended: true }), fixture('closed', { status: 'rejected' }),
  ]);
  const app = express();
  app.use((req, res, next) => { req.requestId = 'req_test'; next(); });
  app.use(express.json());
  app.use('/requests', createInjectedVerificationRouter({
    ...store, cursorKey: randomBytes(32),
    clock: { now: () => new Date('2026-11-28T00:00:00Z') },
    session: {
      resolve: async (req) => ({
        admin: fullAdmin,
        participant: { ...fullAdmin, fullAdmin: false },
        recovery: { ...fullAdmin, reenrollmentRequired: true },
        inactive: { ...fullAdmin, active: false },
        incomplete: { ...fullAdmin, mfaComplete: false },
        readOnly: { ...fullAdmin, permissions: ['verification:list', 'verification:read'] },
      })[req.get('x-fixture-session')] ?? null,
      verifyMutation: async (req) => req.get('x-fixture-origin') === 'valid',
    },
    ...overrides,
  }));
  app.use(errorHandler);
  const server = await new Promise((resolve) => {
    const listening = app.listen(0, '127.0.0.1', () => resolve(listening));
  });
  t.after(() => new Promise((resolve) => server.close(resolve)));

  async function send(path, { role = 'admin', mutation, origin = 'valid' } = {}) {
    const response = await fetch('http://127.0.0.1:' + server.address().port + '/requests' + path, {
      method: mutation ? 'POST' : 'GET',
      headers: { 'Content-Type': 'application/json', 'x-fixture-session': role, 'x-fixture-origin': origin },
      body: mutation ? JSON.stringify(mutation) : undefined,
    });
    return { status: response.status, ...(await response.json()) };
  }
  return {
    send,
    decide: (id, decision = 'approve', version = '0', options = {}) => send('/' + id + '/decision', {
      mutation: { decision, expectedVersion: version, reason: '  Synthetic reason  ' }, ...options,
    }),
    store,
  };
}

test('listing is pending-only with stable cursor order, filter binding and minimized detail', async (t) => {
  const { send } = await setup(t);
  const filter = 'submittedFrom=2026-11-20T00:00:00Z&submittedTo=2026-11-21T00:00:00Z';
  const first = await send('/?limit=1&' + filter);
  assert.equal(first.status, 200);
  assert.deepEqual(first.meta, { requestId: 'req_test' });
  assert.deepEqual(first.data.items.map(({ requestId }) => requestId), ['a']);
  assert.equal('applicantNotes' in first.data.items[0], false);
  const cursor = first.data.nextCursor;
  const second = await send('/?limit=2&' + filter + '&cursor=' + cursor);
  assert.deepEqual(second.data.items.map(({ requestId }) => requestId), ['b', 'suspended']);
  assert.equal(second.data.nextCursor, null);
  assert.equal((await send('/?cursor=' + cursor)).status, 400);
  assert.equal((await send('/?' + filter + '&cursor=x' + cursor)).status, 400);
  assert.equal((await send('/?status=rejected')).status, 400);
  assert.equal((await send('/?limit=101')).status, 400);
  assert.equal((await send('/a')).data.applicantNotes, 'Synthetic notes');
  assert.equal((await send('/missing')).status, 404);
});

test('authorization requires active Full Admin MFA, permission and mutation verification', async (t) => {
  const { send, decide, store } = await setup(t);
  assert.equal((await send('/', { role: 'missing' })).status, 401);
  for (const role of ['participant', 'recovery', 'inactive', 'incomplete']) {
    assert.equal((await send('/', { role })).status, 403);
    assert.equal((await send('/a', { role })).status, 404);
    assert.equal((await decide('a', 'approve', '0', { role })).status, 404);
  }
  assert.equal((await send('/a', { role: 'readOnly' })).status, 200);
  assert.equal((await decide('a', 'approve', '0', { role: 'readOnly' })).status, 404);
  assert.equal((await decide('a', 'approve', '0', { origin: 'invalid' })).status, 403);
  assert.deepEqual(store.auditEvents(), []);
});

test('all decisions enforce reason, status and version and write the correct audit events', async (t) => {
  const { send, decide, store } = await setup(t);
  for (const mutation of [
    { decision: 'approve', reason: ' ', expectedVersion: '0' },
    { decision: 'approve', reason: 'x'.repeat(501), expectedVersion: '0' },
    { decision: 'approve', reason: 'Reason' },
    { decision: 'unsupported', reason: 'Reason', expectedVersion: '0' },
  ]) assert.equal((await send('/a/decision', { mutation })).status, 400);
  assert.equal((await decide('a', 'approve', '7')).error.code, 'STALE_VERSION');
  assert.equal((await decide('suspended')).error.code, 'CONFLICT');
  assert.equal((await decide('closed')).error.code, 'CONFLICT');
  const approved = await decide('a');
  assert.equal(approved.data.status, 'approved');
  assert.equal(approved.data.version, '1');
  assert.equal(approved.data.decisionReason, 'Synthetic reason');
  assert.equal((await decide('b', 'reject')).data.status, 'rejected');
  assert.equal((await decide('later', 'request_more_information')).data.status, 'more_information_requested');
  assert.equal((await store.repository.findById('a')).applicantTier, 1);
  assert.equal((await store.repository.findById('b')).applicantTier, 0);
  assert.deepEqual(store.auditEvents().map(({ event }) => event), ['AD-EVT-008', 'AD-EVT-011', 'AD-EVT-009', 'AD-EVT-010']);
});

test('concurrent and duplicate decisions produce one write and one decision audit', async (t) => {
  const { decide, store } = await setup(t);
  const results = await Promise.all([decide('a', 'reject'), decide('a', 'reject')]);
  assert.deepEqual(results.map(({ status }) => status).sort(), [200, 409]);
  assert.equal(results.find(({ status }) => status === 409).error.code, 'STALE_VERSION');
  assert.equal((await decide('a', 'reject', '1')).error.code, 'CONFLICT');
  assert.equal(store.auditEvents().length, 1);
});

test('audit failure rolls back decision state', async (t) => {
  const { send, decide } = await setup(t, {
    auditRepository: { async record() { throw new Error('synthetic failure'); } },
  });
  assert.equal((await decide('a')).status, 500);
  assert.equal((await send('/a')).data.version, '0');
});

test('session revocation before commit rolls back decision and audit', async (t) => {
  const { send, decide, store } = await setup(t, {
    session: {
      resolve: async (_req, tx) => tx ? null : fullAdmin,
      verifyMutation: async () => true,
    },
  });
  assert.equal((await decide('a')).status, 401);
  assert.equal((await send('/a')).data.status, 'pending');
  assert.deepEqual(store.auditEvents(), []);
});
