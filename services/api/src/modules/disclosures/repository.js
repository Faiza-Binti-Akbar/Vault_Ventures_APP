const { randomUUID } = require('node:crypto');
const { ApiError } = require('../../middleware/api-error');
const { actorFor, eligibleBusiness, UUID } = require('../relationships/policy');
const { lockActiveRole } = require('../relationships/applications');
const { hasActiveBusinessRelationship } = require('../relationships/applications');
const { VERSION, audienceDigest, digest, forAudience, verifiedProjection } = require('./projection');

const FUTURE_STAGES = [
  { stage: 3, label: 'NDA Protected', available: false, reason: 'Stage 3 fields and file authorization remain locked pending approved disclosure mappings and protected-file controls.' },
  { stage: 4, label: 'Full Proposal', available: false, reason: 'Requires all Stage 3 prerequisites and separate explicit Founder confirmation; unavailable in Phase 06.3.' },
];

function fail(status, code, message) { throw new ApiError(status, code, message); }
function parse(value) { try { return typeof value === 'string' ? JSON.parse(value) : value; } catch { return null; } }

async function connectionFor(db, id, actor, lock = false) {
  if (!UUID.test(id ?? '')) fail(404, 'NOT_FOUND', 'Connection was not found.');
  const [[row]] = await db.execute(`SELECT c.id,c.public_id AS connectionId,c.business_id AS businessDbId,
      b.public_id AS businessId,b.business_name AS businessName,b.owner_account_role_id AS founderRoleId,
      c.counterparty_account_role_id AS viewerRoleId,c.counterparty_role_code AS viewerRoleCode,
      c.status AS connectionStatus,c.revision AS connectionRevision,
      founder.account_id AS founderAccountId,founder.removed_at AS founderRemoved,founderAccount.status AS founderStatus,
      viewer.account_id AS viewerAccountId,viewer.removed_at AS viewerRemoved,viewerAccount.status AS viewerStatus
    FROM participant_connections c JOIN businesses b ON b.id=c.business_id
    JOIN account_roles founder ON founder.id=c.founder_account_role_id
    JOIN accounts founderAccount ON founderAccount.id=founder.account_id
    JOIN account_roles viewer ON viewer.id=c.counterparty_account_role_id
    JOIN accounts viewerAccount ON viewerAccount.id=viewer.account_id
    WHERE c.public_id=? AND (c.founder_account_role_id=? OR c.counterparty_account_role_id=?)
    LIMIT 1${lock ? ' FOR UPDATE' : ''}`, [id, actor.roleId, actor.roleId]);
  if (!row) fail(404, 'NOT_FOUND', 'Connection was not found.');
  await lockActiveRole(db, actor);
  if (row.founderRemoved != null || row.founderStatus !== 'active' || row.viewerRemoved != null || row.viewerStatus !== 'active') {
    fail(404, 'NOT_FOUND', 'Connection was not found.');
  }
  return row;
}

async function currentBusiness(db, connection) {
  return eligibleBusiness(db, connection.businessId,
    { roleId: Number(connection.founderRoleId), accountId: Number(connection.founderAccountId) });
}

async function disclosureProjection(db, connection, business) {
  const [[row]] = await db.execute(`SELECT submission_id AS submissionId,content_revision AS contentRevision,
      projection_version AS projectionVersion,common_json AS commonJson,common_sha256 AS commonHash,
      investor_json AS investorJson,investor_sha256 AS investorHash,
      professional_json AS professionalJson,professional_sha256 AS professionalHash
    FROM business_submission_disclosure_projections WHERE business_id=? AND submission_id=?
      AND content_revision=? AND projection_version=? LIMIT 1`,
  [connection.businessDbId, business.submissionId, business.contentRevision, VERSION]);
  const safe = verifiedProjection(row, business);
  if (!safe) return null;
  const role = connection.viewerRoleCode;
  const roleProjection = role === 'investor' ? safe.investor : safe.professional;
  if (Object.keys(safe.common).length + Object.keys(roleProjection).length === 0) return null;
  const base = business.snapshot;
  const value = forAudience(base, safe, role);
  const source = { submissionId: Number(business.submissionId), contentRevision: Number(business.contentRevision),
    snapshotHash: business.snapshotHash, lifecycleRevision: Number(business.lifecycleRevision),
    publicationEventPublicId: business.eventPublicId, version: VERSION, common: safe.common, specific: roleProjection };
  return { value, source, digest: audienceDigest(source, role, safe.common, roleProjection) };
}

async function authorization(db, connection, lock = false) {
  const [[row]] = await db.execute(`SELECT id,public_id,connection_id,business_id,current_state,
      current_state AS state,revision,granted_submission_id,granted_submission_id AS sourceSubmissionId,
      granted_projection_version,granted_projection_version AS projectionVersion,
      granted_projection_sha256,granted_projection_sha256 AS projectionDigest,granted_lifecycle_revision,granted_publication_event_public_id
    FROM participant_disclosure_authorizations WHERE connection_id=? LIMIT 1${lock ? ' FOR UPDATE' : ''}`,
  [connection.id]);
  return row ?? null;
}

async function historyPage(db, authId, limit = 20, cursor) {
  if (!authId) return { items: [], nextCursor: null, limit };
  const values = [authId];
  const cursorClause = cursor === undefined ? '' : ' AND e.id < ?';
  if (cursor !== undefined) values.push(cursor);
  const [rows] = await db.execute(`SELECT e.id AS cursorId,e.public_id AS eventId,e.event_type AS type,e.from_state AS fromState,
      e.to_state AS toState,e.revision,e.projection_version AS projectionVersion,
      e.projection_sha256 AS projectionDigest,
      DATE_FORMAT(e.created_at,'%Y-%m-%dT%H:%i:%s.%fZ') AS createdAt,
      a.public_id AS actorAccountId,a.display_name AS actorDisplayName,r.role_code AS actorRole
    FROM participant_disclosure_events e JOIN account_roles r ON r.id=e.actor_account_role_id
    JOIN accounts a ON a.id=r.account_id WHERE e.authorization_id=?${cursorClause} ORDER BY e.id DESC LIMIT ?`, [...values, limit + 1]);
  const selected = rows.slice(0, limit);
  const items = selected.map(row => ({ eventId: row.eventId, type: row.type, fromState: row.fromState, toState: row.toState,
    revision: Number(row.revision), createdAt: row.createdAt,
    actor: { accountId: row.actorAccountId, role: row.actorRole, displayName: row.actorDisplayName ?? null } }));
  return { items, nextCursor: rows.length > limit ? String(selected.at(-1).cursorId) : null, limit };
}

