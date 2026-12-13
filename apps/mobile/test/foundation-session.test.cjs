const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const ts = require('typescript');
const { isRejectedSession, readStoredSession, restoreValidatedSession } = require('../src/auth/sessionRecovery.ts');
const bdt = require('../src/utils/formatBdt.ts');
const dashboardProfile = require('../src/workspace/dashboardProfile.ts');
const presentation = require('../src/services/businessPresentation.ts');

test('Business lifecycle guidance separates eligibility, pending review and status labels',()=>{
  assert.match(presentation.lifecycleMessage('draft',false),/Complete the following requirements/);
  assert.doesNotMatch(presentation.lifecycleMessage('draft',false),/ready to submit/);
  assert.match(presentation.lifecycleMessage('draft',true),/ready to submit/);
  assert.match(presentation.lifecycleMessage('pending_review',true),/submitted and remains private/);
  assert.equal(presentation.businessStatusLabel.pending_review,'Pending review');
  assert.equal(presentation.lifecycleEventLabel.submit,'Submitted for review');
});

const saved = { accessToken: 'access', refreshToken: 'refresh', account: { accountId: 'owner' } };

test('Business funding formatting preserves two decimal places without number conversion', () => {
  assert.equal(bdt.formatBdt('250000.5', true), '৳2,50,000.50');
  assert.equal(bdt.formatBdt('0', true), '৳0.00');
  assert.equal(bdt.formatBdt('9999999999999999.99', true), '৳9,99,99,99,99,99,99,999.99');
  assert.equal(bdt.formatBdt(null, true), 'Not set');
  assert.equal(bdt.formatBdt('250000.50'), '৳2,50,000.5');
});

test('authenticated reads share rotation, writes are not replayed, and logout rejects delayed data', async () => {
  const source = fs.readFileSync(path.join(__dirname, '../src/auth/AuthContext.tsx'), 'utf8');
  const { outputText } = ts.transpileModule(source, { compilerOptions: {
    module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX,
  } });
  const renewed = { ...saved, accessToken: 'next-access', refreshToken: 'next-refresh' };
  const states = [saved];
  let cursor = 0;
  let rotations = 0;
  let finishRotation;
  let finishRequest;
  const methods = [];
  const mocks = {
    'react/jsx-runtime': { jsx: (_type, props) => props.value },
    react: {
      createContext: () => ({ Provider: 'provider' }),
      useCallback: (fn) => fn,
      useEffect: () => {},
      useRef: (current) => ({ current }),
      useState(initial) {
        const slot = cursor++;
        if (!(slot in states)) states[slot] = initial;
        return [states[slot], (next) => { states[slot] = typeof next === 'function' ? next(states[slot]) : next; }];
      },
    },
    '../services/authApi': {
      refreshParticipant() {
        rotations++;
        return new Promise((resolve) => { finishRotation = () => resolve(renewed); });
      },
      logoutParticipant: async () => {},
    },
    './sessionRecovery': require('../src/auth/sessionRecovery.ts'),
    './sessionStorage': { saveSession: async () => {}, clearSession: async () => {} },
  };
  const fetcher = (path, init) => {
    methods.push([init.method ?? 'GET', init.headers.Authorization]);
    if (path === '/delayed') return new Promise((resolve) => {
      finishRequest = () => resolve(new Response('old account'));
    });
    return Promise.resolve(new Response(null, { status: init.headers.Authorization === 'Bearer access' ? 401 : 204 }));
  };
  const loaded = { exports: {} };
  new Function('require', 'module', 'exports', 'fetch', outputText)((name) => mocks[name], loaded, loaded.exports, fetcher);
  const auth = loaded.exports.AuthProvider({});
  const anonymousResult = auth.authenticatedFetch('/get');
  const head = auth.authenticatedFetch('/head', { method: 'HEAD' });
  const write = assert.rejects(auth.authenticatedFetch('/write', { method: 'PATCH' }), /submit again/);
  await new Promise(setImmediate);
  assert.equal(rotations, 1);
  finishRotation();
  assert.equal((await anonymousResult).status, 204);
  assert.equal((await head).status, 204);
  await write;
  assert.deepEqual(methods.filter(([, header]) => header === 'Bearer next-access').map(([method]) => method), ['GET', 'HEAD']);
  assert.equal(states[0], renewed);
  const delayed = assert.rejects(auth.authenticatedFetch('/delayed'), /session changed/);
  await auth.signOut();
  finishRequest();
  await delayed;
  assert.equal(states[0], undefined);
});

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
    'react/jsx-runtime': { jsx, jsxs: jsx, Fragment: 'fragment' },
    'expo-router': { Stack },
    'expo-status-bar': { StatusBar: 'status-bar' },
    'react-native': { ActivityIndicator: 'spinner' },
    '../theme': { colors: {} },
    '../auth/AuthContext': { AuthProvider: 'provider', useAuth: () => state },
    '../components/AuthShell': { AuthShell: 'shell' },
    '../components/Button': { Button: 'button' },
    '../workspace/WorkspaceContext': { WorkspaceProvider: 'workspace-provider' },
    '../workspace/PrimaryNavigation': { PrimaryNavigation: 'primary-navigation' },
  };
  const source = fs.readFileSync(path.join(__dirname, '../src/app/_layout.tsx'), 'utf8');
  const { outputText } = ts.transpileModule(source, { compilerOptions: {
    module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX,
  } });
  const loaded = { exports: {} };
  new Function('require', 'module', 'exports', outputText)((name) => mocks[name], loaded, loaded.exports);
  const render = () => loaded.exports.default().props.children.props.children[1].type();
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
  const allowed = render().props.children[0];
  assert.equal(allowed.props.children[1].props.guard, true);
  assert.deepEqual(allowed.props.children[1].props.children.map((screen) => screen.props.name),
    ['home', 'businesses', 'profile', 'edit-profile', 'settings', 'change-password', 'verify-email', 'identity-verification']);
  state = {};
  const signedOut = render().props.children[0];
  assert.equal(signedOut.props.children[1].props.guard, false);
  assert.equal(signedOut.props.children[0].props.guard, true);
});

