const { randomUUID } = require('node:crypto');
const { ApiError } = require('../../middleware/api-error');
const { actorFor, eligibleBusiness, visibleCounterparty, roleContext, UUID, invalid } = require('./policy');

function pageArgs(query, allowed) {
  for (const [key, value] of Object.entries(query)) if (!allowed.includes(key) || typeof value !== 'string') invalid(key, 'Unsupported or repeated list parameter.');
  const limitText = query.limit ?? '20';
  if (!/^(?:[1-9]|1\d|20)$/.test(limitText)) invalid('limit', 'Page size must be between 1 and 20.');
  if (query.cursor && !UUID.test(query.cursor)) invalid('cursor', 'Invalid page cursor.');
  return { limit: Number(limitText), cursor: query.cursor };
}

function actorProjection(actor, name, headline, bio) {
  return { accountId: actor.accountPublicId, role: actor.role, displayName: name ?? null, headline: headline ?? null, bio: bio ?? null };
}

async function connectionFor(db, interest) {
  const [rows] = await db.execute(`SELECT public_id AS connectionId FROM participant_connections
    WHERE business_id=? AND founder_account_role_id=? AND counterparty_account_role_id=? LIMIT 1`,
  [interest.business_id, interest.founder_account_role_id, interest.counterparty_account_role_id]);
  return rows[0]?.connectionId ?? null;
}

async function interestSummary(db, row, actorRoleId) {
  const otherRoleId = Number(row.sender_account_role_id) === actorRoleId ? Number(row.recipient_account_role_id) : Number(row.sender_account_role_id);
  const other = await roleContext(db, otherRoleId);
  const [[business]] = await db.execute('SELECT public_id AS businessId,business_name AS businessName FROM businesses WHERE id=?', [row.business_id]);
  const [[profile]] = await db.execute(`SELECT a.display_name AS displayName,${other?.role_code === 'investor' ? 'p.headline' : other?.role_code === 'professional' ? 'p.professional_title' : 'NULL'} AS headline,p.bio
    FROM accounts a JOIN account_roles r ON r.account_id=a.id
    ${other?.role_code === 'investor' ? 'JOIN investor_profiles p ON p.account_role_id=r.id' : other?.role_code === 'professional' ? 'JOIN professional_profiles p ON p.account_role_id=r.id' : 'LEFT JOIN founder_profiles p ON p.account_role_id=r.id'}
    WHERE r.id=? LIMIT 1`, [otherRoleId]);
  return { interestId: row.public_id, business: business ? { id: business.businessId, name: business.businessName } : null,
    direction: Number(row.sender_account_role_id) === actorRoleId ? 'outgoing' : 'incoming', status: row.status,
    createdAt: row.created_at, updatedAt: row.updated_at,
    participant: other ? actorProjection(other, profile?.displayName, profile?.headline, profile?.bio) : null,
    ...(row.status === 'accepted' ? { connectionId: await connectionFor(db, row) } : {}) };
}

async function scopedInterest(db, id, actor, lock = false) {
  const [[row]] = await db.execute(`SELECT i.* FROM participant_interests i
    WHERE i.public_id=? AND (i.sender_account_role_id=? OR i.recipient_account_role_id=?) LIMIT 1${lock ? ' FOR UPDATE' : ''}`,
  [id, actor.roleId, actor.roleId]);
  if (!row) throw new ApiError(404, 'NOT_FOUND', 'Interest was not found.');
  return row;
}

async function businessIdentity(db, businessId) {
  const [[row]] = await db.execute(`SELECT b.id,b.public_id,b.owner_account_role_id AS founderRoleId
    FROM businesses b WHERE b.public_id=?`, [businessId]);
  return row;
}

