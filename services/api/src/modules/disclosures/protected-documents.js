'use strict';

const { randomUUID } = require('node:crypto');
const { ApiError } = require('../../middleware/api-error');
const { actorFor } = require('../relationships/policy');
const disclosure = require('./repository');

const categories = [
  { kind: 'pitch-deck', stage: 3, label: 'Pitch Deck' },
  { kind: 'business-plan', stage: 4, label: 'Business Plan' },
];
const deny = () => { throw new ApiError(404, 'NOT_FOUND', 'Protected document is unavailable.'); };

async function begin(pool, req) {
  const db = await pool.getConnection();
  try {
    await db.beginTransaction();
    const actor = await actorFor(db, req);
    const connection = await disclosure.connectionFor(db, req.params.connectionId, actor, true);
    const viewer = actor.role === connection.viewerRoleCode && actor.roleId === Number(connection.viewerRoleId);
    if (!viewer || connection.connectionStatus !== 'active') deny();
    await db.execute('SELECT id FROM businesses WHERE id=? FOR UPDATE',[connection.businessDbId]);
    const [[viewerState]] = await db.execute('SELECT status,verification_tier AS tier FROM accounts WHERE id=? FOR UPDATE',[connection.viewerAccountId]);
    if (viewerState?.status !== 'active') deny();
    const business = await disclosure.currentBusiness(db, connection);
    if (!business) deny();
    const projection = await disclosure.disclosureProjection(db, connection, business);
    const authorization = await disclosure.authorization(db, connection, true);
    const current = disclosure.currentEffective(connection, authorization, projection, actor, true);
    const stage3 = await disclosure.stage3Gate(db, connection, authorization, projection, true);
    const stage4 = await disclosure.stage4Gate(db, authorization, stage3, stage3.nda, projection);
    return { db, actor, connection, business, projection, authorization, current, stage3, stage4 };
  } catch (error) {
    await db.rollback().catch(() => {});
    db.release();
    throw error;
  }
}

function prerequisites(state) {
  if (process.env.NODE_ENV === 'production') return 'Protected document delivery is unavailable until approved production publication, verification, legal and storage integrations are enabled.';
  if (state.connection.connectionStatus !== 'active') return 'This Connection is closed.';
  if (!state.current.permitted || state.authorization?.current_state !== 'granted') return 'Founder-approved Stage 2 access is required.';
  if (!state.stage3.active) return state.stage3.reason || 'Current Stage 3 entitlement, bilateral NDA and Tier 1 verification are required.';
  return null;
}

async function exactDocuments(db, businessId, allowedKinds, requestedId) {
  const kinds = allowedKinds.filter(kind => categories.some(item => item.kind === kind));
  if (!kinds.length) return [];
  const args = [businessId, ...kinds];
  const idClause = requestedId ? ' AND d.public_id=?' : '';
  if (requestedId) args.push(requestedId);
  const [rows] = await db.execute(`SELECT d.id AS documentDbId,d.public_id AS documentId,d.kind,
      d.current_version AS documentVersion,d.current_file_id AS fileDbId,
      v.resource_revision AS resourceRevision,v.disclosure_stage AS disclosureStage,
      f.public_id AS fileId,f.storage_key AS storageKey,f.display_filename AS filename,
      f.mime_type AS mimeType,f.byte_size AS byteSize,f.sha256 AS sha256,v.created_at AS createdAt
    FROM business_evidence_documents d
    JOIN business_evidence_versions v ON v.document_id=d.id AND v.version=d.current_version AND v.file_id=d.current_file_id
    JOIN protected_files f ON f.id=d.current_file_id AND f.purpose='business_pdf'
    WHERE d.business_id=? AND d.active=TRUE AND d.kind IN (${kinds.map(() => '?').join(',')})${idClause} AND (
      (d.kind='pitch-deck' AND v.disclosure_stage='stage_3') OR
      (d.kind='business-plan' AND v.disclosure_stage='stage_4'))
    ORDER BY d.id DESC LIMIT 51`, args);
  return rows.slice(0, 50);
}

function allowed(row, state) {
  return row.kind === 'pitch-deck' && state.stage3.active
    || row.kind === 'business-plan' && state.stage4.active;
}

async function audit(db, row, state, action) {
  const nda = state.stage3.nda;
  const stageNumber = row.kind === 'pitch-deck' ? 3 : 4;
  const entitlementEventId = stageNumber === 3 ? state.stage3.evidenceEventId : state.stage4.latestEventId;
  if (!entitlementEventId || !nda || !state.authorization || !state.projection) deny();
  await db.execute(`INSERT INTO participant_protected_document_access_events
    (public_id,business_id,document_id,file_id,document_version,connection_id,authorization_id,
     actor_account_role_id,stage_number,access_action,source_submission_id,projection_version,projection_sha256,
     lifecycle_revision,publication_event_public_id,nda_request_id,legal_document_version_id,agreement_sha256,
     disclosure_revision,viewer_verification_tier,entitlement_event_public_id,delivery_outcome,created_at)
    VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,'not_confirmed',UTC_TIMESTAMP(3))`, [
    randomUUID(), state.connection.businessDbId, row.documentDbId, row.fileDbId, row.documentVersion,
    state.connection.id, state.authorization.id, state.actor.roleId, stageNumber, action,
    state.projection.source.submissionId, state.projection.source.version, state.projection.digest,
    state.projection.source.lifecycleRevision, state.projection.source.publicationEventPublicId,
    nda.id, nda.legal_document_version_id, nda.agreement_sha256, state.authorization.revision,
    Number(nda.currentTier), entitlementEventId,
  ]);
}

