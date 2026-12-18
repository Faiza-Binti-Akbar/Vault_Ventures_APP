const { createHash, randomUUID } = require('node:crypto');
const { ApiError } = require('../../middleware/api-error');
const { actorFor, UUID } = require('../relationships/policy');
const { hasActiveBusinessRelationship } = require('../relationships/applications');
const { connectionFor, currentBusiness, disclosureProjection, authorization, currentEffective, withReadSnapshot } = require('../disclosures/repository');

const TEST_FIXTURE = 'SYNTHETIC NON-LEGAL TEST FIXTURE';
function fail(status, code, message) { throw new ApiError(status, code, message); }
function digest(text) { return createHash('sha256').update(text, 'utf8').digest('hex'); }
async function testFixturesEnabled(db) {
  if (process.env.NODE_ENV !== 'test' || process.env.PARTICIPANT_NDA_TEST_FIXTURES !== 'true'
      || process.env.RUN_RELATIONSHIP_DB_TEST !== 'true') return false;
  const [[schema]] = await db.execute('SELECT DATABASE() AS schemaName');
  return /^vault_relationship_qa_[a-f0-9]{12}$/.test(schema?.schemaName ?? '');
}
async function eligibleAgreement(db, id) {
  // The canonical legal-document table has no authoritative NDA approval provenance.
  // It is intentionally eligible only for clearly marked isolated test fixtures.
  if (!(await testFixturesEnabled(db))) return null;
  const values = id ? [id] : [];
  const [[row]] = await db.execute(`SELECT id,doc_type AS docType,version_label AS versionLabel,body_text AS bodyText,
      content_sha256 AS contentSha256 FROM legal_document_versions
    WHERE doc_type='nda' ${id ? 'AND id=?' : "AND version_label LIKE 'synthetic-test-%'"}
      AND effective_from<=UTC_TIMESTAMP(3) AND retired_at IS NULL
    ORDER BY effective_from DESC,id DESC LIMIT 1`, values);
  if (!row || typeof row.bodyText !== 'string' || !row.bodyText.trim() || !row.bodyText.startsWith(TEST_FIXTURE)
      || !/^[a-f0-9]{64}$/.test(row.contentSha256 ?? '') || digest(row.bodyText) !== row.contentSha256) return null;
  return row;
}
async function context(db, connectionId, req, lock = false) {
  const actor = await actorFor(db, req);
  const connection = await connectionFor(db, connectionId, actor, lock);
  const isFounder = actor.role === 'founder' && actor.roleId === Number(connection.founderRoleId);
  const isViewer = actor.role === connection.viewerRoleCode && actor.roleId === Number(connection.viewerRoleId);
  if (!isFounder && !isViewer) fail(404, 'NOT_FOUND', 'NDA request was not found.');
  const business = connection.connectionStatus === 'active' ? await currentBusiness(db, connection) : null;
  const disclosure = await authorization(db, connection, lock);
  const projection = business ? await disclosureProjection(db, connection, business) : null;
  const effective = currentEffective(connection, disclosure, projection, actor, Boolean(business));
  let disclosureEventId = null;
  if (disclosure?.current_state === 'granted' && effective.permitted) {
    const [[event]] = await db.execute(`SELECT id FROM participant_disclosure_events WHERE authorization_id=? AND revision=?
      AND event_type IN ('granted','re_granted') AND source_submission_id=? AND projection_version=?
      AND projection_sha256=? AND source_lifecycle_revision=? AND source_publication_event_public_id=? LIMIT 1`,
    [disclosure.id, disclosure.revision, projection.source.submissionId, projection.source.version, projection.digest,
      projection.source.lifecycleRevision, projection.source.publicationEventPublicId]);
    disclosureEventId = event?.id ?? null;
  }
  const allowed = Boolean(connection.connectionStatus === 'active' && business && projection && disclosure && disclosureEventId
    && await hasActiveBusinessRelationship(db, connection.businessDbId, connection.founderRoleId, connection.viewerRoleId)
    && effective.permitted
    && Number(disclosure.revision) >= 1);
  return { actor, connection, isFounder, isViewer, business, disclosure, disclosureEventId, projection, allowed };
}
async function acceptances(db, request) {
  const [rows] = await db.execute(`SELECT x.public_id AS acceptanceId,x.accepting_account_role_id AS roleId,
      ar.role_code AS role,a.public_id AS accountId,a.display_name AS displayName,
      DATE_FORMAT(x.accepted_at,'%Y-%m-%dT%H:%i:%s.%fZ') AS acceptedAt
    FROM participant_nda_acceptances x JOIN account_roles ar ON ar.id=x.accepting_account_role_id
    JOIN accounts a ON a.id=ar.account_id WHERE x.nda_request_id=? ORDER BY x.id`, [request.id]);
  const byRole = new Map(rows.map(row => [Number(row.roleId), row]));
  const party = roleId => { const row = byRole.get(Number(roleId)); return row ? { accepted: true, acceptanceId: row.acceptanceId,
    role: row.role, accountId: row.accountId, displayName: row.displayName ?? null, acceptedAt: row.acceptedAt } : { accepted: false }; };
  return { founder: party(request.founder_account_role_id), viewer: party(request.viewer_account_role_id) };
}
async function history(db, request, limit = 50, before) {
  const [rows] = await db.execute(`SELECT e.id AS cursorId,e.public_id AS eventId,e.action,e.from_state AS fromState,
      e.to_state AS toState,e.revision,
      DATE_FORMAT(e.created_at,'%Y-%m-%dT%H:%i:%s.%fZ') AS createdAt,
      a.public_id AS accountId,a.display_name AS displayName,ar.role_code AS role
    FROM participant_nda_events e JOIN account_roles ar ON ar.id=e.actor_account_role_id
    JOIN accounts a ON a.id=ar.account_id WHERE e.nda_request_id=? ${before ? 'AND e.id<?' : ''}
    ORDER BY e.id DESC LIMIT ?`, before ? [request.id, before, limit + 1] : [request.id, limit + 1]);
  const items = rows.slice(0, limit).map(({ eventId, action, fromState, toState, revision, createdAt, accountId, displayName, role }) =>
    ({ eventId, action, fromState, toState, revision: Number(revision), createdAt, actor: { accountId, displayName: displayName ?? null, role } }));
  return { items, nextCursor: rows.length > limit ? String(rows[limit - 1].cursorId) : null };
}
async function requestView(db, req, row, actions = {}) {
  const agreement = await eligibleAgreement(db, Number(row.legal_document_version_id));
  if (!agreement || agreement.contentSha256 !== row.agreement_sha256 || agreement.versionLabel !== row.agreement_version_label
      || row.agreement_content_snapshot !== agreement.bodyText || digest(row.agreement_content_snapshot) !== row.agreement_sha256) {
    fail(503, 'NDA_AGREEMENT_UNAVAILABLE', 'The referenced confidentiality agreement cannot currently be verified.');
  }
  const [parties, events, identityRows] = await Promise.all([acceptances(db, row), history(db, row), db.execute(`SELECT
      fr.role_code AS founderRole,fa.public_id AS founderAccountId,fa.display_name AS founderDisplayName,
      vr.role_code AS viewerRole,va.public_id AS viewerAccountId,va.display_name AS viewerDisplayName
    FROM account_roles fr JOIN accounts fa ON fa.id=fr.account_id
    JOIN account_roles vr ON vr.id=? JOIN accounts va ON va.id=vr.account_id WHERE fr.id=? LIMIT 1`,
  [row.viewer_account_role_id,row.founder_account_role_id])]);
  const identity = identityRows[0][0];
  if (!identity) fail(503,'NDA_IDENTITY_UNAVAILABLE','NDA party identity could not be verified.');
  const actor = await actorFor(db, req);
  const founder = actor.role === 'founder' && actor.roleId === Number(row.founder_account_role_id);
  const viewer = actor.role === row.viewer_role_code && actor.roleId === Number(row.viewer_account_role_id);
  if (!founder && !viewer) fail(404, 'NOT_FOUND', 'NDA request was not found.');
  const roleAccepted = founder ? parties.founder.accepted : parties.viewer.accepted;
  return { requestId: row.public_id, connectionId: row.connection_public_id, business: { id: row.business_public_id, name: row.business_name },
    status: row.current_state, revision: Number(row.revision), agreement: { type: agreement.docType, title: 'Confidentiality agreement',
      version: agreement.versionLabel, content: agreement.bodyText, sha256: agreement.contentSha256 },
    parties: { founder: { ...parties.founder, identity: { accountId: identity.founderAccountId,
      displayName: identity.founderDisplayName ?? null, role: identity.founderRole } },
      viewer: { ...parties.viewer, identity: { accountId: identity.viewerAccountId,
        displayName: identity.viewerDisplayName ?? null, role: identity.viewerRole } } },
    canAccept: actions.canAccept === true && row.current_state === 'pending' && !roleAccepted,
    canDecline: actions.canDecline === true && row.current_state === 'pending', canInitiate: false,
    history: events.items, historyCursor: events.nextCursor };
}
async function latestRequest(db, connectionId, lock = false) {
  const [[row]] = await db.execute(`SELECT n.*,c.public_id AS connection_public_id,b.public_id AS business_public_id,
      b.business_name FROM participant_nda_requests n JOIN participant_connections c ON c.id=n.connection_id
      JOIN businesses b ON b.id=n.business_id WHERE n.connection_id=? ORDER BY n.id DESC LIMIT 1${lock?' FOR UPDATE':''}`, [connectionId]);
  return row ?? null;
}
function provenanceCurrent(ctx, row) {
  return Boolean(ctx.allowed && ctx.connection.connectionStatus==='active'
    && Number(ctx.disclosure.id)===Number(row.disclosure_authorization_id)
    && Number(ctx.disclosure.revision)===Number(row.disclosure_revision)
    && Number(ctx.projection?.source.submissionId)===Number(row.source_submission_id)
    && ctx.projection?.digest===row.projection_sha256
    && Number(ctx.projection?.source.lifecycleRevision)===Number(row.lifecycle_revision)
    && ctx.projection?.source.publicationEventPublicId===row.publication_event_public_id);
}
async function listConnectionRequests(db, connectionId, limit = 20, before) {
  const [rows] = await db.execute(`SELECT n.id AS cursorId,n.public_id AS requestId,n.current_state AS status,n.revision,
      n.agreement_version_label AS agreementVersion,
      DATE_FORMAT(n.created_at,'%Y-%m-%dT%H:%i:%s.%fZ') AS createdAt
    FROM participant_nda_requests n WHERE n.connection_id=? ${before ? 'AND n.id<?' : ''}
    ORDER BY n.id DESC LIMIT ?`, before ? [connectionId,before,limit+1] : [connectionId,limit+1]);
  return { items: rows.slice(0,limit).map(({requestId,status,revision,agreementVersion,createdAt})=>
    ({requestId,status,revision:Number(revision),agreementVersion,createdAt})),
    nextCursor: rows.length>limit?String(rows[limit-1].cursorId):null,limit };
}
async function readConnectionNda(pool, req, id) {
  if (!UUID.test(id ?? '')) fail(404, 'NOT_FOUND', 'Connection was not found.');
  return withReadSnapshot(pool, async db => {
    const ctx = await context(db, id, req);
    const row = await latestRequest(db, ctx.connection.id);
    const agreement = await eligibleAgreement(db);
    const ownerCanStart = ctx.isFounder && ctx.allowed && Boolean(agreement) && process.env.NODE_ENV !== 'production';
    return { connectionId: ctx.connection.connectionId, business: { id: ctx.connection.businessId, name: ctx.connection.businessName },
      connectionStatus: ctx.connection.connectionStatus, effectiveStage: currentEffective(ctx.connection, ctx.disclosure,
        ctx.projection, ctx.actor, Boolean(ctx.business)).stage,
      stage2Authorized: ctx.allowed, available: Boolean(agreement),
      unavailableReason: !agreement ? 'Confidentiality agreement is not available yet.' : !ctx.allowed
        ? 'An active Connection, current Stage 2 authorization and eligible Business publication are required.' : null,
      canInitiate: ownerCanStart && (!row || row.current_state === 'declined'),
      currentRequest: row ? await requestView(db, req, row, { canAccept: provenanceCurrent(ctx,row) && process.env.NODE_ENV !== 'production', canDecline: true }) : null,
      requests: await listConnectionRequests(db,ctx.connection.id),
      history: row ? (await history(db, row)).items : [] };
  });
}
async function getConnectionRequests(pool, req) {
  const limit=Number(req.query.limit??20); const cursor=req.query.cursor;
  if(!Number.isInteger(limit)||limit<1||limit>50) fail(400,'VALIDATION_FAILED','Limit must be between 1 and 50.');
  if(cursor!==undefined&&(!/^[1-9]\d{0,19}$/.test(cursor)||BigInt(cursor)>18446744073709551615n)) fail(400,'VALIDATION_FAILED','Invalid NDA request cursor.');
  return withReadSnapshot(pool,async db=>{
    const ctx=await context(db,req.params.connectionId,req);
    return listConnectionRequests(db,ctx.connection.id,limit,cursor);
  });
}
function expected(body, needsAgreement = false) {
  const fields = needsAgreement ? 'expectedAgreementDigest,expectedRevision,expectedVersion' : 'expectedRevision';
  if (!body || typeof body !== 'object' || Array.isArray(body) || Object.keys(body).sort().join(',') !== fields) fail(400, 'VALIDATION_FAILED', 'Only the current request revision and agreement confirmation are accepted.');
  if (!Number.isInteger(body.expectedRevision) || body.expectedRevision < 1) fail(400, 'VALIDATION_FAILED', 'A valid request revision is required.');
  if (needsAgreement && (typeof body.expectedVersion !== 'string' || !/^[a-f0-9]{64}$/.test(body.expectedAgreementDigest ?? ''))) fail(400, 'VALIDATION_FAILED', 'Confirm the displayed agreement version and digest.');
}
async function insertEvent(db, row, actorRoleId, action, from, to, revision) {
  await db.execute(`INSERT INTO participant_nda_events(public_id,nda_request_id,actor_account_role_id,action,from_state,to_state,
      revision,legal_document_version_id,agreement_sha256,disclosure_revision,source_submission_id,projection_sha256,
      lifecycle_revision,publication_event_public_id,created_at)
    VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,UTC_TIMESTAMP(3))`, [randomUUID(), row.id, actorRoleId, action, from, to, revision,
    row.legal_document_version_id, row.agreement_sha256, row.disclosure_revision, row.source_submission_id,
    row.projection_sha256, row.lifecycle_revision, row.publication_event_public_id]);
}
async function initiate(pool, req) {
  const conn = await pool.getConnection();
  let lockedConnectionId;
  try {
    await conn.beginTransaction();
    const actor = await actorFor(conn, req);
    const ctx = await context(conn, req.params.connectionId, req, true);
    lockedConnectionId=ctx.connection.id;
    if (!ctx.isFounder) fail(404, 'NOT_FOUND', 'Connection was not found.');
    if (!ctx.allowed || ctx.connection.connectionStatus !== 'active') fail(409, 'NDA_NOT_ELIGIBLE', 'A current active Connection and Stage 2 authorization are required.');
    const agreement = await eligibleAgreement(conn);
    if (!agreement || process.env.NODE_ENV === 'production') fail(503, 'NDA_AGREEMENT_UNAVAILABLE', 'Confidentiality agreement is not available yet.');
    const previous = await latestRequest(conn, ctx.connection.id,true);
    if (previous?.current_state === 'pending') { await conn.commit(); return { duplicate: true, request: await requestView(pool, req, previous, { canAccept: true, canDecline: true }) }; }
    if (previous?.current_state === 'mutually_accepted') fail(409, 'NDA_ALREADY_ACCEPTED', 'A mutually accepted agreement cannot be replaced under the current policy.');
    const [insert] = await conn.execute(`INSERT INTO participant_nda_requests(public_id,connection_id,business_id,founder_account_role_id,
      viewer_account_role_id,viewer_role_code,legal_document_version_id,agreement_version_label,agreement_sha256,agreement_content_snapshot,
      disclosure_authorization_id,disclosure_event_id,disclosure_revision,source_submission_id,projection_version,projection_sha256,lifecycle_revision,
      publication_event_public_id,current_state,revision,created_at,updated_at)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,'pending',1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))`, [randomUUID(), ctx.connection.id,
      ctx.connection.businessDbId, ctx.connection.founderRoleId, ctx.connection.viewerRoleId, ctx.connection.viewerRoleCode,
      agreement.id, agreement.versionLabel, agreement.contentSha256, agreement.bodyText, ctx.disclosure.id, ctx.disclosureEventId, ctx.disclosure.revision,
      ctx.projection.source.submissionId, ctx.projection.source.version, ctx.projection.digest,
      ctx.projection.source.lifecycleRevision, ctx.projection.source.publicationEventPublicId]);
    const [[row]] = await conn.execute('SELECT * FROM participant_nda_requests WHERE id=?', [insert.insertId]);
    await insertEvent(conn, row, actor.roleId, 'request_created', null, 'pending', 1);
    await conn.commit();
    const loaded = await latestRequest(pool, ctx.connection.id);
    return { duplicate: false, request: await requestView(pool, req, loaded, { canAccept: true, canDecline: true }) };
  } catch (error) {
    await conn.rollback().catch(() => {});
    if(error?.code==='ER_DUP_ENTRY'&&lockedConnectionId){
      const existing=await latestRequest(pool,lockedConnectionId);
      if(existing?.current_state==='pending')return{duplicate:true,request:await requestView(pool,req,existing,{canAccept:true,canDecline:true})};
      fail(409,'NDA_REQUEST_CONFLICT','An eligible NDA request already exists. Refresh its status.');
    }
    throw error;
  }
  finally { conn.release(); }
}
async function mutate(pool, req, action) {
  if (action === 'accept') expected(req.body, true); else expected(req.body);
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const actor = await actorFor(conn, req);
    const [[identity]] = await conn.execute(`SELECT c.public_id AS connectionId FROM participant_nda_requests n
      JOIN participant_connections c ON c.id=n.connection_id WHERE n.public_id=?`, [req.params.requestId]);
    if (!identity) fail(404, 'NOT_FOUND', 'NDA request was not found.');
    const ctx = await context(conn, req.params.connectionId ?? identity.connectionId, req, true);
    const [[row]] = await conn.execute(`SELECT n.* FROM participant_nda_requests n WHERE n.public_id=? AND n.connection_id=? FOR UPDATE`, [req.params.requestId, ctx.connection.id]);
    if (!row) fail(404, 'NOT_FOUND', 'NDA request was not found.');
    const founder = ctx.isFounder && actor.roleId === Number(row.founder_account_role_id);
    const viewer = ctx.isViewer && actor.roleId === Number(row.viewer_account_role_id);
    if (!founder && !viewer) fail(404, 'NOT_FOUND', 'NDA request was not found.');
    if (action === 'accept') {
      const prior = await conn.execute('SELECT id,accepted_at,legal_document_version_id,agreement_sha256 FROM participant_nda_acceptances WHERE nda_request_id=? AND accepting_account_role_id=?', [row.id, actor.roleId]);
      if (prior[0].length) {
        if (prior[0][0].legal_document_version_id !== row.legal_document_version_id || prior[0][0].agreement_sha256 !== row.agreement_sha256) fail(409, 'NDA_EVIDENCE_CONFLICT', 'Existing acceptance evidence does not match this request.');
        await conn.commit(); return { duplicate: true, request: await requestView(pool, req, await latestRequest(pool, ctx.connection.id), { canAccept: false, canDecline: true }) };
      }
      const agreement = await eligibleAgreement(conn, Number(row.legal_document_version_id));
      if (!agreement || agreement.versionLabel !== req.body.expectedVersion || agreement.contentSha256 !== req.body.expectedAgreementDigest
          || row.agreement_sha256 !== agreement.contentSha256) fail(409, 'NDA_AGREEMENT_CHANGED', 'Review the current immutable agreement before accepting.');
      if (row.current_state !== 'pending' || Number(row.revision) !== req.body.expectedRevision) fail(409, 'STALE_VERSION', 'NDA request changed. Reload before continuing.');
      if (ctx.connection.connectionStatus !== 'active' || !ctx.allowed || Number(ctx.disclosure.id) !== Number(row.disclosure_authorization_id)
          || Number(ctx.disclosure.revision) !== Number(row.disclosure_revision)
          || Number(ctx.projection.source.submissionId) !== Number(row.source_submission_id)
          || ctx.projection.digest !== row.projection_sha256 || Number(ctx.projection.source.lifecycleRevision) !== Number(row.lifecycle_revision)
          || ctx.projection.source.publicationEventPublicId !== row.publication_event_public_id) fail(409, 'NDA_PROVENANCE_STALE', 'Current Connection, publication or Stage 2 authorization no longer matches this request.');
      if (process.env.NODE_ENV === 'production') fail(503, 'NDA_AGREEMENT_UNAVAILABLE', 'NDA acceptance is unavailable until the approved agreement and publication integrations are enabled.');
      await conn.execute(`INSERT INTO participant_nda_acceptances(public_id,nda_request_id,accepting_account_role_id,legal_document_version_id,agreement_sha256,request_revision,accepted_at)
        VALUES(?,?,?,?,?,?,UTC_TIMESTAMP(3))`, [randomUUID(), row.id, actor.roleId, row.legal_document_version_id, row.agreement_sha256, row.revision]);
      const [accepted] = await conn.execute('SELECT id FROM participant_nda_acceptances WHERE nda_request_id=?', [row.id]);
      let revision = Number(row.revision) + 1; const state = accepted.length === 2 ? 'mutually_accepted' : 'pending';
      const actionName = founder ? 'founder_accepted' : 'viewer_accepted';
      await conn.execute('UPDATE participant_nda_requests SET current_state=?,revision=?,updated_at=UTC_TIMESTAMP(3) WHERE id=? AND revision=?', [state, revision, row.id, row.revision]);
      await insertEvent(conn, row, actor.roleId, actionName, 'pending', state, revision);
      if (state === 'mutually_accepted') {
        revision += 1;
        await conn.execute('UPDATE participant_nda_requests SET revision=?,updated_at=UTC_TIMESTAMP(3) WHERE id=? AND revision=?', [revision, row.id, revision - 1]);
        await insertEvent(conn, row, actor.roleId, 'bilateral_accepted', 'pending', 'mutually_accepted', revision);
        const [[viewerTier]] = await conn.execute(`SELECT a.verification_tier AS tier FROM account_roles r
          JOIN accounts a ON a.id=r.account_id WHERE r.id=? AND r.role_code=? AND r.removed_at IS NULL AND a.status='active'`,
        [ctx.connection.viewerRoleId,ctx.connection.viewerRoleCode]);
        if (Number(viewerTier?.tier) >= 1 && ctx.allowed && process.env.NODE_ENV !== 'production') {
          const [[existing]] = await conn.execute('SELECT id FROM participant_disclosure_stage3_events WHERE authorization_id=? LIMIT 1 FOR UPDATE',[ctx.disclosure.id]);
          if (!existing) {
            await conn.execute(`INSERT INTO participant_disclosure_stage3_events(public_id,authorization_id,connection_id,business_id,
              actor_account_role_id,event_type,revision,nda_request_id,legal_document_version_id,agreement_sha256,disclosure_revision,
              source_submission_id,projection_version,projection_sha256,lifecycle_revision,publication_event_public_id,viewer_verification_tier,created_at)
              VALUES(?,?,?,?,?,'stage3_activated',1,?,?,?,?,?,?,?,?,?,?,UTC_TIMESTAMP(3))`, [randomUUID(),ctx.disclosure.id,
              ctx.connection.id,ctx.connection.businessDbId,actor.roleId,row.id,row.legal_document_version_id,row.agreement_sha256,
              ctx.disclosure.revision,row.source_submission_id,row.projection_version,row.projection_sha256,row.lifecycle_revision,
              row.publication_event_public_id,Number(viewerTier.tier)]);
            await conn.execute('UPDATE participant_disclosure_authorizations SET stage3_ever_activated=TRUE WHERE id=?',[ctx.disclosure.id]);
          }
        }
      }
    } else {
      if (row.current_state === 'declined' && Number(row.revision) === req.body.expectedRevision) { await conn.commit(); return { duplicate: true, request: await requestView(pool, req, row, {}) }; }
      if (row.current_state !== 'pending' || Number(row.revision) !== req.body.expectedRevision) fail(409, 'STALE_VERSION', 'Only the current pending request can be declined.');
      const revision = Number(row.revision) + 1;
      await conn.execute("UPDATE participant_nda_requests SET current_state='declined',revision=?,updated_at=UTC_TIMESTAMP(3) WHERE id=? AND revision=?", [revision, row.id, row.revision]);
      await insertEvent(conn, row, actor.roleId, 'declined', 'pending', 'declined', revision);
    }
    await conn.commit();
    return { duplicate: false, request: await requestView(pool, req, await latestRequest(pool, ctx.connection.id), {}) };
  } catch (error) { await conn.rollback().catch(() => {}); if (error?.code === 'ER_DUP_ENTRY') fail(409, 'NDA_ACCEPTANCE_CONFLICT', 'This party has already acted on the request. Refresh its status.'); throw error; }
  finally { conn.release(); }
}
async function getRequest(pool, req) {
  const [rows] = await pool.execute(`SELECT n.*,c.public_id AS connection_public_id,b.public_id AS business_public_id,b.business_name
    FROM participant_nda_requests n JOIN participant_connections c ON c.id=n.connection_id JOIN businesses b ON b.id=n.business_id
    WHERE n.public_id=? LIMIT 1`, [req.params.requestId]);
  if (!rows.length) fail(404, 'NOT_FOUND', 'NDA request was not found.');
  return withReadSnapshot(pool, async db => {
    const ctx = await context(db, rows[0].connection_public_id, req);
    const canAccept = provenanceCurrent(ctx,rows[0]) && process.env.NODE_ENV !== 'production';
    return requestView(db, req, rows[0], { canAccept, canDecline: true });
  });
}
async function getHistory(pool, req) {
  const limit = Number(req.query.limit ?? 20); const cursor = req.query.cursor;
  if (!Number.isInteger(limit) || limit < 1 || limit > 50) fail(400, 'VALIDATION_FAILED', 'Limit must be between 1 and 50.');
  if (cursor !== undefined && (!/^[1-9]\d{0,19}$/.test(cursor) || BigInt(cursor) > 18446744073709551615n)) fail(400, 'VALIDATION_FAILED', 'Invalid NDA history cursor.');
  const [rows] = await pool.execute(`SELECT n.*,c.public_id AS connection_public_id,b.public_id AS business_public_id,b.business_name
    FROM participant_nda_requests n JOIN participant_connections c ON c.id=n.connection_id JOIN businesses b ON b.id=n.business_id
    WHERE n.public_id=? LIMIT 1`, [req.params.requestId]);
  if (!rows.length) fail(404, 'NOT_FOUND', 'NDA request was not found.');
  return withReadSnapshot(pool, async db => {
    const actor = await actorFor(db, req); const row = rows[0];
    if (!((actor.role === 'founder' && actor.roleId === Number(row.founder_account_role_id))
      || (actor.role === row.viewer_role_code && actor.roleId === Number(row.viewer_account_role_id)))) fail(404, 'NOT_FOUND', 'NDA request was not found.');
    const page = await history(db, row, limit, cursor);
    return { ...page, limit };
  });
}
module.exports = { readConnectionNda, getConnectionRequests, initiate, mutate, getRequest, getHistory, eligibleAgreement };
