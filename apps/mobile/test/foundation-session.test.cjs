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

test('Business funding formatting preserves BDT grouping and decimal precision without number conversion', () => {
  assert.equal(bdt.formatBdt('250000.5', true), 'BDT 2,50,000.50');
  assert.equal(bdt.formatBdt('0', true), 'BDT 0.00');
  assert.equal(bdt.formatBdt('9999999999999999.99', true), 'BDT 9,99,99,99,99,99,99,999.99');
  assert.equal(bdt.formatBdt(null, true), 'Not set');
  assert.equal(bdt.formatBdt('250000.50'), 'BDT 2,50,000.5');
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
    ['home', 'businesses', 'readiness', 'discovery', 'discovery/[businessId]', 'matches', 'matches/[matchId]', 'discoverability', 'saved-items', 'relationships/index', 'relationships/interests/[interestId]', 'relationships/applications/[applicationId]', 'relationships/connections/[connectionId]', 'relationships/nda/[requestId]', 'discovery/participants', 'profile', 'edit-profile', 'settings', 'change-password', 'verify-email', 'identity-verification']);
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

test('Home retries workspace failures and renders the role returned by the current workspace API', async () => {
  const source = fs.readFileSync(path.join(__dirname, '../src/app/home.tsx'), 'utf8');
  const { outputText } = ts.transpileModule(source, { compilerOptions: {
    module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX,
  } });
  const jsx = (type, props) => ({ type, props });
  const slots = [];
  let index = 0;
  let focus;
  let load;
  let requested = 0;
  const mocks = {
    'react/jsx-runtime': { jsx, jsxs: jsx, Fragment: 'fragment' },
    react: {
      useCallback: (fn) => fn,
      useState(initial) {
        const slot = index++;
        if (!(slot in slots)) slots[slot] = initial;
        return [slots[slot], (value) => { slots[slot] = typeof value === 'function' ? value(slots[slot]) : value; }];
      },
    },
    'expo-router': { useFocusEffect: (effect) => { focus = effect; } },
    'react-native': { ActivityIndicator: 'loading', View: 'view' },
    '../auth/AuthContext': { useAuth: () => ({ account: { accountId: 'owner' }, authenticatedFetch: async () => new Response(null, { status: 204 }) }) },
    '../components/Button': { Button: 'button' },
    '../components/Notice': { Notice: 'notice' },
    '../workspace/FounderDashboard': { FounderDashboard: 'founder' },
    '../workspace/InvestorDashboard': { InvestorDashboard: 'investor' },
    '../workspace/ProfessionalDashboard': { ProfessionalDashboard: 'professional' },
    '../workspace/WorkspaceContext': { useWorkspace: () => ({ readDashboard: () => { requested++; return load; } }) },
    '../theme': { colors: { canvas: '#fff', accent: '#123' } },
  };
  const loaded = { exports: {} };
  new Function('require', 'module', 'exports', outputText)((name) => mocks[name], loaded, loaded.exports);
  const render = () => { index = 0; return loaded.exports.default(); };
  const flush = () => new Promise(setImmediate);
  const snapshot = (roleCode) => ({ profile: { roleCode, completeness: { calculationStatus: 'pending_definition' }, profileFields: {} }, participant: { verificationTier: 1, emailVerified: true } });
  assert.match(JSON.stringify(render()), /Loading workspace/);
  let finishOld;
  load = new Promise((resolve) => { finishOld = resolve; });
  focus()();
  load = Promise.reject(new TypeError('offline'));
  focus();
  finishOld(snapshot('founder'));
  await flush();
  const failed = render();
  assert.match(JSON.stringify(failed), /Check your internet connection/);
  failed.props.children[1].props.onPress();
  assert.equal(slots[2], 1);
  load = Promise.resolve(snapshot('professional'));
  render();
  const leaveProfessional = focus();
  await flush();
  const professional = render();
  assert.equal(professional.type, 'professional');
  assert.equal(professional.props.profile.roleCode, 'professional');
  leaveProfessional();
  load = Promise.resolve(snapshot('investor'));
  render();
  focus();
  await flush();
  const investor = render();
  assert.equal(investor.type, 'investor');
  assert.equal(investor.props.profile.roleCode, 'investor');
  assert.ok(requested >= 4);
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

const dashboardTheme = {
  colors: Object.fromEntries(['accent','accentStrong','accentSoft','accentSoftStrong','canvas','highlight','highlightSoft','ink','inkMuted','line','negative','positive','positiveSoft','roleInvestor','roleInvestorSoft','roleProfessional','roleProfessionalSoft','scrim','surface','surfaceRaised','warning','warningSoft','white','whiteBorder','whiteMuted'].map((key) => [key, '#123456'])),
  spacing: { xsmall: 4, small: 8, medium: 12, large: 16, xlarge: 24, xxlarge: 32 },
  typography: { caption: 12, body: 15, bodyLarge: 17, title: 21, heading: 26, display: 32 },
  radius: { small: 9, medium: 14, large: 20, pill: 999 },
};
const dashboardMatch = { publicId: 'match-1', rankable: true, grade: 'Strong', compatibility: 84, completeness: 76,
  business: { businessName: 'Northstar Health', industryLabel: 'Health', stageLabel: 'Seed', description: 'Care access platform' } };
const dashboardState = {
  business: { id: 'business-1', status: 'published', businessName: 'Northstar Health', industryLabel: 'Health', stageLabel: 'Seed', readiness: { status: 'current', overallScore: 72 } },
  businessItems: [{ id: 'business-1', status: 'published', businessName: 'Northstar Health', industryLabel: 'Health', stageLabel: 'Seed', readiness: { status: 'current', overallScore: 72 } }],
  businessState: 'ready', businessNext: null, summary: { totalBusinesses: 1, draftBusinesses: 0, pendingBusinesses: 0, publishedBusinesses: 1 },
  selectedBusinessId: 'business-1', selectBusiness() {}, refreshBusiness() {}, matchPage: { status: 'ready', results: [dashboardMatch], nextCursor: null },
  matchingConsent: { granted: true }, discoverability: { consents: { generalDiscovery: { granted: true }, matchCandidate: { granted: true } } },
  savedItems: [], savedItemsError: '', refreshSavedItems() {}, loading: false, refresh() {},
};
const dashboardJsx = (type, props) => typeof type === 'function' ? type(props) : { type, props };
const dashboardText = (node) => Array.isArray(node) ? node.map(dashboardText).join(' ') : typeof node === 'string' || typeof node === 'number' ? String(node) : node?.props ? dashboardText(node.props.children) : '';
const dashboardButtons = (node) => Array.isArray(node) ? node.flatMap(dashboardButtons) : node?.type === 'button' ? [node] : node?.props ? dashboardButtons(node.props.children) : [];
function loadDashboardComponent(source, routes, exported, state = dashboardState) {
  const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } });
  const jsx = (type, props) => typeof type === 'function' ? type(props) : { type, props };
  const tokens = { ...dashboardTheme, colors: { ...dashboardTheme.colors } };
  const mocks = {
    'react/jsx-runtime': { jsx, jsxs: jsx, Fragment: 'fragment' },
    react: { useEffect() {}, useState(initial) { return [initial, () => {}]; } },
    'react-native': { ActivityIndicator: 'loading', Pressable: 'button', ScrollView: 'scroll', Modal: 'modal', Text: 'text', View: 'view', StyleSheet: { create: (value) => value, hairlineWidth: 1 } },
    'expo-router': { router: { push: (route) => routes.push(route) } },
    '../auth/AuthContext': { useAuth: () => ({ authenticatedFetch: async () => new Response(null, { status: 204 }) }) },
    '../theme': tokens,
    './DashboardExperience': {
      DashboardExperience: ({ children }) => children(state),
      dashboardMoney: (value) => bdt.formatBdt(value),
      dashboardReadable: (value) => value.split('_').map((part) => part[0].toUpperCase() + part.slice(1)).join(' '),
    },
    './DashboardIcon': { DashboardIcon: (props) => jsx('icon', props) },
    './DashboardRelationships': { DashboardRelationships: () => jsx('relationships', { children: 'Relationship activity' }) },
    '../services/matchingApi': { getMatches: async () => state.matchPage },
    '../services/businessPresentation': presentation,
    '../services/readinessApi': { readinessLabel: (value) => value ? `${value.status} ${value.overallScore ?? ''}`.trim() : 'Readiness unavailable' },
    '../services/businessApi': {},
    '../utils/formatBdt': bdt,
    './InvestorDashboard': { Percent: (props) => jsx('percent', { ...props, children: props.label }) },
  };
  const loaded = { exports: {} };
  new Function('require', 'module', 'exports', outputText)((name) => mocks[name], loaded, loaded.exports);
  return loaded.exports[exported];
}

