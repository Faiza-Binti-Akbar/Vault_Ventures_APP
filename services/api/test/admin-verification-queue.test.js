const assert = require('node:assert/strict');
const { after, before, test } = require('node:test');

const express = require('express');

const app = require('../src/app');
const { errorHandler } = require('../src/middleware/error-handler');
const {
  assertAdminVerificationQueueRepository,
  REPOSITORY_METHODS,
} = require('../src/modules/admin-verification-queue/admin-verification-queue.dependencies');
const {
  createAdminVerificationQueueRouter,
} = require('../src/modules/admin-verification-queue/admin-verification-queue.routes');

function createFakeRepository() {
  const calls = [];
  const fakeMethod = (name) => async (...args) => {
    calls.push({ name, args });
    return { data: 'synthetic-only' };
  };

  return {
    calls,
    repository: {
      listRequests: fakeMethod('listRequests'),
      getRequest: fakeMethod('getRequest'),
      recordDecision: fakeMethod('recordDecision'),
    },
  };
}

function createTestApp({ repository, service } = {}) {
  const app = express();
  let requestNumber = 0;

  app.use((req, res, next) => {
    req.requestId = `req_admin_verification_test_${++requestNumber}`;
    res.setHeader('X-Request-ID', req.requestId);
    next();
  });
  app.use(express.json({ limit: '32kb' }));
  app.use(
    '/api/v1/admin/verification-requests',
    createAdminVerificationQueueRouter({ repository, service }),
  );
  app.use(errorHandler);

  return app;
}

async function withServer(testApp, run) {
  const testServer = testApp.listen(0, '127.0.0.1');
  await new Promise((resolve) => testServer.once('listening', resolve));

  try {
    return await run(`http://127.0.0.1:${testServer.address().port}`);
  } finally {
    await new Promise((resolve, reject) => {
      testServer.close((error) => (error ? reject(error) : resolve()));
    });
  }
}

let server;
let baseUrl;
let fakes;

