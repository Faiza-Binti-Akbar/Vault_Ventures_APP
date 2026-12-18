const {createHash,randomUUID}=require('node:crypto');
const {ApiError}=require('../../../middleware/api-error');
const {project}=require('./projection');
const {eligibility}=require('./validation');
const repository=require('./repository');
const matchingProjection=require('../../matching/projection');
const {captureSubmissionProjection}=require('../../disclosures/projection');
const hash=(value)=>createHash('sha256').update(value).digest('hex');
async function inspect(db,owner,business) { return eligibility(business,...await repository.context(db,owner,business)); }
async function transition(req,db,owner,business,action) {
  const key=req.get('Idempotency-Key'); const match=req.get('If-Match');
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(key??'') || !/^"[1-9][0-9]*"$/.test(match??'') || req.body?.confirm!==true || Object.keys(req.body).some(k=>k!=='confirm')) throw new ApiError(400,'VALIDATION_FAILED','Confirm the action and provide an operation key and quoted revision.');
  const fingerprint=hash(JSON.stringify([action,match,req.body]));
  const [[prior]]=await db.execute('SELECT request_hash,new_status FROM business_status_events WHERE business_id=? AND operation_key=?',[business.internalId,key]);
  if(prior) { if(prior.request_hash!==fingerprint) throw new ApiError(409,'IDEMPOTENCY_CONFLICT','Operation key was used for another action.'); return {status:prior.new_status,replayed:true}; }
  if(match!==`"${business.revision}"`) throw new ApiError(409,'STALE_VERSION','Business changed. Reload before continuing.');
  if(action==='publish') throw new ApiError(409,'REVIEW_UNAVAILABLE','Publication awaits genuine authorized Admin integration.');
  const allowed=action==='submit'?['draft','rejected']:action==='withdraw'?['pending_review']:['published'];
  if(!allowed.includes(business.status)) throw new ApiError(409,'INVALID_TRANSITION','This action is unavailable in the current state.');
  let submissionId=null;
  const destination=action==='submit'?'pending_review':action==='withdraw'?'draft':'unpublished';
  if(action==='submit') {
    const validation=await inspect(db,owner,business);
    if(!validation.eligible) throw new ApiError(422,'PUBLICATION_INELIGIBLE','Complete required Business information and verify email.',validation.blockers);
    const snapshot=JSON.stringify(project(business));
    const snapshotHash=hash(snapshot);
    const [insert]=await db.execute(`INSERT INTO business_submissions(public_id,business_id,content_revision,projection_version,snapshot_json,snapshot_sha256) VALUES(?,?,?,'business-teaser-v1',?,?)`,[randomUUID(),business.internalId,business.contentRevision,snapshot,snapshotHash]);
    await captureSubmissionProjection(db,business,{id:insert.insertId,contentRevision:business.contentRevision,snapshotHash});
    if (await matchingProjection.schemaReady(db)) await matchingProjection.createForSubmission(db,business,insert.insertId);
    submissionId=insert.insertId;
  } else if(action==='withdraw') {
    const [[pending]]=await db.execute("SELECT id FROM business_submissions WHERE business_id=? AND status='pending_review' ORDER BY id DESC LIMIT 1 FOR UPDATE",[business.internalId]);
    if(!pending) throw new ApiError(409,'INVALID_TRANSITION','No pending submission exists.');
    submissionId=pending.id;
    await db.execute("UPDATE business_submissions SET status='withdrawn' WHERE id=? AND status='pending_review'",[submissionId]);
  }
  await db.execute('UPDATE businesses SET status=?,revision=revision+1,lifecycle_revision=lifecycle_revision+1 WHERE id=?',[destination,business.internalId]);
  await db.execute(`INSERT INTO business_status_events(public_id,business_id,submission_id,actor_account_role_id,operation_key,request_hash,previous_status,new_status,event_type,content_revision,lifecycle_revision) VALUES(?,?,?,?,?,?,?,?,?,?,?)`,[randomUUID(),business.internalId,submissionId,owner,key,fingerprint,business.status,destination,action,business.contentRevision,business.lifecycleRevision+1]);
  return {status:destination,revision:business.revision+1,contentRevision:business.contentRevision,lifecycleRevision:business.lifecycleRevision+1,adminReviewAvailable:false};
}
module.exports={inspect,transition};
