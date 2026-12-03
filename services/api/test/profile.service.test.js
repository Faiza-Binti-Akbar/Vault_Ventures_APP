const assert = require('node:assert/strict');
const { test } = require('node:test');
const { ProfileService } = require('../src/modules/profiles/profile.service');
const { MySqlProfileRepository } = require('../src/modules/profiles/profile.repository.mysql');
const { demoCompletion } = require('../src/modules/profiles/profile.completion');
const { listCatalog } = require('../src/modules/profiles/profile.catalog');

test('profile reference reads reuse the canonical registry without publishing internal row IDs', async () => {
  const controller = {
    async execute(sql, bindings) {
      assert.match(sql, /FROM reference_list_entries\s+WHERE list_code = \? AND is_active = 1/);
      assert.match(sql, /ORDER BY sort_order, id/);
      assert.deepEqual(bindings, ['industry']);
      return [[{ code: 'fixture', label: 'Fixture', id: 9 }]];
    },
  };
  assert.deepEqual(await listCatalog(controller, 'industry'), [{ code: 'fixture', label: 'Fixture', isActive: true }]);
  await assert.rejects(listCatalog(controller, 'unapproved_list'), { code: 'NOT_FOUND' });
});

test('demo checklist routes saved-data gaps without counting portfolio or verification', () => {
  for (const role of ['founder', 'investor', 'professional']) {
    const initial = demoCompletion(role, {});
    assert.equal(initial.percentage, 0);
    assert.deepEqual(initial.actions.map(({ label }) => label), initial.missing);
    assert.deepEqual(initial.actions.slice(0, 2).map(({ section }) => section), ['personal', 'personal']);
    assert.equal(initial.actions[2].section, role === 'investor' ? 'investor' : 'experience');
    const saved = demoCompletion(role, { displayName: 'Saved participant', bio: 'Saved biography' });
    assert.ok(saved.percentage > initial.percentage);
    assert.ok(saved.actions.every(({ section }) => section !== 'personal'));
    assert.deepEqual(demoCompletion(role, { projects: [{ title: 'Ignored' }], verificationTier: 2 }), initial);
  }
});

test('demo completion recalculates after save and ignores profile photo and verification', async () => {
  const service = new ProfileService(new MemoryProfileRepository('founder'), { demoCompletionEnabled: true });
  assert.equal((await service.get(10)).completeness.percentage, 0);
  const updated = await service.update(10, { displayName: 'Founder', bio: 'Background' });
  assert.deepEqual(updated.completeness, {
    calculationStatus: 'demo', percentage: 67, missing: ['Add structured experience'],
    actions: [{ label: 'Add structured experience', section: 'experience' }],
  });
  const complete = await service.update(10, { experiences: [{ roleTitle: 'Engineer', industryCode: 'technology' }] });
  assert.equal(complete.completeness.percentage, 100);
});

test('demo investor and professional checklist rejects invalid values and excludes inapplicable expectations', () => {
  const investor = {
    displayName: 'Investor', bio: 'Background', investorType: 'large', availableAmount: '0',
    minAmount: '20', maxAmount: '10', industries: ['technology'], stagePreference: 'idea', riskPreference: 'low',
  };
  assert.deepEqual(demoCompletion('investor', investor).missing, ['Set available investment and the minimum and maximum range']);
  assert.equal(demoCompletion('investor', { ...investor, maxAmount: '30' }).percentage, 100);
  const professional = {
    displayName: 'Professional', bio: 'Background', experiences: [{ roleTitle: 'Engineer' }],
    skills: [{ code: 'software_development', proficiency: 'advanced' }], availabilityHoursPerWeek: 0,
    availableFrom: '2028-02-29', compensationType: 'equity', equityPct: '2.5',
  };
  assert.equal(demoCompletion('professional', professional).percentage, 100);
  assert.ok(demoCompletion('professional', { ...professional, availableFrom: '2026-02-29' }).missing.includes('Set weekly availability and a start date'));
  assert.notEqual(demoCompletion('professional', { ...professional, compensationType: 'hybrid' }).percentage, 100);
});
const { normalizeSelections, writeSelections } = require('../src/modules/profiles/profile.catalog');

test('catalog selections normalize and reject duplicate skill codes', () => {
  assert.deepEqual(normalizeSelections({ skills: [{ code: ' AI_ML ', proficiency: 'Expert' }] }),
    { skills: [{ code: 'ai_ml', proficiency: 'expert' }] });
  assert.throws(() => normalizeSelections({ skills: [
    { code: 'AI_ML', proficiency: 'expert' },
    { code: ' ai_ml ', proficiency: 'advanced' },
  ] }), { code: 'VALIDATION_FAILED' });
});

