const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const ts = require('typescript');

function loadService() {
  const source = fs.readFileSync(path.join(__dirname, '../src/services/matchingApi.ts'), 'utf8');
  const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } });
  const module = { exports: {} };
  new Function('exports', 'require', 'module', outputText)(module.exports, require, module);
  return module.exports;
}

test('matching recommendations use only the bounded cursor contract', async () => {
  const { getMatches } = loadService();
  let request;
  const page = { status: 'ready', results: [], formulaVersion: 'participant-match-v1', nextCursor: null };
  const result = await getMatches(async (path) => { request = path; return Response.json({ data: page }); }, { limit: 10, cursor: 'opaque.value' });
  assert.deepEqual(result, page);
  const url = new URL(request, 'https://local.invalid');
  assert.equal(url.pathname, '/api/v1/matches');
  assert.equal(url.searchParams.get('limit'), '10');
  assert.equal(url.searchParams.get('cursor'), 'opaque.value');
  assert.equal(url.searchParams.has('scoreMin'), false);
});

test('matching consent writes carry the displayed disclosure version and explicit purpose', async () => {
  const { setMatchingConsent } = loadService();
  const calls = [];
  const fetcher = async (path, init) => { calls.push({ path, init }); return Response.json({ data: { status: 'granted' } }); };
  await setMatchingConsent(fetcher, { disclosureVersion: 'matching-disclosure-v1', purpose: 'profile_investor', granted: true });
  await setMatchingConsent(fetcher, { disclosureVersion: 'matching-disclosure-v1', purpose: 'business_professional', businessId: 'business-id', granted: false });
  assert.equal(calls[0].init.method, 'PUT');
  assert.deepEqual(JSON.parse(calls[0].init.body), { confirm: true, disclosureVersion: 'matching-disclosure-v1', purpose: 'profile_investor' });
  assert.equal(calls[1].init.method, 'DELETE');
  assert.match(calls[1].path, /purpose=business_professional/);
  assert.match(calls[1].path, /businessId=business-id/);
});

test('match detail URL encodes the identifier and propagates authorization failures', async () => {
  const { getMatchDetail } = loadService();
  let path;
  const body = { status: 'ready', result: { publicId: 'id' }, minimumEvidence: 70, formulaVersion: 'participant-match-v1' };
  assert.deepEqual(await getMatchDetail(async (value) => { path = value; return Response.json({ data: body }); }, 'id/with spaces'), body);
  assert.equal(path, '/api/v1/matches/id%2Fwith%20spaces');
  await assert.rejects(getMatchDetail(async () => new Response(JSON.stringify({ error: { message: 'Match not found.' } }), { status: 404 }), 'missing'), /Match not found/);
});