async function stage3HistoryPage(db, authId) {
  if (!authId) return [];
  const [rows] = await db.execute(`SELECT e.public_id AS eventId,e.event_type AS type,e.revision,'participant' AS actorKind,
      DATE_FORMAT(e.created_at,'%Y-%m-%dT%H:%i:%s.%fZ') AS createdAt,
      a.public_id AS actorAccountId,a.display_name AS actorDisplayName,r.role_code AS actorRole
    FROM participant_disclosure_stage3_events e JOIN account_roles r ON r.id=e.actor_account_role_id
    JOIN accounts a ON a.id=r.account_id WHERE e.authorization_id=?
    UNION ALL
    SELECT e.public_id,e.event_type,NULL,e.actor_kind,DATE_FORMAT(e.created_at,'%Y-%m-%dT%H:%i:%s.%fZ'),
      a.public_id,a.display_name,r.role_code FROM participant_disclosure_advanced_events e
    LEFT JOIN account_roles r ON r.id=e.actor_account_role_id LEFT JOIN accounts a ON a.id=r.account_id
    WHERE e.authorization_id=? AND e.stage_number IN (3,4)
    ORDER BY createdAt DESC LIMIT 20`, [authId,authId]);
  return rows.map(row=>({eventId:row.eventId,type:row.type,fromState:null,toState:['stage3_activated','stage3_reevaluated','stage4_authorized'].includes(row.type)?'authorized':'revoked',
    revision:row.revision===null?null:Number(row.revision),createdAt:row.createdAt,
    actor:row.actorKind==='system'?{kind:'system',accountId:null,role:null,displayName:'System verification invalidation'}:
      {kind:'participant',accountId:row.actorAccountId,role:row.actorRole,displayName:row.actorDisplayName??null}}));
}

function currentEffective(connection, auth, projection, actor, eligible) {
  const permitted = process.env.NODE_ENV !== 'production' && eligible && connection.connectionStatus === 'active'
    && auth?.state === 'granted' && projection && Number(auth.sourceSubmissionId) === projection.source.submissionId
    && auth.projectionVersion === VERSION && auth.projectionDigest === projection.digest
    && Number(auth.granted_lifecycle_revision) === projection.source.lifecycleRevision
    && auth.granted_publication_event_public_id === projection.source.publicationEventPublicId;
  const founder = actor.role === 'founder' && actor.roleId === Number(connection.founderRoleId);
  const viewer = actor.role === connection.viewerRoleCode && actor.roleId === Number(connection.viewerRoleId);
  const active = connection.connectionStatus === 'active';
  const projectionAvailable = Boolean(projection) && process.env.NODE_ENV !== 'production';
  return { permitted, founder, viewer, active, projectionAvailable,
    staleGrant: auth?.state === 'granted' && Boolean(projection) &&
      (Number(auth.sourceSubmissionId) !== projection.source.submissionId || auth.projectionDigest !== projection.digest
        || Number(auth.granted_lifecycle_revision) !== projection.source.lifecycleRevision
        || auth.granted_publication_event_public_id !== projection.source.publicationEventPublicId),
    stage: permitted ? 2 : 1 };
}

