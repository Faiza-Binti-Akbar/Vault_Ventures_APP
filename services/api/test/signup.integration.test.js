const assert = require('node:assert/strict');
const { once } = require('node:events');
const { randomUUID, randomBytes } = require('node:crypto');
const test = require('node:test');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const sharp = require('sharp');

test('local signup, protected profiles, login throttling and isolated email OTP work against the database', {
  skip: process.env.RUN_LOCAL_SIGNUP_INTEGRATION !== 'true',
}, async (t) => {
  require('dotenv').config({ quiet: true });
  assert.equal(process.env.DB_HOST, '127.0.0.1');
  assert.equal(process.env.DB_PORT, '3307');
  const isolatedQa = process.env.SIGNUP_QA_ISOLATED === 'true';
  let qaAdmin;
  let qaDatabase;
  if (isolatedQa) {
    const mysql = require('mysql2/promise');
    const { loadMigrations, runMigrations } = require('../scripts/run-migrations');
    const config = { host: process.env.DB_HOST, port: Number(process.env.DB_PORT), user: process.env.DB_USER,
      password: process.env.DB_PASSWORD, multipleStatements: true };
    qaDatabase = `vault_signup_qa_${randomBytes(6).toString('hex')}`;
    qaAdmin = await mysql.createConnection({ ...config, user: 'root', password: '' });
    await qaAdmin.query('CREATE DATABASE ?? CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci', [qaDatabase]);
    await qaAdmin.query('GRANT ALL PRIVILEGES ON ??.* TO ?@?', [qaDatabase, config.user, 'localhost']);
    await qaAdmin.changeUser({ database: qaDatabase });
    await runMigrations({ connection: qaAdmin, migrations: await loadMigrations(), includeDemoCatalog: true, log: () => {} });
    const { DEMO_LEGAL_DOCUMENTS } = require('../src/modules/auth/demo-legal-documents');
    for (const document of DEMO_LEGAL_DOCUMENTS) await qaAdmin.execute(
      'INSERT INTO legal_document_versions (doc_type,version_label,body_text,content_sha256,effective_from,retired_at) VALUES (?,?,?,?,?,NULL)',
      [document.documentCode, document.version, document.body, document.contentSha256, document.effectiveFrom]);
    process.env.DB_NAME = qaDatabase;
    process.env.SESSION_PERSISTENCE_ENABLED = 'true';
    process.env.REGISTRATION_PERSISTENCE_ENABLED = 'true';
    process.env.JWT_ACCESS_SECRET = randomBytes(48).toString('hex');
  } else {
    assert.equal(process.env.DB_NAME, 'vault_ventures_mobile', 'Use SIGNUP_QA_ISOLATED=true to avoid mutating the development database.');
  }
  const mediaDirectory = await fs.mkdtemp(path.join(os.tmpdir(), 'vault-profile-media-'));
  process.env.PROFILE_PHOTO_DIRECTORY = mediaDirectory;
  process.env.PROFILE_ROLES_DEMO_ENABLED = 'true';
  process.env.PROFILE_COMPLETION_DEMO_ENABLED = 'true';
  t.after(async () => {
    for (const name of await fs.readdir(mediaDirectory)) {
      assert.match(name, /^[a-f0-9]{64}$/);
      await fs.unlink(path.join(mediaDirectory, name));
    }
    await fs.rmdir(mediaDirectory);
  });
  const pool = require('../src/config/database');
  const app = require('express')();
  const { participantAuth } = require('../src/modules/auth/auth.controller');
  const { createEmailDelivery } = require('../src/modules/auth/email-delivery');
  const { createEmailOtpHandlers } = require('../src/modules/auth/email-otp');
  const { createPasswordRecoveryHandlers } = require('../src/modules/auth/password-recovery');
  const { validatePasswordResetRequest } = require('../src/modules/auth/auth.validation');
  const { errorHandler } = require('../src/middleware/error-handler');
  const messages = [];
  const recoveryMessages = [];
  const recoveryDeliveryFailures = [];
  const emailOtpKey = randomBytes(32);
  const recoveryKey = randomBytes(32);
  let failNextRecoveryDelivery = false;
  const otp = createEmailOtpHandlers({
    getPool: () => pool,
    delivery: createEmailDelivery({ async send(message) { messages.push(message); } }),
    key: emailOtpKey,
  });
  const passwordRecovery = createPasswordRecoveryHandlers({
    getPool: () => pool,
    delivery: createEmailDelivery({
      async send(message) {
        if (failNextRecoveryDelivery) {
          failNextRecoveryDelivery = false;
          throw new Error('Synthetic delivery failure');
        }
        recoveryMessages.push(message);
      },
    }),
    key: recoveryKey,
    reportDeliveryFailure: (requestId) => recoveryDeliveryFailures.push(requestId),
  });
  app.use(require('express').json());
  app.use((req, res, next) => {
    req.requestId = `req_${randomUUID()}`;
    res.setHeader('X-Request-ID', req.requestId);
    next();
  });
  app.post('/api/v1/test/email-verification-requests', participantAuth, otp.request);
  app.post('/api/v1/test/email-verifications', participantAuth, otp.confirm);
  app.post('/api/v1/test/password-reset-requests', validatePasswordResetRequest, passwordRecovery.request);
  app.post('/api/v1/test/password-resets', passwordRecovery.complete);
  app.use(require('../src/app'));
  app.use(errorHandler);
  const server = app.listen(0, '127.0.0.1');
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    await pool.end();
    if (qaAdmin) {
      await qaAdmin.changeUser({ database: 'mysql' });
      await qaAdmin.query('DROP DATABASE IF EXISTS ??', [qaDatabase]);
      await qaAdmin.end();
    }
  });
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}/api/v1`;
  async function request(path, input, accessToken, method = input ? 'POST' : 'GET', extraHeaders = {}) {
    const response = await fetch(base + path, {
      method,
      headers: { ...extraHeaders, ...(input && { 'Content-Type': 'application/json' }), ...(accessToken && { Authorization: `Bearer ${accessToken}` }) },
      body: input && JSON.stringify(input),
    });
    return { status: response.status, payload: response.status === 204 ? undefined : await response.json(), retryAfter: response.headers.get('Retry-After') };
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
  let originalProfessionalSession;
  let founderToken;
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
    if (input === professional) originalProfessionalSession = login.payload.data;
    const profile = await request('/me/profile', undefined, login.payload.data.accessToken);
    assert.equal(profile.status, 200);
    assert.equal(profile.payload.data.roleCode, input.roles[0]);
    const fields = profile.payload.data.profileFields;
    const initialCompletion = profile.payload.data.completeness;
    assert.equal(initialCompletion.calculationStatus, 'demo');
    assert.ok(initialCompletion.actions.some(({ label, section }) => label === 'Write a biography' && section === 'personal'));
    assert.equal(fields.displayName, input.details.name);
    assert.equal(fields.phone, input.details.phone);
    assert.equal(fields.phoneVerified, false);
    assert.equal(fields.location, input.details.location);
    assert.equal(fields.headline, input === founder ? input.details.occupation : input === professional ? input.details.title : null);
    const token = login.payload.data.accessToken;
    if (input === founder) founderToken = token;
    const update = (body) => request('/me/profile', body, token, 'PATCH');
    if (input !== investor) {
      const entry = (roleTitle, durationMonths) => ({
        roleTitle, durationMonths,
        ...(input === founder ? { industryCode: input.details.industry } : { organisation: 'Experience fixture' }),
      });
      const first = entry('First role', 12);
      const second = entry('Second role', 6);
      assert.equal((await update({ experiences: [first, second] })).status, 200);
      const expanded = { ...first, organisation: 'Experience fixture', industryCode: catalogs.industry[0].code,
        startDate: '2021-01-01', endDate: '2022-01-01', description: 'Fixture responsibilities' };
      assert.equal((await update({ experiences: [expanded, second] })).status, 200);
      const expandedRead = await request('/me/profile', undefined, token);
      assert.deepEqual(expandedRead.payload.data.profileFields.experiences[0], expanded);
      for (const invalid of [{ ...expanded, current: true }, { ...expanded, endDate: '2020-01-01' }, { ...expanded, startDate: '2021-02-29' }]) {
        assert.equal((await update({ experiences: [invalid] })).status, 400);
      }
      assert.equal((await update({ experiences: [second, first] })).status, 200);
      const legacyReorder = await request('/me/profile', undefined, token);
      assert.deepEqual(legacyReorder.payload.data.profileFields.experiences, [second, expanded]);
      const current = await update({ experiences: [{ ...expanded, current: true, endDate: null }, second] });
      assert.equal(current.status, 200);
      assert.equal(current.payload.data.profileFields.experiences[0].current, true);
      assert.equal(current.payload.data.profileFields.experiences[0].endDate, undefined);
      assert.equal((await update({ experiences: [second, { ...first, roleTitle: 'Edited role' }] })).status, 200);
      assert.equal((await update({ experiences: [{ ...second, durationMonths: -1 }] })).status, 400);
      const reloaded = await request('/me/profile', undefined, token);
      assert.deepEqual(reloaded.payload.data.profileFields.experiences, [second, { ...first, roleTitle: 'Edited role' }]);
      const removed = await update({ experiences: [second] });
      assert.equal(removed.status, 200);
      assert.deepEqual(removed.payload.data.profileFields.experiences, [second]);
      assert.equal((await update({ experiences: fields.experiences })).status, 200);
      const project = { title: 'Fixture project', contribution: 'Research lead', year: 2024,
        description: 'Project fixture', url: 'https://example.test/project', skillCodes: [catalogs.skill[0].code] };
      const other = { ...project, title: 'Second fixture project' };
      assert.equal((await update({ projects: [project, other] })).status, 200);
      const edited = { ...project, title: 'Edited fixture project' };
      assert.equal((await update({ projects: [other, edited] })).status, 200);
      for (const url of ['javascript:alert(1)', 'https://user:password@example.test/', 'https:///']) {
        assert.equal((await update({ projects: [{ ...project, url }] })).status, 400);
      }
      assert.equal((await update({ projects: [{ ...project, skillCodes: ['missing_fixture_skill'] }] })).status, 400);
      const projects = await request('/me/profile', undefined, token);
      assert.deepEqual(projects.payload.data.profileFields.projects, [other, edited]);
      if (input === founder) {
        assert.equal((await request('/me/active-role', { roleCode: 'professional' }, token, 'PUT')).status, 403);
        const concurrent = await Promise.all([0, 1].map(() => request('/me/roles', { roleCode: 'professional' }, token)));
        assert.deepEqual(concurrent.map(({ status }) => status).sort(), [201, 409]);
        assert.equal((await request('/me/profile', undefined, token)).payload.data.roleCode, 'founder');
        assert.equal((await request('/me/active-role', { roleCode: 'professional' }, token, 'PUT')).status, 200);
        const separateRole = await request('/me/profile', undefined, token);
        assert.deepEqual(separateRole.payload.data.profileFields.projects, []);
        assert.deepEqual(separateRole.payload.data.profileFields.experiences, []);
        const stale = await request('/me/profile', { bio: 'Must not leak between roles' }, token, 'PATCH', { 'X-Profile-Role': 'founder' });
        assert.equal(stale.status, 409);
        assert.equal((await request('/me/profile', undefined, token)).payload.data.profileFields.bio, separateRole.payload.data.profileFields.bio);
        assert.equal((await request('/me/active-role', { roleCode: 'founder' }, token, 'PUT')).status, 200);
        assert.deepEqual((await request('/me/profile', undefined, token)).payload.data.profileFields.projects, [other, edited]);
      }
      assert.equal((await update({ projects: [edited] })).status, 200);
      assert.deepEqual((await request('/me/profile', undefined, token)).payload.data.profileFields.projects, [edited]);
      assert.equal((await update({ projects: [] })).status, 200);
      if (input === professional) {
        assert.equal((await update({ projects: [edited], experiences: [expanded] })).status, 200);
        const otherAccount = await request('/me/profile', undefined, founderToken);
        assert.equal(otherAccount.status, 200);
        assert.deepEqual(otherAccount.payload.data.profileFields.projects, []);
        assert.deepEqual(otherAccount.payload.data.profileFields.experiences, []);
      }
    } else {
      assert.equal((await update({ experiences: [] })).status, 400);
      assert.equal((await update({ projects: [] })).status, 400);
    }
    assert.equal((await update({ phone: '+12025550111', phoneVerified: true })).status, 400);
    assert.equal((await update({ displayName: ' ' })).status, 400);
    assert.equal((await update({ headline: 'h'.repeat(121), location: 'l'.repeat(161) })).status, 400);
    const bio = 'Shared personal editor integration fixture.';
    assert.equal((await update({ displayName: 'Updated Fixture Name', bio, headline: ' Updated headline ', location: ' Updated location ' })).status, 200);
    const { payload: readback } = await request('/me/profile', undefined, token);
    assert.equal(readback.data.profileFields.displayName, 'Updated Fixture Name');
    assert.equal(readback.data.profileFields.bio, bio);
    assert.equal(readback.data.profileFields.headline, 'Updated headline');
    assert.equal(readback.data.profileFields.location, 'Updated location');
    if (input === founder) assert.equal(readback.data.profileFields.occupation, 'Updated headline');
    if (input === professional) assert.equal(readback.data.profileFields.professionalTitle, 'Updated headline');
    if (input === investor) assert.equal(readback.data.profileFields.investorType, fields.investorType);
    assert.equal(readback.data.profileFields.phone, input.details.phone);
    assert.equal(readback.data.profileFields.phoneVerified, false);
    assert.equal((await update({ displayName: input.details.name, bio: fields.bio, headline: fields.headline, location: fields.location })).status, 200);
    const restoredCompletion = await request('/me/profile', undefined, token);
    const afterRemoval = restoredCompletion.payload.data.completeness;
    assert.ok(afterRemoval.percentage < readback.data.completeness.percentage);
    assert.deepEqual(afterRemoval.actions.filter(({ section }) => section !== 'personal'), readback.data.completeness.actions);
    assert.ok(afterRemoval.actions.some(({ label }) => label === 'Write a biography'));
    if (input === founder) {
      assert.equal(fields.occupation, input.details.occupation);
      assert.equal(fields.signupIndustry, catalogs.industry[0].label);
      assert.equal(fields.relevantExperience, input.details.experience);
      assert.equal(fields.primaryIndustryCode, input.details.industry);
      assert.equal((await update({ primaryIndustryCode: 'unknown_fixture_industry', relevantExperience: 'Must roll back' })).status, 400);
      assert.equal((await update({ relevantExperience: 'x'.repeat(2001) })).status, 400);
      const { payload: unchanged } = await request('/me/profile', undefined, token);
      assert.equal(unchanged.data.profileFields.relevantExperience, input.details.experience);
      assert.equal((await update({ primaryIndustryCode: null, relevantExperience: ' Updated founder background ' })).status, 200);
      const { payload: cleared } = await request('/me/profile', undefined, token);
      assert.equal(cleared.data.profileFields.primaryIndustryCode, null);
      assert.equal(cleared.data.profileFields.relevantExperience, 'Updated founder background');
      const alternativeIndustry = catalogs.industry.find(({ code }) => code !== input.details.industry) ?? catalogs.industry[0];
      assert.equal((await update({ primaryIndustryCode: alternativeIndustry.code })).status, 200);
      const { payload: saved } = await request('/me/profile', undefined, token);
      assert.equal(saved.data.profileFields.primaryIndustryCode, alternativeIndustry.code);
      assert.equal(saved.data.profileFields.signupIndustry, alternativeIndustry.label);
      assert.deepEqual(saved.data.profileFields.experiences, fields.experiences);
      assert.equal((await update({ primaryIndustryCode: input.details.industry, relevantExperience: fields.relevantExperience })).status, 200);
    } else if (input === investor) {
      assert.equal((await update({ primaryIndustryCode: null, relevantExperience: 'Founder only' })).status, 400);
      assert.equal(fields.minAmount, input.details.minAmount);
      assert.equal(fields.maxAmount, input.details.maxAmount);
      assert.equal(fields.stagePreference, input.details.stage);
      assert.deepEqual(fields.industries, input.details.industries);
      const risk = await request('/reference-data/risk_level', undefined, token);
      assert.equal(risk.status, 200);
      const preferences = {
        investorType: 'small_micro', availableAmount: '5000.25', minAmount: '1200.10', maxAmount: '2400.50',
        industries: [catalogs.industry.at(-1).code], stagePreference: catalogs.business_stage.at(-1).code,
        riskPreference: risk.payload.data[0].code, locationPreference: 'Dhaka', involvementLevel: 'Advisory',
      };
      assert.equal((await update(preferences)).status, 200);
      for (const invalid of [{ minAmount: '2500' }, { availableAmount: '-1' }, { availableAmount: '10.001' }, { investmentType: 'micro' }]) {
        assert.equal((await update(invalid)).status, 400);
      }
      for (const roleCode of ['founder', 'professional']) {
        assert.equal((await request('/me/roles', { roleCode }, token)).status, 201);
        assert.equal((await request('/me/active-role', { roleCode }, token, 'PUT')).status, 200);
        const { payload: roleProfile } = await request('/me/profile', undefined, token);
        assert.equal(roleProfile.data.roleCode, roleCode);
        assert.equal(roleProfile.data.profileFields.availableAmount, undefined);
        assert.equal((await update({ availableAmount: '200.00' })).status, 400);
      }
      assert.equal((await request('/me/active-role', { roleCode: 'investor' }, token, 'PUT')).status, 200);
      const { payload: afterSwitch } = await request('/me/profile', undefined, token);
      for (const [key, value] of Object.entries(preferences)) assert.deepEqual(afterSwitch.data.profileFields[key], value, key);
      const cleared = await update({ industries: [], stagePreference: null, riskPreference: null, locationPreference: null, involvementLevel: null });
      assert.equal(cleared.status, 200);
      assert.deepEqual(cleared.payload.data.profileFields.industries, []);
      for (const key of ['stagePreference', 'riskPreference', 'locationPreference', 'involvementLevel']) {
        assert.equal(cleared.payload.data.profileFields[key], null, key);
      }
    } else {
      assert.equal((await update({ primaryIndustryCode: null, relevantExperience: 'Founder only' })).status, 400);
      assert.equal(fields.professionalTitle, input.details.title);
      assert.equal(fields.experienceLevel, input.details.level);
      assert.deepEqual(fields.primarySkills, [catalogs.skill[0].label]);
      assert.deepEqual(fields.primarySkillCodes, input.details.skills);
      assert.equal(fields.availabilityHoursPerWeek, input.details.hours);
      assert.equal(fields.availableFrom, input.details.availableFrom);
      const skill = catalogs.skill.at(-1).code;
      const proficiency = catalogs.skill_proficiency.at(-1).code;
      const preferences = {
        primarySkillCodes: [skill], experienceLevel: proficiency,
        skills: [{ code: skill, proficiency: catalogs.skill_proficiency[0].code }], availabilityHoursPerWeek: 12, availableFrom: '2027-01-15',
        compensationType: 'hybrid', compensationMin: '1000.00', compensationMax: '2000.00', equityPct: '1.25',
      };
      assert.equal((await update(preferences)).status, 200);
      preferences.skills[0].proficiency = proficiency;
      assert.equal((await update({ skills: preferences.skills })).status, 200);
      for (const invalid of [{ primarySkillCodes: [skill, skill] }, { experienceLevel: 'unknown_level' },
        { compensationMin: '2500' }, { equityPct: '101' }, { availabilityHoursPerWeek: 169 }]) {
        assert.equal((await update(invalid)).status, 400);
      }
      assert.equal((await request('/me/roles', { roleCode: 'founder' }, token)).status, 201);
      assert.equal((await request('/me/active-role', { roleCode: 'founder' }, token, 'PUT')).status, 200);
      assert.equal((await update({ primarySkillCodes: [], experienceLevel: null })).status, 400);
      assert.equal((await request('/me/active-role', { roleCode: 'professional' }, token, 'PUT')).status, 200);
      const { payload: saved } = await request('/me/profile', undefined, token);
      for (const [key, value] of Object.entries(preferences)) assert.deepEqual(saved.data.profileFields[key], value, key);
      const cleared = await update({ primarySkillCodes: [], skills: [], experienceLevel: null });
      assert.equal(cleared.status, 200);
      assert.deepEqual(cleared.payload.data.profileFields.primarySkillCodes, []);
      assert.deepEqual(cleared.payload.data.profileFields.skills, []);
      assert.equal(cleared.payload.data.profileFields.experienceLevel, null);
    }
    const [[stored]] = await pool.execute(
      'SELECT a.email_verified_at, a.phone_verified_at, COUNT(c.id) AS consents FROM accounts a JOIN consent_records c ON c.account_id = a.id WHERE a.email = ? GROUP BY a.id, a.email_verified_at, a.phone_verified_at',
      [input.email],
    );
    assert.equal(stored.email_verified_at, null);
    assert.equal(stored.phone_verified_at, null);
    assert.equal(Number(stored.consents), 2);
  }

  const unknownEmail = `unknown-${randomUUID()}@example.invalid`;
  const wrongPassword = `Wrong9${randomBytes(16).toString('hex')}`;
  const rejected = async (email) => request('/auth/login', { email, password: wrongPassword });
  for (let i = 0; i < 4; i += 1) {
    const known = await rejected(founder.email);
    const unknown = await rejected(unknownEmail);
    assert.equal(known.status, 401);
    assert.equal(unknown.status, 401);
    assert.deepEqual(known.payload.error, unknown.payload.error);
  }
  assert.equal((await rejected(unknownEmail)).status, 401);
  const knownLimited = await rejected(founder.email);
  const unknownLimited = await rejected(unknownEmail);
  assert.equal(knownLimited.status, 429);
  assert.equal(unknownLimited.status, 429);
  assert.deepEqual(knownLimited.payload.error, unknownLimited.payload.error);

  const login = await request('/auth/login', { email: investor.email, password });
  const token = login.payload.data.accessToken;
  async function media(kind, accessToken, method = 'GET', body) {
    const headers = accessToken ? { Authorization: `Bearer ${accessToken}` } : {};
    if (body !== undefined) headers['Content-Type'] = 'text/plain';
    const response = await fetch(`${base}/me/profile/${kind}`, { method, headers, body });
    return { status: response.status, data: response.status === 204 ? undefined : (await response.json()).data };
  }
  const image = async (format) => (await sharp({
    create: { width: 24, height: 8, channels: 3, background: '#abc' },
  }).toFormat(format).toBuffer()).toString('base64');
  assert.equal((await media('cover')).status, 401);
  const photo = await media('photo', token, 'PUT', await image('jpeg'));
  const cover = await media('cover', token, 'PUT', await image('png'));
  assert.equal(photo.status, 200);
  assert.equal(cover.status, 200);
  assert.equal((await media('cover', originalProfessionalSession.accessToken)).data, null);
  assert.equal((await media('cover', token, 'PUT', 'invalid')).status, 400);
  assert.deepEqual((await media('cover', token)).data, cover.data);
  const replacement = await media('cover', token, 'PUT', await image('webp'));
  assert.equal(replacement.status, 200);
  assert.equal(replacement.data.mediaType, 'image/webp');
  const rotatedMediaSession = await request('/auth/refresh', { refreshToken: login.payload.data.refreshToken });
  assert.equal(rotatedMediaSession.status, 200);
  assert.deepEqual((await media('cover', rotatedMediaSession.payload.data.accessToken)).data, replacement.data);
  assert.deepEqual((await media('photo', token)).data, photo.data);
  assert.equal((await media('cover', token, 'DELETE')).status, 204);
  assert.equal((await media('cover', token)).data, null);
  assert.equal((await media('photo', token, 'DELETE')).status, 204);
  const send = '/test/email-verification-requests';
  const confirm = '/test/email-verifications';
  assert.equal((await request(send, {})).status, 401);
  assert.equal((await request('/auth/email-verification-requests', {}, token)).status, 503);
  assert.equal(messages.length, 0);
  const issued = await Promise.all([request(send, {}, token), request(send, {}, token)]);
  assert.deepEqual(issued.map(({ status }) => status).sort(), [202, 429]);
  assert.ok(Number(issued.find(({ status }) => status === 429).retryAfter) > 0);
  assert.equal(messages.length, 1);
  assert.equal(messages[0].to, investor.email);
  const first = messages[0].text.match(/\b\d{6}\b/)[0];
  assert.deepEqual(issued.find(({ status }) => status === 202).payload.data, { expiresIn: 600, resendAfter: 60 });
  const wrong = first === '000000' ? '000001' : '000000';
  for (let i = 0; i < 5; i += 1) assert.equal((await request(confirm, { code: wrong }, token)).status, 400);
  assert.equal((await request(confirm, { code: first }, token)).status, 429);
  const [[account]] = await pool.execute('SELECT id, email_verified_at FROM accounts WHERE email = ?', [investor.email]);
  assert.equal(account.email_verified_at, null);
  await pool.execute('UPDATE participant_email_otp_events SET occurred_ms = occurred_ms - 61000 WHERE account_id = ? AND event_kind = ?', [account.id, 'delivery']);
  assert.equal((await request(send, {}, token)).status, 202);
  const latest = messages[1].text.match(/\b\d{6}\b/)[0];
  assert.notEqual(first, latest);
  assert.equal((await request(confirm, { code: first }, token)).status, 400);
  const confirmation = await request(confirm, { code: latest }, token);
  assert.equal(confirmation.status, 200);
  assert.equal(confirmation.payload.data.emailVerified, true);
  const [[remaining]] = await pool.execute('SELECT COUNT(*) AS total FROM participant_email_otps WHERE account_id = ?', [account.id]);
  assert.equal(Number(remaining.total), 0);

  const recoveryPath = '/test/password-reset-requests';
  const recoveryRequest = (email) => request(recoveryPath, { email });
  const unknownRecovery = await recoveryRequest(`unknown-${randomUUID()}@example.invalid`);
  const knownRecovery = await recoveryRequest(professional.email);
  assert.equal(unknownRecovery.status, 202);
  assert.equal(knownRecovery.status, 202);
  assert.deepEqual(knownRecovery.payload.data, unknownRecovery.payload.data);
  assert.deepEqual(knownRecovery.payload.data, { expiresIn: 600, resendAfter: 60 });
  assert.equal(recoveryMessages.length, 1);
  assert.equal(recoveryMessages[0].to, professional.email);
  const firstRecoveryCode = recoveryMessages[0].text.match(/\b\d{6}\b/)[0];
  assert.match(recoveryMessages[0].text, /expires in 10 minutes/);
  assert.equal(knownRecovery.payload.data.code, undefined);
  assert.equal(knownRecovery.payload.data.token, undefined);
  const [[recoveryAccount]] = await pool.execute(
    'SELECT id, email_verified_at FROM accounts WHERE email = ?',
    [professional.email],
  );
  const [[storedRecoveryCode]] = await pool.execute(
    'SELECT email, nonce, code_mac, expires_ms, attempts FROM participant_password_reset_codes WHERE account_id = ?',
    [recoveryAccount.id],
  );
  assert.equal(storedRecoveryCode.email, professional.email);
  assert.equal(storedRecoveryCode.code_mac.length, 32);
  assert.equal(Number(storedRecoveryCode.attempts), 0);
  assert.ok(Number(storedRecoveryCode.expires_ms) > Date.now());
  const { createHmac } = require('node:crypto');
  const expectedRecoveryMac = createHmac('sha256', recoveryKey)
    .update(JSON.stringify([
      'password-recovery',
      String(recoveryAccount.id),
      professional.email,
      storedRecoveryCode.nonce,
      firstRecoveryCode,
    ]))
    .digest();
  assert.deepEqual(storedRecoveryCode.code_mac, expectedRecoveryMac);
  assert.equal(recoveryAccount.email_verified_at, null);
  const wrongPurposeKeyMac = createHmac('sha256', emailOtpKey)
    .update(JSON.stringify([
      'password-recovery',
      String(recoveryAccount.id),
      professional.email,
      storedRecoveryCode.nonce,
      firstRecoveryCode,
    ]))
    .digest();
  assert.notDeepEqual(wrongPurposeKeyMac, storedRecoveryCode.code_mac);

  const suppressedRecovery = await recoveryRequest(professional.email);
  assert.deepEqual(suppressedRecovery.payload.data, unknownRecovery.payload.data);
  assert.equal(recoveryMessages.length, 1);
  failNextRecoveryDelivery = true;
  await pool.execute(
    'UPDATE participant_password_recovery_events SET occurred_ms = occurred_ms - 61000 WHERE account_id = ? AND event_kind = ?',
    [recoveryAccount.id, 'delivery'],
  );
  const failedDelivery = await recoveryRequest(professional.email);
  assert.equal(failedDelivery.status, 202);
  assert.deepEqual(failedDelivery.payload.data, unknownRecovery.payload.data);
  assert.equal(recoveryDeliveryFailures.length, 1);
  assert.match(recoveryDeliveryFailures[0], /^req_/);
  assert.equal(recoveryMessages.length, 1);
  await pool.execute(
    'UPDATE participant_password_recovery_events SET occurred_ms = occurred_ms - 61000 WHERE account_id = ? AND event_kind = ?',
    [recoveryAccount.id, 'delivery'],
  );
  assert.equal((await recoveryRequest(professional.email)).status, 202);
  assert.equal(recoveryMessages.length, 2);
  const latestRecoveryCode = recoveryMessages[1].text.match(/\b\d{6}\b/)[0];
  assert.notEqual(latestRecoveryCode, firstRecoveryCode);
  const [[rotatedRecoveryCode]] = await pool.execute(
    'SELECT nonce, code_mac FROM participant_password_reset_codes WHERE account_id = ?',
    [recoveryAccount.id],
  );
  assert.notEqual(rotatedRecoveryCode.nonce, storedRecoveryCode.nonce);
  assert.notDeepEqual(rotatedRecoveryCode.code_mac, storedRecoveryCode.code_mac);

  for (let count = 3; count < 5; count += 1) {
    await pool.execute(
      'UPDATE participant_password_recovery_events SET occurred_ms = occurred_ms - 61000 WHERE account_id = ? AND event_kind = ?',
      [recoveryAccount.id, 'delivery'],
    );
    assert.equal((await recoveryRequest(professional.email)).status, 202);
  }
  const recoveryLimit = await recoveryRequest(professional.email);
  assert.equal(recoveryLimit.status, unknownRecovery.status);
  assert.deepEqual(recoveryLimit.payload.data, unknownRecovery.payload.data);
  assert.equal(recoveryMessages.length, 4);
  await pool.execute('UPDATE accounts SET status = ? WHERE id = ?', ['suspended', recoveryAccount.id]);
  try {
    const inactiveRecovery = await recoveryRequest(professional.email);
    assert.equal(inactiveRecovery.status, unknownRecovery.status);
    assert.deepEqual(inactiveRecovery.payload.data, unknownRecovery.payload.data);
    assert.equal(recoveryMessages.length, 4);
  } finally {
    await pool.execute('UPDATE accounts SET status = ? WHERE id = ?', ['active', recoveryAccount.id]);
  }
  await pool.execute('DELETE FROM participant_password_reset_codes WHERE account_id = ?', [recoveryAccount.id]);
  await pool.execute('DELETE FROM participant_password_recovery_events WHERE account_id = ?', [recoveryAccount.id]);
  assert.equal((await request('/auth/password-resets', {
    code: latestRecoveryCode,
    password: 'NotImplemented9',
  })).status, 400);

  const me = await request('/auth/me', undefined, token);
  assert.equal(me.payload.data.emailVerified, true);
  assert.equal(me.payload.data.verificationTier, 0);

  const proLogin = await request('/auth/login', { email: professional.email, password });
  const proToken = proLogin.payload.data.accessToken;
  const [[pro]] = await pool.execute('SELECT id FROM accounts WHERE email = ?', [professional.email]);
  for (let i = 0; i < 5; i += 1) {
    assert.equal((await request(send, {}, proToken)).status, 202);
    await pool.execute('UPDATE participant_email_otp_events SET occurred_ms = occurred_ms - 61000 WHERE account_id = ? AND event_kind = ?', [pro.id, 'delivery']);
  }
  assert.equal((await request(send, {}, proToken)).status, 429);
  const proCode = messages.at(-1).text.match(/\b\d{6}\b/)[0];
  await pool.execute('UPDATE participant_email_otps SET expires_ms = 0 WHERE account_id = ?', [pro.id]);
  for (let i = 0; i < 10; i += 1) {
    assert.equal((await request(confirm, { code: proCode }, proToken)).status, 400);
  }
  const confirmationLimit = await request(confirm, { code: proCode }, proToken);
  assert.equal(confirmationLimit.status, 429);
  assert.ok(Number(confirmationLimit.retryAfter) > 0);
  assert.equal((await request('/auth/me', undefined, proToken)).payload.data.emailVerified, false);

  const completeReset = (input) => request('/test/password-resets', input);
  const newPassword = `Reset9${randomBytes(16).toString('hex')}`;
  const issueReset = async () => {
    await pool.execute("UPDATE participant_password_recovery_events SET occurred_ms = occurred_ms - 61000 WHERE account_id = ? AND event_kind = 'delivery'", [pro.id]);
    assert.equal((await recoveryRequest(professional.email)).status, 202);
    return { email: professional.email, code: recoveryMessages.at(-1).text.match(/\b\d{6}\b/)[0], newPassword };
  };
  const expired = await issueReset();
  await pool.execute('UPDATE participant_password_reset_codes SET expires_ms = 0 WHERE account_id = ?', [pro.id]);
  assert.equal((await completeReset(expired)).status, 400);
  const locked = await issueReset();
  const wrongCode = locked.code === '000000' ? '000001' : '000000';
  for (let attempt = 0; attempt < 5; attempt += 1) {
    assert.equal((await completeReset({ ...locked, code: wrongCode })).status, 400);
  }
  assert.equal((await completeReset(locked)).status, 400);
  const hourly = await issueReset();
  for (let attempt = 0; attempt < 3; attempt += 1) {
    assert.equal((await completeReset({ ...hourly, code: hourly.code === '000000' ? '000001' : '000000' })).status, 400);
  }
  assert.equal((await completeReset(hourly)).status, 400);
  await pool.execute("UPDATE participant_password_recovery_events SET occurred_ms = occurred_ms - 3601000 WHERE account_id = ? AND event_kind = 'confirmation'", [pro.id]);
  const resetInput = await issueReset();
  const resetCode = resetInput.code;
  const unknownReset = await request('/test/password-resets', { ...resetInput, email: unknownEmail });
  const invalidReset = await request('/test/password-resets', { ...resetInput, code: resetCode === '000000' ? '000001' : '000000' });
  assert.equal(unknownReset.status, 400);
  assert.deepEqual(invalidReset.payload.error, unknownReset.payload.error);
  const resets = await Promise.all([request('/test/password-resets', resetInput), request('/test/password-resets', resetInput)]);
  assert.deepEqual(resets.map(({ status }) => status).sort(), [200, 400]);
  for (const session of [originalProfessionalSession, proLogin.payload.data]) {
    assert.equal((await request('/auth/me', undefined, session.accessToken)).status, 401);
    assert.equal((await request('/auth/refresh', { refreshToken: session.refreshToken })).status, 401);
  }
  assert.equal((await request('/auth/login', { email: professional.email, password })).status, 401);
  const fresh = await request('/auth/login', { email: professional.email, password: newPassword });
  assert.equal(fresh.status, 200);
  const preserved = await request('/me/profile', undefined, fresh.payload.data.accessToken);
  assert.equal(preserved.payload.data.profileFields.displayName, professional.details.name);
  assert.equal(preserved.payload.data.profileFields.projects[0].title, 'Edited fixture project');
  assert.equal(preserved.payload.data.profileFields.experiences[0].startDate, '2021-01-01');
  assert.equal(preserved.payload.data.profileFields.experiences[0].durationMonths, 12);
  assert.equal((await request('/auth/me', undefined, token)).status, 200);

  assert.equal((await request('/me/active-role', { roleCode: 'founder' }, fresh.payload.data.accessToken, 'PUT')).status, 200);
  const secondDevice = await request('/auth/login', { email: professional.email, password: newPassword });
  assert.equal(secondDevice.status, 200);
  const restoredRole = await request('/me/profile', undefined, secondDevice.payload.data.accessToken);
  assert.equal(restoredRole.payload.data.roleCode, 'founder');
  assert.deepEqual(restoredRole.payload.data.profileFields.projects, []);
  assert.equal((await request('/me/active-role', { roleCode: 'professional' }, secondDevice.payload.data.accessToken, 'PUT')).status, 200);
  const restoredProfessional = await request('/me/profile', undefined, fresh.payload.data.accessToken);
  assert.deepEqual(restoredProfessional.payload.data.profileFields.projects, preserved.payload.data.profileFields.projects);
  const firstDevice = fresh.payload.data;
  const rotated = await request('/auth/refresh', { refreshToken: firstDevice.refreshToken });
  assert.equal(rotated.status, 200);
  assert.equal((await request('/auth/refresh', { refreshToken: firstDevice.refreshToken })).status, 401);
  assert.equal((await request('/auth/me', undefined, rotated.payload.data.accessToken)).status, 401);

  const beforeLogout = secondDevice.payload.data;
  const successor = await request('/auth/refresh', { refreshToken: beforeLogout.refreshToken });
  assert.equal(successor.status, 200);
  const logout = await fetch(base + '/auth/logout', {
    method: 'POST', headers: { Authorization: `Bearer ${beforeLogout.accessToken}` },
  });
  assert.equal(logout.status, 204);
  assert.equal((await request('/auth/me', undefined, successor.payload.data.accessToken)).status, 401);
  assert.equal((await request('/auth/refresh', { refreshToken: successor.payload.data.refreshToken })).status, 401);
  assert.equal((await request('/auth/me', undefined, token)).status, 200);

  await pool.execute('UPDATE accounts SET status = ? WHERE id = ?', ['suspended', account.id]);
  try {
    const suspended = await request('/auth/me', undefined, token);
    assert.equal(suspended.status, 403);
    assert.equal(suspended.payload.error.code, 'ACCOUNT_SUSPENDED');
  } finally {
    await pool.execute('UPDATE accounts SET status = ? WHERE id = ?', ['active', account.id]);
  }
  assert.equal((await request('/auth/me', undefined, token)).status, 401);

  const changeAccount = { ...founder, email: `change-${randomUUID()}@example.invalid` };
  assert.equal((await request('/auth/register', changeAccount)).status, 201);
  const oldSession = (await request('/auth/login', { email: changeAccount.email, password })).payload.data;
  const separateSession = (await request('/auth/login', { email: changeAccount.email, password })).payload.data;
  const rotatedSession = (await request('/auth/refresh', { refreshToken: oldSession.refreshToken })).payload.data;
  const changedPassword = `Changed9${randomBytes(16).toString('hex')}`;
  const change = { currentPassword: password, newPassword: changedPassword, confirmPassword: changedPassword };
  const changePath = '/auth/password-change';
  assert.equal((await request(changePath, change)).status, 401);
  assert.equal((await request(changePath, { ...change, confirmPassword: 'mismatch' }, rotatedSession.accessToken)).status, 400);
  assert.equal((await request(changePath, { ...change, newPassword: 'weak', confirmPassword: 'weak' }, rotatedSession.accessToken)).status, 400);
  const incorrect = await request(changePath, { ...change, currentPassword: 'wrong' }, rotatedSession.accessToken);
  assert.equal(incorrect.status, 400);
  assert.equal(incorrect.payload.error.code, 'CURRENT_PASSWORD_INCORRECT');
  const concurrentChange = await Promise.all([
    request(changePath, change, rotatedSession.accessToken),
    request(changePath, change, separateSession.accessToken),
  ]);
  assert.deepEqual(concurrentChange.map(({ status }) => status).sort(), [204, 401]);
  for (const session of [oldSession, rotatedSession, separateSession]) {
    assert.equal((await request('/auth/me', undefined, session.accessToken)).status, 401);
    assert.equal((await request('/auth/refresh', { refreshToken: session.refreshToken })).status, 401);
  }
  assert.equal((await request('/auth/login', { email: changeAccount.email, password })).status, 401);
  const signedIn = await request('/auth/login', { email: changeAccount.email, password: changedPassword });
  assert.equal(signedIn.status, 200);
  const unchangedProfile = await request('/me/profile', undefined, signedIn.payload.data.accessToken);
  assert.equal(unchangedProfile.payload.data.profileFields.displayName, changeAccount.details.name);
  for (let attempt = 0; attempt < 5; attempt += 1) {
    assert.equal((await request(changePath, { ...change, currentPassword: 'wrong' }, founderToken)).status, 400);
  }
  const limitedChange = await request(changePath, change, founderToken);
  assert.equal(limitedChange.status, 429);
  assert.ok(Number(limitedChange.retryAfter) > 0);
  assert.equal((await request('/auth/me', undefined, founderToken)).status, 200);
});
