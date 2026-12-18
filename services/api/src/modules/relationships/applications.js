const { randomUUID } = require('node:crypto');
const { ApiError } = require('../../middleware/api-error');
const { actorFor, eligibleBusiness, roleContext, UUID, invalid } = require('./policy');
const { pageArgs } = require('./repository');

async function lockActiveRole(db, actor) {
  const [[account]] = await db.execute('SELECT active_role_id FROM accounts WHERE id=? AND status=\'active\' FOR UPDATE', [actor.accountId]);
  if (!account || Number(account.active_role_id) !== actor.roleId) throw new ApiError(409, 'ACTIVE_ROLE_CHANGED', 'Refresh the active workspace before changing this relationship.');
  await db.execute('SELECT id FROM account_roles WHERE id=? AND removed_at IS NULL FOR UPDATE', [actor.roleId]);
}

async function applicationSummary(db, row, actor, includeApplicant = false) {
  const [[business]] = await db.execute('SELECT public_id AS businessId,business_name AS businessName FROM businesses WHERE id=?', [row.business_id]);
  const [skills] = await db.execute(`SELECT e.value_code AS code,e.label FROM participant_application_skills x
    JOIN reference_list_entries e ON e.id=x.skill_entry_id WHERE x.application_id=? ORDER BY e.sort_order,e.label`, [row.id]);
  const result = { applicationId: row.public_id, business: business ? { id: business.businessId, name: business.businessName } : null,
    interestedRole: row.interested_role, applicationNote: row.application_note, status: row.status,
    submittedAt: row.submitted_at, updatedAt: row.updated_at, relevantSkills: skills };
  if (includeApplicant) {
    const [[profile]] = await db.execute(`SELECT a.public_id AS accountId,a.display_name AS displayName,p.professional_title AS headline
      FROM account_roles r JOIN accounts a ON a.id=r.account_id JOIN professional_profiles p ON p.account_role_id=r.id
      WHERE r.id=? AND r.role_code='professional' AND r.removed_at IS NULL AND a.status='active'`, [row.applicant_account_role_id]);
    result.applicant = profile ? { accountId: profile.accountId, role: 'professional', displayName: profile.displayName ?? null,
      headline: profile.headline ?? null, relevantSkills: skills } : null;
  }
  return result;
}

async function scopedApplication(db, id, actor, lock = false) {
  const [[row]] = await db.execute(`SELECT x.* FROM participant_applications x
    WHERE x.public_id=? AND (x.applicant_account_role_id=? OR x.founder_account_role_id=?) LIMIT 1${lock ? ' FOR UPDATE' : ''}`,
  [id, actor.roleId, actor.roleId]);
  if (!row) throw new ApiError(404, 'NOT_FOUND', 'Application was not found.');
  return row;
}

async function submitApplication(pool, req) {
  const body = req.body;
  if (!body || typeof body !== 'object' || Array.isArray(body) || Object.keys(body).sort().join(',') !== 'applicationNote,businessId,interestedRole') invalid('application', 'Provide a Business, interested role and application note.');
  if (!UUID.test(body.businessId ?? '')) invalid('businessId', 'Select an eligible published Business.');
  if (typeof body.interestedRole !== 'string' || !body.interestedRole.trim()) invalid('interestedRole', 'Describe the role you are interested in.');
  if (typeof body.applicationNote !== 'string' || !body.applicationNote.trim()) invalid('applicationNote', 'Add a short application note.');
  const c = await pool.getConnection();
  try {
    await c.beginTransaction();
    const actor = await actorFor(c, req);
    await lockActiveRole(c, actor);
    if (actor.role !== 'professional') throw new ApiError(403, 'FORBIDDEN', 'Applications can be submitted from a Skilled Professional workspace.');
    const business = await eligibleBusiness(c, body.businessId);
    if (!business || Number(business.founderAccountId) === actor.accountId) throw new ApiError(404, 'NOT_FOUND', 'Eligible Business was not found.');
    const [[profile]] = await c.execute(`SELECT id FROM professional_profiles WHERE account_role_id=?`, [actor.roleId]);
    if (!profile) throw new ApiError(403, 'FORBIDDEN', 'Professional profile is unavailable.');
    const [insert] = await c.execute(`INSERT INTO participant_applications(public_id,business_id,founder_account_role_id,applicant_account_role_id,interested_role,application_note,status)
      VALUES(?,?,?,?,?,?,'applied')`, [randomUUID(), business.id, business.founderRoleId, actor.roleId, body.interestedRole.trim(), body.applicationNote.trim()]);
    await c.execute(`INSERT INTO participant_application_events(public_id,application_id,actor_account_role_id,from_status,to_status,revision)
      VALUES(?,?,?,NULL,'applied',1)`, [randomUUID(), insert.insertId, actor.roleId]);
    const [skills] = await c.execute(`SELECT ps.skill_entry_id FROM professional_skills ps
      JOIN business_required_skills req ON req.skill_entry_id=ps.skill_entry_id AND req.business_id=?
      JOIN reference_list_entries e ON e.id=ps.skill_entry_id AND e.list_code='skill' AND e.is_active=1
      WHERE ps.professional_profile_id=? ORDER BY e.sort_order,e.label`, [business.id, profile.id]);
    for (const item of skills) await c.execute('INSERT INTO participant_application_skills(application_id,skill_entry_id) VALUES(?,?)', [insert.insertId, item.skill_entry_id]);
    const [[row]] = await c.execute('SELECT * FROM participant_applications WHERE id=?', [insert.insertId]);
    await c.commit();
    return { item: await applicationSummary(pool, row, actor), duplicate: false };
  } catch (error) {
    await c.rollback().catch(() => {});
    if (error?.code === 'ER_DUP_ENTRY') throw new ApiError(409, 'APPLICATION_EXISTS', 'An application already exists for this Business. Resubmission is unavailable.');
    throw error;
  } finally { c.release(); }
}