test('skill writes require active skill and proficiency and scope DML to the profile', async () => {
  const statements = [];
  const connection = { async execute(sql, args) {
    statements.push(args);
    return sql.startsWith('SELECT') ? [[{ id: 17 }]] : [];
  } };
  await writeSelections(connection, 'professional', 25, { skills: [{ code: 'ai_ml', proficiency: 'expert' }] });
  assert.deepEqual(statements, [[25], ['skill', 'ai_ml'], ['skill_proficiency', 'expert'], [25, 17, 'expert']]);
  await assert.rejects(writeSelections({ execute: async () => [[]] }, 'investor', 25, { stagePreference: 'unknown' }),
    { code: 'VALIDATION_FAILED' });
});

test('experience edits preserve matching rows and scope changed rows to the owning profile', async () => {
  for (const [role, owner] of [['founder', 'founder_profile_id'], ['professional', 'professional_profile_id']]) {
    const writes = [];
    const connection = {
      async beginTransaction() {},
      async execute(sql, args) {
        if (sql.startsWith('SELECT version FROM schema_migrations')) return [[]];
        if (sql.startsWith('SELECT compensation')) return [[{}]];
        if (sql.startsWith('SELECT id FROM reference_list_entries')) return [[{ id: 17 }]];
        if (sql.startsWith('SELECT id FROM')) return [[{ id: 30 }]];
        if (sql.startsWith('SELECT id, sort_order')) {
          assert.match(sql, new RegExp('WHERE ' + owner + ' = \\?'));
          assert.deepEqual(args, [30]);
          return [[
            { id: 41, sort_order: 0, role_title: 'Old entry', duration_months: null, organisation: null, industry_entry_id: 17 },
            { id: 42, sort_order: 1, role_title: 'Retained', duration_months: 12, organisation: null, industry_entry_id: 17 },
          ]];
        }
        if (sql.includes('_experiences')) writes.push([sql.split(' ')[0], args]);
        return [];
      },
      async commit() {},
      async rollback() { assert.fail('Unexpected rollback'); },
      release() {},
    };
    const repository = new MySqlProfileRepository({
      async execute(sql, versions) {
        assert.match(sql, /SELECT version FROM schema_migrations/);
        return [versions.map((version) => ({ version }))];
      },
      async getConnection() { return connection; },
    });
    await repository.updateProfile({ accountDbId: 10, accountRoleId: 20, role, input: {
      experiences: role === 'founder'
        ? [{ roleTitle: 'Retained', durationMonths: 12, industryCode: 'technology' }, { roleTitle: 'New entry', industryCode: 'technology' }]
        : [{ roleTitle: 'Retained', durationMonths: 12 }, { roleTitle: 'New entry' }],
    } });
    assert.deepEqual(writes, [
      ['UPDATE', [0, 42, 30]],
      ['INSERT', role === 'founder' ? [30, 'New entry', null, 17, 1] : [30, 'New entry', null, null, 1]],
      ['DELETE', [41, 30]],
    ]);
  }
});

class MemoryProfileRepository {
  constructor(role = 'founder', accountDbId = 10) {
    this.role = role;
    this.accountDbId = accountDbId;
    this.row = { displayName: null, profile: null, experiences: [] };
  }
  async assertReady() { return true; }
  async resolveSoleRole(accountDbId) { return accountDbId === this.accountDbId ? [{ id: 20, role_code: this.role }] : []; }
  async getProfile(accountDbId) {
    assert.equal(accountDbId, this.accountDbId);
    return this.row;
  }
  async updateProfile({ accountDbId, role, input }) {
    assert.equal(accountDbId, this.accountDbId);
    assert.equal(role, this.role);
    if (Object.hasOwn(input, 'displayName')) this.row.displayName = input.displayName;
    this.row.profile ??= {};
    const map = { investorType: 'investor_type', availableAmount: 'available_amount', minAmount: 'min_amount', maxAmount: 'max_amount', locationPreference: 'location_preference', involvementLevel: 'involvement_level', availabilityHoursPerWeek: 'availability_hours_per_week', availableFrom: 'available_from', compensationType: 'compensation_type', compensationMin: 'compensation_min', compensationMax: 'compensation_max', equityPct: 'equity_pct' };
    if (Object.hasOwn(input, 'bio')) this.row.profile.bio = input.bio;
    Object.entries(map).forEach(([source, target]) => { if (Object.hasOwn(input, source)) this.row.profile[target] = input[source]; });
    if (input.experiences) this.row.experiences = input.experiences.map((item) => ({ role_title: item.roleTitle, organisation: item.organisation ?? null, duration_months: item.durationMonths ?? null, industry_code: item.industryCode ?? null }));
  }
}