test('workspace read uses server profile role instead of first membership and rejects unheld roles', async () => {
  const source = fs.readFileSync(path.join(__dirname, '../src/workspace/WorkspaceContext.tsx'), 'utf8');
  const { outputText } = ts.transpileModule(source, { compilerOptions: {
    module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX,
  } });
  const profile = { roleCode: 'founder' };
  const roles = ['investor', 'founder'];
  let finishChange;
  let participant = Promise.resolve({ accountId: 'owner' });
  const jsx = (type, props) => ({ type, props });
  const mocks = {
    react: {
      createContext: () => ({ Provider: 'provider' }),
      useMemo: (factory) => factory(),
      useRef: (current) => ({ current }),
    },
    'react/jsx-runtime': { jsx },
    '../services/authApi': { getAuthenticatedParticipant: () => participant },
    '../services/profileApi': {
      getMyProfile: async () => profile,
      getHeldRoles: async () => ({ roles }),
      changeProfileRole: (_fetcher, role) => new Promise((resolve) => {
        finishChange = () => {
          profile.roleCode = role;
          resolve();
        };
      }),
    },
  };
  const loaded = { exports: {} };
  new Function('require', 'module', 'exports', outputText)((name) => mocks[name], loaded, loaded.exports);
  assert.equal(await loaded.exports.readWorkspace(), profile);
  profile.roleCode = 'professional';
  await assert.rejects(loaded.exports.readWorkspace(), /could not be confirmed/);
  profile.roleCode = 'admin';
  await assert.rejects(loaded.exports.readWorkspace(), /could not be confirmed/);
  profile.roleCode = 'founder';
  roles.push('professional');
  const controls = loaded.exports.WorkspaceProvider({}).props.value;
  for (const role of ['investor', 'professional', 'founder']) {
    const switching = controls.change(undefined, role, false);
    let resolved = false;
    const reading = controls.readDashboard(undefined, 'owner').then(({ profile: result }) => {
      resolved = true;
      return result.roleCode;
    });
    await Promise.resolve();
    assert.equal(resolved, false);
    await assert.rejects(controls.change(undefined, 'investor', false), /already in progress/);
    finishChange();
    await switching;
    assert.equal(await reading, role);
  }
  await assert.rejects(controls.readDashboard(undefined, 'different-account'), /account could not be confirmed/);
  let finishAccount;
  participant = new Promise((resolve) => { finishAccount = resolve; });
  const stale = controls.readDashboard(undefined, 'owner');
  const switching = controls.change(undefined, 'professional', false);
  finishChange();
  await switching;
  finishAccount({ accountId: 'owner' });
  await assert.rejects(stale, /changed during loading/);
});