async function listApplications(db, req) {
  const actor = await actorFor(db, req);
  const args = pageArgs(req.query, ['businessId', 'cursor', 'limit']);
  let businessId;
  if (actor.role === 'founder') {
    if (!UUID.test(req.query.businessId ?? '')) invalid('businessId', 'Choose an owned Business.');
    const [[business]] = await db.execute('SELECT id FROM businesses WHERE public_id=? AND owner_account_role_id=?', [req.query.businessId, actor.roleId]);
    if (!business) throw new ApiError(404, 'NOT_FOUND', 'Business was not found.');
    businessId = Number(business.id);
  } else {
    if (actor.role !== 'professional') throw new ApiError(403, 'FORBIDDEN', 'Applications are unavailable for this workspace.');
    if (req.query.businessId) invalid('businessId', 'Business filters are not available in this workspace.');
  }
  let cursorId;
  if (args.cursor) {
    const [[cursor]] = await db.execute(`SELECT id FROM participant_applications WHERE public_id=? AND ${actor.role === 'founder' ? 'business_id=? AND founder_account_role_id=?' : 'applicant_account_role_id=?'}`,
      actor.role === 'founder' ? [args.cursor, businessId, actor.roleId] : [args.cursor, actor.roleId]);
    if (!cursor) throw new ApiError(404, 'NOT_FOUND', 'Application page cursor was not found.');
    cursorId = Number(cursor.id);
  }
  const clauses = actor.role === 'founder' ? ['business_id=?', 'founder_account_role_id=?'] : ['applicant_account_role_id=?'];
  const params = actor.role === 'founder' ? [businessId, actor.roleId] : [actor.roleId];
  if (cursorId) { clauses.push('id<?'); params.push(cursorId); }
  const [rows] = await db.execute(`SELECT x.*,b.public_id AS businessPublicId,b.business_name AS businessName,
      a.public_id AS applicantPublicId,a.display_name AS applicantName,p.professional_title AS applicantHeadline
    FROM participant_applications x JOIN businesses b ON b.id=x.business_id
    LEFT JOIN account_roles ar ON ar.id=x.applicant_account_role_id
    LEFT JOIN accounts a ON a.id=ar.account_id AND a.status='active' AND ar.removed_at IS NULL
    LEFT JOIN professional_profiles p ON p.account_role_id=ar.id
    WHERE ${clauses.map(clause => clause.replace(/\bid\b/g, 'x.id').replace(/\bstatus\b/g, 'x.status').replace(/\bbusiness_id\b/g, 'x.business_id').replace(/\bfounder_account_role_id\b/g, 'x.founder_account_role_id').replace(/\bapplicant_account_role_id\b/g, 'x.applicant_account_role_id')).join(' AND ')}
    ORDER BY x.id DESC LIMIT ?`, [...params, args.limit + 1]);
  const selected = rows.slice(0, args.limit);
  const skillMap = new Map();
  if (actor.role === 'professional' && selected.length) {
    const marks = selected.map(() => '?').join(',');
    const [skillRows] = await db.execute(`SELECT x.application_id AS applicationId,e.value_code AS code,e.label
      FROM participant_application_skills x JOIN reference_list_entries e ON e.id=x.skill_entry_id
      WHERE x.application_id IN (${marks}) ORDER BY e.sort_order,e.label`, selected.map(row => row.id));
    for (const skill of skillRows) {
      const items = skillMap.get(Number(skill.applicationId)) ?? [];
      items.push({ code: skill.code, label: skill.label }); skillMap.set(Number(skill.applicationId), items);
    }
  }
  const items = selected.map(row => ({ applicationId: row.public_id,
    business: { id: row.businessPublicId, name: row.businessName }, interestedRole: row.interested_role,
    applicationNote: row.application_note, status: row.status, submittedAt: row.submitted_at, updatedAt: row.updated_at,
    ...(actor.role === 'professional' ? { relevantSkills: skillMap.get(Number(row.id)) ?? [] } : {}),
    ...(actor.role === 'founder' ? { applicant: row.applicantPublicId ? { accountId: row.applicantPublicId, role: 'professional',
      displayName: row.applicantName ?? null, headline: row.applicantHeadline ?? null } : null } : {}) }));
  return { items, nextCursor: rows.length > args.limit ? rows[args.limit - 1].public_id : null, limit: args.limit };
}

