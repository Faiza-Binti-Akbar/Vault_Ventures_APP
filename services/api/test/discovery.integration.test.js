const assert = require('node:assert/strict');
const { randomBytes, randomUUID, createHash } = require('node:crypto');
const { once } = require('node:events');
const { test } = require('node:test');
const mysql = require('mysql2/promise');
const { loadMigrations, runMigrations } = require('../scripts/run-migrations');

test('Business Discovery HTTP workflow on an isolated MariaDB schema', { skip: process.env.RUN_DISCOVERY_DB_TEST !== 'true' }, async (t) => {
  require('dotenv').config({ quiet: true });
  const config = { host: process.env.DB_HOST, port: Number(process.env.DB_PORT), user: process.env.DB_USER,
    password: process.env.DB_PASSWORD, multipleStatements: true };
  assert.ok(['127.0.0.1', 'localhost', '::1'].includes(config.host), 'Use a local isolated QA database server.');
  const admin = await mysql.createConnection(process.env.DISCOVERY_QA_LOCAL_ROOT === 'true'
    ? { ...config, user: 'root', password: '' } : config);
  t.after(() => admin.end());
  const database = `vault_discovery_qa_${randomBytes(6).toString('hex')}`;
  await admin.query('CREATE DATABASE ??', [database]);
  if (process.env.DISCOVERY_QA_LOCAL_ROOT === 'true') {
    await admin.query('GRANT ALL PRIVILEGES ON ??.* TO ?@?', [database, config.user, 'localhost']);
  }
  await admin.changeUser({ database });
  const [[version]] = await admin.query('SELECT VERSION() AS version');
  t.diagnostic(`Isolated database: ${database}, server: ${version.version}`);
  const migrations = await loadMigrations();
  const finalMigrations = migrations.slice(-2);
  await runMigrations({ connection: admin, migrations: migrations.slice(0, -2), includeDemoCatalog: true, allowTemporaryM04: true, log: () => {} });
  const [legacyAccount] = await admin.execute('INSERT INTO accounts (public_id,email,password_hash) VALUES (?,?,?)', [randomUUID(), `${randomUUID()}@alignment.example.invalid`, 'synthetic']);
  const [legacyInvestorRole] = await admin.execute("INSERT INTO account_roles (account_id,role_code,enrolled_at) VALUES (?,'investor',UTC_TIMESTAMP(3))", [legacyAccount.insertId]);
  const [legacyProfessionalRole] = await admin.execute("INSERT INTO account_roles (account_id,role_code,enrolled_at) VALUES (?,'professional',UTC_TIMESTAMP(3))", [legacyAccount.insertId]);
  await admin.execute('INSERT INTO investor_profiles (account_role_id,involvement_level,investor_type) VALUES (?,?,?)', [legacyInvestorRole.insertId, 'long-standing free text', 'small_micro']);
  await admin.execute('INSERT INTO professional_profiles (account_role_id,availability_hours_per_week,available_from) VALUES (?,?,?)', [legacyProfessionalRole.insertId, 0, '2027-01-10']);
  await runMigrations({ connection: admin, migrations: finalMigrations, includeDemoCatalog: true, allowTemporaryM04: true, log: () => {} });
  const [[preservedInvestor]] = await admin.execute('SELECT involvement_level,investor_type,involvement_preference FROM investor_profiles WHERE account_role_id=?', [legacyInvestorRole.insertId]);
  const [[preservedProfessional]] = await admin.execute("SELECT availability_hours_per_week,DATE_FORMAT(available_from,'%Y-%m-%d') AS available_from,availability_commitment,professional_experience_level FROM professional_profiles WHERE account_role_id=?", [legacyProfessionalRole.insertId]);
  assert.deepEqual(preservedInvestor, { involvement_level: 'long-standing free text', investor_type: 'small_micro', involvement_preference: null });
  assert.equal(Number(preservedProfessional.availability_hours_per_week), 0);
  assert.equal(preservedProfessional.available_from, '2027-01-10');
  assert.equal(preservedProfessional.availability_commitment, null);
  assert.equal(preservedProfessional.professional_experience_level, null);
  await runMigrations({ connection: admin, migrations, includeDemoCatalog: true, allowTemporaryM04: true, log: () => {} });

  const oldEnv = Object.fromEntries(['DB_NAME','SESSION_PERSISTENCE_ENABLED','PROFILE_ROLES_DEMO_ENABLED','JWT_ACCESS_SECRET'].map((key) => [key, process.env[key]]));
  Object.assign(process.env, { DB_NAME: database, SESSION_PERSISTENCE_ENABLED: 'true', PROFILE_ROLES_DEMO_ENABLED: 'true',
    JWT_ACCESS_SECRET: randomBytes(48).toString('hex') });
  const { signAccessToken } = require('../src/modules/auth/session-token');
  const app = require('../src/app');
  const pool = require('../src/config/database');
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    await pool.end();
    for (const [key, value] of Object.entries(oldEnv)) {
      if (value === undefined) delete process.env[key]; else process.env[key] = value;
    }
  });

  async function participant(role, suffix = randomUUID()) {
    const accountId = randomUUID();
    const sessionId = randomUUID();
    const [insert] = await admin.execute('INSERT INTO accounts (public_id, email, password_hash) VALUES (?, ?, ?)',
      [accountId, `${suffix}@example.invalid`, 'synthetic']);
    const [roleRow] = await admin.execute('INSERT INTO account_roles (account_id, role_code, enrolled_at) VALUES (?, ?, UTC_TIMESTAMP(3))',
      [insert.insertId, role]);
    await admin.execute(`INSERT INTO auth_sessions (public_id, family_id, account_id, refresh_token_hash, issued_at, expires_at)
      VALUES (?, ?, ?, ?, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3) + INTERVAL 1 DAY)`,
    [sessionId, randomUUID(), insert.insertId, randomBytes(32).toString('hex')]);
    return { accountDbId: insert.insertId, roleId: roleRow.insertId,
      token: signAccessToken({ accountId, sessionId }) };
  }

  const { PROJECTION_VERSION } = require('../src/modules/discovery/businesses');
  const industryId = (await admin.execute("SELECT id FROM reference_list_entries WHERE list_code='industry' AND value_code='technology' LIMIT 1"))[0][0].id;
  const stageId = (await admin.execute("SELECT id FROM reference_list_entries WHERE list_code='business_stage' AND value_code='prototype' LIMIT 1"))[0][0].id;
  async function business(owner, index, status = 'published', submissionStatus = 'approved', overrides = {}) {
    const id = randomUUID();
    const snapshot = {
      id, businessName: overrides.businessName ?? `Synthetic Energy ${String(index).padStart(2, '0')}`,
      description: overrides.description ?? `Clean energy tools for synthetic test ${index}`,
      industry: overrides.industry ?? 'technology', industryLabel: 'Technology', businessStage: 'prototype',
      stageLabel: 'Prototype', location: overrides.location ?? 'Dhaka', businessModelSummary: 'Synthetic summary',
      marketCompetitionSummary: null, tractionValidationSummary: null,
    };
    const serialized = JSON.stringify(snapshot);
    const digest = createHash('sha256').update(serialized).digest('hex');
    const [insert] = await admin.execute(`INSERT INTO businesses
      (public_id,owner_account_role_id,operation_key,operation_hash,business_name,description,industry_entry_id,stage_entry_id,location,status)
      VALUES(?,?,?,?,?,?,?,?,?,?)`, [id, owner.roleId, randomUUID(), randomBytes(32).toString('hex'), snapshot.businessName,
      snapshot.description, industryId, stageId, snapshot.location, status]);
    await admin.execute(`INSERT INTO business_submissions
      (public_id,business_id,content_revision,projection_version,snapshot_json,snapshot_sha256,status)
      VALUES(?,?,1,?,?,?,?)`, [randomUUID(), insert.insertId, PROJECTION_VERSION, serialized, digest, submissionStatus]);
    return id;
  }

  const founder = await participant('founder', 'owner');
  const investor = await participant('investor', 'investor');
  const professional = await participant('professional', 'professional');
  const suspendedFounder = await participant('founder', 'suspended-owner');
  await admin.execute("UPDATE accounts SET status='suspended' WHERE id=?", [suspendedFounder.accountDbId]);
  const [ownFounderRole] = await admin.execute("INSERT INTO account_roles (account_id,role_code,enrolled_at) VALUES (?,'founder',UTC_TIMESTAMP(3))", [investor.accountDbId]);
  await admin.execute('UPDATE accounts SET active_role_id=? WHERE id=?', [investor.roleId, investor.accountDbId]);

  const publishedIds = [];
  for (let index = 1; index <= 13; index++) publishedIds.push(await business(founder, index));
  const ownBusiness = await business({ ...investor, roleId: ownFounderRole.insertId }, 14);
  const pendingId = await business(founder, 15, 'pending_review', 'pending_review');
  const rejectedId = await business(founder, 16, 'rejected', 'rejected');
  const approvedId = await business(founder, 17, 'approved', 'approved');
  const unpublishedId = await business(founder, 18, 'unpublished', 'approved');
  await business(suspendedFounder, 19);

  const host = `http://127.0.0.1:${server.address().port}/api/v1/discovery/businesses`;
  async function get(actor, search = '', id) {
    const response = await fetch(id ? `${host}/${id}` : `${host}${search}`, {
      headers: actor ? { Authorization: `Bearer ${actor.token}` } : {},
    });
    return { status: response.status, cacheControl: response.headers.get('cache-control'), ...(await response.json()) };
  }

  assert.equal((await get(null)).status, 401);
  assert.equal((await get(founder)).status, 403);
  const first = await get(investor, '?limit=5');
  assert.equal(first.status, 200);
  assert.equal(first.data.length, 5);
  assert.equal(first.page.totalCount, 13);
  assert.ok(first.page.nextCursor);
  const second = await get(investor, `?limit=5&cursor=${encodeURIComponent(first.page.nextCursor)}`);
  const third = await get(investor, `?limit=5&cursor=${encodeURIComponent(second.page.nextCursor)}`);
  assert.equal(second.data.length, 5);
  assert.equal(third.data.length, 3);
  assert.equal(third.page.nextCursor, null);
  assert.equal(new Set([...first.data, ...second.data, ...third.data].map(({ id }) => id)).size, 13);
  assert.ok(![ownBusiness, pendingId, rejectedId, approvedId, unpublishedId].some((id) =>
    [...first.data, ...second.data, ...third.data].some((row) => row.id === id)));

  const searched = await get(professional, '?q=ENERGY%2002');
  assert.equal(searched.status, 200);
  assert.equal(searched.data.length, 1);
  assert.equal(searched.data[0].id, publishedIds[1]);
  const literalPercent = await get(investor, '?q=%25');
  assert.equal(literalPercent.data.length, 0);
  const injection = await get(investor, "?q=%25'%20OR%201=1%20--");
  assert.equal(injection.data.length, 0);
  assert.equal((await get(investor, '?q=' + 'x'.repeat(121))).status, 400);
  assert.equal((await get(investor, '?sort=match')).status, 400);
  assert.equal((await get(investor, '?mystery=1')).status, 400);
  assert.equal((await get(investor, '?limit=10&limit=20')).status, 400);
  assert.equal((await get(investor, `?limit=1&cursor=${encodeURIComponent(first.page.nextCursor)}`)).status, 400);
  assert.equal((await get(investor, '?limit=0')).status, 400);
  assert.equal((await get(investor, `?industry=technology&stage=prototype&location=Dhaka`)).page.totalCount, 13);
  assert.equal((await get(investor, '?industry=unlisted')).page.totalCount, 0);
  const byName = await get(investor, '?sort=name');
  assert.equal(byName.data[0].businessName, 'Synthetic Energy 01');
  const ownDetail = await get(investor, '', ownBusiness);
  assert.equal(ownDetail.status, 404);
  assert.equal((await get(investor, '', pendingId)).status, 404);
  assert.equal((await get(investor, '', rejectedId)).status, 404);
  assert.equal((await get(investor, '', approvedId)).status, 404);
  assert.equal((await get(investor, '', unpublishedId)).status, 404);
  assert.equal((await get(investor, '', randomUUID())).status, 404);
  const detail = await get(investor, '', publishedIds[0]);
  assert.equal(detail.status, 200);
  assert.equal(detail.data.description, 'Clean energy tools for synthetic test 1');
  assert.equal(detail.data.disclosureStage, 1);
  assert.equal('fundingTargetBdt' in detail.data, false);
  assert.equal('requiredSkills' in detail.data, false);
  assert.equal('readiness' in detail.data, false);
  assert.match(detail.cacheControl, /private, no-store/);
  t.diagnostic('Discovery fixture set is synthetic and confined to this random isolated MariaDB schema.');
});
