const assert = require('node:assert/strict');
const { createHash, randomBytes, randomUUID } = require('node:crypto');
const { once } = require('node:events');
const { test } = require('node:test');
const mysql = require('mysql2/promise');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { loadMigrations, runMigrations } = require('../scripts/run-migrations');
const { project } = require('../src/modules/businesses/lifecycle/projection');
const { captureSubmissionProjection, verifiedProjection } = require('../src/modules/disclosures/projection');
const { pdfFixture } = require('./business-file-fixtures');
const {
  assertHarnessConfig, assertFreshUnownedSchema, markSchemaCreated,
  assertPreprovisionedRuntimeScopes, dropOnlyOwnedSchemas, compareInventories,
} = require('./helpers/relationship-qa-safety');

async function readQaInventory(connection) {
  const [schemas] = await connection.query("SELECT SCHEMA_NAME FROM information_schema.SCHEMATA WHERE LEFT(SCHEMA_NAME, CHAR_LENGTH('vault_relationship_qa_'))='vault_relationship_qa_' OR LEFT(SCHEMA_NAME, CHAR_LENGTH('vault_relationship_upgrade_'))='vault_relationship_upgrade_'");
  const [grants] = await connection.query("SELECT * FROM mysql.db WHERE LEFT(Db, CHAR_LENGTH('vault_relationship_qa_'))='vault_relationship_qa_' OR LEFT(Db, CHAR_LENGTH('vault_relationship_upgrade_'))='vault_relationship_upgrade_'");
  const [applicationGrants] = await connection.query("SELECT * FROM mysql.db WHERE Db='vault_ventures_mobile'");
  return {
    schemas: schemas.map(row => row.SCHEMA_NAME),
    grants: grants.map(row => JSON.stringify(row)),
    applicationGrants: applicationGrants.map(row => JSON.stringify(row)),
  };
}

