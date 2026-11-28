const assert = require('node:assert/strict');
const { after, before, test } = require('node:test');

const express = require('express');

const { errorHandler } = require('../src/middleware/error-handler');
const {
  assertAdminAuthDependencies,
  DEPENDENCY_METHODS,
} = require('../src/modules/admin-auth/admin-auth.dependencies');
const { createAdminAuthRouter } = require('../src/modules/admin-auth/admin-auth.routes');
require('./admin-auth.domain.test');

function createFakeDependencies() {
  const calls = [];
  const fakeMethod = (name) => async (...args) => {
    calls.push({ name, args });
    return undefined;
  };

  return {
    calls,
    dependencies: {
      adminAccountRepository: {
        findByEmail: fakeMethod('findByEmail'),
      },
      totpService: {
        startEnrollment: fakeMethod('startEnrollment'),
        confirmEnrollment: fakeMethod('confirmEnrollment'),
        verifyCode: fakeMethod('verifyCode'),
      },
      sessionService: {
        createSession: fakeMethod('createSession'),
        validateSession: fakeMethod('validateSession'),
        revokeSession: fakeMethod('revokeSession'),
      },
      logoutService: {
        logout: fakeMethod('logout'),
      },
    },
  };
}

function createTestApp(dependencies) {
  const app = express();
  let requestNumber = 0;

  app.use((req, res, next) => {
    req.requestId = `req_admin_test_${++requestNumber}`;
    res.setHeader('X-Request-ID', req.requestId);
    next();
  });
  app.use(express.json({ limit: '32kb' }));
  app.use('/api/v1/admin/auth', createAdminAuthRouter({ dependencies }));
  app.use(errorHandler);

  return app;
}

let server;
let baseUrl;
let fakes;

before(async () => {
  fakes = createFakeDependencies();
  const app = createTestApp(fakes.dependencies);
  await new Promise((resolve) => {
    server = app.listen(0, '127.0.0.1', resolve);
  });
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  if (server) {
    await new Promise((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
  }
});

async function send(path, { method = 'GET', body, rawBody, contentType } = {}) {
  const headers = {};
  let requestBody = rawBody;

  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    requestBody = JSON.stringify(body);
  } else if (contentType) {
    headers['Content-Type'] = contentType;
  }

  const response = await fetch(`${baseUrl}/api/v1/admin/auth${path}`, {
    method,
    headers,
    body: requestBody,
  });

  let payload;
  try {
    payload = await response.json();
  } catch {
    payload = undefined;
  }
  return { response, payload };
}

function assertValidationError(result, field) {
  assert.equal(result.response.status, 400);
  assert.equal(result.payload.error.code, 'VALIDATION_FAILED');
  assert.ok(result.payload.error.fields.some((item) => item.field === field));
  assert.equal(result.payload.meta.requestId, result.response.headers.get('x-request-id'));
}

function assertDisabled(result) {
  assert.equal(result.response.status, 503);
  assert.equal(result.payload.error.code, 'FEATURE_NOT_ENABLED');
  assert.equal(result.payload.error.message, 'Admin authentication is not enabled');
  assert.deepEqual(result.payload.error.fields, []);
  assert.equal('data' in result.payload, false);
  assert.equal(result.payload.meta.requestId, result.response.headers.get('x-request-id'));
}

test('dependency interfaces reject missing adapters', () => {
  assert.throws(
    () => assertAdminAuthDependencies({}),
    (error) => error instanceof TypeError && error.message.includes('adminAccountRepository.findByEmail'),
  );
  assert.deepEqual(Object.keys(DEPENDENCY_METHODS), [
    'adminAccountRepository',
    'totpService',
    'sessionService',
    'logoutService',
  ]);
});

test('all seven valid routes fail closed without invoking injected dependencies', async () => {
  const requests = [
    {
      method: 'POST',
      path: '/login',
      body: { email: 'admin@example.test', password: 'synthetic-test-input' },
    },
    { method: 'POST', path: '/mfa/enrollment/start' },
    {
      method: 'POST',
      path: '/mfa/enrollment/confirm',
      body: { totpCode: '123456' },
    },
    { method: 'POST', path: '/mfa/verify', body: { totpCode: '123456' } },
    { method: 'POST', path: '/refresh' },
    { method: 'GET', path: '/session' },
    { method: 'POST', path: '/logout' },
  ];

  for (const request of requests) {
    const result = await send(request.path, request);
    assertDisabled(result);
  }

  assert.deepEqual(fakes.calls, []);
});

test('login strictly validates object fields, email and password', async (t) => {
  const cases = [
    { name: 'requires JSON object', options: {}, field: 'body' },
    {
      name: 'rejects malformed email',
      options: { body: { email: 'not-an-email', password: 'synthetic-test-input' } },
      field: 'email',
    },
    {
      name: 'rejects missing password',
      options: { body: { email: 'admin@example.test' } },
      field: 'password',
    },
    {
      name: 'rejects unknown fields',
      options: {
        body: {
          email: 'admin@example.test',
          password: 'synthetic-test-input',
          extra: true,
        },
      },
      field: 'extra',
    },
    {
      name: 'rejects overlong password',
      options: {
        body: { email: 'admin@example.test', password: 'x'.repeat(1025) },
      },
      field: 'password',
    },
  ];

  for (const item of cases) {
    await t.test(item.name, async () => {
      assertValidationError(await send('/login', { method: 'POST', ...item.options }), item.field);
    });
  }
});

test('MFA routes require a six-digit ASCII TOTP field and reject extras', async (t) => {
  for (const path of ['/mfa/enrollment/confirm', '/mfa/verify']) {
    await t.test(`${path} rejects an invalid code`, async () => {
      assertValidationError(
        await send(path, { method: 'POST', body: { totpCode: '12a456' } }),
        'totpCode',
      );
    });

    await t.test(`${path} rejects unknown fields`, async () => {
      assertValidationError(
        await send(path, {
          method: 'POST',
          body: { totpCode: '123456', extra: true },
        }),
        'extra',
      );
    });
  }
});

test('bodyless foundation routes reject fields and all routes reject query parameters', async (t) => {
  const cases = [
    {
      name: 'enrollment start rejects body fields',
      path: '/mfa/enrollment/start',
      method: 'POST',
      body: { challengeId: 'not-accepted' },
      field: 'body',
    },
    {
      name: 'refresh rejects body fields',
      path: '/refresh',
      method: 'POST',
      body: { refreshToken: 'not-accepted' },
      field: 'body',
    },
    {
      name: 'logout rejects body fields',
      path: '/logout',
      method: 'POST',
      body: { token: 'not-accepted' },
      field: 'body',
    },
    {
      name: 'session rejects query parameters',
      path: '/session?unexpected=true',
      method: 'GET',
      field: 'query.unexpected',
    },
    {
      name: 'login rejects query parameters',
      path: '/login?unexpected=true',
      method: 'POST',
      body: { email: 'admin@example.test', password: 'synthetic-test-input' },
      field: 'query.unexpected',
    },
  ];

  for (const item of cases) {
    await t.test(item.name, async () => {
      assertValidationError(
        await send(item.path, {
          method: item.method,
          body: item.body,
        }),
        item.field,
      );
    });
  }
});

test('malformed JSON uses the standard validation error envelope', async () => {
  const result = await send('/login', {
    method: 'POST',
    rawBody: '{',
    contentType: 'application/json',
  });
  assertValidationError(result, 'body');
});
