const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const ts = require('typescript');
const { isRejectedSession, readStoredSession, restoreValidatedSession } = require('../src/auth/sessionRecovery.ts');

const saved = { accessToken: 'access', refreshToken: 'refresh', account: { accountId: 'owner' } };

test('web preview keeps credentials in page memory and a new page starts signed out', async () => {
  const modulePath = path.join(__dirname, '../src/auth/sessionStorage.web.ts');
  const loadWebStoragePage = () => {
    const source = fs.readFileSync(modulePath, 'utf8');
    const { outputText } = ts.transpileModule(source, {
      compilerOptions: { module: ts.ModuleKind.CommonJS },
    });
    const loaded = { exports: {} };
    new Function('require', 'module', 'exports', outputText)(require, loaded, loaded.exports);
    return loaded.exports;
  };
  const storage = loadWebStoragePage();
  assert.equal(await storage.loadSession(), null);
  await storage.saveSession(saved);
  assert.deepEqual(JSON.parse(await storage.loadSession()), saved);
  await storage.clearSession();
  assert.equal(await storage.loadSession(), null);
  await storage.saveSession(saved);
  assert.equal(await loadWebStoragePage().loadSession(), null);
});

test('restore preserves the saved session on network, throttling and server failures', async () => {
  for (const error of [new Error('offline'), { status: 429 }, { status: 503 }]) {
    await assert.rejects(restoreValidatedSession(
      saved,
      async () => { throw error; },
      async () => assert.fail('Transient lookup must not rotate credentials'),
      async () => assert.fail('Transient lookup must not replace credentials'),
    ), (received) => received === error);
    assert.equal(isRejectedSession(error), false);
  }
});

test('expired access rotates once, while a temporarily unavailable refresh remains recoverable', async () => {
  const renewed = { ...saved, accessToken: 'new-access', refreshToken: 'new-refresh' };
  for (const status of [401, 419]) {
    const lookup = async () => { throw { status }; };
    let writes = 0;
    const persist = async (session) => { assert.equal(session, renewed); writes += 1; };
    await assert.rejects(restoreValidatedSession(saved, lookup, async () => { throw { status: 503 }; }, persist),
      (error) => !isRejectedSession(error));
    assert.equal(writes, 0);
    assert.equal(await restoreValidatedSession(saved, lookup, async (token) => {
      assert.equal(token, saved.refreshToken);
      return renewed;
    }, persist), renewed);
    assert.equal(writes, 1);
  }
});

test('definitive rejection differs from ordinary authorization errors and malformed storage is rejected', async () => {
  for (const error of [{ status: 401 }, { status: 419 }, { status: 423 }, { status: 403, code: 'ACCOUNT_SUSPENDED' }]) {
    assert.equal(isRejectedSession(error), true);
  }
  assert.equal(isRejectedSession({ status: 403, code: 'ROLE_NOT_ENROLLED' }), false);
  for (const value of ['{', 'null', '{}', '{"accessToken":"","refreshToken":"r"}']) {
    assert.equal(readStoredSession(value), undefined);
  }
  assert.deepEqual(readStoredSession(JSON.stringify(saved)), saved);
});

test('root layout does not mount protected screens until validated and removes access on logout', async () => {
  let state;
  let retries = 0;
  const jsx = (type, props) => ({ type, props });
  const Stack = Object.assign(() => {}, { Screen: 'screen', Protected: 'protected' });
  const mocks = {
    'react/jsx-runtime': { jsx, jsxs: jsx },
    'expo-router': { Stack },
    'expo-status-bar': { StatusBar: 'status-bar' },
    'react-native': { ActivityIndicator: 'spinner' },
    '../theme': { colors: {} },
    '../auth/AuthContext': { AuthProvider: 'provider', useAuth: () => state },
    '../components/AuthShell': { AuthShell: 'shell' },
    '../components/Button': { Button: 'button' },
  };
  const source = fs.readFileSync(path.join(__dirname, '../src/app/_layout.tsx'), 'utf8');
  const { outputText } = ts.transpileModule(source, { compilerOptions: {
    module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX,
  } });
  const loaded = { exports: {} };
  new Function('require', 'module', 'exports', outputText)((name) => mocks[name], loaded, loaded.exports);
  const render = () => loaded.exports.default().props.children[1].type();
  state = { restoring: true, account: saved.account };
  assert.equal(render().type, 'shell');
  state = { recoveryRequired: true, account: saved.account, retrySession: async () => { retries += 1; } };
  const recovery = render();
  assert.equal(recovery.type, 'shell');
  recovery.props.children.props.onPress();
  assert.equal(retries, 1);
  state = { logoutStorageError: true, account: saved.account, signOut: async () => { retries += 1; } };
  const failedLogout = render();
  assert.equal(failedLogout.type, 'shell');
  failedLogout.props.children.props.onPress();
  assert.equal(retries, 2);
  state = { account: saved.account };
  const allowed = render();
  assert.equal(allowed.props.children[1].props.guard, true);
  assert.deepEqual(allowed.props.children[1].props.children.map((screen) => screen.props.name),
    ['home', 'profile', 'edit-profile', 'settings', 'change-password', 'verify-email', 'identity-verification']);
  state = {};
  const signedOut = render();
  assert.equal(signedOut.props.children[1].props.guard, false);
  assert.equal(signedOut.props.children[0].props.guard, true);
});
