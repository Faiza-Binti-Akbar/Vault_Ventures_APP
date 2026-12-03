const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const { test } = require('node:test');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const ts = require('typescript');
const { outputText } = ts.transpileModule(readFileSync(join(__dirname, '../src/services/authApi.ts'), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS },
});
const api = { exports: {} };
new Function('module', 'exports', outputText)(api, api.exports);
const { registerParticipant, loginParticipant, requestPasswordRecovery, RegistrationApiError } = api.exports;

test('email OTP confirmation honors Retry-After and preserves leading zeroes', async (t) => {
  const savedUrl = process.env.EXPO_PUBLIC_API_BASE_URL;
  process.env.EXPO_PUBLIC_API_BASE_URL = 'http://localhost:5000';
  t.after(() => {
    if (savedUrl === undefined) delete process.env.EXPO_PUBLIC_API_BASE_URL;
    else process.env.EXPO_PUBLIC_API_BASE_URL = savedUrl;
  });
  const authenticatedFetch = t.mock.fn(async (url, init) => {
    assert.equal(url, 'http://localhost:5000/api/v1/auth/email-verifications');
    assert.equal(init.method, 'POST');
    assert.deepEqual(JSON.parse(init.body), { code: '012345' });
    return new Response(null, { status: 429, headers: { 'Retry-After': '43' } });
  });
  assert.deepEqual(await api.exports.submitEmailVerification(authenticatedFetch, '012345'), { retryAfter: 43 });
  assert.equal(authenticatedFetch.mock.callCount(), 1);
});

test('login exposes HTTP 429 to the Sign In screen without automatic retry', async (t) => {
  const savedUrl = process.env.EXPO_PUBLIC_API_BASE_URL;
  process.env.EXPO_PUBLIC_API_BASE_URL = 'http://localhost:5000';
  t.after(() => {
    if (savedUrl === undefined) delete process.env.EXPO_PUBLIC_API_BASE_URL;
    else process.env.EXPO_PUBLIC_API_BASE_URL = savedUrl;
  });
  const transport = t.mock.method(globalThis, 'fetch', async () => new Response(
    JSON.stringify({ error: { code: 'RATE_LIMITED', message: 'Too many sign-in attempts. Try again later.' } }),
    { status: 429, headers: { 'Retry-After': '60' } },
  ));
  await assert.rejects(loginParticipant('fixture@example.invalid', 'synthetic-password'), (error) =>
    error instanceof RegistrationApiError && error.status === 429 && error.code === 'RATE_LIMITED');
  assert.equal(transport.mock.callCount(), 1);
});

test('password recovery normalizes email and exposes the neutral request response', async (t) => {
  const savedUrl = process.env.EXPO_PUBLIC_API_BASE_URL;
  process.env.EXPO_PUBLIC_API_BASE_URL = 'http://localhost:5000';
  t.after(() => {
    if (savedUrl === undefined) delete process.env.EXPO_PUBLIC_API_BASE_URL;
    else process.env.EXPO_PUBLIC_API_BASE_URL = savedUrl;
  });
  const transport = t.mock.method(globalThis, 'fetch', async (url, init) => {
    assert.equal(url, 'http://localhost:5000/api/v1/auth/password-reset-requests');
    assert.equal(init.method, 'POST');
    assert.deepEqual(JSON.parse(init.body), { email: 'participant@example.test' });
    return new Response(JSON.stringify({ data: { expiresIn: 600, resendAfter: 60 } }), { status: 202 });
  });
  assert.deepEqual(await requestPasswordRecovery(' Participant@Example.Test '), { expiresIn: 600, resendAfter: 60 });
  assert.equal(transport.mock.callCount(), 1);
});

test('signup reports a failed connection and allows a later retry without altering the submission', async (t) => {
  const input = {
    role: 'founder',
    email: 'signup-fixture@example.invalid',
    password: 'Fixture9' + randomBytes(12).toString('hex'),
    details: { name: 'Test fixture', industry: 'fixture' },
    consents: [{ documentCode: 'DEMO_TERMS', version: '0.1-demo' }],
  };
  const savedUrl = process.env.EXPO_PUBLIC_API_BASE_URL;
  process.env.EXPO_PUBLIC_API_BASE_URL = 'http://localhost:5000';
  t.after(() => {
    if (savedUrl === undefined) delete process.env.EXPO_PUBLIC_API_BASE_URL;
    else process.env.EXPO_PUBLIC_API_BASE_URL = savedUrl;
  });
  const transport = t.mock.method(globalThis, 'fetch', async () => { throw new TypeError('offline'); });
  await assert.rejects(registerParticipant(input), /Cannot reach the registration service/);
  transport.mock.mockImplementation(async () => new Response(JSON.stringify({ data: { accountId: 'fixture' } }), { status: 201 }));
  assert.equal((await registerParticipant(input)).accountId, 'fixture');
  assert.equal(transport.mock.calls[0].arguments[1].body, transport.mock.calls[1].arguments[1].body);
  assert.equal(transport.mock.calls[1].arguments[0], 'http://localhost:5000/api/v1/auth/register');
});