async function getApplication(db, req) {
  const actor = await actorFor(db, req);
  const row = await scopedApplication(db, req.params.applicationId, actor);
  const item = await applicationSummary(db, row, actor, actor.role === 'founder');
  const [events] = await db.execute(`SELECT e.public_id AS eventId,e.from_status AS fromStatus,e.to_status AS toStatus,e.revision,e.created_at AS createdAt,
      r.role_code AS actorRole,a.public_id AS actorAccountId,a.display_name AS actorDisplayName
    FROM participant_application_events e JOIN account_roles r ON r.id=e.actor_account_role_id
    JOIN accounts a ON a.id=r.account_id WHERE e.application_id=? ORDER BY e.id`, [row.id]);
  return { ...item, events };
}

async function transitionApplication(pool, req, action) {
  if (!['under_review', 'shortlisted', 'declined', 'withdrawn'].includes(action)) invalid('action', 'Choose an available application action.');
  if (!req.body || Object.keys(req.body).sort().join(',') !== 'action' || req.body.action !== action) invalid('action', 'Submit one application action.');
  const c = await pool.getConnection();
  try {
    await c.beginTransaction();
    const actor = await actorFor(c, req);
    await lockActiveRole(c, actor);
    const row = await scopedApplication(c, req.params.applicationId, actor, true);
    const applicant = Number(row.applicant_account_role_id) === actor.roleId;
    const founder = Number(row.founder_account_role_id) === actor.roleId;
    if (applicant && action === 'withdrawn' && row.status === 'withdrawn') {
      await c.commit();
      return { item: await applicationSummary(pool, row, actor), duplicate: true };
    }
    const allowed = applicant ? action === 'withdrawn' && ['applied', 'under_review', 'shortlisted'].includes(row.status)
      : founder && ((action === 'under_review' && row.status === 'applied') ||
        (action === 'shortlisted' && row.status === 'under_review') ||
        (action === 'declined' && ['applied', 'under_review', 'shortlisted'].includes(row.status)));
    if (!allowed) throw new ApiError(409, 'APPLICATION_TRANSITION_UNAVAILABLE', 'This application action is unavailable for its current status.');
    const nextRevision = Number(row.revision) + 1;
    const [updated] = await c.execute(`UPDATE participant_applications SET status=?,revision=?,updated_at=UTC_TIMESTAMP(3)
      WHERE id=? AND status=? AND revision=?`, [action, nextRevision, row.id, row.status, row.revision]);
    if (updated.affectedRows !== 1) throw new ApiError(409, 'APPLICATION_CHANGED', 'Application changed. Refresh and try again.');
    await c.execute(`INSERT INTO participant_application_events(public_id,application_id,actor_account_role_id,from_status,to_status,revision)
      VALUES(?,?,?,?,?,?)`, [randomUUID(), row.id, actor.roleId, row.status, action, nextRevision]);
    const [[current]] = await c.execute('SELECT * FROM participant_applications WHERE id=?', [row.id]);
    await c.commit();
    return { item: await applicationSummary(pool, current, actor, actor.role === 'founder'), duplicate: false };
  } catch (error) { await c.rollback().catch(() => {}); throw error; }
  finally { c.release(); }
}

