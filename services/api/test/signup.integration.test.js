const assert = require('node:assert/strict');
const { once } = require('node:events');
const { randomUUID, randomBytes } = require('node:crypto');
const test = require('node:test');

test('local signup persists each role, protects profile data, and rolls back stale selections', {
  skip: process.env.RUN_LOCAL_SIGNUP_INTEGRATION !== 'true',
}, async (t) => {
  require('dotenv').config({ quiet: true });
  assert.equal(process.env.DB_HOST, '127.0.0.1');
  assert.equal(process.env.DB_PORT, '3307');
  assert.equal(process.env.DB_NAME, 'vault_ventures_mobile');
  const pool = require('../src/config/database');
  const server = require('../src/app').listen(0, '127.0.0.1');
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    await pool.end();
  });
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}/api/v1`;
  async function request(path, input, accessToken) {
    const response = await fetch(base + path, {
      method: input ? 'POST' : 'GET',
      headers: { ...(input && { 'Content-Type': 'application/json' }), ...(accessToken && { Authorization: `Bearer ${accessToken}` }) },
      body: input && JSON.stringify(input),
    });
    return { status: response.status, payload: await response.json() };
  }

  const resources = await request('/auth/signup-resources');
  assert.equal(resources.status, 200);
  const { catalogs, documents } = resources.payload.data;
  assert.deepEqual(Object.keys(catalogs).sort(), ['business_stage', 'industry', 'skill', 'skill_proficiency']);
  assert.equal(documents.length, 2);
  assert.ok(documents.every(({ body }) => body.length > 0));
  assert.equal((await request('/reference-data/industry')).status, 401);
  assert.equal((await request('/me/profile')).status, 401);
  const password = `Demo9${randomBytes(16).toString('hex')}`;
  const consents = documents.map(({ documentCode, version }) => ({ documentCode, version }));
  const fixture = (role, details) => ({
    email: `signup-${randomUUID()}@example.invalid`, password, roles: [role], consents,
    details: { name: 'Signup Test Fixture', phone: '+12025550110', location: 'Demo location', ...details },
  });
  const founder = fixture('founder', { occupation: 'Demo engineer', industry: catalogs.industry[0].code, experience: 'Demo experience' });
  const investor = fixture('investor', { investorType: 'large', minAmount: '1000.10', maxAmount: '2500.50',
    industries: [catalogs.industry[0].code], stage: catalogs.business_stage[0].code });
  const professional = fixture('professional', { title: 'Demo designer', skills: [catalogs.skill[0].code],
    level: catalogs.skill_proficiency[0].code, hours: 12, availableFrom: '2030-01-01' });
  assert.equal((await request('/auth/register', { ...founder, password: 'weak' })).status, 400);
  assert.equal((await request('/auth/register', { ...founder, roles: ['founder', 'investor'] })).status, 400);
  assert.notEqual((await request('/auth/register', { ...founder, consents: consents.slice(0, 1) })).status, 201);
  const stale = { ...founder, details: { ...founder.details, industry: 'unavailable_signup_fixture' } };
  assert.equal((await request('/auth/register', stale)).status, 400);
  const [[rollback]] = await pool.execute('SELECT COUNT(*) AS total FROM accounts WHERE email = ?', [founder.email]);
  assert.equal(Number(rollback.total), 0);
  for (const input of [founder, investor, professional]) {
    const result = await request('/auth/register', input);
    assert.equal(result.status, 201, JSON.stringify(result.payload.error ?? {}));
    assert.equal(result.payload.data.verificationTier, 0);
    assert.equal(result.payload.data.emailVerified, false);
    assert.deepEqual(result.payload.data.roles, input.roles);
    assert.equal(result.payload.data.accessToken, undefined);
    assert.equal((await request('/auth/register', input)).status, 409);
    const login = await request('/auth/login', { email: input.email, password });
    assert.equal(login.status, 200);
    const profile = await request('/me/profile', undefined, login.payload.data.accessToken);
    assert.equal(profile.status, 200);
    assert.equal(profile.payload.data.roleCode, input.roles[0]);
    const fields = profile.payload.data.profileFields;
    assert.equal(fields.displayName, input.details.name);
    assert.equal(fields.phone, input.details.phone);
    assert.equal(fields.location, input.details.location);
    if (input === founder) {
      assert.equal(fields.occupation, input.details.occupation);
      assert.equal(fields.signupIndustry, catalogs.industry[0].label);
      assert.equal(fields.relevantExperience, input.details.experience);
    } else if (input === investor) {
      assert.equal(fields.minAmount, input.details.minAmount);
      assert.equal(fields.maxAmount, input.details.maxAmount);
      assert.equal(fields.stagePreference, input.details.stage);
      assert.deepEqual(fields.industries, input.details.industries);
    } else {
      assert.equal(fields.professionalTitle, input.details.title);
      assert.equal(fields.experienceLevel, input.details.level);
      assert.deepEqual(fields.primarySkills, [catalogs.skill[0].label]);
      assert.equal(fields.availabilityHoursPerWeek, input.details.hours);
      assert.equal(fields.availableFrom, input.details.availableFrom);
    }
    const [[stored]] = await pool.execute(
      'SELECT a.email_verified_at, a.phone_verified_at, COUNT(c.id) AS consents FROM accounts a JOIN consent_records c ON c.account_id = a.id WHERE a.email = ? GROUP BY a.id, a.email_verified_at, a.phone_verified_at',
      [input.email],
    );
    assert.equal(stored.email_verified_at, null);
    assert.equal(stored.phone_verified_at, null);
    assert.equal(Number(stored.consents), 2);
  }
});
