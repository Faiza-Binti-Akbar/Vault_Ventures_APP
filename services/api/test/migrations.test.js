const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { test } = require('node:test');

const { assertMigrationExecutionSettings, buildMigrationPlan, loadMigrations, runMigrations } = require('../scripts/run-migrations');
const { MySqlProfileRepository } = require('../src/modules/profiles/profile.repository.mysql');

const migrationDirectory = path.resolve(__dirname, '../../../database/migrations');
const demoVersion = '20261128120100_participant_profile_demo_catalog';
const localTarget = { DB_HOST: '127.0.0.1', DB_PORT: '3306', DB_NAME: 'vault_ventures_mobile' };

function migrationConnection({ objects = [] } = {}) {
  const applied = new Map();
  const migrationSql = [];
  const ddl = [];
  return {
    applied,
    migrationSql,
    ddl,
    async query(sql) {
      ddl.push(sql);
      if (!sql.includes('CREATE TABLE IF NOT EXISTS schema_migrations')) {
        migrationSql.push(sql);
      }
      return [[], []];
    },
    async execute(sql, values) {
      if (sql.includes('GET_LOCK')) return [[{ acquired: 1 }], []];
      if (sql.includes('RELEASE_LOCK')) return [[{ released: 1 }], []];
      if (sql === 'SELECT version, checksum FROM schema_migrations') {
        return [[...applied].map(([version, checksum]) => ({ version, checksum })), []];
      }
      if (sql.includes('information_schema.TABLES')) return [objects, []];
      if (sql.includes('INSERT INTO schema_migrations')) {
        applied.set(values[0], values[1]);
        return [{ affectedRows: 1 }, []];
      }
      throw new Error(`Unexpected migration query: ${sql}`);
    },
  };
}

test('M01/M02/M03/M04 migration files load in immutable version order without legal seeds', async () => {
  const migrations = await loadMigrations(migrationDirectory);
  assert.deepEqual(
    migrations.map(({ version }) => version),
    [
      '20261119160000_m01_legal_document_versions',
      '20261119161000_m02_participant_accounts_roles_consents',
      '20261120120000_m03_participant_auth_sessions',
      '20261122120000_m04_participant_profiles',
      '20261128120000_participant_profile_catalog_schema',
      '20261128120100_participant_profile_demo_catalog',
      '20261128120200_participant_profile_photos',
      '20261128120300_participant_active_role',
      '20261128120400_participant_profile_m04_corrections',
      '20261129120000_founder_experience_industry',
      '20261129130000_participant_signup_profile',
      '20261130120000_participant_email_otp',
      '20261130130000_participant_password_recovery',
      '20261201120000_participant_profile_covers',
      '20261202120000_investor_profile_headline',
      '20261202130000_participant_experience_portfolio',
    ],
  );
  assert.match(migrations[0].sql, /CREATE TABLE legal_document_versions/);
  assert.doesNotMatch(migrations[0].sql, /INSERT\s+INTO\s+legal_document_versions/i);
  assert.match(migrations[1].sql, /CONSTRAINT uq_accounts_email UNIQUE \(email\)/);
  assert.match(migrations[1].sql, /display_name VARCHAR\(120\) NULL/);
  assert.match(migrations[2].sql, /CREATE TABLE auth_sessions/);
  assert.match(migrations[3].sql, /CREATE TABLE founder_profiles/);
  assert.doesNotMatch(migrations[3].sql, /CREATE TABLE (admin|deal)/i);
  const correction = migrations.find(({ version }) => version === '20261128120400_participant_profile_m04_corrections').sql;
  assert.equal((correction.match(/ON DELETE RESTRICT ON UPDATE RESTRICT/g) ?? []).length, 2);
  assert.equal((correction.match(/DECIMAL\(18,2\)/g) ?? []).length, 5);
  assert.doesNotMatch(correction, /ON DELETE CASCADE/i);
  const founderIndustry = migrations.find(({ version }) => version === '20261129120000_founder_experience_industry').sql;
  assert.match(founderIndustry, /ADD COLUMN industry_entry_id BIGINT UNSIGNED NULL/);
  assert.match(founderIndustry, /REFERENCES reference_list_entries\(id\)/);
  assert.match(founderIndustry, /ON DELETE RESTRICT ON UPDATE RESTRICT/);
  const passwordRecovery = migrations.find(({ version }) => version === '20261130130000_participant_password_recovery').sql;
  assert.match(passwordRecovery, /CREATE TABLE participant_password_reset_codes/);
  assert.match(passwordRecovery, /code_mac BINARY\(32\) NOT NULL/);
  assert.match(passwordRecovery, /expires_ms BIGINT UNSIGNED NOT NULL/);
  assert.match(passwordRecovery, /event_kind ENUM\('delivery', 'confirmation'\)/);
});