async function stage3Gate(db, connection, auth, projection, eligible) {
  if (!auth || !eligible || connection.connectionStatus !== 'active' || !projection || auth.current_state !== 'granted') return { available: false, active: false };
  const [[nda]] = await db.execute(`SELECT n.current_state,n.legal_document_version_id,n.agreement_sha256,
      n.id,n.disclosure_authorization_id,n.disclosure_revision,n.source_submission_id,n.projection_sha256,n.lifecycle_revision,
      n.publication_event_public_id,viewer.verification_tier AS currentTier,
      EXISTS(SELECT 1 FROM participant_nda_acceptances x WHERE x.nda_request_id=n.id
        AND x.accepting_account_role_id=n.founder_account_role_id AND x.legal_document_version_id=n.legal_document_version_id
        AND x.agreement_sha256=n.agreement_sha256) AS founderAccepted,
      EXISTS(SELECT 1 FROM participant_nda_acceptances x WHERE x.nda_request_id=n.id
        AND x.accepting_account_role_id=n.viewer_account_role_id AND x.legal_document_version_id=n.legal_document_version_id
        AND x.agreement_sha256=n.agreement_sha256) AS viewerAccepted
    FROM participant_disclosure_authorizations a
    JOIN participant_nda_requests n ON n.id=(SELECT MAX(n2.id) FROM participant_nda_requests n2 WHERE n2.connection_id=a.connection_id)
    JOIN accounts viewer ON viewer.id=(SELECT account_id FROM account_roles WHERE id=a.viewer_account_role_id)
    WHERE a.id=? LIMIT 1`, [auth.id]);
  const provenanceMatches = nda && Number(nda.disclosure_authorization_id) === Number(auth.id)
    && Number(nda.disclosure_revision) === Number(auth.revision)
    && Number(nda.source_submission_id) === Number(projection.source.submissionId)
    && nda.projection_sha256 === projection.digest && Number(nda.lifecycle_revision) === Number(projection.source.lifecycleRevision)
    && nda.publication_event_public_id === projection.source.publicationEventPublicId;
  const bilateral = provenanceMatches && nda.current_state === 'mutually_accepted'
    && Boolean(nda.founderAccepted) && Boolean(nda.viewerAccepted);
  const tier1 = Number(nda?.currentTier) >= 1;
  const [events] = bilateral ? await db.execute(`SELECT public_id AS eventId,event_type AS eventType,revision,nda_request_id AS ndaRequestId,
      legal_document_version_id AS agreementVersionId,agreement_sha256 AS agreementSha256,disclosure_revision AS disclosureRevision,
      source_submission_id AS submissionId,projection_version AS projectionVersion,projection_sha256 AS projectionSha256,
      lifecycle_revision AS lifecycleRevision,publication_event_public_id AS publicationEventPublicId,viewer_verification_tier AS viewerTier
    FROM participant_disclosure_stage3_events WHERE authorization_id=? ORDER BY revision DESC LIMIT 1`,[auth.id]) : [[]];
  const event=events[0];
  const baseProvenance=event?.eventType==='stage3_activated' && Number(event.ndaRequestId)===Number(nda?.id)
    && Number(event.agreementVersionId)===Number(nda?.legal_document_version_id) && event.agreementSha256===nda?.agreement_sha256
    && Number(event.disclosureRevision)===Number(auth.revision) && Number(event.submissionId)===Number(projection.source.submissionId)
    && event.projectionVersion===projection.source.version && event.projectionSha256===projection.digest
    && Number(event.lifecycleRevision)===Number(projection.source.lifecycleRevision)
    && event.publicationEventPublicId===projection.source.publicationEventPublicId && Number(event.viewerTier)>=1;
  const [advancedRows] = auth ? await db.execute(`SELECT public_id AS eventId,event_type AS eventType,parent_event_public_id AS parentEventId,
      nda_request_id AS ndaRequestId,legal_document_version_id AS agreementVersionId,agreement_sha256 AS agreementSha256,
      disclosure_revision AS disclosureRevision,source_submission_id AS submissionId,projection_version AS projectionVersion,
      projection_sha256 AS projectionSha256,lifecycle_revision AS lifecycleRevision,
      publication_event_public_id AS publicationEventPublicId,viewer_verification_tier AS viewerTier
    FROM participant_disclosure_advanced_events WHERE authorization_id=? AND stage_number=3 ORDER BY id DESC LIMIT 50`,[auth.id]) : [[]];
  const advancedEvents = advancedRows;
  const advanced = advancedEvents[0] ?? null;
  const invalidated=advanced?.eventType==='stage3_verification_revoked';
  const latestValidReevaluation=advancedEvents.find(candidate=>candidate.eventType==='stage3_reevaluated'
    &&Number(candidate.ndaRequestId)===Number(nda?.id)
    &&Number(candidate.agreementVersionId)===Number(nda?.legal_document_version_id)&&candidate.agreementSha256===nda?.agreement_sha256
    &&Number(candidate.disclosureRevision)===Number(auth.revision)&&Number(candidate.submissionId)===Number(projection.source.submissionId)
    &&candidate.projectionVersion===projection.source.version&&candidate.projectionSha256===projection.digest
    &&Number(candidate.lifecycleRevision)===Number(projection.source.lifecycleRevision)
    &&candidate.publicationEventPublicId===projection.source.publicationEventPublicId&&Number(candidate.viewerTier)>=1) ?? null;
  const reevaluationSupersedesLoss=Boolean(latestValidReevaluation&&advanced?.eventType==='stage3_reevaluated'
    &&advanced.eventId===latestValidReevaluation.eventId);
  const provenanceCurrent=Boolean(reevaluationSupersedesLoss || (!advanced && baseProvenance));
  const active = process.env.NODE_ENV !== 'production' && bilateral && tier1 && provenanceCurrent;
  const latestStage3EventId=advanced?.eventId ?? event?.eventId ?? null;
  return { available: Boolean(provenanceMatches && bilateral && tier1), eligible: Boolean(provenanceMatches && bilateral), active,
    reason: !provenanceMatches ? 'The bilateral agreement no longer matches the current disclosure provenance.'
      : !bilateral ? 'Both parties must accept the same current immutable agreement version.'
      : !tier1 ? (invalidated ? 'Tier 1 verification was lost. Restore eligibility, then explicitly reevaluate Stage 3.' : 'Current Tier 1 verification for this account-role is required.')
      : advanced?.eventType==='stage3_verification_revoked' ? 'Tier 1 was restored. Explicitly reevaluate Stage 3 to restore this entitlement.'
      : !provenanceCurrent ? 'Stage 3 has not been activated for the current agreement and publication.'
      : process.env.NODE_ENV === 'production' ? 'Stage 3 remains unavailable until approved agreement and publication integrations are enabled.'
      : 'Approved Stage 3 fields and protected-file controls are not yet available.',
    evidenceEventId: reevaluationSupersedesLoss ? latestValidReevaluation.eventId : !advanced&&baseProvenance ? event.eventId : null,
    latestStage3EventId, baseEvent:event, advancedEvent:advanced, advancedEvents, nda };
}

async function stage4Gate(db, auth, stage3, nda, projection) {
  if(!auth)return {accessAvailable:false,active:false,authorized:false,canAuthorize:false,canRevoke:false,status:'locked'};
  const [[last]]=await db.execute(`SELECT public_id AS eventId,event_type AS eventType,parent_event_public_id AS parentEventId,
      nda_request_id AS ndaRequestId,legal_document_version_id AS agreementVersionId,agreement_sha256 AS agreementSha256,
      disclosure_revision AS disclosureRevision,source_submission_id AS submissionId,projection_version AS projectionVersion,
      projection_sha256 AS projectionSha256,lifecycle_revision AS lifecycleRevision,publication_event_public_id AS publicationEventPublicId
    FROM participant_disclosure_advanced_events WHERE authorization_id=? AND stage_number=4 ORDER BY id DESC LIMIT 1`,[auth.id]);
  const current=Boolean(stage3?.active&&nda&&projection)&&last?.eventType==='stage4_authorized'&&last.parentEventId===stage3.evidenceEventId
    && Number(last.ndaRequestId)===Number(nda.id)&&Number(last.agreementVersionId)===Number(nda.legal_document_version_id)
    && last.agreementSha256===nda.agreement_sha256&&Number(last.disclosureRevision)===Number(auth.revision)
    && Number(last.submissionId)===Number(projection.source.submissionId)&&last.projectionVersion===projection.source.version
    && last.projectionSha256===projection.digest&&Number(last.lifecycleRevision)===Number(projection.source.lifecycleRevision)
    &&last.publicationEventPublicId===projection.source.publicationEventPublicId;
  const accessAvailable=process.env.NODE_ENV!=='production'&&Boolean(current);
  return {accessAvailable,active:accessAvailable,authorized:Boolean(current),
    canAuthorize:process.env.NODE_ENV!=='production'&&Boolean(stage3?.active)&&!current
      &&(last?.eventType!=='stage4_authorized'||last.parentEventId!==stage3.evidenceEventId),
    canRevoke:process.env.NODE_ENV!=='production'&&Boolean(current),status:current?'authorized':last?.eventType==='stage4_revoked'?'revoked':'locked',
    reason:process.env.NODE_ENV==='production'?'Stage 4 is unavailable until approved NDA and publication integrations are enabled.'
      :last?.eventType==='stage4_revoked'?'The Founder revoked Stage 4. A new explicit authorization is required.'
      :'Stage 4 requires the owning Founder’s explicit authorization after current Stage 3 eligibility.' ,
    latestEventId:last?.eventId??null};
}

