const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { test } = require('node:test');
const {
  PROJECTION_VERSION, decodeCursor, encodeCursor, parseQuery, searchConditions, snapshotFromRow,
} = require('../src/modules/discovery/businesses');

const id = '3b8e5dd7-b2d6-4a22-aef6-50dba8b4aa10';
const basic = { q: '  CLEAN ENERGY ', industry: 'technology', stage: 'prototype', location: 'Dhaka', sort: 'recent', limit: '20' };

test('Discovery query validation normalizes search without accepting unknown or repeated fields', () => {
  const query = parseQuery({ q: '  Clean Energy ', industry: ' TECHNOLOGY ', location: ' Dhaka ', limit: '5' });
  assert.deepEqual(query, { q: 'Clean Energy', industry: 'technology', stage: '', location: 'Dhaka', sort: 'recent', limit: 5, cursor: undefined });
  for (const input of [
    { privateFunding: '10' }, { q: ['one', 'two'] }, { q: 'x'.repeat(121) }, { limit: '0' },
    { sort: 'match' }, { stage: 'x'.repeat(61) }, { location: 'x'.repeat(161) },
  ]) assert.throws(() => parseQuery(input), { code: 'VALIDATION_FAILED' });
});

test('Discovery cursors are opaque, canonical, filter-bound and sort-bound', () => {
  const query = parseQuery(basic);
  const anchor = { t: '2026-12-13 10:20:30.123456', id };
  const cursor = encodeCursor(query, anchor);
  assert.equal(decodeCursor(cursor, query).id, id);
  assert.throws(() => decodeCursor(cursor, parseQuery({ ...basic, q: 'different' })), { code: 'VALIDATION_FAILED' });
  assert.throws(() => decodeCursor(cursor, parseQuery({ ...basic, sort: 'name' })), { code: 'VALIDATION_FAILED' });
  assert.throws(() => decodeCursor('not/a/cursor', query), { code: 'VALIDATION_FAILED' });
});

test('Discovery SQL searches only public teaser fields and applies visibility before filters', () => {
  const query = parseQuery({ q: 'energy', industry: 'technology', stage: 'prototype', location: 'Dhaka' });
  const { clauses, params } = searchConditions(query, 17);
  const sql = clauses.join(' ');
  assert.match(sql, /b\.status = 'published'/);
  assert.match(sql, /s\.status = 'approved'/);
  assert.match(sql, /s\.content_revision = b\.content_revision/);
  assert.match(sql, /owner\.status = 'active'/);
  assert.match(sql, /owner\.id <> \?/);
  assert.match(sql, /snapshot_json/);
  assert.doesNotMatch(sql, /funding_target_bdt|risk_level|required_skills|readiness|listing_suspended_at/);
  assert.equal(params.at(-1), 'dhaka');
  assert.ok(params.includes(PROJECTION_VERSION));
});

test('Discovery projection verifies the stored digest and strips attributes outside business-teaser-v1', () => {
  const stored = {
    id, businessName: 'Solar Ledger', description: 'Tools for clean energy teams', industry: 'technology',
    industryLabel: 'Technology', businessStage: 'prototype', stageLabel: 'Prototype', location: 'Dhaka',
    businessModelSummary: null, marketCompetitionSummary: null, tractionValidationSummary: null,
    fundingTargetBdt: '9000000.00', requiredSkills: ['secret_skill'], readiness: { score: 100 },
  };
  const publicSnapshot = Object.fromEntries(['id','businessName','description','industry','industryLabel','businessStage','stageLabel',
    'location','businessModelSummary','marketCompetitionSummary','tractionValidationSummary'].map((key) => [key, stored[key]]));
  const snapshotHash = createHash('sha256').update(JSON.stringify(publicSnapshot)).digest('hex');
  const result = snapshotFromRow({ businessId: id, snapshotJson: JSON.stringify(stored), snapshotHash });
  assert.equal(result.projectionVersion, PROJECTION_VERSION);
  assert.equal(result.disclosureStage, 1);
  assert.equal(result.businessName, 'Solar Ledger');
  assert.equal('fundingTargetBdt' in result, false);
  assert.equal('requiredSkills' in result, false);
  assert.equal('readiness' in result, false);
  assert.throws(() => snapshotFromRow({ businessId: id, snapshotJson: JSON.stringify(stored), snapshotHash: '0'.repeat(64) }), {
    code: 'DISCOVERY_UNAVAILABLE',
  });
});
