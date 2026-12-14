// Run against the local Participant dev database and a completed Expo web export.
const { spawn } = require('node:child_process');
const fs = require('node:fs/promises');
const http = require('node:http');
const path = require('node:path');
const { once } = require('node:events');
const { randomUUID, randomBytes, createHash } = require('node:crypto');
const { setTimeout: delay } = require('node:timers/promises');
const WebSocket = require('ws');

const apiRoot = path.resolve(__dirname, '../../../services/api');
const expo = path.resolve(__dirname, '../.expo');
const phase = ['042', '043', '043-preapproval', '044', '044-preapproval', '045', '046', '0412', '051'].includes(process.env.BUSINESS_VISUAL_PHASE)
  ? process.env.BUSINESS_VISUAL_PHASE : '041';
const artifactPrefix = ['phase0411','phase047','phase049','phase0410','phase0410a','phase0412'].includes(process.env.BUSINESS_VISUAL_ARTIFACT) ? process.env.BUSINESS_VISUAL_ARTIFACT : phase === '042' ? 'phase042-wizard' : phase === '046' ? 'phase046' : `phase${phase}`;
const closureRun = artifactPrefix === 'phase0410a';
const evidenceRun = artifactPrefix === 'phase0410' || closureRun;
const demandRun = evidenceRun || artifactPrefix === 'phase049';
const hasRequirements = phase === '043' || phase === '044-preapproval' || phase === '045' || phase === '0412';
const root = path.join(expo, artifactPrefix + '-export');
const output = path.join(expo, artifactPrefix + '-visual');
const profile = path.join(expo, `phase${phase}-chrome-${process.pid}`);
const browserExecutable = process.env.BUSINESS_VISUAL_BROWSER ||
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';

async function wait(check, label, attempts = 120) {
  for (let index = 0; index < attempts; index++) {
    const result = await check().catch(() => null);
    if (result) return result;
    await delay(250);
  }
  throw new Error('Timed out: ' + label);
}