test('migration history prevents silent reruns', async () => {
  const connection = migrationConnection();
  const migrations = await loadMigrations(migrationDirectory);
  const logs = [];

  const options = { connection, migrations, allowTemporaryM04: true, log: (message) => logs.push(message) };
  await runMigrations(options);
  assert.equal(connection.migrationSql.length, migrations.length - 1);
  assert.equal(connection.applied.size, migrations.length - 1);
  assert.equal(connection.applied.has(demoVersion), false);

  await runMigrations({ ...options, allowTemporaryM04: false });
  assert.equal(connection.migrationSql.length, migrations.length - 1);
  assert.equal(logs.filter((message) => message.startsWith('Already applied')).length, migrations.length - 1);
});

test('changed checksum for an applied migration fails closed', async () => {
  const connection = migrationConnection();
  const [migration] = await loadMigrations(migrationDirectory);
  connection.applied.set(migration.version, 'different-checksum');

  await assert.rejects(
    runMigrations({ connection, migrations: [migration], log: () => {} }),
    /Applied migration checksum mismatch/,
  );
  assert.equal(connection.migrationSql.length, 0);
  assert.equal(connection.ddl.length, 0);
});

test('unapplied M04 requires explicit approval and the correction before any DDL', async () => {
  const connection = migrationConnection();
  const migrations = await loadMigrations(migrationDirectory);
  await assert.rejects(runMigrations({ connection, migrations }), /requires explicit temporary-schema approval/);
  await assert.rejects(runMigrations({
    connection, migrations: migrations.slice(0, 4), knownMigrations: migrations, allowTemporaryM04: true,
  }), /correction in the same reviewed batch/);
  assert.equal(connection.ddl.length, 0);
  assert.equal(connection.applied.size, 0);
  await runMigrations({ connection, migrations: migrations.slice(0, 3), knownMigrations: migrations, log() {} });
  assert.deepEqual([...connection.applied.keys()], migrations.slice(0, 3).map(({ version }) => version));
});

test('applied M04 is checksum-verified and can be corrected without reauthorizing its historical execution', async () => {
  const connection = migrationConnection();
  const migrations = await loadMigrations(migrationDirectory);
  const historical = migrations.slice(0, 4);
  for (const { version, checksum } of historical) connection.applied.set(version, checksum);
  await runMigrations({ connection, migrations, log() {} });
  assert.equal(connection.migrationSql.length, migrations.length - historical.length - 1);
  assert.equal(connection.applied.has(demoVersion), false);
  assert.ok(connection.migrationSql.some((sql) => /fk_founder_experience_profile_restrict/.test(sql)));
});

test('a mismatch late in the plan and a gap in history both fail before any DDL', async () => {
  const migrations = await loadMigrations(migrationDirectory);
  for (const [checksum, pattern] of [
    ['changed', /checksum mismatch/], [migrations.at(-1).checksum, /history has a gap/],
  ]) {
    const connection = migrationConnection();
    connection.applied.set(migrations.at(-1).version, checksum);
    await assert.rejects(runMigrations({ connection, migrations, allowTemporaryM04: true }), pattern);
    assert.equal(connection.ddl.length, 0);
  }
});