async function listConnections(db, req) {
  const actor = await actorFor(db, req);
  const args = pageArgs(req.query, ['businessId', 'cursor', 'limit', 'status', 'role', 'search']);
  const status = req.query.status ?? 'all';
  if (!['active', 'closed', 'all'].includes(status)) invalid('status', 'Choose active, closed, or all Connections.');
  if (req.query.role && !['investor', 'professional'].includes(req.query.role)) invalid('role', 'Choose an Investor or Professional role.');
  if (actor.role !== 'founder' && req.query.role && req.query.role !== actor.role) invalid('role', 'This role filter is unavailable in the active workspace.');
  const search = typeof req.query.search === 'string' ? req.query.search.normalize('NFKC').trim().replace(/\s+/gu, ' ') : '';
  if ([...search].length > 80) invalid('search', 'Search must be 80 characters or fewer.');
  let businessId;
  if (actor.role === 'founder') {
    if (!UUID.test(req.query.businessId ?? '')) invalid('businessId', 'Choose an owned Business.');
    const [[business]] = await db.execute('SELECT id FROM businesses WHERE public_id=? AND owner_account_role_id=?', [req.query.businessId, actor.roleId]);
    if (!business) throw new ApiError(404, 'NOT_FOUND', 'Business was not found.');
    businessId = Number(business.id);
  } else if (req.query.businessId) invalid('businessId', 'Business filters are available only in Founder workspace.');
  let cursorId;
  if (args.cursor) {
    const [[cursor]] = await db.execute(`SELECT id FROM participant_connections WHERE public_id=? AND ${actor.role === 'founder' ? 'founder_account_role_id=? AND business_id=?' : 'counterparty_account_role_id=?'}`,
      actor.role === 'founder' ? [args.cursor, actor.roleId, businessId] : [args.cursor, actor.roleId]);
    if (!cursor) throw new ApiError(404, 'NOT_FOUND', 'Connection page cursor was not found.');
    cursorId = Number(cursor.id);
  }
  const clauses = actor.role === 'founder' ? ['c.founder_account_role_id=?', 'c.business_id=?', 'b.owner_account_role_id=?'] : ['c.counterparty_account_role_id=?'];
  const params = actor.role === 'founder' ? [actor.roleId, businessId, actor.roleId] : [actor.roleId];
  if (status !== 'all') { clauses.push('c.status=?'); params.push(status); }
  if (req.query.role) { clauses.push('c.counterparty_role_code=?'); params.push(req.query.role); }
  if (search) { clauses.push("LOCATE(LOWER(?),LOWER(CONCAT_WS(' ',b.business_name,targetAccount.display_name)))>0"); params.push(search); }
  if (cursorId) { clauses.push('c.id<?'); params.push(cursorId); }
  const targetRole = actor.role === 'founder' ? 'c.counterparty_account_role_id' : 'c.founder_account_role_id';
  const [rows] = await db.execute(`SELECT c.public_id AS connectionId,DATE_FORMAT(established.created_at,'%Y-%m-%dT%H:%i:%s.%fZ') AS connectedAt,
      b.public_id AS businessId,b.business_name AS businessName,
      c.status,c.revision,DATE_FORMAT(c.closed_at,'%Y-%m-%dT%H:%i:%s.%fZ') AS closedAt,c.closed_by_account_role_id AS closedByRoleId,c.closure_reason AS closureReason,
      c.founder_account_role_id AS founderRoleId,c.counterparty_account_role_id AS counterpartyRoleId,
      closer.role_code AS closedByRole,closedAccount.public_id AS closedByAccountId,closedAccount.display_name AS closedByDisplayName,
      target.role_code AS targetRole,target.removed_at AS targetRemoved,targetAccount.public_id AS targetAccountId,targetAccount.display_name AS targetDisplayName,targetAccount.status AS targetStatus
    FROM participant_connections c JOIN businesses b ON b.id=c.business_id
    JOIN participant_connection_events established ON established.connection_id=c.id AND established.event_type='connection_established' AND established.revision=1
    LEFT JOIN account_roles target ON target.id=${targetRole}
    LEFT JOIN accounts targetAccount ON targetAccount.id=target.account_id
    LEFT JOIN account_roles closer ON closer.id=c.closed_by_account_role_id
    LEFT JOIN accounts closedAccount ON closedAccount.id=closer.account_id
    WHERE ${clauses.join(' AND ')}
    ORDER BY c.id DESC LIMIT ?`, [...params, args.limit + 1]);
  const selected = rows.slice(0, args.limit);
  const items = selected.map(row => ({ connectionId: row.connectionId, status: row.status, revision: Number(row.revision), connectedAt: row.connectedAt,
    business: { id: row.businessId, name: row.businessName },
    counterpartyRole: actor.role === 'founder' ? row.targetRole : 'founder',
    counterparty: row.targetRole && row.targetRemoved == null
      ? { accountId: row.targetAccountId, role: row.targetRole, displayName: row.targetDisplayName ?? null } : null,
    closedAt: row.closedAt,
    ...(row.status === 'closed' ? { closedBy: row.closedByRole ? { accountId: row.closedByAccountId,
      role: row.closedByRole, displayName: row.closedByDisplayName ?? null } : null } : {}) }));
  return { items, nextCursor: rows.length > args.limit ? rows[args.limit - 1].connectionId : null, limit: args.limit };
}

