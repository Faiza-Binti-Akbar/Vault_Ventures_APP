async function context(db, owner, business) {
  const [[account]] = await db.execute(`SELECT a.email_verified_at FROM accounts a JOIN account_roles r ON r.account_id=a.id WHERE r.id=?`, [owner]);
  const [entries] = await db.execute(`SELECT list_code,value_code FROM reference_list_entries WHERE is_active=1 AND ((list_code='industry' AND value_code=?) OR (list_code='business_stage' AND value_code=?))`, [business.industry,business.businessStage]);
  return [Boolean(account.email_verified_at), entries.some((e)=>e.list_code==='industry'), entries.some((e)=>e.list_code==='business_stage')];
}
async function history(db,businessId,limit,anchor) {
  const [rows] = await db.query(`SELECT public_id AS id,previous_status AS previousStatus,new_status AS status,event_type AS eventType,content_revision AS contentRevision,lifecycle_revision AS lifecycleRevision,created_at AS createdAt FROM business_status_events WHERE business_id=? AND id<? ORDER BY id DESC LIMIT ?`,[businessId,anchor ?? '18446744073709551615',limit]);
  return rows;
}
module.exports={context,history};
