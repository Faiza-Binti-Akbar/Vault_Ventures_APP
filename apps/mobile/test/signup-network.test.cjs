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
const { registerParticipant } = api.exports;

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