test('Home clears stale snapshots, exposes network retry and reloads the confirmed workspace', async () => {
  const source = fs.readFileSync(path.join(__dirname, '../src/app/home.tsx'), 'utf8');
  const { outputText } = ts.transpileModule(source, { compilerOptions: {
    module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX,
  } });
  const jsx = (type, props) => ({ type, props });
  const state = [];
  let index = 0;
  let focus;
  let load;
  let retries = 0;
  const mocks = {
    'react/jsx-runtime': { jsx, jsxs: jsx, Fragment: 'fragment' },
    react: {
      useCallback: (fn) => fn,
      useState(initial) {
        const slot = index++;
        if (!(slot in state)) state[slot] = initial;
        return [state[slot], (value) => { state[slot] = value; }];
      },
    },
    'expo-router': { useFocusEffect: (effect) => { focus = effect; } },
    'react-native': { ActivityIndicator: 'loading', StyleSheet: { create: (value) => value } },
    'react-native-safe-area-context': { SafeAreaView: 'safe-area' },
    '../auth/AuthContext': { useAuth: () => ({ account: { accountId: 'owner' } }) },
    '../components/Button': { Button: 'button' },
    '../components/Notice': { Notice: 'notice' },
    '../workspace/FounderDashboard': { FounderDashboard: 'founder' },
    '../workspace/InvestorDashboard': { InvestorDashboard: 'investor' },
    '../workspace/ProfessionalDashboard': { ProfessionalDashboard: 'professional' },
    '../workspace/DashboardSections': { DashboardSections: 'sections' },
    '../workspace/dashboardProfile': dashboardProfile,
    '../workspace/WorkspaceContext': { roleLabel: {}, useWorkspace: () => ({ readDashboard: () => load }) },
    '../theme': { colors: {} },
  };
  const loaded = { exports: {} };
  new Function('require', 'module', 'exports', outputText)((name) => mocks[name], loaded, loaded.exports);
  const workspace = loaded.exports.default().type;
  const render = () => {
    index = 0;
    return workspace({ retry: () => { retries += 1; } });
  };
  const flush = () => new Promise(setImmediate);
  const snapshot = (roleCode) => ({ profile: { roleCode, completeness: { calculationStatus: 'pending_definition' } }, participant: { verificationTier: 1, emailVerified: true } });
  assert.match(JSON.stringify(render()), /Loading workspace/);
  let finishOld;
  load = new Promise((resolve) => { finishOld = resolve; });
  focus()();
  load = Promise.reject(new TypeError('offline'));
  const leaveFailure = focus();
  finishOld(snapshot('founder'));
  await flush();
  const failed = render();
  assert.match(JSON.stringify(failed), /Check your internet connection/);
  failed.props.children[1].props.children.props.children[1].props.onPress();
  assert.equal(retries, 1);
  leaveFailure();
  load = Promise.resolve(snapshot('professional'));
  const leaveProfessional = focus();
  await flush();
  assert.equal(render().props.children[1].props.children.props.children.type, 'professional');
  assert.equal(render().props.children[1].props.children.props.children.props.sections.props.role, 'professional');
  leaveProfessional();
  load = Promise.resolve(snapshot('investor'));
  focus();
  assert.match(JSON.stringify(render()), /Refreshing workspace/);
  await flush();
  assert.equal(render().props.children[1].props.children.props.children.type, 'investor');
});