async function createInterest(pool, req) {
  const body = req.body;
  if (!body || typeof body !== 'object' || Array.isArray(body) || !UUID.test(body.businessId ?? '')) invalid('businessId', 'Select an eligible published Business.');
  const c = await pool.getConnection();
  try {
    await c.beginTransaction();
    const actor = await actorFor(c, req);
    await c.execute('SELECT id FROM account_roles WHERE id=? AND removed_at IS NULL FOR UPDATE', [actor.roleId]);
    let business;
    let counterparty;
    let counterpartyRole;
    let senderRoleId;
    let recipientRoleId;
    let senderRole;
    let recipientRole;
    if (actor.role === 'founder') {
      if (Object.keys(body).sort().join(',') !== 'businessId,targetAccountId,targetRole' || !UUID.test(body.targetAccountId ?? '') || !['investor', 'professional'].includes(body.targetRole)) invalid('targetAccountId', 'Choose an eligible Investor or Skilled Professional.');
      business = await eligibleBusiness(c, body.businessId, actor);
      counterparty = await visibleCounterparty(c, body.targetAccountId, body.targetRole);
      if (!business || !counterparty || Number(counterparty.accountId) === actor.accountId) throw new ApiError(404, 'NOT_FOUND', 'Eligible outreach target was not found.');
      counterpartyRole = body.targetRole;
      senderRoleId = actor.roleId; recipientRoleId = Number(counterparty.accountRoleId); senderRole = 'founder'; recipientRole = counterpartyRole;
    } else {
      if (Object.keys(body).sort().join(',') !== 'businessId') invalid('businessId', 'Only a published Business may be selected.');
      if (!['investor', 'professional'].includes(actor.role)) throw new ApiError(403, 'FORBIDDEN', 'This workspace cannot express interest.');
      business = await eligibleBusiness(c, body.businessId);
      if (!business || Number(business.founderAccountId) === actor.accountId) throw new ApiError(404, 'NOT_FOUND', 'Eligible Business was not found.');
      counterpartyRole = actor.role;
      senderRoleId = actor.roleId; recipientRoleId = Number(business.founderRoleId); senderRole = actor.role; recipientRole = 'founder';
    }
    const founderRoleId = Number(business.founderRoleId);
    const counterpartyRoleId = actor.role === 'founder' ? Number(counterparty.accountRoleId) : actor.roleId;
    const [[existing]] = await c.execute(`SELECT * FROM participant_interests WHERE business_id=? AND founder_account_role_id=? AND counterparty_account_role_id=? FOR UPDATE`, [business.id, founderRoleId, counterpartyRoleId]);
    if (existing) {
      if (existing.status === 'pending') {
        await c.commit();
        return { item: await interestSummary(pool, existing, actor.roleId), duplicate: true };
      }
      throw new ApiError(409, 'INTEREST_TERMINAL', 'This pair already has a completed interest record. Re-expression is unavailable.');
    }
    const [insert] = await c.execute(`INSERT INTO participant_interests(public_id,business_id,founder_account_role_id,counterparty_account_role_id,counterparty_role_code,sender_account_role_id,sender_role_code,recipient_account_role_id,recipient_role_code,status)
      VALUES(?,?,?,?,?,?,?,?,?,'pending')`, [randomUUID(), business.id, founderRoleId, counterpartyRoleId, counterpartyRole,
      senderRoleId, senderRole, recipientRoleId, recipientRole]);
    const interestPublicId = (await c.execute('SELECT public_id FROM participant_interests WHERE id=?', [insert.insertId]))[0][0].public_id;
    await c.execute(`INSERT INTO participant_interest_events(public_id,interest_id,actor_account_role_id,from_status,to_status,revision)
      VALUES(?,?,?,NULL,'pending',1)`, [randomUUID(), insert.insertId, actor.roleId]);
    const [[created]] = await c.execute('SELECT * FROM participant_interests WHERE id=?', [insert.insertId]);
    await c.commit();
    return { item: await interestSummary(pool, { ...created, public_id: interestPublicId }, actor.roleId), duplicate: false };
  } catch (error) {
    await c.rollback().catch(() => {});
    if (error?.code === 'ER_DUP_ENTRY') throw new ApiError(409, 'INTEREST_ALREADY_PENDING', 'An interest already exists for these role identities. Refresh the relationship list.');
    throw error;
  } finally { c.release(); }
}