test('Founder dashboard presents Business lifecycle, readiness, recommendations and the readiness route', () => {
  const routes = [];
  const source = fs.readFileSync(path.join(__dirname, '../src/workspace/FounderDashboard.tsx'), 'utf8');
  const Dashboard = loadDashboardComponent(source, routes, 'FounderDashboard');
  const tree = Dashboard({ profile: { roleCode: 'founder', profileFields: { displayName: 'Amina' } }, tier: 1, emailVerified: true });
  const content = dashboardText(tree);
  assert.match(content, /Good morning.*Amina/);
  assert.match(content, /BUSINESS OVERVIEW.*Northstar Health.*Published/);
  assert.match(content, /Northstar Health.*current 72/);
  assert.match(content, /Recommended Investors/);
  assert.match(content, /Recommended Skilled Professionals/);
  assert.match(content, /Saved for this Business/);
  const readiness = dashboardButtons(tree).find(({ props }) => dashboardText(props.children).includes('Readiness'));
  assert.ok(readiness, 'Business readiness action is present');
  readiness.props.onPress();
  assert.ok(routes.some((route) => route?.pathname === '/readiness' && route.params.id === 'business-1'));
});

test('Investor dashboard presents declared BDT mandate, saved items and separate match evidence metrics', () => {
  const routes = [];
  const source = fs.readFileSync(path.join(__dirname, '../src/workspace/InvestorDashboard.tsx'), 'utf8');
  const Dashboard = loadDashboardComponent(source, routes, 'InvestorDashboard');
  const tree = Dashboard({ profile: { roleCode: 'investor', profileFields: {
    displayName: 'Rina', availableAmount: '150000.50', minAmount: '25000', maxAmount: '75000', industries: ['Health'],
    stagePreference: 'seed', riskPreference: 'moderate', involvementPreference: 'advisory',
  } }, tier: 1, emailVerified: true });
  const content = dashboardText(tree);
  assert.match(content, /Good morning.*Rina/);
  assert.match(content, /Investment mandate/);
  assert.match(content, /BDT 1,50,000.5/);
  assert.match(content, /BDT 25,000/);
  assert.match(content, /BDT 75,000/);
  assert.match(content, /Recommended Businesses/);
  assert.match(content, /Compatibility/);
  assert.match(content, /Weighted evidence completeness/);
  assert.match(content, /Northstar Health/);
  assert.equal(routes.length, 0);
});