function projectStage4State(gate,founder){
  return {status:gate.status,accessAvailable:Boolean(gate.accessAvailable),authorized:Boolean(gate.authorized),
    canAuthorize:Boolean(founder&&gate.canAuthorize),canRevoke:Boolean(founder&&gate.canRevoke),
    reason:gate.reason,latestEventId:gate.latestEventId??null};
}
function projectStage4Progress(gate,founder){
  const accessAvailable=Boolean(gate.accessAvailable);
  return {available:accessAvailable,effective:accessAvailable,authorization:gate.status,
    canAuthorize:Boolean(founder&&gate.canAuthorize),reason:gate.reason};
}
function projectStage3Progress(gate,viewer){
  const active=Boolean(gate.active);
  return {available:active,effective:active,
    authorization:active?'active':gate.available?'ready':'locked',
    canReevaluate:Boolean(viewer&&gate.available&&!active&&Number(gate.nda?.currentTier)>=1&&process.env.NODE_ENV!=='production'),
    reason:gate.reason??'Stage 3 fields and protected files remain locked pending approved classification and Phase 06.5.'};
}

async function latestAdvancedEvent(db,authorizationId,stage){
  const [[row]]=await db.execute(`SELECT id,public_id AS eventId,event_type AS eventType,parent_event_public_id AS parentEventId
    FROM participant_disclosure_advanced_events WHERE authorization_id=? AND stage_number=? ORDER BY id DESC LIMIT 1`,[authorizationId,stage]);
  return row??null;
}
function validateAdvancedBody(body){
  if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).sort().join(',')!=='expectedEventId'
    ||!(body.expectedEventId===null||UUID.test(body.expectedEventId)))fail(400,'VALIDATION_FAILED','Confirm the current authorization history before continuing.');
}
async function insertAdvancedEvent(db,connection,auth,actor,stage,eventType,parentEventPublicId,reason,nda,projection,tier){
  await db.execute(`INSERT INTO participant_disclosure_advanced_events(public_id,authorization_id,connection_id,business_id,
    actor_account_role_id,actor_kind,stage_number,event_type,reason_code,parent_event_public_id,nda_request_id,
    legal_document_version_id,agreement_sha256,disclosure_revision,source_submission_id,projection_version,projection_sha256,
    lifecycle_revision,publication_event_public_id,viewer_verification_tier,created_at)
    VALUES(?,?,?,?,?,'participant',?,?,?, ?,?,?,?,?,?,?,?,?,?,?,UTC_TIMESTAMP(3))`,[randomUUID(),auth.id,connection.id,
    connection.businessDbId,actor.roleId,stage,eventType,reason,parentEventPublicId,nda.id,nda.legal_document_version_id,
    nda.agreement_sha256,auth.revision,projection.source.submissionId,projection.source.version,projection.digest,
    projection.source.lifecycleRevision,projection.source.publicationEventPublicId,tier]);
}
async function mutateAdvanced(pool,req,action){
  validateAdvancedBody(req.body);
  const c=await pool.getConnection();let connectionId;
  try{
    await c.beginTransaction();const actor=await actorFor(c,req);
    const connection=await connectionFor(c,req.params.connectionId,actor,true);connectionId=connection.connectionId;
    const founder=actor.role==='founder'&&actor.roleId===Number(connection.founderRoleId);
    const viewer=actor.role===connection.viewerRoleCode&&actor.roleId===Number(connection.viewerRoleId);
    if(!founder&&!viewer)fail(404,'NOT_FOUND','Connection was not found.');
    const auth=await authorization(c,connection,true);if(!auth||auth.current_state!=='granted')fail(409,'DISCLOSURE_NOT_CURRENT','A current Founder-approved Stage 2 grant is required.');
    const business=await currentBusiness(c,connection);const projection=business?await disclosureProjection(c,connection,business):null;
    if(!business||!projection||!await hasActiveBusinessRelationship(c,connection.businessDbId,connection.founderRoleId,connection.viewerRoleId))
      fail(409,'DISCLOSURE_NOT_CURRENT','The active Connection and current eligible publication are required.');
    const stage3=await stage3Gate(c,connection,auth,projection,true);const stage4=await stage4Gate(c,auth,stage3,stage3.nda,projection);
    if(action==='stage3-reevaluate'){
      if(!viewer)fail(404,'NOT_FOUND','Connection was not found.');
      const prior=await latestAdvancedEvent(c,auth.id,3);
      if(stage3.active){await c.commit();return{duplicate:true,disclosure:await readConnectionDisclosure(pool,req,connectionId)};}
      if(req.body.expectedEventId!==(stage3.latestStage3EventId??null))fail(409,'STALE_DISCLOSURE_EVENT','Stage 3 eligibility changed. Refresh and review again.');
      if(!stage3.available||!stage3.nda||Number(stage3.nda.currentTier)<1)fail(409,'STAGE3_NOT_ELIGIBLE',stage3.reason??'Bilateral NDA and current Tier 1 are required.');
      if(process.env.NODE_ENV==='production')fail(503,'DISCLOSURE_INTEGRATION_REQUIRED','Stage 3 reevaluation is unavailable until approved production integrations are enabled.');
      const [[tier]]=await c.execute(`SELECT a.verification_tier AS tier FROM accounts a JOIN account_roles r ON r.account_id=a.id
        WHERE r.id=? AND r.role_code=? AND r.removed_at IS NULL AND a.status='active'`,[connection.viewerRoleId,connection.viewerRoleCode]);
      if(Number(tier?.tier)<1)fail(403,'TIER_REQUIRED','Current Tier 1 verification for this account-role is required.');
      await insertAdvancedEvent(c,connection,auth,actor,3,'stage3_reevaluated',stage3.latestStage3EventId??null,
        prior?.eventType==='stage3_verification_revoked'?'explicit_eligibility_reevaluation':'post_nda_tier_reevaluation',stage3.nda,projection,Number(tier.tier));
      await c.execute('UPDATE participant_disclosure_authorizations SET stage3_ever_activated=TRUE WHERE id=?',[auth.id]);
    }else{
      if(!founder)fail(404,'NOT_FOUND','Connection was not found.');
      if(!stage3.active)fail(409,'STAGE3_NOT_ELIGIBLE','Current Stage 3 eligibility is required before Stage 4.');
      const prior=await latestAdvancedEvent(c,auth.id,4);
      if(action==='stage4-authorize'&&stage4.active){await c.commit();return{duplicate:true,disclosure:await readConnectionDisclosure(pool,req,connectionId)};}
      if(action==='stage4-revoke'&&prior?.eventType==='stage4_revoked'&&prior.parentEventId===req.body.expectedEventId){
        await c.commit();return{duplicate:true,disclosure:await readConnectionDisclosure(pool,req,connectionId)};
      }
      if(req.body.expectedEventId!==(prior?.eventId??null))fail(409,'STALE_DISCLOSURE_EVENT','Stage 4 authorization changed. Refresh and review again.');
      if(action==='stage4-authorize'){
        if(!stage4.canAuthorize)fail(409,'STAGE4_NOT_ELIGIBLE','Stage 4 cannot be authorized in the current state.');
        if(process.env.NODE_ENV==='production')fail(503,'DISCLOSURE_INTEGRATION_REQUIRED','Stage 4 authorization remains unavailable until approved production integrations are enabled.');
      }else if(action==='stage4-revoke'){
        if(!stage4.active)fail(409,'STAGE4_NOT_ACTIVE','There is no current Stage 4 authorization to revoke.');
      }
      const [[tier]]=await c.execute(`SELECT a.verification_tier AS tier FROM accounts a JOIN account_roles r ON r.account_id=a.id
        WHERE r.id=? AND r.role_code=? AND r.removed_at IS NULL AND a.status='active'`,[connection.viewerRoleId,connection.viewerRoleCode]);
      if(Number(tier?.tier)<1)fail(409,'TIER_REQUIRED','Current viewer Tier 1 verification is required.');
      await insertAdvancedEvent(c,connection,auth,actor,4,action==='stage4-authorize'?'stage4_authorized':'stage4_revoked',
        action==='stage4-authorize'?stage3.evidenceEventId:(prior?.eventId??null),
        action==='stage4-authorize'?null:'founder_revoked',stage3.nda,projection,Number(tier.tier));
    }
    await c.commit();return{duplicate:false,disclosure:await readConnectionDisclosure(pool,req,connectionId)};
  }catch(error){await c.rollback().catch(()=>{});throw error;}finally{c.release();}
}