async function listInterests(db, req) {
  const actor = await actorFor(db, req);
  const query = req.query;
  const args = pageArgs(query, ['direction', 'businessId', 'status', 'cursor', 'limit']);
  const direction = query.direction ?? 'all';
  if (!['incoming', 'outgoing', 'all'].includes(direction)) invalid('direction', 'Choose incoming, outgoing, or all interests.');
  if (query.status && !['pending', 'accepted', 'declined', 'withdrawn'].includes(query.status)) invalid('status', 'Choose a supported interest status.');
  if (query.businessId && !UUID.test(query.businessId)) invalid('businessId', 'Choose an owned Business.');
  let businessDbId;
  if (actor.role === 'founder') {
    if (query.businessId) {
      const [[owned]] = await db.execute(`SELECT b.id FROM businesses b WHERE b.public_id=? AND b.owner_account_role_id=?`, [query.businessId, actor.roleId]);
      if (!owned) throw new ApiError(404, 'NOT_FOUND', 'Business was not found.');
      businessDbId = Number(owned.id);
    } else if (query.direction === 'outgoing') invalid('businessId', 'Choose a Business for outgoing Founder interests.');
  } else if (query.businessId) invalid('businessId', 'Business filters are available only in Founder workspace.');
  const clauses = ['(i.sender_account_role_id=? OR i.recipient_account_role_id=?)'];
  const params = [actor.roleId, actor.roleId];
  if (direction === 'incoming') { clauses.push('i.recipient_account_role_id=?'); params.push(actor.roleId); }
  if (direction === 'outgoing') { clauses.push('i.sender_account_role_id=?'); params.push(actor.roleId); }
  if (query.status) { clauses.push('i.status=?'); params.push(query.status); }
  if (businessDbId) { clauses.push('i.business_id=?'); params.push(businessDbId); }
  if (args.cursor) {
    const [[anchor]] = await db.execute(`SELECT id FROM participant_interests i WHERE public_id=? AND (sender_account_role_id=? OR recipient_account_role_id=?)`, [args.cursor, actor.roleId, actor.roleId]);
    if (!anchor) throw new ApiError(404, 'NOT_FOUND', 'Interest page cursor was not found.');
    clauses.push('i.id<?'); params.push(anchor.id);
  }
  const [rows] = await db.execute(`SELECT i.*,b.public_id AS businessPublicId,b.business_name AS businessName
    FROM participant_interests i JOIN businesses b ON b.id=i.business_id
    WHERE ${clauses.join(' AND ')} ORDER BY i.id DESC LIMIT ?`, [...params, args.limit + 1]);
  const selected = rows.slice(0, args.limit);
  const roleIds = [...new Set(selected.map(row => Number(row.sender_account_role_id) === actor.roleId ? Number(row.recipient_account_role_id) : Number(row.sender_account_role_id)))];
  const rolesById = new Map();
  if (roleIds.length) {
    const marks = roleIds.map(() => '?').join(',');
    const [otherRoles] = await db.execute(`SELECT r.id AS roleId,r.role_code AS roleCode,a.public_id AS accountPublicId,
        a.display_name AS displayName,a.status AS accountStatus,r.removed_at AS roleRemoved,
        ip.headline AS investorHeadline,pp.professional_title AS professionalHeadline,fp.bio AS founderBio,ip.bio AS investorBio,pp.bio AS professionalBio
      FROM account_roles r JOIN accounts a ON a.id=r.account_id
      LEFT JOIN investor_profiles ip ON ip.account_role_id=r.id
      LEFT JOIN professional_profiles pp ON pp.account_role_id=r.id
      LEFT JOIN founder_profiles fp ON fp.account_role_id=r.id
      WHERE r.id IN (${marks})`, roleIds);
    for (const other of otherRoles) rolesById.set(Number(other.roleId), other);
  }
  const acceptedIds = selected.filter(row => row.status === 'accepted').map(row => Number(row.id));
  const connectionsByInterest = new Map();
  if (acceptedIds.length) {
    const marks = acceptedIds.map(() => '?').join(',');
    const [connections] = await db.execute(`SELECT accepted_interest_id AS interestId,public_id AS connectionId
      FROM participant_connections WHERE accepted_interest_id IN (${marks})`, acceptedIds);
    for (const item of connections) connectionsByInterest.set(Number(item.interestId), item.connectionId);
  }
  const items = selected.map(row => {
    const outgoing = Number(row.sender_account_role_id) === actor.roleId;
    const other = rolesById.get(outgoing ? Number(row.recipient_account_role_id) : Number(row.sender_account_role_id));
    const role = other?.roleCode;
    const participant = other && other.accountStatus === 'active' && other.roleRemoved == null ? {
      accountId: other.accountPublicId, role, displayName: other.displayName ?? null,
      headline: role === 'investor' ? other.investorHeadline : role === 'professional' ? other.professionalHeadline : null,
      bio: role === 'founder' ? other.founderBio : role === 'investor' ? other.investorBio : other.professionalBio,
    } : null;
    return { interestId: row.public_id, business: { id: row.businessPublicId, name: row.businessName },
      direction: outgoing ? 'outgoing' : 'incoming', status: row.status, createdAt: row.created_at, updatedAt: row.updated_at,
      participant, ...(row.status === 'accepted' ? { connectionId: connectionsByInterest.get(Number(row.id)) ?? null } : {}) };
  });
  return { items, nextCursor: rows.length > args.limit ? rows[args.limit - 1].public_id : null, limit: args.limit };
}

