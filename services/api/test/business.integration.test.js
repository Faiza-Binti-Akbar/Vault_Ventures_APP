const assert = require('node:assert/strict');
const { randomUUID, randomBytes } = require('node:crypto');
const { once } = require('node:events');
const { test } = require('node:test');
const { setTimeout: delay } = require('node:timers/promises');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const { imageFixture, pdfFixture } = require('./business-file-fixtures');
const mysql = require('mysql2/promise');
const { loadMigrations, runMigrations } = require('../scripts/run-migrations');

test('Business HTTP journey on an isolated MariaDB schema', { skip: process.env.RUN_BUSINESS_DB_TEST !== 'true' }, async (t) => {
  require('dotenv').config({ quiet: true });
  const config = { host: process.env.DB_HOST, port: Number(process.env.DB_PORT), user: process.env.DB_USER,
    password: process.env.DB_PASSWORD, multipleStatements: true };
  assert.ok(['127.0.0.1', 'localhost', '::1'].includes(config.host), 'Use a local QA database server.');
  const admin = await mysql.createConnection(process.env.BUSINESS_QA_LOCAL_ROOT === 'true'
    ? {...config,user:'root',password:''} : config);
  t.after(() => admin.end());
  const inPlace = process.env.RUN_BUSINESS_DB_TEST_IN_PLACE === 'true';
  const name = inPlace ? process.env.DB_NAME : 'vault_business_qa_' + randomBytes(6).toString('hex');
  if (inPlace && name !== 'vault_ventures_mobile') throw new Error('In-place integration is restricted to the local Participant development database.');
  if (!inPlace) await admin.query('CREATE DATABASE ??', [name]);
  if (!inPlace && process.env.BUSINESS_QA_LOCAL_ROOT === 'true') {
    await admin.query('GRANT ALL PRIVILEGES ON ??.* TO ?@?', [name,config.user,'localhost']);
  }
  await admin.changeUser({ database: name });
  const [[version]] = await admin.query('SELECT VERSION() AS version');
  t.diagnostic(`Isolated database: ${name}, server: ${version.version}`);
  const migrations = await loadMigrations();
  const migrate = (batch = migrations) => runMigrations({ connection: admin, migrations: batch, includeDemoCatalog: true, log: () => {} });
  await migrate(migrations.filter(migration=>migration.version<'20261210120000'));
  const [legacyAccount] = await admin.execute(
    'INSERT INTO accounts (public_id, email, password_hash) VALUES (?, ?, ?)',
    [randomUUID(), `${inPlace ? randomUUID() + '-' : ''}phase041@example.invalid`, 'synthetic'],
  );
  const [legacyRole] = await admin.execute(
    "INSERT INTO account_roles (account_id, role_code, enrolled_at) VALUES (?, 'founder', UTC_TIMESTAMP(3))", [legacyAccount.insertId],
  );
  const legacyId = randomUUID();
  await admin.execute(`INSERT INTO businesses (public_id, owner_account_role_id, operation_key, operation_hash, business_name)
    VALUES (?, ?, 'legacy-operation', ?, 'Phase 04.1 draft')`, [legacyId, legacyRole.insertId, randomBytes(32).toString('hex')]);
  const priorWizardId = randomUUID();
  await admin.execute(`INSERT INTO businesses (public_id, owner_account_role_id, operation_key, operation_hash,
      business_name, wizard_resume_step, team_capability_summary)
    VALUES (?, ?, 'prior-wizard', ?, 'Phase 04.2 draft', 'traction_validation', 'Saved team')`,
  [priorWizardId, legacyRole.insertId, randomBytes(32).toString('hex')]);
  await migrate();
  await migrate();
  const [[legacyDraft]] = await admin.execute('SELECT business_name, wizard_resume_step FROM businesses WHERE public_id = ?', [legacyId]);
  assert.deepEqual(legacyDraft, { business_name: 'Phase 04.1 draft', wizard_resume_step: null });
  const [[priorWizard]] = await admin.execute(`SELECT wizard_resume_step, team_capability_summary, funding_target_bdt
    FROM businesses WHERE public_id = ?`, [priorWizardId]);
  assert.deepEqual(priorWizard, { wizard_resume_step: 'traction_validation', team_capability_summary: 'Saved team', funding_target_bdt: null });
  const [[ledger]] = await admin.query('SELECT COUNT(*) AS count FROM schema_migrations');
  assert.equal(ledger.count, migrations.length);
  Object.assign(process.env, { DB_NAME: name, SESSION_PERSISTENCE_ENABLED: 'true', PROFILE_ROLES_DEMO_ENABLED: 'true',
    JWT_ACCESS_SECRET: randomBytes(48).toString('hex') });
  const { signAccessToken } = require('../src/modules/auth/session-token');
  const app = require('../src/app');
  const pool = require('../src/config/database');
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(async () => { await new Promise((resolve) => server.close(resolve)); await pool.end(); });

  async function participant(role, domain = 'example.invalid') {
    const accountId = randomUUID();
    const sessionId = randomUUID();
    const [insert] = await admin.execute('INSERT INTO accounts (public_id, email, password_hash) VALUES (?, ?, ?)',
      [accountId, `${accountId}@${domain}`, 'synthetic']);
    await admin.execute('INSERT INTO account_roles (account_id, role_code, enrolled_at) VALUES (?, ?, UTC_TIMESTAMP(3))', [insert.insertId, role]);
    await admin.execute(`INSERT INTO auth_sessions (public_id, family_id, account_id, refresh_token_hash, issued_at, expires_at)
      VALUES (?, ?, ?, ?, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3) + INTERVAL 1 DAY)`,
    [sessionId, randomUUID(), insert.insertId, randomBytes(32).toString('hex')]);
    return { dbId: insert.insertId, sessionId, token: signAccessToken({ accountId, sessionId }) };
  }

  const founder = await participant('founder');
  const other = await participant('founder');
  const investor = await participant('investor');
  async function request(actor, suffix = '', method = 'GET', body, headers = {}) {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/v1/me/businesses${suffix}`, {
      method,
      headers: { ...(actor && { Authorization: `Bearer ${actor.token}` }), 'Content-Type': 'application/json', ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: response.status, ...(await response.json()) };
  }

  assert.equal((await request(null)).status, 401);
  assert.equal((await request(investor, '/summary')).status, 403);
  assert.deepEqual((await request(founder, '/summary')).data, { totalBusinesses: 0, draftBusinesses: 0, pendingBusinesses:0,publishedBusinesses:0,preview: [] });
  const key = { 'Idempotency-Key': randomUUID() };
  const input = { businessName: 'QA Business', description: 'Synthetic Business description',
    industry: 'technology', businessStage: 'prototype', location: 'Dhaka' };
  const [first, replay] = await Promise.all([request(founder, '', 'POST', input, key), request(founder, '', 'POST', input, key)]);
  assert.deepEqual([first.status, replay.status].sort(), [200, 201]);
  const { id } = first.data;
  assert.match(id, /^[0-9a-f-]{36}$/);
  assert.equal(replay.data.id, id);
  const persisted = (await request(founder, '/' + id)).data;
  for (const [field, value] of Object.entries(input)) assert.equal(persisted[field], value);
  assert.equal((await request(founder, '', 'POST', {}, key)).error.code, 'IDEMPOTENCY_CONFLICT');
  assert.equal((await request(other)).data.length, 0);
  assert.equal((await request(other, '/' + id)).status, 404);
  assert.equal((await request(other, '/' + id, 'PATCH', {}, { 'If-Match': '"1"' })).status, 404);
  assert.equal((await request(founder, '/' + id, 'PATCH', { status: 'published' }, { 'If-Match': '"1"' })).status, 400);
  assert.equal((await request(founder, '', 'POST', { industry: 'invalid' }, { 'Idempotency-Key': randomUUID() })).status, 400);
  const edits = await Promise.all(['A', 'B'].map((location) => request(founder, '/' + id, 'PATCH', { location }, { 'If-Match': '"1"' })));
  assert.deepEqual(edits.map(({ status }) => status).sort(), [200, 409]);
  assert.equal(edits.find(({ status }) => status === 409).error.code, 'STALE_VERSION');
  assert.equal((await request(founder, '/' + id)).data.revision, 2);
  if (!inPlace) {
    await admin.query(`CREATE TRIGGER qa_reject_business_update BEFORE UPDATE ON businesses
      FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Synthetic write failure'`);
    const rejected = await request(founder, '/' + id, 'PATCH', { businessName: 'Discarded write' }, { 'If-Match': '"2"' });
    assert.equal(rejected.status, 500);
    assert.doesNotMatch(JSON.stringify(rejected), /Synthetic write failure|Discarded write/);
    const unchanged = (await request(founder, '/' + id)).data;
    assert.equal(unchanged.businessName, input.businessName);
    assert.equal(unchanged.revision, 2);
  }
  const second = await request(founder, '', 'POST', {}, { 'Idempotency-Key': randomUUID() });
  assert.equal(second.status, 201);
  const page = await request(founder, '?limit=1');
  const next = await request(founder, '?limit=1&cursor=' + page.page.nextCursor);
  assert.notEqual(page.data[0].id, next.data[0].id);
  const summary = (await request(founder, '/summary')).data;
  assert.equal(summary.totalBusinesses, 2);
  assert.equal(summary.draftBusinesses, 2);
  assert.ok(summary.preview.some((item) => item.id === id && item.revision === 2));
  if (!inPlace) await admin.query('DROP TRIGGER qa_reject_business_update');
  const advanced = await request(founder, '/' + id, 'PATCH', {
    businessModelSummary: 'Reusable packaging subscription',
    marketCompetitionSummary: 'Local retailers',
    teamCapabilitySummary: 'Design and operations',
    tractionValidationSummary: 'Retailer interviews',
    wizardResumeStep: 'review',
  }, { 'If-Match': '"2"' });
  assert.equal(advanced.status, 200);
  assert.equal(advanced.data.wizardResumeStep, 'review');
  assert.deepEqual(advanced.data.populatedGroups, ['basics', 'business_model', 'market_competition', 'team_capability', 'traction_validation']);
  const resumed = (await request(founder, '/' + id)).data;
  assert.equal(resumed.marketCompetitionSummary, 'Local retailers');
  assert.equal(resumed.wizardResumeStep, 'review');
  const preview = (await request(founder, '/summary')).data.preview.find((item) => item.id === id);
  assert.equal(preview.wizardResumeStep, 'review');
  assert.deepEqual(preview.populatedGroups, advanced.data.populatedGroups);
  assert.equal(Object.hasOwn(preview, 'businessModelSummary'), false);
  assert.equal((await request(founder, '/' + id, 'PATCH', { wizardResumeStep: 'funding' }, { 'If-Match': '"3"' })).status, 400);
  assert.equal((await request(founder, '/' + id, 'PATCH', { businessModelSummary: 'a'.repeat(2001) }, { 'If-Match': '"3"' })).status, 400);
  assert.equal((await request(founder, '', 'POST', { ...input, wizardResumeStep: null }, key)).data.id, id);
  const widest = '🌱';
  const largeDraft = await request(other, '', 'POST', {
    description: widest.repeat(5000),
    businessModelSummary: widest.repeat(2000),
    marketCompetitionSummary: widest.repeat(2000),
    teamCapabilitySummary: widest.repeat(2000),
    tractionValidationSummary: widest.repeat(2000),
  }, { 'Idempotency-Key': randomUUID() });
  assert.equal(largeDraft.status, 201);
  assert.equal(largeDraft.data.description, widest.repeat(5000));
  const [catalogue] = await admin.query("SELECT value_code FROM reference_list_entries WHERE list_code = 'skill' AND is_active = 1 ORDER BY sort_order LIMIT 2");
  const [skillA, skillB] = catalogue.map(({ value_code }) => value_code);
  const requirementsKey = { 'Idempotency-Key': randomUUID() };
  const requirements = (body, revision) => request(founder, '/' + id, 'PATCH', body, { 'If-Match': `"${revision}"` });
  for (const amount of [-1, '-1', '10000000000000000', '1.001', '1,000']) {
    assert.equal((await requirements({ fundingTargetBdt: amount }, 3)).status, 400);
  }
  for (const codes of [[skillA, skillA], ['not-a-skill'], null, Array.from({ length: 21 }, (_, index) => String(index))]) {
    assert.equal((await requirements({ requiredSkillCodes: codes, wizardResumeStep: 'funding_requirement' }, 3)).status, 400);
  }
  assert.equal((await request(founder, '/' + id)).data.wizardResumeStep, 'review');
  const written = await requirements({
    fundingTargetBdt: '9999999999999999.99', fundingPurpose: 'Local collection pilot',
    professionalRequirementsNote: 'Field operations experience', requiredSkillCodes: [skillA, skillB],
    wizardResumeStep: 'funding_requirement',
  }, 3);
  assert.equal(written.status, 200);
  assert.equal(written.data.fundingTargetBdt, '9999999999999999.99');
  assert.equal(written.data.requiredSkillCount, 2);
  assert.equal(written.data.wizardResumeStep, 'funding_requirement');
  assert.equal(written.data.populatedGroups.length, 7);
  assert.equal(Object.hasOwn(written.data, 'internalId'), false);
  assert.equal((await request(other, '/' + id, 'PATCH', { requiredSkillCodes: [skillA] }, { 'If-Match': '"4"' })).status, 404);
  assert.equal((await request(founder, '/' + largeDraft.data.id)).status, 404);
  if (!inPlace) {
    await admin.query(`CREATE TRIGGER qa_reject_skills BEFORE INSERT ON business_required_skills
      FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Synthetic skill failure'`);
    assert.equal((await requirements({ fundingTargetBdt: '0.00', requiredSkillCodes: [skillA], wizardResumeStep: 'team_capability' }, 4)).status, 500);
    const rolledBack = (await request(founder, '/' + id)).data;
    assert.equal(rolledBack.fundingTargetBdt, written.data.fundingTargetBdt);
    assert.equal(rolledBack.wizardResumeStep, 'funding_requirement');
    assert.deepEqual(rolledBack.requiredSkills, written.data.requiredSkills);
    assert.equal(rolledBack.revision, 4);
    await admin.query('DROP TRIGGER qa_reject_skills');
  }
  await admin.execute("UPDATE reference_list_entries SET is_active = 0 WHERE list_code = 'skill' AND value_code = ?", [skillA]);
  const retained = await requirements({ fundingTargetBdt: '0000', requiredSkillCodes: [skillA] }, 4);
  assert.equal(retained.data.fundingTargetBdt, '0.00');
  assert.equal(retained.data.requiredSkills[0].active, false);
  assert.equal((await requirements({ requiredSkillCodes: [skillB] }, 4)).error.code, 'STALE_VERSION');
  const cleared = await requirements({ fundingTargetBdt: ' ', fundingPurpose: null, requiredSkillCodes: [] }, 5);
  assert.equal(cleared.data.fundingTargetBdt, null);
  assert.equal(cleared.data.fundingPurpose, null);
  assert.deepEqual(cleared.data.requiredSkills, []);
  assert.equal((await requirements({ requiredSkillCodes: [skillA] }, 6)).status, 400);
  if (inPlace) await admin.execute("UPDATE reference_list_entries SET is_active = 1 WHERE list_code = 'skill' AND value_code = ?", [skillA]);
  const retryable = await request(founder, '', 'POST', { fundingTargetBdt: '0007.5', requiredSkillCodes: [skillB] }, requirementsKey);
  assert.equal(retryable.status, 201);
  const normalizedRetry = await request(founder, '', 'POST', { fundingTargetBdt: '7.50', requiredSkillCodes: [skillB] }, requirementsKey);
  assert.equal(normalizedRetry.data.id, retryable.data.id);

  const readinessBase = '/' + id + '/readiness';
  const demand={riskLevel:'moderate',expectedInvolvement:'advisory',requiredExperienceLevel:'experienced',requiredAvailability:'part_time',compensationPreference:'hybrid'};
  const narrative={problemStatement:'Packaging waste',proposedSolution:'Reusable packaging',targetCustomer:'Local retailers',revenueMethod:'Subscription'};
  const lifecycleDraft=await request(founder,'','POST',{businessName:'Lifecycle QA',description:'Public text',industry:input.industry,businessStage:input.businessStage,location:'Dhaka',...demand,...narrative},{'Idempotency-Key':randomUUID()});
  const lifeBase='/'+lifecycleDraft.data.id;
  for(const [field,value] of Object.entries(demand))assert.equal(lifecycleDraft.data[field],value);
  for(const [field,value] of Object.entries(narrative))assert.equal(lifecycleDraft.data[field],value);
  assert.equal(lifecycleDraft.data.demandContext.version, 'business-demand-v1');
  assert.deepEqual(lifecycleDraft.data.demandContext.compensation.codes, ['salary', 'equity']);
  for (const group of ['business_model', 'market_competition', 'team_capability', 'professional_requirements']) assert.ok(lifecycleDraft.data.populatedGroups.includes(group));
  assert.equal((await request(founder,lifeBase,'PATCH',{problemStatement:'x'.repeat(2001)},{'If-Match':'"1"'})).status,400);
  for(const [field] of Object.entries(demand)){
    assert.equal((await request(founder,lifeBase,'PATCH',{[field]:'unsupported'},{'If-Match':'"1"'})).status,400);
    assert.equal((await request(founder,lifeBase,'PATCH',{[field]:[]},{'If-Match':'"1"'})).status,400);
  }
  assert.equal((await request(other,lifeBase+'/preview')).status,404);
  assert.equal((await request(founder,lifeBase+'/publication-eligibility')).data.eligible,false);
  await admin.execute('UPDATE accounts SET email_verified_at=UTC_TIMESTAMP(3) WHERE id=?',[founder.dbId]);
  const flexibleBody={businessName:'Specialist venture',description:'Private catalogue specificity',industry:input.industry,businessStage:input.businessStage,location:'Dhaka',industryDetail:'Tissue engineering',stageDetail:'Preclinical validation',declaredTeamSize:'0003',unlistedRequiredSkills:[' Tissue  engineering ','Bioinformatics']};
  const flexibleKey={'Idempotency-Key':randomUUID()};
  const flexible=await request(founder,'','POST',flexibleBody,flexibleKey);
  assert.equal(flexible.status,201);
  const flexibleBase='/'+flexible.data.id;
  assert.deepEqual(flexible.data.unlistedRequiredSkills,['Bioinformatics','Tissue engineering']);
  assert.equal(flexible.data.requiredSkillCount,2);
  assert.equal(flexible.data.industryDetail,'Tissue engineering');
  assert.equal(flexible.data.declaredTeamSize,'3');
  for(const invalidSize of [-1,'-1','1.5','4294967296',[],{}])assert.equal((await request(founder,flexibleBase,'PATCH',{declaredTeamSize:invalidSize},{'If-Match':'"1"'})).status,400);
  assert.equal((await request(founder,'','POST',{...flexibleBody,unlistedRequiredSkills:['Bioinformatics','Tissue engineering']},flexibleKey)).data.id,flexible.data.id);
  assert.equal((await request(other,flexibleBase)).status,404);
  for(const bad of [null,[''],['ABC','abc'],['x'.repeat(121)],['a\nb']]) assert.equal((await request(founder,flexibleBase,'PATCH',{unlistedRequiredSkills:bad},{'If-Match':'"1"'})).status,400);
  assert.equal((await request(founder,flexibleBase,'PATCH',{industryDetail:'x'.repeat(161)},{'If-Match':'"1"'})).status,400);
  const sameFlexible=await request(founder,flexibleBase,'PATCH',{unlistedRequiredSkills:['Bioinformatics',' Tissue engineering ']},{'If-Match':'"1"'});
  assert.equal(sameFlexible.data.contentRevision,1);
  const flexibleRace=await Promise.all(['Marine biology','Food safety'].map(label=>request(founder,flexibleBase,'PATCH',{unlistedRequiredSkills:[label]},{'If-Match':'"2"'})));
  assert.deepEqual(flexibleRace.map(row=>row.status).sort(),[200,409]);
  const privatePreview=(await request(founder,flexibleBase+'/preview')).data.projection;
  for(const field of ['unlistedRequiredSkills','industryDetail','stageDetail','declaredTeamSize','demandContext'])assert.equal(Object.hasOwn(privatePreview,field),false);
  assert.equal((await request(founder,flexibleBase+'/submissions','POST',{confirm:true},{'If-Match':'"3"','Idempotency-Key':randomUUID()})).status,202);
  assert.equal((await request(founder,flexibleBase,'PATCH',{unlistedRequiredSkills:[]},{'If-Match':'"4"'})).status,409);
  const fifty=Array.from({length:50},(_,i)=>'Specialism '+i);
  assert.equal((await request(founder,'','POST',{unlistedRequiredSkills:fifty},{'Idempotency-Key':randomUUID()})).status,201);
  assert.equal((await request(founder,'','POST',{unlistedRequiredSkills:[...fifty,'Extra']},{'Idempotency-Key':randomUUID()})).status,400);
  assert.equal((await request(founder,'','POST',{unlistedRequiredSkills:fifty,requiredSkillCodes:[skillB]},{'Idempotency-Key':randomUUID()})).status,400);
  const intentBody={businessName:'Private intent',description:'Synthetic nonbinding preferences',industry:input.industry,businessStage:input.businessStage,location:'Dhaka',acceptedInvestmentTypes:['micro'],microProposedTerms:'Discuss project terms in a separate Deal.'};
  const intentKey={'Idempotency-Key':randomUUID()};
  const intent=await request(founder,'','POST',intentBody,intentKey);assert.equal(intent.status,201);
  const intentBase='/'+intent.data.id;
  assert.deepEqual(intent.data.acceptedInvestmentTypes,['micro']);assert.equal(intent.data.microProposedTerms,intentBody.microProposedTerms);
  assert.equal((await request(founder,'','POST',intentBody,intentKey)).data.id,intent.data.id);
  for(const patch of [{acceptedInvestmentTypes:[]},{acceptedInvestmentTypes:['micro','micro']},{acceptedInvestmentTypes:['invented']},{microProposedTerms:'x'.repeat(5001)}])assert.equal((await request(founder,intentBase,'PATCH',patch,{'If-Match':'"1"'})).status,400);
  assert.equal((await request(other,intentBase,'PATCH',{microProposedTerms:null},{'If-Match':'"1"'})).status,404);
  const noIntent=await request(founder,intentBase,'PATCH',{acceptedInvestmentTypes:[],microProposedTerms:null},{'If-Match':'"1"'});assert.equal(noIntent.status,200);assert.deepEqual(noIntent.data.acceptedInvestmentTypes,[]);assert.equal(noIntent.data.microProposedTerms,null);
  const bothIntent=await request(founder,intentBase,'PATCH',{acceptedInvestmentTypes:['micro','large_standard'],microProposedTerms:'Private micro discussion',largeStandardProposedTerms:'Private standard discussion'},{'If-Match':'"2"'});assert.equal(bothIntent.status,200);
  const intentPreview=(await request(founder,intentBase+'/preview')).data.projection;
  for(const key of ['acceptedInvestmentTypes','microProposedTerms','largeStandardProposedTerms'])assert.equal(Object.hasOwn(intentPreview,key),false);
  assert.equal((await request(founder,intentBase+'/submissions','POST',{confirm:true},{'If-Match':'"3"','Idempotency-Key':randomUUID()})).status,202);
  assert.equal((await request(founder,intentBase,'PATCH',{microProposedTerms:'Changed'},{'If-Match':'"4"'})).status,409);
  const sources=await request(founder,intentBase+'/analysis/source-preview','POST',{selectedFields:['businessName','description'],includeReadiness:true});
  assert.equal(sources.status,200);assert.equal(sources.data.providerAvailable,false);assert.equal(sources.data.consentRecorded,false);assert.match(sources.data.sourceHash,/^[a-f0-9]{64}$/);assert.deepEqual(Object.keys(sources.data.source.business).sort(),['businessName','description']);
  assert.equal((await request(other,intentBase+'/analysis/source-preview','POST',{selectedFields:[]})).status,404);
  for(const field of ['fundingTargetBdt','microProposedTerms','unlistedRequiredSkills','answers','documents'])assert.equal((await request(founder,intentBase+'/analysis/source-preview','POST',{selectedFields:[field]})).status,400);
  const eligible=await request(founder,lifeBase+'/publication-eligibility');
  assert.equal(eligible.data.eligible,true);
  const publicPreview=(await request(founder,lifeBase+'/preview')).data.projection;
  assert.equal(Object.hasOwn(publicPreview,'fundingTargetBdt'),false);
  for(const field of Object.keys(demand))assert.equal(Object.hasOwn(publicPreview,field),false);
  const submissionHeaders={'If-Match':'"1"','Idempotency-Key':randomUUID()};
  const submitted=await request(founder,lifeBase+'/submissions','POST',{confirm:true},submissionHeaders);
  assert.equal(submitted.status,202);
  assert.equal(submitted.data.status,'pending_review');
  const [[matchingSource]]=await admin.execute(`SELECT m.content_revision,m.projection_version,m.snapshot_json,m.snapshot_sha256
    FROM business_matching_projections m JOIN business_submissions s ON s.id=m.submission_id
    WHERE s.business_id=(SELECT id FROM businesses WHERE public_id=?) ORDER BY s.id DESC LIMIT 1`,[lifecycleDraft.data.id]);
  assert.equal(matchingSource.content_revision,lifecycleDraft.data.contentRevision);
  assert.equal(matchingSource.projection_version,'participant-match-input-v1');
  const matchingInputs=typeof matchingSource.snapshot_json==='string'?JSON.parse(matchingSource.snapshot_json):matchingSource.snapshot_json;
  assert.equal(matchingInputs.risk,'moderate');
  assert.equal(matchingInputs.involvement,'advisory');
  assert.equal(matchingInputs.requiredAvailability,'part_time');
  assert.match(matchingSource.snapshot_sha256,/^[a-f0-9]{64}$/);
  assert.equal((await request(founder,lifeBase+'/submissions','POST',{confirm:true},submissionHeaders)).data.replayed,true);
  assert.equal((await request(founder,lifeBase,'PATCH',{description:'blocked'},{'If-Match':'"2"'})).status,409);
  assert.equal((await request(founder,lifeBase+'/publication','POST',{confirm:true},{'If-Match':'"2"','Idempotency-Key':randomUUID()})).error.code,'REVIEW_UNAVAILABLE');
  assert.equal((await request(founder,lifeBase+'/withdrawal','POST',{confirm:true},{'If-Match':'"2"','Idempotency-Key':randomUUID()})).data.status,'draft');
  assert.equal((await request(founder,lifeBase+'/lifecycle/history')).data.length,2);
  const clearedDemand=await request(founder,lifeBase,'PATCH',{riskLevel:null,requiredAvailability:null},{'If-Match':'"3"'});
  assert.equal(clearedDemand.status,200);assert.equal(clearedDemand.data.riskLevel,null);assert.equal(clearedDemand.data.requiredAvailability,null);
  assert.equal(clearedDemand.data.expectedInvolvement,'advisory');
  assert.equal(clearedDemand.data.contentRevision,lifecycleDraft.data.contentRevision+1);
  const beforeContent=(await request(founder,lifeBase)).data;
  await request(founder,lifeBase,'PATCH',{wizardResumeStep:'review'},{'If-Match':`"${beforeContent.revision}"`});
  const afterCheckpoint=(await request(founder,lifeBase)).data;
  assert.equal(afterCheckpoint.contentRevision,beforeContent.contentRevision);
  const [snapshotsBefore]=await admin.execute('SELECT snapshot_json,snapshot_sha256 FROM business_submissions WHERE business_id=(SELECT id FROM businesses WHERE public_id=?)',[lifecycleDraft.data.id]);
  const concurrentSubmissions=await Promise.all([1,2].map(()=>request(founder,lifeBase+'/submissions','POST',{confirm:true},{'If-Match':`"${afterCheckpoint.revision}"`,'Idempotency-Key':randomUUID()})));
  assert.deepEqual(concurrentSubmissions.map(r=>r.status).sort(),[202,409]);
  const [snapshotsAfter]=await admin.execute('SELECT snapshot_json,snapshot_sha256 FROM business_submissions WHERE business_id=(SELECT id FROM businesses WHERE public_id=?) ORDER BY id',[lifecycleDraft.data.id]);
  assert.deepEqual(snapshotsAfter[0],snapshotsBefore[0]);
  if(!inPlace){
    await admin.query("CREATE TRIGGER qa_lifecycle_failure BEFORE INSERT ON business_status_events FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Synthetic lifecycle failure'");
    const beforeFailure=(await request(founder,lifeBase)).data;
    assert.equal((await request(founder,lifeBase+'/withdrawal','POST',{confirm:true},{'If-Match':`"${beforeFailure.revision}"`,'Idempotency-Key':randomUUID()})).status,500);
    const afterFailure=(await request(founder,lifeBase)).data;
    assert.equal(afterFailure.status,'pending_review');assert.equal(afterFailure.revision,beforeFailure.revision);
    const [[pendingSubmission]]=await admin.execute("SELECT status FROM business_submissions WHERE business_id=(SELECT id FROM businesses WHERE public_id=?) ORDER BY id DESC LIMIT 1",[lifecycleDraft.data.id]);
    assert.equal(pendingSubmission.status,'pending_review');
    await admin.query('DROP TRIGGER qa_lifecycle_failure');
  }
  assert.equal((await request(investor, readinessBase + '/rubric')).status, 403);
  assert.equal((await request(other, readinessBase + '/rubric')).status, 404);
  const rubricResponse = await request(founder, readinessBase + '/rubric');
  assert.equal(rubricResponse.status, 200);
  assert.match(rubricResponse.meta.requestId, /.+/);
  assert.equal(rubricResponse.data.version, 'readiness-r1');
  assert.equal(rubricResponse.data.factors.length, 8);
  assert.equal(rubricResponse.data.factors.flatMap(({ questions }) => questions).length, 16);
  assert.deepEqual((await request(founder, readinessBase + '/inputs')).data,
    { revision: 0, answers: {}, resumeFactor: null });
  assert.equal((await request(founder, readinessBase + '/inputs', 'PATCH', {
    answers: [{ questionId: 'market_segment', answerCode: 'yes' }], resumeFactor: 'market_potential',
  })).status, 400);
  const firstInputs = await request(founder, readinessBase + '/inputs', 'PATCH', {
    answers: [{ questionId: 'market_segment', answerCode: 'yes' }], resumeFactor: 'market_potential',
  }, { 'If-Match': '"0"' });
  assert.equal(firstInputs.status, 200);
  assert.equal(firstInputs.data.revision, 1);
  assert.equal((await request(founder,readinessBase+'/input-versions/1')).data.answers.market_segment,'yes');
  assert.equal((await request(other,readinessBase+'/input-versions/1')).status,404);
  assert.equal((await request(founder,readinessBase+'/input-versions/999')).status,404);
  const checkpointOnly = await request(founder, readinessBase + '/inputs', 'PATCH', {
    answers: [], resumeFactor: 'business_model_clarity',
  }, { 'If-Match': '"1"' });
  assert.equal(checkpointOnly.data.revision, 1);
  assert.equal(checkpointOnly.data.resumeFactor, 'business_model_clarity');
  assert.equal((await request(founder, readinessBase + '/assessments', 'POST', undefined,
    { 'If-Match': '"1"', 'X-Business-Revision': '"5"' })).status, 409);
  const incomplete = await request(founder, readinessBase + '/assessments', 'POST', undefined,
    { 'If-Match': '"1"', 'X-Business-Revision': '"6"' });
  assert.equal(incomplete.status, 201);
  assert.equal(incomplete.data.overallScore, null);
  assert.equal(incomplete.data.incomplete, true);
  assert.match(incomplete.data.source.rubricHash, /^[a-f0-9]{64}$/);
  assert.equal(incomplete.data.source.inputSchemaVersion, 1);
  assert.equal(incomplete.data.source.fundingTargetBdt, null);
  const marketEvidence = incomplete.data.factors.find(factor => factor.code === 'market_potential');
  assert.equal(marketEvidence.evidence.find(item => item.questionId === 'market_segment').answerLabel, 'Yes');
  assert.equal(marketEvidence.evidence.find(item => item.questionId === 'market_segment').points, 100);
  assert.equal(marketEvidence.contribution, null);
  assert.ok(incomplete.data.factors.find(({ code }) => code === 'funding_requirement_realism').missing.includes('funding_target_bdt'));
  assert.equal((await request(founder, readinessBase + '/assessments', 'POST', undefined,
    { 'If-Match': '"1"', 'X-Business-Revision': '"6"' })).status, 200);
  assert.equal((await request(founder, readinessBase + '/current')).data.status, 'incomplete');

  const funded = await requirements({ fundingTargetBdt: '0.00' }, 6);
  assert.equal(funded.status, 200);
  const staleFunding = (await request(founder, readinessBase + '/current')).data;
  assert.equal(staleFunding.status, 'stale');
  assert.deepEqual(staleFunding.staleReasons, ['funding']);
  const answerPatches = rubricResponse.data.factors.flatMap(({ questions }) => questions)
    .filter(({ id: questionId }) => questionId !== 'market_segment')
    .map(({ id: questionId, options }) => ({ questionId, answerCode: options.at(-1).code }));
  const completedInputs = await request(founder, readinessBase + '/inputs', 'PATCH', {
    answers: answerPatches, resumeFactor: 'customer_validation',
  }, { 'If-Match': '"1"' });
  assert.equal(completedInputs.data.revision, 2);
  const complete = await request(founder, readinessBase + '/assessments', 'POST', undefined,
    { 'If-Match': '"2"', 'X-Business-Revision': '"7"' });
  assert.equal(complete.status, 201);
  assert.equal(complete.data.overallScore, 100);
  assert.equal(complete.data.incomplete, false);
  assert.ok(complete.data.factors.every(factor => factor.contribution.numerator / factor.contribution.denominator === 12.5));
  assert.equal(complete.data.source.fundingTargetBdt, '0.00');
  assert.ok(complete.data.factors.every(({ score, weak, incomplete: missing }) => score === 100 && !weak && !missing));
  const current = (await request(founder, readinessBase + '/current')).data;
  assert.equal(current.status, 'current');
  assert.equal(current.assessment.id, complete.data.id);
  const businessWithReadiness = (await request(founder, '/' + id)).data;
  assert.equal(businessWithReadiness.readiness.status, 'current');
  assert.equal((await request(founder, '/summary')).data.preview.find((item) => item.id === id).readiness.overallScore, 100);
  const history = await request(founder, readinessBase + '/assessments?limit=1');
  assert.equal(history.data.length, 1);
  assert.ok(history.page.nextCursor);
  assert.equal((await request(founder, readinessBase + '/assessments/' + complete.data.id)).data.overallScore, 100);
  assert.equal((await request(other, readinessBase + '/assessments/' + complete.data.id)).status, 404);
  assert.equal((await request(founder, readinessBase + '/assessments/not-a-uuid')).status, 400);

  const competingInputs = await Promise.all([
    request(founder, readinessBase + '/inputs', 'PATCH', {
      answers: [{ questionId: 'model_costs', answerCode: 'no' }], resumeFactor: 'business_model_clarity',
    }, { 'If-Match': '"2"' }),
    request(founder, readinessBase + '/inputs', 'PATCH', {
      answers: [{ questionId: 'risk_review', answerCode: 'identified' }], resumeFactor: 'risk',
    }, { 'If-Match': '"2"' }),
  ]);
  assert.deepEqual(competingInputs.map(({ status }) => status).sort(), [200, 409]);
  assert.equal((await request(founder, readinessBase + '/current')).data.status, 'stale');
  const latestInputs = (await request(founder, readinessBase + '/inputs')).data;
  if (!inPlace) {
    const assessmentCountBefore = Number((await admin.execute('SELECT COUNT(*) AS count FROM readiness_assessments'))[0][0].count);
    await admin.query(`CREATE TRIGGER qa_reject_readiness_factor BEFORE INSERT ON readiness_factor_scores
      FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Synthetic readiness failure'`);
    assert.equal((await request(founder, readinessBase + '/assessments', 'POST', undefined,
      { 'If-Match': `"${latestInputs.revision}"`, 'X-Business-Revision': '"7"' })).status, 500);
    assert.equal(Number((await admin.execute('SELECT COUNT(*) AS count FROM readiness_assessments'))[0][0].count), assessmentCountBefore);
    await admin.query('DROP TRIGGER qa_reject_readiness_factor');
  }
  assert.equal((await request(founder, readinessBase + '/assessments', 'POST', undefined,
    { 'If-Match': `"${latestInputs.revision}"`, 'X-Business-Revision': '"7"' })).status, 201);

  const fileRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'vault-business-qa-'));
  if(process.env.RUN_BUSINESS_BENCHMARK==='true') {
    for(const [label,suffix] of [['Readiness current',readinessBase+'/current'],['Lifecycle history',lifeBase+'/lifecycle/history']]){
      for(let warm=0;warm<3;warm++)assert.equal((await request(founder,suffix)).status,200);
      const timings=[];for(let run=0;run<25;run++){const start=performance.now();assert.equal((await request(founder,suffix)).status,200);timings.push(performance.now()-start);}
      timings.sort((a,b)=>a-b);t.diagnostic(`${label}: 3 warmups, 25 serial requests; p50 ${timings[12].toFixed(1)} ms, p95 ${timings[23].toFixed(1)} ms, 0 errors`);
    }
  }
  process.env.BUSINESS_FILES_DIRECTORY = fileRoot;
  process.env.BUSINESS_FILES_LOCAL_ENABLED = 'true';
  process.env.BUSINESS_FILE_RATE_PER_MINUTE = '25';
  delete process.env.BUSINESS_PDF_SYNTHETIC_QA_ENABLED;
  const mediaBusiness = await request(founder, '', 'POST', {}, { 'Idempotency-Key': randomUUID() });
  const fileBase = '/api/v1/me/businesses/' + mediaBusiness.data.id + '/files';
  async function fileRequest(actor, url, { method = 'GET', bytes, mime = 'image/png', filename = 'qa.png', stage, revision = 1, key = randomUUID() } = {}) {
    let body;
    if (bytes) {
      body = new FormData();
      body.append('file', new Blob([bytes], { type: mime }), filename);
      if (stage) body.append('stage', stage);
    }
    return fetch(`http://127.0.0.1:${server.address().port}${url}`, {
      method, body, headers: {
        ...(actor && { Authorization: `Bearer ${actor.token}` }),
        'If-Match': `"${revision}"`, 'Idempotency-Key': key,
      },
    });
  }
  const png = await imageFixture();
  const logoKey = randomUUID();
  const putLogo = { method: 'PUT', bytes: png, key: logoKey };
  assert.equal((await fileRequest(null, fileBase)).status, 401);
  assert.equal((await fileRequest(investor, fileBase)).status, 403);
  assert.equal((await fileRequest(other, fileBase + '/logo', putLogo)).status, 404);
  assert.equal((await fileRequest(founder, fileBase + '/pitch-deck', {
    method: 'PUT', bytes: pdfFixture(), mime: 'application/pdf', filename: 'deck.pdf', stage: 'public',
  })).status, 404);
  const logoResponse = await fileRequest(founder, fileBase + '/logo', putLogo);
  assert.equal(logoResponse.status, 200);
  const logo = (await logoResponse.json()).data.files[0];
  const logoPath = fileBase + '/logo/' + logo.id + '/content';
  const logoBytes = await fileRequest(founder, logoPath);
  assert.equal(logoBytes.status, 200);
  assert.match(logoBytes.headers.get('cache-control'), /no-store/);
  const accessPage = await (await fileRequest(founder, fileBase + '/access-history')).json();
  assert.equal(accessPage.data.items[0].fileId, logo.id);
  assert.equal(accessPage.data.items[0].sha256, logo.sha256);
  assert.equal((await fileRequest(other, fileBase + '/access-history')).status, 404);
  assert.equal((await fileRequest(founder, fileBase + '/access-history?cursor=bad')).status, 400);
  if (!inPlace) {
    await admin.query(`CREATE TRIGGER qa_access_failure BEFORE INSERT ON business_file_access_events
      FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Synthetic audit failure'`);
    assert.equal((await fileRequest(founder, logoPath)).status, 500);
    await admin.query('DROP TRIGGER qa_access_failure');
    assert.equal((await (await fileRequest(founder, fileBase + '/access-history')).json()).data.items.length, 1);
  }
  for (let read = 0; read < 20; read++) assert.equal((await fileRequest(founder, logoPath)).status, 200);
  const accessFirst = (await (await fileRequest(founder, fileBase + '/access-history')).json()).data;
  assert.equal(accessFirst.items.length, 20);
  assert.ok(accessFirst.nextCursor);
  const accessLast = (await (await fileRequest(founder, fileBase + '/access-history?cursor=' + accessFirst.nextCursor)).json()).data;
  assert.equal(accessLast.items.length, 1);
  assert.equal(accessLast.nextCursor, null);
  assert.ok(!accessFirst.items.some(item => item.id === accessLast.items[0].id));
  if (process.env.RUN_BUSINESS_BENCHMARK === 'true') {
    const samples = [];
    for (let index = 0; index < 15; index++) {
      const start = performance.now();
      const response = await fileRequest(founder, logoPath);
      const content = await response.arrayBuffer();
      samples.push(performance.now() - start);
      assert.equal(response.status, 200);
      assert.equal(content.byteLength, logo.byteSize);
    }
    samples.sort((a, b) => a - b);
    t.diagnostic(`Protected logo: ${logo.byteSize} bytes; 15 serial reads, 0 errors; p50 ${samples[7].toFixed(1)} ms, p95 ${samples[14].toFixed(1)} ms`);
  }
  assert.equal((await fileRequest(other, logoPath)).status, 404);
  assert.equal((await fileRequest(founder, logoPath.replace(mediaBusiness.data.id, id))).status, 404);
  assert.equal((await fileRequest(founder, fileBase + '/cover/' + logo.id + '/content')).status, 404);
  assert.equal((await fileRequest(founder, fileBase + '/logo/%2E%2E%2Ftest/content')).status, 404);
  assert.equal((await fileRequest(founder, fileBase + '/cover', { method: 'PUT', bytes: png })).status, 409);
  assert.equal((await fileRequest(founder, fileBase + '/cover', { method: 'PUT', bytes: Buffer.from('invalid'), revision: 2 })).status, 400);
  assert.equal((await fileRequest(founder, fileBase + '/cover', { method: 'PUT', bytes: png, filename: 'bad.svg', revision: 2 })).status, 415);
  assert.equal((await fileRequest(founder, fileBase + '/cover', { method: 'PUT', bytes: Buffer.alloc(5 * 1024 * 1024 + 1), revision: 2 })).status, 413);
  const replacedBy = await imageFixture('#b07c38');
  if (!inPlace) {
    await admin.query(`CREATE TRIGGER qa_file_write_failure BEFORE INSERT ON protected_files
      FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Synthetic file metadata failure'`);
    assert.equal((await fileRequest(founder, fileBase + '/logo', { method: 'PUT', bytes: replacedBy, revision: 2 })).status, 500);
    assert.equal((await fs.readdir(fileRoot)).length, 1);
    assert.equal((await fileRequest(founder, logoPath)).status, 200);
    await admin.query('DROP TRIGGER qa_file_write_failure');
  }
  const coverResponse = await fileRequest(founder, fileBase + '/cover', { method: 'PUT', bytes: replacedBy, revision: 2 });
  assert.equal(coverResponse.status, 200);
  assert.equal((await fileRequest(founder, fileBase + '/logo', putLogo)).status, 200);
  process.env.BUSINESS_PDF_SYNTHETIC_QA_ENABLED = 'true';
  const pdfResponse = await fileRequest(founder, fileBase + '/pitch-deck', {
    method: 'PUT', bytes: pdfFixture(), mime: 'application/pdf', filename: 'deck.pdf', stage: 'public', revision: 3,
  });
  assert.equal(pdfResponse.status, 200);
  const uploaded = (await pdfResponse.json()).data;
  const document = uploaded.files.find(({ slot }) => slot === 'pitch-deck');
  const normal = await participant('founder', 'example.test');
  const normalDraft = await request(normal, '', 'POST', {}, { 'Idempotency-Key': randomUUID() });
  assert.equal((await fileRequest(normal, '/api/v1/me/businesses/' + normalDraft.data.id + '/files/pitch-deck', {
    method: 'PUT', bytes: pdfFixture(), mime: 'application/pdf', filename: 'deck.pdf', stage: 'public',
  })).status, 404);
  const pdfPath = fileBase + '/pitch-deck/' + document.id + '/content';
  assert.match((await fileRequest(founder, pdfPath)).headers.get('content-disposition'), /^attachment/);
  assert.equal((await fileRequest(other, pdfPath)).status, 404);
  delete process.env.BUSINESS_PDF_SYNTHETIC_QA_ENABLED;
  assert.equal((await fileRequest(founder, pdfPath)).status, 404);
  const fileReplay = await fileRequest(founder, fileBase + '/logo', putLogo);
  assert.equal((await fileReplay.json()).data.revision, 4);
  const beforeReplacement = uploaded.files.find(({ slot }) => slot === 'cover');
  const replaced = await fileRequest(founder, fileBase + '/cover', { method: 'PUT', bytes: png, revision: 4 });
  assert.equal(replaced.status, 200);
  const currentCover = (await replaced.json()).data.files.find(({ slot }) => slot === 'cover');
  const fileVersions=(await (await fileRequest(founder,fileBase+'/versions')).json()).data;
  assert.ok(fileVersions.items.some(item=>item.fileId===beforeReplacement.id&&!item.active));
  assert.ok(fileVersions.items.some(item=>item.fileId===currentCover.id&&item.active));
  assert.equal((await fileRequest(other,fileBase+'/versions')).status,404);
  assert.equal((await fileRequest(founder,fileBase+'/versions?cursor=bad')).status,400);
  assert.notEqual(currentCover.id, beforeReplacement.id);
  assert.equal((await fileRequest(founder, fileBase + '/cover/' + beforeReplacement.id + '/content')).status, 404);
  const detached = await fileRequest(founder, fileBase + '/logo', { method: 'DELETE', revision: 5 });
  assert.equal(detached.status, 200);
  const detachedVersions=(await (await fileRequest(founder,fileBase+'/versions')).json()).data;
  assert.equal(detachedVersions.items[0].action,'detach');
  assert.equal(detachedVersions.items[0].slot,'logo');
  assert.equal(detachedVersions.items[0].fileId,logo.id);
  assert.equal(detachedVersions.items[0].sha256,logo.sha256);
  assert.equal((await fileRequest(founder, logoPath)).status, 404);
  const detachedReplay = (await (await fileRequest(founder, fileBase + '/logo', putLogo)).json()).data;
  assert.equal(detachedReplay.revision, 6);
  assert.equal(detachedReplay.files.some(({ slot }) => slot === 'logo'), false);
  assert.equal((await fs.readdir(fileRoot)).length, 4);
  // C2: actual multi-document persistence, replacement lineage, owner access and detach.
  const collectionOwner=await participant('founder');
  const collectionBusiness=await request(collectionOwner,'','POST',{businessName:'Collection QA'},{'Idempotency-Key':randomUUID()});
  const collectionBase='/api/v1/me/businesses/'+collectionBusiness.data.id+'/documents';
  process.env.BUSINESS_PDF_SYNTHETIC_QA_ENABLED='true';
  process.env.BUSINESS_FILE_RATE_PER_MINUTE='60';
  const documentPut={method:'POST',bytes:pdfFixture(),mime:'application/pdf',filename:'first.pdf',stage:'stage_2',revision:1,key:randomUUID()};
  const firstDocumentResponse=await fileRequest(collectionOwner,collectionBase+'/pitch-deck',documentPut);assert.equal(firstDocumentResponse.status,200);
  const firstDocument=(await firstDocumentResponse.json()).data.documents[0];
  assert.equal((await fileRequest(collectionOwner,collectionBase+'/pitch-deck',documentPut)).status,200);
  const secondDocumentResponse=await fileRequest(collectionOwner,collectionBase+'/pitch-deck',{...documentPut,filename:'second.pdf',revision:2,key:randomUUID()});assert.equal(secondDocumentResponse.status,200);
  const secondPage=(await secondDocumentResponse.json()).data;assert.equal(secondPage.documents.length,2);assert.equal(secondPage.activeCount,2);
  const contentUrl=collectionBase+'/'+firstDocument.id+'/'+firstDocument.fileId+'/content';
  assert.equal((await fileRequest(collectionOwner,contentUrl)).status,200);assert.equal((await fileRequest(other,contentUrl)).status,404);
  assert.equal((await fileRequest(normal,collectionBase)).status,404);
  const replacedDocument=await fileRequest(collectionOwner,collectionBase+'/'+firstDocument.id,{...documentPut,method:'PUT',filename:'updated.pdf',revision:3,key:randomUUID()});assert.equal(replacedDocument.status,200);
  assert.equal((await fileRequest(collectionOwner,contentUrl)).status,404);
  const versions=(await(await fileRequest(collectionOwner,collectionBase+'/'+firstDocument.id+'/versions')).json()).data;
  assert.equal(versions.items.length,2);assert.equal(versions.items[0].version,2);assert.equal(versions.items[1].fileId,firstDocument.fileId);
  const removedDocument=await fileRequest(collectionOwner,collectionBase+'/'+firstDocument.id,{method:'DELETE',revision:4});assert.equal(removedDocument.status,200);assert.equal((await removedDocument.json()).data.documents.length,1);
  assert.equal((await fileRequest(collectionOwner,collectionBase+'/'+firstDocument.id+'/'+versions.items[0].fileId+'/content')).status,404);
  assert.equal((await fileRequest(other,collectionBase)).status,404);
  assert.equal((await fileRequest(collectionOwner,collectionBase+'?cursor=bad')).status,400);
  assert.equal((await fileRequest(collectionOwner,collectionBase+'/business-plan',{...documentPut,revision:5,key:randomUUID(),bytes:Buffer.from('not a PDF')})).status,400);
  assert.equal((await fileRequest(collectionOwner,collectionBase+'/pitch-deck',documentPut)).status,200);
  assert.equal((await(await fileRequest(collectionOwner,collectionBase)).json()).data.activeCount,1,'Replay cannot resurrect a detached document');
  if(!inPlace){
    await admin.query("CREATE TRIGGER qa_document_version_failure BEFORE INSERT ON business_evidence_versions FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Synthetic immutable version failure'");
    assert.equal((await fileRequest(collectionOwner,collectionBase+'/business-plan',{...documentPut,revision:5,key:randomUUID()})).status,500);
    await admin.query('DROP TRIGGER qa_document_version_failure');
    assert.equal((await(await fileRequest(collectionOwner,collectionBase)).json()).data.revision,5);
  }
  let collectionRevision=5;
  for(let index=0;index<49;index++){
    const response=await fileRequest(collectionOwner,collectionBase+'/business-plan',{...documentPut,revision:collectionRevision,key:randomUUID(),filename:`evidence-${index}.pdf`});assert.equal(response.status,200);
    collectionRevision=(await response.json()).data.revision;
  }
  const capacityPage=(await(await fileRequest(collectionOwner,collectionBase)).json()).data;
  assert.equal(capacityPage.activeCount,50);assert.equal(capacityPage.documents.length,20);assert.ok(capacityPage.nextCursor);
  const capacityPage2=(await(await fileRequest(collectionOwner,collectionBase+'?cursor='+capacityPage.nextCursor)).json()).data;
  const capacityPage3=(await(await fileRequest(collectionOwner,collectionBase+'?cursor='+capacityPage2.nextCursor)).json()).data;
  assert.equal(new Set([...capacityPage.documents,...capacityPage2.documents,...capacityPage3.documents].map(row=>row.id)).size,50);assert.equal(capacityPage3.nextCursor,null);
  assert.equal((await fileRequest(collectionOwner,collectionBase+'/business-plan',{...documentPut,revision:collectionRevision,key:randomUUID()})).status,400);
  assert.equal((await fileRequest(collectionOwner,collectionBase.replace('/documents','/files/pitch-deck'),{...documentPut,method:'PUT',revision:collectionRevision,key:randomUUID()})).status,400);
  const atCapacityReplace=await fileRequest(collectionOwner,collectionBase+'/'+capacityPage.documents[0].id,{...documentPut,method:'PUT',revision:collectionRevision,key:randomUUID()});assert.equal(atCapacityReplace.status,200);assert.equal((await atCapacityReplace.json()).data.activeCount,50);
  delete process.env.BUSINESS_PDF_SYNTHETIC_QA_ENABLED;
  process.env.BUSINESS_FILE_RATE_PER_MINUTE='25';
  assert.equal((await fileRequest(collectionOwner,collectionBase)).status,404);
  const retainedFileCount=(await fs.readdir(fileRoot)).length;
  assert.equal(retainedFileCount,57,'Collection retains 53 immutable files plus four original slot files');
  process.env.BUSINESS_FILES_QUOTA_BYTES = '1';
  const quotaOwner = await request(other, '', 'POST', {}, { 'Idempotency-Key': randomUUID() });
  assert.equal((await fileRequest(other, '/api/v1/me/businesses/' + quotaOwner.data.id + '/files/logo', putLogo)).status, 507);
  delete process.env.BUSINESS_FILES_QUOTA_BYTES;
  const interruptedOwner = await participant('founder');
  const interruptedDraft = await request(interruptedOwner, '', 'POST', {}, { 'Idempotency-Key': randomUUID() });
  const interruptedPath = '/api/v1/me/businesses/' + interruptedDraft.data.id + '/files';
  const abort = new AbortController();
  const stream = new ReadableStream({ start(controller) {
    controller.enqueue(Buffer.from('--qa-boundary\r\nContent-Disposition: form-data; name="file"; filename="slow.png"\r\nContent-Type: image/png\r\n\r\n'));
  } });
  const slowUpload = fetch(`http://127.0.0.1:${server.address().port}${interruptedPath}/logo`, {
    method: 'PUT', body: stream, duplex: 'half', signal: abort.signal,
    headers: { Authorization: 'Bearer ' + interruptedOwner.token, 'If-Match': '"1"',
      'Idempotency-Key': randomUUID(), 'Content-Type': 'multipart/form-data; boundary=qa-boundary' },
  }).catch(() => null);
  await delay(150);
  let overlappingReadFinished=false;
  const overlappingStart=performance.now();
  const overlappingRead=request(interruptedOwner,'/summary').then(result=>{overlappingReadFinished=true;return result;});
  try { await Promise.race([overlappingRead, delay(5000).then(() => { throw new Error('Summary blocked behind unfinished upload'); })]); }
  catch (error) { abort.abort(); throw error; }
  assert.equal(overlappingReadFinished, true);
  t.diagnostic(`Slow upload overlap: same-owner summary completed before abort=${overlappingReadFinished}; stream remains unfinished`);
  const revoke = admin.execute('UPDATE auth_sessions SET revoked_at = UTC_TIMESTAMP(3) WHERE public_id = ?',
    [interruptedOwner.sessionId]);
  abort.abort();
  await Promise.all([slowUpload, revoke]);
  const overlapResult=await overlappingRead;
  if(overlapResult.status===409) assert.equal(overlapResult.error.code,'TRANSACTION_CONFLICT');
  else assert.ok([200,401].includes(overlapResult.status),JSON.stringify(overlapResult));
  t.diagnostic(`Slow upload overlap summary latency ${(performance.now()-overlappingStart).toFixed(1)} ms, status ${overlapResult.status}; completed while stream was unfinished`);
  assert.equal(overlapResult.status, 200);
  assert.equal((await fileRequest(interruptedOwner, interruptedPath)).status, 401);
  assert.equal((await fs.readdir(fileRoot)).length, retainedFileCount);
  // Complete valid bytes after concurrent changes: the final transaction must reauthorize.
  for (const scenario of ['revision', 'revoked', 'role', 'suspended', 'submitted','collection_revoked','collection_submitted']) {
    const collectionRace=scenario.startsWith('collection_');
    if(collectionRace)process.env.BUSINESS_PDF_SYNTHETIC_QA_ENABLED='true';
    const actor = await participant('founder');
    const draft = await request(actor, '', 'POST', { businessName: 'Upload race', description: 'Synthetic race', industry: input.industry, businessStage: input.businessStage, location: 'Dhaka' }, { 'Idempotency-Key': randomUUID() });
    let source;
    // Native HTTP preserves the one-shot stream on a 401; Undici may attempt an
    // authentication retry and reject a non-replayable body before exposing it.
    const pending = new Promise((resolve, reject) => {
      source = http.request(`http://127.0.0.1:${server.address().port}/api/v1/me/businesses/${draft.data.id}/${collectionRace?'documents/business-plan':'files/logo'}`, {
        method: collectionRace?'POST':'PUT', headers: { Authorization: 'Bearer ' + actor.token,
          'If-Match': '"1"', 'Idempotency-Key': randomUUID(), 'Content-Type': 'multipart/form-data; boundary=qa-race' },
      }, response => { response.resume(); resolve({ status: response.statusCode }); });
      source.on('error', reject);
      source.write(Buffer.from(`--qa-race\r\nContent-Disposition: form-data; name="file"; filename="race.${collectionRace?'pdf':'png'}"\r\nContent-Type: ${collectionRace?'application/pdf':'image/png'}\r\n\r\n`));
    });
    const intakeMetrics = require('../src/modules/businesses/business.files').metrics;
    for (let check = 0; check < 100 && intakeMetrics().activeIntakes === 0; check++) await delay(20);
    assert.equal(intakeMetrics().activeIntakes, 1, 'Upload must reach authorized intake before the concurrent mutation');
    assert.equal((await request(actor, '/summary')).status, 200);
    if (scenario === 'revision') assert.equal((await request(actor, '/' + draft.data.id, 'PATCH', { description: 'Changed during upload' }, { 'If-Match': '"1"' })).status, 200);
    if (['revoked','collection_revoked'].includes(scenario)) await admin.execute('UPDATE auth_sessions SET revoked_at=UTC_TIMESTAMP(3) WHERE public_id=?', [actor.sessionId]);
    if (scenario === 'suspended') await admin.execute("UPDATE accounts SET status='suspended' WHERE id=?", [actor.dbId]);
    if (['submitted','collection_submitted'].includes(scenario)) {
      await admin.execute('UPDATE accounts SET email_verified_at=UTC_TIMESTAMP(3) WHERE id=?', [actor.dbId]);
      assert.equal((await request(actor, '/' + draft.data.id + '/submissions', 'POST', { confirm: true }, { 'If-Match': '"1"', 'Idempotency-Key': randomUUID() })).status, 202);
    }
    if (scenario === 'role') {
      await admin.execute("INSERT INTO account_roles(account_id,role_code,enrolled_at) VALUES(?,'investor',UTC_TIMESTAMP(3))", [actor.dbId]);
      await admin.execute("UPDATE accounts a JOIN account_roles r ON r.account_id=a.id AND r.role_code='investor' SET a.active_role_id=r.id WHERE a.id=?", [actor.dbId]);
    }
    source.write(collectionRace?pdfFixture():png); source.end(Buffer.from(collectionRace?'\r\n--qa-race\r\nContent-Disposition: form-data; name="stage"\r\n\r\nstage_2\r\n--qa-race--\r\n':'\r\n--qa-race--\r\n'));
    const response = await pending;
    assert.equal(response.status, ['revision','submitted','collection_submitted'].includes(scenario) ? 409 : ['revoked','collection_revoked'].includes(scenario) ? 401 : 403);
    const [[associations]] = await admin.execute('SELECT COUNT(*) AS count FROM business_documents d JOIN businesses b ON b.id=d.business_id WHERE b.public_id=?', [draft.data.id]);
    assert.equal(associations.count, 0);
    const [[collectionAssociations]]=await admin.execute('SELECT COUNT(*) AS count FROM business_evidence_documents d JOIN businesses b ON b.id=d.business_id WHERE b.public_id=?',[draft.data.id]);assert.equal(collectionAssociations.count,0);
    assert.equal((await fs.readdir(fileRoot)).length, retainedFileCount);
    if(collectionRace)delete process.env.BUSINESS_PDF_SYNTHETIC_QA_ENABLED;
  }
  await admin.execute(`INSERT INTO account_roles (account_id, role_code, enrolled_at) VALUES (?, 'investor', UTC_TIMESTAMP(3))`, [founder.dbId]);
  await admin.execute(`UPDATE accounts a JOIN account_roles r ON r.account_id = a.id SET a.active_role_id = r.id
    WHERE a.id = ? AND r.role_code = 'investor'`, [founder.dbId]);
  assert.equal((await request(founder, '/' + id)).status, 403);
  assert.equal((await fileRequest(founder, fileBase)).status, 403);
  await admin.execute('UPDATE auth_sessions SET revoked_at = UTC_TIMESTAMP(3) WHERE public_id = ?', [founder.sessionId]);
  assert.equal((await request(founder)).status, 401);

  if (process.env.RUN_BUSINESS_BENCHMARK === 'true') {
    const observer = await participant('founder');
    const [[role]] = await admin.execute("SELECT id FROM account_roles WHERE account_id = ? AND role_code = 'founder'", [observer.dbId]);
    const dataset = 1000;
    const fixtures = Array.from({ length: dataset }, (_, index) => [
      randomUUID(), role.id, 'benchmark-' + index, randomBytes(32).toString('hex'), 'Synthetic benchmark Business',
    ]);
    await admin.query(`INSERT INTO businesses
      (public_id, owner_account_role_id, operation_key, operation_hash, business_name) VALUES ?`, [fixtures]);
    if(!inPlace) await admin.query('DROP INDEX ix_business_owner_updated ON businesses');
    for (const [name, suffix] of [['list', '?limit=20'], ['summary', '/summary']]) {
      for (let warmup = 0; warmup < 3; warmup++) assert.equal((await request(observer, suffix)).status, 200);
      const samples = [];
      for (let index = 0; index < 25; index++) {
        const start = performance.now();
        const result = await request(observer, suffix);
        samples.push(performance.now() - start);
        assert.equal(result.status, 200);
        if (name === 'summary') assert.equal(result.data.totalBusinesses, dataset);
        else assert.equal(result.data.length, 20);
      }
      samples.sort((a, b) => a - b);
      t.diagnostic(`${name}: ${dataset} owned rows; 25 serial requests, 0 errors; p50 ${samples[12].toFixed(1)} ms, p95 ${samples[23].toFixed(1)} ms`);
    }
    const [plan] = await admin.execute(`EXPLAIN SELECT public_id FROM businesses WHERE owner_account_role_id = ?
      ORDER BY updated_at DESC, id DESC LIMIT 3`, [role.id]);
    t.diagnostic('Summary preview plan: ' + JSON.stringify(plan.map(({ type, key, rows, Extra }) => ({ type, key, rows, Extra }))));
    if(!inPlace) {
      await admin.query('CREATE INDEX ix_qa_business_owner_updated ON businesses(owner_account_role_id,updated_at,id)');
      const [indexedPlan]=await admin.execute('EXPLAIN SELECT public_id FROM businesses WHERE owner_account_role_id=? ORDER BY updated_at DESC,id DESC LIMIT 3',[role.id]);
      t.diagnostic('Candidate owner/update index plan: '+JSON.stringify(indexedPlan.map(({type,key,rows,Extra})=>({type,key,rows,Extra}))));
      for(let warm=0;warm<3;warm++)assert.equal((await request(observer,'/summary')).status,200);
      const samples=[];
      for(let run=0;run<25;run++){const start=performance.now();const result=await request(observer,'/summary');samples.push(performance.now()-start);assert.equal(result.status,200);assert.equal(result.data.totalBusinesses,dataset);}
      samples.sort((a,b)=>a-b);t.diagnostic(`Candidate index summary: same ${dataset} rows; 3 warmups, 25 serial requests, 0 errors; p50 ${samples[12].toFixed(1)} ms, p95 ${samples[23].toFixed(1)} ms`);
      const start=performance.now();const concurrent=await Promise.all(Array.from({length:20},()=>request(observer,'/summary')));
      assert.ok(concurrent.every(r=>r.status===200&&r.data.totalBusinesses===dataset));t.diagnostic(`20 concurrent summaries: ${(performance.now()-start).toFixed(1)} ms total, 0 errors`);
    }
    const freshSchema = name + '_fresh';
    await admin.query('CREATE DATABASE ??', [freshSchema]);
    await admin.changeUser({ database: freshSchema });
    await migrate();
    await migrate();
    const [[fresh]] = await admin.query('SELECT COUNT(*) AS count FROM schema_migrations');
    assert.equal(fresh.count, migrations.length);
    t.diagnostic(`Fresh schema: ${fresh.count} migrations, rerun verified`);
  }
});