async function readConnectionDisclosure(db, req, id) {
  const actor = await actorFor(db, req);
  const connection = await connectionFor(db, id, actor);
  const business = connection.connectionStatus === 'active' ? await currentBusiness(db, connection) : null;
  const eligible = Boolean(business);
  const projection = business ? await disclosureProjection(db, connection, business) : null;
  const auth = await authorization(db, connection);
  const access = currentEffective(connection, auth, projection, actor, eligible);
  const stage3 = await stage3Gate(db, connection, auth, projection, eligible);
  const stage4 = await stage4Gate(db,auth,stage3,stage3.nda,projection);
  const stage4State=projectStage4State(stage4,access.founder);
  const stage3Progress=projectStage3Progress(stage3,access.viewer);
  const stage4Progress=projectStage4Progress(stage4,access.founder);
  const disclosureHistory = await historyPage(db, auth?.id, 20);
  const stageHistory = await stage3HistoryPage(db,auth?.id);
  const isParty = access.founder || access.viewer;
  if (!isParty) fail(404, 'NOT_FOUND', 'Connection was not found.');
  return {
    connectionId: connection.connectionId, business: { id: connection.businessId, name: connection.businessName },
    connectionStatus: connection.connectionStatus, effectiveStage: stage4.active?4:stage3.active ? 3 : access.stage,
    stage3: { ...stage3Progress, status:stage3Progress.authorization, active:stage3Progress.effective,
      reason:stage3.reason ?? 'Stage 3 fields and protected files remain locked pending approved classification and delivery controls.',latestEventId:stage3.latestStage3EventId??null },
    stage4: stage4State,
    authorizationState: auth?.state ?? 'none', revision: Number(auth?.revision ?? 0),
    accessRequestStatus: auth?.state === 'pending' ? 'pending' : auth?.state ?? 'none',
    stage2Available: access.projectionAvailable,
    canRequest: access.viewer && access.active && eligible && access.projectionAvailable && !auth && process.env.NODE_ENV !== 'production',
    canGrant: access.founder && access.active && eligible && access.projectionAvailable
      && ['none','pending','declined','revoked','granted'].includes(auth?.state),
    canDecline: access.founder && access.active && auth?.state === 'pending',
    canRevoke: access.founder && auth?.state === 'granted',
    staleGrant: access.staleGrant,
    unavailableReason: process.env.NODE_ENV === 'production' && eligible && projection
      ? 'Stage 2 is unavailable until genuine Admin publication integration is enabled.'
      : access.active && eligible && !projection
        ? 'No approved Stage 2 audience projection exists for the current Business submission.'
        : !eligible ? 'Current published Business eligibility is required for Stage 2 access.' : null,
    preview: access.founder && projection ? { projectionVersion: VERSION, projectionDigest: projection.digest,
      sourceContentRevision: projection.source.contentRevision, fields: projection.value } : undefined,
    projection: access.viewer && access.permitted ? projection.value : undefined,
    stages: [
      { stage: 1, label: 'Teaser', available: true, effective: access.stage === 1 },
      { stage: 2, label: 'Extended Information', available: access.projectionAvailable,
        effective: access.stage === 2, authorization: auth?.state ?? 'none' },
      { stage: 3, label: 'NDA Protected', ...stage3Progress },
      { stage: 4, label: 'Full Proposal', ...stage4Progress },
    ],
    history: [...disclosureHistory.items,...stageHistory].sort((a,b)=>String(b.createdAt).localeCompare(String(a.createdAt))).slice(0,40), historyCursor: disclosureHistory.nextCursor,
  };
}

