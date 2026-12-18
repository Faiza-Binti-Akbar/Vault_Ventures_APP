const assert = require('node:assert/strict');
const path = require('node:path');
const { test } = require('node:test');

const { loadMigrations, runMigrations, splitMigrationStatements } = require('../scripts/run-migrations');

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
      '20261129120000_founder_experience_industry',
      '20261129130000_participant_signup_profile',
      '20261130120000_participant_email_otp',
      '20261130130000_participant_password_recovery',
      '20261201120000_participant_profile_covers',
      '20261202120000_investor_profile_headline',
      '20261202130000_participant_experience_portfolio',
      '20261209120000_participant_business_drafts',
      '20261209130000_participant_business_wizard',
      '20261209140000_participant_business_requirements',
      '20261209150000_participant_business_files',
      '20261210120000_participant_readiness',
      '20261210130000_participant_business_lifecycle',
      '20261210140000_business_owner_updated_index',
      '20261211120000_business_demand_details',
      '20261211121000_business_narrative_details',
      '20261211130000_business_file_access_events',
      '20261211140000_business_catalogue_flexibility',
      '20261211141000_business_declared_team_size',
      '20261211142000_business_investment_intent',
      '20261211143000_business_evidence_collection',
      '20261211144000_business_evidence_history_index',
      '20261213120000_business_discovery_indexes',
      '20261213121000_matching_profile_alignment',
      '20261214120000_participant_matching_foundation',
      '20261214130000_participant_discovery_bookmarks',
      '20261216120000_participant_interest_application_connections',
      '20261216153000_participant_connection_lifecycle',
      '20261216170000_participant_stage2_disclosure',
      '20261216183000_participant_nda_foundation',
      '20261217100000_participant_stage3_entitlement',
      '20261217120000_participant_stage4_and_entitlement_recheck',
      '20261217140000_participant_protected_document_access',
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
  const business = migrations.find(({ version }) => version === '20261209120000_participant_business_drafts').sql;
  assert.match(business, /UNIQUE KEY uq_business_operation \(owner_account_role_id, operation_key\)/);
  assert.match(business, /REFERENCES account_roles\(id\)/);
  const requirements = migrations.find(({ version }) => version === '20261209140000_participant_business_requirements').sql;
  const files = migrations.find(({ version }) => version === '20261209150000_participant_business_files').sql;
  const readiness = migrations.find(({ version }) => version === '20261210120000_participant_readiness').sql;
  assert.match(requirements, /ADD CONSTRAINT ck_business_wizard_resume/);
  assert.match(requirements, /DECIMAL\(18,2\)/);
  assert.match(requirements, /PRIMARY KEY \(business_id, skill_entry_id\)/);
  assert.match(files, /PRIMARY KEY \(business_id, operation_key\)/);
  assert.match(readiness, /UNIQUE KEY uq_scoring_domain_version \(domain, version\)/);
  assert.match(readiness, /FOREIGN KEY \(business_id, input_version_id\)/);
  assert.match(readiness, /'readiness-r1'/);
  const discovery = migrations.find(({ version }) => version === '20261213120000_business_discovery_indexes').sql;
  const alignment = migrations.find(({ version }) => version === '20261213121000_matching_profile_alignment').sql;
  assert.match(alignment, /professional_experience_level/);
  assert.match(alignment, /availability_commitment/);
  assert.match(alignment, /involvement_preference/);
  assert.match(discovery, /ix_business_discovery_status_update/);
  assert.match(discovery, /ix_business_submission_discovery_latest/);
  const matching = migrations.find(({ version }) => version === '20261214120000_participant_matching_foundation').sql;
  assert.match(matching, /CREATE TABLE business_matching_projections/);
  assert.match(matching, /CREATE TABLE participant_matching_consent_events/);
  assert.match(matching, /BEFORE UPDATE ON business_matching_projections/);
  assert.match(matching, /BEFORE DELETE ON participant_matching_consent_events/);
  const phase053 = migrations.find(({ version }) => version === '20261214130000_participant_discovery_bookmarks').sql;
  assert.match(phase053, /CREATE TABLE participant_discoverability_consent_events/);
  assert.match(phase053, /CREATE TABLE participant_bookmarks/);
  assert.match(phase053, /uq_bookmark_counterparty/);
  assert.match(phase053, /BEFORE DELETE ON participant_discoverability_consent_events/);
  const protectedDocumentAccess = migrations.find(({ version }) => version === '20261217140000_participant_protected_document_access').sql;
  assert.match(protectedDocumentAccess, /CREATE TABLE participant_protected_document_access_events/);
  assert.match(protectedDocumentAccess, /uq_business_evidence_version_file/);
  assert.match(protectedDocumentAccess, /immutable_participant_document_access_update/);
  assert.match(protectedDocumentAccess, /immutable_participant_document_access_delete/);
  assert.match(protectedDocumentAccess, /validate_participant_document_access/);
  assert.match(protectedDocumentAccess, /delivery_outcome ENUM\('not_confirmed'\)/);
});

test('migration history prevents silent reruns', async () => {
  const connection = migrationConnection();
  const migrations = await loadMigrations(migrationDirectory);
  const logs = [];
  const expectedStatements = migrations.reduce((count, migration) => count + splitMigrationStatements(migration.sql).length, 0);

  await runMigrations({ connection, migrations, includeDemoCatalog: true, log: (message) => logs.push(message) });
  assert.equal(connection.migrationSql.length, expectedStatements);
  assert.equal(connection.applied.size, migrations.length);

  await runMigrations({ connection, migrations, log: (message) => logs.push(message) });
  assert.equal(connection.migrationSql.length, expectedStatements);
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

test('default run skips the demo seed and explicit opt-in can apply it later', async () => {
  const connection = migrationConnection();
  const migrations = await loadMigrations(migrationDirectory);
  const seed = migrations.find(({ version }) => version.endsWith('_demo_catalog'));
  const log = () => {};
  await runMigrations({ connection, migrations, log });
  assert.equal(connection.applied.has(seed.version), false);
  assert.equal(connection.migrationSql.includes(seed.sql), false);
  await runMigrations({ connection, migrations, log, includeDemoCatalog: true });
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