async function main() {
  console.log('Browser QA: loading local API and database configuration.');
  require(path.join(apiRoot, 'node_modules/dotenv')).config({ path: path.join(apiRoot, '.env'), quiet: true });
  let qaConnection;
  let qaDatabase;
  if (phase === '051') {
    if (process.env.DB_HOST !== '127.0.0.1' || process.env.DB_PORT !== '3307') throw new Error('Expected the established local MariaDB QA server.');
    const mysql = require(path.join(apiRoot, 'node_modules/mysql2/promise'));
    const base = { host: process.env.DB_HOST, port: Number(process.env.DB_PORT), user: process.env.DB_USER, password: process.env.DB_PASSWORD, multipleStatements: true };
    qaDatabase = `vault_discovery_qa_visual_${randomBytes(5).toString('hex')}`;
    qaConnection = await mysql.createConnection({ ...base, user: 'root', password: '' });
    await qaConnection.query('CREATE DATABASE ?? CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci', [qaDatabase]);
    await qaConnection.query('GRANT ALL PRIVILEGES ON ??.* TO ?@?', [qaDatabase, base.user, 'localhost']);
    await qaConnection.changeUser({ database: qaDatabase });
    process.env.DB_NAME = qaDatabase;
    const { loadMigrations, runMigrations } = require(path.join(apiRoot, 'scripts/run-migrations'));
    await runMigrations({ connection: qaConnection, migrations: await loadMigrations(), includeDemoCatalog: true, allowTemporaryM04: true, log: () => {} });
    const { DEMO_LEGAL_DOCUMENTS } = require(path.join(apiRoot, 'src/modules/auth/demo-legal-documents'));
    for (const document of DEMO_LEGAL_DOCUMENTS) await qaConnection.execute(
      `INSERT INTO legal_document_versions (doc_type,version_label,body_text,content_sha256,effective_from,retired_at) VALUES (?,?,?,?,?,NULL)`,
      [document.documentCode, document.version, document.body, document.contentSha256, document.effectiveFrom]);
    const [[industry]] = await qaConnection.execute("SELECT id,value_code FROM reference_list_entries WHERE list_code='industry' AND is_active=1 ORDER BY sort_order,id LIMIT 1");
    const [[stage]] = await qaConnection.execute("SELECT id,value_code FROM reference_list_entries WHERE list_code='business_stage' AND is_active=1 ORDER BY sort_order,id LIMIT 1");
    const ownerPublicId = randomUUID();
    const [owner] = await qaConnection.execute('INSERT INTO accounts (public_id,email,password_hash,display_name) VALUES (?,?,?,?)', [ownerPublicId, `${ownerPublicId}@fixture.example.invalid`, 'synthetic', 'Synthetic publisher']);
    const [founderRole] = await qaConnection.execute("INSERT INTO account_roles (account_id,role_code,enrolled_at) VALUES (?,'founder',UTC_TIMESTAMP(3))", [owner.insertId]);
    const rows = [];
    for (let index = 1; index <= 1050; index++) {
      const id = randomUUID();
      const businessName = `Synthetic Venture ${String(index).padStart(4, '0')}`;
      const location = index % 3 === 0 ? 'Chattogram' : 'Dhaka';
      const snapshot = { id, businessName, description: `Circular economy venture opportunity ${index}`, industry: industry.value_code, industryLabel: 'Technology', businessStage: stage.value_code, stageLabel: 'Prototype', location, businessModelSummary: 'Synthetic public model summary', marketCompetitionSummary: null, tractionValidationSummary: null };
      const json = JSON.stringify(snapshot); const digest = createHash('sha256').update(json).digest('hex');
      rows.push({ id, businessName, location, json, digest });
    }
    for (let offset = 0; offset < rows.length; offset += 150) {
      const batch = rows.slice(offset, offset + 150); const placeholders = batch.map(() => '(?,?,?,?,?,?,?,?,?,\'published\')').join(',');
      const values = batch.flatMap((row) => [row.id, founderRole.insertId, randomUUID(), randomBytes(32).toString('hex'), row.businessName, 'Synthetic opportunity description', industry.id, stage.id, row.location]);
      const [inserted] = await qaConnection.execute(`INSERT INTO businesses (public_id,owner_account_role_id,operation_key,operation_hash,business_name,description,industry_entry_id,stage_entry_id,location,status) VALUES ${placeholders}`, values);
      const submissions = batch.map((row, index) => [randomUUID(), inserted.insertId + index, 1, 'business-teaser-v1', row.json, row.digest, 'approved']);
      await qaConnection.query(`INSERT INTO business_submissions (public_id,business_id,content_revision,projection_version,snapshot_json,snapshot_sha256,status) VALUES ?`, [submissions]);
    }
    const excludedOwnerPublicId = randomUUID();
    const [excludedOwner] = await qaConnection.execute("INSERT INTO accounts (public_id,email,password_hash,status) VALUES (?,?,?,'suspended')", [excludedOwnerPublicId, `${excludedOwnerPublicId}@fixture.example.invalid`, 'synthetic']);
    const [excludedRole] = await qaConnection.execute("INSERT INTO account_roles (account_id,role_code,enrolled_at) VALUES (?,'founder',UTC_TIMESTAMP(3))", [excludedOwner.insertId]);
    const excludedStatuses = [['pending_review','pending_review'],['rejected','rejected'],['approved','approved'],['unpublished','approved'],['published','approved']];
    for (const [index, [businessStatus, submissionStatus]] of excludedStatuses.entries()) {
      const id = randomUUID(); const ownerRoleId = index === 4 ? excludedRole.insertId : founderRole.insertId;
      const snapshot = { id, businessName: `Excluded Synthetic Fixture ${index + 1}`, description: 'Must not appear in Discovery', industry: industry.value_code, industryLabel: 'Technology', businessStage: stage.value_code, stageLabel: 'Prototype', location: 'Dhaka', businessModelSummary: null, marketCompetitionSummary: null, tractionValidationSummary: null };
      const json = JSON.stringify(snapshot); const digest = createHash('sha256').update(json).digest('hex');
      const [business] = await qaConnection.execute("INSERT INTO businesses (public_id,owner_account_role_id,operation_key,operation_hash,business_name,status) VALUES (?,?,?,?,?,?)", [id, ownerRoleId, randomUUID(), randomBytes(32).toString('hex'), snapshot.businessName, businessStatus]);
      await qaConnection.execute('INSERT INTO business_submissions (public_id,business_id,content_revision,projection_version,snapshot_json,snapshot_sha256,status) VALUES (?,?,1,?,?,?,?)', [randomUUID(), business.insertId, 'business-teaser-v1', json, digest, submissionStatus]);
    }
    process.env.SESSION_PERSISTENCE_ENABLED = 'true';
    process.env.REGISTRATION_PERSISTENCE_ENABLED = 'true';
    process.env.PROFILE_ROLES_DEMO_ENABLED = 'true';
    process.env.NODE_ENV = 'development';
    process.env.JWT_ACCESS_SECRET = randomBytes(48).toString('hex');
    console.log(`Isolated browser QA schema ${qaDatabase}: 1,050 synthetic published businesses plus protected fixture schema.`);
  } else if (process.env.DB_HOST !== '127.0.0.1' || process.env.DB_PORT !== '3307' || process.env.DB_NAME !== 'vault_ventures_mobile') {
    throw new Error('Expected local Participant dev database.');
  }
  process.env.PROFILE_COMPLETION_DEMO_ENABLED = 'true';
  process.env.PROFILE_ROLES_DEMO_ENABLED = 'true';
  const mediaRun = phase === '044' || evidenceRun;
  const fixtureDirectory = mediaRun ? await fs.mkdtemp(path.join(expo, 'phase044-fixtures-')) : '';
  if (mediaRun) {
    const { imageFixture, pdfFixture } = require(path.join(apiRoot, 'test/business-file-fixtures'));
    process.env.BUSINESS_FILES_DIRECTORY = await fs.mkdtemp(path.join(expo, 'phase044-qa-storage-'));
    process.env.BUSINESS_FILES_LOCAL_ENABLED = 'true';
    process.env.BUSINESS_PDF_SYNTHETIC_QA_ENABLED = 'true';
    await fs.writeFile(path.join(fixtureDirectory, 'qa-logo.png'), await imageFixture('#216c58', 160, 160));
    await fs.writeFile(path.join(fixtureDirectory, 'qa-cover.png'), await imageFixture('#a26e32', 600, 260));
    await fs.writeFile(path.join(fixtureDirectory, 'qa-deck.pdf'), pdfFixture());
    await fs.writeFile(path.join(fixtureDirectory, 'bad-deck.pdf'), Buffer.from('Not a PDF'));
    if(closureRun)for(const filename of ['qa-extra-one.pdf','qa-extra-two.pdf','qa-extra-updated.pdf'])await fs.writeFile(path.join(fixtureDirectory,filename),pdfFixture());
  }
  const api = require(path.join(apiRoot, 'src/app'));
  const pool = require(path.join(apiRoot, 'src/config/database'));
  let failSummary = false;
  const relay = `<script>
  const originalFetch = window.fetch.bind(window);
  window.fetch = async (input, init) => {
    const url = new URL(typeof input === 'string' ? input : input.url, location.href);
    if (window.discoveryFail && url.pathname.startsWith('/api/v1/discovery/businesses')) {
      window.discoveryFail = false;
      throw new TypeError('Synthetic QA network interruption');
    }
    if (window.delayDiscovery && url.pathname === '/api/v1/discovery/businesses') {
      window.discoveryDelayStarted = true;
      await new Promise(resolve => setTimeout(resolve, 1500));
    }
    if (window.failBusinessPatch && init?.method === 'PATCH' && url.pathname.startsWith('/api/v1/me/businesses/')) {
      window.failBusinessPatch = false;
      throw new TypeError('Simulated network interruption before PATCH');
    }
    if (window.invalidBusinessCatalogue && init?.method === 'POST' && url.pathname === '/api/v1/me/businesses') {
      window.invalidBusinessCatalogue = false;
      init = { ...init, body: JSON.stringify({ ...JSON.parse(init.body), industry: 'qa-retired-value' }) };
    }
    if (window.delayFileUpload && init?.method === 'PUT' && url.pathname.includes('/files/')) {
      await new Promise(resolve => setTimeout(resolve, 2500));
    }
    const response = await originalFetch(url.pathname.startsWith('/api/v1/') ? url.pathname + url.search : input, init);
    if (init?.method === 'POST' && url.pathname.endsWith('/submissions')) {
      window.lifecycleAttempts = [...(window.lifecycleAttempts ?? []), new Headers(init.headers).get('Idempotency-Key')];
      if (window.dropSubmissionResponse && response.ok) {
        window.dropSubmissionResponse = false;
        throw new TypeError('Simulated interruption after committed submission');
      }
    }
    if (window.dropFileUpload && init?.method === 'PUT' && url.pathname.includes('/files/') && response.ok) {
      window.dropFileUpload = false;
      throw new TypeError('Simulated network interruption after successful upload');
    }
    if (window.dropBusinessCreateResponse && init?.method === 'POST' &&
        url.pathname === '/api/v1/me/businesses' && response.ok) {
      window.dropBusinessCreateResponse = false;
      throw new TypeError('Simulated network interruption after successful create');
    }
    return response;
  };
  </script>`;
  const server = http.createServer(async (req, res) => {
    const { pathname } = new URL(req.url, 'http://localhost');
    if (failSummary && pathname === '/api/v1/me/businesses/summary') {
      res.writeHead(503, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ error: { code: 'UNAVAILABLE' } }));
    }
    if (pathname.startsWith('/api/v1/')) return api(req, res);
    try {
      const file = path.extname(pathname) ? path.resolve(root, '.' + pathname) : path.join(root, 'index.html');
      if (!file.startsWith(root + path.sep)) throw new Error('Invalid asset path');
      const bytes = await fs.readFile(file);
      const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png' };
      res.setHeader('Content-Type', types[path.extname(file)] ?? 'application/octet-stream');
      res.end(file.endsWith('index.html') ? bytes.toString().replace('<head>', '<head>' + relay) : bytes);
    } catch {
      res.writeHead(404).end();
    }
  });
  let browser;
  let socket;
  try {
    await wait(() => fs.stat(path.join(root, 'metadata.json')), 'Expo export', 960);
    await fs.mkdir(output, { recursive: true });
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const origin = 'http://127.0.0.1:' + server.address().port;
    console.log('Phase 04.11 browser QA: local UI/API relay is ready.');
    async function request(endpoint, body, method, token, headers = {}) {
      const response = await fetch(origin + '/api/v1' + endpoint, {
        method, body: body && JSON.stringify(body),
        headers: { 'Content-Type': 'application/json', ...(token && { Authorization: 'Bearer ' + token }), ...headers },
      });
      if (!response.ok) throw new Error(endpoint + ' HTTP ' + response.status);
      return (await response.json()).data;
    }
    const email = 'business-qa-' + randomUUID() + '@example.invalid';
    const password = 'Demo9' + randomBytes(16).toString('hex');
    const { catalogs, documents } = await request('/auth/signup-resources');
    console.log('Phase 04.11 browser QA: signup resources loaded.');
    const startingRole = phase === '051' ? 'investor' : 'founder';
    const firstDetails = startingRole === 'founder'
      ? { name: 'QA Founder', phone: '+12025550110', location: 'Dhaka', occupation: 'Packaging engineer', industry: catalogs.industry[0].code, experience: 'Reusable packaging design.' }
      : { name: 'QA Investor', phone: '+12025550111', location: 'Dhaka', investorType: 'small_micro', minAmount: '1.00', maxAmount: '2.00', industries: [catalogs.industry[0].code], stage: catalogs.business_stage[0].code };
    await request('/auth/register', {
      email, password, roles: [startingRole],
      consents: documents.map(({ documentCode, version }) => ({ documentCode, version })),
      details: firstDetails,
    }, 'POST');
    console.log('Browser QA: first synthetic participant registered.');
    const { accessToken } = await request('/auth/login', { email, password }, 'POST');
    console.log('Browser QA: first synthetic participant signed in.');
    await request('/me/profile', phase === '051' ? { bio: 'Synthetic Investor profile for isolated Discovery QA.', involvementLevel: 'Legacy free-text involvement', involvementPreference: 'flexible' } : { bio: 'Synthetic account for Business QA.' }, 'PATCH', accessToken);
    const qaAccounts = [{ role: startingRole, email, password, accessToken }];
    if (phase === '051') {
      await request('/me/roles', { roleCode: 'professional' }, 'POST', accessToken);
      await request('/me/active-role', { roleCode: 'professional' }, 'PUT', accessToken);
      await request('/me/profile', { bio: 'Synthetic Skilled Professional profile for isolated Discovery QA.', professionalExperienceLevel: 'experienced', availabilityCommitment: 'flexible', availabilityHoursPerWeek: 0, experiences: [{ roleTitle: 'Product engineer', organisation: 'Synthetic Labs', durationMonths: 24, industryCode: catalogs.industry[0].code }] }, 'PATCH', accessToken);
      await request('/me/active-role', { roleCode: 'investor' }, 'PUT', accessToken);
    }
    if (phase === '046') {
      const business = await request('/me/businesses', { businessName: 'Readiness UI Review', industry: catalogs.industry[0].code, fundingTargetBdt: '0.00' },
        'POST', accessToken, { 'Idempotency-Key': randomUUID() });
      console.log('Phase 04.11 browser QA: Business fixture created.');
      const readinessBase = `/me/businesses/${business.id}/readiness`;
      const rubric = await request(readinessBase + '/rubric', undefined, 'GET', accessToken);
      await request(readinessBase + '/inputs', { answers: [
        { questionId: 'market_segment', answerCode: 'yes' }, { questionId: 'market_evidence', answerCode: 'none' },
        { questionId: 'model_revenue', answerCode: 'none' }, { questionId: 'model_costs', answerCode: 'yes' },
        { questionId: 'founder_experience', answerCode: 'none' },
      ], resumeFactor: 'founder_capability' }, 'PATCH', accessToken, { 'If-Match': '"0"' });
      await request(readinessBase + '/assessments', undefined, 'POST', accessToken, {
        'If-Match': '"1"', 'X-Business-Revision': '"1"',
      });
      console.log('Phase 04.11 browser QA: readiness assessment fixture created.');
      if (evidenceRun) {
        const form = new FormData();
        form.append('file', new Blob([await fs.readFile(path.join(fixtureDirectory, 'qa-deck.pdf'))], { type: 'application/pdf' }), 'qa-deck.pdf');
        form.append('stage', 'public');
        const uploaded = await fetch(origin + `/api/v1/me/businesses/${business.id}/files/pitch-deck`, { method: 'PUT', body: form,
          headers: { Authorization: 'Bearer ' + accessToken, 'If-Match': '"1"', 'Idempotency-Key': randomUUID() } });
        if (uploaded.status !== 200) throw new Error('Evidence fixture upload failed: ' + uploaded.status);
        if(closureRun){
          const replacement=new FormData();replacement.append('file',new Blob([await fs.readFile(path.join(fixtureDirectory,'qa-deck.pdf'))],{type:'application/pdf'}),'qa-deck-current.pdf');replacement.append('stage','stage_2');
          const response=await fetch(origin+`/api/v1/me/businesses/${business.id}/files/pitch-deck`,{method:'PUT',body:replacement,headers:{Authorization:'Bearer '+accessToken,'If-Match':'"2"','Idempotency-Key':randomUUID()}});
          if(response.status!==200)throw new Error('Evidence replacement failed');
        }
      }
      browser = spawn(browserExecutable, [
        '--headless=new', '--disable-gpu', '--disable-gpu-sandbox', '--disable-extensions', '--no-first-run',
        '--no-sandbox', '--remote-debugging-address=127.0.0.1', '--remote-debugging-port=0',
        '--user-data-dir=' + profile, origin + '/login',
      ], { windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'] });
      browser.stderr.on('data', (chunk) => {
        if (/FATAL|GPU process|DevTools listening|crash/i.test(chunk.toString())) console.log('Browser diagnostic:', chunk.toString().trim());
      });
      browser.on('exit', (code, signal) => console.log('Browser process exited:', code, signal));
      console.log('Phase 04.11 browser QA: launching Edge against loopback only; runner blocks sandboxed Chromium renderer/GPU processes.');
      const devtools = await wait(async () => (await fs.readFile(path.join(profile, 'DevToolsActivePort'), 'utf8')).split(/\r?\n/)[0], 'Edge startup', 240);
      const page = await wait(async () => (await (await fetch('http://127.0.0.1:' + devtools + '/json/list',
        { signal: AbortSignal.timeout(1500) })).json()).find(({ type }) => type === 'page'), 'Edge DevTools endpoint and tab', 600);
      socket = new WebSocket(page.webSocketDebuggerUrl);
      await once(socket, 'open', { signal: AbortSignal.timeout(10000) });
      let sequence = 0;
      let chooserNode;
      const waiting = new Map();
      socket.on('message', (data) => {
        const result = JSON.parse(data.toString());
        if(result.method==='Page.fileChooserOpened')chooserNode=result.params.backendNodeId;
        const finish = waiting.get(result.id); if (!finish) return;
        waiting.delete(result.id); result.error ? finish.reject(new Error(result.error.message)) : finish.resolve(result.result);
      });
      const command = (method, params = {}) => new Promise((resolve, reject) => {
        const id = ++sequence; const timeout = setTimeout(() => { waiting.delete(id); reject(new Error('Chrome command timed out: ' + method)); }, 30000);
        waiting.set(id, { resolve: (value) => { clearTimeout(timeout); resolve(value); }, reject });
        socket.send(JSON.stringify({ id, method, params }));
      });
      const evaluate = async (expression) => {
        const response = await command('Runtime.evaluate', { expression, returnByValue: true, userGesture:true });
        if (response.exceptionDetails) throw new Error(response.exceptionDetails.exception?.description ?? response.exceptionDetails.text);
        return response.result.value;
      };
      const waitText = async (value) => {try {return await wait(() => evaluate(`document.body.innerText.includes(${JSON.stringify(value)})`), value);} catch(error) {console.error(await evaluate('document.body.innerText'));throw error;}};
      const clickReady = (label) => wait(() => evaluate(`(() => {
        const button = [...document.querySelectorAll('button')].find(item => item.getClientRects().length && !item.closest('[aria-hidden="true"]') && item.textContent.trim() === ${JSON.stringify(label)});
        if (!button || button.disabled || button.getAttribute('aria-disabled') === 'true') return false;
        button.click(); return true;
      })()`), 'enabled ' + label);
      const focusField = (label) => wait(()=>evaluate(`(() => { const input=[...document.querySelectorAll('input,textarea')].find(item=>item.getClientRects().length&&!item.closest('[aria-hidden="true"]')&&!item.disabled&&item.getAttribute('aria-labelledby')===${JSON.stringify(label.toLowerCase().replaceAll(' ','-')+'-label')});if(!input)return false;input.focus();return true;})()`),'enabled field '+label);
      const captured = [];
      const capture = async (name) => {
        for (const width of [360, 390, 430]) {
          await command('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: true });
          const pageHeight = await evaluate(`Math.max(900, document.body.scrollHeight + 150, ...[...document.querySelectorAll('div')].filter(el => /auto|scroll/.test(getComputedStyle(el).overflowY)).map(el => el.scrollHeight + 150))`);
          await command('Emulation.setDeviceMetricsOverride', { width, height: pageHeight, deviceScaleFactor: 1, mobile: true });
          if (await evaluate('document.documentElement.scrollWidth') > width) throw new Error('Horizontal overflow at ' + width);
          const imageData = await command('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true });
          const filename = `${name}-${width}.png`;
          const bytes = Buffer.from(imageData.data, 'base64');
          await fs.writeFile(path.join(output, filename), bytes);
          captured.push({ filename, width, byteSize: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') });
        }
        console.log('Captured', name, 'at 360, 390 and 430 px');
      };
      await waitText('Sign in');
      const fields = await evaluate("document.querySelectorAll('input').length");
      if (fields !== 2) throw new Error('Sign-in screen is not ready');
      for (const [index, value] of [email, password].entries()) {
        await evaluate(`document.querySelectorAll('input')[${index}].focus()`);
        await command('Input.insertText', { text: value });
      }
      await evaluate("[...document.querySelectorAll('button')].find(button => button.textContent.includes('Sign in')).click()");
      await waitText('Business overview');
      await evaluate("[...document.querySelectorAll('[role=tab],button')].find(item => item.textContent.includes('Businesses')).click()");
      await waitText('Readiness UI Review');
      await evaluate("[...document.querySelectorAll('[role=button]')].find(item => item.textContent.includes('Readiness UI Review')).click()");
      await waitText('Business Details');
      if(demandRun){
        await wait(()=>evaluate("(() => {const item=[...document.querySelectorAll('[role=button]')].find(item=>item.getClientRects().length&&!item.closest('[aria-hidden=\"true\"]')&&item.getAttribute('aria-label')==='Edit professional requirements');if(!item)return false;item.click();return true;})()"),'loaded professional requirements edit action');
        await waitText('STEP 4 OF 7');
        for(const label of ['Advisory','Experienced','Part-time','Salary and equity']) await evaluate(`(() => { const item=[...document.querySelectorAll('[role=radio]')].find(item=>item.getClientRects().length&&item.textContent.trim()===${JSON.stringify(label)});if(!item)throw new Error('Demand option missing');item.click(); })()`);
        if(closureRun){
          await focusField('Founder-reported team headcount');await command('Input.insertText',{text:'3'});
          for(const value of ['Bioinformatics','Tissue engineering']){
            await focusField('Unlisted skill name');await command('Input.insertText',{text:value});await clickReady('Add unlisted skill');
          }
          await evaluate("document.querySelector('input[aria-labelledby=\"unlisted-skill-name-label\"]').scrollIntoView({block:'center'})");await capture('unlisted-required-skills');
        }
        await capture('structured-business-demand');
        await evaluate("[...document.querySelectorAll('[role=radio]')].filter(item=>item.getClientRects().length).at(-1).scrollIntoView({block:'center'})");
        await capture('structured-business-demand-options');
        if(closureRun){
          await clickReady('Continue');await waitText('STEP 5 OF 7');
          for(const label of ['Micro','Large / Standard'])await evaluate(`(() => {const item=[...document.querySelectorAll('[role=checkbox]')].find(item=>item.getClientRects().length&&item.textContent.trim()===${JSON.stringify(label)});if(!item)throw new Error('Investment mode missing');item.click();})()`);
          for(const [label,value] of [['Micro proposal (nonbinding)','Discuss a private micro proposal in a separate Deal.'],['Large / Standard proposal (nonbinding)','Discuss a private standard proposal in a separate Deal.']]){await focusField(label);await command('Input.insertText',{text:value});}
          await evaluate("[...document.querySelectorAll('[role=checkbox]')].find(item=>item.getClientRects().length&&item.textContent.trim()==='Micro').scrollIntoView({block:'start'})");await capture('private-investment-intent');
        }
        await clickReady('Save and exit');await waitText('Business overview');
        const persisted=await request(`/me/businesses/${business.id}`,undefined,'GET',accessToken);
        if(persisted.expectedInvolvement!=='advisory'||persisted.requiredExperienceLevel!=='experienced'||persisted.requiredAvailability!=='part_time'||persisted.compensationPreference!=='hybrid')throw new Error('Demand choices did not persist');
        if(closureRun&&(persisted.declaredTeamSize!=='3'||JSON.stringify(persisted.unlistedRequiredSkills)!==JSON.stringify(['Bioinformatics','Tissue engineering'])))throw new Error('Unlisted expertise/headcount did not persist');
        if(closureRun&&(JSON.stringify(persisted.acceptedInvestmentTypes)!==JSON.stringify(['large_standard','micro'])||!persisted.microProposedTerms||!persisted.largeStandardProposedTerms))throw new Error('Nonbinding intent did not persist');
        await evaluate("[...document.querySelectorAll('[role=tab],button')].find(item=>item.getClientRects().length&&item.textContent.includes('Businesses')).click()");
        await waitText('My Businesses');
        await wait(()=>evaluate("(() => {const item=[...document.querySelectorAll('[role=button]')].find(item=>item.getClientRects().length&&item.textContent.includes('Readiness UI Review'));if(!item)return false;item.click();return true;})()"),'Business after demand save');
        await waitText('Business Details');await waitText('Professional experience needed');await capture('business-demand-saved');
        if(closureRun){
          await clickReady('Continue draft');await waitText('STEP 5 OF 7');for(let step=5;step>1;step--){await clickReady('‹ Back');await waitText(`STEP ${step-1} OF 7`);}
          for(const [label,value] of [['Specific industry or specialism','Regenerative medicine'],['Stage context','Preclinical validation']]){await focusField(label);await command('Input.insertText',{text:value});}
          await evaluate("document.querySelector('[aria-labelledby=\"specific-industry-or-specialism-label\"]').scrollIntoView({block:'center'})");await capture('catalogue-specificity');
          await clickReady('Save and exit');await waitText('Business overview');
          const detail=await request(`/me/businesses/${business.id}`,undefined,'GET',accessToken);if(detail.industryDetail!=='Regenerative medicine'||detail.stageDetail!=='Preclinical validation'||detail.unlistedRequiredSkills.length!==2)throw new Error('Catalogue context persistence failed');
          await evaluate("[...document.querySelectorAll('[role=tab],button')].find(item=>item.getClientRects().length&&item.textContent.includes('Businesses')).click()");await waitText('My Businesses');
          await wait(()=>evaluate("(() => {const item=[...document.querySelectorAll('[role=button]')].find(item=>item.getClientRects().length&&item.textContent.includes('Readiness UI Review'));if(!item)return false;item.click();return true;})()"),'Business after specificity save');await waitText('Regenerative medicine');
          await clickReady('Choose analysis sources');
          for(const label of ['Business name','Customer problem','Include aggregate Readiness context (no raw answers or exact funding)'])await evaluate(`(() => {const item=[...document.querySelectorAll('[role=checkbox]')].find(item=>item.getClientRects().length&&item.textContent.trim()===${JSON.stringify(label)});if(!item)throw new Error('Analysis choice missing');item.click();})()`);
          await clickReady('Preview selected sources');await waitText('Private analysis source preview');await waitText('No data was sent to an AI provider.');
          await evaluate("[...document.querySelectorAll('*')].find(item=>item.getClientRects().length&&item.children.length===0&&item.textContent.trim()==='Private analysis source preview').scrollIntoView({block:'start'})");await capture('private-analysis-source-preview');
          const source=await request(`/me/businesses/${business.id}/analysis/source-preview`,{selectedFields:['businessName'],includeReadiness:true},'POST',accessToken);
          if(source.providerAvailable||source.consentRecorded||Object.keys(source.source.business).join()!=='businessName'||['fundingTargetBdt','microProposedTerms','answers','evidence'].some(key=>JSON.stringify(source.source).includes('"'+key+'"')))throw new Error('Analysis source privacy boundary failed');
          await clickReady('Manage media and documents');await waitText('Additional private documents');
          await command('Page.enable');await command('Page.setInterceptFileChooserDialog',{enabled:true});
          const chooseDocument=async(label,filename)=>{chooserNode=undefined;await clickReady(label);const node=await wait(async()=>chooserNode,'actual document chooser');await command('DOM.setFileInputFiles',{backendNodeId:node,files:[path.join(fixtureDirectory,filename)]});await waitText('Selected · '+filename);};
          await chooseDocument('Add another Pitch Deck','qa-extra-one.pdf');await clickReady('Stage 2');await clickReady('Upload Pitch deck');await wait(()=>request(`/me/businesses/${business.id}/documents`,undefined,'GET',accessToken).then(page=>page.documents.length===1),'first collection document');
          await chooseDocument('Add another Business Plan','qa-extra-two.pdf');await clickReady('Stage 3');await clickReady('Upload Business plan');await wait(()=>request(`/me/businesses/${business.id}/documents`,undefined,'GET',accessToken).then(page=>page.documents.length===2),'second collection document');
          await evaluate("[...document.querySelectorAll('*')].find(item=>item.getClientRects().length&&item.children.length===0&&item.textContent.trim()==='Additional private documents').scrollIntoView({block:'start'})");await capture('multiple-private-documents');
          await chooseDocument('Replace document qa-extra-one.pdf','qa-extra-updated.pdf');await clickReady('Stage 4');await clickReady('Upload Pitch deck');
          await wait(()=>request(`/me/businesses/${business.id}/documents`,undefined,'GET',accessToken).then(page=>page.documents.some(item=>item.filename==='qa-extra-updated.pdf'&&item.version===2)),'immutable collection replacement');
          await clickReady('Versions of qa-extra-updated.pdf');await waitText('Document version history');await waitText('Version 1 · qa-extra-one.pdf');
          await evaluate("[...document.querySelectorAll('*')].find(item=>item.getClientRects().length&&item.children.length===0&&item.textContent.trim()==='Document version history').scrollIntoView({block:'start'})");await capture('collection-version-lineage');
          const downloads=path.join(fixtureDirectory,'closure-downloads');await fs.mkdir(downloads,{recursive:true});await command('Browser.setDownloadBehavior',{behavior:'allow',downloadPath:downloads});await clickReady('Download document qa-extra-updated.pdf');await waitText('PDF download requested');await wait(async()=>(await fs.readFile(path.join(downloads,'qa-extra-updated.pdf'))).equals(await fs.readFile(path.join(fixtureDirectory,'qa-extra-updated.pdf'))),'actual collection PDF bytes');await capture('collection-authorized-download');
          await clickReady('Remove document qa-extra-updated.pdf');await clickReady('Confirm removal');await wait(()=>request(`/me/businesses/${business.id}/documents`,undefined,'GET',accessToken).then(page=>page.documents.length===1&&page.documents[0].filename==='qa-extra-two.pdf'),'collection detach');
          await capture('collection-detached');
          await clickReady('Hide file management');
        }
      }
      await waitText('View readiness details');
      await evaluate("[...document.querySelectorAll('button')].find(button => button.textContent.includes('View readiness details')).click()");
      await waitText('Assessment incomplete');
      await capture('readiness-incomplete-result');
      await evaluate("[...document.querySelectorAll('button')].find(button => button.textContent.includes('Reassess')).click()");
      // Reassessment resumes the saved checkpoint (factor 5), not factor 1.
      await waitText('Factor 5 of 8');
      for (let factor = 5; factor > 1; factor--) {
        await clickReady('Previous factor');
        await waitText(`Factor ${factor - 1} of 8`);
      }
      for (let factor = 1; factor <= 8; factor++) {
        await waitText(`Factor ${factor} of 8`);
        await evaluate(`(() => { const groups=[...document.querySelectorAll('[role=radiogroup]')]; groups.forEach(group=>{ const options=group.querySelectorAll('[role=radio]'); options.item(${factor === 1 ? '0' : 'options.length-1'})?.click(); }); })()`);
        if (factor < 8) await clickReady('Continue');
      }
      await capture('readiness-mixed-score-questionnaire');
      await clickReady('Calculate assessment');
      await waitText('Needs attention');
      await capture('readiness-mixed-score-result');
      await evaluate("[...document.querySelectorAll('button')].find(button => button.textContent.includes('History')).click()");
      await waitText('Readiness rubric 1');
      await capture('readiness-history');
      await evaluate("[...document.querySelectorAll('[role=button]')].find(button => button.textContent.includes('Score') && button.textContent.includes('/100')).click()");
      await waitText('Historical result');
      await capture('readiness-historical-detail');
      if(evidenceRun){await clickReady('Show scoring evidence');await waitText('Weight 12.5%');await waitText('Contribution');await evaluate("[...document.querySelectorAll('*')].find(item=>item.getClientRects().length&&item.children.length===0&&item.textContent.trim().startsWith('Weight 12.5%')).scrollIntoView({block:'start'})");await capture('readiness-factor-evidence');}
      if(demandRun){await clickReady('View source answers');await waitText('Saved answers');await waitText('Have you identified a specific target customer segment?');await evaluate("[...document.querySelectorAll('*')].find(item=>item.getClientRects().length&&item.children.length===0&&item.textContent.trim().startsWith('Saved answers · revision')).scrollIntoView({block:'start'})");await capture('readiness-source-answers');}
      await clickReady('Back to Business');
      await waitText('Publication & review');
      await capture('publication-eligibility-missing');
      const savedBusiness=await request(`/me/businesses/${business.id}`,undefined,'GET',accessToken);
      const stage=catalogs.business_stage?.[0]?.code ?? 'prototype';
      await request(`/me/businesses/${business.id}`,{description:'Reusable packaging pilot for local retailers',businessStage:stage,location:'Dhaka'},'PATCH',accessToken,{'If-Match':`"${savedBusiness.revision}"`});
      await pool.execute('UPDATE accounts SET email_verified_at=UTC_TIMESTAMP(3) WHERE email=?',[email]);
      await clickReady('‹ Back');
      await waitText('My Businesses');
      await wait(()=>evaluate("(() => { const item=[...document.querySelectorAll('[role=button]')].find(item => item.getClientRects().length && !item.closest('[aria-hidden=\"true\"]') && item.textContent.includes('Readiness UI Review')); if(!item)return false;item.click();return true; })()"),'owned Business row');
      await waitText('Publication & review');
      await clickReady('Preview public text');
      await waitText('PRIVATE PREVIEW');
      await capture('business-public-preview');
      await clickReady('Submit for review');
      await waitText('Submit this saved Business revision?');
      await capture('submission-confirmation');
      if(evidenceRun)await evaluate('window.dropSubmissionResponse=true');
      await clickReady('Confirm');
      if(evidenceRun){
        await waitText('Retry same lifecycle action');await capture('submission-uncertain-recovery');
        await clickReady('Retry same lifecycle action');
        await waitText('Status: Pending review');
        const keys=await evaluate('window.lifecycleAttempts');
        if(keys.length!==2||!keys[0]||keys[0]!==keys[1])throw new Error('Lifecycle retry changed its operation identity');
        const events=await request(`/me/businesses/${business.id}/lifecycle/history`,undefined,'GET',accessToken);
        if(events.length!==1)throw new Error('Lifecycle retry duplicated committed history');
      }
      await waitText('Status: Pending review');
      const visibleBody=await evaluate("[...document.querySelectorAll('div')].filter(el=>el.getClientRects().length&&!el.closest('[aria-hidden=\"true\"]')&&el.children.length===0).map(el=>el.textContent).join(' ')");
      if(/\bDRAFT\b/.test(visibleBody))throw new Error('Pending details still displays Draft badge');
      await capture('submitted-business-status');
      if(evidenceRun){
        await clickReady('Manage media and documents');await waitText('File changes are locked');
        const badControl=await evaluate("[...document.querySelectorAll('button')].some(item=>item.getClientRects().length&&!item.closest('[aria-hidden=\"true\"]')&&/^(Select|Replace|Remove) (Business logo|Cover photo|Pitch deck|Business plan)$|^Add another (Pitch Deck|Business Plan)$|^(Replace|Remove) document /.test(item.textContent.trim())&&!item.disabled&&item.getAttribute('aria-disabled')!=='true')");
        if(badControl)throw new Error('Locked Business exposes an enabled file mutation');
        await evaluate("[...document.querySelectorAll('*')].find(item=>item.getClientRects().length&&item.children.length===0&&item.textContent.trim().startsWith('File changes are locked')).scrollIntoView({block:'start'})");
        await capture('locked-business-files');
        await clickReady('Download Pitch deck');
        await waitText('PDF download requested');
        await clickReady('View file access history');await waitText('Authorized file release requests.');await waitText('SHA-256:');
        await evaluate("[...document.querySelectorAll('*')].find(item=>item.getClientRects().length&&item.children.length===0&&item.textContent.trim().startsWith('Authorized file release requests.')).scrollIntoView({block:'start'})");
        await capture('private-file-access-history');
        const access=await request(`/me/businesses/${business.id}/files/access-history`,undefined,'GET',accessToken);
        if(access.items.length!==(closureRun?2:1)||access.items[0].filename!==(closureRun?'qa-deck-current.pdf':'qa-deck.pdf'))throw new Error('Browser downloads did not persist the exact expected access events');
        if(closureRun){await clickReady('View file version history');await waitText('Retained previous file');await waitText('Current file');await evaluate("[...document.querySelectorAll('*')].find(item=>item.getClientRects().length&&item.children.length===0&&item.textContent.trim().startsWith('Retained file metadata.')).scrollIntoView({block:'start'})");await capture('retained-evidence-versions');}
      }
      await clickReady('Lifecycle history');
      await waitText('Submitted for review');
      await capture('business-lifecycle-history');
      await clickReady('Withdraw submission');await clickReady('Confirm');await waitText('Status: Draft');
      await capture('withdrawn-business-draft');
      await clickReady('‹ Back');await waitText('My Businesses');await capture('my-businesses');
      await evaluate("[...document.querySelectorAll('[role=tab],button')].find(item=>item.getClientRects().length&&item.textContent.includes('Dashboard')).click()");
      await waitText('Business overview');await capture('founder-dashboard');
      const roleControl = (label) => wait(() => evaluate(`(() => {
        const target = [...document.querySelectorAll('button,[role=button]')].find(item => item.getClientRects().length &&
          (item.getAttribute('aria-label') === ${JSON.stringify(label)} || item.textContent.includes(${JSON.stringify(label)})));
        if (!target || target.disabled || target.getAttribute('aria-disabled') === 'true') return false;
        target.click(); return true;
      })()`), 'role control ' + label);
      const openRoleManagement = async (active) => {
        await roleControl('Manage workspace roles, active: ' + active);
        await waitText('Roles');
      };
      const enroll = async (label) => {
        await roleControl('Add ' + label);
        await waitText('Add ' + label + '?');
        await roleControl('Confirm role enrollment');
        await waitText(label + ' added.');
        await roleControl('Switch to ' + label);
        await waitText('Now active as ' + label + '.');
      };
      const investorStage = catalogs.business_stage?.[0]?.code;
      const investorRisk = (await request('/reference-data/risk_level', undefined, 'GET', accessToken))[0]?.code;
      if (!investorStage || !investorRisk || !catalogs.industry?.[0]?.code) throw new Error('Required Investor reference choices are unavailable.');
      await openRoleManagement('Founder');
      await enroll('Investor');
      await request('/me/profile', {
        displayName: 'QA Investor', bio: 'Synthetic profile for Phase 04.11 visual verification.',
        investorType: 'small_micro', availableAmount: '250000', minAmount: '50000', maxAmount: '150000',
        locationPreference: 'Dhaka', industries: [catalogs.industry[0].code], stagePreference: investorStage, riskPreference: investorRisk,
      }, 'PATCH', accessToken, { 'X-Profile-Role': 'investor' });
      await roleControl('Back to home');
      await waitText('INVESTOR WORKSPACE');
      await waitText('Declared investment budget');
      await capture('investor-dashboard');
      const skill = catalogs.skill?.[0]?.code;
      const proficiency = catalogs.skill_proficiency?.[0]?.code;
      if (!skill || !proficiency) throw new Error('Required Skilled Professional catalog choices are unavailable.');
      await openRoleManagement('Investor');
      await enroll('Skilled Professional');
      await request('/me/profile', {
        displayName: 'QA Professional', bio: 'Synthetic profile for Phase 04.11 visual verification.',
        experiences: [{ roleTitle: 'Service Designer', organisation: 'QA Studio', durationMonths: 18 }],
        projects: [{ title: 'Service onboarding study', contribution: 'Led participant research', year: 2026, skillCodes: [skill] }],
        skills: [{ code: skill, proficiency }], primarySkillCodes: [skill], availabilityHoursPerWeek: 24,
        availableFrom: '2027-01-15', compensationType: 'salary', compensationMin: '40000', compensationMax: '60000',
      }, 'PATCH', accessToken, { 'X-Profile-Role': 'professional' });
      await roleControl('Back to home');
      await waitText('SKILLED PROFESSIONAL');
      await waitText('Expertise & portfolio');
      await capture('professional-dashboard');
      const audit = await evaluate(`(() => [...document.querySelectorAll('button,[role=button],[role=tab],[role=radio],[role=checkbox],input,textarea,[role=link],a')].filter(el=>el.getClientRects().length&&!el.closest('[aria-hidden="true"]')).map(el=>{const r=el.getBoundingClientRect();return {tag:el.tagName,role:el.getAttribute('role'),label:(el.getAttribute('aria-label')||el.getAttribute('aria-labelledby')&&document.getElementById(el.getAttribute('aria-labelledby'))?.textContent||el.innerText||el.value||el.placeholder||el.title||'').trim().slice(0,100),width:Math.round(r.width),height:Math.round(r.height)}}))()`);
      await fs.writeFile(path.join(output,'accessibility-audit.json'),JSON.stringify({method:'Rendered DOM accessible-name heuristic and visible target dimensions',viewportWidths:[360,390,430],screens:[{route:'professional-dashboard',controls:audit}]},null,2));
      await roleControl('Manage workspace roles, active: Skilled Professional');
      await waitText('Roles');
      await capture('profile-roles');
      await roleControl('Edit profile');
      await waitText('Edit profile');
      await capture('edit-profile');
      await roleControl('Back');
      await waitText('Profile');
      await roleControl('Account settings');
      await waitText('Account settings');
      await capture('account-settings');
      await roleControl('Terms and simulation disclosure');
      await waitText('Version');
      await capture('account-legal-resources');
      await roleControl('Help with your account');
      await waitText('Where do I manage my roles?');
      await roleControl('Identity verification status');
      await waitText('Identity review');
      await waitText('Contact verification');
      await capture('identity-verification');
      await roleControl('Go back');
      await waitText('Account settings');
      // Registration fixture is already email-verified; settings correctly omits verification action.
      await roleControl('Go back');
      await waitText('Profile');
      await roleControl('Account settings');
      await waitText('Account settings');
      await roleControl('Change password');
      await waitText('Change password');
      await capture('change-password');
      await fs.writeFile(path.join(output,'manifest.json'),JSON.stringify({artifact:artifactPrefix,
        platform:'Microsoft Edge exported web',widths:[360,390,430],accessibilityAudit:'accessibility-audit.json',
        exportMetadataSha256:createHash('sha256').update(await fs.readFile(path.join(root,'metadata.json'))).digest('hex'),
        screenshots:captured},null,2));
      console.log('Readiness human-readable missingness, mixed score, weak factors and history captured.');
      return;
    }

    browser = spawn(browserExecutable, [
      '--headless=new', '--disable-gpu', '--disable-gpu-sandbox', '--disable-extensions', '--no-first-run',
      '--no-sandbox', '--remote-debugging-address=127.0.0.1', '--remote-debugging-port=0',
      '--user-data-dir=' + profile, origin + '/login',
    ], { windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'] });
    browser.stderr.on('data', (chunk) => {
      if (/FATAL|GPU process|DevTools listening|crash/i.test(chunk.toString())) console.log('Browser diagnostic:', chunk.toString().trim());
    });
    browser.on('exit', (code, signal) => console.log('Browser process exited:', code, signal));
    const port = await wait(async () => (await fs.readFile(path.join(profile, 'DevToolsActivePort'), 'utf8')).split(/\r?\n/)[0], 'Edge startup', 240);
    const tab = await wait(async () => (await (await fetch('http://127.0.0.1:' + port + '/json/list',
      { signal: AbortSignal.timeout(1500) })).json()).find(({ type }) => type === 'page'), 'Edge DevTools endpoint and tab', 600);
    socket = new WebSocket(tab.webSocketDebuggerUrl);
    await once(socket, 'open', { signal: AbortSignal.timeout(10000) });
    await new Promise((resolve, reject) => {
      const command = JSON.stringify({ id: -1, method: 'Runtime.enable' });
      const onMessage = (data) => {
        const message = JSON.parse(data.toString());
        if (message.id !== -1) return;
        socket.off('message', onMessage);
        message.error ? reject(new Error(message.error.message)) : resolve();
      };
      socket.on('message', onMessage);
      socket.send(command);
    });
    let id = 0;
    const pending = new Map();
    socket.on('message', (data) => {
      const result = JSON.parse(data.toString());
      if (result.method === 'Page.fileChooserOpened') chooserNode = result.params.backendNodeId;
      if (result.method === 'Runtime.exceptionThrown') console.error('Browser runtime exception:', result.params.exceptionDetails.exception?.description ?? result.params.exceptionDetails.text);
      const callback = pending.get(result.id);
      if (!callback) return;
      pending.delete(result.id);
      if (result.error) callback.reject(new Error(result.error.message));
      else callback.resolve(result.result);
    });
    function rpc(method, params = {}) {
      return new Promise((resolve, reject) => {
        const command = ++id;
        const timeout = setTimeout(() => { pending.delete(command); reject(new Error('Chrome command timed out: ' + method)); }, 30000);
        pending.set(command, {
          resolve: (value) => { clearTimeout(timeout); resolve(value); },
          reject: (error) => { clearTimeout(timeout); reject(error); },
        });
        socket.send(JSON.stringify({ id: command, method, params }));
      });
    }
    const evalJS = async (expression) => (await rpc('Runtime.evaluate', { expression, returnByValue: true, userGesture: true })).result.value;
    const contains = (value) => wait(() => evalJS(`document.body.innerText.includes(${JSON.stringify(value)})`), value);
    let chooserNode;
    const click = (value) => wait(() => evalJS(`(() => {
      const target = [...document.querySelectorAll('button,[role=button],[role=tab],[role=radio],[role=checkbox]')]
        .find(el => el.getClientRects().length && (el.textContent.includes(${JSON.stringify(value)})
          || el.getAttribute('aria-label') === ${JSON.stringify(value)}));
      if (!target) return false;
      target.click(); return true;
    })()`), 'click ' + value);
    const clickReady = (label) => wait(() => evalJS(`(() => {
      const button = [...document.querySelectorAll('button')].find(item => item.getClientRects().length
        && !item.closest('[aria-hidden="true"]') && item.textContent.trim() === ${JSON.stringify(label)});
      if (!button || button.disabled || button.getAttribute('aria-disabled') === 'true') return false;
      button.click(); return true;
    })()`), 'enabled ' + label);
    const dimensions = (width, height) => rpc('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: true });
    async function captures(name) {
      for (const width of [360, 390, 430]) {
        await dimensions(width, 900);
        const height = await evalJS(`Math.max(900, ...[...document.querySelectorAll('div')]
          .filter(el => /auto|scroll/.test(getComputedStyle(el).overflowY)).map(el => el.scrollHeight + 150))`);
        await dimensions(width, height);
        await delay(180);
        if (await evalJS('document.documentElement.scrollWidth') > width) throw new Error('Horizontal overflow at ' + width);
        const { data } = await rpc('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true });
        await fs.writeFile(path.join(output, `${name}-${width}.png`), Buffer.from(data, 'base64'));
      }
      await dimensions(390, 900);
      console.log('Captured', name, 'at 360, 390 and 430 px');
    }
    async function signIn(signInEmail = email, signInPassword = password) {
    if (phase !== '045' && phase !== '046') await rpc('Page.navigate', { url: origin + '/login' });
      await wait(() => evalJS("document.querySelectorAll('input').length === 2"), 'sign-in fields');
      for (const [index, value] of [signInEmail, signInPassword].entries()) {
        await evalJS(`document.querySelectorAll('input')[${index}].focus()`);
        await rpc('Input.insertText', { text: value });
      }
      await click('Sign in');
      await contains(phase === '051' ? 'Discover' : 'Business overview');
    }
    await dimensions(390, 900);
    await signIn();
    if (phase === '051') {
      const [viewer] = await qaConnection.execute('SELECT id FROM accounts WHERE email=?', [email]);
      const [[serverVersion]] = await qaConnection.query('SELECT VERSION() AS version');
      const { parseQuery, searchConditions } = require(path.join(apiRoot, 'src/modules/discovery/businesses'));
      const queryScenarios = [
        ['search', '?q=Circular&limit=20'],
        ['multi-facet-filter', `?industry=${encodeURIComponent(catalogs.industry[0].code)}&stage=${encodeURIComponent(catalogs.business_stage[0].code)}&location=Dhaka&limit=20`],
      ];
      const timings = {}; const eligibleCounts = {};
      for (const size of [100, 500, 1050]) {
        await qaConnection.execute("UPDATE businesses SET status=IF(id<=?,'published','unpublished') WHERE id BETWEEN 1 AND 1050", [size]);
        await qaConnection.query('ANALYZE TABLE businesses,business_submissions');
        eligibleCounts[size] = size;
        for (const [label, suffix] of queryScenarios) {
          const samples = [];
          for (let index = 0; index < 40; index++) {
            const startTime = performance.now();
            const response = await fetch(origin + '/api/v1/discovery/businesses' + suffix, { headers: { Authorization: 'Bearer ' + accessToken } });
            if (!response.ok) throw new Error(`Performance sample ${label} returned HTTP ${response.status}`);
            await response.json(); if (index >= 5) samples.push(performance.now() - startTime);
          }
          samples.sort((a,b)=>a-b);
          timings[`${label}_${size}`] = { eligibleRows: size, samples: samples.length, medianMs: Number(samples[Math.floor(samples.length * .5)].toFixed(2)), p95Ms: Number(samples[Math.floor(samples.length * .95)].toFixed(2)), minMs: Number(samples[0].toFixed(2)), maxMs: Number(samples.at(-1).toFixed(2)) };
        }
        const paginationStart = await (await fetch(origin + '/api/v1/discovery/businesses?sort=name&limit=20', { headers: { Authorization: 'Bearer ' + accessToken } })).json();
        const pageSamples = [];
        for (let index = 0; index < 35; index++) {
          const cursor = encodeURIComponent(paginationStart.page.nextCursor);
          const startTime = performance.now(); const response = await fetch(origin + `/api/v1/discovery/businesses?sort=name&limit=20&cursor=${cursor}`, { headers: { Authorization: 'Bearer ' + accessToken } });
          if (!response.ok) throw new Error('Pagination benchmark request failed'); await response.json(); if (index >= 5) pageSamples.push(performance.now() - startTime);
        }
        pageSamples.sort((a,b)=>a-b); timings[`cursorPagination_${size}`] = { eligibleRows: size, samples: pageSamples.length, medianMs: Number(pageSamples[Math.floor(pageSamples.length*.5)].toFixed(2)), p95Ms: Number(pageSamples[Math.floor(pageSamples.length*.95)].toFixed(2)) };
      }
      await qaConnection.execute("UPDATE businesses SET status='published' WHERE id BETWEEN 1 AND 1050");
      await qaConnection.query('ANALYZE TABLE businesses,business_submissions');
      const filtered = parseQuery({ q: 'circular', industry: catalogs.industry[0].code, stage: catalogs.business_stage[0].code, location: 'Dhaka', limit: '20' });
      const { clauses, params } = searchConditions(filtered, viewer[0].id);
      const from = `FROM businesses b JOIN account_roles owner_role ON owner_role.id=b.owner_account_role_id JOIN accounts owner ON owner.id=owner_role.account_id JOIN business_submissions s ON s.business_id=b.id`;
      const [pagePlan] = await qaConnection.execute(`EXPLAIN SELECT b.public_id ${from} WHERE ${clauses.join(' AND ')} ORDER BY s.created_at DESC,b.public_id ASC LIMIT ?`, [...params, 21]);
      const [countPlan] = await qaConnection.execute(`EXPLAIN SELECT COUNT(*) ${from} WHERE ${clauses.join(' AND ')}`, params);
      const [businessIndexes] = await qaConnection.query('SHOW INDEX FROM businesses');
      const [submissionIndexes] = await qaConnection.query('SHOW INDEX FROM business_submissions');
      const [eligible] = await qaConnection.execute("SELECT COUNT(*) AS count FROM businesses WHERE status='published'");
      const performanceEvidence = { engine: serverVersion.version, host: 'Local XAMPP MariaDB loopback; isolated random QA schema', eligibleCounts, lifecycleExcludedFixtures: 5, phaseFixtureTotal: 1055, scaleDatasetMethod: 'Rows above the sampled scale were temporarily given valid unpublished status in this isolated QA schema, then restored to published after each scaling series.', queryCountPerListRequest: 'Five observed application reads: session principal, held roles, active role, result page, total count; excluding connection setup.', timings, memoryRssBeforeMb: Math.round(process.memoryUsage().rss/1048576), pageExecutionPlan: pagePlan, countExecutionPlan: countPlan, businessIndexes, submissionIndexes };
      await fs.writeFile(path.join(output, 'performance-and-query-plans.json'), JSON.stringify(performanceEvidence, null, 2));
      const scenarios = [];
      const audit = [];
      const fill = async (label, value) => {
        await wait(() => evalJS(`(() => {const el=[...document.querySelectorAll('input,textarea')].find(x=>x.getClientRects().length&&(x.getAttribute('aria-label')===${JSON.stringify(label)}||x.getAttribute('placeholder')===${JSON.stringify(label)}));if(!el)return false;el.focus();return true})()`), 'field ' + label);
        await rpc('Input.insertText', { text: value });
      };
      const clearAndFill = async (label, value) => {
        await wait(() => evalJS(`(() => {const el=[...document.querySelectorAll('input,textarea')].find(x=>x.getClientRects().length&&(x.getAttribute('aria-label')===${JSON.stringify(label)}||x.getAttribute('placeholder')===${JSON.stringify(label)}));if(!el)return false;el.focus();el.select();return true})()`), 'field ' + label);
        await rpc('Input.insertText', { text: value });
      };
      const screenAudit = async (name) => {
        for (const width of [360,390,430]) {
          await dimensions(width, 900);
          audit.push({ scenario: name, viewport: await evalJS('({width:innerWidth,scrollWidth:document.documentElement.scrollWidth,scrollHeight:document.body.scrollHeight})'), unnamedControls: await evalJS(`[...document.querySelectorAll('button,input,textarea,[role=button],[role=tab],[role=radio],[role=checkbox]')].filter(el=>el.getClientRects().length&&!el.getAttribute('aria-label')&&!el.getAttribute('aria-labelledby')&&!el.labels?.length&&!el.textContent.trim()&&!el.getAttribute('placeholder')&&!el.getAttribute('title')).length`), smallTargets: await evalJS(`[...document.querySelectorAll('button,[role=button],[role=tab],[role=radio],[role=checkbox]')].filter(el=>{const r=el.getBoundingClientRect();return r.width>0&&r.height>0&&(r.width<24||r.height<24)}).length`) });
        }
        await dimensions(390,900);
      };
      const record = async (name) => { await captures(name); scenarios.push({ scenario: name, widths: [360,390,430], files: [360,390,430].map((width) => `${name}-${width}.png`) }); await screenAudit(name); };
      async function discoverWorkflow(roleName) {
        await click('Dashboard'); await contains('Discover'); await click('Discover'); await contains('Discover businesses');
        await record(`${roleName}-discovery-list`);
        await fill('Search businesses', 'Venture 00'); await clickReady('Search'); await contains('published businesses'); await record(`${roleName}-keyword-search`);
        await click('Filters'); await contains('Business filters'); await record(`${roleName}-filter-sheet`);
        const industryLabel = catalogs.industry[0].label; const stageLabel = catalogs.business_stage[0].label;
        await click(industryLabel); await click(stageLabel); await fill('Filter by location', 'Dhaka');
        await clickReady('Show businesses'); await contains('industry:'); await contains('stage:'); await record(`${roleName}-multiple-filters`);
        await click('Sort: Recently submitted'); await contains('Business name');
        await record(`${roleName}-sorting`);
        await wait(() => evalJS(`(() => { const label=[...document.querySelectorAll('*')].find(el=>el.getClientRects().length&&el.children.length===0&&el.textContent.trim()==='Load more');if(!label)return false;const button=label.closest('button,[role=button]')||label.parentElement;if(!button)return false;button.scrollIntoView();button.click();return true})()`), 'load more page');
        await delay(600); await record(`${roleName}-pagination`);
        await wait(() => evalJS(`(() => { const link=[...document.querySelectorAll('[role=link],button')].find(el=>el.getClientRects().length&&el.textContent.includes('View profile'));if(!link)return false;link.click();return true})()`), 'open business teaser');
        await contains('STAGE 1 DISCLOSURE'); await record(`${roleName}-business-detail`);
        await click('Back to Discovery'); await contains('industry:'); await contains('stage:'); await record(`${roleName}-back-preserved-filters`);
        await clearAndFill('Search businesses', 'zz-no-published-business-can-match-qa'); await clickReady('Search'); await contains('No published businesses found'); await record(`${roleName}-empty-state`);
        await clearAndFill('Search businesses', 'Venture'); await evalJS('window.discoveryFail = true'); await clickReady('Search'); await contains('Synthetic QA network interruption'); await record(`${roleName}-network-error`);
        await click('Retry'); await contains('published businesses'); await record(`${roleName}-retry`);
      }
      await discoverWorkflow('investor');
      await evalJS('window.delayDiscovery = true; window.discoveryDelayStarted = false');
      await clearAndFill('Search businesses', 'stale role response fixture'); await clickReady('Search');
      await wait(() => evalJS('window.discoveryDelayStarted === true'), 'delayed Discovery response before role switch');
      await click('Profile'); await contains('Investment preferences'); await click('Edit investment preferences'); await contains('Preferred involvement'); await contains('Flexible'); await record('investor-profile-alignment');
      await click('Back'); await contains('Investment preferences'); await click('Manage roles'); await contains('Currently active'); await click('Switch'); await contains('Now active'); await click('Dashboard'); await contains('Discover');
      await evalJS('window.discoveryDelayStarted = false'); await click('Discover'); await contains('Discover businesses');
      await wait(() => evalJS('window.discoveryDelayStarted === true'), 'reauthorized Discovery response after role switch');
      if (await evalJS("document.body.innerText.includes('Synthetic Venture')")) throw new Error('Stale Investor results remained visible after switching active role.');
      await evalJS('window.delayDiscovery = false'); await contains('published businesses');
      await discoverWorkflow('professional');
      await click('Profile'); await contains('Professional skills'); await click('Edit professional details'); await contains('Availability commitment'); await contains('Professional experience'); await contains('Skill proficiency level'); await record('professional-profile-alignment');
      await fs.writeFile(path.join(output, 'screenshot-index.json'), JSON.stringify({ artifact: 'phase051', testDatabase: 'isolated synthetic MariaDB schema', viewportWidths: [360,390,430], scenarios, accessibilityAudit: audit }, null, 2));
      await fs.writeFile(path.join(output, 'manifest.json'), JSON.stringify({ artifact: 'phase051', platform: 'Microsoft Edge isolated local API browser QA', exportMetadataSha256: createHash('sha256').update(await fs.readFile(path.join(root, 'metadata.json'))).digest('hex'), screenshots: scenarios }, null, 2));
      performanceEvidence.memoryRssAfterMb = Math.round(process.memoryUsage().rss/1048576);
      await fs.writeFile(path.join(output, 'performance-and-query-plans.json'), JSON.stringify(performanceEvidence, null, 2));
      console.log('Phase 05.1 Discovery and profile alignment browser evidence captured at 360, 390 and 430 px.');
      return;
    }
    await contains('Start your first Business');
    await captures('home-empty');
    if (mediaRun) {
      const label = 'Harbor Packaging';
      await click('+ New Business');
      await contains('STEP 1 OF 7');
      await contains('Business Basics');
      await evalJS("document.querySelector('input').focus()");
      await rpc('Input.insertText', { text: label });
      await click('Save and exit');
      await contains(label);
      const summary = await request('/me/businesses/summary', undefined, 'GET', accessToken);
      const id = summary.preview[0].id;
      await click(label);
      await contains('Business Details');
      await contains('Manage media and documents');
      await captures('details-without-media');
      await click('Manage media and documents');
      await captures('media-management');
      await rpc('Page.enable');
      await rpc('DOM.enable');
      await rpc('Page.setInterceptFileChooserDialog', { enabled: true });
      async function choose(button, filename) {
        chooserNode = undefined;
        await click(button);
        const file = path.join(fixtureDirectory, filename);
        const chooser = await wait(async () => chooserNode, 'file chooser event', 12).catch(() => undefined);
        if (chooser) await rpc('DOM.setFileInputFiles', { backendNodeId: chooser, files: [file] });
        else {
          const { root: documentRoot } = await rpc('DOM.getDocument');
          const node = await wait(async () => (await rpc('DOM.querySelector', {
            nodeId: documentRoot.nodeId, selector: 'input[type=file]',
          })).nodeId, 'mounted Expo file input');
          await rpc('DOM.setFileInputFiles', { nodeId: node, files: [file] });
        }
        await contains('Selected · ' + filename);
      }
      await choose('Select Business logo', 'qa-logo.png');
      await captures('logo-preview');
      await evalJS('window.delayFileUpload = true; window.dropFileUpload = true');
      await click('Upload Business logo');
      await contains('Uploading…');
      await captures('upload-progress');
      await contains('Retry same file change');
      await captures('upload-retry');
      await evalJS('window.delayFileUpload = false');
      await click('Retry same file change');
      await contains('Replace Business logo');
      await choose('Select Cover photo', 'qa-cover.png');
      await captures('cover-preview');
      await click('Upload Cover photo');
      await contains('Replace Cover photo');
      await choose('Select Pitch deck', 'bad-deck.pdf');
      await click('Stage 3');
      await click('Upload Pitch deck');
      await contains('Use a valid, unencrypted PDF');
      await captures('invalid-file');
      await click('Clear selection');
      await choose('Select Pitch deck', 'qa-deck.pdf');
      await click('Stage 3');
      await click('Upload Pitch deck');
      await contains('1 saved document');
      await contains('Tag: Stage 3');
      await captures('documents-saved');
      const downloadPath = path.join(fixtureDirectory, 'downloads');
      await fs.mkdir(downloadPath);
      await rpc('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath });
      await click('Download Pitch deck');
      await contains('PDF download requested');
      await wait(async () => (await fs.readFile(path.join(downloadPath, 'qa-deck.pdf')))
        .equals(await fs.readFile(path.join(fixtureDirectory, 'qa-deck.pdf'))), 'authorized PDF bytes');
      await captures('authorized-document-download');
      await click('Hide file management');
      await captures('details-with-media');
      await click('Dashboard');
      await contains(label);
      await wait(() => evalJS("!!document.querySelector('[aria-label=\"Saved Business logo\"]')"), 'saved Home logo');
      await captures('founder-dashboard-media');
      await click('View all businesses');
      await contains(label);
      await captures('my-businesses-media');
      await signIn();
      await contains(label);
      await click(label);
      await contains('1 saved document');
      const files = await request('/me/businesses/' + id + '/files', undefined, 'GET', accessToken);
      if (files.revision !== 4 || files.files.length !== 3) throw new Error('Expected three persisted slots without duplicate retries');
      await captures('files-after-sign-in');
      await click('Continue draft');
      for (let index = 2; index <= 7; index++) {
        await clickReady('Continue');
        await contains('STEP ' + index + ' OF 7');
      }
      await contains('1 saved document');
      await captures('review-media');
      console.log('Live private logo, cover, PDF, retry, attachment download, Review and fresh sign-in passed.');
      return;
    }
    await click('Businesses');
    await contains('Start your first Business');
    await captures('list-empty');
    await click('+ New Business');
    if (phase !== '041') {
      const enter = async (value, selector = 'input,textarea', replace = false, last = false) => {
        await wait(() => evalJS(`(() => {
          const field = [...document.querySelectorAll(${JSON.stringify(selector)})].filter(el => el.getClientRects().length).at(${last ? -1 : 0});
          if (!field) return false;
          field.focus();
          if (${replace}) field.select();
          return true;
        })()`), 'editor field');
        await rpc('Input.insertText', { text: value });
      };
      const hasField = (value) => wait(() => evalJS(`[...document.querySelectorAll('input,textarea')]
        .some(el => el.getClientRects().length && el.value === ${JSON.stringify(value)})`), 'restored field');
      const enterLabeled = async (label, value) => {
        const id = label.toLowerCase().replaceAll(' ', '-') + '-label';
        await wait(() => evalJS(`(() => { const field = [...document.querySelectorAll('input,textarea')]
          .find(el => el.getClientRects().length && el.getAttribute('aria-labelledby') === ${JSON.stringify(id)});
          if (!field) return false; field.focus(); return true; })()`), `field ${label}`);
        await rpc('Input.insertText', { text: value });
      };
      await contains('STEP 1 OF 7');
      await captures('wizard-basics');
      await enter('Riverbend Packaging');
      await click('Choose an option');
      await click('Technology');
      await evalJS('window.invalidBusinessCatalogue = true');
      await click('Continue');
      await contains('Choose an available catalogue value');
      await captures('wizard-validation');
      await evalJS('window.dropBusinessCreateResponse = true');
      await click('Continue');
      await contains('We could not confirm whether your draft was saved');
      await captures('wizard-create-response-lost');
      await click('Retry same save');
      await contains('STEP 2 OF 7');
      await contains('Business Model');
      await captures('wizard-business-model');
      await enter('Subscriptions for reusable packaging', 'textarea');
      await click('Continue');
      await contains('STEP 3 OF 7');
      await contains('Market & Competition');
      await click('Back');
      await hasField('Subscriptions for reusable packaging');
      await click('Continue');
      await contains('STEP 3 OF 7');
      await enter('Independent retailers in Dhaka', 'textarea');
      await captures('wizard-market');
      await click('Save and exit');
      await contains('Resume at Market & Competition');
      await captures('home-saved');
      let summary = await request('/me/businesses/summary', undefined, 'GET', accessToken);
      if (summary.totalBusinesses !== 1 || summary.draftBusinesses !== 1) throw new Error('Unexpected draft count');
      const businessId = summary.preview[0].id;
      await click('Continue latest draft');
      await hasField('Independent retailers in Dhaka');
      await captures('wizard-resumed');
      await enter('Retailers and local groceries in Dhaka', 'textarea', true);
      const competing = await request('/me/businesses/' + businessId, undefined, 'GET', accessToken);
      await request('/me/businesses/' + businessId, { marketCompetitionSummary: 'Concurrent server edit' },
        'PATCH', accessToken, { 'If-Match': '"' + competing.revision + '"' });
      await click('Continue');
      await contains('Concurrent server edit');
      await contains('Your changes: Retailers and local groceries in Dhaka');
      await captures('wizard-conflict');
      await click('Keep my changes for the next save');
      await click('Continue');
      await contains('STEP 4 OF 7');
      await contains('Team & Founder Capability');
      await enter('Packaging design and collection operations', 'textarea');
      await captures('wizard-team');
      if (hasRequirements) {
        await click('Browse skill catalogue');
        await enterLabeled('Search skills', 'Data');
        await contains('Data Analysis');
        await captures('skill-catalogue');
        await click('Add Data Analysis');
        await click('Close skill catalogue');
        await enter('Experience with retailer analytics', 'textarea', false, true);
        await captures('professional-requirements');
        await click('Save and exit');
        await contains('Resume at Team & Founder Capability');
        await click('Continue latest draft');
        await contains('STEP 4 OF 7');
        await contains('Data Analysis');
        await hasField('Experience with retailer analytics');
        await captures('professional-requirements-resumed');
      }
      await click('Continue');
      if (hasRequirements) {
        await contains('STEP 5 OF 7');
        await contains('Funding & Requirements');
        await enter('-10', 'input');
        await clickReady('Continue');
        await contains('Use up to 16 whole digits');
        await captures('funding-validation');
        await enter('250000.50', 'input', true);
        await contains('৳2,50,000.50');
        await enter('Reusable packaging and pickup equipment', 'textarea');
        await captures('funding-requirement');
        await evalJS('window.failBusinessPatch = true');
        await click('Continue');
        await contains('Check your internet connection');
        await captures('funding-failed-save');
        await click('Save and exit');
        await contains('Resume at Funding & Requirements');
        await click('Continue latest draft');
        await hasField('250000.50');
        await captures('funding-resumed');
        await click('Continue');
      }
      await contains('STEP 6 OF 7');
      await contains('Traction & Customer Validation');
      await enter('Customer interviews and pilot feedback', 'textarea');
      await captures('wizard-traction');
      await click('Continue');
      await contains('STEP 7 OF 7');
      if (hasRequirements) {
        await contains('Reusable packaging and pickup equipment');
        await contains('Data Analysis');
      } else {
        await contains('Customer interviews and pilot feedback');
      }
      await contains('Retailers and local groceries in Dhaka');
      await captures('wizard-review');
      await click('Finish for now');
      await contains('Resume at Review');
      if (hasRequirements) await captures('home-review-checkpoint');
      await click('View all businesses');
      await contains('My Businesses');
      if (hasRequirements) await contains('Resume at Review');
      await captures('my-businesses');
      await click('Riverbend Packaging');
      await contains('Business Details');
      await captures('business-details');
      if (phase === '045' || phase === '046' || phase === '0412') {
        await click('Start readiness assessment');
        await contains('Business readiness');
        await captures('readiness-overview-unassessed');
        await click('Start assessment');
        await contains('Factor 1 of 8');
        await captures('readiness-questionnaire');
        await click('Yes');
        await click('Observed customer behaviour');
        await click('Calculate assessment');
        await contains('More information needed');
        await captures('readiness-incomplete-result');
        await click('Reassess');
        for (let factor = 1; factor <= 8; factor++) {
          await contains('Factor ' + factor + ' of 8');
          await evalJS(`(() => {
            const groups = [...document.querySelectorAll('[role=radiogroup]')];
            for (const group of groups) {
              const options = [...group.querySelectorAll('[role=radio]')];
              options.at(-1)?.click();
            }
            return groups.length === 2;
          })()`);
          if (factor < 8) await click('Continue');
        }
        await captures('readiness-complete-questionnaire');
        await click('Calculate assessment');
        if (phase === '046') {
          await contains('Current assessment');
          await contains('100');
          await contains('Founder-reported planning assessment');
        } else await contains('100/100');
        await captures('readiness-current-result');
        await click('History');
        if (phase === '046') await contains('Score 100/100');
        else await contains('Score 100/100');
        await captures('readiness-history');
        await click('Back to assessment');
        await click('Back to Business');
        await contains('Business Details');
        await contains('Readiness 100/100');
        await captures('business-details-readiness');
        await click('Dashboard');
        await contains('Readiness 100/100');
        await captures('founder-dashboard-readiness');
        console.log('Readiness incomplete/current results, history, Business details and Founder dashboard passed.');
        return;
      }
      if (hasRequirements) {
        await click('Edit funding requirements');
        await hasField('250000.50');
        await enter('275000.25', 'input', true);
        await click('Save and exit');
        await contains('Resume at Funding & Requirements');
        await click('View all businesses');
        await click('Riverbend Packaging');
        await contains('Business Details');
        await click('Edit professional requirements');
        await contains('Data Analysis');
        await click('Remove Data Analysis');
        await click('Browse skill catalogue');
        await enterLabeled('Search skills', 'Operations');
        await click('Add Operations');
        await click('Close skill catalogue');
        await clickReady('Continue');
        await contains('STEP 5 OF 7').catch(async (error) => {
          console.error('Step 4 save state:', await evalJS('document.body.innerText'));
          throw error;
        });
        await hasField('275000.25');
        await clickReady('Continue');
        await contains('STEP 6 OF 7');
        await contains('Traction & Customer Validation');
        await hasField('Customer interviews and pilot feedback');
        await clickReady('Continue').catch(async (error) => {
          console.error('Traction-step save state:', await evalJS('document.body.innerText'));
          throw error;
        });
        await contains('STEP 7 OF 7');
        await contains('Operations');
        await click('Finish for now');
        await contains('Resume at Review');
      }
      failSummary = true;
      await signIn();
      await contains('Business data unavailable');
      await captures('home-server-error');
      failSummary = false;
      await click('Retry businesses');
      await contains('Resume at Review');
      await click('Continue latest draft');
      await contains('STEP 7 OF 7');
      await contains('Customer interviews and pilot feedback');
      summary = await request('/me/businesses/summary', undefined, 'GET', accessToken);
      if (summary.preview[0].id !== businessId || summary.preview[0].populatedGroups.length !== (hasRequirements ? 7 : 5)) {
        throw new Error('Persisted wizard state did not match the completed journey');
      }
      if (hasRequirements) {
        const persisted = await request('/me/businesses/' + businessId, undefined, 'GET', accessToken);
        if (persisted.fundingTargetBdt !== '275000.25' || persisted.requiredSkills.map(({ code }) => code).join() !== 'operations'
            || !persisted.professionalRequirementsNote?.includes('retailer analytics')) {
          throw new Error('Funding or professional requirements did not persist.');
        }
        await captures('review-after-edit');
      }
      await click('Finish for now');
      await contains('Resume at Review');
      const legacy = await request('/me/businesses', { businessName: 'Phase 04.1 format' }, 'POST',
        accessToken, { 'Idempotency-Key': randomUUID() });
      if (legacy.wizardResumeStep !== null) throw new Error('Expected a null checkpoint on legacy payload');
      await click('View all businesses');
      await click('Phase 04.1 format');
      await contains('Business Details');
      await click('Continue draft');
      await contains('STEP 1 OF 7');
      await hasField('Phase 04.1 format');
      await captures('wizard-legacy-draft');
      if (hasRequirements) {
        await click('Save and exit');
        await contains('Resume at Business Basics');
        await request('/me/businesses', { businessName: 'Phase 04.2 format', wizardResumeStep: 'traction_validation',
          tractionValidationSummary: 'Previously saved pilot' }, 'POST', accessToken, { 'Idempotency-Key': randomUUID() });
        await click('View all businesses');
        await click('Phase 04.2 format');
        await contains('Business Details');
        await click('Continue draft');
        await contains('STEP 6 OF 7');
        await hasField('Previously saved pilot');
        await captures('wizard-legacy-checkpoint');
      }
      console.log('Wizard create, retry, backward navigation, save and exit, resume, Review, fresh sign-in and error recovery passed.');
      return;
    }
    await contains('Save draft');
    await captures('new-business');
    await evalJS("document.querySelector('input').focus()");
    await rpc('Input.insertText', { text: 'Riverbend Packaging' });
    await click('Choose an option');
    await click('Technology');
    await evalJS('window.dropBusinessCreateResponse = true');
    await click('Save draft');
    await contains('Retry same save');
    await captures('create-response-lost');
    await click('Retry same save');
    await contains('Draft saved');
    await contains('Technology');
    await captures('business-details');
    await click('Dashboard');
    await contains('Riverbend Packaging');
    const afterRetry = await request('/me/businesses/summary', undefined, 'GET', accessToken);
    if (afterRetry.totalBusinesses !== 1 || afterRetry.draftBusinesses !== 1) throw new Error('Retry duplicated draft');
    await captures('home-saved');
    await click('View all businesses');
    await contains('Riverbend Packaging');
    await captures('my-businesses');
    await click('Riverbend Packaging');
    await contains('Business Details');
    await click('Continue draft');
    await contains('Edit draft');
    await captures('edit-business');
    await evalJS("document.querySelector('input').focus(); document.querySelector('input').select()");
    await rpc('Input.insertText', { text: 'Riverbend Circular Packaging' });
    await click('Save draft');
    await contains('Draft saved');
    await contains('Riverbend Circular Packaging');
    const edited = await request('/me/businesses/summary', undefined, 'GET', accessToken);
    if (edited.preview[0]?.revision !== 2) throw new Error('Expected saved revision 2');
    await click('Dashboard');
    await contains('Riverbend Circular Packaging');
    await captures('home-edited');
    failSummary = true;
    await signIn();
    await contains('Business data unavailable');
    await captures('home-server-error');
    failSummary = false;
    await click('Retry businesses');
    await contains('Riverbend Circular Packaging');
    console.log('Browser journey, fresh sign-in and manual server-error recovery passed.');
  } finally {
    socket?.close();
    browser?.kill();
    server.closeAllConnections();
    if (server.listening) await new Promise((resolve) => server.close(resolve));
    await pool.end();
    if (qaConnection) {
      await qaConnection.changeUser({ database: 'mysql' });
      await qaConnection.query('DROP DATABASE IF EXISTS ??', [qaDatabase]);
      await qaConnection.end();
    }
  }
}

main().catch((error) => { console.error(error.stack ?? error); process.exitCode = 1; });