test('unavailable dashboard sections are role-specific and expose no fabricated numbers or actions', () => {
  const source = fs.readFileSync(path.join(__dirname, '../src/workspace/DashboardSections.tsx'), 'utf8');
  const { outputText } = ts.transpileModule(source, { compilerOptions: {
    module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX,
  } });
  const jsx = (type, props) => typeof type === 'function' ? type(props) : { type, props };
  const mocks = {
    'react/jsx-runtime': { jsx, jsxs: jsx, Fragment: 'fragment' },
    'react-native': { Text: 'text', View: 'view', ActivityIndicator: 'loading', Pressable: 'button', StyleSheet: { create: (value) => value } },
    '../theme': { colors: {}, radius: {} },
    './DashboardIcon': { DashboardIcon: 'icon' },
  };
  const loaded = { exports: {} };
  new Function('require', 'module', 'exports', outputText)((name) => mocks[name], loaded, loaded.exports);
  for (const [role, section] of [['founder', loaded.exports.dashboardSections.founder[0].title], ['investor', 'Simulated portfolio'], ['professional', 'Workspace & tasks']]) {
    const tree = JSON.stringify(loaded.exports.DashboardSections({ role }));
    assert.ok(tree.includes(section));
    assert.ok(tree.includes('Unavailable'));
    assert.doesNotMatch(tree, /button|onPress|৳/);
  }
  const section = { ...loaded.exports.dashboardSections.founder[0], title: 'My businesses', empty: 'No businesses yet.' };
  const render = (state) => loaded.exports.DashboardSection({ section, state });
  assert.match(JSON.stringify(render({ kind: 'loading' })), /Loading My businesses/);
  let retried = false;
  const error = render({ kind: 'error', retry: () => { retried = true; } });
  error.props.children[2].props.onPress();
  assert.equal(retried, true);
  assert.match(JSON.stringify(render({ kind: 'ready', rows: [] })), /No businesses yet/);
  assert.doesNotMatch(JSON.stringify(render({ kind: 'unavailable' })), /No businesses yet/);
  assert.match(JSON.stringify(render({ kind: 'ready', rows: [{ id: 'test', title: 'Authorized row', status: 'Draft' }] })), /Authorized row.*Draft/);
});

test('Founder dashboard renders server checklist actions and verification status', () => {
  const source = fs.readFileSync(path.join(__dirname, '../src/workspace/FounderDashboard.tsx'), 'utf8');
  const { outputText } = ts.transpileModule(source, { compilerOptions: {
    module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX,
  } });
  const jsx = (type, props) => ({ type, props });
  const routes = [];
  const mocks = {
    'react/jsx-runtime': { jsx, jsxs: jsx, Fragment: 'fragment' },
    'react-native': { Pressable: 'button', Text: 'text', View: 'view', StyleSheet: { create: (value) => value } },
    'expo-router': { router: { push: (route) => routes.push(route) } },
    '../theme': { colors: {}, radius: {} },
    '../components/ProfilePhoto': { ProfilePhoto: 'profile-photo' },
    './dashboardProfile': dashboardProfile,
    './DashboardAccountDetails': 'account-details',
    './BusinessOverview': { BusinessOverview: 'business-overview' },
  };
  const loaded = { exports: {} };
  new Function('require', 'module', 'exports', outputText)((name) => mocks[name], loaded, loaded.exports);
  const render = (completeness, emailVerified) => loaded.exports.FounderDashboard({
    profile: { roleCode: 'founder', profileFields: { displayName: '  Amina  ' }, completeness },
    tier: 1, emailVerified,
  });
  const tree = render({
    calculationStatus: 'demo', percentage: 19, missing: ['Add experience'],
    actions: [{ label: 'Add experience', section: 'experience' }],
  }, false);
  function buttons(node) {
    if (Array.isArray(node)) return node.flatMap(buttons);
    if (node?.type === 'button') return [node];
    return node?.props ? buttons(node.props.children) : [];
  }
  assert.match(JSON.stringify(tree), /Welcome, Amina.*Get started.*19%.*Tier 1/);
  assert.match(JSON.stringify(render({ calculationStatus: 'demo', percentage: 20, missing: [] }, true)), /Profile completion/);
  buttons(tree).forEach(({ props }) => props.onPress());
  assert.deepEqual(routes, [
    { pathname: '/edit-profile', params: { section: 'experience' } },
    '/identity-verification', '/verify-email',
  ]);
  const unavailable = render({ calculationStatus: 'pending_definition', percentage: null }, true);
  assert.match(JSON.stringify(unavailable), /Profile completion is unavailable/);
  assert.equal(buttons(unavailable).length, 1);
  assert.match(JSON.stringify(unavailable), /business-overview/);
});

