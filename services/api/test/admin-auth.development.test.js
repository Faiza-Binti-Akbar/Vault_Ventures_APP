const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { randomBytes } = require('node:crypto');
const test = require('node:test');
const express = require('express');
const { errorHandler } = require('../src/middleware/error-handler');
const { createDevelopmentAdminAuth } = require('../src/modules/admin-auth/admin-auth.development');
const { codeAtStep, createDevelopmentTotp } = require('../src/modules/admin-auth/admin-auth.development.totp');
const { createInjectedVerificationRouter } = require('../src/modules/admin-verification-queue/admin-verification-queue.injected.routes');
const { createMemoryVerificationStore } = require('../src/modules/admin-verification-queue/admin-verification-queue.memory');

const email = 'synthetic-admin@example.test';
const origin = 'http://127.0.0.1:5173';
const prefix = '/api/dev/admin-auth';

function decodeKey(key) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const bits = [...key].map((char) => alphabet.indexOf(char).toString(2).padStart(5, '0')).join('');
  return Buffer.from(bits.match(/.{8}/g).map((byte) => Number.parseInt(byte, 2)));
}

async function setup(t) {
  let now = Date.UTC(2026, 10, 28);
  const password = randomBytes(24).toString('base64url');
  const audit = [];
  const delays = [];
  const clock = { now: () => new Date(now) };
  const auth = await createDevelopmentAdminAuth({
    email, password, clock,
    delay: { async wait(ms) { delays.push(ms); } },
    auditRepository: { async record(event) { audit.push(event); } },
  });
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => { req.requestId = 'req_fixture'; next(); });
  app.use(prefix, auth.router);
  app.use('/queue', createInjectedVerificationRouter({
    ...createMemoryVerificationStore([]),
    session: auth.verificationSession, cursorKey: randomBytes(32), clock,
  }));
  app.use(errorHandler);
  const server = await new Promise((resolve) => {
    const listener = app.listen(0, '127.0.0.1', () => resolve(listener));
  });
  t.after(() => new Promise((resolve) => server.close(resolve)));

  function browser() {
    const jar = new Map();
    async function request(path, body, options = {}) {
      const response = await fetch('http://127.0.0.1:' + server.address().port + path, {
        method: body ? 'POST' : 'GET',
        headers: {
          Cookie: [...jar.entries()].map(([name, value]) => name + '=' + value).join('; '),
          Origin: options.origin ?? origin,
          'x-verification-development': options.proxy ?? 'local-preview',
          ...(body && { 'Content-Type': 'application/json' }),
        },
        body: body && JSON.stringify(body),
      });
      for (const header of response.headers.getSetCookie()) {
        const [pair] = header.split(';');
        const [name, value] = pair.split('=');
        if (value) jar.set(name, value);
        else jar.delete(name);
      }
      return { status: response.status, headers: response.headers, ...(await response.json()) };
    }
    return {
      request, jar,
      auth: (path, body, options) => request(prefix + path, body, options),
      login: (options) => request(prefix + '/login', { email, password }, options),
    };
  }

  async function enroll(client) {
    const start = await client.auth('/enrollment/start', {});
    assert.equal(start.status, 200);
    const key = start.data.setupKey;
    const confirmed = await client.auth('/enrollment/confirm', { totpCode: totp(key) });
    assert.equal(confirmed.status, 200);
    assert.equal(confirmed.data.recoveryCodes.length, 10);
    return { key, confirmed };
  }
  const totp = (key) => codeAtStep(decodeKey(key), Math.floor(now / 30000));

  return { browser, enroll, totp, advance(ms) { now += ms; }, audit, delays };
}

test('development TOTP uses the standard truncation vector and authenticates its ciphertext', () => {
  assert.equal(codeAtStep(Buffer.from('12345678901234567890'), 0), '755224');
  const { generate, secretCipher } = createDevelopmentTotp();
  const { setupKey, encrypted } = generate();
  assert.deepEqual(secretCipher.decrypt(encrypted), decodeKey(setupKey));
  const modified = Buffer.from(encrypted, 'base64url');
  modified[28] ^= 1;
  assert.throws(() => secretCipher.decrypt(modified.toString('base64url')));
});

test('production rejects construction of the development authentication adapter', () => {
  const source = `
    const assert = require('node:assert/strict');
    const { createDevelopmentAdminAuth } = require(process.argv[1]);
    assert.rejects(createDevelopmentAdminAuth({}), /cannot run in production/).catch((error) => {
      console.error(error.message);
      process.exitCode = 1;
    });
  `;
  execFileSync(process.execPath, ['-e', source, require.resolve('../src/modules/admin-auth/admin-auth.development')], {
    env: { ...process.env, NODE_ENV: 'production' },
  });
});

