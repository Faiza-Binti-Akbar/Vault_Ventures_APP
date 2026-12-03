require('dotenv').config();

const crypto = require('node:crypto');
const fs = require('node:fs/promises');
const path = require('node:path');

const mysql = require('mysql2/promise');

const MIGRATIONS_DIRECTORY = path.resolve(__dirname, '../../../database/migrations');
const MIGRATION_NAME = /^(\d{14}_[a-z0-9_]+)\.sql$/;
const LOCK_NAME = 'vault_ventures_migrations';
const M04 = '20261122120000_m04_participant_profiles';
const M04_CORRECTION = '20261128120400_participant_profile_m04_corrections';
const DEMO_CATALOG = '20261128120100_participant_profile_demo_catalog';
const LOOPBACK_HOSTS = new Set(['127.0.0.1', '::1', 'localhost']);

function requiredSettings(environment, required) {
  const missing = required.filter((name) => !environment[name]);
  if (missing.length > 0) {
    throw new Error(`Missing required database environment variables: ${missing.join(', ')}`);
  }
}

function buildMigrationPlan(migrations, environment = process.env) {
  requiredSettings(environment, ['DB_HOST', 'DB_PORT', 'DB_NAME']);
  const target = { host: environment.DB_HOST, port: Number(environment.DB_PORT), database: environment.DB_NAME };
  if (target.database.toLowerCase() === 'vault_ventures') throw new Error('Refusing migration against the legacy database.');
  if (!/^\d+$/.test(environment.DB_PORT) || target.port < 1 || target.port > 65535) {
    throw new Error('DB_PORT must be a valid TCP port');
  }
  const through = environment.MIGRATION_THROUGH ?? migrations.at(-1)?.version;
  const last = migrations.findIndex(({ version }) => version === through);
  if (last < 0) throw new Error('MIGRATION_THROUGH does not name a known migration');
  const legacyDemo = environment.ALLOW_DEMO_PROFILE_CATALOG === 'true';
  if (legacyDemo && (target.host !== '127.0.0.1' || target.port !== 3307 || target.database !== 'vault_ventures_mobile')) {
    throw new Error('Participant demo profile catalog approval is limited to 127.0.0.1:3307/vault_ventures_mobile.');
  }
  const includeDemoCatalog = legacyDemo || environment.ALLOW_DEMO_CATALOG_MIGRATION === 'true';
  const localDevelopment = environment.NODE_ENV === 'development' && LOOPBACK_HOSTS.has(target.host);
  if (includeDemoCatalog && !legacyDemo && (!localDevelopment ||
      !/^[a-z0-9_]+_demo$/.test(target.database))) {
    throw new Error('Demo catalog requires development mode on a dedicated loopback _demo database');
  }
  const selected = migrations.slice(0, last + 1)
    .filter(({ version }) => includeDemoCatalog || version !== DEMO_CATALOG);
  if (includeDemoCatalog && !selected.some(({ version }) => version === DEMO_CATALOG)) {
    throw new Error('Selected migration range does not include the demo catalog');
  }
  const allowTemporaryM04 = environment.ALLOW_TEMPORARY_M04 === 'true';
  if (allowTemporaryM04 && !localDevelopment) {
    throw new Error('Temporary M04 schema is limited to a reviewed loopback development batch');
  }
  const review = {
    target, includeDemoCatalog, allowTemporaryM04,
    requireFreshTarget: environment.MIGRATION_REQUIRE_FRESH_TARGET === 'true',
    migrations: selected.map(({ version, checksum }) => ({ version, checksum })),
  };
  return {
    review, migrations: selected,
    digest: crypto.createHash('sha256').update(JSON.stringify(review)).digest('hex'),
  };
}

function assertMigrationExecutionSettings(review, environment) {
  if (!review.allowTemporaryM04) return;
  if (environment.MIGRATION_APPLICATION_ACCESS_DISABLED !== 'true') {
    throw new Error('Operator must confirm application access is disabled before running the temporary M04 batch');
  }
  const active = ['REGISTRATION_PERSISTENCE_ENABLED', 'SESSION_PERSISTENCE_ENABLED', 'PROFILE_PERSISTENCE_ENABLED']
    .filter((flag) => environment[flag] === 'true');
  if (active.length) throw new Error(`Disable application persistence before migration: ${active.join(', ')}`);
}

async function loadMigrations(directory = MIGRATIONS_DIRECTORY) {
  const names = (await fs.readdir(directory))
    .filter((name) => MIGRATION_NAME.test(name))
    .sort();
  return Promise.all(
    names.map(async (name) => {
      const sql = await fs.readFile(path.join(directory, name), 'utf8');
      // Git may materialize the same reviewed SQL with CRLF on Windows and LF
      // elsewhere. Migration identity is content-based, not checkout-EOL-based.
      const canonicalSql = sql.replace(/\r\n/g, '\n');
      return {
        version: name.match(MIGRATION_NAME)[1],
        name,
        sql,
        checksum: crypto.createHash('sha256').update(canonicalSql).digest('hex'),
      };
    }),
  );
}

async function readLedger(connection) {
  try {
    const [rows] = await connection.execute('SELECT version, checksum FROM schema_migrations');
    return rows;
  } catch (error) {
    if (error.code === 'ER_NO_SUCH_TABLE') return [];
    throw error;
  }
}