test('Phase 06 relationship, disclosure and migration behavior on isolated synthetic MariaDB',
  { skip: process.env.RUN_RELATIONSHIP_DB_TEST !== 'true' }, async t => {
    require('dotenv').config({ quiet: true });
    const config = { host: process.env.DB_HOST, port: Number(process.env.DB_PORT), user: process.env.DB_USER,
      password: process.env.DB_PASSWORD, database: process.env.DB_NAME, multipleStatements: true };
    assertHarnessConfig(config, {
      enabled: process.env.RUN_RELATIONSHIP_DB_TEST === 'true',
      allowDatabaseWrites: process.env.PARTICIPANT_RELATIONSHIP_QA_ALLOW_DB_WRITES === 'true',
      nodeEnv: process.env.NODE_ENV,
    });
    assert.equal(process.env.PARTICIPANT_RELATIONSHIP_QA_LOCAL_ROOT, 'true',
      'Relationship QA requires its explicitly selected local administrative setup connection.');
    const runtimeProbe = await mysql.createConnection({ ...config, database: undefined });
    try {
      const [runtimeGrants] = await runtimeProbe.query('SHOW GRANTS');
      assertPreprovisionedRuntimeScopes(runtimeGrants);
    } finally {
      await runtimeProbe.end();
    }
    const setup = await mysql.createConnection({ ...config, user: 'root', password: '', database: undefined });
    const envKeys = ['DB_NAME','NODE_ENV','PARTICIPANT_RELATIONSHIP_TEST_FIXTURES','PARTICIPANT_NDA_TEST_FIXTURES','SESSION_PERSISTENCE_ENABLED','PROFILE_ROLES_DEMO_ENABLED','JWT_ACCESS_SECRET','BUSINESS_FILES_DIRECTORY','BUSINESS_FILES_LOCAL_ENABLED','BUSINESS_PDF_SYNTHETIC_QA_ENABLED'];
    const previousEnv = Object.fromEntries(envKeys.map(key => [key, process.env[key]]));
    let database; let upgradeDatabase; let pool; let server; let rejectTrigger = false; let rejectConnectionEvent = false;let rejectDocumentAccess=false;
    let fixtureDb; let baselineInventory; let fileRoot; const testStorageKeys=new Set(); const ownedSchemas = new Set();
    t.after(async () => {
      const cleanupErrors = [];
      const attempt = async action => { try { await action(); } catch (error) { cleanupErrors.push(error); } };
      if (database && ownedSchemas.has(database) && setup.connection?.state !== 'disconnected') {
        await attempt(() => setup.changeUser({ database }));
      }
      if (rejectTrigger && setup.connection?.state !== 'disconnected') await attempt(() => setup.query('DROP TRIGGER IF EXISTS qa_reject_connection'));
      if (rejectConnectionEvent && setup.connection?.state !== 'disconnected') await attempt(() => setup.query('DROP TRIGGER IF EXISTS qa_reject_connection_event'));
      if (rejectDocumentAccess && setup.connection?.state !== 'disconnected') await attempt(() => setup.query('DROP TRIGGER IF EXISTS qa_reject_document_access'));
      if (server) await attempt(async () => { server.closeAllConnections(); await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve())); });
      if (pool) await attempt(() => pool.end());
      if (fixtureDb) await attempt(() => fixtureDb.end());
      const dropFailures = await dropOnlyOwnedSchemas(ownedSchemas, name => setup.query('DROP DATABASE ??', [name]));
      for (const failure of dropFailures) cleanupErrors.push(new Error(`Current-run schema cleanup failed for ${failure.schema}: ${failure.error.message}`));
      if(fileRoot){
        for(const key of testStorageKeys){try{if(!/^[a-f0-9]{64}$/.test(key))throw new Error('Unexpected test storage key.');await fs.unlink(path.join(fileRoot,key));}catch(error){if(error.code!=='ENOENT')cleanupErrors.push(error);}}
        await attempt(()=>fs.rmdir(fileRoot));
      }
      if (baselineInventory && setup.connection?.state !== 'disconnected') {
        await attempt(async () => {
          const after = await readQaInventory(setup);
          const delta = compareInventories(baselineInventory, after);
          const appDelta = compareInventories({ schemas: [], grants: baselineInventory.applicationGrants }, { schemas: [], grants: after.applicationGrants }).grants;
          if (delta.schemas.added.length || delta.grants.added.length || appDelta.added.length || ownedSchemas.size) {
            throw new Error(`Read-only QA inventory detected ${delta.schemas.added.length} unexpected schema(s), ${delta.grants.added.length} new QA privilege row(s), ${appDelta.added.length} application-schema privilege row(s), and ${ownedSchemas.size} uncleaned current-run schema(s). No automatic privilege cleanup was attempted.`);
          }
          if (delta.schemas.missing.length || delta.grants.missing.length || appDelta.missing.length) {
            throw new Error('Read-only QA inventory changed pre-existing resources; no automatic cleanup of baseline resources was attempted.');
          }
        });
      } else if (ownedSchemas.size) cleanupErrors.push(new Error('QA baseline inventory unavailable; current-run resource cleanup could not be independently verified.'));
      await attempt(() => setup.end());
      for (const [key, value] of Object.entries(previousEnv)) if (value === undefined) delete process.env[key]; else process.env[key] = value;
      if (cleanupErrors.length) throw new AggregateError(cleanupErrors, 'Relationship QA cleanup or post-run verification was incomplete.');
    });
    baselineInventory = await readQaInventory(setup);
    database = `vault_relationship_qa_${randomBytes(6).toString('hex')}`;
    assertFreshUnownedSchema(database, 'qa', new Set(baselineInventory.schemas), ownedSchemas);
    await setup.query('CREATE DATABASE ?? CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci', [database]);
    markSchemaCreated(database, 'qa', ownedSchemas);
    await setup.changeUser({ database });
    const [[version]] = await setup.query('SELECT VERSION() AS version');
    t.diagnostic(`Synthetic-only schema ${database}; MariaDB ${version.version}`);
    const migrations = await loadMigrations();
    await runMigrations({ connection: setup, migrations, includeDemoCatalog: true, log: () => {} });

    Object.assign(process.env, { DB_NAME: database, NODE_ENV: 'test', PARTICIPANT_RELATIONSHIP_TEST_FIXTURES: 'true',
      PARTICIPANT_NDA_TEST_FIXTURES: 'true', SESSION_PERSISTENCE_ENABLED: 'true', PROFILE_ROLES_DEMO_ENABLED: 'true', JWT_ACCESS_SECRET: randomBytes(48).toString('hex') });
    fileRoot=await fs.mkdtemp(path.join(os.tmpdir(),'vault-relationship-documents-'));
    Object.assign(process.env,{BUSINESS_FILES_DIRECTORY:fileRoot,BUSINESS_FILES_LOCAL_ENABLED:'true',BUSINESS_PDF_SYNTHETIC_QA_ENABLED:'true'});
    fixtureDb = await mysql.createConnection({ ...config, database });
    const { signAccessToken } = require('../src/modules/auth/session-token');
    let lastDisclosureRouteError = null;
    const errorHandlerModule = require('../src/middleware/error-handler');
    const originalErrorHandler = errorHandlerModule.errorHandler;
    errorHandlerModule.errorHandler = (error,req,res,next) => {
      if (process.env.NODE_ENV === 'test' && req.path?.includes('/disclosure/')) {
        lastDisclosureRouteError = { name:error.name, message:error.message, code:error.code, errno:error.errno, sqlState:error.sqlState };
      }
      return originalErrorHandler(error,req,res,next);
    };
    const app = require('../src/app');
    pool = require('../src/config/database');
    server = app.listen(0, '127.0.0.1'); await once(server, 'listening');
    const base = `http://127.0.0.1:${server.address().port}`;
    const people = new Map();
    const [[stage2Skill]] = await fixtureDb.query("SELECT id,value_code FROM reference_list_entries WHERE list_code='skill' AND is_active=1 ORDER BY id LIMIT 1");

    async function participant(role, label, roles = [role]) {
      const accountPublicId = randomUUID();
      const [a] = await fixtureDb.execute('INSERT INTO accounts(public_id,email,password_hash,display_name) VALUES(?,?,?,?)',
        [accountPublicId, `${accountPublicId}@example.invalid`, 'synthetic-hash', label]);
      const roleRows = {};
      for (const code of roles) {
        const [r] = await fixtureDb.execute('INSERT INTO account_roles(account_id,role_code,enrolled_at) VALUES(?,?,UTC_TIMESTAMP(3))', [a.insertId, code]);
        roleRows[code] = Number(r.insertId);
        if (code === 'founder') await fixtureDb.execute('INSERT INTO founder_profiles(account_role_id) VALUES(?)', [r.insertId]);
        if (code === 'investor') await fixtureDb.execute('INSERT INTO investor_profiles(account_role_id) VALUES(?)', [r.insertId]);
        if (code === 'professional') await fixtureDb.execute('INSERT INTO professional_profiles(account_role_id,professional_title) VALUES(?,?)', [r.insertId, `${label} · Product`]);
      }
      const activeRoleId = roleRows[role];
      await fixtureDb.execute('UPDATE accounts SET active_role_id=? WHERE id=?', [activeRoleId, a.insertId]);
      const sessionId = randomUUID();
      await fixtureDb.execute(`INSERT INTO auth_sessions(public_id,family_id,account_id,refresh_token_hash,issued_at,expires_at)
        VALUES(?,?,?,?,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3)+INTERVAL 1 DAY)`, [sessionId, randomUUID(), a.insertId, randomBytes(32).toString('hex')]);
      const person = { accountId: Number(a.insertId), publicId: accountPublicId, roleRows, sessionId,
        token: signAccessToken({ accountId: accountPublicId, sessionId }) };
      people.set(label, person); return person;
    }
    async function setRole(person, role) {
      await fixtureDb.execute('UPDATE accounts SET active_role_id=? WHERE id=?', [person.roleRows[role], person.accountId]);
      person.token = signAccessToken({ accountId: person.publicId, sessionId: person.sessionId });
    }
    async function call(person, method, path, body) {
      const response = await fetch(`${base}/api/v1${path}`, { method, headers: { Authorization: `Bearer ${person.token}`, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
      return { status: response.status, json: await response.json().catch(() => ({})) };
    }
    async function rawCall(person,method,path,init={}){return fetch(`${base}/api/v1${path}`,{...init,method,headers:{Authorization:`Bearer ${person.token}`,...init.headers}});}
    async function uploadProtectedDocument(person,business,kind,stage,revision,method='POST',documentId){
      const body=new FormData();body.append('file',new Blob([pdfFixture()],{type:'application/pdf'}),`${kind}.pdf`);body.append('stage',stage);
      return rawCall(person,method,`/me/businesses/${business.id}/documents/${documentId??kind}`,{body,headers:{'If-Match':`"${revision}"`,'Idempotency-Key':randomUUID()}});
    }
    async function businessFor(owner, name, status = 'published', captureDisclosure = true) {
      const businessId = randomUUID(); const operationKey = randomUUID();
      const [b] = await fixtureDb.execute(`INSERT INTO businesses(public_id,owner_account_role_id,operation_key,operation_hash,business_name,status,lifecycle_revision,
        problem_statement,proposed_solution,target_customer,revenue_method,funding_target_bdt,funding_purpose,risk_level,expected_involvement,
        required_experience_level,required_availability,compensation_preference,team_capability_summary)
        VALUES(?,?,?,?,?,?,1,?,?,?,?,?,?,?,?,?,?,?,?)`, [businessId, owner.roleRows.founder, operationKey, randomBytes(32).toString('hex'), name, status,
        `Synthetic problem: ${name}`, `Synthetic solution: ${name}`, 'Synthetic customer group', 'Synthetic revenue method', '1000000.00',
        'Synthetic test funding use', 'moderate', 'advisory', 'experienced', 'flexible', 'hybrid', 'Synthetic capability requirements']);
      const internalId = Number(b.insertId);
      await fixtureDb.execute('INSERT INTO business_required_skills(business_id,skill_entry_id) VALUES(?,?)',[internalId,stage2Skill.id]);
      await fixtureDb.execute('INSERT INTO business_accepted_investment_modes(business_id,mode) VALUES(?,?),(?,?)',[internalId,'micro',internalId,'large_standard']);
      const snapshot = { id: businessId, businessName: name, description: null, industry: null, industryLabel: null,
        businessStage: null, stageLabel: null, location: null, businessModelSummary: null, marketCompetitionSummary: null, tractionValidationSummary: null };
      const safe = project(snapshot); const digest = createHash('sha256').update(JSON.stringify(safe)).digest('hex');
      const [submission] = await fixtureDb.execute(`INSERT INTO business_submissions(public_id,business_id,content_revision,projection_version,snapshot_json,snapshot_sha256,status)
        VALUES(?,?,1,'business-teaser-v1',?,?,?)`, [randomUUID(), internalId, JSON.stringify(snapshot), digest, status === 'published' ? 'approved' : 'pending_review']);
      const [[disclosureSchema]] = await fixtureDb.query(`SELECT COUNT(*) AS n FROM information_schema.tables
        WHERE table_schema=DATABASE() AND table_name='business_submission_disclosure_projections'`);
      if (captureDisclosure && Number(disclosureSchema.n) === 1) await captureSubmissionProjection(fixtureDb,{internalId,contentRevision:1},{id:submission.insertId,contentRevision:1,snapshotHash:digest});
      if (status === 'published') await fixtureDb.execute(`INSERT INTO business_status_events(public_id,business_id,submission_id,actor_account_role_id,operation_key,request_hash,previous_status,new_status,event_type,content_revision,lifecycle_revision)
        VALUES(?,?,?,?,?,?,'approved','published','publish',1,1)`, [randomUUID(), internalId, submission.insertId, owner.roleRows.founder, randomBytes(16), randomBytes(32).toString('hex')]);
      return { id: businessId, internalId };
    }
    async function attachSyntheticProtectedDocument(business, kind, version=1) {
      const storage=require('../src/modules/businesses/business.file-storage');const lifecycle={};
      const uploaded=await storage.store(fixtureDb,fileRoot,{bytes:pdfFixture(),filename:`synthetic-${kind}-v${version}.pdf`,mimeType:'application/pdf'},founder.accountId,'business_pdf',lifecycle);
      await lifecycle.release?.();
      const [[stored]]=await fixtureDb.execute('SELECT storage_key FROM protected_files WHERE id=?',[uploaded.internalId]);testStorageKeys.add(stored.storage_key);
      let document;
      if(version===1){const [created]=await fixtureDb.execute('INSERT INTO business_evidence_documents(public_id,business_id,kind,current_file_id,current_version) VALUES(?,?,?,?,1)',[randomUUID(),business.internalId,kind,uploaded.internalId]);document={id:Number(created.insertId)};}
      else {const [[existing]]=await fixtureDb.execute('SELECT id,current_version FROM business_evidence_documents WHERE business_id=? AND kind=? ORDER BY id LIMIT 1',[business.internalId,kind]);document={id:Number(existing.id)};}
      const stage=kind==='pitch-deck'?'stage_3':'stage_4';
      await fixtureDb.execute('INSERT INTO business_evidence_versions(document_id,version,file_id,disclosure_stage,resource_revision) VALUES(?,?,?,?,1)',[document.id,version,uploaded.internalId,stage]);
      if(version>1)await fixtureDb.execute('UPDATE business_evidence_documents SET current_file_id=?,current_version=? WHERE id=?',[uploaded.internalId,version,document.id]);
      const [[row]]=await fixtureDb.execute('SELECT public_id AS documentId FROM business_evidence_documents WHERE id=?',[document.id]);return row.documentId;
    }
    async function stage2ReadyConnection(business, target, targetRole) {
      const interest = await call(founder, 'POST', '/interests', { businessId: business.id, targetAccountId: target.publicId, targetRole });
      assert.equal(interest.status, 201, `Synthetic race Interest setup failed: ${JSON.stringify(interest)}`);
      const connected = await call(target, 'POST', `/interests/${interest.json.data.interestId}/respond`, { action: 'accept' });
      assert.equal(connected.status, 200, `Synthetic race Connection setup failed: ${JSON.stringify(connected)}`);
      const connectionId = connected.json.data.connectionId;
      const preview = await call(founder, 'GET', `/connections/${connectionId}/disclosure`);
      assert.equal(preview.status, 200, `Synthetic Stage 2 preview setup failed: ${JSON.stringify(preview)}`);
      const granted = await call(founder, 'POST', `/connections/${connectionId}/disclosure/grant`, {
        expectedRevision: 0,
        projectionVersion: preview.json.data.preview.projectionVersion,
        projectionDigest: preview.json.data.preview.projectionDigest,
      });
      assert.equal(granted.status, 200, `Synthetic Stage 2 grant setup failed: ${JSON.stringify(granted)}`);
      return connectionId;
    }
    async function startNdaRequest(connectionId) {
      const response = await call(founder, 'POST', `/connections/${connectionId}/nda/requests`, {});
      assert.equal(response.status, 201, `Synthetic NDA request setup failed: ${JSON.stringify(response)}`);
      return response.json.data.requestId;
    }
    async function ndaRaceSnapshot(connectionId) {
      const [[row]] = await fixtureDb.execute(`SELECT c.status AS connectionStatus,c.closed_at AS closedAt,
        n.public_id AS requestId,n.current_state AS requestState,n.revision AS requestRevision,
        (n.created_at<=c.closed_at) AS requestBeforeClosure,
        (SELECT COUNT(*) FROM participant_nda_requests x WHERE x.connection_id=c.id) AS requestCount,
        (SELECT COUNT(*) FROM participant_nda_acceptances a JOIN participant_nda_requests x ON x.id=a.nda_request_id WHERE x.connection_id=c.id) AS acceptanceCount,
        (SELECT COUNT(*) FROM participant_nda_events e JOIN participant_nda_requests x ON x.id=e.nda_request_id WHERE x.connection_id=c.id AND e.action='request_created') AS requestEvents,
        (SELECT COUNT(*) FROM participant_nda_events e JOIN participant_nda_requests x ON x.id=e.nda_request_id WHERE x.connection_id=c.id AND e.action IN ('founder_accepted','viewer_accepted','bilateral_accepted')) AS acceptanceEvents,
        (SELECT COUNT(*) FROM participant_connection_events e WHERE e.connection_id=c.id AND e.event_type='connection_closed') AS closureEvents,
        (SELECT current_state FROM participant_disclosure_authorizations d WHERE d.connection_id=c.id) AS disclosureState
        FROM participant_connections c LEFT JOIN participant_nda_requests n ON n.connection_id=c.id
        WHERE c.public_id=? LIMIT 1`, [connectionId]);
      return row;
    }
    async function publishSyntheticRevision(owner, business, contentRevision, lifecycleRevision) {
      const [[prior]] = await fixtureDb.execute('SELECT snapshot_json FROM business_submissions WHERE business_id=? ORDER BY id DESC LIMIT 1', [business.internalId]);
      const priorSnapshot = typeof prior.snapshot_json === 'string' ? JSON.parse(prior.snapshot_json) : prior.snapshot_json;
      const snapshot = project(priorSnapshot);
      const snapshotJson = JSON.stringify(snapshot); const snapshotHash = createHash('sha256').update(snapshotJson).digest('hex');
      const [submission] = await fixtureDb.execute(`INSERT INTO business_submissions(public_id,business_id,content_revision,projection_version,snapshot_json,snapshot_sha256,status)
        VALUES(?, ?, ?, 'business-teaser-v1', ?, ?, 'approved')`, [randomUUID(), business.internalId, contentRevision, snapshotJson, snapshotHash]);
      await captureSubmissionProjection(fixtureDb, { internalId: business.internalId, contentRevision },
        { id: submission.insertId, contentRevision, snapshotHash });
      await fixtureDb.execute("UPDATE businesses SET status='published',lifecycle_revision=?,revision=revision+1 WHERE id=?", [lifecycleRevision, business.internalId]);
      const eventId = randomUUID();
      await fixtureDb.execute(`INSERT INTO business_status_events(public_id,business_id,submission_id,actor_account_role_id,operation_key,request_hash,
        previous_status,new_status,event_type,content_revision,lifecycle_revision)
        VALUES(?,?,?,?,?,?,'approved','published','publish',?,?)`, [eventId, business.internalId, submission.insertId,
        owner.roleRows.founder, randomBytes(16), randomBytes(32).toString('hex'), contentRevision, lifecycleRevision]);
      return { submissionId: Number(submission.insertId), eventId, contentRevision, lifecycleRevision };
    }
    async function grantDiscovery(person, role) {
      await fixtureDb.execute(`INSERT INTO participant_discoverability_consent_events(public_id,account_id,account_role_id,role_code,purpose_code,disclosure_version,event_type)
        VALUES(?,?,?,?,'general_discovery','participant-discovery-v1','grant')`, [randomUUID(), person.accountId, person.roleRows[role], role]);
    }

    const founder = await participant('founder', 'Founder Synthetic');
    const investor = await participant('investor', 'Investor Synthetic');
    const investorTwo = await participant('investor', 'Investor Synthetic Two');
    const professional = await participant('professional', 'Professional Synthetic');
    const dual = await participant('investor', 'Dual-role Synthetic', ['investor','professional']);
    const outsider = await participant('investor', 'Unrelated Synthetic');
    const otherFounder = await participant('founder', 'Other Founder Synthetic');
    const business = await businessFor(founder, 'Synthetic Published One');
    const ndaDeclineBusiness = await businessFor(founder, 'Synthetic NDA Decline/Re-request Business');
    const ndaConcurrencyBusiness = await businessFor(founder, 'Synthetic NDA Concurrency Business');
    const ndaActionRaceBusiness = await businessFor(founder, 'Synthetic NDA Accept/Decline Race Business');
    const ndaInitiationClosureBusiness = await businessFor(founder, 'Synthetic NDA Initiation Closure Race Business');
    const ndaAcceptanceClosureBusiness = await businessFor(founder, 'Synthetic NDA Acceptance Closure Race Business');
    const ndaAcceptanceRevocationBusiness = await businessFor(founder, 'Synthetic NDA Acceptance Revocation Race Business');
    const ndaStage3Business = await businessFor(founder, 'Synthetic Stage 3 Tier 1 Business');
    const pitchDeckDocumentId=await attachSyntheticProtectedDocument(ndaStage3Business,'pitch-deck');
    const businessPlanDocumentId=await attachSyntheticProtectedDocument(ndaStage3Business,'business-plan');
    const ndaPostTierBusiness = await businessFor(founder, 'Synthetic Post-NDA Tier 1 Business');
    const otherBusiness = await businessFor(founder, 'Synthetic Published Two');
    const draftDocumentsBusiness=await businessFor(founder,'Synthetic Draft Document Management','draft',false);
    const wrongCategoryUpload=await uploadProtectedDocument(founder,draftDocumentsBusiness,'pitch-deck','stage_2',1);
    assert.equal(wrongCategoryUpload.status,400,'Stage 2 client tag cannot classify a protected Pitch Deck');
    const firstPitchUpload=await uploadProtectedDocument(founder,draftDocumentsBusiness,'pitch-deck','stage_3',1);
    assert.equal(firstPitchUpload.status,200,await firstPitchUpload.clone().text());
    const firstPitchPage=(await firstPitchUpload.json()).data;assert.equal(firstPitchPage.documents[0].stage,'stage_3');assert.equal(firstPitchPage.documents[0].version,1);
    const draftPitchId=firstPitchPage.documents[0].id;
    const [[firstPitchStorage]]=await fixtureDb.execute('SELECT storage_key FROM protected_files WHERE public_id=?',[firstPitchPage.documents[0].fileId]);testStorageKeys.add(firstPitchStorage.storage_key);
    const wrongReplacement=await uploadProtectedDocument(founder,draftDocumentsBusiness,'pitch-deck','stage_4',firstPitchPage.revision,'PUT',draftPitchId);
    assert.equal(wrongReplacement.status,400,'Replacement cannot change a Pitch Deck to Stage 4');
    const secondPitchUpload=await uploadProtectedDocument(founder,draftDocumentsBusiness,'pitch-deck','stage_3',firstPitchPage.revision,'PUT',draftPitchId);
    assert.equal(secondPitchUpload.status,200,await secondPitchUpload.clone().text());
    const secondPitchPage=(await secondPitchUpload.json()).data;assert.equal(secondPitchPage.documents[0].version,2,'Replacement appends a new immutable version');
    const [[secondPitchStorage]]=await fixtureDb.execute('SELECT storage_key FROM protected_files WHERE public_id=?',[secondPitchPage.documents[0].fileId]);testStorageKeys.add(secondPitchStorage.storage_key);
    const draftPitchVersions=await call(founder,'GET',`/me/businesses/${draftDocumentsBusiness.id}/documents/${draftPitchId}/versions`);
    assert.equal(draftPitchVersions.status,200);assert.equal(draftPitchVersions.json.data.items.length,2);
    assert.notEqual(draftPitchVersions.json.data.items[0].fileId,draftPitchVersions.json.data.items[1].fileId);
    assert.ok(draftPitchVersions.json.data.items.every(item=>item.stage==='stage_3'));
    const detachedPitch=await rawCall(founder,'DELETE',`/me/businesses/${draftDocumentsBusiness.id}/documents/${draftPitchId}`,{headers:{'If-Match':`"${secondPitchPage.revision}"`,'Idempotency-Key':randomUUID()}});
    assert.equal(detachedPitch.status,200);const detachedVersions=await call(founder,'GET',`/me/businesses/${draftDocumentsBusiness.id}/documents/${draftPitchId}/versions`);
    assert.equal(detachedVersions.json.data.active,false,'Detach preserves historical evidence without restoring it');assert.equal(detachedVersions.json.data.items.length,2);
    const legacyBusiness = await businessFor(founder, 'Synthetic Existing Published Without Stage 2 Snapshot', 'published', false);
    const revisionBusiness = await businessFor(founder, 'Synthetic Disclosure Revision Business');
    const otherFoundersBusiness = await businessFor(otherFounder, 'Other Founder Published Business');
    const raceBusiness = await businessFor(founder, 'Synthetic Race Business');
    const roleBusiness = await businessFor(founder, 'Synthetic Role Isolation Business');
    const closureRaceBusiness = await businessFor(founder, 'Synthetic Closure Race Business');
    const draft = await businessFor(founder, 'Synthetic Draft', 'draft');
    await grantDiscovery(investor, 'investor'); await grantDiscovery(investorTwo, 'investor'); await grantDiscovery(professional, 'professional');
    await grantDiscovery(dual, 'investor'); await grantDiscovery(dual, 'professional');
    const skill=stage2Skill;
    await fixtureDb.execute('INSERT INTO professional_skills(professional_profile_id,skill_entry_id,proficiency) SELECT id,?,\'advanced\' FROM professional_profiles WHERE account_role_id=?', [skill.id, professional.roleRows.professional]);

    // All four initiation directions. Founder outreach uses current role-specific general-discovery consent.
    const fi = await call(founder, 'POST', '/interests', { businessId: business.id, targetAccountId: investor.publicId, targetRole: 'investor' });
    assert.equal(fi.status, 201); assert.equal(fi.json.data.status, 'pending'); assert.equal(fi.json.data.direction, 'outgoing');
    const duplicate = await call(founder, 'POST', '/interests', { businessId: business.id, targetAccountId: investor.publicId, targetRole: 'investor' });
    assert.equal(duplicate.status, 200); assert.equal(duplicate.json.data.interestId, fi.json.data.interestId);
    const reverse = await call(investor, 'POST', '/interests', { businessId: business.id });
    assert.equal(reverse.status, 200); assert.equal(reverse.json.data.direction, 'incoming'); assert.equal(reverse.json.data.status, 'pending');
    const investorInbox = await call(investor, 'GET', '/interests?direction=incoming');
    assert.equal(investorInbox.status, 200); assert.equal(investorInbox.json.data.items.length, 1);
    const beforeGet = await fixtureDb.query('SELECT COUNT(*) AS n FROM participant_interest_events');
    const detailDenied = await call(outsider, 'GET', `/interests/${fi.json.data.interestId}`); assert.equal(detailDenied.status, 404);
    const afterGet = await fixtureDb.query('SELECT COUNT(*) AS n FROM participant_interest_events'); assert.equal(beforeGet[0][0].n, afterGet[0][0].n);
    const accepted = await call(investor, 'POST', `/interests/${fi.json.data.interestId}/respond`, { action: 'accept' });
    assert.equal(accepted.status, 200); assert.ok(accepted.json.data.connectionId);
    const acceptReplay = await call(investor, 'POST', `/interests/${fi.json.data.interestId}/respond`, { action: 'accept' }); assert.equal(acceptReplay.status, 200);
    const connections = await call(founder, 'GET', `/connections?businessId=${business.id}`); assert.equal(connections.status, 200); assert.equal(connections.json.data.items.length, 1);
    assert.equal(connections.json.data.items[0].status, 'active');
    assert.equal(connections.json.data.items[0].revision, 1);
    const founderConnection = await call(founder, 'GET', `/connections/${accepted.json.data.connectionId}`);
    assert.equal(founderConnection.status, 200); assert.equal(founderConnection.json.data.history[0].type, 'connection_established');
    assert.equal(founderConnection.json.data.history[0].actor.role, 'investor');
    assert.equal(founderConnection.json.data.acceptedInterest.id, fi.json.data.interestId);
    assert.equal(await require('../src/modules/relationships/applications').hasActiveBusinessRelationship(fixtureDb,
      business.internalId, founder.roleRows.founder, investor.roleRows.investor), true);
    const teaserBeforeApproval = await call(investor,'GET',`/discovery/businesses/${business.id}?stage=2`);
    assert.equal(teaserBeforeApproval.status,200,JSON.stringify(teaserBeforeApproval.json)); assert.equal(teaserBeforeApproval.json.data.disclosureStage,1);
    assert.equal(teaserBeforeApproval.json.data.fundingTargetBdt,undefined,'Active Connection and client stage parameters do not unlock Stage 2');
    assert.equal(teaserBeforeApproval.json.data.readiness,undefined); assert.equal(teaserBeforeApproval.json.data.canRequest,true);
    const outsiderDisclosure = await call(outsider,'GET',`/connections/${accepted.json.data.connectionId}/disclosure`); assert.equal(outsiderDisclosure.status,404);
    const disclosureRequest = await call(investor,'POST',`/connections/${accepted.json.data.connectionId}/disclosure/request`,{});
    assert.equal(disclosureRequest.status,201); assert.equal(disclosureRequest.json.data.effectiveStage,1);
    assert.equal(disclosureRequest.json.data.authorizationState,'pending'); assert.equal(disclosureRequest.json.data.projection,undefined);
    const duplicateDisclosureRequest = await call(investor,'POST',`/connections/${accepted.json.data.connectionId}/disclosure/request`,{});
    assert.equal(duplicateDisclosureRequest.status,200); assert.equal(duplicateDisclosureRequest.json.meta.duplicate,true);
    const founderDisclosurePreview = await call(founder,'GET',`/connections/${accepted.json.data.connectionId}/disclosure`);
    assert.equal(founderDisclosurePreview.status,200); assert.equal(founderDisclosurePreview.json.data.canGrant,true);
    assert.equal(founderDisclosurePreview.json.data.preview.fields.fundingTargetBdt,'1000000.00');
    assert.equal(founderDisclosurePreview.json.data.preview.fields.problemStatement,'Synthetic problem: Synthetic Published One');
    assert.equal(founderDisclosurePreview.json.data.preview.fields.microProposedTerms,undefined);
    assert.equal(founderDisclosurePreview.json.data.preview.fields.readiness,undefined);
    const staleDisclosureGrant = await call(founder,'POST',`/connections/${accepted.json.data.connectionId}/disclosure/grant`,
      {expectedRevision:1,projectionVersion:'business-stage2-v1',projectionDigest:'f'.repeat(64)});
    assert.equal(staleDisclosureGrant.status,409);
    const grantDisclosure = await call(founder,'POST',`/connections/${accepted.json.data.connectionId}/disclosure/grant`,
      {expectedRevision:1,projectionVersion:founderDisclosurePreview.json.data.preview.projectionVersion,
        projectionDigest:founderDisclosurePreview.json.data.preview.projectionDigest});
    assert.equal(grantDisclosure.status,200); assert.equal(grantDisclosure.json.data.effectiveStage,2);
    const ndaUnavailable = await call(founder,'GET',`/connections/${accepted.json.data.connectionId}/nda`);
    assert.equal(ndaUnavailable.status,200); assert.equal(ndaUnavailable.json.data.canInitiate,false);
    assert.equal(ndaUnavailable.json.data.unavailableReason,'Confidentiality agreement is not available yet.');
    const missingAgreementAttempt = await call(founder,'POST',`/connections/${accepted.json.data.connectionId}/nda/requests`,{});
    assert.equal(missingAgreementAttempt.status,503); assert.equal(missingAgreementAttempt.json.error.code,'NDA_AGREEMENT_UNAVAILABLE');
    await fixtureDb.execute(`INSERT INTO legal_document_versions(doc_type,version_label,body_text,content_sha256,effective_from,retired_at)
      VALUES('nda','synthetic-test-empty','',?,UTC_TIMESTAMP(3),NULL)`,[createHash('sha256').update('','utf8').digest('hex')]);
    assert.equal((await call(founder,'POST',`/connections/${accepted.json.data.connectionId}/nda/requests`,{})).status,503,'Empty agreement content cannot become eligible even with the empty-string digest');
    await fixtureDb.execute("DELETE FROM legal_document_versions WHERE doc_type='nda' AND version_label='synthetic-test-empty'");
    const ndaBody = 'SYNTHETIC NON-LEGAL TEST FIXTURE\nTechnical acceptance test only. This content is not a legal agreement.';
    const ndaDigest = createHash('sha256').update(ndaBody,'utf8').digest('hex');
    await fixtureDb.execute(`INSERT INTO legal_document_versions(doc_type,version_label,body_text,content_sha256,effective_from,retired_at)
      VALUES('nda','synthetic-test-v1',?,?,UTC_TIMESTAMP(3),NULL)`,[ndaBody,ndaDigest]);
    const ndaReady = await call(founder,'GET',`/connections/${accepted.json.data.connectionId}/nda`);
    assert.equal(ndaReady.json.data.canInitiate,true);
    assert.equal((await call(investor,'POST',`/connections/${accepted.json.data.connectionId}/nda/requests`,{})).status,404,'Viewer cannot initiate NDA');
    const ndaCreated = await call(founder,'POST',`/connections/${accepted.json.data.connectionId}/nda/requests`,{});
    assert.equal(ndaCreated.status,201); assert.equal(ndaCreated.json.data.status,'pending'); assert.equal(ndaCreated.json.data.agreement.content,ndaBody);
    const ndaId = ndaCreated.json.data.requestId;
    const duplicateNdaRequest = await call(founder,'POST',`/connections/${accepted.json.data.connectionId}/nda/requests`,{});
    assert.equal(duplicateNdaRequest.status,200); assert.equal(duplicateNdaRequest.json.data.requestId,ndaId,'Retry returns the same pending NDA request');
    const [[noNdaAcceptance]] = await fixtureDb.execute('SELECT COUNT(*) AS n FROM participant_nda_acceptances WHERE nda_request_id=(SELECT id FROM participant_nda_requests WHERE public_id=?)',[ndaId]);
    assert.equal(Number(noNdaAcceptance.n),0,'Initiation does not create acceptance evidence');
    const deniedNdaRead = await call(outsider,'GET',`/nda/requests/${ndaId}`); assert.equal(deniedNdaRead.status,404);
    const founderNdaAccept = await call(founder,'POST',`/nda/requests/${ndaId}/accept`,{expectedRevision:1,expectedVersion:'synthetic-test-v1',expectedAgreementDigest:ndaDigest});
    assert.equal(founderNdaAccept.status,200,JSON.stringify(founderNdaAccept)); assert.equal(founderNdaAccept.json.data.status,'pending'); assert.equal(founderNdaAccept.json.data.parties.founder.accepted,true);
    assert.equal(founderNdaAccept.json.data.parties.viewer.accepted,false);
    assert.equal((await call(investor,'POST',`/nda/requests/${ndaId}/accept`,{expectedRevision:1,expectedVersion:'synthetic-test-v1',expectedAgreementDigest:'0'.repeat(64)})).status,409,'Wrong expected digest cannot accept the agreement');
    const founderAcceptedAt = founderNdaAccept.json.data.parties.founder.acceptedAt;
    const duplicateNdaAccept = await call(founder,'POST',`/nda/requests/${ndaId}/accept`,{expectedRevision:1,expectedVersion:'synthetic-test-v1',expectedAgreementDigest:ndaDigest});
    assert.equal(duplicateNdaAccept.status,200); assert.equal(duplicateNdaAccept.json.data.parties.founder.acceptedAt,founderAcceptedAt);
    const viewerNdaAccept = await call(investor,'POST',`/nda/requests/${ndaId}/accept`,{expectedRevision:2,expectedVersion:'synthetic-test-v1',expectedAgreementDigest:ndaDigest});
    assert.equal(viewerNdaAccept.status,200,JSON.stringify(viewerNdaAccept)); assert.equal(viewerNdaAccept.json.data.status,'mutually_accepted');
    const lockedStages = await call(investor,'GET',`/connections/${accepted.json.data.connectionId}/disclosure`);
    assert.equal(lockedStages.json.data.effectiveStage,2); assert.equal(lockedStages.json.data.stage3.available,false,'Tier 0 bilateral acceptance does not unlock Stage 3');
    assert.equal(lockedStages.json.data.stages.find(x=>x.stage===4).available,false,'Stage 4 stays locked');
    const tier1Connection=await stage2ReadyConnection(ndaStage3Business,investorTwo,'investor');
    const tier0Documents=await call(investorTwo,'GET',`/connections/${tier1Connection}/documents`);
    assert.equal(tier0Documents.status,200);assert.ok(tier0Documents.json.data.documents.every(item=>!item.available&&!item.id&&!item.filename),'Tier 0 sees only generic locked categories.');
    assert.equal((await rawCall(investorTwo,'GET',`/connections/${tier1Connection}/documents/${pitchDeckDocumentId}/content`)).status,404);
    await fixtureDb.execute('UPDATE accounts SET verification_tier=1 WHERE id=?',[investorTwo.accountId]);
    const noNdaDocuments=await call(investorTwo,'GET',`/connections/${tier1Connection}/documents`);
    assert.ok(noNdaDocuments.json.data.documents.every(item=>!item.available&&!item.id&&!item.filename),'Tier 1 without bilateral NDA remains locked.');
    assert.equal((await rawCall(investorTwo,'GET',`/connections/${tier1Connection}/documents/${pitchDeckDocumentId}/content`)).status,404);
    const tier1Nda=await startNdaRequest(tier1Connection);
    const tier1NdaInfo=await call(founder,'GET',`/nda/requests/${tier1Nda}`);
    const tier1AcceptBody={expectedVersion:tier1NdaInfo.json.data.agreement.version,expectedAgreementDigest:tier1NdaInfo.json.data.agreement.sha256};
    assert.equal((await call(founder,'POST',`/nda/requests/${tier1Nda}/accept`,{...tier1AcceptBody,expectedRevision:1})).status,200);
    const tier1Accepted=await call(investorTwo,'POST',`/nda/requests/${tier1Nda}/accept`,{...tier1AcceptBody,expectedRevision:2});
    assert.equal(tier1Accepted.status,200,JSON.stringify(tier1Accepted));
    const stage3Disclosure=await call(investorTwo,'GET',`/connections/${tier1Connection}/disclosure`);
    assert.equal(stage3Disclosure.status,200);assert.equal(stage3Disclosure.json.data.effectiveStage,3);
    assert.equal(stage3Disclosure.json.data.stage3.active,true);assert.equal(stage3Disclosure.json.data.stages.find(x=>x.stage===4).available,false);
    assert.equal(stage3Disclosure.json.data.stage4.accessAvailable,false);
    assert.equal(stage3Disclosure.json.data.stage4.authorized,false);
    assert.equal(stage3Disclosure.json.data.stage4.canAuthorize,false,'Viewer cannot see Founder authorization permission');
    const protectedPage=await call(investorTwo,'GET',`/connections/${tier1Connection}/documents`);
    assert.equal(protectedPage.status,200);const pitchAccess=protectedPage.json.data.documents.find(item=>item.category==='pitch-deck');
    const planLocked=protectedPage.json.data.documents.find(item=>item.category==='business-plan');
    assert.equal(pitchAccess.available,true,'Active Stage 3 permits only the current Pitch Deck version');assert.equal(pitchAccess.stage,3);
    assert.equal(planLocked.available,false,'Stage 3 does not permit Stage 4 Business Plan metadata');
    assert.equal(planLocked.id,undefined);assert.equal(planLocked.filename,undefined);assert.equal(planLocked.byteSize,undefined);
    assert.equal(JSON.stringify(planLocked).includes('synthetic-business-plan-v1.pdf'),false);
    const publishedReplacement=await uploadProtectedDocument(founder,ndaStage3Business,'pitch-deck','stage_3',1,'POST');
    assert.notEqual(publishedReplacement.status,200,'Published Business documents cannot be replaced under existing Stage 2/3 grants');
    const wrongRoleDocument=await call(professional,'GET',`/connections/${tier1Connection}/documents`);assert.equal(wrongRoleDocument.status,404);
    const wrongAccountDocument=await call(outsider,'GET',`/connections/${tier1Connection}/documents`);assert.equal(wrongAccountDocument.status,404);
    const otherBusinessDocumentId=await attachSyntheticProtectedDocument(otherBusiness,'pitch-deck');
    const crossBusinessDocument=await rawCall(investorTwo,'GET',`/connections/${tier1Connection}/documents/${otherBusinessDocumentId}/content`);
    assert.equal(crossBusinessDocument.status,404,'A document identifier from another Business is opaque on this Connection');
    const contentResponse=await rawCall(investorTwo,'GET',`/connections/${tier1Connection}/documents/${pitchAccess.id}/content`);
    assert.equal(contentResponse.status,200);assert.ok((contentResponse.headers.get('cache-control')??'').includes('no-store'));
    assert.equal(contentResponse.headers.get('content-type'),'application/pdf');assert.deepEqual(Buffer.from(await contentResponse.arrayBuffer()),pdfFixture());
    rejectDocumentAccess=true;
    await setup.query(`CREATE TRIGGER qa_reject_document_access BEFORE INSERT ON participant_protected_document_access_events FOR EACH ROW
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Synthetic document audit failure'`);
    const auditFailureResponse=await rawCall(investorTwo,'GET',`/connections/${tier1Connection}/documents/${pitchAccess.id}/content`);
    assert.equal(auditFailureResponse.status,500,'Durable audit failure blocks protected content');
    assert.notEqual(auditFailureResponse.headers.get('content-type'),'application/pdf');await setup.query('DROP TRIGGER qa_reject_document_access');rejectDocumentAccess=false;
    const [[viewerAccessCount]]=await fixtureDb.execute('SELECT COUNT(*) AS n FROM participant_protected_document_access_events WHERE connection_id=(SELECT id FROM participant_connections WHERE public_id=?)',[tier1Connection]);
    assert.ok(Number(viewerAccessCount.n)>=2,'Authorized metadata and content requests persist viewer access evidence');
    await assert.rejects(fixtureDb.execute('UPDATE participant_protected_document_access_events SET access_action=\'metadata_authorized\' WHERE connection_id=(SELECT id FROM participant_connections WHERE public_id=?)',[tier1Connection]));
    const founderDocumentHistory=await call(founder,'GET',`/me/businesses/${ndaStage3Business.id}/documents/viewer-access-history`);
    assert.equal(founderDocumentHistory.status,200);assert.ok(founderDocumentHistory.json.data.items.some(item=>item.viewer.role==='investor'&&item.deliveryOutcome==='not_confirmed'));
    const founderStage4Ready=await call(founder,'GET',`/connections/${tier1Connection}/disclosure`);
    assert.equal(founderStage4Ready.status,200);
    assert.equal(founderStage4Ready.json.data.stage4.accessAvailable,false,'Stage 4 access is unavailable before explicit authorization');
    assert.equal(founderStage4Ready.json.data.stage4.authorized,false,'No current Stage 4 authorization exists yet');
    assert.equal(founderStage4Ready.json.data.stage4.canAuthorize,true,'Owning Founder may authorize eligible Stage 4');
    assert.equal(founderStage4Ready.json.data.stages.find(x=>x.stage===4).available,false);
    assert.equal(founderStage4Ready.json.data.stages.find(x=>x.stage===4).canAuthorize,true);
    const preProductionStage4Events=await fixtureDb.execute('SELECT COUNT(*) AS n FROM participant_disclosure_advanced_events WHERE authorization_id=(SELECT id FROM participant_disclosure_authorizations WHERE connection_id=(SELECT id FROM participant_connections WHERE public_id=?)) AND stage_number=4',[tier1Connection]);
    const previousEnvironment=process.env.NODE_ENV;process.env.NODE_ENV='production';
    let productionStage4Read;let productionStage4Mutation;
    try{
      productionStage4Read=await call(founder,'GET',`/connections/${tier1Connection}/disclosure`);
      productionStage4Mutation=await call(founder,'POST',`/connections/${tier1Connection}/disclosure/stage4/authorize`,{expectedEventId:null});
    }finally{process.env.NODE_ENV=previousEnvironment;}
    assert.equal(process.env.NODE_ENV,previousEnvironment,'Production safeguard probe restores the test runtime mode');
    assert.equal(productionStage4Read.status,200);
    assert.equal(productionStage4Read.json.data.stage4.accessAvailable,false,'Production read remains fail-closed');
    assert.equal(productionStage4Read.json.data.stage4.authorized,false);
    assert.equal(productionStage4Read.json.data.stage4.canAuthorize,false);
    assert.notEqual(productionStage4Mutation.status,200,'Production cannot create Stage 4 authorization');
    const [[postProductionStage4Events]]=await fixtureDb.execute('SELECT COUNT(*) AS n FROM participant_disclosure_advanced_events WHERE authorization_id=(SELECT id FROM participant_disclosure_authorizations WHERE connection_id=(SELECT id FROM participant_connections WHERE public_id=?)) AND stage_number=4',[tier1Connection]);
    assert.equal(Number(postProductionStage4Events.n),Number(preProductionStage4Events[0][0].n),'Production authorization attempt appends no Stage 4 event');
    lastDisclosureRouteError=null;
    const nonOwnerStage4=await call(otherFounder,'POST',`/connections/${tier1Connection}/disclosure/stage4/authorize`,{expectedEventId:null});
    assert.equal(nonOwnerStage4.status,404,`Non-owner Founder cannot authorize Stage 4: ${JSON.stringify({response:nonOwnerStage4,diagnostic:lastDisclosureRouteError})}`);
    assert.equal((await call(investorTwo,'POST',`/connections/${tier1Connection}/disclosure/stage4/authorize`,{expectedEventId:null})).status,404,'Viewer cannot use Founder Stage 4 control');
    const stage4Authorized=await call(founder,'POST',`/connections/${tier1Connection}/disclosure/stage4/authorize`,{expectedEventId:null});
    assert.equal(stage4Authorized.status,200,JSON.stringify(stage4Authorized));assert.equal(stage4Authorized.json.data.effectiveStage,4);
    assert.equal(stage4Authorized.json.data.stage4.status,'authorized');
    assert.equal(stage4Authorized.json.data.stage4.accessAvailable,true);
    assert.equal(stage4Authorized.json.data.stage4.authorized,true);
    assert.equal(stage4Authorized.json.data.stage4.canAuthorize,false);
    assert.equal(stage4Authorized.json.data.businessPlan,undefined,'Stage 4 authorization does not expose an unapproved field or file');
    const stage4DocumentPage=await call(investorTwo,'GET',`/connections/${tier1Connection}/documents`);
    const planAccess=stage4DocumentPage.json.data.documents.find(item=>item.category==='business-plan');assert.equal(planAccess.available,true);
    assert.equal(planAccess.stage,4);const planContent=await rawCall(investorTwo,'GET',`/connections/${tier1Connection}/documents/${planAccess.id}/content`);
    assert.equal(planContent.status,200);assert.deepEqual(Buffer.from(await planContent.arrayBuffer()),pdfFixture());
    const stage4Revoked=await call(founder,'POST',`/connections/${tier1Connection}/disclosure/stage4/revoke`,{expectedEventId:stage4Authorized.json.data.stage4.latestEventId});
    assert.equal(stage4Revoked.status,200);assert.equal(stage4Revoked.json.data.effectiveStage,3,'Stage 4 revocation falls back to independently valid Stage 3');
    assert.equal(stage4Revoked.json.data.stage4.accessAvailable,false);
    assert.equal(stage4Revoked.json.data.stage4.authorized,false);
    assert.equal(stage4Revoked.json.data.stage4.canAuthorize,true,'Owning Founder may reauthorize after revocation');
    const stage4FallbackDocuments=await call(investorTwo,'GET',`/connections/${tier1Connection}/documents`);
    assert.equal(stage4FallbackDocuments.json.data.documents.find(item=>item.category==='pitch-deck').available,true,'Stage 4 revocation preserves independently valid Stage 3 Pitch Deck access');
    const lockedBusinessPlan=stage4FallbackDocuments.json.data.documents.find(item=>item.category==='business-plan');
    assert.equal(lockedBusinessPlan.available,false);assert.equal(lockedBusinessPlan.id,undefined);assert.equal(lockedBusinessPlan.filename,undefined);
    assert.equal((await rawCall(investorTwo,'GET',`/connections/${tier1Connection}/documents/${businessPlanDocumentId}/content`)).status,404);
    const duplicateStage4Revoke=await call(founder,'POST',`/connections/${tier1Connection}/disclosure/stage4/revoke`,{expectedEventId:stage4Authorized.json.data.stage4.latestEventId});
    assert.equal(duplicateStage4Revoke.status,200);assert.equal(duplicateStage4Revoke.json.meta.duplicate,true);
    const stage4Reauthorized=await call(founder,'POST',`/connections/${tier1Connection}/disclosure/stage4/authorize`,{expectedEventId:stage4Revoked.json.data.stage4.latestEventId});
    assert.equal(stage4Reauthorized.status,200);assert.equal(stage4Reauthorized.json.data.effectiveStage,4,'Eligible Founder may explicitly reauthorize Stage 4');
    const [[stage3Evidence]]=await fixtureDb.execute('SELECT COUNT(*) AS n FROM participant_disclosure_stage3_events WHERE connection_id=(SELECT id FROM participant_connections WHERE public_id=?) AND event_type=\'stage3_activated\'',[tier1Connection]);
    assert.equal(Number(stage3Evidence.n),1,'Bilateral Tier 1 transition appends one Stage 3 activation event');
    await fixtureDb.execute('UPDATE accounts SET verification_tier=0 WHERE id=?',[investorTwo.accountId]);
    const tierLostDisclosure=await call(investorTwo,'GET',`/connections/${tier1Connection}/disclosure`);
    assert.equal(tierLostDisclosure.json.data.effectiveStage,2);assert.equal(tierLostDisclosure.json.data.stage3.active,false,'Verification loss immediately denies Stage 3');
    assert.equal(tierLostDisclosure.json.data.stage4.authorized,false,'Verification loss also denies Stage 4');
    assert.equal((await rawCall(investorTwo,'GET',`/connections/${tier1Connection}/documents/${pitchAccess.id}/content`)).status,404,'Verification loss blocks subsequent Stage 3 file reads');
    const [[tierLossEvent]]=await fixtureDb.execute("SELECT event_type,actor_kind,reason_code FROM participant_disclosure_advanced_events WHERE authorization_id=(SELECT id FROM participant_disclosure_authorizations WHERE connection_id=(SELECT id FROM participant_connections WHERE public_id=?)) ORDER BY id DESC LIMIT 1",[tier1Connection]);
    assert.equal(tierLossEvent.event_type,'stage3_verification_revoked');assert.equal(tierLossEvent.actor_kind,'system');assert.equal(tierLossEvent.reason_code,'viewer_verification_tier_lost');
    await fixtureDb.execute('UPDATE accounts SET verification_tier=1 WHERE id=?',[investorTwo.accountId]);
    const restoredTierLocked=await call(investorTwo,'GET',`/connections/${tier1Connection}/disclosure`);
    assert.equal(restoredTierLocked.json.data.effectiveStage,2,'Tier restoration does not automatically restore invalidated entitlement');
    assert.equal(restoredTierLocked.json.data.stage3.canReevaluate,true);
    assert.equal((await rawCall(investorTwo,'GET',`/connections/${tier1Connection}/documents/${pitchAccess.id}/content`)).status,404,'Restored Tier 1 alone does not restore an invalidated document entitlement');
    const explicitStage3Reevaluation=await call(investorTwo,'POST',`/connections/${tier1Connection}/disclosure/stage3/reevaluate`,{expectedEventId:restoredTierLocked.json.data.stage3.latestEventId});
    assert.equal(explicitStage3Reevaluation.status,200,JSON.stringify(explicitStage3Reevaluation));assert.equal(explicitStage3Reevaluation.json.data.effectiveStage,3);
    assert.equal(explicitStage3Reevaluation.json.data.stage4.authorized,false,'Stage 4 does not automatically return after Stage 3 reevaluation');
    const reevaluatedDocuments=await call(investorTwo,'GET',`/connections/${tier1Connection}/documents`);
    assert.equal(reevaluatedDocuments.json.data.documents.find(item=>item.category==='pitch-deck').available,true);
    assert.equal(reevaluatedDocuments.json.data.documents.find(item=>item.category==='business-plan').available,false);
    const stage4AfterReevaluation=await call(founder,'POST',`/connections/${tier1Connection}/disclosure/stage4/authorize`,{expectedEventId:stage4Reauthorized.json.data.stage4.latestEventId});
    assert.equal(stage4AfterReevaluation.status,200);assert.equal(stage4AfterReevaluation.json.data.effectiveStage,4,'Founder must explicitly authorize Stage 4 again after Stage 3 evidence changes');
    await fixtureDb.execute('UPDATE accounts SET verification_tier=0 WHERE id=?',[investorTwo.accountId]);
    const repeatedTierLoss=await call(investorTwo,'GET',`/connections/${tier1Connection}/disclosure`);
    assert.equal(repeatedTierLoss.json.data.effectiveStage,2,'A second verification loss after reevaluation denies Stage 3');
    const [[repeatedLossEvent]]=await fixtureDb.execute("SELECT event_type,actor_kind,reason_code FROM participant_disclosure_advanced_events WHERE authorization_id=(SELECT id FROM participant_disclosure_authorizations WHERE connection_id=(SELECT id FROM participant_connections WHERE public_id=?)) ORDER BY id DESC LIMIT 1",[tier1Connection]);
    assert.equal(repeatedLossEvent.event_type,'stage3_verification_revoked','Each real subsequent tier loss appends fresh invalidation evidence');
    assert.equal(repeatedLossEvent.actor_kind,'system');
    await fixtureDb.execute('UPDATE accounts SET verification_tier=1 WHERE id=?',[investorTwo.accountId]);
    const revokeTier1Stage2=await call(founder,'POST',`/connections/${tier1Connection}/disclosure/revoke`,{expectedRevision:1});
    assert.equal(revokeTier1Stage2.status,200);
    const [[stage3RevocationEvidence]]=await fixtureDb.execute("SELECT COUNT(*) AS n FROM participant_disclosure_stage3_events WHERE connection_id=(SELECT id FROM participant_connections WHERE public_id=?) AND event_type='stage3_revoked'",[tier1Connection]);
    assert.equal(Number(stage3RevocationEvidence.n),1,'Stage 2 revocation appends a Stage 3 revocation event');
    const stage3Revoked=await call(investorTwo,'GET',`/connections/${tier1Connection}/disclosure`);
    assert.equal(stage3Revoked.json.data.stage3.active,false);assert.equal(stage3Revoked.json.data.effectiveStage,1);
    assert.equal((await call(investorTwo,'GET',`/connections/${tier1Connection}/documents`)).json.data.documents.every(item=>!item.available&&!item.id&&!item.filename),true,'Stage 2 revocation locks all protected categories without metadata');
    const postTierConnection=await stage2ReadyConnection(ndaPostTierBusiness,professional,'professional');
    const postTierNda=await startNdaRequest(postTierConnection);const postTierNdaInfo=await call(founder,'GET',`/nda/requests/${postTierNda}`);
    const postTierBody={expectedVersion:postTierNdaInfo.json.data.agreement.version,expectedAgreementDigest:postTierNdaInfo.json.data.agreement.sha256};
    assert.equal((await call(founder,'POST',`/nda/requests/${postTierNda}/accept`,{...postTierBody,expectedRevision:1})).status,200);
    assert.equal((await call(professional,'POST',`/nda/requests/${postTierNda}/accept`,{...postTierBody,expectedRevision:2})).status,200);
    await fixtureDb.execute('UPDATE accounts SET verification_tier=1 WHERE id=?',[professional.accountId]);
    const postTierReady=await call(professional,'GET',`/connections/${postTierConnection}/disclosure`);
      assert.equal(postTierReady.json.data.stage3.active,false);assert.equal(postTierReady.json.data.stage3.canReevaluate,true,'Stage 3 reevaluation is available once genuine Tier 1 is present');
    const postTierReevaluation=await call(professional,'POST',`/connections/${postTierConnection}/disclosure/stage3/reevaluate`,{expectedEventId:null});
    assert.equal(postTierReevaluation.status,200,JSON.stringify(postTierReevaluation));assert.equal(postTierReevaluation.json.data.effectiveStage,3);
    const professionalStage4=await call(founder,'POST',`/connections/${postTierConnection}/disclosure/stage4/authorize`,{expectedEventId:null});
    assert.equal(professionalStage4.status,200,JSON.stringify(professionalStage4));assert.equal(professionalStage4.json.data.effectiveStage,4);
    assert.equal((await call(professional,'GET',`/connections/${postTierConnection}/disclosure`)).json.data.effectiveStage,4,'Skilled Professional receives only its own exact authorized Stage 4 relationship status');
    const closedPitchDocument=await attachSyntheticProtectedDocument(ndaPostTierBusiness,'pitch-deck');
    const closedPlanDocument=await attachSyntheticProtectedDocument(ndaPostTierBusiness,'business-plan');
    assert.equal((await rawCall(professional,'GET',`/connections/${postTierConnection}/documents/${closedPlanDocument}/content`)).status,200);
    const closeAuthorizedDocuments=await call(founder,'POST',`/connections/${postTierConnection}/close`,{expectedRevision:1});assert.equal(closeAuthorizedDocuments.status,200);
    assert.equal((await call(professional,'GET',`/connections/${postTierConnection}/documents`)).status,404,'Closed Connection does not disclose protected document status.');
    assert.equal((await rawCall(professional,'GET',`/connections/${postTierConnection}/documents/${closedPitchDocument}/content`)).status,404,'Closure blocks subsequent authorized file reads.');
    assert.equal((await call(founder,'POST',`/connections/${accepted.json.data.connectionId}/nda/requests`,{})).status,409,'Accepted request is not silently replaced');
    assert.equal((await call(investor,'GET',`/nda/requests/${ndaId}/history?limit=2`)).json.data.items.length,2);
    await assert.rejects(fixtureDb.execute('UPDATE participant_nda_acceptances SET agreement_sha256=? WHERE nda_request_id=(SELECT id FROM participant_nda_requests WHERE public_id=?)',['0'.repeat(64),ndaId]),'Acceptance evidence is immutable');
    await assert.rejects(fixtureDb.execute('UPDATE legal_document_versions SET body_text=? WHERE doc_type=\'nda\' AND version_label=\'synthetic-test-v1\'',['tampered']), 'Referenced agreement version is immutable');
    const declineInterest = await call(founder,'POST','/interests',{businessId:ndaDeclineBusiness.id,targetAccountId:investorTwo.publicId,targetRole:'investor'}); assert.equal(declineInterest.status,201);
    const declineConnected = await call(investorTwo,'POST',`/interests/${declineInterest.json.data.interestId}/respond`,{action:'accept'}); assert.equal(declineConnected.status,200);
    const declinePreview = await call(founder,'GET',`/connections/${declineConnected.json.data.connectionId}/disclosure`);
    const declineGrant = await call(founder,'POST',`/connections/${declineConnected.json.data.connectionId}/disclosure/grant`,{expectedRevision:0,
      projectionVersion:declinePreview.json.data.preview.projectionVersion,projectionDigest:declinePreview.json.data.preview.projectionDigest}); assert.equal(declineGrant.status,200);
    await setup.query(`CREATE TRIGGER qa_reject_nda_event BEFORE INSERT ON participant_nda_events FOR EACH ROW
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='synthetic NDA rollback verification'`);
    const rolledBackNda = await call(founder,'POST',`/connections/${declineConnected.json.data.connectionId}/nda/requests`,{}); assert.equal(rolledBackNda.status,500);
    const [[rolledBackCount]] = await fixtureDb.execute('SELECT COUNT(*) AS n FROM participant_nda_requests WHERE connection_id=(SELECT id FROM participant_connections WHERE public_id=?)',[declineConnected.json.data.connectionId]);
    assert.equal(Number(rolledBackCount.n),0,'Request creation and its event roll back together');
    await setup.query('DROP TRIGGER qa_reject_nda_event');
    const declineRequest = await call(founder,'POST',`/connections/${declineConnected.json.data.connectionId}/nda/requests`,{}); assert.equal(declineRequest.status,201);
    const declineId = declineRequest.json.data.requestId;
    const viewerAcceptedFirst = await call(investorTwo,'POST',`/nda/requests/${declineId}/accept`,{expectedRevision:1,expectedVersion:'synthetic-test-v1',expectedAgreementDigest:ndaDigest});
    assert.equal(viewerAcceptedFirst.status,200); assert.equal(viewerAcceptedFirst.json.data.status,'pending');
    const ownerDecline = await call(founder,'POST',`/nda/requests/${declineId}/decline`,{expectedRevision:2});
    assert.equal(ownerDecline.status,200); assert.equal(ownerDecline.json.data.status,'declined'); assert.equal(ownerDecline.json.data.parties.viewer.accepted,true);
    const duplicateDecline = await call(founder,'POST',`/nda/requests/${declineId}/decline`,{expectedRevision:3}); assert.equal(duplicateDecline.status,200);
    const reRequest = await call(founder,'POST',`/connections/${declineConnected.json.data.connectionId}/nda/requests`,{});
    assert.equal(reRequest.status,201); assert.notEqual(reRequest.json.data.requestId,declineId); assert.equal(reRequest.json.data.parties.founder.accepted,false); assert.equal(reRequest.json.data.parties.viewer.accepted,false);
    assert.equal((await call(investorTwo,'POST',`/connections/${declineConnected.json.data.connectionId}/nda/requests`,{})).status,404,'Viewer cannot re-request after decline');
    const revokedStage2 = await call(founder,'POST',`/connections/${declineConnected.json.data.connectionId}/disclosure/revoke`,{expectedRevision:1}); assert.equal(revokedStage2.status,200);
    const staleNdaAccept = await call(investorTwo,'POST',`/nda/requests/${reRequest.json.data.requestId}/accept`,{expectedRevision:1,expectedVersion:'synthetic-test-v1',expectedAgreementDigest:ndaDigest});
    assert.equal(staleNdaAccept.status,409); assert.equal(staleNdaAccept.json.error.code,'NDA_PROVENANCE_STALE');
    const closedNdaConnection = await call(founder,'POST',`/connections/${declineConnected.json.data.connectionId}/close`,{expectedRevision:1}); assert.equal(closedNdaConnection.status,200);
    assert.equal((await call(founder,'POST',`/connections/${declineConnected.json.data.connectionId}/nda/requests`,{})).status,409,'Closed Connection cannot receive a new or replacement NDA request');
    assert.equal((await call(investorTwo,'POST',`/nda/requests/${reRequest.json.data.requestId}/accept`,{expectedRevision:1,expectedVersion:'synthetic-test-v1',expectedAgreementDigest:ndaDigest})).status,409,'Closed Connection cannot accept a pending NDA');
    const preservedDeclinedRequest = await call(investorTwo,'GET',`/nda/requests/${declineId}`); assert.equal(preservedDeclinedRequest.status,200);
    assert.equal(preservedDeclinedRequest.json.data.parties.viewer.accepted,true,'Closure preserves prior acceptance evidence');
    const allNdaRequests = await call(investorTwo,'GET',`/connections/${declineConnected.json.data.connectionId}/nda/requests?limit=1`);
    assert.equal(allNdaRequests.status,200); assert.equal(allNdaRequests.json.data.items.length,1); assert.ok(allNdaRequests.json.data.nextCursor);
    await setRole(dual,'professional');
    const concurrentInterest=await call(founder,'POST','/interests',{businessId:ndaConcurrencyBusiness.id,targetAccountId:dual.publicId,targetRole:'professional'});assert.equal(concurrentInterest.status,201);
    const concurrentConnection=await call(dual,'POST',`/interests/${concurrentInterest.json.data.interestId}/respond`,{action:'accept'});assert.equal(concurrentConnection.status,200);
    const concurrentPreview=await call(founder,'GET',`/connections/${concurrentConnection.json.data.connectionId}/disclosure`);
    const concurrentGrant=await call(founder,'POST',`/connections/${concurrentConnection.json.data.connectionId}/disclosure/grant`,{expectedRevision:0,
      projectionVersion:concurrentPreview.json.data.preview.projectionVersion,projectionDigest:concurrentPreview.json.data.preview.projectionDigest});assert.equal(concurrentGrant.status,200);
    const concurrentInitiations=await Promise.all([
      call(founder,'POST',`/connections/${concurrentConnection.json.data.connectionId}/nda/requests`,{}),
      call(founder,'POST',`/connections/${concurrentConnection.json.data.connectionId}/nda/requests`,{}),
    ]);
    assert.deepEqual(concurrentInitiations.map(x=>x.status).sort(),[200,201],`Concurrent initiations create one request and return it for retry: ${JSON.stringify(concurrentInitiations)}`);
    assert.equal(concurrentInitiations[0].json.data.requestId,concurrentInitiations[1].json.data.requestId);
    const concurrentRequest=concurrentInitiations.find(x=>x.status===201);
    const concurrentId=concurrentRequest.json.data.requestId;
    const raceAccepts=await Promise.all([
      call(founder,'POST',`/nda/requests/${concurrentId}/accept`,{expectedRevision:1,expectedVersion:'synthetic-test-v1',expectedAgreementDigest:ndaDigest}),
      call(dual,'POST',`/nda/requests/${concurrentId}/accept`,{expectedRevision:1,expectedVersion:'synthetic-test-v1',expectedAgreementDigest:ndaDigest}),
    ]);
    assert.deepEqual(raceAccepts.map(x=>x.status).sort(),[200,409],'Concurrent first acceptances serialize and stale revision loses safely');
    await setRole(dual,'investor');
    assert.equal((await call(dual,'GET',`/nda/requests/${concurrentId}`)).status,404,'An unbound held role cannot read a Professional NDA request');
    await setRole(dual,'professional');
    const concurrentState=await call(founder,'GET',`/nda/requests/${concurrentId}`);assert.equal(concurrentState.status,200);
    const secondActor=concurrentState.json.data.parties.founder.accepted?dual:founder;
    const bilateralRetry=await call(secondActor,'POST',`/nda/requests/${concurrentId}/accept`,{expectedRevision:concurrentState.json.data.revision,
      expectedVersion:'synthetic-test-v1',expectedAgreementDigest:ndaDigest});
    assert.equal(bilateralRetry.status,200);assert.equal(bilateralRetry.json.data.status,'mutually_accepted');
    const actionRaceInterest=await call(founder,'POST','/interests',{businessId:ndaActionRaceBusiness.id,targetAccountId:investorTwo.publicId,targetRole:'investor'});assert.equal(actionRaceInterest.status,201);
    const actionRaceConnection=await call(investorTwo,'POST',`/interests/${actionRaceInterest.json.data.interestId}/respond`,{action:'accept'});assert.equal(actionRaceConnection.status,200);
    const actionRacePreview=await call(founder,'GET',`/connections/${actionRaceConnection.json.data.connectionId}/disclosure`);
    assert.equal((await call(founder,'POST',`/connections/${actionRaceConnection.json.data.connectionId}/disclosure/grant`,{expectedRevision:0,
      projectionVersion:actionRacePreview.json.data.preview.projectionVersion,projectionDigest:actionRacePreview.json.data.preview.projectionDigest})).status,200);
    const actionRaceRequest=await call(founder,'POST',`/connections/${actionRaceConnection.json.data.connectionId}/nda/requests`,{});assert.equal(actionRaceRequest.status,201);
    const actionRaceId=actionRaceRequest.json.data.requestId;
    const acceptDeclineRace=await Promise.all([
      call(founder,'POST',`/nda/requests/${actionRaceId}/accept`,{expectedRevision:1,expectedVersion:'synthetic-test-v1',expectedAgreementDigest:ndaDigest}),
      call(investorTwo,'POST',`/nda/requests/${actionRaceId}/decline`,{expectedRevision:1}),
    ]);
    assert.deepEqual(acceptDeclineRace.map(x=>x.status).sort(),[200,409],'Accept-versus-decline serializes with one current revision winner');
    const raceFinal=await call(founder,'GET',`/nda/requests/${actionRaceId}`);
    assert.ok(['pending','declined'].includes(raceFinal.json.data.status));
    if(raceFinal.json.data.status==='declined'){
      assert.equal(raceFinal.json.data.canAccept,false);
      assert.equal(raceFinal.json.data.history.find(event=>event.action==='declined')?.actor.role,'investor','The successful competing decline was performed by the exact viewer role');
    }
    if(raceFinal.json.data.status==='pending'){
      const viewerPendingDecline=await call(investorTwo,'POST',`/nda/requests/${actionRaceId}/decline`,{expectedRevision:raceFinal.json.data.revision});
      assert.equal(viewerPendingDecline.status,200);assert.equal(viewerPendingDecline.json.data.status,'declined','Exact viewer can decline a still-pending request');
      assert.ok(viewerPendingDecline.json.data.parties.founder.accepted||viewerPendingDecline.json.data.parties.viewer.accepted,
        'Viewer decline preserves an earlier party acceptance');
    }
    const investorStage2 = await call(investor,'GET',`/discovery/businesses/${business.id}`);
    assert.equal(investorStage2.status,200); assert.equal(investorStage2.json.data.disclosureStage,2);
    assert.equal(investorStage2.json.data.fundingTargetBdt,'1000000.00');
    assert.equal(investorStage2.json.data.requiredExperienceLevel,undefined);
    assert.equal(investorStage2.json.data.professionalRequirementsNote,undefined);
    assert.equal(investorStage2.json.data.privateReadiness,undefined);
    // Existing published Business without a Phase 06.3 snapshot remains teaser-only; no mutable-data backfill is attempted.
    const legacyBusinessInterest = await call(founder,'POST','/interests',{businessId:legacyBusiness.id,targetAccountId:investorTwo.publicId,targetRole:'investor'}); assert.equal(legacyBusinessInterest.status,201);
    const legacyAccepted = await call(investorTwo,'POST',`/interests/${legacyBusinessInterest.json.data.interestId}/respond`,{action:'accept'}); assert.equal(legacyAccepted.status,200);
    const legacyFounderDisclosure = await call(founder,'GET',`/connections/${legacyAccepted.json.data.connectionId}/disclosure`);
    assert.equal(legacyFounderDisclosure.json.data.effectiveStage,1); assert.equal(legacyFounderDisclosure.json.data.stage2Available,false);
    assert.equal(legacyFounderDisclosure.json.data.preview,undefined); assert.equal(legacyFounderDisclosure.json.data.canGrant,false);
    assert.match(legacyFounderDisclosure.json.data.unavailableReason,/No approved Stage 2 audience projection/);
    const legacyViewerBusiness = await call(investorTwo,'GET',`/discovery/businesses/${legacyBusiness.id}`);
    assert.equal(legacyViewerBusiness.status,200); assert.equal(legacyViewerBusiness.json.data.disclosureStage,1);
    assert.equal(legacyViewerBusiness.json.data.fundingTargetBdt,undefined); assert.equal(legacyViewerBusiness.json.data.canRequest,false);
    const legacyRequest = await call(investorTwo,'POST',`/connections/${legacyAccepted.json.data.connectionId}/disclosure/request`,{});
    assert.equal(legacyRequest.status,409); assert.equal(legacyRequest.json.error.code,'DISCLOSURE_PROJECTION_UNAVAILABLE');

    // Exact grant binding: draft edit invalidates publication; a new approved publication requires a fresh Founder grant.
    const revisionInterest = await call(founder,'POST','/interests',{businessId:revisionBusiness.id,targetAccountId:investorTwo.publicId,targetRole:'investor'}); assert.equal(revisionInterest.status,201);
    const revisionAccepted = await call(investorTwo,'POST',`/interests/${revisionInterest.json.data.interestId}/respond`,{action:'accept'}); assert.equal(revisionAccepted.status,200);
    const originalPreview = await call(founder,'GET',`/connections/${revisionAccepted.json.data.connectionId}/disclosure`);
    const originalGrant = await call(founder,'POST',`/connections/${revisionAccepted.json.data.connectionId}/disclosure/grant`,
      {expectedRevision:0,projectionVersion:originalPreview.json.data.preview.projectionVersion,projectionDigest:originalPreview.json.data.preview.projectionDigest});
    assert.equal(originalGrant.status,200);
    const originalViewerDetail = await call(investorTwo,'GET',`/discovery/businesses/${revisionBusiness.id}`);
    assert.equal(originalViewerDetail.json.data.proposedSolution,`Synthetic solution: Synthetic Disclosure Revision Business`);
    await fixtureDb.execute("UPDATE businesses SET status='draft',content_revision=2,lifecycle_revision=2,revision=revision+1,proposed_solution='Synthetic private draft must never leak' WHERE id=?",[revisionBusiness.internalId]);
    await fixtureDb.execute(`INSERT INTO business_status_events(public_id,business_id,actor_account_role_id,operation_key,request_hash,previous_status,new_status,event_type,content_revision,lifecycle_revision)
      VALUES(?,?,?,?,?,'published','draft','content_edit',2,2)`,[randomUUID(),revisionBusiness.internalId,founder.roleRows.founder,randomBytes(16),randomBytes(32).toString('hex')]);
    const draftConnectionDisclosure = await call(investorTwo,'GET',`/connections/${revisionAccepted.json.data.connectionId}/disclosure`);
    assert.equal(draftConnectionDisclosure.json.data.effectiveStage,1); assert.equal(draftConnectionDisclosure.json.data.projection,undefined);
    assert.equal((await call(investorTwo,'GET',`/discovery/businesses/${revisionBusiness.id}`)).status,404,'Unpublished draft cannot bypass discovery eligibility');
    await fixtureDb.execute("UPDATE businesses SET proposed_solution='Synthetic revised approved solution' WHERE id=?",[revisionBusiness.internalId]);
    const republished = await publishSyntheticRevision(founder,revisionBusiness,2,3);
    const invalidPublishedDraft = await call(investorTwo,'GET',`/discovery/businesses/${revisionBusiness.id}`);
    assert.equal(invalidPublishedDraft.status,200); assert.equal(invalidPublishedDraft.json.data.disclosureStage,1);
    assert.equal(invalidPublishedDraft.json.data.proposedSolution,undefined,'Old grant cannot expose newly approved content');
    const changedFounderPreview = await call(founder,'GET',`/connections/${revisionAccepted.json.data.connectionId}/disclosure`);
    assert.equal(changedFounderPreview.json.data.staleGrant,true); assert.notEqual(changedFounderPreview.json.data.preview.projectionDigest,originalPreview.json.data.preview.projectionDigest);
    const eventCountBeforeStaleGrant = await fixtureDb.query('SELECT COUNT(*) AS n FROM participant_disclosure_events WHERE connection_id=(SELECT id FROM participant_connections WHERE public_id=?)',[revisionAccepted.json.data.connectionId]);
    const stalePreviewGrant = await call(founder,'POST',`/connections/${revisionAccepted.json.data.connectionId}/disclosure/grant`,
      {expectedRevision:1,projectionVersion:originalPreview.json.data.preview.projectionVersion,projectionDigest:originalPreview.json.data.preview.projectionDigest});
    assert.equal(stalePreviewGrant.status,409); assert.equal(stalePreviewGrant.json.error.code,'STALE_DISCLOSURE_PREVIEW');
    const eventCountAfterStaleGrant = await fixtureDb.query('SELECT COUNT(*) AS n FROM participant_disclosure_events WHERE connection_id=(SELECT id FROM participant_connections WHERE public_id=?)',[revisionAccepted.json.data.connectionId]);
    assert.equal(Number(eventCountAfterStaleGrant[0][0].n),Number(eventCountBeforeStaleGrant[0][0].n),'Stale preview rejection commits no grant event');
    const [storedProjectionRows] = await fixtureDb.execute(`SELECT submission_id AS submissionId,content_revision AS contentRevision,projection_version AS projectionVersion,
      common_json AS commonJson,common_sha256 AS commonHash,investor_json AS investorJson,investor_sha256 AS investorHash,
      professional_json AS professionalJson,professional_sha256 AS professionalHash FROM business_submission_disclosure_projections WHERE business_id=? AND submission_id=?`,
      [revisionBusiness.internalId,republished.submissionId]);
    assert.equal(verifiedProjection({...storedProjectionRows[0],commonHash:'0'.repeat(64)},{submissionId:republished.submissionId,contentRevision:2}),null,'Inconsistent digest evidence cannot authorize Stage 2');
    await assert.rejects(fixtureDb.execute('UPDATE business_submission_disclosure_projections SET common_sha256=? WHERE business_id=? AND submission_id=?',
      ['0'.repeat(64),revisionBusiness.internalId,republished.submissionId]),'Projection tampering is rejected by immutable storage');
    const freshGrant = await call(founder,'POST',`/connections/${revisionAccepted.json.data.connectionId}/disclosure/grant`,
      {expectedRevision:1,projectionVersion:changedFounderPreview.json.data.preview.projectionVersion,projectionDigest:changedFounderPreview.json.data.preview.projectionDigest});
    assert.equal(freshGrant.status,200); assert.equal(freshGrant.json.data.authorizationState,'granted');
    const newViewerDetail = await call(investorTwo,'GET',`/discovery/businesses/${revisionBusiness.id}`);
    assert.equal(newViewerDetail.json.data.disclosureStage,2); assert.equal(newViewerDetail.json.data.proposedSolution,'Synthetic revised approved solution');
    const revisionEvents = await fixtureDb.query('SELECT event_type,source_submission_id FROM participant_disclosure_events WHERE connection_id=(SELECT id FROM participant_connections WHERE public_id=?) ORDER BY revision',
      [revisionAccepted.json.data.connectionId]);
    assert.equal(revisionEvents[0][0].event_type,'granted'); assert.notEqual(Number(revisionEvents[0][0].source_submission_id),republished.submissionId);
    assert.equal(revisionEvents[0][1].event_type,'re_granted'); assert.equal(Number(revisionEvents[0][1].source_submission_id),republished.submissionId);
    const grantEventCount = await fixtureDb.execute('SELECT COUNT(*) AS n FROM participant_disclosure_events WHERE connection_id=(SELECT id FROM participant_connections WHERE public_id=?)',[accepted.json.data.connectionId]);
    assert.equal(Number(grantEventCount[0][0].n),2,'One request and one grant event were recorded');
    const revocation = await call(founder,'POST',`/connections/${accepted.json.data.connectionId}/disclosure/revoke`,{expectedRevision:2});
    assert.equal(revocation.status,200); assert.equal(revocation.json.data.effectiveStage,1); assert.equal(revocation.json.data.authorizationState,'revoked');
    assert.equal((await call(investor,'POST',`/connections/${accepted.json.data.connectionId}/disclosure/request`,{})).status,409,'Viewer cannot re-request after revocation');
    const regrant = await call(founder,'POST',`/connections/${accepted.json.data.connectionId}/disclosure/grant`,
      {expectedRevision:3,projectionVersion:founderDisclosurePreview.json.data.preview.projectionVersion,
        projectionDigest:founderDisclosurePreview.json.data.preview.projectionDigest});
    assert.equal(regrant.status,200); assert.equal(regrant.json.data.effectiveStage,2,'Founder may re-grant against the same current projection');
    let disclosureRevision = regrant.json.data.revision;
    for (let i=0;i<10;i++) {
      const cycleRevoke=await call(founder,'POST',`/connections/${accepted.json.data.connectionId}/disclosure/revoke`,{expectedRevision:disclosureRevision});
      assert.equal(cycleRevoke.status,200); disclosureRevision=cycleRevoke.json.data.revision;
      const cycleGrant=await call(founder,'POST',`/connections/${accepted.json.data.connectionId}/disclosure/grant`,
        {expectedRevision:disclosureRevision,projectionVersion:founderDisclosurePreview.json.data.preview.projectionVersion,
          projectionDigest:founderDisclosurePreview.json.data.preview.projectionDigest});
      assert.equal(cycleGrant.status,200); disclosureRevision=cycleGrant.json.data.revision;
    }
    const disclosureSummaryWithHistory=await call(investor,'GET',`/connections/${accepted.json.data.connectionId}/disclosure`);
    assert.equal(disclosureSummaryWithHistory.json.data.history.length,20); assert.ok(disclosureSummaryWithHistory.json.data.historyCursor);
    const firstHistoryPage=await call(investor,'GET',`/connections/${accepted.json.data.connectionId}/disclosure/history?limit=7`);
    assert.equal(firstHistoryPage.status,200); assert.equal(firstHistoryPage.json.data.items.length,7); assert.ok(firstHistoryPage.json.data.nextCursor);
    const repeatedHistoryPage=await call(investor,'GET',`/connections/${accepted.json.data.connectionId}/disclosure/history?limit=7`);
    assert.deepEqual(repeatedHistoryPage.json.data.items.map(event=>event.eventId),firstHistoryPage.json.data.items.map(event=>event.eventId),'Unchanged pages are stable');
    const cursorOnAnotherAuthorizedConnection=await call(investorTwo,'GET',`/connections/${revisionAccepted.json.data.connectionId}/disclosure/history?limit=7&cursor=${firstHistoryPage.json.data.nextCursor}`);
    assert.equal(cursorOnAnotherAuthorizedConnection.status,200);
    assert.ok(cursorOnAnotherAuthorizedConnection.json.data.items.every(event=>!firstHistoryPage.json.data.items.some(first=>first.eventId===event.eventId)),
      'A cursor copied from another Connection cannot expose that Connection events');
    const allPagedHistory=[...firstHistoryPage.json.data.items]; let historyCursor=firstHistoryPage.json.data.nextCursor;
    while(historyCursor){const page=await call(investor,'GET',`/connections/${accepted.json.data.connectionId}/disclosure/history?limit=7&cursor=${historyCursor}`);
      assert.equal(page.status,200); allPagedHistory.push(...page.json.data.items); historyCursor=page.json.data.nextCursor;}
    assert.equal(new Set(allPagedHistory.map(event=>event.eventId)).size,allPagedHistory.length,'History pages contain no duplicate events');
    const allStoredDisclosureEvents=await fixtureDb.query('SELECT public_id FROM participant_disclosure_events WHERE connection_id=(SELECT id FROM participant_connections WHERE public_id=?) ORDER BY id DESC',[accepted.json.data.connectionId]);
    assert.deepEqual(allPagedHistory.map(event=>event.eventId),allStoredDisclosureEvents[0].map(event=>event.public_id),'Bounded pages contain every immutable event exactly once');
    assert.equal((await call(investor,'GET',`/connections/${accepted.json.data.connectionId}/disclosure/history?limit=0`)).status,400);
    assert.equal((await call(investor,'GET',`/connections/${accepted.json.data.connectionId}/disclosure/history?cursor=bad`)).status,400);
    assert.equal((await call(outsider,'GET',`/connections/${accepted.json.data.connectionId}/disclosure/history`)).status,404);
    const disclosureEventsBeforeRead = await fixtureDb.query('SELECT COUNT(*) AS n FROM participant_disclosure_events WHERE connection_id=(SELECT id FROM participant_connections WHERE public_id=?)',[accepted.json.data.connectionId]);
    await call(founder,'GET',`/connections/${accepted.json.data.connectionId}/disclosure`);
    await call(founder,'GET',`/businesses/${business.id}/disclosure-requests?state=all&limit=20`);
    const disclosureEventsAfterRead = await fixtureDb.query('SELECT COUNT(*) AS n FROM participant_disclosure_events WHERE connection_id=(SELECT id FROM participant_connections WHERE public_id=?)',[accepted.json.data.connectionId]);
    assert.equal(Number(disclosureEventsBeforeRead[0][0].n),Number(disclosureEventsAfterRead[0][0].n),'Disclosure GET endpoints do not mutate history');
    const appCountBefore = await fixtureDb.query('SELECT COUNT(*) AS n FROM participant_applications');

    // Founder-to-Professional, withdrawal by original sender; distinct role context for a multi-role account.
    const fp = await call(founder, 'POST', '/interests', { businessId: business.id, targetAccountId: professional.publicId, targetRole: 'professional' });
    assert.equal(fp.status, 201);
    const wrongWithdraw = await call(founder, 'POST', `/interests/${fp.json.data.interestId}/withdraw`, {}); assert.equal(wrongWithdraw.status, 200);
    const terminalAccept = await call(professional, 'POST', `/interests/${fp.json.data.interestId}/respond`, { action: 'accept' }); assert.equal(terminalAccept.status, 409);
    const dualInvestorInterest = await call(founder, 'POST', '/interests', { businessId: otherBusiness.id, targetAccountId: dual.publicId, targetRole: 'investor' }); assert.equal(dualInvestorInterest.status, 201);
    await setRole(dual, 'professional');
    const dualProfessionalInterest = await call(founder, 'POST', '/interests', { businessId: otherBusiness.id, targetAccountId: dual.publicId, targetRole: 'professional' }); assert.equal(dualProfessionalInterest.status, 201);
    const dualConnectionsBefore = await fixtureDb.query('SELECT COUNT(*) AS n FROM participant_connections WHERE business_id IN (SELECT id FROM businesses WHERE public_id=?)', [otherBusiness.id]);
    assert.equal(Number(dualConnectionsBefore[0][0].n), 0);

    // Investor-to-Business interest is accepted by the owning Founder.
    const investorBusiness = await call(investor, 'POST', '/interests', { businessId: otherBusiness.id }); assert.equal(investorBusiness.status, 201);
    const founderAccept = await call(founder, 'POST', `/interests/${investorBusiness.json.data.interestId}/respond`, { action: 'accept' }); assert.equal(founderAccept.status, 200); assert.ok(founderAccept.json.data.connectionId);
    const otherBusinessPreview=await call(founder,'GET',`/connections/${founderAccept.json.data.connectionId}/disclosure`);
    const crossBusinessGrant=await call(founder,'POST',`/connections/${founderAccept.json.data.connectionId}/disclosure/grant`,
      {expectedRevision:0,projectionVersion:founderDisclosurePreview.json.data.preview.projectionVersion,projectionDigest:founderDisclosurePreview.json.data.preview.projectionDigest});
    assert.equal(crossBusinessGrant.status,409,'A preview digest from another Business cannot authorize this Connection');
    assert.equal(otherBusinessPreview.json.data.authorizationState,'none');
    const professionalBusiness = await call(professional, 'POST', '/interests', { businessId: otherBusiness.id }); assert.equal(professionalBusiness.status, 201);
    const founderDecline = await call(founder, 'POST', `/interests/${professionalBusiness.json.data.interestId}/respond`, { action: 'decline' }); assert.equal(founderDecline.status, 200); assert.equal(founderDecline.json.data.status, 'declined');
    const selfInterest = await call(founder, 'POST', '/interests', { businessId: otherBusiness.id }); assert.equal(selfInterest.status, 400);
    const draftInterest = await call(investor, 'POST', '/interests', { businessId: draft.id }); assert.equal(draftInterest.status, 404);

    // Professional Application is independent, with only Business-matched catalogue skills.
    const interestsBeforeApplications = await fixtureDb.query('SELECT COUNT(*) AS n FROM participant_interests');
    const connectionsBeforeApplications = await fixtureDb.query('SELECT COUNT(*) AS n FROM participant_connections');
    const application = await call(professional, 'POST', '/applications', { businessId: business.id, interestedRole: 'Product Analyst', applicationNote: 'I can support customer research.' });
    assert.equal(application.status, 201); assert.equal(application.json.data.status, 'applied'); assert.equal(application.json.data.relevantSkills[0].code, skill.value_code);
    const applicationDoesNotGrantDisclosure=await call(professional,'GET',`/discovery/businesses/${business.id}`);
    assert.equal(applicationDoesNotGrantDisclosure.status,200); assert.equal(applicationDoesNotGrantDisclosure.json.data.effectiveStage,1);
    assert.equal(applicationDoesNotGrantDisclosure.json.data.proposedSolution,undefined,'An Application does not grant disclosure');
    const duplicateApplication = await call(professional, 'POST', '/applications', { businessId: business.id, interestedRole: 'Product Analyst', applicationNote: 'Repeat.' }); assert.equal(duplicateApplication.status, 409);
    const founderApps = await call(founder, 'GET', `/applications?businessId=${business.id}`); assert.equal(founderApps.status, 200, JSON.stringify(founderApps.json)); assert.equal(founderApps.json.data.items.length, 1);
    const review = await call(founder, 'POST', `/applications/${application.json.data.applicationId}/respond`, { action: 'under_review' }); assert.equal(review.status, 200);
    const shortlist = await call(founder, 'POST', `/applications/${application.json.data.applicationId}/respond`, { action: 'shortlisted' }); assert.equal(shortlist.status, 200);
    const appDetail = await call(professional, 'GET', `/applications/${application.json.data.applicationId}`); assert.equal(appDetail.status, 200); assert.equal(appDetail.json.data.events.length, 3);
    const shortlistedWithdraw = await call(professional, 'POST', `/applications/${application.json.data.applicationId}/withdraw`, {}); assert.equal(shortlistedWithdraw.status, 200); assert.equal(shortlistedWithdraw.json.data.status, 'withdrawn');
    const duplicateShortlistWithdrawal = await call(professional, 'POST', `/applications/${application.json.data.applicationId}/withdraw`, {}); assert.equal(duplicateShortlistWithdrawal.status, 200);
    const preservedApplication = await call(founder, 'GET', `/applications/${application.json.data.applicationId}`);
    assert.equal(preservedApplication.status, 200); assert.equal(preservedApplication.json.data.applicationNote, 'I can support customer research.'); assert.equal(preservedApplication.json.data.events.at(-1).toStatus, 'withdrawn');
    assert.equal(preservedApplication.json.data.events.at(-1).actorRole, 'professional'); assert.equal(preservedApplication.json.data.events.length, 4);
    const appCountAfter = await fixtureDb.query('SELECT COUNT(*) AS n FROM participant_applications'); assert.equal(Number(appCountAfter[0][0].n) - Number(appCountBefore[0][0].n), 1);
    const connectionsAfterApps = await fixtureDb.query('SELECT COUNT(*) AS n FROM participant_connections'); assert.equal(Number(connectionsAfterApps[0][0].n), Number(connectionsBeforeApplications[0][0].n), 'Applications create no Connection');

    // Application withdrawal and direct decline are retained as lifecycle records.
    const applicationTwo = await call(professional, 'POST', '/applications', { businessId: otherBusiness.id, interestedRole: 'Researcher', applicationNote: 'I can research this market.' }); assert.equal(applicationTwo.status, 201);
    const withdrawn = await call(professional, 'POST', `/applications/${applicationTwo.json.data.applicationId}/withdraw`, {}); assert.equal(withdrawn.status, 200); assert.equal(withdrawn.json.data.status, 'withdrawn');
    const terminalReapply = await call(professional, 'POST', '/applications', { businessId: otherBusiness.id, interestedRole: 'Researcher', applicationNote: 'Try again.' }); assert.equal(terminalReapply.status, 409);

    const reviewWithdrawApplication = await call(professional, 'POST', '/applications', { businessId: raceBusiness.id, interestedRole: 'Researcher', applicationNote: 'Application review withdrawal check.' }); assert.equal(reviewWithdrawApplication.status, 201);
    const reviewForWithdraw = await call(founder, 'POST', `/applications/${reviewWithdrawApplication.json.data.applicationId}/respond`, { action: 'under_review' }); assert.equal(reviewForWithdraw.status, 200);
    const reviewWithdrawn = await call(professional, 'POST', `/applications/${reviewWithdrawApplication.json.data.applicationId}/withdraw`, {}); assert.equal(reviewWithdrawn.status, 200); assert.equal(reviewWithdrawn.json.data.status, 'withdrawn');

    const terminalRaceApplication = await call(professional, 'POST', '/applications', { businessId: roleBusiness.id, interestedRole: 'Analyst', applicationNote: 'Concurrent review and withdrawal check.' }); assert.equal(terminalRaceApplication.status, 201);
    const [declineRace, withdrawRace] = await Promise.all([
      call(founder, 'POST', `/applications/${terminalRaceApplication.json.data.applicationId}/respond`, { action: 'declined' }),
      call(professional, 'POST', `/applications/${terminalRaceApplication.json.data.applicationId}/withdraw`, {}),
    ]);
    assert.deepEqual([declineRace.status, withdrawRace.status].sort(), [200, 409]);
    const terminalRaceDetail = await call(professional, 'GET', `/applications/${terminalRaceApplication.json.data.applicationId}`);
    assert.ok(['declined', 'withdrawn'].includes(terminalRaceDetail.json.data.status));
    assert.equal(terminalRaceDetail.json.data.events.length, 2, 'Concurrent Founder decline/applicant withdrawal records only one terminal event');
    const interestsAfterApplications = await fixtureDb.query('SELECT COUNT(*) AS n FROM participant_interests');
    const connectionsAfterApplications = await fixtureDb.query('SELECT COUNT(*) AS n FROM participant_connections');
    assert.equal(Number(interestsAfterApplications[0][0].n), Number(interestsBeforeApplications[0][0].n), 'Application transitions do not change Interests');
    assert.equal(Number(connectionsAfterApplications[0][0].n), Number(connectionsBeforeApplications[0][0].n), 'Application transitions do not change Connections');

    // Uniqueness and row locks make races resolve to one terminal event and at most one Connection.
    const raceAcceptInterest = await call(founder, 'POST', '/interests', { businessId: raceBusiness.id, targetAccountId: investor.publicId, targetRole: 'investor' }); assert.equal(raceAcceptInterest.status, 201);
    const [raceAccept, raceWithdraw] = await Promise.all([
      call(investor, 'POST', `/interests/${raceAcceptInterest.json.data.interestId}/respond`, { action: 'accept' }),
      call(founder, 'POST', `/interests/${raceAcceptInterest.json.data.interestId}/withdraw`, {}),
    ]);
    assert.deepEqual([raceAccept.status, raceWithdraw.status].sort(), [200,409]);
    const [raceRow] = await fixtureDb.execute('SELECT status,revision FROM participant_interests WHERE public_id=?', [raceAcceptInterest.json.data.interestId]);
    assert.ok(['accepted','withdrawn'].includes(raceRow[0].status)); assert.equal(Number(raceRow[0].revision), 2);
    const [raceEvents] = await fixtureDb.execute('SELECT COUNT(*) AS n FROM participant_interest_events WHERE interest_id=(SELECT id FROM participant_interests WHERE public_id=?)', [raceAcceptInterest.json.data.interestId]); assert.equal(Number(raceEvents[0].n), 2);

    const rollbackInterest = await call(founder, 'POST', '/interests', { businessId: raceBusiness.id, targetAccountId: professional.publicId, targetRole: 'professional' }); assert.equal(rollbackInterest.status, 201);
    await setup.query(`CREATE TRIGGER qa_reject_connection BEFORE INSERT ON participant_connections FOR EACH ROW
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='synthetic rollback verification'`); rejectTrigger = true;
    const failedAccept = await call(professional, 'POST', `/interests/${rollbackInterest.json.data.interestId}/respond`, { action: 'accept' }); assert.equal(failedAccept.status, 500);
    const [[rollbackState]] = await fixtureDb.execute('SELECT status,revision FROM participant_interests WHERE public_id=?', [rollbackInterest.json.data.interestId]);
    assert.equal(rollbackState.status, 'pending'); assert.equal(Number(rollbackState.revision), 1);
    await setup.query('DROP TRIGGER qa_reject_connection'); rejectTrigger = false;
    const successfulAccept = await call(professional, 'POST', `/interests/${rollbackInterest.json.data.interestId}/respond`, { action: 'accept' }); assert.equal(successfulAccept.status, 200);
    const professionalDisclosureRequest = await call(professional,'POST',`/connections/${successfulAccept.json.data.connectionId}/disclosure/request`,{});
    assert.equal(professionalDisclosureRequest.status,201);
    const founderInbox = await call(founder,'GET',`/businesses/${raceBusiness.id}/disclosure-requests?state=pending&limit=20`);
    assert.equal(founderInbox.status,200); assert.ok(founderInbox.json.data.items.some(item=>item.connectionId===successfulAccept.json.data.connectionId && item.viewer.role==='professional'));
    const professionalPreview = await call(founder,'GET',`/connections/${successfulAccept.json.data.connectionId}/disclosure`);
    assert.equal(professionalPreview.json.data.preview.fields.requiredExperienceLevel,'experienced');
    assert.equal(professionalPreview.json.data.preview.fields.fundingTargetBdt,undefined);
    const declinedDisclosure = await call(founder,'POST',`/connections/${successfulAccept.json.data.connectionId}/disclosure/decline`,{expectedRevision:1});
    assert.equal(declinedDisclosure.status,200); assert.equal(declinedDisclosure.json.data.authorizationState,'declined');
    assert.equal(declinedDisclosure.json.data.effectiveStage,1);
    assert.equal((await call(professional,'POST',`/connections/${successfulAccept.json.data.connectionId}/disclosure/request`,{})).status,409);

    // Authorized Connection listing, status/search/role filters, stable cursors and explicit closure.
    const secondBusinessInterest = await call(founder, 'POST', '/interests', { businessId: business.id, targetAccountId: investorTwo.publicId, targetRole: 'investor' }); assert.equal(secondBusinessInterest.status, 201);
    const secondBusinessAccept = await call(investorTwo, 'POST', `/interests/${secondBusinessInterest.json.data.interestId}/respond`, { action: 'accept' }); assert.equal(secondBusinessAccept.status, 200);
    const firstConnectionPage = await call(founder, 'GET', `/connections?businessId=${business.id}&status=active&role=investor&search=Synthetic%20Published&limit=1`);
    assert.equal(firstConnectionPage.status, 200); assert.equal(firstConnectionPage.json.data.items.length, 1); assert.ok(firstConnectionPage.json.data.nextCursor);
    const secondConnectionPage = await call(founder, 'GET', `/connections?businessId=${business.id}&status=active&role=investor&search=Synthetic%20Published&limit=1&cursor=${firstConnectionPage.json.data.nextCursor}`);
    assert.equal(secondConnectionPage.status, 200); assert.equal(secondConnectionPage.json.data.items.length, 1);
    assert.notEqual(firstConnectionPage.json.data.items[0].connectionId, secondConnectionPage.json.data.items[0].connectionId);
    const professionalRoleFilter = await call(founder, 'GET', `/connections?businessId=${business.id}&role=professional`);
    assert.equal(professionalRoleFilter.status, 200); assert.equal(professionalRoleFilter.json.data.items.length, 0);
    const nonFounderMismatchedRole = await call(investor, 'GET', '/connections?role=professional'); assert.equal(nonFounderMismatchedRole.status, 400);
    const searchTooLong = await call(founder, 'GET', `/connections?businessId=${business.id}&search=${'x'.repeat(81)}`); assert.equal(searchTooLong.status, 400);
    const unownedBusinessFilter = await call(founder, 'GET', `/connections?businessId=${otherFoundersBusiness.id}`); assert.equal(unownedBusinessFilter.status, 404);
    const crossBusiness = await call(founder, 'GET', `/connections?businessId=${otherBusiness.id}`);
    assert.equal(crossBusiness.status, 200); assert.ok(crossBusiness.json.data.items.every(item => item.business.id === otherBusiness.id));
    const investorConnections = await call(investor, 'GET', `/connections?status=active&search=Synthetic%20Published%20Two`);
    assert.equal(investorConnections.status, 200); assert.equal(investorConnections.json.data.items.length, 1);
    const professionalConnections = await call(professional, 'GET', '/connections?status=active'); assert.equal(professionalConnections.status, 200);
    assert.ok(professionalConnections.json.data.items.some(item => item.connectionId === successfulAccept.json.data.connectionId));
    const noUnrelatedConnections = await call(outsider, 'GET', '/connections?status=all&search=Synthetic');
    assert.equal(noUnrelatedConnections.status, 200); assert.equal(noUnrelatedConnections.json.data.items.length, 0);
    const strangerDetail = await call(outsider, 'GET', `/connections/${accepted.json.data.connectionId}`); assert.equal(strangerDetail.status, 404);
    const strangerClose = await call(outsider, 'POST', `/connections/${accepted.json.data.connectionId}/close`, { expectedRevision: 1 }); assert.equal(strangerClose.status, 404);
    const staleClose = await call(founder, 'POST', `/connections/${accepted.json.data.connectionId}/close`, { expectedRevision: 7 }); assert.equal(staleClose.status, 409);
    const invalidReason = await call(founder, 'POST', `/connections/${accepted.json.data.connectionId}/close`, { expectedRevision: 1, reason: 'x'.repeat(301) }); assert.equal(invalidReason.status, 400);
    const connectionEventsBeforeRead = await fixtureDb.query('SELECT COUNT(*) AS n FROM participant_connection_events');
    await call(founder, 'GET', `/connections?businessId=${business.id}&status=all`);
    await call(founder, 'GET', `/connections/${accepted.json.data.connectionId}`);
    const connectionEventsAfterRead = await fixtureDb.query('SELECT COUNT(*) AS n FROM participant_connection_events');
    assert.equal(Number(connectionEventsBeforeRead[0][0].n), Number(connectionEventsAfterRead[0][0].n), 'Connection GET endpoints are read-only');

    const founderClosed = await call(founder, 'POST', `/connections/${accepted.json.data.connectionId}/close`,
      { expectedRevision: 1, reason: '  business winding  down\n next phase  ' });
    assert.equal(founderClosed.status, 200); assert.equal(founderClosed.json.data.status, 'closed');
    assert.equal(founderClosed.json.data.closureReason, 'business winding down next phase');
    assert.equal(founderClosed.json.data.history.at(-1).type, 'connection_closed');
    assert.equal(founderClosed.json.data.history.at(-1).actor.role, 'founder');
    assert.ok(founderClosed.json.data.closedAt.endsWith('Z'));
    assert.ok(founderClosed.json.data.history.at(-1).createdAt.endsWith('Z'));
    const closedDisclosure = await call(founder,'GET',`/connections/${accepted.json.data.connectionId}/disclosure`);
    assert.equal(closedDisclosure.status,200); assert.equal(closedDisclosure.json.data.effectiveStage,1);
    assert.equal(closedDisclosure.json.data.authorizationState,'connection_closed');
    assert.equal(closedDisclosure.json.data.history.at(0).type,'connection_closed');
    const noLongerDisclosed = await call(investor,'GET',`/discovery/businesses/${business.id}`);
    assert.equal(noLongerDisclosed.status,200); assert.equal(noLongerDisclosed.json.data.disclosureStage,1);
    assert.equal(noLongerDisclosed.json.data.fundingTargetBdt,undefined);
    const duplicateFounderClose = await call(founder, 'POST', `/connections/${accepted.json.data.connectionId}/close`, { expectedRevision: 1, reason: 'ignored retry payload' });
    assert.equal(duplicateFounderClose.status, 200); assert.equal(duplicateFounderClose.json.meta.duplicate, true);
    const closedFounderList = await call(founder, 'GET', `/connections?businessId=${business.id}&status=closed`);
    assert.equal(closedFounderList.status, 200); assert.ok(closedFounderList.json.data.items.some(item => item.connectionId === accepted.json.data.connectionId));
    const founderDetailAfterClose = await call(founder, 'GET', `/connections/${accepted.json.data.connectionId}`);
    assert.equal(founderDetailAfterClose.json.data.acceptedInterest.status, 'accepted');
    const terminalInterestReplay = await call(founder, 'POST', '/interests', { businessId: business.id, targetAccountId: investor.publicId, targetRole: 'investor' });
    assert.equal(terminalInterestReplay.status, 409, 'Closing does not reset an accepted Interest or permit re-expression');
    assert.equal(await require('../src/modules/relationships/applications').hasActiveBusinessRelationship(fixtureDb,
      Number((await fixtureDb.execute('SELECT id FROM businesses WHERE public_id=?', [business.id]))[0][0].id), founder.roleRows.founder, investor.roleRows.investor), false);

    // Investor and Professional counterparties can close their own exact role-scoped Connections.
    const investorClose = await call(investor, 'POST', `/connections/${founderAccept.json.data.connectionId}/close`, { expectedRevision: 1 });
    assert.equal(investorClose.status, 200); assert.equal(investorClose.json.data.closedBy.role, 'investor');
    await setup.query(`CREATE TRIGGER qa_reject_connection_event BEFORE INSERT ON participant_connection_events FOR EACH ROW
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='synthetic lifecycle rollback verification'`); rejectConnectionEvent = true;
    const failedClosure = await call(professional, 'POST', `/connections/${successfulAccept.json.data.connectionId}/close`, { expectedRevision: 1, reason: 'rollback test' });
    assert.equal(failedClosure.status, 500);
    const [[failedClosureState]] = await fixtureDb.execute('SELECT status,revision,closed_at FROM participant_connections WHERE public_id=?', [successfulAccept.json.data.connectionId]);
    assert.equal(failedClosureState.status, 'active'); assert.equal(Number(failedClosureState.revision), 1); assert.equal(failedClosureState.closed_at, null);
    await setup.query('DROP TRIGGER qa_reject_connection_event'); rejectConnectionEvent = false;
    const professionalClose = await call(professional, 'POST', `/connections/${successfulAccept.json.data.connectionId}/close`, { expectedRevision: 1 });
    assert.equal(professionalClose.status, 200); assert.equal(professionalClose.json.data.closedBy.role, 'professional');

    const roleBoundInterest = await call(founder, 'POST', '/interests', { businessId: roleBusiness.id, targetAccountId: dual.publicId, targetRole: 'professional' }); assert.equal(roleBoundInterest.status, 201);
    const roleBoundAccepted = await call(dual, 'POST', `/interests/${roleBoundInterest.json.data.interestId}/respond`, { action: 'accept' }); assert.equal(roleBoundAccepted.status, 200);
    const dualRolePreview = await call(founder,'GET',`/connections/${roleBoundAccepted.json.data.connectionId}/disclosure`);
    const dualRoleGrant = await call(founder,'POST',`/connections/${roleBoundAccepted.json.data.connectionId}/disclosure/grant`,
      {expectedRevision:0,projectionVersion:dualRolePreview.json.data.preview.projectionVersion,projectionDigest:dualRolePreview.json.data.preview.projectionDigest});
    assert.equal(dualRoleGrant.status,200);
    await setRole(dual, 'investor');
    assert.equal((await call(dual, 'GET', `/connections/${roleBoundAccepted.json.data.connectionId}`)).status, 404);
    assert.equal((await call(dual, 'POST', `/connections/${roleBoundAccepted.json.data.connectionId}/close`, { expectedRevision: 1 })).status, 404);
    assert.equal((await call(dual,'GET',`/connections/${roleBoundAccepted.json.data.connectionId}/disclosure`)).status,404,'Other account role cannot read the Professional Connection disclosure');
    assert.equal((await call(dual,'POST',`/connections/${roleBoundAccepted.json.data.connectionId}/disclosure/grant`,
      {expectedRevision:1,projectionVersion:dualRolePreview.json.data.preview.projectionVersion,projectionDigest:dualRolePreview.json.data.preview.projectionDigest})).status,404,
      'An Investor role cannot grant or act on a Professional-bound Connection');
    await setRole(dual, 'professional');
    const dualProfessionalDisclosure = await call(dual,'GET',`/connections/${roleBoundAccepted.json.data.connectionId}/disclosure`);
    assert.equal(dualProfessionalDisclosure.status,200); assert.equal(dualProfessionalDisclosure.json.data.effectiveStage,2);
    assert.ok(dualProfessionalDisclosure.json.data.projection.requiredExperienceLevel);
    assert.equal(dualProfessionalDisclosure.json.data.projection.fundingTargetBdt,undefined);
    assert.equal((await call(dual, 'POST', `/connections/${roleBoundAccepted.json.data.connectionId}/close`, { expectedRevision: 1 })).status, 200);

    const closureRaceInterest = await call(founder, 'POST', '/interests', { businessId: closureRaceBusiness.id, targetAccountId: investor.publicId, targetRole: 'investor' }); assert.equal(closureRaceInterest.status, 201);
    const closureRaceAccepted = await call(investor, 'POST', `/interests/${closureRaceInterest.json.data.interestId}/respond`, { action: 'accept' }); assert.equal(closureRaceAccepted.status, 200);
    await fixtureDb.execute('UPDATE businesses SET status=\'draft\' WHERE public_id=?', [closureRaceBusiness.id]);
    const oldEnvironment = process.env.NODE_ENV; process.env.NODE_ENV = 'production';
    let closeResponses;
    try { closeResponses = await Promise.all([
      call(founder, 'POST', `/connections/${closureRaceAccepted.json.data.connectionId}/close`, { expectedRevision: 1 }),
      call(investor, 'POST', `/connections/${closureRaceAccepted.json.data.connectionId}/close`, { expectedRevision: 1 }),
    ]); } finally { process.env.NODE_ENV = oldEnvironment; }
    assert.deepEqual(closeResponses.map(result => result.status), [200, 200], `Production termination stays available without requiring Business publication: ${JSON.stringify(closeResponses)}`);
    const wrongFounderClose = await call(otherFounder, 'POST', `/connections/${closureRaceAccepted.json.data.connectionId}/close`, { expectedRevision: 1 });
    assert.equal(wrongFounderClose.status, 404);
    const [[closureRaceEvents]] = await fixtureDb.execute('SELECT COUNT(*) AS n FROM participant_connection_events WHERE connection_id=(SELECT id FROM participant_connections WHERE public_id=?)', [closureRaceAccepted.json.data.connectionId]);
    assert.equal(Number(closureRaceEvents.n), 2, 'Concurrent closure produces exactly one closure event');
    assert.equal(await require('../src/modules/relationships/applications').hasActiveBusinessRelationship(fixtureDb,
      Number((await fixtureDb.execute('SELECT id FROM businesses WHERE public_id=?', [closureRaceBusiness.id]))[0][0].id), founder.roleRows.founder, investor.roleRows.investor), false);

    // Deferred NDA races: each pair runs as independent API transactions against this isolated MariaDB.
    const initiationClosureConnection = await stage2ReadyConnection(ndaInitiationClosureBusiness, investor, 'investor');
    const [initiationRace, initiationRaceClosure] = await Promise.all([
      call(founder, 'POST', `/connections/${initiationClosureConnection}/nda/requests`, {}),
      call(founder, 'POST', `/connections/${initiationClosureConnection}/close`, { expectedRevision: 1 }),
    ]);
    assert.ok([201, 409].includes(initiationRace.status), `NDA initiation race returned ${initiationRace.status}`);
    assert.equal(initiationRaceClosure.status, 200, JSON.stringify(initiationRaceClosure));
    let initiationSnapshot = await ndaRaceSnapshot(initiationClosureConnection);
    assert.equal(initiationSnapshot.connectionStatus, 'closed');
    assert.equal(Number(initiationSnapshot.requestCount), initiationRace.status === 201 ? 1 : 0);
    assert.equal(Number(initiationSnapshot.closureEvents), 1);
    if (initiationRace.status === 201) {
      assert.equal(initiationRace.json.data.requestId, initiationSnapshot.requestId);
      assert.equal(Number(initiationSnapshot.requestBeforeClosure), 1, 'A committed-before-close request is historical evidence only');
      assert.equal(initiationSnapshot.requestState, 'pending'); assert.equal(Number(initiationSnapshot.requestRevision), 1);
      assert.equal(Number(initiationSnapshot.requestEvents), 1); assert.equal(Number(initiationSnapshot.acceptanceCount), 0);
      assert.equal(Number(initiationSnapshot.acceptanceEvents), 0);
      const blockedAfterClose = await call(investor, 'POST', `/nda/requests/${initiationSnapshot.requestId}/accept`,
        { expectedRevision: 1, expectedVersion: 'synthetic-test-v1', expectedAgreementDigest: ndaDigest });
      assert.equal(blockedAfterClose.status, 409, 'A request that committed before closure cannot be accepted afterward');
    }
    const initiationClosedDisclosure = await call(investor, 'GET', `/connections/${initiationClosureConnection}/disclosure`);
    assert.equal(initiationClosedDisclosure.status, 200); assert.equal(initiationClosedDisclosure.json.data.effectiveStage, 1);
    assert.equal(initiationClosedDisclosure.json.data.stages.find(stage => stage.stage === 3)?.available, false, JSON.stringify({response:initiationClosedDisclosure,diagnostic:lastDisclosureRouteError}));
    assert.equal(initiationClosedDisclosure.json.data.stages.find(stage => stage.stage === 4)?.available, false, JSON.stringify({response:initiationClosedDisclosure,diagnostic:lastDisclosureRouteError}));
    t.diagnostic(`NDA initiation/closure race: initiation=${initiationRace.status}, closure=${initiationRaceClosure.status}, requests=${initiationSnapshot.requestCount}.`);

    const acceptanceClosureConnection = await stage2ReadyConnection(ndaAcceptanceClosureBusiness, investorTwo, 'investor');
    const acceptanceClosureRequest = await startNdaRequest(acceptanceClosureConnection);
    const acceptanceBody = { expectedRevision: 1, expectedVersion: 'synthetic-test-v1', expectedAgreementDigest: ndaDigest };
    const [acceptanceRace, acceptanceRaceClosure] = await Promise.all([
      call(investorTwo, 'POST', `/nda/requests/${acceptanceClosureRequest}/accept`, acceptanceBody),
      call(founder, 'POST', `/connections/${acceptanceClosureConnection}/close`, { expectedRevision: 1 }),
    ]);
    assert.ok([200, 409].includes(acceptanceRace.status), `NDA acceptance/closure race returned ${acceptanceRace.status}`);
    assert.equal(acceptanceRaceClosure.status, 200, JSON.stringify(acceptanceRaceClosure));
    let acceptanceClosureSnapshot = await ndaRaceSnapshot(acceptanceClosureConnection);
    const acceptedBeforeClosure = acceptanceRace.status === 200 ? 1 : 0;
    assert.equal(acceptanceClosureSnapshot.connectionStatus, 'closed');
    assert.equal(Number(acceptanceClosureSnapshot.requestCount), 1); assert.equal(Number(acceptanceClosureSnapshot.closureEvents), 1);
    assert.equal(Number(acceptanceClosureSnapshot.requestEvents), 1);
    assert.equal(Number(acceptanceClosureSnapshot.acceptanceCount), acceptedBeforeClosure);
    assert.equal(Number(acceptanceClosureSnapshot.acceptanceEvents), acceptedBeforeClosure);
    assert.equal(acceptanceClosureSnapshot.requestState, 'pending');
    assert.equal(Number(acceptanceClosureSnapshot.requestRevision), acceptedBeforeClosure ? 2 : 1);
    const blockedSecondParty = await call(founder, 'POST', `/nda/requests/${acceptanceClosureRequest}/accept`, {
      expectedRevision: Number(acceptanceClosureSnapshot.requestRevision), expectedVersion: 'synthetic-test-v1', expectedAgreementDigest: ndaDigest,
    });
    assert.equal(blockedSecondParty.status, 409, 'Connection closure blocks a later party acceptance');
    acceptanceClosureSnapshot = await ndaRaceSnapshot(acceptanceClosureConnection);
    assert.equal(Number(acceptanceClosureSnapshot.acceptanceCount), acceptedBeforeClosure, 'Closure does not erase or add acceptance evidence');
    const acceptanceClosedDisclosure = await call(investorTwo, 'GET', `/connections/${acceptanceClosureConnection}/disclosure`);
    assert.equal(acceptanceClosedDisclosure.status, 200); assert.equal(acceptanceClosedDisclosure.json.data.effectiveStage, 1);
    assert.equal(acceptanceClosedDisclosure.json.data.stages.find(stage => stage.stage === 3).available, false);
    assert.equal(acceptanceClosedDisclosure.json.data.stages.find(stage => stage.stage === 4).available, false);
    t.diagnostic(`NDA acceptance/closure race: acceptance=${acceptanceRace.status}, closure=${acceptanceRaceClosure.status}, preservedAcceptances=${acceptanceClosureSnapshot.acceptanceCount}.`);

    const acceptanceRevocationConnection = await stage2ReadyConnection(ndaAcceptanceRevocationBusiness, professional, 'professional');
    const acceptanceRevocationRequest = await startNdaRequest(acceptanceRevocationConnection);
    const [revocationAcceptance, stage2RaceRevocation] = await Promise.all([
      call(professional, 'POST', `/nda/requests/${acceptanceRevocationRequest}/accept`, acceptanceBody),
      call(founder, 'POST', `/connections/${acceptanceRevocationConnection}/disclosure/revoke`, { expectedRevision: 1 }),
    ]);
    assert.ok([200, 409].includes(revocationAcceptance.status), `NDA acceptance/revocation race returned ${revocationAcceptance.status}`);
    assert.equal(stage2RaceRevocation.status, 200, JSON.stringify(stage2RaceRevocation));
    let acceptanceRevocationSnapshot = await ndaRaceSnapshot(acceptanceRevocationConnection);
    const acceptedBeforeRevocation = revocationAcceptance.status === 200 ? 1 : 0;
    assert.equal(acceptanceRevocationSnapshot.connectionStatus, 'active');
    assert.equal(acceptanceRevocationSnapshot.disclosureState, 'revoked');
    assert.equal(Number(acceptanceRevocationSnapshot.requestCount), 1);
    assert.equal(Number(acceptanceRevocationSnapshot.requestEvents), 1);
    assert.equal(Number(acceptanceRevocationSnapshot.acceptanceCount), acceptedBeforeRevocation);
    assert.equal(Number(acceptanceRevocationSnapshot.acceptanceEvents), acceptedBeforeRevocation);
    assert.equal(acceptanceRevocationSnapshot.requestState, 'pending');
    assert.equal(Number(acceptanceRevocationSnapshot.requestRevision), acceptedBeforeRevocation ? 2 : 1);
    const blockedAfterRevocation = await call(founder, 'POST', `/nda/requests/${acceptanceRevocationRequest}/accept`, {
      expectedRevision: Number(acceptanceRevocationSnapshot.requestRevision), expectedVersion: 'synthetic-test-v1', expectedAgreementDigest: ndaDigest,
    });
    assert.equal(blockedAfterRevocation.status, 409, 'Stage 2 revocation blocks the remaining party from accepting');
    acceptanceRevocationSnapshot = await ndaRaceSnapshot(acceptanceRevocationConnection);
    assert.equal(Number(acceptanceRevocationSnapshot.acceptanceCount), acceptedBeforeRevocation, 'Revocation does not erase or restore acceptance evidence');
    const revokedDisclosure = await call(professional, 'GET', `/connections/${acceptanceRevocationConnection}/disclosure`);
    assert.equal(revokedDisclosure.status, 200); assert.equal(revokedDisclosure.json.data.effectiveStage, 1);
    assert.equal(revokedDisclosure.json.data.stages.find(stage => stage.stage === 3).available, false);
    assert.equal(revokedDisclosure.json.data.stages.find(stage => stage.stage === 4).available, false);
    t.diagnostic(`NDA acceptance/Stage 2 revocation race: acceptance=${revocationAcceptance.status}, revocation=${stage2RaceRevocation.status}, preservedAcceptances=${acceptanceRevocationSnapshot.acceptanceCount}.`);

    await assert.rejects(fixtureDb.execute('UPDATE participant_connection_events SET to_status=\'active\' WHERE connection_id=(SELECT id FROM participant_connections WHERE public_id=?)', [accepted.json.data.connectionId]));
    await assert.rejects(fixtureDb.execute('DELETE FROM participant_connection_events WHERE connection_id=(SELECT id FROM participant_connections WHERE public_id=?)', [accepted.json.data.connectionId]));
    await assert.rejects(fixtureDb.execute('UPDATE participant_disclosure_events SET to_state=\'pending\' WHERE connection_id=(SELECT id FROM participant_connections WHERE public_id=?)', [accepted.json.data.connectionId]));
    await assert.rejects(fixtureDb.execute('DELETE FROM participant_disclosure_events WHERE connection_id=(SELECT id FROM participant_connections WHERE public_id=?)', [accepted.json.data.connectionId]));

    // Business publication remains a hard boundary; no test fixture writes to the live development schema.
    const migration = migrations.find(x => x.version === '20261216120000_participant_interest_application_connections'); assert.ok(migration);
    const [ledger] = await fixtureDb.execute('SELECT checksum FROM schema_migrations WHERE version=?', [migration.version]); assert.equal(ledger[0].checksum, migration.checksum);
    const lifecycleMigration = migrations.find(x => x.version === '20261216153000_participant_connection_lifecycle'); assert.ok(lifecycleMigration);
    const [lifecycleLedger] = await fixtureDb.execute('SELECT checksum FROM schema_migrations WHERE version=?', [lifecycleMigration.version]); assert.equal(lifecycleLedger[0].checksum, lifecycleMigration.checksum);
    const [[liveDb]] = await fixtureDb.query('SELECT DATABASE() AS db'); assert.notEqual(liveDb.db, 'vault_ventures_mobile');
    const [[reviewedTables]] = await fixtureDb.query("SELECT COUNT(*) AS n FROM information_schema.tables WHERE table_schema=? AND table_name IN ('participant_interests','participant_applications','participant_connections','participant_connection_events')", [database]); assert.equal(Number(reviewedTables.n), 4);

    // Upgrade representative accepted Phase 06.1 records through only the new lifecycle migration.
    upgradeDatabase = `vault_relationship_upgrade_${randomBytes(6).toString('hex')}`;
    assertFreshUnownedSchema(upgradeDatabase, 'upgrade', new Set(baselineInventory.schemas), ownedSchemas);
    await setup.query('CREATE DATABASE ?? CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci', [upgradeDatabase]);
    markSchemaCreated(upgradeDatabase, 'upgrade', ownedSchemas);
    await setup.changeUser({ database: upgradeDatabase });
    await fixtureDb.changeUser({ database: upgradeDatabase });
    const phase62Index = migrations.findIndex(item => item.version === lifecycleMigration.version); assert.ok(phase62Index > 0);
    await runMigrations({ connection: setup, migrations: migrations.slice(0, phase62Index), includeDemoCatalog: true, log: () => {} });
    const upgradeFounder = await participant('founder', 'Upgrade Synthetic Founder');
    const upgradeInvestor = await participant('investor', 'Upgrade Synthetic Investor');
    const upgradeProfessional = await participant('professional', 'Upgrade Synthetic Professional');
    const upgradeBusiness = await businessFor(upgradeFounder, 'Upgrade Published Business');
    const upgradeInterestId = randomUUID();
    const [legacyInterest] = await fixtureDb.execute(`INSERT INTO participant_interests(public_id,business_id,founder_account_role_id,counterparty_account_role_id,counterparty_role_code,
      sender_account_role_id,sender_role_code,recipient_account_role_id,recipient_role_code,status,revision)
      VALUES(?,?,?,?,? ,?,'investor',?,'founder','accepted',2)`, [upgradeInterestId, upgradeBusiness.internalId, upgradeFounder.roleRows.founder,
      upgradeInvestor.roleRows.investor, 'investor', upgradeInvestor.roleRows.investor, upgradeFounder.roleRows.founder]);
    await fixtureDb.execute(`INSERT INTO participant_interest_events(public_id,interest_id,actor_account_role_id,from_status,to_status,revision)
      VALUES(?,?,?,NULL,'pending',1)`, [randomUUID(), legacyInterest.insertId, upgradeInvestor.roleRows.investor]);
    await fixtureDb.execute(`INSERT INTO participant_interest_events(public_id,interest_id,actor_account_role_id,from_status,to_status,revision)
      VALUES(?,? ,?,'pending','accepted',2)`, [randomUUID(), legacyInterest.insertId, upgradeFounder.roleRows.founder]);
    const legacyConnectedAt = '2026-12-01 12:00:00.000';
    const [legacyConnection] = await fixtureDb.execute(`INSERT INTO participant_connections(public_id,business_id,founder_account_role_id,counterparty_account_role_id,counterparty_role_code,accepted_interest_id,created_at)
      VALUES(?,?,?,?,?,?,?)`, [randomUUID(), upgradeBusiness.internalId, upgradeFounder.roleRows.founder, upgradeInvestor.roleRows.investor, 'investor', legacyInterest.insertId, legacyConnectedAt]);
    const [legacyApplication] = await fixtureDb.execute(`INSERT INTO participant_applications(public_id,business_id,founder_account_role_id,applicant_account_role_id,interested_role,application_note,status,revision)
      VALUES(?,?,?,?,? ,?,'under_review',2)`, [randomUUID(), upgradeBusiness.internalId, upgradeFounder.roleRows.founder, upgradeProfessional.roleRows.professional, 'Synthetic role', 'Preserve this existing application.']);
    await fixtureDb.execute(`INSERT INTO participant_application_events(public_id,application_id,actor_account_role_id,from_status,to_status,revision)
      VALUES(?,?,?,NULL,'applied',1)`, [randomUUID(), legacyApplication.insertId, upgradeProfessional.roleRows.professional]);
    await fixtureDb.execute(`INSERT INTO participant_application_events(public_id,application_id,actor_account_role_id,from_status,to_status,revision)
      VALUES(?,?,?,'applied','under_review',2)`, [randomUUID(), legacyApplication.insertId, upgradeFounder.roleRows.founder]);
    await runMigrations({ connection: setup, migrations: [lifecycleMigration], includeDemoCatalog: true, log: () => {} });
    const [[upgradedConnection]] = await fixtureDb.execute(`SELECT status,revision,DATE_FORMAT(created_at,'%Y-%m-%d %H:%i:%s.%f') AS originalConnectedAt,
      (SELECT actor_account_role_id FROM participant_connection_events WHERE connection_id=participant_connections.id AND event_type='connection_established') AS establishedActor
      FROM participant_connections WHERE id=?`, [legacyConnection.insertId]);
    assert.equal(upgradedConnection.status, 'active'); assert.equal(Number(upgradedConnection.revision), 1);
    assert.equal(Number(upgradedConnection.establishedActor), upgradeFounder.roleRows.founder, 'Backfill uses the actual accepted Interest actor');
    const [[historyTime]] = await fixtureDb.execute(`SELECT DATE_FORMAT(created_at,'%Y-%m-%dT%H:%i:%s.%fZ') AS createdAt
      FROM participant_connection_events WHERE connection_id=? AND event_type='connection_established'`, [legacyConnection.insertId]);
    const [[expectedHistoryTime]] = await fixtureDb.execute(`SELECT DATE_FORMAT(CONVERT_TZ(?,@@session.time_zone,'+00:00'),'%Y-%m-%dT%H:%i:%s.%fZ') AS createdAt`, [legacyConnectedAt]);
    assert.equal(historyTime.createdAt, expectedHistoryTime.createdAt, 'Backfill preserves the actual connection instant normalized to UTC');
    const [[preservedApp]] = await fixtureDb.execute('SELECT status,application_note,revision FROM participant_applications WHERE id=?', [legacyApplication.insertId]);
    assert.equal(preservedApp.status, 'under_review'); assert.equal(preservedApp.application_note, 'Preserve this existing application.'); assert.equal(Number(preservedApp.revision), 2);
    const [[preservedAppEvents]] = await fixtureDb.execute('SELECT COUNT(*) AS n FROM participant_application_events WHERE application_id=?', [legacyApplication.insertId]);
    assert.equal(Number(preservedAppEvents.n), 2, 'Upgrade preserves existing application history');
    const stage2Migration = migrations.find(item => item.version === '20261216170000_participant_stage2_disclosure'); assert.ok(stage2Migration);
    await runMigrations({ connection: setup, migrations: [stage2Migration], includeDemoCatalog: true, log: () => {} });
    const [[upgradeDisclosureCounts]] = await fixtureDb.execute(`SELECT
      (SELECT COUNT(*) FROM participant_disclosure_authorizations) AS authorizations,
      (SELECT COUNT(*) FROM business_submission_disclosure_projections WHERE business_id=?) AS projections`, [upgradeBusiness.internalId]);
    assert.equal(Number(upgradeDisclosureCounts.authorizations), 0, 'Upgrade never fabricates historical disclosure grants');
    assert.equal(Number(upgradeDisclosureCounts.projections), 0, 'Upgrade does not backfill unapproved disclosure snapshots');
    const [[stage2Ledger]] = await fixtureDb.execute('SELECT checksum FROM schema_migrations WHERE version=?', [stage2Migration.version]);
    assert.equal(stage2Ledger.checksum, stage2Migration.checksum, 'Upgrade records the Phase 06.3 migration checksum');
    const ndaMigration=migrations.find(item=>item.version==='20261216183000_participant_nda_foundation');assert.ok(ndaMigration);
    await runMigrations({connection:setup,migrations:[ndaMigration],includeDemoCatalog:true,log:()=>{}});
    const stage3Migration=migrations.find(item=>item.version==='20261217100000_participant_stage3_entitlement');assert.ok(stage3Migration);
    await runMigrations({connection:setup,migrations:[stage3Migration],includeDemoCatalog:true,log:()=>{}});
    const [[stage3UpgradeTable]]=await fixtureDb.execute(`SELECT COUNT(*) AS n FROM information_schema.tables WHERE table_schema=DATABASE() AND table_name='participant_disclosure_stage3_events'`);
    assert.equal(Number(stage3UpgradeTable.n),1,'Phase 06.4A upgrade installs Stage 3 event storage without fabricating events');
    const stage4Migration=migrations.find(item=>item.version==='20261217120000_participant_stage4_and_entitlement_recheck');assert.ok(stage4Migration);
    await runMigrations({connection:setup,migrations:[stage4Migration],includeDemoCatalog:true,log:()=>{}});
    const [[stage4Ledger]]=await fixtureDb.execute('SELECT checksum FROM schema_migrations WHERE version=?',[stage4Migration.version]);
    assert.equal(stage4Ledger.checksum,stage4Migration.checksum,'Upgrade records the Phase 06.4C migration checksum');
    const [[stage4Upgrade]]=await setup.execute(`SELECT
      (SELECT COUNT(*) FROM information_schema.tables WHERE table_schema=? AND table_name='participant_disclosure_advanced_events') AS eventTable,
      (SELECT COUNT(*) FROM information_schema.columns WHERE table_schema=? AND table_name='participant_disclosure_authorizations' AND column_name='stage3_ever_activated') AS activationMarker,
      (SELECT COUNT(*) FROM information_schema.triggers WHERE trigger_schema=? AND trigger_name='participant_stage3_verification_loss') AS tierLossTrigger,
      (SELECT COUNT(*) FROM participant_disclosure_advanced_events) AS fabricatedEvents,
      (SELECT COUNT(*) FROM participant_connections) AS preservedConnections`, [upgradeDatabase,upgradeDatabase,upgradeDatabase]);
    assert.equal(Number(stage4Upgrade.eventTable),1,'Phase 06.4C upgrade installs immutable advanced disclosure event storage');
    assert.equal(Number(stage4Upgrade.activationMarker),1,'Phase 06.4C upgrade adds the Stage 3 activation marker');
    if(Number(stage4Upgrade.tierLossTrigger)!==1){
      const [upgradeTriggers]=await setup.execute(`SELECT TRIGGER_SCHEMA,TRIGGER_NAME,EVENT_OBJECT_TABLE FROM information_schema.triggers WHERE TRIGGER_SCHEMA=?`,[upgradeDatabase]);
      const [[upgradeIdentity]]=await setup.query('SELECT DATABASE() AS currentDatabase');
      throw new Error(`Upgrade tier-loss hook missing: schema=${upgradeDatabase}; fixtureDatabase=${upgradeIdentity.currentDatabase}; triggers=${JSON.stringify(upgradeTriggers)}`);
    }
    assert.equal(Number(stage4Upgrade.tierLossTrigger),1,'Phase 06.4C upgrade installs actual tier-loss evidence hook');
    assert.equal(Number(stage4Upgrade.fabricatedEvents),0,'Phase 06.4C upgrade never fabricates historical authorization events');
    assert.equal(Number(stage4Upgrade.preservedConnections),1,'Phase 06.4C upgrade preserves existing participant relationships');
    const [advancedTriggers]=await setup.execute(`SELECT ACTION_TIMING,EVENT_MANIPULATION FROM information_schema.triggers WHERE trigger_schema=? AND event_object_table='participant_disclosure_advanced_events'`,[upgradeDatabase]);
    assert.equal(advancedTriggers.length,3,'Phase 06.4C upgrade installs immutable update/delete and provenance validation triggers');
    assert.deepEqual(advancedTriggers.map(x=>`${x.ACTION_TIMING}:${x.EVENT_MANIPULATION}`).sort(),['BEFORE:DELETE','BEFORE:INSERT','BEFORE:UPDATE']);
    const documentMigration=migrations.find(item=>item.version==='20261217140000_participant_protected_document_access');assert.ok(documentMigration);
    await runMigrations({connection:setup,migrations:[documentMigration],includeDemoCatalog:true,log:()=>{}});
    const [[documentUpgrade]]=await setup.execute(`SELECT
      (SELECT COUNT(*) FROM information_schema.tables WHERE table_schema=? AND table_name='participant_protected_document_access_events') AS eventTable,
      (SELECT COUNT(*) FROM information_schema.triggers WHERE trigger_schema=? AND event_object_table='participant_protected_document_access_events') AS accessTriggers,
      (SELECT COUNT(*) FROM participant_protected_document_access_events) AS fabricatedEvents`,[upgradeDatabase,upgradeDatabase]);
    assert.equal(Number(documentUpgrade.eventTable),1,'Phase 06.5 upgrade installs viewer access evidence');
    assert.equal(Number(documentUpgrade.accessTriggers),3,'Phase 06.5 upgrade installs append-only and provenance validation hooks');
    assert.equal(Number(documentUpgrade.fabricatedEvents),0,'Phase 06.5 upgrade never fabricates viewer access');
    const [[documentLedger]]=await fixtureDb.execute('SELECT checksum FROM schema_migrations WHERE version=?',[documentMigration.version]);
    assert.equal(documentLedger.checksum,documentMigration.checksum,'Upgrade records the Phase 06.5 migration checksum');
    const [[ndaUpgradeState]]=await fixtureDb.execute(`SELECT
      (SELECT COUNT(*) FROM participant_connections) AS connections,
      (SELECT COUNT(*) FROM participant_nda_requests) AS requests,
      (SELECT COUNT(*) FROM participant_nda_acceptances) AS acceptances`);
    assert.equal(Number(ndaUpgradeState.connections),1,'Phase 06.3 upgrade preserves the pre-existing Connection');
    assert.equal(Number(ndaUpgradeState.requests),0,'Phase 06.4A upgrade does not fabricate NDA requests');
    assert.equal(Number(ndaUpgradeState.acceptances),0,'Phase 06.4A upgrade does not backfill NDA acceptances');
    const [[ndaUpgradeLedger]]=await fixtureDb.execute('SELECT checksum FROM schema_migrations WHERE version=?',[ndaMigration.version]);
    assert.equal(ndaUpgradeLedger.checksum,ndaMigration.checksum,'Upgrade records the Phase 06.4A migration checksum');
    await fixtureDb.changeUser({ database });
  });