test('Professional dashboard preserves declared experience, skills, availability and compensation', () => {
  const routes = [];
  const source = fs.readFileSync(path.join(__dirname, '../src/workspace/ProfessionalDashboard.tsx'), 'utf8');
  const Dashboard = loadDashboardComponent(source, routes, 'ProfessionalDashboard');
  const tree = Dashboard({ profile: { roleCode: 'professional', profileFields: {
    displayName: 'Samira', professionalTitle: 'Product designer', headline: 'Product designer in Dhaka',
    professionalExperienceLevel: 'experienced', availabilityCommitment: 'flexible', availabilityHoursPerWeek: 24,
    availableFrom: '2027-01-15', compensationType: 'hybrid', compensationMin: '80000', compensationMax: '120000',
    primarySkillCodes: ['ux'], primarySkills: ['UX Design'], skills: [{ code: 'ux', proficiency: 'expert' }],
    experiences: [{ durationMonths: 60, roleTitle: 'Senior Designer', organisation: 'Studio' }],
  } }, tier: 1, emailVerified: true });
  const content = dashboardText(tree);
  assert.match(content, /Good morning.*Samira/);
  for (const value of ['Product designer', 'Experience', 'Skills & proficiency', 'UX Design', 'Expert', 'Flexible', '24 hours per week', 'Compensation', 'BDT 80,000', 'BDT 1,20,000', 'Business opportunities', 'Compatibility', 'Weighted evidence completeness']) assert.ok(content.includes(value), value);
  assert.doesNotMatch(content, /applications|workspace tasks|portfolio returns/i);
  assert.equal(routes.length, 0);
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

async function renderRelationshipSnapshot(api) {
  const source = fs.readFileSync(path.join(__dirname, '../src/workspace/DashboardRelationships.tsx'), 'utf8');
  const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } });
  const jsx = (type, props) => ({ type, props });
  const state = [];
  const refs = [];
  let stateIndex = 0;
  let refIndex = 0;
  let focus;
  const routes = [];
  const pending = [];
  const mocks = {
    'react/jsx-runtime': { jsx, jsxs: jsx, Fragment: 'fragment' },
    react: { useCallback: (callback) => callback, useRef(initial) {
      const index = refIndex++;
      if (!(index in refs)) refs[index] = { current: initial };
      return refs[index];
    }, useState(initial) {
      const index = stateIndex++;
      if (!(index in state)) state[index] = initial;
      return [state[index], (value) => { state[index] = typeof value === 'function' ? value(state[index]) : value; }];
    } },
    'expo-router': { router: { push: (route) => routes.push(route) }, useFocusEffect: (callback) => { focus = callback; } },
    'react-native': { ActivityIndicator: 'spinner', Pressable: 'button', Text: 'text', View: 'view', StyleSheet: { create: (value) => value, hairlineWidth: 1 } },
    '../auth/AuthContext': { useAuth: () => ({ account: { accountId: 'participant-1' }, authenticatedFetch: async () => new Response(null, { status: 204 }) }) },
    '../services/relationshipApi': Object.fromEntries(Object.entries(api).map(([key, request]) => [key, (...args) => { const result = request(...args); pending.push(result); return result; }])),
    '../theme': { colors: dashboardTheme.colors, radius: dashboardTheme.radius, spacing: dashboardTheme.spacing, typography: dashboardTheme.typography },
  };
  const loaded = { exports: {} };
  new Function('require', 'module', 'exports', outputText)((name) => mocks[name], loaded, loaded.exports);
  const render = (props = { role: 'founder', businessId: 'business-1' }) => { stateIndex = 0; refIndex = 0; return loaded.exports.DashboardRelationships(props); };
  const initial = render();
  const cleanup = focus();
  await Promise.resolve();
  await Promise.allSettled(pending);
  return { tree: render(), initial, routes, cleanup, render, focus: () => focus(), pending };
}