async function closureActor(db, roleId) {
  if (!roleId) return null;
  const [[row]] = await db.execute(`SELECT a.public_id AS accountId,a.display_name AS displayName,r.role_code AS role
    FROM account_roles r JOIN accounts a ON a.id=r.account_id WHERE r.id=?`, [roleId]);
  return row ? { accountId: row.accountId, role: row.role, displayName: row.displayName ?? null } : null;
}

async function connectionRow(db, connectionId, actor, lock = false) {
  const [[row]] = await db.execute(`SELECT c.id,c.public_id AS connectionId,c.business_id AS businessDbId,c.accepted_interest_id AS acceptedInterestDbId,
      c.founder_account_role_id AS founderRoleId,c.counterparty_account_role_id AS counterpartyRoleId,c.status,c.revision,
      DATE_FORMAT(established.created_at,'%Y-%m-%dT%H:%i:%s.%fZ') AS connectedAt,
      DATE_FORMAT(c.closed_at,'%Y-%m-%dT%H:%i:%s.%fZ') AS closedAt,c.closed_by_account_role_id AS closedByRoleId,c.closure_reason AS closureReason,
      b.public_id AS businessId,b.business_name AS businessName,b.owner_account_role_id AS currentFounderRoleId,target.role_code AS targetRole,
      targetAccount.public_id AS targetAccountId,targetAccount.display_name AS targetDisplayName
    FROM participant_connections c JOIN businesses b ON b.id=c.business_id
    JOIN participant_connection_events established ON established.connection_id=c.id AND established.event_type='connection_established' AND established.revision=1
    JOIN account_roles target ON target.id=${actor.role === 'founder' ? 'c.counterparty_account_role_id' : 'c.founder_account_role_id'}
    JOIN accounts targetAccount ON targetAccount.id=target.account_id
    WHERE c.public_id=? AND ${actor.role === 'founder' ? 'c.founder_account_role_id=?' : 'c.counterparty_account_role_id=?'} LIMIT 1${lock ? ' FOR UPDATE' : ''}`,
  [connectionId, actor.roleId]);
  if (!row) throw new ApiError(404, 'NOT_FOUND', 'Connection was not found.');
  if (actor.role === 'founder' && Number(row.currentFounderRoleId) !== actor.roleId) throw new ApiError(404, 'NOT_FOUND', 'Connection was not found.');
  return row;
}

