const { test } = require('node:test');
const assert = require('node:assert/strict');
const { demandContext } = require('../src/modules/businesses/business.demand-context');

test('Business demand context preserves missingness, exact money and profile semantic boundaries', () => {
  const empty = demandContext({}, []);
  assert.equal(empty.compensation.codes, null);
  assert.equal(empty.commitment.code, null);
  assert.equal(empty.fundingTargetBdt, null);
  const filled = demandContext({ compensationPreference: 'hybrid', requiredAvailability: 'flexible',
    requiredExperienceLevel: 'entry', expectedInvolvement: 'hands_on', riskLevel: 'moderate', fundingTargetBdt: '0.00' }, [{ code: 'finance', active: 0 }]);
  assert.deepEqual(filled.compensation.codes, ['salary', 'equity']);
  assert.equal(filled.fundingTargetBdt, '0.00');
  assert.equal(filled.experience.comparison, 'distinct_from_skill_proficiency');
  assert.equal(filled.commitment.comparison, 'no_hour_threshold_defined');
  assert.equal(filled.risk.vocabulary, 'risk_level');
  assert.deepEqual(filled.requiredSkills, [{ code: 'finance', active: false }]);
  assert.equal(filled.matchingAvailable, false);
});