function metadata(row) {
  return { id: row.documentId, category: row.kind, stage: row.kind === 'pitch-deck' ? 3 : 4,
    version: Number(row.documentVersion), filename: row.filename, mimeType: row.mimeType,
    byteSize: Number(row.byteSize), uploadedAt: row.createdAt };
}

async function list(pool, req) {
  const state = await begin(pool, req);
  try {
    const reason = prerequisites(state);
    if (reason) {
      await state.db.commit();
      return { connectionId: state.connection.connectionId, documents: categories.map(item => ({
        category: item.kind, stage: item.stage, label: item.label, available: false, reason,
      })) };
    }
    const permittedKinds = ['pitch-deck', ...(state.stage4.active ? ['business-plan'] : [])];
    const rows = await exactDocuments(state.db, state.connection.businessDbId, permittedKinds);
    const visible = rows.filter(row => allowed(row, state));
    for (const row of visible) await audit(state.db, row, state, 'metadata_authorized');
    const documents = visible.map(row=>({...metadata(row),available:true}));
    for(const item of categories){
      if(item.kind==='business-plan'&&!state.stage4.active||!visible.some(row=>row.kind===item.kind))documents.push({
        category:item.kind,stage:item.stage,label:item.label,available:false,
        reason:item.kind==='business-plan'&&!state.stage4.active?state.stage4.reason:'No current published document is available.',
      });
    }
    await state.db.commit();
    return { connectionId: state.connection.connectionId, documents };
  } catch (error) { await state.db.rollback().catch(() => {}); throw error; }
  finally { state.db.release(); }
}

async function content(pool, req, loadFile) {
  const state = await begin(pool, req);
  try {
    const reason = prerequisites(state);
    if (reason) deny();
    const permittedKinds = ['pitch-deck', ...(state.stage4.active ? ['business-plan'] : [])];
    const rows = await exactDocuments(state.db, state.connection.businessDbId, permittedKinds, req.params.documentId);
    const row = rows.find(candidate => allowed(candidate, state));
    if (!row) deny();
    await audit(state.db, row, state, 'content_authorized');
    const bytes = await loadFile(row);
    await state.db.commit();
    return { bytes, filename: row.filename, mimeType: row.mimeType };
  } catch (error) { await state.db.rollback().catch(() => {}); throw error; }
  finally { state.db.release(); }
}

async function ownerHistory(db, businessId, cursor) {
  let before;
  if (cursor !== undefined) {
    if (typeof cursor !== 'string' || !/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(cursor)) throw new ApiError(400, 'VALIDATION_FAILED', 'Invalid access-history cursor.');
    const [[anchor]] = await db.execute('SELECT id FROM participant_protected_document_access_events WHERE business_id=? AND public_id=?',[businessId,cursor]);
    if (!anchor) throw new ApiError(400, 'VALIDATION_FAILED', 'Invalid access-history cursor.');
    before = Number(anchor.id);
  }
  const [rows] = await db.execute(`SELECT e.id AS cursorId,e.public_id AS eventId,e.access_action AS action,
      e.stage_number AS stage,e.document_version AS version,e.delivery_outcome AS deliveryOutcome,
      DATE_FORMAT(e.created_at,'%Y-%m-%dT%H:%i:%s.%fZ') AS createdAt,d.kind,f.display_filename AS filename,
      viewer.public_id AS viewerAccountId,viewer.display_name AS viewerDisplayName,r.role_code AS viewerRole,
      c.public_id AS connectionId
    FROM participant_protected_document_access_events e
    JOIN business_evidence_documents d ON d.id=e.document_id AND d.business_id=e.business_id
    JOIN protected_files f ON f.id=e.file_id
    JOIN account_roles r ON r.id=e.actor_account_role_id JOIN accounts viewer ON viewer.id=r.account_id
    JOIN participant_connections c ON c.id=e.connection_id AND c.business_id=e.business_id
    WHERE e.business_id=? ${before ? 'AND e.id<?' : ''} ORDER BY e.id DESC LIMIT 21`, before ? [businessId, before] : [businessId]);
  const selected = rows.slice(0, 20);
  return { items: selected.map(row => ({ id: row.eventId, action: row.action, category: row.kind,
    stage: Number(row.stage), version: Number(row.version), filename: row.filename,
    viewer: { accountId: row.viewerAccountId, displayName: row.viewerDisplayName, role: row.viewerRole },
    connectionId: row.connectionId, createdAt: row.createdAt, deliveryOutcome: row.deliveryOutcome })),
    nextCursor: rows.length > 20 ? rows[19].eventId : null };
}

module.exports = { list, content, ownerHistory, exactDocuments, categories, allowed, prerequisites, metadata };