test('Investor dashboard displays stored BDT preferences and replaces the overview with onboarding below 20%', () => {
  const source = fs.readFileSync(path.join(__dirname, '../src/workspace/InvestorDashboard.tsx'), 'utf8');
  const { outputText } = ts.transpileModule(source, { compilerOptions: {
    module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX,
  } });
  const jsx = (type, props) => typeof type === 'function' ? type(props) : { type, props };
  const routes = [];
  const mocks = {
    'react/jsx-runtime': { jsx, jsxs: jsx, Fragment: 'fragment' },
    'react-native': { Pressable: 'button', Text: 'text', View: 'view', StyleSheet: { create: (value) => value } },
    'expo-router': { router: { push: (route) => routes.push(route) } },
    '../components/ProfilePhoto': { ProfilePhoto: 'profile-photo' },
    '../utils/formatBdt': bdt,
    './dashboardProfile': dashboardProfile,
    './DashboardAccountDetails': ({ children }) => children,
    './DashboardQuickActions': { DashboardQuickActions: ({ actions }) => actions.map(({ label, section }) => jsx('button', {
      children: label, onPress: () => routes.push({ pathname: '/edit-profile', params: { section } }),
    })) },
    '../theme': { colors: {}, radius: {} },
  };
  const loaded = { exports: {} };
  new Function('require', 'module', 'exports', outputText)((name) => mocks[name], loaded, loaded.exports);
  const render = (percentage, emailVerified) => loaded.exports.InvestorDashboard({
    profile: {
      roleCode: 'investor',
      profileFields: { displayName: 'Rina', investorType: 'small_micro', availableAmount: '150000', minAmount: '25000' },
      completeness: {
        calculationStatus: 'demo', percentage, missing: ['Write a biography'],
        actions: [{ label: 'Write a biography', section: 'personal' }],
      },
    },
    tier: 1, emailVerified,
  });
  function buttons(node) {
    if (Array.isArray(node)) return node.flatMap(buttons);
    if (node?.type === 'button') return [node];
    return node?.props ? buttons(node.props.children) : [];
  }
  const overview = render(20, true);
  assert.match(JSON.stringify(overview), /Welcome, Rina.*৳1,50,000.*৳25,000.*Not set.*Small \/ Micro investor.*Tier 1.*Email verified/);
  buttons(overview)[0].props.onPress();
  const onboarding = render(19, false);
  assert.match(JSON.stringify(onboarding), /Set up your investor profile.*19%.*Write a biography/);
  assert.doesNotMatch(JSON.stringify(onboarding), /Declared investment budget/);
  buttons(onboarding).forEach(({ props }) => props.onPress());
  assert.deepEqual(routes, [
    { pathname: '/edit-profile', params: { section: 'investor' } },
    { pathname: '/edit-profile', params: { section: 'personal' } },
    '/identity-verification', '/verify-email',
  ]);
});

