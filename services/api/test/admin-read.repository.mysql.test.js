const assert = require('node:assert/strict');
const { test } = require('node:test');
const express = require('express');
const { errorHandler } = require('../src/middleware/error-handler');
const { MySqlParticipantDirectory, createMySqlAdminReadRouter } = require('../src/modules/admin-read/admin-read.repository.mysql');

const row = {
  accountId: 'fixture-account',
  displayName: 'Fixture participant',
  roleCodes: 'founder,investor',
  verificationTier: '0',
  status: 'active',
  createdAtUtc: '2026-11-28T13:14:15.123000',
  emailVerified: '1',
  phoneVerified: 0,
  email: 'not-projected@example.test',
};
const summary = {
  accountId: row.accountId,
  displayName: row.displayName,
  roles: ['founder', 'investor'],
  verificationTier: 0,
  status: row.status,
  createdAt: '2026-11-28T13:14:15.123Z',
};

function fixture(responses) {
  const calls = [];
  return {
    calls,
    pool: {
      async execute(sql, params) {
        calls.push({ sql, params });
        assert.ok(responses.length, 'Unexpected SQL call');
        return [responses.shift()];
      },
    },
  };
}

test('MySQL directory binds literal search and filters before stable account pagination', async () => {
  const { pool, calls } = fixture([[row]]);
  const repository = new MySqlParticipantDirectory({ pool });
  const name = "Fixture %_';";
  const results = await repository.list({ name, role: 'founder', tier: 0, status: 'active', offset: 5, limit: 6 });
  assert.deepEqual(results, [summary]);
  assert.deepEqual(calls[0].params, [name, 'founder', 0, 'active', 6, 5]);
  assert.equal(calls[0].sql.includes(name), false);
  assert.match(calls[0].sql, /LOCATE\(CAST\(LOWER\(\?\)/);
  assert.match(calls[0].sql, /EXISTS \(SELECT 1 FROM account_roles r WHERE r.account_id = a.id AND r.removed_at IS NULL/);
  assert.match(calls[0].sql, /ORDER BY a.created_at DESC, a.public_id ASC\s+LIMIT \? OFFSET \?/);
});

test('MySQL detail uses public ID and projects only safe verification indicators', async () => {
  const { pool, calls } = fixture([[row], []]);
  const repository = new MySqlParticipantDirectory({ pool });
  assert.deepEqual(await repository.findByPublicId(row.accountId), { ...summary, emailVerified: true, phoneVerified: false });
  assert.equal(await repository.findByPublicId('missing'), null);
  assert.match(calls[0].sql, /WHERE a.public_id = \?/);
  assert.doesNotMatch(calls[0].sql, /a\.email\b|a\.phone_e164|password_hash/);
  assert.deepEqual(calls[0].params, [row.accountId]);
});

test('MySQL participant metrics bind UTC half-open intervals and count each active role once per account', async () => {
  const { pool, calls } = fixture([
    [{ count: '0' }],
    [{ total: 4, activeCount: 3, suspendedCount: 1, founderCount: 1, investorCount: 3, professionalCount: 2 }],
    [{ count: '9007199254740992' }],
  ]);
  const repository = new MySqlParticipantDirectory({ pool });
  const start = new Date('2026-11-21T12:13:14.500Z');
  const end = new Date('2026-11-28T12:13:14.500Z');
  assert.equal(await repository.countCreatedBetween(start, end), 0);
  assert.deepEqual(calls[0].params, ['2026-11-21 12:13:14.500', '2026-11-28 12:13:14.500']);
  assert.match(calls[0].sql, /created_at >= \? AND created_at < \?/);
  assert.deepEqual(await repository.getParticipantSummary(), {
    totalParticipants: 4,
    accountCounts: { active: 3, suspended: 1 },
    roles: { founder: 1, investor: 3, professional: 2 },
  });
  assert.deepEqual(calls[1].params, ['founder', 'investor', 'professional']);
  assert.equal([...calls[1].sql.matchAll(/EXISTS/g)].length, 3);
  await assert.rejects(repository.countCreatedBetween(start, end), /Invalid participant count/);
});

test('MySQL read composition enforces the existing Admin authorization before SQL', async (t) => {
  const { pool, calls } = fixture([[row]]);
  const app = express();
  app.use(createMySqlAdminReadRouter({
    pool, verification: {}, clock: { now: () => new Date() },
    session: { resolve: async (req) => req.get('x-fixture-admin') === 'yes' ? {
      adminId: 'fixture-admin', active: true, fullAdmin: true, mfaComplete: true, permissions: ['participants:list'],
    } : null },
  }));
  app.use(errorHandler);
  const server = await new Promise((resolve) => {
    const listener = app.listen(0, '127.0.0.1', () => resolve(listener));
  });
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const url = 'http://127.0.0.1:' + server.address().port + '/users';
  assert.equal((await fetch(url)).status, 401);
  assert.deepEqual(calls, []);
  const response = await fetch(url, { headers: { 'x-fixture-admin': 'yes' } });
  assert.equal(response.status, 200);
  assert.deepEqual((await response.json()).data.items, [summary]);
  assert.deepEqual(calls[0].params, [26, 0]);
});