test('founder reads empty own profile and updates only defined fields', async () => {
  const repository = new MemoryProfileRepository('founder');
  const service = new ProfileService(repository);
  const empty = await service.get(10);
  assert.equal(empty.roleCode, 'founder');
  assert.equal(empty.completeness.percentage, null);
  const result = await service.update(10, { displayName: 'Founder Test', bio: 'Background', experiences: [{ roleTitle: 'Builder', durationMonths: 24, industryCode: 'technology' }] });
  assert.equal(result.profileFields.displayName, 'Founder Test');
  assert.equal(result.profileFields.experiences[0].roleTitle, 'Builder');
  assert.equal(result.profileFields.experiences[0].industryCode, 'technology');
});

test('investor validates non-negative BDT range and rejects unknown fields', async () => {
  const service = new ProfileService(new MemoryProfileRepository('investor'));
  await assert.rejects(service.update(10, { minAmount: '200.00', maxAmount: '100.00' }), (error) => error.code === 'VALIDATION_FAILED');
  await assert.rejects(service.update(10, { admin: true }), (error) => error.fields[0].field === 'admin');
  const result = await service.update(10, { investorType: 'small_micro', minAmount: '100.00', maxAmount: '200.00' });
  assert.equal(result.profileFields.investorType, 'small_micro');
});

test('professional validates hours, equity and structured experiences', async () => {
  const repository = new MemoryProfileRepository('professional');
  repository.row.profile = { available_from: new Date(2026, 10, 21) };
  const service = new ProfileService(repository);
  assert.equal((await service.get(10)).profileFields.availableFrom, '2026-11-21');
  await assert.rejects(service.update(10, { availabilityHoursPerWeek: 169, equityPct: '101' }), (error) => error.code === 'VALIDATION_FAILED');
  const result = await service.update(10, { availabilityHoursPerWeek: 20, compensationType: 'hybrid', equityPct: '2.50', experiences: [{ roleTitle: 'Engineer', organisation: 'Demo', durationMonths: 18 }] });
  assert.equal(result.profileFields.availabilityHoursPerWeek, 20);
  assert.equal(result.profileFields.experiences.length, 1);
});

test('profile isolation rejects another account and ambiguous multi-role context', async () => {
  const repository = new MemoryProfileRepository('founder');
  const service = new ProfileService(repository);
  await assert.rejects(service.get(999), (error) => error.code === 'ACTIVE_ROLE_REQUIRED');
  repository.resolveSoleRole = async () => [{ id: 1, role_code: 'founder' }, { id: 2, role_code: 'investor' }];
  await assert.rejects(service.get(10), (error) => error.code === 'ACTIVE_ROLE_REQUIRED');
});

test('profile API fails closed before M04 is applied', async () => {
  const service = new ProfileService({ assertReady: async () => false });
  await assert.rejects(service.get(10), (error) => error.code === 'PROFILE_SCHEMA_REQUIRED');
});

test('a stale role editor cannot save data into the newly selected role', async () => {
  const repository = new MemoryProfileRepository('investor');
  const service = new ProfileService(repository);
  await assert.rejects(service.update(10, { bio: 'Founder-only draft' }, 'founder'), { code: 'ACTIVE_ROLE_CHANGED' });
  assert.equal(repository.row.profile, null);
});

test('malformed display names and impossible availability dates return field errors', async () => {
  const service = new ProfileService(new MemoryProfileRepository('professional'));
  await assert.rejects(service.update(10, { displayName: 123, availableFrom: '2026-02-29' }),
    (error) => error.code === 'VALIDATION_FAILED' &&
      error.fields.map(({ field }) => field).join(',') === 'displayName,availableFrom');
  const result = await service.update(10, { availableFrom: '2028-02-29' });
  assert.equal(result.profileFields.availableFrom, '2028-02-29');
});

test('partial range updates validate against the locked stored range and roll back', async () => {
  for (const [role, input, row] of [
    ['investor', { minAmount: '20.00' }, { max_amount: '10.00' }],
    ['professional', { compensationMax: '10.00' }, { compensation_min: '20.00' }],
  ]) {
    const events = [];
    const connection = {
      async beginTransaction() { events.push('begin'); },
      async execute(sql, values) {
        assert.deepEqual(values, [20]);
        if (sql.startsWith('INSERT')) { events.push('upsert'); return []; }
        assert.match(sql, /WHERE account_role_id = \? FOR UPDATE$/);
        events.push('locked read');
        return [[row]];
      },
      async rollback() { events.push('rollback'); },
      release() { events.push('release'); },
    };
    const repository = new MySqlProfileRepository({ async getConnection() { return connection; } });
    await assert.rejects(repository.updateProfile({ accountDbId: 10, accountRoleId: 20, role, input }),
      (error) => error.code === 'VALIDATION_FAILED' && error.fields[0].field === Object.keys(input)[0]);
    assert.deepEqual(events, ['begin', 'upsert', 'locked read', 'rollback', 'release']);
  }
});
