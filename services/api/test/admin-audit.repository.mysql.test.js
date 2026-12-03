const assert = require('node:assert/strict');
const { test } = require('node:test');
const { MySqlAdminAuditRepository } = require('../src/modules/admin-read/admin-audit.repository.mysql');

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

test('audit writes resolve internal references and persist only the redaction allowlist', async () => {
  const db = fixture([
    [{ id: '9007199254740993' }],
    [{ id: '31' }],
    { insertId: '51', affectedRows: 1 },
  ]);
  const repository = new MySqlAdminAuditRepository({ pool: db });
  const transaction = { execute: db.execute.bind(db) };
  await repository.record({
    event: 'AD-EVT-008',
    adminId: 'admin-public',
    requestId: 'verification-public',
    occurredAt: '2026-11-28T10:00:00.123Z',
    reason: 'Reviewed for Tier 1',
    fromStatus: 'pending',
    toStatus: 'approved',
    fromTier: 0,
    toTier: 1,
    password: 'must-not-be-persisted',
    credential: 'must-not-be-persisted',
    token: 'must-not-be-persisted',
    document: 'must-not-be-persisted',
  }, transaction);
  assert.match(db.calls[0].sql, /FROM admin_accounts WHERE public_id = \?/);
  assert.match(db.calls[1].sql, /FROM verification_requests WHERE public_id = \?/);
  assert.match(db.calls[2].sql, /INSERT INTO audit_log_entries/);
  assert.deepEqual(db.calls[2].params, [
    'admin', '9007199254740993', 'AD-EVT-008', 'verification', '31', 'success',
    'Reviewed for Tier 1',
    JSON.stringify({ fromStatus: 'pending', toStatus: 'approved', fromTier: 0, toTier: 1 }),
    null, '2026-11-28 10:00:00.123',
  ]);
  assert.doesNotMatch(JSON.stringify(db.calls[2].params), /must-not-be-persisted/);
});

test('authentication event mapping records anonymous failures without credential material', async () => {
  const db = fixture([
    { insertId: '52', affectedRows: 1 },
  ]);
  const repository = new MySqlAdminAuditRepository({ pool: db });
  await repository.record({
    event: 'admin.auth.password.rejected',
    occurredAt: new Date('2026-11-28T10:00:00.000Z'),
    password: 'synthetic-password',
  });
  assert.deepEqual(db.calls[0].params.slice(0, 7), [
    'system', null, 'AD-EVT-002', 'admin', null, 'failure', null,
  ]);
  assert.doesNotMatch(JSON.stringify(db.calls[0].params), /synthetic-password/);
});

test('audit viewer returns only public references and redacted status transitions', async () => {
  const db = fixture([[
    {
      event: 'AD-EVT-008',
      actor: 'admin-public',
      targetId: 'verification-public',
      targetType: 'verification',
      occurredAtUtc: '2026-11-28T10:00:00.123000Z',
      fromStatus: 'pending',
      toStatus: 'approved',
      reason: 'not selected',
      actorRef: '9007199254740993',
      targetRef: '31',
      changeSummary: '{"password":"not selected"}',
    },
  ]]);
  const repository = new MySqlAdminAuditRepository({ pool: db });
  const rows = await repository.listRedacted({
    q: 'review', event: 'AD-EVT-008', targetType: 'verification',
    from: '2026-11-01T00:00:00.000Z', to: '2026-12-01T00:00:00.000Z',
    page: 2, limit: 5,
  });
  assert.deepEqual(rows, [{
    event: 'AD-EVT-008',
    actor: 'admin-public',
    targetId: 'verification-public',
    targetType: 'verification',
    occurredAt: '2026-11-28T10:00:00.123Z',
    fromStatus: 'pending',
    toStatus: 'approved',
  }]);
  assert.doesNotMatch(db.calls[0].sql, /l\.reason|l\.actor_ref AS|l\.target_ref AS/);
  assert.deepEqual(db.calls[0].params, [
    'review', 'review', 'review', 'AD-EVT-008', 'verification',
    '2026-11-01 00:00:00.000', '2026-12-01 00:00:00.000', 6, 5,
  ]);
});

test('audit writes reject unmappable targets instead of writing malformed history', async () => {
  const db = fixture([]);
  const repository = new MySqlAdminAuditRepository({ pool: db });
  await assert.rejects(repository.record({
    event: 'AD-EVT-014', adminId: 'admin-public', targetId: 'business-public',
    targetType: 'unknown', occurredAt: new Date(),
  }), /Unsupported audit target type/);
  assert.deepEqual(db.calls, []);
});