test('Professional dashboard preserves declared preferences and routes onboarding and work editors', () => {
  const source = fs.readFileSync(path.join(__dirname, '../src/workspace/ProfessionalDashboard.tsx'), 'utf8');
  const { outputText } = ts.transpileModule(source, { compilerOptions: {
    module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX,
  } });
  const jsx = (type, props) => typeof type === 'function' ? type(props) : { type, props };
  const routes = [];
  const mocks = {
    'react/jsx-runtime': { jsx, jsxs: jsx, Fragment: 'fragment' },
    'react-native': { Pressable: 'button', Text: 'text', View: 'view', StyleSheet: { create: (value) => value } },
    'expo-router': { router: { push: (route) => routes.push(route) } },
    '../components/ProfilePhoto': { ProfilePhoto: 'profile-photo' },
    '../utils/formatBdt': bdt,
    './dashboardProfile': dashboardProfile,
    './DashboardAccountDetails': ({ children }) => children,
    './DashboardQuickActions': { DashboardQuickActions: ({ actions }) => actions.map(({ label, section }) => jsx('button', {
      children: label, onPress: () => routes.push({ pathname: '/edit-profile', params: { section } }),
    })) },
    '../theme': { colors: {}, radius: {} },
  };
  const loaded = { exports: {} };
  new Function('require', 'module', 'exports', outputText)((name) => mocks[name], loaded, loaded.exports);
  const fields = {
    displayName: 'Rina', professionalTitle: 'Product designer',
    primarySkillCodes: ['ux'], primarySkills: ['UX Design'], skills: [{ code: 'ux', proficiency: 'advanced' }],
    availabilityHoursPerWeek: 0, compensationType: 'hybrid', compensationMin: '150000.25', equityPct: '0.50',
    projects: [{ title: 'Research library', contribution: 'Led interviews' }],
    experiences: [{ roleTitle: 'Designer', organisation: 'Studio' }],
  };
  const render = (percentage, profileFields = fields, emailVerified = false) => loaded.exports.ProfessionalDashboard({
    profile: {
      roleCode: 'professional', profileFields,
      completeness: {
        calculationStatus: 'demo', percentage, missing: ['Add a biography'],
        actions: [{ label: 'Add a biography', section: 'personal' }],
      },
    },
    tier: 1, emailVerified,
  });
  function buttons(node) {
    if (Array.isArray(node)) return node.flatMap(buttons);
    if (node?.type === 'button') return [node];
    return node?.props ? buttons(node.props.children) : [];
  }
  const overview = render(20);
  function visibleText(node) {
    if (Array.isArray(node)) return node.map(visibleText).join('');
    if (typeof node === 'string' || typeof node === 'number') return String(node);
    return node?.props ? visibleText(node.props.children) : '';
  }
  const content = visibleText(overview);
  for (const value of ['Welcome, Rina', 'Product designer', 'UX Design', 'Advanced', '0 hours per week', '৳1,50,000.25 to Not set', '0.50%', 'Research library', 'Tier 1', 'Verify your email']) {
    assert.ok(content.includes(value), value);
  }
  buttons(overview).slice(0, 3).forEach(({ props }) => props.onPress());
  const onboarding = render(19);
  assert.match(JSON.stringify(onboarding), /Set up your professional profile.*19%.*Add a biography/);
  assert.doesNotMatch(JSON.stringify(onboarding), /Declared availability|Research library/);
  buttons(onboarding).forEach(({ props }) => props.onPress());
  assert.deepEqual(routes, [
    ...['professional', 'experience', 'projects', 'personal'].map((section) => ({ pathname: '/edit-profile', params: { section } })),
    '/identity-verification', '/verify-email',
  ]);
  const sparse = visibleText(render(20, { displayName: null, projects: [] }, true));
  assert.match(sparse, /Declared availability · Not set.*Add a portfolio project.*No skills listed yet.*Email verified/);
  assert.doesNotMatch(sparse, /0 hours|Preferred compensation|Verify your email/);
});

test('established dashboards disclose account details on demand while onboarding stays expanded', () => {
  const source = fs.readFileSync(path.join(__dirname, '../src/workspace/DashboardAccountDetails.tsx'), 'utf8');
  const { outputText } = ts.transpileModule(source, { compilerOptions: {
    module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX,
  } });
  const jsx = (type, props) => ({ type, props });
  let expanded = false;
  const mocks = {
    'react/jsx-runtime': { jsx, jsxs: jsx, Fragment: 'fragment' },
    react: { useState: () => [expanded, (update) => { expanded = update(expanded); }] },
    'react-native': { Pressable: 'button', Text: 'text', View: 'view', StyleSheet: { create: (value) => value } },
    '../theme': { colors: {}, radius: {} },
    './dashboardProfile': dashboardProfile,
  };
  const loaded = { exports: {} };
  new Function('require', 'module', 'exports', outputText)((name) => mocks[name], loaded, loaded.exports);
  const DashboardAccountDetails = loaded.exports.DashboardAccountDetails;
  const props = { completion: { calculationStatus: 'demo', percentage: 20 }, tier: 0, children: 'Checklist action' };
  const collapsed = DashboardAccountDetails({ ...props, onboarding: false });
  assert.doesNotMatch(JSON.stringify(collapsed), /Checklist action/);
  assert.equal(collapsed.props.children[0].props.accessibilityState.expanded, false);
  collapsed.props.children[0].props.onPress();
  assert.match(JSON.stringify(DashboardAccountDetails({ ...props, onboarding: false })), /Checklist action/);
  expanded = false;
  assert.equal(DashboardAccountDetails({ ...props, onboarding: true }).props.children, 'Checklist action');
});