async function readBusinessDisclosure(db, req, businessId, teaser) {
  const actor = await actorFor(db, req);
  if (!['investor','professional'].includes(actor.role)) return { ...teaser, effectiveStage: 1, authorizationState: 'none',
    connectionStatus: 'none', canRequest: false, stages: [{ stage: 1, label: 'Teaser', available: true, effective: true }, ...FUTURE_STAGES] };
  const [[connection]] = await db.execute(`SELECT c.id,c.public_id AS connectionId,c.business_id AS businessDbId,
      b.public_id AS businessId,b.business_name AS businessName,b.owner_account_role_id AS founderRoleId,
      c.counterparty_account_role_id AS viewerRoleId,c.counterparty_role_code AS viewerRoleCode,c.status AS connectionStatus,
      founder.account_id AS founderAccountId,founder.removed_at AS founderRemoved,founderAccount.status AS founderStatus,
      viewer.removed_at AS viewerRemoved,viewerAccount.status AS viewerStatus
    FROM businesses b LEFT JOIN participant_connections c ON c.business_id=b.id
      AND c.counterparty_account_role_id=? AND c.counterparty_role_code=?
    LEFT JOIN account_roles founder ON founder.id=c.founder_account_role_id
    LEFT JOIN accounts founderAccount ON founderAccount.id=founder.account_id
    LEFT JOIN account_roles viewer ON viewer.id=c.counterparty_account_role_id
    LEFT JOIN accounts viewerAccount ON viewerAccount.id=viewer.account_id
    WHERE b.public_id=? LIMIT 1`, [actor.roleId, actor.role, businessId]);
  if (!connection?.connectionId) return { ...teaser, effectiveStage: 1, authorizationState: 'none',
    connectionStatus: 'none', canRequest: false, stages: [{ stage: 1, label: 'Teaser', available: true, effective: true }, ...FUTURE_STAGES] };
  if (connection.viewerRemoved != null || connection.viewerStatus !== 'active' || connection.founderRemoved != null || connection.founderStatus !== 'active') {
    return { ...teaser, effectiveStage: 1, authorizationState: 'none', connectionStatus: 'closed', canRequest: false,
      stages: [{ stage: 1, label: 'Teaser', available: true, effective: true }, ...FUTURE_STAGES] };
  }
  const business = connection.connectionStatus === 'active' ? await currentBusiness(db, connection) : null;
  const projection = business ? await disclosureProjection(db, connection, business) : null;
  const auth = await authorization(db, connection);
  const access = currentEffective(connection, auth, projection, actor, Boolean(business));
  const stage3 = await stage3Gate(db, connection, auth, projection, Boolean(business));
  const stage4 = await stage4Gate(db,auth,stage3,stage3.nda,projection);
  const stage4State=projectStage4State(stage4,false);
  const stage3Progress=projectStage3Progress(stage3,access.viewer);
  const stage4Progress=projectStage4Progress(stage4,false);
  return {
    ...teaser, ...(access.permitted ? projection.value : {}),
    disclosureStage: stage4.active?4:stage3.active ? 3 : access.stage,
    connectionId: connection.connectionId, connectionStatus: connection.connectionStatus,
    effectiveStage: stage4.active?4:stage3.active ? 3 : access.stage, authorizationState: auth?.state ?? 'none',
    stage3: { ...stage3Progress, status:stage3Progress.authorization, active:stage3Progress.effective,
      reason:stage3.reason ?? 'Stage 3 fields and protected files remain locked pending approved classification and Phase 06.5.',latestEventId:stage3.latestStage3EventId??null },
    stage4:stage4State,
    canRequest: access.viewer && access.active && Boolean(business) && Boolean(projection) && !auth && process.env.NODE_ENV !== 'production',
    staleGrant: access.staleGrant,
    unavailableReason: process.env.NODE_ENV === 'production' && business && projection
      ? 'Stage 2 is unavailable until genuine Admin publication integration is enabled.'
      : access.active && business && !projection ? 'No approved Stage 2 audience projection exists for the current Business submission.' : null,
    stages: [
      { stage: 1, label: 'Teaser', available: true, effective: access.stage === 1 },
      { stage: 2, label: 'Extended Information', available: access.projectionAvailable,
        effective: access.stage === 2, authorization: auth?.state ?? 'none' },
      { stage: 3, label: 'NDA Protected', ...stage3Progress },
      { stage: 4, label: 'Full Proposal', ...stage4Progress },
    ],
  };
}

async function getConnectionDisclosureHistory(pool, req, id) {
  const limit = Number(req.query.limit ?? 20);
  if (!Number.isInteger(limit) || limit < 1 || limit > 50) fail(400, 'VALIDATION_FAILED', 'Limit must be between 1 and 50.');
  const cursor = req.query.cursor;
  if (cursor !== undefined && (!/^[1-9]\d{0,19}$/.test(cursor) || BigInt(cursor) > 18446744073709551615n)) {
    fail(400, 'VALIDATION_FAILED', 'Invalid disclosure history cursor.');
  }
  return withReadSnapshot(pool, async db => {
    const actor = await actorFor(db, req);
    const connection = await connectionFor(db, id, actor);
    const auth = await authorization(db, connection);
    return historyPage(db, auth?.id, limit, cursor);
  });
}

function validateExpected(body, requireProjection = false) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) fail(400,'VALIDATION_FAILED','Send a JSON object.');
  const expected = requireProjection ? ['expectedRevision','projectionDigest','projectionVersion'] : ['expectedRevision'];
  if (Object.keys(body).sort().join(',') !== expected.sort().join(',')) fail(400,'VALIDATION_FAILED','Only the current revision and approved projection confirmation are accepted.');
  if (!Number.isInteger(body.expectedRevision) || body.expectedRevision < 0) fail(400,'VALIDATION_FAILED','A valid expectedRevision is required.');
  if (requireProjection && (body.projectionVersion !== VERSION || !/^[a-f0-9]{64}$/.test(body.projectionDigest ?? ''))) fail(400,'VALIDATION_FAILED','Confirm the current approved Stage 2 preview.');
}

async function insertEvent(db, auth, actor, type, from, to, revision, projection = null) {
  await db.execute(`INSERT INTO participant_disclosure_events
    (public_id,authorization_id,connection_id,business_id,actor_account_role_id,event_type,from_state,to_state,revision,
     source_submission_id,projection_version,projection_sha256,source_lifecycle_revision,source_publication_event_public_id,created_at)
    VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,UTC_TIMESTAMP(3))`, [randomUUID(),auth.id,auth.connection_id,auth.business_id,actor.roleId,type,from,to,revision,
    projection?.source.submissionId ?? auth.granted_submission_id ?? null,
    projection?.source.version ?? auth.granted_projection_version ?? null,
    projection?.digest ?? auth.granted_projection_sha256 ?? null,
    projection?.source.lifecycleRevision ?? auth.granted_lifecycle_revision ?? null,
    projection?.source.publicationEventPublicId ?? auth.granted_publication_event_public_id ?? null]);
}

