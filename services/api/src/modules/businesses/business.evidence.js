const { randomUUID } = require('node:crypto');
const { ApiError } = require('../../middleware/api-error');

// An event means authorized release intent, not proof the client received bytes.
async function recordAccess(db, businessId, fileId, accountId, slot) {
  await db.execute(`INSERT INTO business_file_access_events
    (public_id,business_id,protected_file_id,actor_account_id,slot) VALUES (?,?,?,?,?)`,
  [randomUUID(), businessId, fileId, accountId, slot]);
}

async function history(db, businessId, cursor) {
  let before = null;
  if (cursor !== undefined) {
    if (typeof cursor !== 'string' || !/^[a-f0-9-]{36}$/i.test(cursor)) throw new ApiError(400, 'VALIDATION_FAILED', 'Invalid access history cursor.');
    const [[event]] = await db.execute('SELECT id FROM business_file_access_events WHERE business_id = ? AND public_id = ?', [businessId, cursor]);
    if (!event) throw new ApiError(400, 'VALIDATION_FAILED', 'Invalid access history cursor.');
    before = event.id;
  }
  const [rows] = await db.execute(`SELECT e.public_id AS id, e.slot, e.created_at AS createdAt,
    f.public_id AS fileId, f.display_filename AS filename, f.sha256
    FROM business_file_access_events e JOIN protected_files f ON f.id = e.protected_file_id
    WHERE e.business_id = ? ${before === null ? '' : 'AND e.id < ?'} ORDER BY e.id DESC LIMIT 21`,
  before === null ? [businessId] : [businessId, before]);
  return { items: rows.slice(0, 20), nextCursor: rows.length > 20 ? rows[19].id : null };
}

async function versions(db, businessId, cursor, includePdf) {
  let before;
  if (cursor !== undefined) {
    if (typeof cursor !== 'string' || !/^[1-9][0-9]{0,9}$/.test(cursor)) throw new ApiError(400, 'VALIDATION_FAILED', 'Invalid file version cursor.');
    const [[anchor]] = await db.execute('SELECT resulting_revision FROM business_file_operations WHERE business_id=? AND resulting_revision=?', [businessId, cursor]);
    if (!anchor) throw new ApiError(400, 'VALIDATION_FAILED', 'Invalid file version cursor.');
    before = cursor;
  }
  const [rows] = await db.execute(`SELECT CAST(o.resulting_revision AS CHAR) AS id, o.resulting_revision AS revision,
    o.slot, o.action, o.created_at AS createdAt, f.public_id AS fileId, f.display_filename AS filename,
    f.sha256, f.mime_type AS mimeType, f.byte_size AS byteSize,
    (EXISTS(SELECT 1 FROM business_documents d WHERE d.business_id=o.business_id AND d.protected_file_id=f.id) OR EXISTS(SELECT 1 FROM business_evidence_documents c WHERE c.business_id=o.business_id AND c.active=1 AND c.current_file_id=f.id)) AS active
    FROM business_file_operations o LEFT JOIN protected_files f ON f.public_id=o.file_public_id
    WHERE o.business_id=? AND (? OR f.purpose IS NULL OR f.purpose <> 'business_pdf')
    ${before === undefined ? '' : 'AND o.resulting_revision < ?'} ORDER BY o.resulting_revision DESC LIMIT 21`,
  before === undefined ? [businessId, includePdf] : [businessId, includePdf, before]);
  const items = rows.slice(0,20).map(row=>({...row,active:Boolean(row.active)}));
  return { items, nextCursor: rows.length > 20 ? items[19].id : null };
}

module.exports = { recordAccess, history, versions };