async function runMigrations({
  connection, migrations, knownMigrations = migrations,
  includeDemoCatalog = false, allowTemporaryM04 = false, requireFreshTarget = false, log = console.log,
}) {
  const selected = migrations.filter(({ version }) => includeDemoCatalog || version !== DEMO_CATALOG);
  const [lockRows] = await connection.execute('SELECT GET_LOCK(?, 10) AS acquired', [
    LOCK_NAME,
  ]);
  if (lockRows[0].acquired !== 1) throw new Error('Could not acquire migration lock');

  try {
    const history = await readLedger(connection);
    const applied = new Set(history.map(({ version }) => version));
    const checksums = new Map(knownMigrations.map(({ version, checksum }) => [version, checksum]));
    for (const { version, checksum } of history) {
      if (!checksums.has(version)) throw new Error(`Unknown applied migration: ${version}`);
      if (checksums.get(version) !== checksum) throw new Error(`Applied migration checksum mismatch: ${version}`);
    }
    if (requireFreshTarget) {
      if (history.length) throw new Error('The reviewed fresh target already has migration history');
      const [objects] = await connection.execute(
        `SELECT TABLE_NAME FROM information_schema.TABLES
          WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME <> 'schema_migrations'
          LIMIT 1`,
      );
      if (objects.length) throw new Error('The reviewed fresh target already has schema objects');
    }
    if (applied.has(DEMO_CATALOG) && !includeDemoCatalog) {
      throw new Error('Demo catalog is already present; an explicit isolated demo plan is required');
    }
    // A development-only data seed may be skipped. It is never backfilled
    // behind later migrations in a previously non-demo ledger.
    let missingVersion;
    for (const { version } of knownMigrations) {
      if (version === DEMO_CATALOG) continue;
      if (!applied.has(version)) missingVersion ??= version;
      else if (missingVersion) throw new Error(`Applied history has a gap before ${version}: ${missingVersion}`);
    }
    const pending = selected.filter(({ version }) => !applied.has(version));
    if (pending.some(({ version }) => version === DEMO_CATALOG) &&
        history.some(({ version }) => version > DEMO_CATALOG)) {
      throw new Error('Cannot backfill demo catalog behind later applied migrations');
    }
    if (pending.some(({ version }) => version === M04) &&
        (!allowTemporaryM04 || !pending.some(({ version }) => version === M04_CORRECTION))) {
      throw new Error('Unapplied M04 requires explicit temporary-schema approval and its correction in the same reviewed batch');
    }
    if (pending.some(({ version }) => version === M04_CORRECTION) &&
        !applied.has(M04) && !pending.some(({ version }) => version === M04)) {
      throw new Error('M04 correction requires the verified original M04');
    }
    if (pending.length) {
      await connection.query(
        `CREATE TABLE IF NOT EXISTS schema_migrations (
           version VARCHAR(100) NOT NULL,
           checksum CHAR(64) NOT NULL,
           applied_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
           PRIMARY KEY (version)
         ) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`,
      );
    }
    for (const migration of selected) {
      if (applied.has(migration.version)) {
        log(`Already applied, not rerun: ${migration.version}`);
        continue;
      }
      if (migration.version === DEMO_CATALOG && !includeDemoCatalog) {
        log(`Skipped demo catalog: ${migration.version}`);
        continue;
      }

      // MySQL DDL can cause implicit commits. History is recorded only after the
      // complete trusted migration file succeeds; a partial failure requires review.
      await connection.query(migration.sql);
      await connection.execute(
        'INSERT INTO schema_migrations (version, checksum) VALUES (?, ?)',
        [migration.version, migration.checksum],
      );
      log(`Applied: ${migration.version}`);
    }
  } finally {
    await connection.execute('SELECT RELEASE_LOCK(?)', [LOCK_NAME]);
  }
}

async function main() {
  const args = process.argv.slice(2);
  if (args.length > 1 || (args.length === 1 && args[0] !== '--plan')) throw new Error('Unsupported migration argument');
  if (!args.length && process.env.ALLOW_MIGRATIONS !== 'true') {
    throw new Error('Migration execution is disabled. Set ALLOW_MIGRATIONS=true only after explicit authorization.');
  }
  const knownMigrations = await loadMigrations();
  const plan = buildMigrationPlan(knownMigrations);
  if (args.length) {
    console.log(JSON.stringify({ ...plan.review, sha256: plan.digest }, null, 2));
    return;
  }
  if (process.env.MIGRATION_PLAN_SHA256 !== plan.digest) {
    throw new Error('Migration plan digest does not match the explicitly reviewed plan');
  }
  assertMigrationExecutionSettings(plan.review, process.env);
  requiredSettings(process.env, ['MIGRATION_DB_USER', 'MIGRATION_DB_PASSWORD']);
  if (process.env.MIGRATION_DB_USER === process.env.DB_USER) {
    throw new Error('Migration and runtime database users must be different');
  }
  const connection = await mysql.createConnection({
    ...plan.review.target, user: process.env.MIGRATION_DB_USER, password: process.env.MIGRATION_DB_PASSWORD,
    multipleStatements: true,
  });
  try {
    await runMigrations({
      connection, knownMigrations, migrations: plan.migrations,
      includeDemoCatalog: plan.review.includeDemoCatalog,
      allowTemporaryM04: plan.review.allowTemporaryM04,
      requireFreshTarget: plan.review.requireFreshTarget,
    });
  } finally {
    await connection.end();
  }
}

if (require.main === module) {
  main().catch((error) => {
    console.error(`Migration failed: ${error.message}`);
    process.exitCode = 1;
  });
}

module.exports = { assertMigrationExecutionSettings, buildMigrationPlan, loadMigrations, runMigrations };
