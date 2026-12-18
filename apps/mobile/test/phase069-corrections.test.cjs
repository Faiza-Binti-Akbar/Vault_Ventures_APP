const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const ts = require('typescript');
const { appendUniqueBusinesses } = require('../src/services/relationshipBusinessPagination.ts');
const { stage3AccessMessage, stage4AccessMessage } = require('../src/services/relationshipDisclosureCopy.ts');

test('Business page append deduplicates by stable id and preserves retained selection', () => {
  const result = appendUniqueBusinesses([{ id: 'b49', businessName: '49' }, { id: 'b50', businessName: '50' }],
    [{ id: 'b50', businessName: 'duplicate' }, { id: 'b51', businessName: '51' }]);
  assert.deepEqual(result.map(({ id }) => id), ['b49', 'b50', 'b51']);
  assert.equal(result[1].businessName, '50');
});

const makeBusiness = (n) => ({ id: `business-${n}`, businessName: `Venture ${n}`, status: 'draft' });
const jsx = (type, props) => ({ type, props });
const collect = (node, predicate, result = []) => {
  if (Array.isArray(node)) node.forEach((item) => collect(item, predicate, result));
  else if (node && typeof node === 'object') {
    if (predicate(node)) result.push(node);
    collect(node.props?.children, predicate, result);
  }
  return result;
};
const textOf = (node) => Array.isArray(node) ? node.map(textOf).join(' ') : typeof node === 'string' || typeof node === 'number' ? String(node) : node?.props ? textOf(node.props.children) : '';

async function relationshipsScreenHarness({ failNextCursor = false, deferCursor = false } = {}) {
  const source = fs.readFileSync(path.join(__dirname, '../src/app/relationships/index.tsx'), 'utf8');
  const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } });
  const state = [];
  const refs = [];
  let stateIndex = 0;
  let refIndex = 0;
  let focus;
  const requests = [];
  const businessQueries = [];
  const relationshipQueries = [];
  const pageItems = Array.from({ length: 50 }, (_, n) => makeBusiness(n));
  let cursorFailed = false;
  let resolveCursor;
  const mocks = {
    'react/jsx-runtime': { jsx, jsxs: jsx, Fragment: 'fragment' },
    react: {
      useCallback: (callback) => callback,
      useEffect: () => {},
      useRef(initial) { const i = refIndex++; if (!(i in refs)) refs[i] = { current: initial }; return refs[i]; },
      useState(initial) { const i = stateIndex++; if (!(i in state)) state[i] = initial; return [state[i], (next) => { state[i] = typeof next === 'function' ? next(state[i]) : next; }]; },
    },
    'expo-router': { router: { push() {} }, useFocusEffect: (callback) => { focus = callback; } },
    'react-native': { ActivityIndicator: 'spinner', Pressable: 'button', ScrollView: 'scroll', StyleSheet: { create: (x) => x, hairlineWidth: 1 }, Text: 'text', TextInput: 'input', View: 'view' },
    '../../auth/AuthContext': { useAuth: () => ({ authenticatedFetch: async () => ({}) }) },
    '../../components/Notice': { Notice: 'notice' },
    '../../services/businessApi': { businessRequest: (_fetcher, suffix) => {
      businessQueries.push(suffix);
      const response = suffix.includes('cursor=')
        ? failNextCursor && !cursorFailed ? (cursorFailed = true, Promise.reject(new Error('Business page unavailable')))
          : deferCursor ? new Promise((resolve) => { resolveCursor = resolve; })
            : Promise.resolve({ data: [pageItems[49], makeBusiness(50)], page: { nextCursor: null } })
        : Promise.resolve({ data: pageItems, page: { nextCursor: 'cursor-50' } });
      requests.push(response);
      return response;
    } },
    '../../services/relationshipBusinessPagination': { appendUniqueBusinesses: require('../src/services/relationshipBusinessPagination.ts').appendUniqueBusinesses },
    '../../workspace/WorkspaceContext': { readWorkspace: async () => ({ roleCode: 'founder' }) },
    '../../theme': { colors: { evergreen: 'green', inkMuted: 'muted', ink: 'ink', white: 'white', line: 'line', accent: 'accent' }, radius: { medium: 8 }, spacing: { small: 8, xsmall: 4, medium: 12 } },
    '../../services/relationshipApi': Object.fromEntries(['listApplications', 'listConnections', 'listDisclosureRequests', 'listInterests'].map((name) => [name, async (_fetcher, options) => {
      relationshipQueries.push([name, options]);
      return { items: [], nextCursor: null, limit: 20 };
    }])),
  };
  const loaded = { exports: {} };
  new Function('require', 'module', 'exports', outputText)((name) => mocks[name], loaded, loaded.exports);
  const render = () => { stateIndex = 0; refIndex = 0; return loaded.exports.default(); };
  const flush = async () => { await Promise.resolve(); await Promise.resolve(); await Promise.resolve(); };
  return { render, flush, focus: () => focus(), requests, businessQueries, relationshipQueries,
    resolveCursor: (page) => resolveCursor?.(page), pageItems };
}

