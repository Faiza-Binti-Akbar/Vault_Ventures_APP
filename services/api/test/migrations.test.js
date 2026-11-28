const assert = require('node:assert/strict');
const path = require('node:path');
const { test } = require('node:test');

const { loadMigrations, runMigrations } = require('../scripts/run-migrations');

const migrationDirectory = path.resolve(__dirname, '../../../database/migrations');

function migrationConnection() {
  const applied = new Map();
  const migrationSql = [];
  return {
    applied,
    migrationSql,
    async query(sql) {
      if (!sql.includes('CREATE TABLE IF NOT EXISTS schema_migrations')) {
        migrationSql.push(sql);
      }
      return [[], []];
    },
    async execute(sql, values) {
      if (sql.includes('GET_LOCK')) return [[{ acquired: 1 }], []];
      if (sql.includes('RELEASE_LOCK')) return [[{ released: 1 }], []];
      if (sql.includes('SELECT checksum')) {
        const checksum = applied.get(values[0]);
        return [checksum ? [{ checksum }] : [], []];
      }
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
});

test('migration history prevents silent reruns', async () => {
  const connection = migrationConnection();
  const migrations = await loadMigrations(migrationDirectory);
  const logs = [];

  await runMigrations({ connection, migrations, log: (message) => logs.push(message) });
  assert.equal(connection.migrationSql.length, migrations.length);
  assert.equal(connection.applied.size, migrations.length);

  await runMigrations({ connection, migrations, log: (message) => logs.push(message) });
  assert.equal(connection.migrationSql.length, migrations.length);
  assert.equal(logs.filter((message) => message.startsWith('Already applied')).length, migrations.length);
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
