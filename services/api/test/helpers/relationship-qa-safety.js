'use strict';

const QA_SCHEMA = /^vault_relationship_qa_[0-9a-f]{12}$/;
const UPGRADE_SCHEMA = /^vault_relationship_upgrade_[0-9a-f]{12}$/;
const APPROVED_SCHEMAS = new Map([
  ['qa', QA_SCHEMA],
  ['upgrade', UPGRADE_SCHEMA],
]);

function assertHarnessConfig(config, flags) {
  if (!flags.enabled) throw new Error('Set RUN_RELATIONSHIP_DB_TEST=true to explicitly activate this harness.');
  if (!flags.allowDatabaseWrites) throw new Error('Set PARTICIPANT_RELATIONSHIP_QA_ALLOW_DB_WRITES=true only after the isolated DB test operations are approved.');
  if (String(flags.nodeEnv || '').toLowerCase() === 'production') throw new Error('Relationship QA cannot run with NODE_ENV=production.');
  if (config.host !== '127.0.0.1' || Number(config.port) !== 3307) {
    throw new Error('Relationship QA requires the approved local MariaDB endpoint 127.0.0.1:3307.');
  }
  if (String(flags.nodeEnv || '').toLowerCase() !== 'test') throw new Error('Set NODE_ENV=test before activating Relationship QA.');
  if (config.database !== 'vault_ventures_mobile') throw new Error('Relationship QA requires the expected local development schema as its protected baseline.');
  if (String(config.user || '').toLowerCase() === 'root') throw new Error('The Participant API runtime identity must be non-root. Configure a dedicated test runtime identity.');
}

function assertSyntheticSchemaName(name, kind) {
  const pattern = APPROVED_SCHEMAS.get(kind);
  if (!pattern || typeof name !== 'string' || !pattern.test(name)) {
    throw new Error('Synthetic schema name does not match the exact approved format.');
  }
  if (name === 'vault_ventures_mobile') throw new Error('The development application schema is never a synthetic QA target.');
  return name;
}

function assertFreshUnownedSchema(name, kind, baselineSchemas, ownedSchemas) {
  assertSyntheticSchemaName(name, kind);
  if (baselineSchemas.has(name)) throw new Error('Synthetic schema already exists; it will not be reused or removed.');
  if (ownedSchemas.has(name)) throw new Error('Synthetic schema is already owned by this test run.');
}

function markSchemaCreated(name, kind, ownedSchemas) {
  assertSyntheticSchemaName(name, kind);
  if (ownedSchemas.has(name)) throw new Error('Synthetic schema is already owned by this test run.');
  ownedSchemas.add(name);
}

function extractGrantText(row) {
  if (typeof row === 'string') return row;
  if (!row || typeof row !== 'object') return '';
  return Object.values(row).find(value => typeof value === 'string') || '';
}

function hasRequiredDmlFor(grantRows, schemaPattern) {
  const privileges = new Set();
  for (const row of grantRows) {
    const grant = extractGrantText(row).replace(/`/g, '');
    const match = grant.match(/^GRANT\s+(.+?)\s+ON\s+([^\s]+)\.\*/i);
    if (!match || match[2] !== schemaPattern) continue;
    for (const privilege of match[1].split(',').map(value => value.trim().toUpperCase())) privileges.add(privilege);
  }
  return ['SELECT', 'INSERT', 'UPDATE', 'DELETE'].every(privilege => privileges.has(privilege));
}

function assertRuntimeGrantBoundary(grantRows) {
  const allowedQaScopes = new Set([
    String.raw`vault\_relationship\_qa\_%`,
    String.raw`vault\_relationship\_upgrade\_%`,
  ]);
  const allowedAppScope = String.raw`vault\_ventures\_mobile`;
  const dml = new Set(['SELECT', 'INSERT', 'UPDATE', 'DELETE']);
  for (const row of grantRows) {
    const grant = extractGrantText(row).replace(/`/g, '');
    const match = grant.match(/^GRANT\s+(.+?)\s+ON\s+([^\s]+)\.\*/i);
    if (!match) throw new Error('Runtime grants include a role or scope that cannot be verified safely.');
    const privileges = match[1].split(',').map(value => value.trim().toUpperCase());
    const scope = match[2];
    if (scope === '*') {
      if (privileges.some(privilege => privilege !== 'USAGE')) throw new Error('Global runtime privileges are not allowed for isolated Relationship QA.');
    } else if (allowedQaScopes.has(scope)) {
      if (privileges.some(privilege => !dml.has(privilege))) throw new Error('QA runtime scope must contain only SELECT, INSERT, UPDATE and DELETE.');
    } else if (scope !== allowedAppScope) {
      throw new Error('Runtime grants include an unrelated schema scope.');
    }
  }
}

function assertPreprovisionedRuntimeScopes(grantRows) {
  if (!Array.isArray(grantRows)
    || !hasRequiredDmlFor(grantRows, String.raw`vault\_relationship\_qa\_%`)
    || !hasRequiredDmlFor(grantRows, String.raw`vault\_relationship\_upgrade\_%`)) {
    throw new Error('The non-root API identity lacks pre-existing isolated QA and upgrade schema scopes; no database changes were made. Ask the owner to approve a least-privilege test identity before running integration QA.');
  }
  assertRuntimeGrantBoundary(grantRows);
}

async function dropOnlyOwnedSchemas(ownedSchemas, dropSchema) {
  const failures = [];
  for (const name of [...ownedSchemas]) {
    try {
      await dropSchema(assertSyntheticSchemaName(name, name.startsWith('vault_relationship_qa_') ? 'qa' : 'upgrade'));
      ownedSchemas.delete(name);
    } catch (error) {
      failures.push({ schema: name, error });
    }
  }
  return failures;
}

function compareInventories(baseline, after) {
  const delta = (oldRows, newRows) => {
    const oldSet = new Set(oldRows);
    const newSet = new Set(newRows);
    return {
      added: [...newSet].filter(row => !oldSet.has(row)),
      missing: [...oldSet].filter(row => !newSet.has(row)),
    };
  };
  return {
    schemas: delta(baseline.schemas, after.schemas),
    grants: delta(baseline.grants, after.grants),
  };
}

module.exports = {
  assertHarnessConfig,
  assertSyntheticSchemaName,
  assertFreshUnownedSchema,
  markSchemaCreated,
  assertPreprovisionedRuntimeScopes,
  dropOnlyOwnedSchemas,
  compareInventories,
};