test('Founder Business selector reaches, selects and retains a Business beyond the first 50', async () => {
  const h = await relationshipsScreenHarness();
  h.render();
  const cleanup = h.focus();
  await h.flush();
  let tree = h.render();
  const initialError = collect(tree, (node) => node.type === 'notice').map((node) => node.props);
  assert.deepEqual(initialError, [], JSON.stringify(initialError));
  const applicationsTab = collect(tree, (node) => node.type === 'button' && textOf(node).includes('Applications'))[0];
  applicationsTab.props.onPress();
  tree = h.render();
  assert.equal(collect(tree, (node) => node.props?.accessibilityRole === 'radio').length, 50, textOf(tree));
  const loadMore = collect(tree, (node) => node.props?.accessibilityLabel === 'Load more owned Businesses')[0];
  assert.ok(loadMore);
  loadMore.props.onPress();
  await h.flush();
  tree = h.render();
  const businessButtons = collect(tree, (node) => node.props?.accessibilityRole === 'radio');
  assert.equal(businessButtons.length, 51, 'duplicate at cursor boundary is not rendered twice');
  assert.ok(businessButtons.some((node) => textOf(node).includes('Venture 50')));
  businessButtons.find((node) => textOf(node).includes('Venture 50')).props.onPress();
  tree = h.render();
  const focusAfterSelectionCleanup = h.focus();
  await h.flush();
  tree = h.render();
  const selected = collect(tree, (node) => node.props?.accessibilityRole === 'radio' && node.props.accessibilityState?.checked);
  assert.equal(selected.length, 1);
  assert.match(textOf(selected[0]), /Venture 50/);
  assert.ok(h.businessQueries.includes('?limit=50&cursor=cursor-50'));
  assert.ok(h.relationshipQueries.some(([name, options]) => name === 'listApplications' && options.businessId === 'business-50'));
  focusAfterSelectionCleanup?.();
  cleanup?.();
});

test('Founder selector exposes page retry and ignores a cursor response after Business switching', async () => {
  const retryHarness = await relationshipsScreenHarness({ failNextCursor: true });
  retryHarness.render();
  let cleanup = retryHarness.focus();
  await retryHarness.flush();
  let tree = retryHarness.render();
  collect(tree, (node) => node.type === 'button' && textOf(node).includes('Applications'))[0].props.onPress();
  tree = retryHarness.render();
  collect(tree, (node) => node.props?.accessibilityLabel === 'Load more owned Businesses')[0].props.onPress();
  await retryHarness.flush();
  tree = retryHarness.render();
  assert.ok(collect(tree, (node) => node.props?.accessibilityLabel === 'Retry loading more Businesses').length);
  collect(tree, (node) => node.props?.accessibilityLabel === 'Retry loading more Businesses')[0].props.onPress();
  await retryHarness.flush();
  tree = retryHarness.render();
  assert.equal(collect(tree, (node) => node.props?.accessibilityRole === 'radio').length, 51);
  cleanup?.();

  const staleHarness = await relationshipsScreenHarness({ deferCursor: true });
  staleHarness.render();
  cleanup = staleHarness.focus();
  await staleHarness.flush();
  tree = staleHarness.render();
  collect(tree, (node) => node.type === 'button' && textOf(node).includes('Applications'))[0].props.onPress();
  tree = staleHarness.render();
  collect(tree, (node) => node.props?.accessibilityLabel === 'Load more owned Businesses')[0].props.onPress();
  tree = staleHarness.render();
  collect(tree, (node) => node.props?.accessibilityRole === 'radio' && textOf(node).includes('Venture 1'))[0].props.onPress();
  tree = staleHarness.render();
  cleanup?.();
  cleanup = staleHarness.focus();
  await staleHarness.flush();
  staleHarness.resolveCursor({ data: [makeBusiness(50)], page: { nextCursor: null } });
  await staleHarness.flush();
  tree = staleHarness.render();
  assert.equal(collect(tree, (node) => node.props?.accessibilityRole === 'radio').length, 50);
  assert.equal(collect(tree, (node) => node.props?.accessibilityRole === 'radio' && textOf(node).includes('Venture 50')).length, 0);
  assert.equal(collect(tree, (node) => node.props?.accessibilityLabel === 'Load more owned Businesses')[0].props.disabled, false);
  cleanup?.();
});