before(async () => {
  fakes = createFakeRepository();
  const app = createTestApp({ repository: fakes.repository });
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

  const response = await fetch(`${baseUrl}/api/v1/admin/verification-requests${path}`, {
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
  if (field) {
    assert.ok(result.payload.error.fields.some((item) => item.field === field));
  }
  assert.equal(
    result.payload.meta.requestId,
    result.response.headers.get('x-request-id'),
  );
}

function assertDisabled(result) {
  assert.equal(result.response.status, 503);
  assert.equal(result.payload.error.code, 'FEATURE_NOT_ENABLED');
  assert.equal(result.payload.error.message, 'Admin verification queue is not enabled');
  assert.deepEqual(result.payload.error.fields, []);
  assert.equal('data' in result.payload, false);
  assert.equal(result.payload.meta.requestId, result.response.headers.get('x-request-id'));
}

test('repository interface rejects missing future adapters', () => {
  assert.throws(
    () => assertAdminVerificationQueueRepository({}),
    (error) => error instanceof TypeError && error.message.includes('listRequests'),
  );
  assert.deepEqual(REPOSITORY_METHODS, ['listRequests', 'getRequest', 'recordDecision']);
});

test('the three valid routes fail closed without invoking repository dependencies', async () => {
  const requests = [
    {
      method: 'GET',
      path: '/?cursor=opaque&limit=2&status=pending&submittedFrom=2026-11-20T00%3A00%3A00Z',
    },
    { method: 'GET', path: '/request_demo_01' },
    {
      method: 'POST',
      path: '/request_demo_01/decision',
      body: {
        decision: 'unresolved-enum',
        reason: 'Synthetic required reason',
        expectedVersion: 'opaque-version',
      },
    },
  ];

  for (const request of requests) {
    assertDisabled(await send(request.path, request));
  }

  assert.deepEqual(fakes.calls, []);
});

test('a service result is never returned as queue data', async () => {
  const service = {
    listRequests: async () => ({ records: [{ requestId: 'must-not-leak' }] }),
    getRequest: async () => ({ requestId: 'must-not-leak' }),
    decideRequest: async () => ({ status: 'approved' }),
  };
  const app = createTestApp({ service });
  const result = await withServer(app, async (url) => {
    const response = await fetch(`${url}/api/v1/admin/verification-requests/`);
    return { response, payload: await response.json() };
  });

  assert.equal(result.response.status, 503);
  assert.equal(result.payload.error.code, 'FEATURE_NOT_ENABLED');
  assert.equal(JSON.stringify(result.payload).includes('must-not-leak'), false);
});

test('production app mounts the verification foundation under the Admin prefix', async () => {
  const result = await withServer(app, async (url) => {
    const response = await fetch(`${url}/api/v1/admin/verification-requests`);
    return { response, payload: await response.json() };
  });

  assertDisabled(result);
});

test('listing rejects unknown, repeated and structurally invalid query values', async (t) => {
  const cases = [
    { name: 'unknown field', path: '/?unexpected=x', field: 'query.unexpected' },
    { name: 'sort enum is not enabled', path: '/?sort=oldest', field: 'query.sort' },
    { name: 'repeated scalar', path: '/?status=pending&status=approved', field: 'query.status' },
    { name: 'invalid integer', path: '/?limit=1.5', field: 'query.limit' },
    { name: 'non-positive integer', path: '/?limit=0', field: 'query.limit' },
    { name: 'invalid timestamp', path: '/?submittedFrom=not-a-date', field: 'query.submittedFrom' },
    { name: 'invalid calendar date', path: '/?submittedTo=2026-02-30T00%3A00%3A00Z', field: 'query.submittedTo' },
  ];

  for (const item of cases) {
    await t.test(item.name, async () => {
      assertValidationError(await send(item.path), item.field);
    });
  }
});

test('request details reject query parameters', async () => {
  assertValidationError(
    await send('/request_demo_01?unexpected=true'),
    'query.unexpected',
  );
});

test('decision foundation validates only the approved structural fields', async (t) => {
  const cases = [
    {
      name: 'requires JSON',
      options: { method: 'POST' },
      field: 'body',
    },
    {
      name: 'rejects unknown body fields',
      options: {
        method: 'POST',
        body: { decision: 'unresolved-enum', reason: 'Synthetic reason', extra: true },
      },
      field: 'extra',
    },
    {
      name: 'requires a non-blank reason',
      options: {
        method: 'POST',
        body: { decision: 'unresolved-enum', reason: '   ' },
      },
      field: 'reason',
    },
    {
      name: 'requires decision string structure',
      options: {
        method: 'POST',
        body: { decision: 1, reason: 'Synthetic reason' },
      },
      field: 'decision',
    },
    {
      name: 'validates optional version structure',
      options: {
        method: 'POST',
        body: {
          decision: 'unresolved-enum',
          reason: 'Synthetic reason',
          expectedVersion: 1,
        },
      },
      field: 'expectedVersion',
    },
    {
      name: 'rejects query parameters',
      options: {
        method: 'POST',
        path: '/request_demo_01/decision?unexpected=true',
        body: { decision: 'unresolved-enum', reason: 'Synthetic reason' },
      },
      field: 'query.unexpected',
    },
  ];

  for (const item of cases) {
    await t.test(item.name, async () => {
      const path = item.options.path || '/request_demo_01/decision';
      assertValidationError(
        await send(path, item.options),
        item.field,
      );
    });
  }
});

test('malformed JSON uses the standard validation error envelope', async () => {
  const result = await send('/request_demo_01/decision', {
    method: 'POST',
    rawBody: '{',
    contentType: 'application/json',
  });
  assertValidationError(result, 'body');
});

test('mounted Admin decision route requires a reason and stays disabled for approve and reject', async () => {
  await withServer(app, async (url) => {
    const route = `${url}/api/v1/admin/verification-requests/request_demo_01/decision`;
    for (const decision of ['approve', 'reject']) {
      const submit = async (body) => {
        const response = await fetch(route, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        });
        return { response, payload: await response.json() };
      };

      assertValidationError(await submit({ decision }), 'reason');
      assertDisabled(await submit({ decision, reason: 'Synthetic review reason' }));
    }
  });
});

test('unexpected service errors are sanitized into the common 500 envelope', async () => {
  const service = {
    listRequests: async () => {
      throw new Error('sensitive internal details');
    },
    getRequest: async () => undefined,
    decideRequest: async () => undefined,
  };
  const app = createTestApp({ service });
  const result = await withServer(app, async (url) => {
    const response = await fetch(`${url}/api/v1/admin/verification-requests`);
    const payload = await response.json();
    return { response, payload };
  });

  assert.equal(result.response.status, 500);
  assert.equal(result.payload.error.code, 'INTERNAL_ERROR');
  assert.equal(result.payload.error.message, 'Request cannot be completed');
  assert.equal(JSON.stringify(result.payload).includes('sensitive internal details'), false);
  assert.equal(
    result.payload.meta.requestId,
    result.response.headers.get('x-request-id'),
  );
});