async function mutate(pool, req, action) {
  const c = await pool.getConnection();
  try {
    await c.beginTransaction();
    const actor = await actorFor(c, req);
    const connection = await connectionFor(c, req.params.connectionId, actor, true);
    const founder = actor.role === 'founder' && actor.roleId === Number(connection.founderRoleId);
    const viewer = actor.role === connection.viewerRoleCode && actor.roleId === Number(connection.viewerRoleId);
    if (!founder && !viewer) fail(404,'NOT_FOUND','Connection was not found.');
    const auth = await authorization(c, connection, true);
    const now = async () => auth ?? (await (async () => {
      const [insert] = await c.execute(`INSERT INTO participant_disclosure_authorizations
        (public_id,business_id,connection_id,founder_account_role_id,viewer_account_role_id,viewer_role_code,current_state,revision,created_at,updated_at)
        VALUES(?,?,?,?,?,?,'pending',1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))`, [randomUUID(),connection.businessDbId,connection.id,connection.founderRoleId,connection.viewerRoleId,connection.viewerRoleCode]);
      return { id: insert.insertId, connection_id: connection.id, business_id: connection.businessDbId,
        current_state: 'pending', revision: 1, public_id: null, granted_submission_id: null,
        granted_projection_version: null, granted_projection_sha256: null,
        granted_lifecycle_revision: null, granted_publication_event_public_id: null };
    })());
    let current = auth;
    let result = { duplicate: false };
    if (action === 'request') {
      if (!viewer) fail(404,'NOT_FOUND','Connection was not found.');
      if (connection.connectionStatus !== 'active') fail(409,'CONNECTION_NOT_ACTIVE','Stage 2 access requires an active Connection.');
      if (process.env.NODE_ENV === 'production') fail(503,'DISCLOSURE_INTEGRATION_REQUIRED','Stage 2 requests are unavailable until genuine publication approval integration is enabled.');
      const business = await currentBusiness(c,connection);
      if (!business || !(await hasActiveBusinessRelationship(c,connection.businessDbId,connection.founderRoleId,connection.viewerRoleId))) fail(409,'DISCLOSURE_NOT_ELIGIBLE','Current Business eligibility and an active Connection are required.');
      if (!(await disclosureProjection(c,connection,business))) fail(409,'DISCLOSURE_PROJECTION_UNAVAILABLE','No approved Stage 2 audience projection exists for the current submission.');
      if (auth?.current_state === 'pending') { result.duplicate=true; }
      else if (auth) fail(409,'REQUEST_UNAVAILABLE','A request cannot be repeated after decline, grant, revocation or closure.');
      else {
        current = await now();
        await insertEvent(c,current,actor,'requested',null,'pending',1);
      }
    } else if (action === 'grant') {
      if (!founder) fail(404,'NOT_FOUND','Connection was not found.');
      if (connection.connectionStatus !== 'active') fail(409,'CONNECTION_NOT_ACTIVE','A closed Connection cannot receive Stage 2 access.');
      if (process.env.NODE_ENV === 'production') fail(503,'DISCLOSURE_INTEGRATION_REQUIRED','Stage 2 grants remain unavailable until genuine publication approval integration is enabled.');
      validateExpected(req.body,true);
      const business = await currentBusiness(c,connection);
      if (!business || !(await hasActiveBusinessRelationship(c,connection.businessDbId,connection.founderRoleId,connection.viewerRoleId))) fail(409,'DISCLOSURE_NOT_ELIGIBLE','Current Business eligibility and an active Connection are required.');
      const projection = await disclosureProjection(c,connection,business);
      if (!projection) fail(409,'DISCLOSURE_PROJECTION_UNAVAILABLE','No approved Stage 2 audience projection exists for the current submission.');
      if (req.body.expectedRevision !== Number(auth?.revision ?? 0) || req.body.projectionVersion !== VERSION || req.body.projectionDigest !== projection.digest) fail(409,'STALE_DISCLOSURE_PREVIEW','The approved information changed. Review the current preview again.');
      if (auth?.current_state === 'connection_closed') fail(409,'CONNECTION_NOT_ACTIVE','A closed Connection cannot receive Stage 2 access.');
      if (auth?.current_state === 'granted' && auth.granted_projection_sha256 === projection.digest && Number(auth.granted_submission_id) === Number(business.submissionId)
          && Number(auth.granted_lifecycle_revision) === projection.source.lifecycleRevision
          && auth.granted_publication_event_public_id === projection.source.publicationEventPublicId) {
        result.duplicate=true;
      } else {
        const from = auth?.current_state ?? null;
        if (auth?.current_state === 'pending' || ['declined','revoked','granted'].includes(auth?.current_state) || !auth) {
          const revision = Number(auth?.revision ?? 0) + 1;
          if (auth) await c.execute(`UPDATE participant_disclosure_authorizations SET current_state='granted',revision=?,
              granted_submission_id=?,granted_projection_version=?,granted_projection_sha256=?,granted_lifecycle_revision=?,
              granted_publication_event_public_id=?,updated_at=UTC_TIMESTAMP(3) WHERE id=? AND revision=?`,
          [revision,projection.source.submissionId,VERSION,projection.digest,projection.source.lifecycleRevision,
            projection.source.publicationEventPublicId,auth.id,auth.revision]);
          else {
            const [insert] = await c.execute(`INSERT INTO participant_disclosure_authorizations
              (public_id,business_id,connection_id,founder_account_role_id,viewer_account_role_id,viewer_role_code,current_state,revision,
               granted_submission_id,granted_projection_version,granted_projection_sha256,granted_lifecycle_revision,granted_publication_event_public_id,created_at,updated_at)
              VALUES(?,?,?,?,?,?,'granted',1,?,?,?,?,?,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))`,
            [randomUUID(),connection.businessDbId,connection.id,connection.founderRoleId,connection.viewerRoleId,connection.viewerRoleCode,
              projection.source.submissionId,VERSION,projection.digest,projection.source.lifecycleRevision,projection.source.publicationEventPublicId]);
            current={id:insert.insertId,connection_id:connection.id,business_id:connection.businessDbId,current_state:'granted',revision:1,
              granted_submission_id:projection.source.submissionId,granted_projection_version:VERSION,granted_projection_sha256:projection.digest,
              granted_lifecycle_revision:projection.source.lifecycleRevision,granted_publication_event_public_id:projection.source.publicationEventPublicId};
          }
          if (auth) current={...auth,current_state:'granted',revision,granted_submission_id:projection.source.submissionId,
            granted_projection_version:VERSION,granted_projection_sha256:projection.digest,
            granted_lifecycle_revision:projection.source.lifecycleRevision,granted_publication_event_public_id:projection.source.publicationEventPublicId};
          await insertEvent(c,current,actor,from==='granted'?'re_granted':'granted',from,'granted',revision,projection);
        } else fail(409,'DISCLOSURE_STATE_CONFLICT','This disclosure state cannot be granted.');
      }
    } else {
      if (!founder) fail(404,'NOT_FOUND','Connection was not found.');
      validateExpected(req.body,false);
      if (!auth) fail(409,'DISCLOSURE_STATE_CONFLICT','No pending request or grant exists.');
      if (req.body.expectedRevision !== Number(auth.revision)) fail(409,'STALE_VERSION','Disclosure state changed. Reload before continuing.');
      const target = action === 'decline' ? 'declined' : 'revoked';
      const expectedState = action === 'decline' ? 'pending' : 'granted';
      if (auth.current_state === target) result.duplicate=true;
      else if (auth.current_state !== expectedState) fail(409,'DISCLOSURE_STATE_CONFLICT','This disclosure action is unavailable in the current state.');
      else {
        const revision=Number(auth.revision)+1;
        await c.execute('UPDATE participant_disclosure_authorizations SET current_state=?,revision=?,updated_at=UTC_TIMESTAMP(3) WHERE id=? AND revision=?',[target,revision,auth.id,auth.revision]);
        current={...auth,current_state:target,revision};
        await insertEvent(c,current,actor,action==='decline'?'declined':'revoked',expectedState,target,revision);
        if(action==='revoke'){
          const [priorStage3]=await c.execute(`SELECT * FROM participant_disclosure_stage3_events WHERE authorization_id=? ORDER BY revision DESC LIMIT 1 FOR UPDATE`,[auth.id]);
          const latest=priorStage3[0];
          if(latest?.event_type==='stage3_activated'){
            const [[viewerTier]]=await c.execute(`SELECT a.verification_tier AS tier FROM account_roles r JOIN accounts a ON a.id=r.account_id WHERE r.id=?`,[connection.viewerRoleId]);
            await c.execute(`INSERT INTO participant_disclosure_stage3_events(public_id,authorization_id,connection_id,business_id,
              actor_account_role_id,event_type,revision,nda_request_id,legal_document_version_id,agreement_sha256,disclosure_revision,
              source_submission_id,projection_version,projection_sha256,lifecycle_revision,publication_event_public_id,viewer_verification_tier,created_at)
              VALUES(?,?,?,?,?,'stage3_revoked',?,?,?,?,?,?,?,?,?,?,?,UTC_TIMESTAMP(3))`,[randomUUID(),auth.id,connection.id,connection.businessDbId,
              actor.roleId,Number(latest.revision)+1,latest.nda_request_id,latest.legal_document_version_id,latest.agreement_sha256,
              latest.disclosure_revision,latest.source_submission_id,latest.projection_version,latest.projection_sha256,
              latest.lifecycle_revision,latest.publication_event_public_id,Number(viewerTier?.tier??0)]);
          }
        }
      }
    }
    await c.commit();
    return { duplicate: result.duplicate, disclosure: await readConnectionDisclosure(pool,req,connection.connectionId) };
  } catch(error) { await c.rollback().catch(()=>{}); throw error; }
  finally { c.release(); }
}