async function dashboardHarness(api) {
  const source = fs.readFileSync(path.join(__dirname, '../src/workspace/DashboardRelationships.tsx'), 'utf8');
  const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } });
  const state = [];
  const refs = [];
  let stateIndex = 0;
  let refIndex = 0;
  let focus;
  const mocks = {
    'react/jsx-runtime': { jsx, jsxs: jsx, Fragment: 'fragment' },
    react: {
      useCallback: (callback) => callback,
      useRef(initial) { const i = refIndex++; if (!(i in refs)) refs[i] = { current: initial }; return refs[i]; },
      useState(initial) { const i = stateIndex++; if (!(i in state)) state[i] = initial; return [state[i], (next) => { state[i] = typeof next === 'function' ? next(state[i]) : next; }]; },
    },
    'expo-router': { router: { push() {} }, useFocusEffect: (callback) => { focus = callback; } },
    'react-native': { ActivityIndicator: 'spinner', Pressable: 'button', Text: 'text', View: 'view', StyleSheet: { create: (x) => x, hairlineWidth: 1 } },
    '../auth/AuthContext': { useAuth: () => ({ account: { accountId: 'participant-1' }, authenticatedFetch: async () => ({}) }) },
    '../services/relationshipApi': api,
    '../theme': { colors: { accent: 'accent', ink: 'ink', inkMuted: 'muted', line: 'line', warningSoft: 'warning' }, radius: { medium: 8 }, spacing: { small: 8, xsmall: 4, medium: 12 }, typography: { bodyLarge: 16, caption: 12 } },
  };
  const loaded = { exports: {} };
  new Function('require', 'module', 'exports', outputText)((name) => mocks[name], loaded, loaded.exports);
  const render = (props) => { stateIndex = 0; refIndex = 0; return loaded.exports.DashboardRelationships(props); };
  const flush = async () => { await Promise.resolve(); await Promise.resolve(); await Promise.resolve(); };
  return { render, flush, focus: () => focus() };
}

const activeConnection = { connectionId: 'connection-fresh', status: 'active', business: { id: 'business-1', name: 'Northstar' }, counterpartyRole: 'investor', counterparty: { displayName: 'Ayaan' } };

