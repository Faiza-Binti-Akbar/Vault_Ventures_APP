const { test } = require('node:test');
const assert = require('node:assert/strict');
const { evidence, provenance } = require('../src/modules/businesses/readiness/evidence');
const { hash } = require('../src/modules/businesses/readiness/scoring');

test('historical explanation uses stored labels and rejects corrupt rubric provenance', () => {
  const definition = { factors: [{ code: 'old', questions: [{ id: 'q', prompt: 'Original question', options: [{ code: 'yes', label: 'Original answer', points: 50 }] }] }] };
  const row = { definition_json: JSON.stringify(definition), definition_sha256: hash(JSON.stringify(definition)),
    answers_json: '{"q":"yes"}', schema_version: 1, funding_target_bdt: '0.00', inputCreatedAt: '2026-12-11' };
  const snapshot = provenance(row);
  assert.deepEqual(evidence(snapshot.definition, snapshot.answers, snapshot.definition.factors[0]), [
    { questionId: 'q', prompt: 'Original question', answerCode: 'yes', answerLabel: 'Original answer', points: 50 },
  ]);
  assert.equal(snapshot.source.fundingTargetBdt, '0.00');
  assert.equal(evidence(definition, {}, definition.factors[0])[0].points, null);
  assert.throws(() => provenance({ ...row, definition_sha256: '0'.repeat(64) }), /integrity/);
});