test('dashboard relationship snapshot uses Business-scoped contracts, navigates exact records, and separates error from empty', async () => {
  let interestOptions;
  let applicationOptions;
  let connectionOptions;
  let disclosureOptions;
  const result = await renderRelationshipSnapshot({
    listInterests: (_fetcher, options) => { interestOptions = options; return Promise.resolve({ items: [{ interestId: 'interest-1', direction: 'incoming', status: 'pending', participant: { displayName: 'Arif Rahman' }, business: { id: 'business-1', name: 'Northstar' } }] }); },
    listApplications: (_fetcher, options) => { applicationOptions = options; return Promise.resolve({ items: [{ applicationId: 'application-1', status: 'shortlisted', interestedRole: 'Product Designer', applicant: { displayName: 'Nadia' }, business: { id: 'business-1', name: 'Northstar' } }] }); },
    listConnections: (_fetcher, options) => { connectionOptions = options; return Promise.resolve({ items: [{ connectionId: 'connection-1', status: 'active', business: { id: 'business-1', name: 'Northstar' }, counterpartyRole: 'investor', counterparty: { displayName: 'Ayaan' } }] }); },
    listDisclosureRequests: (_fetcher, options) => { disclosureOptions = options; return Promise.resolve({ items: [{ authorizationId: 'auth-1', connectionId: 'connection-1', state: 'pending', viewer: { role: 'investor', displayName: 'Ayaan' } }] }); },
  });
  assert.match(dashboardText(result.tree), /Arif Rahman.*pending/);
  assert.match(dashboardText(result.tree), /Nadia.*shortlisted/);
  assert.match(dashboardText(result.tree), /Northstar.*Review NDA & access/);
  assert.match(dashboardText(result.tree), /Pending access requests.*Ayaan/);
  assert.equal(interestOptions.direction, 'incoming');
  assert.equal(applicationOptions.businessId, 'business-1');
  assert.equal(connectionOptions.businessId, 'business-1');
  assert.equal(connectionOptions.limit, 3);
  assert.equal(disclosureOptions.businessId, 'business-1');
  assert.equal(disclosureOptions.state, 'pending');
  const interestRow = dashboardButtons(result.tree).find(({ props }) => dashboardText(props.children).includes('Arif Rahman'));
  interestRow.props.onPress();
  assert.deepEqual(result.routes[0], { pathname: '/relationships/interests/[interestId]', params: { interestId: 'interest-1' } });
  result.cleanup();

  const unavailable = await renderRelationshipSnapshot({
    listInterests: () => Promise.reject(new Error('Network unavailable')),
    listApplications: () => Promise.resolve({ items: [] }),
    listConnections: () => Promise.resolve({ items: [] }),
    listDisclosureRequests: () => Promise.resolve({ items: [] }),
  });
  const states = dashboardText(unavailable.tree);
  assert.match(states, /Unavailable.*other relationship sections are unchanged/);
  assert.ok(dashboardButtons(unavailable.tree).some(({ props }) => props.accessibilityLabel === 'Retry incoming interests'));
  assert.match(states, /No recent records/);
  unavailable.cleanup();
});