test('dashboard retries only the failed section, locks duplicates, preserves other roles data and drops stale results', async () => {
  for (const role of ['founder', 'investor', 'professional']) {
    let connectionAttempts = 0;
    let finishRetry;
    const api = {
      listInterests: async () => ({ items: [{ interestId: `${role}-interest`, direction: 'incoming', status: 'pending', business: { id: 'business-1', name: 'Northstar' }, participant: { displayName: 'Ayaan' } }] }),
      listApplications: async () => ({ items: [{ applicationId: `${role}-application`, status: 'shortlisted', interestedRole: 'Designer', business: { id: 'business-1', name: 'Northstar' }, applicant: { displayName: 'Nadia' } }] }),
      listConnections: () => {
        connectionAttempts += 1;
        return connectionAttempts === 1 ? Promise.reject(new Error('offline')) : new Promise((resolve) => { finishRetry = resolve; });
      },
      listDisclosureRequests: async () => ({ items: [{ authorizationId: `${role}-request`, connectionId: 'connection-fresh', state: 'pending', viewer: { role: 'investor', displayName: 'Ayaan' } }] }),
    };
    const h = await dashboardHarness(api);
    const props = { role, ...(role === 'founder' ? { businessId: 'business-1' } : {}) };
    h.render(props);
    const cleanup = h.focus();
    await h.flush();
    let tree = h.render(props);
    const content = textOf(tree);
    assert.match(content, /Unavailable.*other relationship sections are unchanged/);
    const retry = collect(tree, (node) => node.props?.accessibilityLabel === 'Retry active connections')[0];
    assert.ok(retry, `${role} has a section-specific Retry control`);
    retry.props.onPress();
    retry.props.onPress();
    tree = h.render(props);
    assert.equal(connectionAttempts, 2, 'simultaneous retry taps cause one request');
    assert.ok(collect(tree, (node) => node.type === 'spinner' && node.props?.accessibilityLabel === 'Retrying Active connections').length > 0);
    assert.match(textOf(tree), /Ayaan|Northstar/, 'successful sections remain visible during retry');
    finishRetry({ items: [activeConnection] });
    await h.flush();
    tree = h.render(props);
    assert.match(textOf(tree), /Northstar.*Review NDA & access/);
    cleanup?.();
  }

  let finishStale;
  let calls = 0;
  const api = {
    listInterests: async (_fetcher, options) => ({ items: [{ interestId: `interest-${options.direction}`, direction: options.direction === 'incoming' ? 'incoming' : 'outgoing', status: 'pending', business: { id: 'business-1', name: 'Northstar' }, participant: { displayName: 'Ayaan' } }] }),
    listApplications: async () => ({ items: [] }),
    listConnections: () => { calls += 1; return calls === 1 ? Promise.reject(new Error('offline')) : calls === 2 ? new Promise((resolve) => { finishStale = resolve; }) : Promise.resolve({ items: [] }); },
    listDisclosureRequests: async () => ({ items: [] }),
  };
  const h = await dashboardHarness(api);
  h.render({ role: 'investor' });
  const oldCleanup = h.focus();
  await h.flush();
  let tree = h.render({ role: 'investor' });
  collect(tree, (node) => node.props?.accessibilityLabel === 'Retry active connections')[0].props.onPress();
  h.render({ role: 'investor' });
  oldCleanup?.();
  h.render({ role: 'professional' });
  const newCleanup = h.focus();
  await h.flush();
  finishStale({ items: [activeConnection] });
  await h.flush();
  tree = h.render({ role: 'professional' });
  assert.doesNotMatch(textOf(tree), /connection-fresh/);
  assert.match(textOf(tree), /No recent records/);
  newCleanup?.();
});

test('Stage 3/4 help reflects server authorization, revoked and unavailable states', () => {
  assert.match(stage3AccessMessage({ authorizationState: 'pending' }), /pending Founder review/);
  assert.match(stage3AccessMessage({ authorizationState: 'pending', unavailableReason: 'Some later-stage service is unavailable' }), /pending Founder review/);
  assert.match(stage3AccessMessage({ authorizationState: 'revoked' }), /revoked/);
  assert.match(stage3AccessMessage({ authorizationState: 'none', unavailableReason: 'Status service unavailable' }), /unavailable/);
  assert.match(stage3AccessMessage({ authorizationState: 'none', stage3: { status: 'locked', available: false, active: false, canReevaluate: false, reason: 'Tier 1 required' } }), /Tier 1 required/);
  assert.doesNotMatch(stage3AccessMessage({ authorizationState: 'none', stage3: { status: 'locked', available: false, active: false, canReevaluate: false, reason: 'Protected-file controls are not yet available in Phase 06.5.' } }), /Phase 06\.5/);
  assert.match(stage3AccessMessage({ authorizationState: 'granted', stage3: { status: 'active', available: true, active: true, canReevaluate: false, reason: '' } }), /authorized.*Pitch Deck/);
  assert.match(stage4AccessMessage({ authorizationState: 'none', stage4: { status: 'revoked', accessAvailable: false, authorized: false, canAuthorize: false, canRevoke: false, reason: '' } }), /revoked/);
  assert.match(stage4AccessMessage({ authorizationState: 'granted', stage4: { status: 'authorized', accessAvailable: true, authorized: true, canAuthorize: false, canRevoke: true, reason: '' } }), /authorized.*Business Plan/);
  assert.match(stage4AccessMessage({ authorizationState: 'granted', stage4: { status: 'authorized', accessAvailable: false, authorized: true, canAuthorize: false, canRevoke: true, reason: 'Document integration unavailable' } }), /authorization is recorded.*unavailable.*Document integration/);
  assert.match(stage4AccessMessage({ authorizationState: 'pending', unavailableReason: 'Some later-stage service is unavailable' }), /pending Founder review/);
  const detail = fs.readFileSync(path.join(__dirname, '../src/app/relationships/connections/[connectionId].tsx'), 'utf8');
  assert.match(detail, /ProtectedDocumentAccess/);
  assert.doesNotMatch(detail, /Phase 06\.5 .*not implemented|will be added in Phase 06\.5/i);
});
