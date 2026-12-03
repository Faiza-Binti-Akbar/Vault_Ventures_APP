const assert = require('node:assert/strict');
const { test } = require('node:test');
const { MySqlAdminVerificationRepository } =
  require('../src/modules/admin-verification-queue/admin-verification-queue.repository.mysql');

const row = {
  requestId: 'request-public-id',
  applicantDisplayName: 'Synthetic Applicant',
  applicantStatus: 'active',
  applicantTier: '0',
  requestedTier: '1',
  status: 'pending',
  submittedAtUtc: '2026-11-28T10:20:30.123000Z',
  applicantNotes: null,
  decisionReason: null,
  decidedAtUtc: null,
  version: '9007199254740993',
};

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

test('verification queue uses the documented oldest-first pending Tier 1 cursor query', async () => {
  const pool = fixture([[row]]);
  const repository = new MySqlAdminVerificationRepository({ pool });
  const result = await repository.listPending({
    from: '2026-11-28T00:00:00.000Z',
    to: '2026-11-29T00:00:00.000Z',
    after: { requestId: 'previous', submittedAt: '2026-11-28T09:00:00.000Z' },
    limit: 26,
  });
  assert.deepEqual(result, [{
    requestId: row.requestId,
    applicantDisplayName: row.applicantDisplayName,
    applicantSuspended: false,
    applicantTier: 0,
    requestedTier: 1,
    status: 'pending',
    submittedAt: '2026-11-28T10:20:30.123Z',
    applicantNotes: null,
    decisionReason: null,
    decidedAt: null,
    version: row.version,
  }]);
  assert.match(pool.calls[0].sql, /r\.requested_tier = 1 AND r\.status = 'pending'/);
  assert.match(pool.calls[0].sql, /ORDER BY r\.submitted_at ASC, r\.public_id ASC\s+LIMIT \?/);
  assert.deepEqual(pool.calls[0].params, [
    '2026-11-28 00:00:00.000', '2026-11-29 00:00:00.000',
    '2026-11-28 09:00:00.000', '2026-11-28 09:00:00.000', 'previous', 26,
  ]);
  assert.doesNotMatch(pool.calls[0].sql, /evidence|storage_key|content/);
});

test('decision lock order is participant account then verification request', async () => {
  const transaction = fixture([
    [{ id: '31', accountId: '42' }],
    [{ id: '42' }],
    [{ id: '31' }],
    [row],
  ]);
  const repository = new MySqlAdminVerificationRepository({ pool: {} });
  const result = await repository.getForUpdate(row.requestId, transaction);
  assert.equal(result.requestId, row.requestId);
  assert.match(transaction.calls[1].sql, /FROM accounts WHERE id = \? FOR UPDATE/);
  assert.match(transaction.calls[2].sql, /FROM verification_requests[\s\S]+FOR UPDATE/);
  assert.deepEqual(transaction.calls[1].params, ['42']);
});

test('approval updates Tier 1, reviewer, reason, decision time and version on the locked connection', async () => {
  const updatedRow = {
    ...row, status: 'approved', applicantTier: '1',
    decisionReason: 'Reviewed', decidedAtUtc: '2026-11-28T10:30:00.000000Z', version: '9007199254740994',
  };
  const transaction = fixture([
    [{ id: '31', accountId: '42' }],
    [{ id: '77' }],
    { affectedRows: 1 },
    { affectedRows: 1 },
    [updatedRow],
  ]);
  const repository = new MySqlAdminVerificationRepository({ pool: {} });
  const result = await repository.applyDecision({
    requestId: row.requestId,
    expectedVersion: row.version,
    status: 'approved',
    reason: 'Reviewed',
    decidedAt: '2026-11-28T10:30:00.000Z',
    adminId: 'reviewer-public-id',
  }, transaction);
  assert.equal(result.applicantTier, 1);
  assert.equal(result.version, '9007199254740994');
  assert.match(transaction.calls[2].sql, /UPDATE accounts SET verification_tier = 1/);
  assert.match(transaction.calls[3].sql, /decided_by_admin_id = \?/);
  assert.match(transaction.calls[3].sql, /row_version = row_version \+ 1/);
  assert.deepEqual(transaction.calls[3].params, [
    'approved', '2026-11-28 10:30:00.000', '77', 'Reviewed', '31', row.version,
  ]);
});

test('overview metrics share pending Tier 1 predicate and half-open UTC decision ranges', async () => {
  const pool = fixture([
    [{ count: '0', oldestSubmittedAtUtc: null }],
    [{ approved: '4', rejected: '2' }],
  ]);
  const repository = new MySqlAdminVerificationRepository({ pool });
  assert.deepEqual(await repository.getPendingSummary(), { count: 0, oldestSubmittedAt: null });
  assert.match(pool.calls[0].sql, /requested_tier = 1 AND status = 'pending'/);
  assert.deepEqual(await repository.countDecisions(
    '2026-11-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z',
  ), { approved: 4, rejected: 2 });
  assert.match(pool.calls[1].sql, /decided_at >= \? AND decided_at < \?/);
  assert.deepEqual(pool.calls[1].params, ['2026-11-01 00:00:00.000', '2026-12-01 00:00:00.000']);
});