async function respondToInterest(pool, req, action) {
  if (!['accept', 'decline', 'withdraw'].includes(action)) invalid('action', 'Choose an approved interest action.');
  if (!req.body || Object.keys(req.body).sort().join(',') !== 'action' || req.body.action !== action) invalid('action', 'Submit one approved interest action.');
  const c = await pool.getConnection();
  try {
    await c.beginTransaction();
    const actor = await actorFor(c, req);
    await c.execute('SELECT id FROM account_roles WHERE id=? AND removed_at IS NULL FOR UPDATE', [actor.roleId]);
    const row = await scopedInterest(c, req.params.interestId, actor, true);
    const isSender = Number(row.sender_account_role_id) === actor.roleId;
    if (row.status === 'accepted' && action === 'accept' && !isSender) {
      const connectionId = await connectionFor(c, row);
      await c.commit();
      return { item: { ...await interestSummary(pool, row, actor.roleId), connectionId }, duplicate: true };
    }
    if (row.status !== 'pending') throw new ApiError(409, 'INTEREST_NOT_PENDING', 'This interest already has a terminal response.');
    if ((action === 'withdraw') !== isSender) throw new ApiError(403, 'FORBIDDEN', 'Only the sender may withdraw; only the recipient may accept or decline.');
    const targetStatus = action === 'accept' ? 'accepted' : action === 'decline' ? 'declined' : 'withdrawn';
    // The Business ID is derived from the locked interest, never from the request.
    const [[currentBusiness]] = await c.execute('SELECT public_id FROM businesses WHERE id=?', [row.business_id]);
    if (!currentBusiness) throw new ApiError(404, 'NOT_FOUND', 'Relationship was not found.');
    if (action === 'accept') {
      if (!(await eligibleBusiness(c, currentBusiness.public_id))) throw new ApiError(409, 'INTEREST_NOT_ELIGIBLE', 'Business publication is no longer eligible.');
      const sender = await roleContext(c, Number(row.sender_account_role_id));
      const recipient = await roleContext(c, Number(row.recipient_account_role_id));
      if (!sender || !recipient || sender.status !== 'active' || recipient.status !== 'active' || sender.removed_at != null || recipient.removed_at != null) throw new ApiError(409, 'INTEREST_NOT_ELIGIBLE', 'An active eligible participant is required to accept.');
      await c.execute(`INSERT INTO participant_connections(public_id,business_id,founder_account_role_id,counterparty_account_role_id,counterparty_role_code,accepted_interest_id,created_at)
        VALUES(?,?,?,?,?,?,UTC_TIMESTAMP(3))`, [randomUUID(), row.business_id, row.founder_account_role_id, row.counterparty_account_role_id, row.counterparty_role_code, row.id]);
      const connectionId = (await c.execute('SELECT id FROM participant_connections WHERE accepted_interest_id=?', [row.id]))[0][0].id;
      await c.execute(`INSERT INTO participant_connection_events
        (public_id,connection_id,actor_account_role_id,from_status,to_status,event_type,revision,created_at)
        SELECT ?,id,?,NULL,'active','connection_established',1,created_at FROM participant_connections WHERE id=?`,
      [randomUUID(), actor.roleId, connectionId]);
    }
    const nextRevision = Number(row.revision) + 1;
    const [updated] = await c.execute(`UPDATE participant_interests SET status=?,revision=?,updated_at=UTC_TIMESTAMP(3)
      WHERE id=? AND status='pending' AND revision=?`, [targetStatus, nextRevision, row.id, row.revision]);
    if (updated.affectedRows !== 1) throw new ApiError(409, 'INTEREST_CHANGED', 'Interest changed. Refresh and try again.');
    await c.execute(`INSERT INTO participant_interest_events(public_id,interest_id,actor_account_role_id,from_status,to_status,revision)
      VALUES(?,?,?,?,?,?)`, [randomUUID(), row.id, actor.roleId, row.status, targetStatus, nextRevision]);
    const [[current]] = await c.execute('SELECT * FROM participant_interests WHERE id=?', [row.id]);
    const connectionId = action === 'accept' ? await connectionFor(c, row) : null;
    await c.commit();
    return { item: { ...await interestSummary(pool, current, actor.roleId), connectionId }, duplicate: false };
  } catch (error) {
    await c.rollback().catch(() => {});
    if (error?.code === 'ER_DUP_ENTRY') throw new ApiError(409, 'INTEREST_ALREADY_CONNECTED', 'A unique Connection already exists for these role identities.');
    throw error;
  } finally { c.release(); }
}

module.exports = { pageArgs, actorProjection, interestSummary, scopedInterest, businessIdentity, createInterest, listInterests, respondToInterest };
