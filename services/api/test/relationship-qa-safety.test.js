'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const {
  assertHarnessConfig,
  assertSyntheticSchemaName,
  assertFreshUnownedSchema,
  markSchemaCreated,
  assertPreprovisionedRuntimeScopes,
  dropOnlyOwnedSchemas,
  compareInventories,
} = require('./helpers/relationship-qa-safety');

const goodConfig = { host: '127.0.0.1', port: 3307, database: 'vault_ventures_mobile', user: 'participant_qa' };
const goodFlags = { enabled: true, allowDatabaseWrites: true, nodeEnv: 'test' };

test('harness requires explicit activation, local test target, and non-root runtime', () => {
  assert.doesNotThrow(() => assertHarnessConfig(goodConfig, goodFlags));
  for (const flags of [
    { ...goodFlags, enabled: false },
    { ...goodFlags, allowDatabaseWrites: false },
    { ...goodFlags, nodeEnv: 'production' },
  ]) assert.throws(() => assertHarnessConfig(goodConfig, flags));
  assert.throws(() => assertHarnessConfig({ ...goodConfig, user: 'root' }, goodFlags), /non-root/);
  assert.throws(() => assertHarnessConfig({ ...goodConfig, database: 'production' }, goodFlags));
  assert.throws(() => assertHarnessConfig({ ...goodConfig, host: 'db.example.test' }, goodFlags));
});

test('only exact fresh random synthetic schema names can be created or owned', () => {
  const name = 'vault_relationship_qa_a1b2c3d4e5f6';
  assert.equal(assertSyntheticSchemaName(name, 'qa'), name);
  assert.throws(() => assertSyntheticSchemaName('vault_ventures_mobile', 'qa'));
  assert.throws(() => assertSyntheticSchemaName('vault_relationship_qa_existing', 'qa'));
  assert.throws(() => assertSyntheticSchemaName('vault_relationship_upgrade_a1b2c3d4e5f6', 'qa'));
  const owned = new Set();
  assert.throws(() => assertFreshUnownedSchema(name, 'qa', new Set([name]), owned), /already exists/);
  assert.deepEqual([...owned], []);
  assertFreshUnownedSchema(name, 'qa', new Set(), owned);
  markSchemaCreated(name, 'qa', owned);
  assert.throws(() => assertFreshUnownedSchema(name, 'qa', new Set(), owned), /already owned/);
});

test('missing or broad/incomplete runtime scopes fail before schema creation', () => {
  const qa = 'GRANT SELECT, INSERT, UPDATE, DELETE ON `vault\\_relationship\\_qa\\_%`.* TO `participant_qa`@`localhost`';
  const upgrade = 'GRANT SELECT, INSERT, UPDATE, DELETE ON `vault\\_relationship\\_upgrade\\_%`.* TO `participant_qa`@`localhost`';
  assert.doesNotThrow(() => assertPreprovisionedRuntimeScopes([qa, upgrade]));
  assert.throws(() => assertPreprovisionedRuntimeScopes([qa]));
  assert.throws(() => assertPreprovisionedRuntimeScopes([
    'GRANT SELECT, INSERT, UPDATE, DELETE ON *.* TO `participant_qa`@`localhost`', upgrade,
  ]));
  assert.throws(() => assertPreprovisionedRuntimeScopes([
    qa, upgrade, 'GRANT ALL PRIVILEGES ON *.* TO `participant_qa`@`localhost`',
  ]));
  assert.throws(() => assertPreprovisionedRuntimeScopes([
    qa, upgrade, 'GRANT SELECT ON `unrelated_db`.* TO `participant_qa`@`localhost`',
  ]));
  assert.throws(() => assertPreprovisionedRuntimeScopes([
    'GRANT SELECT ON `vault\\_relationship\\_qa\\_%`.* TO `participant_qa`@`localhost`', upgrade,
  ]));
});

test('cleanup drops only current-run owned schemas and reports failures without losing ownership', async () => {
  const owned = new Set(['vault_relationship_qa_a1b2c3d4e5f6', 'vault_relationship_upgrade_a1b2c3d4e5f6']);
  const calls = [];
  const failures = await dropOnlyOwnedSchemas(owned, async name => {
    calls.push(name);
    if (name.startsWith('vault_relationship_upgrade_')) throw new Error('mock drop failure');
  });
  assert.equal(calls.length, 2);
  assert.equal(owned.size, 1);
  assert.equal(failures.length, 1);
  assert.match(failures[0].error.message, /mock drop failure/);
  const invalidOwned = new Set(['vault_relationship_qa_old']);
  const invalidFailures = await dropOnlyOwnedSchemas(invalidOwned, async () => {});
  assert.equal(invalidFailures.length, 1);
  assert.equal(invalidOwned.size, 1);
  const existing = new Set(['vault_relationship_qa_a1b2c3d4e5f6']);
  const neverOwned = new Set();
  assert.throws(() => assertFreshUnownedSchema('vault_relationship_qa_a1b2c3d4e5f6', 'qa', existing, neverOwned), /already exists/);
  const untouched = [];
  assert.deepEqual(await dropOnlyOwnedSchemas(neverOwned, async name => untouched.push(name)), []);
  assert.deepEqual(untouched, []);
});

test('inventory comparison is read-only and distinguishes additions from baseline resources', () => {
  const result = compareInventories(
    { schemas: ['old-schema'], grants: ['old-grant'] },
    { schemas: ['old-schema'], grants: ['old-grant', 'new-grant'] },
  );
  assert.deepEqual(result.schemas.added, []);
  assert.deepEqual(result.grants.added, ['new-grant']);
  assert.deepEqual(result.grants.missing, []);
});

test('integration harness contains no privilege mutation SQL', () => {
  const source = fs.readFileSync(path.join(__dirname, 'relationships.integration.test.js'), 'utf8');
  assert.doesNotMatch(source, /\b(?:GRANT\s+(?:ALL|SELECT|INSERT|UPDATE|DELETE|CREATE|ALTER|DROP)|REVOKE\s+|CREATE\s+USER\b|DROP\s+USER\b|ALTER\s+USER\b)/i);
  assert.match(source, /user:\s*process\.env\.DB_USER/);
  assert.match(source, /const setup = await mysql\.createConnection\(\{ \.\.\.config, user: 'root'/);
  assert.doesNotMatch(source, /DROP DATABASE IF EXISTS/i);
  assert.match(source, /dropOnlyOwnedSchemas\(ownedSchemas/);
});