test('plan fingerprints bind the target, exact range, checksums and temporary M04 decision', async () => {
  const migrations = await loadMigrations(migrationDirectory);
  const plan = buildMigrationPlan(migrations, localTarget);
  assert.equal(plan.review.migrations.length, migrations.length - 1);
  assert.notEqual(plan.digest, buildMigrationPlan(migrations, { ...localTarget, DB_PORT: '3307' }).digest);
  const temporary = { ...localTarget, NODE_ENV: 'development', ALLOW_TEMPORARY_M04: 'true' };
  assert.notEqual(plan.digest, buildMigrationPlan(migrations, temporary).digest);
  assert.throws(() => buildMigrationPlan(migrations, { ...temporary, NODE_ENV: 'production' }), /reviewed loopback/);
  assert.notEqual(plan.digest, buildMigrationPlan(migrations, { ...localTarget, MIGRATION_THROUGH: migrations[2].version }).digest);
  assert.notEqual(plan.digest, buildMigrationPlan(migrations, { ...localTarget, MIGRATION_REQUIRE_FRESH_TARGET: 'true' }).digest);
  const modified = migrations.map((migration, index) => index === 2 ? { ...migration, checksum: 'changed' } : migration);
  assert.notEqual(plan.digest, buildMigrationPlan(modified, localTarget).digest);
  assert.throws(() => buildMigrationPlan(migrations, { ...localTarget, MIGRATION_THROUGH: 'unknown' }), /known migration/);
});

test('a fresh-target plan refuses existing history or untracked schema before DDL', async () => {
  const migrations = await loadMigrations(migrationDirectory);
  const existing = migrationConnection({ objects: [{ TABLE_NAME: 'founder_profiles' }] });
  const withLedger = migrationConnection();
  withLedger.applied.set(migrations[0].version, migrations[0].checksum);
  const options = { migrations, allowTemporaryM04: true, requireFreshTarget: true, log() {} };
  await assert.rejects(runMigrations({ ...options, connection: existing }), /already has schema objects/);
  await assert.rejects(runMigrations({ ...options, connection: withLedger }), /already has migration history/);
  assert.equal(existing.ddl.length + withLedger.ddl.length, 0);
  const fresh = migrationConnection();
  await runMigrations({ ...options, connection: fresh });
  assert.equal(fresh.applied.size, migrations.length - 1);
  assert.equal(fresh.applied.has(demoVersion), false);
});

test('the Step 17.2 approval record matches the ordered fresh-target plan and every published checksum', async () => {
  const migrations = await loadMigrations(migrationDirectory);
  const plan = buildMigrationPlan(migrations, {
    ...localTarget,
    NODE_ENV: 'development',
    MIGRATION_REQUIRE_FRESH_TARGET: 'true',
    ALLOW_TEMPORARY_M04: 'true',
    MIGRATION_THROUGH: '20261128120400_participant_profile_m04_corrections',
  });
  const document = await fs.readFile(path.join(migrationDirectory, 'README.md'), 'utf8');
  assert.ok(document.includes('The plan digest is `' + plan.digest + '`'));
  const indexed = [...document.matchAll(/^\| (\d+|Excluded) \| (\S+\.sql) \| ([a-f0-9]{64}) \|$/gm)];
  assert.deepEqual(indexed.filter((row) => row[1] !== 'Excluded').map((row) => row[2]),
    plan.migrations.map(({ name }) => name));
  assert.deepEqual(indexed.map((row) => [row[2], row[3]]), migrations.slice(0, indexed.length).map(({ name, checksum }) => [name, checksum]));
  assert.deepEqual(indexed.filter((row) => row[1] === 'Excluded').map((row) => row[2]), [demoVersion + '.sql']);
});

test('temporary M04 execution requires operator acknowledgement and all persistence flags off', () => {
  const review = { allowTemporaryM04: true };
  assert.throws(() => assertMigrationExecutionSettings(review, {}), /Operator must confirm/);
  const confirmed = { MIGRATION_APPLICATION_ACCESS_DISABLED: 'true' };
  for (const flag of ['REGISTRATION_PERSISTENCE_ENABLED', 'SESSION_PERSISTENCE_ENABLED', 'PROFILE_PERSISTENCE_ENABLED']) {
    assert.throws(() => assertMigrationExecutionSettings(review, { ...confirmed, [flag]: 'true' }), new RegExp(flag));
  }
  assert.doesNotThrow(() => assertMigrationExecutionSettings(review, confirmed));
});