async function connectionDetail(db, row, actor) {
  const [events] = await db.execute(`SELECT e.public_id AS eventId,e.event_type AS eventType,e.from_status AS fromStatus,e.to_status AS toStatus,
      e.revision,e.closure_reason AS reason,DATE_FORMAT(e.created_at,'%Y-%m-%dT%H:%i:%s.%fZ') AS createdAt,r.role_code AS actorRole,
      a.public_id AS actorAccountId,a.display_name AS actorDisplayName
    FROM participant_connection_events e JOIN account_roles r ON r.id=e.actor_account_role_id
    JOIN accounts a ON a.id=r.account_id WHERE e.connection_id=? ORDER BY e.id`, [row.id]);
  const [[interest]] = await db.execute(`SELECT public_id AS interestId,status,created_at AS createdAt
    FROM participant_interests WHERE id=? LIMIT 1`, [row.acceptedInterestDbId]);
  return { connectionId: row.connectionId, status: row.status, revision: Number(row.revision), connectedAt: row.connectedAt,
    closedAt: row.closedAt, ...(row.status === 'closed' ? { closureReason: row.closureReason,
      closedBy: await closureActor(db, row.closedByRoleId) } : {}),
    business: { id: row.businessId, name: row.businessName },
    counterpartyRole: actor.role === 'founder' ? row.targetRole : 'founder',
    counterparty: { accountId: row.targetAccountId, role: row.targetRole, displayName: row.targetDisplayName ?? null },
    acceptedInterest: interest ? { id: interest.interestId, status: interest.status, createdAt: interest.createdAt } : null,
    history: events.map(event => ({ eventId: event.eventId, type: event.eventType, fromStatus: event.fromStatus,
      toStatus: event.toStatus, revision: Number(event.revision), createdAt: event.createdAt,
      actor: { accountId: event.actorAccountId, role: event.actorRole, displayName: event.actorDisplayName ?? null },
      ...(event.type === 'connection_closed' ? { reason: event.reason } : {}) })) };
}

async function getConnection(db, req) {
  if (!UUID.test(req.params.connectionId ?? '')) throw new ApiError(404, 'NOT_FOUND', 'Connection was not found.');
  const actor = await actorFor(db, req);
  const row = await connectionRow(db, req.params.connectionId, actor);
  return connectionDetail(db, row, actor);
}

function closureReason(value) {
  if (value === undefined) return null;
  if (typeof value !== 'string') invalid('reason', 'Closure reason must be text.');
  const normalized = value.normalize('NFKC').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/gu, '').trim().replace(/\s+/gu, ' ');
  if ([...normalized].length > 300) invalid('reason', 'Closure reason must be 300 characters or fewer.');
  return normalized || null;
}

