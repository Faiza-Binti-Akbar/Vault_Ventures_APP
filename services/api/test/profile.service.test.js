const assert = require('node:assert/strict');
const { test } = require('node:test');
const { ProfileService } = require('../src/modules/profiles/profile.service');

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
    if (input.experiences) this.row.experiences = input.experiences.map((item) => ({ role_title: item.roleTitle, organisation: item.organisation ?? null, duration_months: item.durationMonths ?? null }));
  }
}

test('founder reads empty own profile and updates only defined fields', async () => {
  const repository = new MemoryProfileRepository('founder');
  const service = new ProfileService(repository);
  const empty = await service.get(10);
  assert.equal(empty.roleCode, 'founder');
  assert.equal(empty.completeness.percentage, null);
  const result = await service.update(10, { displayName: 'Founder Test', bio: 'Background', experiences: [{ roleTitle: 'Builder', durationMonths: 24 }] });
  assert.equal(result.profileFields.displayName, 'Founder Test');
  assert.equal(result.profileFields.experiences[0].roleTitle, 'Builder');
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