test('Profile, catalogue and demo role readiness require the M04 correction', async () => {
  const migrations = await loadMigrations(migrationDirectory);
  const roleVersion = '20261128120300_participant_active_role';
  const catalogVersion = '20261128120000_participant_profile_catalog_schema';
  const applied = new Set(['20261129120000_founder_experience_industry', catalogVersion, roleVersion]);
  const repository = new MySqlProfileRepository({
    async execute(sql, values) {
      assert.match(sql, /^SELECT version FROM schema_migrations/);
      return [values.filter((version) => applied.has(version)).map((version) => ({ version }))];
    },
  }, { demoRolesEnabled: true });
  assert.equal(await repository.assertReady(), false);
  assert.equal(await repository.catalogReady(), false);
  assert.equal(await repository.roleReady(), false);
  applied.add('20261128120400_participant_profile_m04_corrections');
  assert.equal(await repository.assertReady(), true);
  assert.equal(await repository.catalogReady(), true);
  assert.equal(await repository.roleReady(), true);
  applied.delete(catalogVersion);
  assert.equal(await repository.catalogReady(), false);
});

test('demo catalog requires an explicit loopback development target and is never backfilled', async () => {
  const migrations = await loadMigrations(migrationDirectory);
  const settings = { ...localTarget, DB_NAME: 'vault_ventures_mobile_demo', NODE_ENV: 'development', ALLOW_DEMO_CATALOG_MIGRATION: 'true' };
  for (const changes of [{ NODE_ENV: 'production' }, { DB_HOST: 'db.example.test' }, { DB_NAME: localTarget.DB_NAME }]) {
    assert.throws(() => buildMigrationPlan(migrations, { ...settings, ...changes }), /dedicated loopback _demo/);
  }
  const plan = buildMigrationPlan(migrations, { ...settings, ALLOW_TEMPORARY_M04: 'true' });
  assert.equal(plan.migrations.length, migrations.length);
  const connection = migrationConnection();
  await runMigrations({
    connection, migrations: plan.migrations, includeDemoCatalog: true, allowTemporaryM04: true, log() {},
  });
  assert.equal(connection.applied.size, migrations.length);
  await assert.rejects(runMigrations({ connection, migrations, log() {} }), /explicit isolated demo plan/);

  const nonDemo = migrationConnection();
  await runMigrations({ connection: nonDemo, migrations, allowTemporaryM04: true, log() {} });
  await assert.rejects(runMigrations({ connection: nonDemo, migrations, includeDemoCatalog: true, log() {} }), /Cannot backfill/);
});

test('demo seed can be applied after the catalog schema and before later migrations', async () => {
  const connection = migrationConnection();
  const migrations = await loadMigrations(migrationDirectory);
  const seed = migrations.find(({ version }) => version.endsWith('_demo_catalog'));
  const log = () => {};
  await runMigrations({ connection, migrations: migrations.slice(0, 3), knownMigrations: migrations, log });
  assert.equal(connection.applied.has(seed.version), false);
  assert.equal(connection.migrationSql.includes(seed.sql), false);
  await runMigrations({ connection, migrations, log, includeDemoCatalog: true, allowTemporaryM04: true });
  assert.equal(connection.applied.get(seed.version), seed.checksum);
  connection.applied.set(seed.version, 'mismatch');
  await assert.rejects(runMigrations({ connection, migrations, log }), /checksum mismatch/);
});

test('migration checksum is stable across LF and CRLF checkouts', async () => {
  const migrations = await loadMigrations(migrationDirectory);
  const crypto = require('node:crypto');
  for (const migration of migrations) {
    const canonical = migration.sql.replace(/\r\n/g, '\n');
    assert.equal(
      migration.checksum,
      crypto.createHash('sha256').update(canonical).digest('hex'),
    );
  }
});