async function withReadSnapshot(pool, fn) {
  const c=await pool.getConnection();
  try { await c.beginTransaction(); const value=await fn(c); await c.commit(); return value; }
  catch(error) { await c.rollback().catch(()=>{}); throw error; }
  finally { c.release(); }
}

async function getConnectionDisclosure(pool, req, id) { return withReadSnapshot(pool,db=>readConnectionDisclosure(db,req,id)); }

async function listRequests(pool, req) {
  const actor = await actorFor(pool,req);
  if (actor.role !== 'founder') fail(403,'FORBIDDEN','Founder workspace required.');
  const businessId=req.params.businessId;
  if (!UUID.test(businessId??'')) fail(400,'VALIDATION_FAILED','Select a Business.');
  const limit=Number(req.query.limit??20);
  if(!Number.isInteger(limit)||limit<1||limit>20) fail(400,'VALIDATION_FAILED','Limit must be between 1 and 20.');
  const cursor=req.query.cursor;
  if(cursor!==undefined&&!/^\d{1,20}$/.test(cursor)) fail(400,'VALIDATION_FAILED','Invalid page cursor.');
  const state=req.query.state??'pending';
  if(!['pending','all'].includes(state)) fail(400,'VALIDATION_FAILED','State filter must be pending or all.');
  const [[owner]] = await pool.execute(`SELECT b.id FROM businesses b WHERE b.public_id=? AND b.owner_account_role_id=?`,[businessId,actor.roleId]);
  if(!owner) fail(404,'NOT_FOUND','Business not found.');
  const values=[owner.id];
  const clauses=['d.business_id=?'];
  if(state==='pending') clauses.push("d.current_state='pending'");
  if(cursor!==undefined) { clauses.push('d.id<?'); values.push(cursor); }
  const [rows]=await pool.execute(`SELECT d.id,d.public_id AS authorizationId,d.current_state AS state,d.revision,
      c.public_id AS connectionId,c.status AS connectionStatus,viewer.public_id AS viewerAccountId,
      viewer.display_name AS viewerDisplayName,r.role_code AS viewerRole,
      DATE_FORMAT(d.created_at,'%Y-%m-%dT%H:%i:%s.%fZ') AS requestedAt
    FROM participant_disclosure_authorizations d JOIN participant_connections c ON c.id=d.connection_id
    JOIN account_roles r ON r.id=d.viewer_account_role_id JOIN accounts viewer ON viewer.id=r.account_id
    WHERE ${clauses.join(' AND ')} ORDER BY d.id DESC LIMIT ?`,[...values,limit+1]);
  const items=rows.slice(0,limit).map(row=>({authorizationId:row.authorizationId,state:row.state,revision:Number(row.revision),
    connectionId:row.connectionId,connectionStatus:row.connectionStatus,viewer:{accountId:row.viewerAccountId,role:row.viewerRole,displayName:row.viewerDisplayName??null},requestedAt:row.requestedAt}));
  return {items,nextCursor:rows.length>limit?String(rows[limit-1].id):null,limit};
}

module.exports={getConnectionDisclosure,getConnectionDisclosureHistory,listRequests,mutate,readBusinessDisclosure,withReadSnapshot,
  connectionFor,currentBusiness,disclosureProjection,authorization,currentEffective,stage3Gate,stage4Gate,projectStage3Progress,projectStage4State,projectStage4Progress,mutateAdvanced};