async function closeConnection(pool, req) {
  if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body) ||
      !['expectedRevision,reason', 'expectedRevision'].includes(Object.keys(req.body).sort().join(',')) ||
      !Number.isSafeInteger(req.body.expectedRevision) || req.body.expectedRevision < 1) {
    invalid('expectedRevision', 'Provide the current Connection revision and an optional closure reason.');
  }
  const reason = closureReason(req.body.reason);
  const c = await pool.getConnection();
  try {
    await c.beginTransaction();
    const actor = await actorFor(c, req);
    const row = await connectionRow(c, req.params.connectionId, actor, true);
    await lockActiveRole(c, actor);
    if (row.status === 'closed') {
      await c.commit();
      return { item: await connectionDetail(pool, row, actor), duplicate: true };
    }
    if (row.status !== 'active') throw new ApiError(409, 'CONNECTION_NOT_ACTIVE', 'Only an active Connection can be closed.');
    if (Number(row.revision) !== req.body.expectedRevision) throw new ApiError(409, 'STALE_VERSION', 'Connection changed. Refresh and review before closing.');
    const [updated] = await c.execute(`UPDATE participant_connections SET status='closed',revision=revision+1,
      closed_at=UTC_TIMESTAMP(3),closed_by_account_role_id=?,closure_reason=? WHERE id=? AND status='active' AND revision=?`,
    [actor.roleId, reason, row.id, req.body.expectedRevision]);
    if (updated.affectedRows !== 1) throw new ApiError(409, 'CONNECTION_CHANGED', 'Connection changed. Refresh and try again.');
    const [[closed]] = await c.execute(`SELECT closed_at AS closedAtDb,
      DATE_FORMAT(closed_at,'%Y-%m-%dT%H:%i:%s.%fZ') AS closedAt FROM participant_connections WHERE id=?`, [row.id]);
    await c.execute(`INSERT INTO participant_connection_events
      (public_id,connection_id,actor_account_role_id,from_status,to_status,event_type,revision,closure_reason,created_at)
      SELECT ?,id,?,'active','closed','connection_closed',2,?,closed_at FROM participant_connections WHERE id=?`,
    [randomUUID(), actor.roleId, reason, row.id]);
    const [[disclosure]] = await c.execute(`SELECT id,business_id,connection_id,current_state,revision,
        granted_submission_id,granted_projection_version,granted_projection_sha256,granted_lifecycle_revision,granted_publication_event_public_id
      FROM participant_disclosure_authorizations WHERE connection_id=? FOR UPDATE`, [row.id]);
    if (disclosure && disclosure.current_state !== 'connection_closed') {
      const nextRevision = Number(disclosure.revision) + 1;
      await c.execute(`UPDATE participant_disclosure_authorizations SET current_state='connection_closed',revision=?,
        updated_at=UTC_TIMESTAMP(3) WHERE id=? AND revision=?`, [nextRevision,disclosure.id,disclosure.revision]);
      await c.execute(`INSERT INTO participant_disclosure_events
        (public_id,authorization_id,connection_id,business_id,actor_account_role_id,event_type,from_state,to_state,revision,
         source_submission_id,projection_version,projection_sha256,source_lifecycle_revision,source_publication_event_public_id,created_at)
        VALUES(?,?,?,?,?,'connection_closed',?,'connection_closed',?,?,?,?,?,?,UTC_TIMESTAMP(3))`,
      [randomUUID(),disclosure.id,disclosure.connection_id,disclosure.business_id,actor.roleId,disclosure.current_state,nextRevision,
        disclosure.granted_submission_id,disclosure.granted_projection_version,disclosure.granted_projection_sha256,
        disclosure.granted_lifecycle_revision,disclosure.granted_publication_event_public_id]);
      const [[stage3]]=await c.execute(`SELECT * FROM participant_disclosure_stage3_events WHERE authorization_id=? ORDER BY revision DESC LIMIT 1 FOR UPDATE`,[disclosure.id]);
      if(stage3?.event_type==='stage3_activated'){
        const [[viewerTier]]=await c.execute(`SELECT a.verification_tier AS tier FROM account_roles r JOIN accounts a ON a.id=r.account_id WHERE r.id=?`,[row.counterpartyRoleId]);
        await c.execute(`INSERT INTO participant_disclosure_stage3_events(public_id,authorization_id,connection_id,business_id,
          actor_account_role_id,event_type,revision,nda_request_id,legal_document_version_id,agreement_sha256,disclosure_revision,
          source_submission_id,projection_version,projection_sha256,lifecycle_revision,publication_event_public_id,viewer_verification_tier,created_at)
          VALUES(?,?,?,?,?,'stage3_revoked',?,?,?,?,?,?,?,?,?,?,?,UTC_TIMESTAMP(3))`,[randomUUID(),disclosure.id,row.id,disclosure.business_id,
          actor.roleId,Number(stage3.revision)+1,stage3.nda_request_id,stage3.legal_document_version_id,stage3.agreement_sha256,
          stage3.disclosure_revision,stage3.source_submission_id,stage3.projection_version,stage3.projection_sha256,
          stage3.lifecycle_revision,stage3.publication_event_public_id,Number(viewerTier?.tier??0)]);
      }
    }
    await c.commit();
    const current = { ...row, status: 'closed', revision: 2, closedAt: closed.closedAt,
      closedByRoleId: actor.roleId, closureReason: reason };
    return { item: await connectionDetail(pool, current, actor), duplicate: false };
  } catch (error) { await c.rollback().catch(() => {}); throw error; }
  finally { c.release(); }
}

async function hasActiveBusinessRelationship(db, businessDbId, founderRoleId, viewerRoleId) {
  const [[row]] = await db.execute(`SELECT 1 AS eligible FROM participant_connections c
    JOIN account_roles founder ON founder.id=c.founder_account_role_id AND founder.removed_at IS NULL
    JOIN accounts founderAccount ON founderAccount.id=founder.account_id AND founderAccount.status='active'
    JOIN account_roles viewer ON viewer.id=c.counterparty_account_role_id AND viewer.removed_at IS NULL
    JOIN accounts viewerAccount ON viewerAccount.id=viewer.account_id AND viewerAccount.status='active'
    WHERE c.business_id=? AND c.founder_account_role_id=? AND c.counterparty_account_role_id=? AND c.status='active' LIMIT 1`,
  [businessDbId, founderRoleId, viewerRoleId]);
  return Boolean(row);
}

module.exports = { applicationSummary, scopedApplication, submitApplication, listApplications, getApplication, transitionApplication,
  listConnections, getConnection, closeConnection, hasActiveBusinessRelationship, connectionDetail, lockActiveRole };
