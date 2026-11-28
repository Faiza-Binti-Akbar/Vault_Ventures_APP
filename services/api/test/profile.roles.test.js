const assert = require('node:assert/strict');
const { test } = require('node:test');
const { mutateRole, resolveRole } = require('../src/modules/profiles/profile.roles');

function database() {
  let roles = [
    { id: 10, accountId: 1, role_code: 'founder', removed_at: null },
    { id: 20, accountId: 2, role_code: 'professional', removed_at: null },
  ];
  let active = new Map();
  let profiles = new Map();
  let snapshot;
  const connection = {
    failProfile: false,
    async beginTransaction() { snapshot = { roles: [...roles], active: new Map(active), profiles: new Map(profiles) }; },
    async commit() {},
    async rollback() { ({ roles, active, profiles } = snapshot); },
    release() {},
    async execute(sql, [first, second]) {
      if (sql.startsWith('SELECT id FROM accounts')) return [[first === 1 || first === 2 ? { id: first } : undefined]];
      if (sql.startsWith('SELECT r.id')) {
        return [roles.filter((row) => row.accountId === first).map((row) => ({ ...row, active_role_id: active.get(first) ?? null }))];
      }
      if (sql.startsWith('UPDATE accounts')) active.set(second, first);
      else if (sql.startsWith('INSERT INTO account_roles')) {
        const id = 21 + roles.length;
        roles.push({ id, accountId: first, role_code: second, removed_at: null });
        return [{ insertId: id }];
      } else if (/^INSERT INTO (founder|investor|professional)_profiles/.test(sql)) {
        if (connection.failProfile) throw new Error('Profile initialization failed');
        profiles.set(first, sql.split(' ')[2]);
      } else assert.fail(sql);
      return [[]];
    },
  };
  return {
    async getConnection() { return connection; },
    role: (id) => active.get(id),
    initialized: (id) => profiles.get(id),
    connection,
  };
}

test('enrollment preserves current role and initializes only the new membership profile', async () => {
  const pool = database();
  assert.deepEqual(await mutateRole(pool, 1, { roleCode: 'investor' }, true), { roleCode: 'investor' });
  assert.equal(pool.role(1), 10);
  assert.equal(pool.initialized(23), 'investor_profiles');
  await assert.rejects(mutateRole(pool, 1, { roleCode: 'investor' }, true), { code: 'ROLE_ALREADY_ENROLLED' });
  await mutateRole(pool, 1, { roleCode: 'investor' }, false);
  assert.equal(pool.role(1), 23);
  assert.equal(pool.role(2), undefined);
  await mutateRole(pool, 1, { roleCode: 'founder' }, false);
  assert.equal(pool.role(1), 10);
});

test('role changes reject foreign memberships, unsupported roles and spoofed account input', async () => {
  const pool = database();
  await assert.rejects(mutateRole(pool, 1, { roleCode: 'professional' }, false), { code: 'ROLE_NOT_ENROLLED' });
  for (const input of [{ roleCode: 'admin' }, { roleCode: 'deal_manager' }, { roleCode: 'investor', accountId: 2 }]) {
    await assert.rejects(mutateRole(pool, 1, input, true), { code: 'VALIDATION_FAILED' });
  }
  assert.equal(pool.role(1), undefined);
  assert.equal(pool.role(2), undefined);
});

test('profile initialization failure rolls back the new role and stored selection', async () => {
  const pool = database();
  pool.connection.failProfile = true;
  await assert.rejects(mutateRole(pool, 1, { roleCode: 'investor' }, true), /Profile initialization failed/);
  assert.equal(pool.role(1), undefined);
  await assert.rejects(mutateRole(pool, 1, { roleCode: 'investor' }, false), { code: 'ROLE_NOT_ENROLLED' });
});

test('role resolution fails closed for ambiguous, removed or foreign selections', () => {
  const founder = { id: 10, role_code: 'founder', active_role_id: null, removed_at: null };
  const investor = { id: 11, role_code: 'investor', active_role_id: null, removed_at: null };
  assert.deepEqual(resolveRole([founder]), [founder]);
  assert.deepEqual(resolveRole([founder, investor]), []);
  assert.deepEqual(resolveRole([{ ...founder, active_role_id: 99 }]), []);
  assert.deepEqual(resolveRole([{ ...founder, active_role_id: 10, removed_at: 'removed' }]), []);
  const active = [{ ...founder, active_role_id: '11' }, { ...investor, active_role_id: '11' }];
  assert.deepEqual(resolveRole(active), [active[1]]);
});
