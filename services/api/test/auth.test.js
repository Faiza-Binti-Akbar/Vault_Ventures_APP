const assert = require('node:assert/strict');
const { after, before, test } = require('node:test');

// Endpoint contract tests must never inherit the developer's live persistence gate.
process.env.NODE_ENV = 'test';
process.env.REGISTRATION_PERSISTENCE_ENABLED = 'false';
process.env.REGISTRATION_REQUIRED_CONSENTS = '';
process.env.SESSION_PERSISTENCE_ENABLED = 'false';
process.env.JWT_ACCESS_SECRET = 'test-only-signing-secret-at-least-32-bytes';

const app = require('../src/app');

let baseUrl;
let server;

before(async () => {
  await new Promise((resolve) => {
    server = app.listen(0, '127.0.0.1', resolve);
  });

  const address = server.address();
  baseUrl = `http://127.0.0.1:${address.port}`;
});

after(async () => {
  if (server) {
    await new Promise((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
  }
});

async function post(path, body, headers = {}) {
  const response = await fetch(`${baseUrl}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body),
  });

  return { response, payload: await response.json() };
}

function assertValidationError(result, field) {
  assert.equal(result.response.status, 400);
  assert.equal(result.payload.error.code, 'VALIDATION_FAILED');
  assert.equal(result.payload.error.message, 'Request validation failed');
  assert.ok(result.payload.error.fields.some((item) => item.field === field));
  assert.match(result.payload.meta.requestId, /^req_/);
}

function assertNotImplemented(result) {
  assert.equal(result.response.status, 501);
  assert.equal(result.payload.error.code, 'FEATURE_NOT_ENABLED');
  assert.deepEqual(result.payload.error.fields, []);
  assert.match(result.payload.meta.requestId, /^req_/);
  assert.equal('data' in result.payload, false);
  assert.equal(JSON.stringify(result.payload).toLowerCase().includes('token'), false);
}

test('existing health endpoint remains functional', async () => {
  const response = await fetch(`${baseUrl}/api/health`);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    success: true,
    message: 'Vault Ventures API is running',
  });
});

test('oversized JSON returns a safe 413 for default and Business parsers', async () => {
  for (const [route, size] of [['/api/v1/auth/login', 33], ['/api/v1/me/businesses', 129]]) {
    const { response, payload } = await post(route, { content: 'synthetic'.padEnd(size * 1024, 'x') });
    assert.equal(response.status, 413);
    assert.deepEqual(payload.error, { code: 'PAYLOAD_TOO_LARGE', message: 'The request body exceeds the allowed size', fields: [] });
    assert.match(payload.meta.requestId, /^req_/);
    assert.doesNotMatch(JSON.stringify(payload), /synthetic/);
  }
});

test('email OTP request and confirmation both require a participant session', async () => {
  assert.equal((await post('/api/v1/auth/email-verification-requests', {})).response.status, 401);
  assert.equal((await post('/api/v1/auth/email-verifications', { code: '000000' })).response.status, 401);
});

test('password recovery validates public requests and keeps delivery disabled without loading the database', async () => {
  const valid = { email: 'participant@example.test' };
  const unknown = await post('/api/v1/auth/password-reset-requests', valid);
  const known = await post('/api/v1/auth/password-reset-requests', valid);
  assert.equal(unknown.response.status, 503);
  assert.equal(known.response.status, unknown.response.status);
  assert.deepEqual(unknown.payload.error, known.payload.error);
  assert.equal(unknown.payload.error.code, 'EMAIL_DELIVERY_UNAVAILABLE');
  assert.equal(unknown.response.headers.get('Cache-Control'), 'no-store');
  assert.equal(require.cache[require.resolve('../src/config/database')], undefined);

  const invalid = await post('/api/v1/auth/password-reset-requests', { email: 'not-an-email' });
  assertValidationError(invalid, 'email');
  const tooLong = await post('/api/v1/auth/password-reset-requests', {
    email: `${'a'.repeat(243)}@example.test`,
  });
  assertValidationError(tooLong, 'email');
  assertValidationError(await post('/api/v1/auth/password-reset-requests', {
    email: valid.email,
    password: 'Must not be accepted',
  }), 'password');
  assert.equal((await post('/api/v1/auth/password-resets', { code: '123456', password: 'NotImplemented9' })).response.status, 400);
});

test('valid registration reaches the not-implemented boundary', async () => {
  const result = await post('/api/v1/auth/register', {
    email: 'participant@example.test',
    password: 'synthetic-test-value',
    roles: ['founder'],
    consents: [{ documentCode: 'synthetic-terms', version: 'test-version' }],
  });
  assertNotImplemented(result);
  assert.equal(
    result.payload.error.message,
    'Participant registration persistence is disabled pending approved schema migrations and legal document versions',
  );
});

test('valid login fails closed until the reviewed session migration is enabled', async () => {
  const result = await post('/api/v1/auth/login', {
    email: 'participant@example.test',
    password: 'synthetic-test-value',
  });
  assert.equal(result.response.status, 503);
  assert.equal(result.payload.error.code, 'AUTH_SESSION_SCHEMA_REQUIRED');
  assert.equal(JSON.stringify(result.payload).includes('accessToken'), false);
});

test('logout requires a participant access credential', async () => {
  const result = await post('/api/v1/auth/logout', {});
  assert.equal(result.response.status, 401);
  assert.equal(result.payload.error.code, 'AUTHENTICATION_REQUIRED');
});

test('refresh validates the provisional extension payload', async () => {
  const result = await post('/api/v1/auth/refresh', { refreshToken: 'short' });
  assertValidationError(result, 'refreshToken');
});

test('participant profile endpoint requires authentication', async () => {
  const response = await fetch(`${baseUrl}/api/v1/me/profile`);
  const payload = await response.json();
  assert.equal(response.status, 401);
  assert.equal(payload.error.code, 'AUTHENTICATION_REQUIRED');
  assert.match(payload.meta.requestId, /^req_/);
});

test('photo retrieval, upload and deletion reject anonymous requests', async () => {
  for (const method of ['GET', 'PUT', 'DELETE']) {
    const response = await fetch(`${baseUrl}/api/v1/me/profile/photo`, { method });
    assert.equal(response.status, 401);
  }
});

test('held roles cannot be read without participant authentication', async () => {
  const response = await fetch(`${baseUrl}/api/v1/me/roles?accountId=another-account`);
  assert.equal(response.status, 401);
});

test('enrollment and role switching both require participant authentication', async () => {
  for (const [method, route] of [['POST', 'roles'], ['PUT', 'active-role']]) {
    const response = await fetch(`${baseUrl}/api/v1/me/${route}`, {
      method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ roleCode: 'investor' }),
    });
    assert.equal(response.status, 401);
  }
});

test('registration rejects a missing email', async () => {
  const result = await post('/api/v1/auth/register', {
    password: 'synthetic-test-value',
    roles: ['investor'],
    consents: [{ documentCode: 'synthetic-terms', version: 'test-version' }],
  });
  assertValidationError(result, 'email');
});

test('login rejects an invalid email format', async () => {
  const result = await post('/api/v1/auth/login', {
    email: 'not-an-email',
    password: 'synthetic-test-value',
  });
  assertValidationError(result, 'email');
});

test('login rejects a missing password', async () => {
  const result = await post('/api/v1/auth/login', {
    email: 'participant@example.test',
  });
  assertValidationError(result, 'password');
});

test('registration rejects invalid participant roles', async () => {
  const result = await post('/api/v1/auth/register', {
    email: 'participant@example.test',
    password: 'synthetic-test-value',
    roles: ['viewer'],
    consents: [{ documentCode: 'synthetic-terms', version: 'test-version' }],
  });
  assertValidationError(result, 'roles[0]');
});

for (const prohibitedRole of ['admin', 'deal_manager']) {
  test(`registration rejects prohibited ${prohibitedRole} role`, async () => {
    const result = await post('/api/v1/auth/register', {
      email: 'participant@example.test',
      password: 'synthetic-test-value',
      roles: [prohibitedRole],
      consents: [{ documentCode: 'synthetic-terms', version: 'test-version' }],
    });
    assertValidationError(result, 'roles[0]');
  });
}

test('registration rejects an invalid consent payload', async () => {
  const result = await post('/api/v1/auth/register', {
    email: 'participant@example.test',
    password: 'synthetic-test-value',
    roles: ['professional'],
    consents: [{ documentCode: 'synthetic-terms' }],
  });
  assertValidationError(result, 'consents[0].version');
});

test('registration rejects invalid field types', async () => {
  const result = await post('/api/v1/auth/register', {
    email: 42,
    password: false,
    roles: 'founder',
    consents: {},
  });
  assertValidationError(result, 'email');
  assert.ok(result.payload.error.fields.some((item) => item.field === 'password'));
  assert.ok(result.payload.error.fields.some((item) => item.field === 'roles'));
  assert.ok(result.payload.error.fields.some((item) => item.field === 'consents'));
});

test('auth boundary never loads the database module', async () => {
  await post('/api/v1/auth/register', {
    email: 'participant@example.test',
    password: 'synthetic-test-value',
    roles: ['founder'],
    consents: [{ documentCode: 'synthetic-terms', version: 'test-version' }],
  });

  const databasePath = require.resolve('../src/config/database');
  assert.equal(require.cache[databasePath], undefined);
});

test('login route throttles normalized email despite spoofed forwarding headers', async () => {
  for (let i = 0; i < 6; i += 1) {
    const result = await post('/api/v1/auth/login', {
      email: i % 2 ? ' THROTTLE@example.test ' : 'throttle@example.test',
      password: 'synthetic-test-value',
    }, { 'X-Forwarded-For': `192.0.2.${i + 1}`, Forwarded: `for=192.0.2.${i + 1}` });
    assert.equal(result.response.status, i < 5 ? 503 : 429);
    if (i < 5) continue;
    assert.deepEqual(result.payload.error, {
      code: 'RATE_LIMITED', message: 'Too many sign-in attempts. Try again later.', fields: [],
    });
    const retry = Number(result.response.headers.get('Retry-After'));
    assert.ok(retry >= 1 && retry <= 60);
    assert.equal(result.response.headers.get('Cache-Control'), 'no-store');
  }
  assert.equal((await post('/api/v1/auth/refresh', {})).response.status, 400);
});

test('login limiter enforces the IP-wide cap and expires without extending the window', () => {
  const { createLoginRateLimit } = require('../src/modules/auth/login-rate-limit');
  let time = 0;
  const limit = createLoginRateLimit(() => time);
  function attempt(email, remoteAddress = '::ffff:192.0.2.1') {
    const headers = {};
    let status;
    limit({ body: { email }, socket: { remoteAddress } }, {
      setHeader: (name, value) => { headers[name] = value; },
    }, (error) => { status = error?.status ?? 200; });
    return { status, retry: headers['Retry-After'] };
  }
  for (let i = 0; i < 30; i += 1) {
    assert.equal(attempt(`user${i}@example.test`).status, 200);
  }
  assert.deepEqual(attempt('other@example.test', '192.0.2.1'), { status: 429, retry: '60' });
  assert.equal(attempt('other@example.test', '192.0.2.2').status, 200);
  time = 59_999;
  assert.deepEqual(attempt('other@example.test'), { status: 429, retry: '1' });
  time = 60_000;
  assert.equal(attempt('other@example.test').status, 200);
});
test('authenticated password change rolls back when revocation fails', async () => {
  const { createPasswordChange } = require('../src/modules/auth/password-change');
  const failure = new Error('Synthetic revocation failure');
  const sequence = [];
  const handler = createPasswordChange({
    hasher: { verify: async () => true, hash: async () => 'fixture-hash' },
    getPool: () => ({ getConnection: async () => ({
      beginTransaction: async () => sequence.push('begin'),
      execute: async (sql) => {
        if (sql.startsWith('SELECT password_hash')) return [[{ status: 'active', password_hash: 'old-hash' }]];
        if (sql.startsWith('SELECT id FROM auth_sessions')) return [[{ id: 1 }]];
        if (sql.startsWith('SELECT version')) return [[]];
        if (sql.startsWith('UPDATE accounts')) { sequence.push('update'); return [[]]; }
        throw failure;
      },
      rollback: async () => sequence.push('rollback'),
      commit: async () => sequence.push('commit'),
      release: () => sequence.push('release'),
    }) }),
  });
  const req = { auth: { sessionId: 'test-session', participant: { account_db_id: 1 } }, body: {
    currentPassword: 'old-fixture', newPassword: 'NewFixture123', confirmPassword: 'NewFixture123',
  } };
  await handler(req, { setHeader() {}, status() { assert.fail('No success response on rollback'); } }, (error) => assert.equal(error, failure));
  assert.deepEqual(sequence, ['begin', 'update', 'rollback', 'release']);
});