test('password, enrollment, MFA replay prevention, queue authorization and logout', async (t) => {
  const { browser, enroll, advance, totp } = await setup(t);
  const client = browser();
  assert.equal((await client.request('/queue')).status, 401);
  assert.equal((await client.login({ origin: 'http://localhost:5173' })).status, 403);
  assert.equal((await client.login({ proxy: 'missing' })).status, 401);
  assert.equal((await client.login()).data.stage, 'enroll');
  assert.equal((await client.request('/queue')).status, 401);

  const { key, confirmed } = await enroll(client);
  assert.match(confirmed.headers.getSetCookie().join(' '), /HttpOnly.*SameSite=Strict/);
  assert.equal(confirmed.headers.get('cache-control'), 'no-store');
  assert.equal((await client.auth('/session')).data.recoveryCodes, undefined);
  assert.equal((await client.request('/queue')).status, 200);
  const replay = browser();
  for (const [name, value] of client.jar) replay.jar.set(name, value);
  assert.equal((await client.auth('/logout', {})).status, 200);
  assert.equal((await replay.request('/queue')).status, 401);

  assert.equal((await client.login()).data.stage, 'mfa');
  assert.equal((await client.auth('/mfa/verify', { totpCode: totp(key) })).status, 401);
  advance(30000);
  assert.equal((await client.auth('/mfa/verify', { totpCode: totp(key) })).status, 200);
  assert.equal((await client.request('/queue')).status, 200);
});

test('recovery and regeneration are single-use and recovery revokes prior sessions until re-enrollment', async (t) => {
  const { browser, enroll, totp, advance, audit } = await setup(t);
  const signedIn = browser();
  await signedIn.login();
  const { key, confirmed } = await enroll(signedIn);
  const initialCodes = confirmed.data.recoveryCodes;
  advance(30000);
  const regeneration = await signedIn.auth('/recovery/regenerate', { totpCode: totp(key) });
  assert.equal(regeneration.status, 200);
  const codes = regeneration.data.recoveryCodes;
  assert.equal(new Set(codes).size, 10);
  assert.equal((await signedIn.auth('/recovery/regenerate', { totpCode: totp(key) })).status, 401);

  const recovering = browser();
  await recovering.login();
  assert.equal((await recovering.auth('/recovery/consume', { code: initialCodes[0] })).status, 401);
  const attempts = await Promise.all([
    recovering.auth('/recovery/consume', { code: codes[0] }),
    recovering.auth('/recovery/consume', { code: codes[0] }),
  ]);
  assert.deepEqual(attempts.map(({ status }) => status).sort(), [200, 401]);
  assert.equal((await signedIn.request('/queue')).status, 401);
  assert.equal((await recovering.request('/queue')).status, 401);
  await enroll(recovering);
  assert.equal((await recovering.request('/queue')).status, 200);

  const another = browser();
  await another.login();
  assert.equal((await another.auth('/recovery/consume', { code: codes[0] })).status, 401);
  assert.equal(audit.filter(({ event }) => event === 'admin.auth.recovery_code.consumed').length, 1);
  assert.equal(JSON.stringify(audit).includes(codes[0]), false);
});

test('idle and absolute expiry are enforced by the server', async (t) => {
  const { browser, enroll, totp, advance } = await setup(t);
  const client = browser();
  await client.login();
  const { key } = await enroll(client);
  advance(15 * 60 * 1000);
  assert.equal((await client.request('/queue')).status, 401);

  await client.login();
  assert.equal((await client.auth('/mfa/verify', { totpCode: totp(key) })).status, 200);
  for (let i = 0; i < 39; i++) {
    advance(12 * 60 * 1000);
    assert.equal((await client.auth('/session')).status, 200);
  }
  advance(12 * 60 * 1000);
  assert.equal((await client.auth('/session')).status, 401);
});

test('account progressive delay and IP threshold are exercised through login', async (t) => {
  const { browser, delays, advance } = await setup(t);
  const client = browser();
  const failed = () => client.auth('/login', { email, password: randomBytes(16).toString('hex') });
  for (let i = 0; i < 9; i++) assert.equal((await failed()).status, 401);
  assert.deepEqual(delays, [50, 100, 150, 200]);
  assert.equal((await failed()).status, 429);
  assert.equal((await client.login()).status, 429);
  advance(5 * 60 * 1000);
  assert.equal((await client.login()).status, 200);
});
