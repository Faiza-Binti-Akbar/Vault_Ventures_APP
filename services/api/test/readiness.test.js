const assert = require('node:assert/strict');
const { test } = require('node:test');

const { rubric, score } = require('../src/modules/businesses/readiness/scoring');
const { applyPatch } = require('../src/modules/businesses/readiness/routes');

const allAnswers = (pick) => Object.fromEntries(rubric.factors.flatMap((factor) =>
  factor.questions.map((question) => [question.id, pick(question)])));

test('readiness-r1 contains the approved sixteen questions and eight equal factors', () => {
  assert.equal(rubric.version, 'readiness-r1');
  assert.equal(rubric.factors.length, 8);
  assert.equal(rubric.factors.flatMap(({ questions }) => questions).length, 16);
  assert.equal(rubric.factors.reduce((sum, { weightBps }) => sum + weightBps, 0), 10000);
  assert.ok(rubric.factors.every(({ weightBps, questions }) => weightBps === 1250 && questions.length === 2));
});

test('deterministic scoring preserves exact threshold and half-up display arithmetic', () => {
  const maximum = score(allAnswers((question) => question.options.at(-1).code), '0.00');
  assert.equal(maximum.overallScore, 100);
  assert.ok(maximum.factors.every(({ numerator, weak, incomplete }) => numerator === 200 && !weak && !incomplete));

  const zero = score(allAnswers((question) => question.options[0].code), '0.00');
  assert.equal(zero.overallScore, 0);
  assert.ok(zero.factors.every(({ weak }) => weak));

  const answers = allAnswers((question) => question.options.at(-1).code);
  answers.funding_basis = 'itemized';
  answers.funding_use = 'uses';
  const fraction = score(answers, '10.00').factors.find(({ code }) => code === 'funding_requirement_realism');
  assert.deepEqual({ numerator: fraction.numerator, weak: fraction.weak }, { numerator: 125, weak: false });
  assert.equal(Math.floor((fraction.numerator + 1) / 2), 63);
});

test('incomplete scoring exposes exact missingness without confirming a weak area', () => {
  const result = score({ market_segment: 'yes', funding_basis: 'none', funding_use: 'none' }, null);
  assert.equal(result.overallScore, null);
  const market = result.factors.find(({ code }) => code === 'market_potential');
  assert.deepEqual(market.missing, ['market_evidence']);
  assert.equal(market.weak, false);
  const funding = result.factors.find(({ code }) => code === 'funding_requirement_realism');
  assert.deepEqual(funding.missing, ['funding_target_bdt']);
  assert.equal(funding.weak, false);
});

test('input patches are ordered, partial, clearable and reject ambiguous or unknown values', () => {
  const saved = { answers: { market_segment: 'yes' }, resumeFactor: 'market_potential' };
  assert.deepEqual(applyPatch({ answers: [
    { questionId: 'model_costs', answerCode: 'yes' },
    { questionId: 'market_segment', answerCode: null },
  ], resumeFactor: 'business_model_clarity' }, saved), {
    answers: { model_costs: 'yes' }, resumeFactor: 'business_model_clarity',
  });
  assert.throws(() => applyPatch({ answers: [
    { questionId: 'model_costs', answerCode: 'yes' },
    { questionId: 'model_costs', answerCode: 'no' },
  ] }, saved), /distinct question IDs/);
  assert.throws(() => applyPatch({ answers: [{ questionId: 'unknown', answerCode: 'yes' }] }, saved), /approved option/);
  assert.throws(() => applyPatch({ answers: [{ questionId: 'model_costs', answerCode: ['yes'] }] }, saved), /approved option/);
});
