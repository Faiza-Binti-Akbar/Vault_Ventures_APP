const assert = require('node:assert/strict');
const { createHash, randomBytes, randomUUID } = require('node:crypto');
const { once } = require('node:events');
const { test } = require('node:test');
const mysql = require('mysql2/promise');
const { loadMigrations, runMigrations } = require('../scripts/run-migrations');
const { createForSubmission, materializeAfterPublication } = require('../src/modules/matching/projection');

test('projection-backed Investor and Professional matching on an isolated MariaDB schema',
  { skip: process.env.RUN_MATCHING_DB_TEST !== 'true' }, async t => {
    require('dotenv').config({ quiet: true });
    const config = { host: process.env.DB_HOST, port: Number(process.env.DB_PORT), user: process.env.DB_USER,
      password: process.env.DB_PASSWORD, multipleStatements: true };
    assert.ok(['127.0.0.1', 'localhost', '::1'].includes(config.host), 'Matching fixtures require a local isolated database server.');
    const admin = await mysql.createConnection(process.env.MATCHING_QA_LOCAL_ROOT === 'true'
      ? { ...config, user: 'root', password: '' } : config);
    const envKeys = ['DB_NAME','NODE_ENV','MATCHING_TEST_FIXTURES','SESSION_PERSISTENCE_ENABLED','PROFILE_ROLES_DEMO_ENABLED','JWT_ACCESS_SECRET'];
    const previousEnv = Object.fromEntries(envKeys.map(key => [key, process.env[key]]));
    let database;
    let pool;
    let server;
    t.after(async () => {
      if (server) await new Promise(resolve => server.close(resolve));
      if (pool) await pool.end();
      if (database) await admin.query('DROP DATABASE IF EXISTS ??', [database]);
      await admin.end();
      for (const [key, value] of Object.entries(previousEnv)) if (value === undefined) delete process.env[key]; else process.env[key] = value;
    });
    database = `vault_matching_qa_${randomBytes(6).toString('hex')}`;
    await admin.query('CREATE DATABASE ??', [database]);
    if (process.env.MATCHING_QA_LOCAL_ROOT === 'true') await admin.query('GRANT ALL PRIVILEGES ON ??.* TO ?@?', [database, config.user, 'localhost']);
    await admin.changeUser({ database });
    const [[serverVersion]] = await admin.query('SELECT VERSION() AS version');
    t.diagnostic(`Synthetic-only schema: ${database}; database server ${serverVersion.version}`);
    const migrations = await loadMigrations();
    const matchingMigration = migrations.find(({ version }) => version === '20261214120000_participant_matching_foundation');
    const discoveryMigration = migrations.find(({ version }) => version === '20261214130000_participant_discovery_bookmarks');
    const preMatching = migrations.filter(({ version }) => version < matchingMigration.version);
    await runMigrations({ connection: admin, migrations: preMatching, includeDemoCatalog: true, allowTemporaryM04: true, log: () => {} });
    const legacyAccountId=randomUUID();
    const [legacyAccount]=await admin.execute('INSERT INTO accounts(public_id,email,password_hash) VALUES(?,?,?)',
      [legacyAccountId,`${legacyAccountId}@example.invalid`,'synthetic']);
    const [legacyRole]=await admin.execute("INSERT INTO account_roles(account_id,role_code,enrolled_at) VALUES(?,'founder',UTC_TIMESTAMP(3))",[legacyAccount.insertId]);
    const [legacyBusiness]=await admin.execute(`INSERT INTO businesses(public_id,owner_account_role_id,operation_key,operation_hash,business_name)
      VALUES(?,?,?,?,'Pre-matching private draft')`,[randomUUID(),legacyRole.insertId,randomUUID(),randomBytes(32).toString('hex')]);
    await admin.execute(`INSERT INTO business_submissions(public_id,business_id,content_revision,projection_version,snapshot_json,snapshot_sha256,status)
      VALUES(?,?,1,'business-teaser-v1','{}',?,'pending_review')`,[randomUUID(),legacyBusiness.insertId,'0'.repeat(64)]);
    await runMigrations({ connection: admin, migrations: [matchingMigration, discoveryMigration], includeDemoCatalog: true, allowTemporaryM04: true, log: () => {} });
    const [[preservedDraft]]=await admin.execute('SELECT business_name,status FROM businesses WHERE id=?',[legacyBusiness.insertId]);
    assert.deepEqual(preservedDraft,{business_name:'Pre-matching private draft',status:'draft'});
    const [[projectionCount]]=await admin.execute('SELECT COUNT(*) AS total FROM business_matching_projections');
    assert.equal(Number(projectionCount.total),0,'upgrade must not silently project existing private drafts');
    await runMigrations({ connection: admin, migrations, includeDemoCatalog: true, allowTemporaryM04: true, log: () => {} });

    Object.assign(process.env, { DB_NAME: database, NODE_ENV: 'test', MATCHING_TEST_FIXTURES: 'true',
      SESSION_PERSISTENCE_ENABLED: 'true', PROFILE_ROLES_DEMO_ENABLED: 'true', JWT_ACCESS_SECRET: randomBytes(48).toString('hex') });
    const { signAccessToken } = require('../src/modules/auth/session-token');
    const app = require('../src/app');
    pool = require('../src/config/database');
    server = app.listen(0, '127.0.0.1');
    await once(server, 'listening');

    async function participant(role, email = `${randomUUID()}@example.invalid`) {
      const accountPublicId = randomUUID();
      const sessionId = randomUUID();
      const [account] = await admin.execute('INSERT INTO accounts (public_id,email,password_hash,location) VALUES (?,?,?,?)',
        [accountPublicId, email, 'synthetic-hash', 'Dhaka']);
      const [roleRow] = await admin.execute('INSERT INTO account_roles (account_id,role_code,enrolled_at) VALUES (?,?,UTC_TIMESTAMP(3))', [account.insertId, role]);
      await admin.execute('UPDATE accounts SET active_role_id=? WHERE id=?', [roleRow.insertId, account.insertId]);
      await admin.execute(`INSERT INTO auth_sessions (public_id,family_id,account_id,refresh_token_hash,issued_at,expires_at)
        VALUES (?,?,?,?,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3)+INTERVAL 1 DAY)`, [sessionId, randomUUID(), account.insertId, randomBytes(32).toString('hex')]);
      if (role === 'investor') {
        const stageId = await catalogId('business_stage','prototype');
        const riskId = await catalogId('risk_level','high');
        const [profile] = await admin.execute(`INSERT INTO investor_profiles
          (account_role_id,location_preference,involvement_preference,stage_preference_entry_id,risk_level_entry_id)
          VALUES(?,?,?,?,?)`, [roleRow.insertId, 'Dhaka', 'flexible', stageId, riskId]);
        await admin.execute('INSERT INTO investor_preference_industries(investor_profile_id,industry_entry_id) VALUES(?,?)',
          [profile.insertId, await catalogId('industry','technology')]);
      }
      if (role === 'professional') {
        const [profile] = await admin.execute(`INSERT INTO professional_profiles
          (account_role_id,professional_experience_level,availability_commitment,availability_hours_per_week,compensation_type)
          VALUES(?,'expert','flexible',30,'salary')`, [roleRow.insertId]);
        for (const code of ['mobile_development','web_development']) await admin.execute(
          'INSERT INTO professional_skills(professional_profile_id,skill_entry_id,proficiency) VALUES(?,?,?)',
          [profile.insertId, await catalogId('skill',code), 'advanced']);
        await admin.execute(`INSERT INTO professional_experiences(professional_profile_id,role_title,industry_entry_id,sort_order)
          VALUES(?,'Declared software work',?,0)`, [profile.insertId, await catalogId('industry','technology')]);
      }
      return { accountId: account.insertId, publicId: accountPublicId, roleId: roleRow.insertId, token: signAccessToken({ accountId: accountPublicId, sessionId }) };
    }
    async function catalogId(list, code) {
      const [[row]] = await admin.execute('SELECT id FROM reference_list_entries WHERE list_code=? AND value_code=?', [list, code]);
      return row.id;
    }
    async function request(actor, path, method = 'GET', body) {
      const response = await fetch(`http://127.0.0.1:${server.address().port}/api/v1/matches${path}`, {
        method, headers: { ...(actor ? { Authorization: `Bearer ${actor.token}` } : {}),
          ...(body ? { 'Content-Type': 'application/json' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}),
      });
      return { status: response.status, headers: response.headers, body: await response.json() };
    }
    const founder = await participant('founder');
    const investor = await participant('investor');
    const professional = await participant('professional');
    const undiscoverable = await participant('investor');
    const secondInvestor = await participant('investor');
    const matchingOnly = await participant('investor');
    const industry = await catalogId('industry','technology');
    const otherIndustry = await catalogId('industry','healthcare');
    const stage = await catalogId('business_stage','prototype');
    const skillOne = await catalogId('skill','mobile_development');
    const skillTwo = await catalogId('skill','web_development');

    async function syntheticBusiness(index, state = {}, owner = founder) {
      const id = randomUUID();
      const name = `QA Opportunity ${String(index).padStart(2,'0')}`;
      const businessStatus = state.businessStatus ?? 'published';
      const submissionStatus = state.submissionStatus ?? 'approved';
      const contentRevision = state.contentRevision ?? 1;
      const lifecycleRevision = state.lifecycleRevision ?? 1;
      const industryCode = index === 1 ? 'technology' : 'healthcare';
      const industryEntry = index === 1 ? industry : otherIndustry;
      const publicSnapshot = { id, businessName: name, description: `Synthetic matching opportunity ${index}`,
        industry: industryCode, industryLabel: industryCode === 'technology' ? 'Technology' : 'Healthcare', businessStage: 'prototype', stageLabel: 'Prototype', location: 'Dhaka',
        businessModelSummary: 'Synthetic model', marketCompetitionSummary: null, tractionValidationSummary: null };
      const publicJson = JSON.stringify(publicSnapshot);
      const [business] = await admin.execute(`INSERT INTO businesses
        (public_id,owner_account_role_id,operation_key,operation_hash,business_name,description,industry_entry_id,stage_entry_id,location,
         risk_level,expected_involvement,required_experience_level,required_availability,compensation_preference,
         status,content_revision,lifecycle_revision)
        VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`, [id,owner.roleId,randomUUID(),randomBytes(32).toString('hex'),name,
        publicSnapshot.description,industryEntry,stage,'Dhaka',state.risk ?? 'moderate','advisory','experienced','part_time','salary',
        businessStatus,contentRevision,lifecycleRevision]);
      const [submission] = await admin.execute(`INSERT INTO business_submissions
        (public_id,business_id,content_revision,projection_version,snapshot_json,snapshot_sha256,status)
        VALUES(?,?,?,'business-teaser-v1',?,?,?)`, [randomUUID(),business.insertId,contentRevision,publicJson,
        createHash('sha256').update(publicJson).digest('hex'),submissionStatus]);
      const partial = state.partialSkills === true;
      let projection = null;
      if (businessStatus === 'published' && submissionStatus === 'approved' && contentRevision === (state.projectionRevision ?? contentRevision) &&
          lifecycleRevision === (state.publicationLifecycleRevision ?? lifecycleRevision)) {
        const requiredCodes = partial ? ['mobile_development'] : ['mobile_development','web_development'];
        for (const code of requiredCodes) await admin.execute('INSERT INTO business_required_skills(business_id,skill_entry_id) VALUES(?,?)',
          [business.insertId,await catalogId('skill',code)]);
        if (partial) await admin.execute('INSERT INTO business_unlisted_skills(business_id,normalized_label,label) VALUES(?,?,?)',
          [business.insertId,createHash('sha256').update('Synthetic unlisted requirement').digest('hex'),'Synthetic unlisted requirement']);
        const input = await createForSubmission(admin,{internalId:business.insertId,industry:industryCode,businessStage:'prototype',location:'Dhaka',
          riskLevel:state.risk ?? 'moderate',expectedInvolvement:'advisory',requiredExperienceLevel:'experienced',
          requiredAvailability:'part_time',compensationPreference:'salary',contentRevision},submission.insertId);
        const publicationEventId = randomUUID();
        await admin.execute(`INSERT INTO business_status_events
          (public_id,business_id,submission_id,actor_account_role_id,operation_key,request_hash,previous_status,new_status,event_type,content_revision,lifecycle_revision)
          VALUES(?,?,?,?,?,?,'approved','published','publish',?,?)`,[publicationEventId,business.insertId,submission.insertId,
          owner.roleId,randomUUID(),randomBytes(32).toString('hex'),contentRevision,lifecycleRevision]);
        projection = await materializeAfterPublication(admin,business.insertId,publicationEventId);
        assert.equal(projection.digest,input.digest,'materialized projection must preserve the immutable submission-input digest');
      }
      if (state.noConsent !== true) {
        for (const targetRole of ['investor','professional']) {
          await admin.execute(`INSERT INTO participant_matching_consent_events
            (public_id,account_id,account_role_id,role_code,purpose_code,business_id,submission_id,content_revision,lifecycle_revision,disclosure_version,event_type)
          VALUES(?,?,?,'founder',?,?,?,?,?,'matching-disclosure-v1','grant')`, [randomUUID(),owner.accountId,owner.roleId,
            `business_${targetRole}`,business.insertId,submission.insertId,contentRevision,state.consentLifecycleRevision ?? lifecycleRevision]);
        }
        if (state.revoked === true) await admin.execute(`INSERT INTO participant_matching_consent_events
          (public_id,account_id,account_role_id,role_code,purpose_code,business_id,submission_id,content_revision,lifecycle_revision,disclosure_version,event_type)
          VALUES(?,?,?,'founder','business_investor',?,?,?,?,'matching-disclosure-v1','revoke')`, [randomUUID(),owner.accountId,
          owner.roleId,business.insertId,submission.insertId,contentRevision,state.consentLifecycleRevision ?? lifecycleRevision]);
      }
      return { id, internalId: business.insertId, submissionId: submission.insertId, projectionId: projection?.projectionId ?? null };
    }

    const businesses = [];
    for (let index = 1; index <= 22; index++) businesses.push(await syntheticBusiness(index, { partialSkills: index === 3, risk: index === 2 ? 'high' : 'moderate' }));
    const noFounderConsent = await syntheticBusiness(23,{noConsent:true});
    const revoked = await syntheticBusiness(24,{revoked:true});
    const unpublished = await syntheticBusiness(25,{businessStatus:'unpublished'});
    const pending = await syntheticBusiness(26,{businessStatus:'pending_review',submissionStatus:'pending_review'});
    const revisionMismatch = await syntheticBusiness(27,{contentRevision:2,projectionRevision:1});
    const lifecycleInvalidated = await syntheticBusiness(28,{lifecycleRevision:2,consentLifecycleRevision:1});
    const [investorFounderRole] = await admin.execute("INSERT INTO account_roles(account_id,role_code,enrolled_at) VALUES(?,'founder',UTC_TIMESTAMP(3))",[investor.accountId]);
    await admin.execute('INSERT INTO founder_profiles(account_role_id) VALUES(?)',[investorFounderRole.insertId]);
    const ownBusiness = await syntheticBusiness(29,{}, {...investor,roleId:investorFounderRole.insertId});

    async function participantRequest(actor,path,method='GET',body) {
      const response=await fetch(`http://127.0.0.1:${server.address().port}/api/v1${path}`,{method,
        headers:{...(actor?{Authorization:`Bearer ${actor.token}`}:{ }),...(body?{'Content-Type':'application/json'}:{})},
        ...(body?{body:JSON.stringify(body)}:{})});
      return {status:response.status,headers:response.headers,body:response.status===204?null:await response.json()};
    }
    const discoverability=await participantRequest(investor,'/me/discoverability/consents');
    assert.equal(discoverability.status,200);
    assert.equal(discoverability.body.data.consents.generalDiscovery.status,'not_granted');
    assert.equal(discoverability.body.data.consents.matchCandidate.status,'not_granted');
    assert.equal((await participantRequest(investor,'/me/discoverability/preview')).status,200);
    const generalVersion=discoverability.body.data.consents.generalDiscovery.version;
    const matchVersion=discoverability.body.data.consents.matchCandidate.version;
    const founderDiscoveryBase=`/discovery/participants?businessId=${businesses[0].id}&role=investor`;
    const initialFounderDiscovery=await participantRequest(founder,founderDiscoveryBase);
    assert.equal(initialFounderDiscovery.body.data?.status,'ready',JSON.stringify(initialFounderDiscovery.body));
    assert.equal((await participantRequest(founder,`/discovery/participants/investor/${investor.publicId}?businessId=${businesses[0].id}`)).status,404,
      'Phase 05.2 recommendation consent alone must not expose a discoverable profile');
    await participantRequest(undiscoverable,'/me/discoverability/consents','PUT',{confirm:true,purpose:'general_discovery',disclosureVersion:generalVersion});
    assert.equal((await participantRequest(founder,founderDiscoveryBase)).body.data.items.length,1);
    await participantRequest(investor,'/me/discoverability/consents','PUT',{confirm:true,purpose:'general_discovery',disclosureVersion:generalVersion});
    await participantRequest(investor,'/me/discoverability/consents','PUT',{confirm:true,purpose:'match_candidate',disclosureVersion:matchVersion});
    const listAfterGrant=await participantRequest(founder,founderDiscoveryBase);
    assert.equal(listAfterGrant.status,200);
    assert.equal(listAfterGrant.headers.get('cache-control').includes('private, no-store'),true);
    assert.deepEqual(listAfterGrant.body.data.items.map(item=>item.accountId).sort(),[investor.publicId,undiscoverable.publicId].sort());
    const publicPayload=JSON.stringify(listAfterGrant.body);
    for(const privateValue of ['availableAmount','compensationType','availabilityHoursPerWeek','proficiency','verificationStatus']) assert.equal(publicPayload.includes(privateValue),false);
    assert.equal((await participantRequest(founder,`/discovery/participants/investor/${investor.publicId}?businessId=${businesses[0].id}`)).status,200);
    assert.equal((await participantRequest(founder,`/discovery/participants/investor/${investor.publicId}?businessId=${businesses[1].id}`)).status,200,
      'the profile remains discoverable under another eligible Business owned by the same Founder');
    const matchCandidateConsent=await admin.execute("SELECT COUNT(*) AS total FROM participant_discoverability_consent_events WHERE account_role_id=? AND purpose_code='match_candidate' AND event_type='grant'",[investor.roleId]);
    assert.equal(Number(matchCandidateConsent[0][0].total),1);
    for(const target of [professional,secondInvestor]){
      await participantRequest(target,'/me/discoverability/consents','PUT',{confirm:true,purpose:'general_discovery',disclosureVersion:generalVersion});
      await participantRequest(target,'/me/discoverability/consents','PUT',{confirm:true,purpose:'match_candidate',disclosureVersion:matchVersion});
    }
    await participantRequest(matchingOnly,'/me/discoverability/consents','PUT',{confirm:true,purpose:'match_candidate',disclosureVersion:matchVersion});
    await request(founder,`/consents?businessId=${businesses[0].id}&purpose=business_investor`,'DELETE');
    const founderConsentRequired=await request(founder,`?businessId=${businesses[0].id}&role=investor`);
    assert.equal(founderConsentRequired.body.data.status,'consent_required');
    await request(founder,'/consents','PUT',{confirm:true,disclosureVersion:'matching-disclosure-v1',purpose:'business_investor',businessId:businesses[0].id});
    const founderInvestorPage=await request(founder,`?businessId=${businesses[0].id}&role=investor&limit=1`);
    assert.equal(founderInvestorPage.status,200,JSON.stringify(founderInvestorPage.body));
    assert.equal(founderInvestorPage.body.data.status,'ready');
    assert.equal(founderInvestorPage.body.data.formulaVersion,'participant-match-v1');
    assert.equal(founderInvestorPage.body.data.results.length,1);
    assert.equal(founderInvestorPage.body.data.results[0].compatibility,100);
    assert.equal(founderInvestorPage.body.data.results[0].completeness,80);
    assert.equal(founderInvestorPage.body.data.results[0].grade,'Strong');
    assert.equal(founderInvestorPage.body.data.results[0].participant.role,undefined);
    assert.deepEqual(Object.keys(founderInvestorPage.body.data.results[0].participant).sort(),['bio','displayName','headline','industries']);
    assert.equal(JSON.stringify(founderInvestorPage.body).includes('riskTolerance'),false);
    assert.equal(JSON.stringify(founderInvestorPage.body).includes('locationPreference'),false);
    assert.equal(JSON.stringify(founderInvestorPage.body).includes('weight'),false);
    assert.equal(JSON.stringify(founderInvestorPage.body).includes(undiscoverable.publicId),false,'general-discovery-only consent does not authorize ranking');
    assert.equal(JSON.stringify(founderInvestorPage.body).includes(matchingOnly.publicId),false,'match-candidate-only consent does not authorize ranking');
    assert.ok(founderInvestorPage.body.data.nextCursor);
    const founderInvestorDetail=await request(founder,`/${founderInvestorPage.body.data.results[0].publicId}?businessId=${businesses[0].id}&role=investor`);
    assert.equal(founderInvestorDetail.status,200,JSON.stringify(founderInvestorDetail.body));
    assert.equal(founderInvestorDetail.body.data.result.formulaVersion,'participant-match-v1');
    assert.deepEqual(Object.keys(founderInvestorDetail.body.data.result.participant).sort(),['bio','displayName','headline','industries']);
    assert.equal((await request(founder,`?businessId=${businesses[1].id}&role=investor&limit=1&cursor=${encodeURIComponent(founderInvestorPage.body.data.nextCursor)}`)).status,400,
      'Founder cursors are bound to the selected Business projection');
    assert.equal((await request(founder,`?businessId=${businesses[0].id}&role=professional&limit=1&cursor=${encodeURIComponent(founderInvestorPage.body.data.nextCursor)}`)).status,400,
      'Founder cursors are bound to the candidate role');
    const founderInvestorNext=await request(founder,`?businessId=${businesses[0].id}&role=investor&limit=1&cursor=${encodeURIComponent(founderInvestorPage.body.data.nextCursor)}`);
    assert.equal(founderInvestorNext.body.data.results.length,1);
    assert.notEqual(founderInvestorNext.body.data.results[0].publicId,founderInvestorPage.body.data.results[0].publicId);
    const founderProfessionalPage=await request(founder,`?businessId=${businesses[0].id}&role=professional&limit=5`);
    assert.equal(founderProfessionalPage.body.data.status,'ready');
    assert.equal(founderProfessionalPage.body.data.results.length,1);
    assert.equal(founderProfessionalPage.body.data.results[0].compatibility,100);
    assert.equal(founderProfessionalPage.body.data.results[0].completeness,100);
    assert.equal(founderProfessionalPage.body.data.results[0].grade,'Strong');
    assert.equal(founderProfessionalPage.body.data.results[0].participant.skills.length,2);
    const founderProfessionalDetail=await request(founder,`/${professional.publicId}?businessId=${businesses[0].id}&role=professional`);
    assert.equal(founderProfessionalDetail.status,200);
    assert.equal(founderProfessionalDetail.body.data.result.publicId,professional.publicId);
    assert.equal((await request(founder,`/${professional.publicId}?businessId=${businesses[1].id}&role=professional`)).status,200,
      'same Founder may select another eligible owned Business and receive its independently scoped result');
    const bookmarkBody={businessId:businesses[0].id,targetAccountId:investor.publicId,targetType:'investor'};
    const savedOne=await participantRequest(founder,'/saved-items','PUT',bookmarkBody);
    const savedAgain=await participantRequest(founder,'/saved-items','PUT',bookmarkBody);
    assert.equal(savedOne.status,200,JSON.stringify(savedOne.body));assert.equal(savedAgain.body.data.bookmarkId,savedOne.body.data.bookmarkId,'duplicate saves are idempotent');
    const savedList=await participantRequest(founder,`/saved-items?businessId=${businesses[0].id}`);
    assert.equal(savedList.body.data.items.length,1);
    assert.equal(savedList.body.data.items[0].available,true);
    assert.equal((await participantRequest(founder,`/saved-items?businessId=${businesses[1].id}`)).body.data.items.length,0,'Founder bookmark is Business-scoped');
    const otherFounder=await participant('founder');
    assert.equal((await participantRequest(otherFounder,`/saved-items?businessId=${businesses[0].id}`)).status,404,'another Founder cannot read the owner\'s Business context');
    assert.equal((await participantRequest(otherFounder,'/saved-items','PUT',bookmarkBody)).status,404);
    assert.equal((await participantRequest(otherFounder,'/saved-items/'+savedOne.body.data.bookmarkId+'?businessId='+businesses[0].id,'DELETE')).status,404,
      'another Founder cannot provide the owner\'s Business context to remove a saved row');
    assert.equal((await participantRequest(founder,`/saved-items?businessId=${businesses[0].id}`)).body.data.items.length,1,'non-owner cannot remove a bookmark');
    await participantRequest(founder,'/saved-items/'+savedOne.body.data.bookmarkId+'?businessId='+businesses[0].id,'DELETE');
    assert.equal((await participantRequest(founder,`/saved-items?businessId=${businesses[0].id}`)).body.data.items.length,0);
    const rediscoverCursor=await participantRequest(founder,founderDiscoveryBase+'&limit=1');
    assert.ok(rediscoverCursor.body.data.nextCursor);
    await participantRequest(investor,'/me/discoverability/consents?purpose=match_candidate','DELETE');
    assert.equal((await participantRequest(founder,founderDiscoveryBase+'&limit=1&cursor='+encodeURIComponent(rediscoverCursor.body.data.nextCursor))).status,400,
      'consent change invalidates cursor scope');
    assert.equal((await participantRequest(founder,`/discovery/participants/investor/${investor.publicId}?businessId=${businesses[0].id}`)).status,200,
      'match-candidate withdrawal preserves general browsing');
    await participantRequest(investor,'/me/discoverability/consents?purpose=general_discovery','DELETE');
    assert.equal((await participantRequest(founder,`/discovery/participants/investor/${investor.publicId}?businessId=${businesses[0].id}`)).status,404);
    const oldMode=process.env.NODE_ENV;process.env.NODE_ENV='production';
    const prodDiscovery=await participantRequest(founder,founderDiscoveryBase);
    assert.equal(prodDiscovery.body.data.status,'locked');
    assert.equal(prodDiscovery.body.data.reason,'ADMIN_PUBLICATION_INTEGRATION_REQUIRED');
    process.env.NODE_ENV=oldMode;

    assert.equal((await request(null,'')).status,401);
    assert.equal((await request(founder,`?businessId=${businesses[0].id}`)).status,400,'Founder ranking requires an explicit counterparty role.');
    const founderConsent = await request(founder,'/consents?businessId='+businesses[0].id);
    assert.equal(founderConsent.body.data?.purposes?.business_investor?.available,true,JSON.stringify(founderConsent.body));
    const founderGrant = await request(founder,'/consents','PUT',{confirm:true,disclosureVersion:'matching-disclosure-v1',purpose:'business_investor',businessId:businesses[0].id});
    assert.equal(founderGrant.body.data.status,'granted');
    const before = await request(investor,'');
    assert.equal(before.body.data.status,'consent_required');
    const disclosure = await request(investor,'/consents');
    assert.match(disclosure.body.data.disclosure,/ranking.*broad factor explanations/i);
    assert.match(disclosure.body.data.disclosure,/Available capital.*not used/i);
    assert.equal((await request(investor,'/consents','PUT',{confirm:true,disclosureVersion:'old-version',purpose:'profile_investor'})).status,400);
    assert.equal((await request(investor,'/consents','PUT',{confirm:true,disclosureVersion:'matching-disclosure-v1',purpose:'profile_investor'})).body.data.status,'granted');
    const investorPage = await request(investor,'?limit=5');
    assert.equal(investorPage.status,200);
    assert.match(investorPage.headers.get('cache-control'),/private, no-store/);
    assert.equal(investorPage.body.data.status,'ready');
    assert.equal(investorPage.body.data.results.length,5);
    const perfectInvestor = investorPage.body.data.results.find(item => item.publicId === businesses[0].id);
    assert.equal(perfectInvestor.compatibility,100);
    assert.equal(perfectInvestor.completeness,80);
    assert.equal(perfectInvestor.grade,'Strong');
    assert.equal('totalCount' in investorPage.body.data,false);
    assert.equal('rankingValue' in perfectInvestor,false);
    assert.equal('risk' in perfectInvestor.business,false);
    assert.equal('requiredSkills' in perfectInvestor.business,false);
    assert.equal(JSON.stringify(investorPage.body).includes('Dhaka'),true); // authorized business-teaser-v1 field only
    const investorFirst = investorPage.body.data.results.map(item=>item.publicId);
    const tamperedCursor=investorPage.body.data.nextCursor.slice(0,-1)+(investorPage.body.data.nextCursor.endsWith('a')?'b':'a');
    assert.equal((await request(investor,'?cursor='+encodeURIComponent(tamperedCursor))).status,400);
    const next = await request(investor,'?limit=5&cursor='+encodeURIComponent(investorPage.body.data.nextCursor));
    assert.equal(next.body.data.results.length,5);
    assert.equal(new Set([...investorFirst,...next.body.data.results.map(item=>item.publicId)]).size,10);
    const partial = await request(professional,'');
    assert.equal(partial.body.data.status,'consent_required');
    const proDisclosure = await request(professional,'/consents');
    assert.match(proDisclosure.body.data.disclosure,/weekly hours.*profile location.*compensation model/i);
    await request(professional,'/consents','PUT',{confirm:true,disclosureVersion:'matching-disclosure-v1',purpose:'profile_professional'});
    const professionalPage = await request(professional,'?limit=20');
    assert.equal(professionalPage.body.data.status,'ready');
    assert.equal(professionalPage.body.data.results.length,20);
    const professionalRest = await request(professional,'?limit=20&cursor='+encodeURIComponent(professionalPage.body.data.nextCursor));
    const allProfessionalResults = [...professionalPage.body.data.results,...professionalRest.body.data.results];
    const perfectProfessional = allProfessionalResults.find(item=>item.publicId===businesses[0].id);
    assert.equal(perfectProfessional.compatibility,100);
    assert.equal(perfectProfessional.completeness,100);
    const incomplete = allProfessionalResults.find(item=>item.publicId===businesses[2].id);
    assert.equal(incomplete.rankable,false);
    assert.equal(incomplete.compatibility,null);
    assert.equal(incomplete.completeness,null);
    assert.ok(incomplete.explanation.factors.some(factor=>factor.factor==='Required skills'&&factor.evidence==='partial'));
    const excludedMap = new Map([[noFounderConsent.id,'no founder consent'],[unpublished.id,'unpublished'],
      [pending.id,'pending review'],[revisionMismatch.id,'revision mismatch'],[lifecycleInvalidated.id,'lifecycle revision mismatch']]);
    for (const result of [...investorPage.body.data.results,...professionalPage.body.data.results,...professionalRest.body.data.results]) assert.equal(excludedMap.has(result.publicId),false,`ineligible fixture leaked: ${excludedMap.get(result.publicId)}`);
    assert.equal((await request(investor,'/'+ownBusiness.id)).status,404,'a viewer must not receive their own Business as an external opportunity');
    const detail = await request(investor,'/'+businesses[0].id);
    assert.equal(detail.body.data.result.compatibility,100);
    assert.ok(Array.isArray(detail.body.data.result.explanation.factors));
    assert.equal((await request(investor,'/'+revoked.id)).status,404,'Investor-purpose withdrawal must remove the result');
    assert.equal((await request(professional,'/'+revoked.id)).status,200,'Investor-purpose withdrawal must not affect Professional consent');
    assert.equal((await request(investor,'/'+randomUUID())).status,404);
    assert.equal((await request(professional,'?scoreMin=95')).status,400);
    assert.equal((await request(professional,'?industry=technology')).status,400);
    assert.equal((await request(investor,'?limit=0')).status,400);
    const oldCursor=investorPage.body.data.nextCursor;
    await request(investor,'/consents','DELETE');
    assert.equal((await request(investor,'?cursor='+encodeURIComponent(oldCursor))).body.data.status,'consent_required');
    await request(investor,'/consents','PUT',{confirm:true,disclosureVersion:'matching-disclosure-v1',purpose:'profile_investor'});
    assert.equal((await request(investor,'?cursor='+encodeURIComponent(oldCursor))).status,400);
    const professionalCursor=professionalPage.body.data.nextCursor;
    await request(founder,'/consents?businessId='+businesses[0].id+'&purpose=business_professional','DELETE');
    assert.equal((await request(professional,'/'+businesses[0].id)).status,404,'Founder-purpose withdrawal must remove the Business for Professional matching');
    assert.equal((await request(professional,'?cursor='+encodeURIComponent(professionalCursor))).status,400,'Business consent withdrawal invalidates pages');
    await request(founder,'/consents?businessId='+businesses[1].id+'&purpose=business_professional','DELETE');
    assert.equal((await request(founder,'/consents?businessId='+businesses[1].id)).body.data.purposes.business_professional.granted,false);
    const productionMode=process.env.NODE_ENV;
    process.env.NODE_ENV='production';
    const productionLocked=await request(investor,'');
    assert.equal(productionLocked.body.data.status,'locked');
    assert.equal(productionLocked.body.data.reason,'ADMIN_PUBLICATION_INTEGRATION_REQUIRED');
    const founderProductionLocked=await request(founder,`?businessId=${businesses[0].id}&role=investor`);
    assert.equal(founderProductionLocked.body.data.status,'locked');
    assert.equal(founderProductionLocked.body.data.reason,'ADMIN_PUBLICATION_INTEGRATION_REQUIRED');
    process.env.NODE_ENV=productionMode;
    const investorSaved=await participantRequest(investor,'/saved-items','PUT',{targetId:businesses[0].id,targetType:'business'});
    const investorSavedAgain=await participantRequest(investor,'/saved-items','PUT',{targetId:businesses[0].id,targetType:'business'});
    assert.equal(investorSaved.status,200,JSON.stringify(investorSaved.body));
    assert.equal(investorSavedAgain.body.data.bookmarkId,investorSaved.body.data.bookmarkId,'Investor duplicate Business saves are idempotent');
    const professionalSaved=await participantRequest(professional,'/saved-items','PUT',{targetId:businesses[1].id,targetType:'business'});
    const professionalSavedAgain=await participantRequest(professional,'/saved-items','PUT',{targetId:businesses[1].id,targetType:'business'});
    assert.equal(professionalSaved.status,200,JSON.stringify(professionalSaved.body));
    assert.equal(professionalSavedAgain.body.data.bookmarkId,professionalSaved.body.data.bookmarkId,'Professional duplicate Business saves are idempotent');
    const investorSavedList=await participantRequest(investor,'/saved-items');
    const professionalSavedList=await participantRequest(professional,'/saved-items');
    assert.equal(investorSavedList.body.data.items.length,1);
    assert.equal(investorSavedList.body.data.items[0].available,true);
    assert.equal(investorSavedList.body.data.items[0].target.id,businesses[0].id);
    assert.equal(professionalSavedList.body.data.items.length,1);
    assert.equal(professionalSavedList.body.data.items[0].target.id,businesses[1].id);
    await participantRequest(investor,'/saved-items/'+investorSaved.body.data.bookmarkId,'DELETE');
    await participantRequest(professional,'/saved-items/'+professionalSaved.body.data.bookmarkId,'DELETE');
    assert.equal((await participantRequest(investor,'/saved-items')).body.data.items.length,0);
    assert.equal((await participantRequest(professional,'/saved-items')).body.data.items.length,0);
    await assert.rejects(admin.execute('UPDATE business_matching_projections SET snapshot_sha256=? WHERE id=?',['0'.repeat(64),businesses[0].projectionId]));
    t.diagnostic('Isolated synthetic fixtures exercised Founder, Investor and Professional matching/saved-item operations; independent consent, preview, discovery/detail, role/Business-scoped bookmarks, cursor invalidation and production fail-closed behavior.');
  });

