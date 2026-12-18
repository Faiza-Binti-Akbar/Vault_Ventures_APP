const {createHash}=require('node:crypto');
const {ApiError}=require('../../../middleware/api-error');
const repository=require('./repository');
const storage=require('../business.file-storage');
const digest=value=>createHash('sha256').update(value).digest('hex');
const disclosureStage=kind=>kind==='pitch-deck'?'stage_3':kind==='business-plan'?'stage_4':null;
function headers(req){
 const key=req.get('Idempotency-Key'),revision=req.get('If-Match');
 if(!/^[a-zA-Z0-9_-]{1,128}$/.test(key??'')||!/^"[1-9][0-9]*"$/.test(revision??''))throw new ApiError(400,'VALIDATION_FAILED','Supply an operation key and quoted Business revision.');
 return {key,revision};
}
function draft(business){if(business.status!=='draft')throw new ApiError(409,'LIFECYCLE_LOCKED','Return the Business to draft before changing documents.');}
async function prior(db,business,key){const [[row]]=await db.execute('SELECT fingerprint,collection_document_id FROM business_file_operations WHERE business_id=? AND operation_key=?',[business.internalId,key]);return row;}
async function preflight(req,db,business){
 draft(business);const {key,revision}=headers(req);const previous=await prior(db,business,key);
 if(!previous&&revision!==`"${business.revision}"`)throw new ApiError(409,'STALE_VERSION','Business changed. Reload before continuing.');
 if(req.method==='POST'&&!['pitch-deck','business-plan'].includes(req.params.target))throw new ApiError(400,'VALIDATION_FAILED','Choose Pitch Deck or Business Plan.');
 if(req.method!=='POST')await repository.find(db,business.internalId,req.params.target);
}
async function mutate(req,db,owner,business,lifecycle,files){
 if(req.method==='DELETE'&&req.body!==undefined&&(!req.body||Array.isArray(req.body)||typeof req.body!=='object'||Object.keys(req.body).length))throw new ApiError(400,'VALIDATION_FAILED','Document detach accepts no fields.');
 draft(business);const {key,revision}=headers(req);const previous=await prior(db,business,key);
 const input=req.method==='DELETE'?null:lifecycle.prepared.input;
 const fingerprint=digest(JSON.stringify(['collection',req.method,req.params.target,revision,input&&digest(input.body),input?.filename,input?.mimeType,input?.stage]));
 if(previous){if(previous.fingerprint!==fingerprint)throw new ApiError(409,'IDEMPOTENCY_CONFLICT','Operation key belongs to another mutation.');return {data:await repository.list(db,business)};}
 if(revision!==`"${business.revision}"`)throw new ApiError(409,'STALE_VERSION','Business changed. Reload before continuing.');
 const [[rate]]=await db.execute(`SELECT COUNT(*) AS count FROM business_file_operations o JOIN businesses b ON b.id=o.business_id WHERE b.owner_account_role_id=? AND o.created_at>=CURRENT_TIMESTAMP-INTERVAL 1 MINUTE`,[owner]);
 if(rate.count>=files.rateLimit())throw new ApiError(429,'FILE_RATE_LIMITED','Wait before changing more files.');
 let document=req.method==='POST'?null:await repository.find(db,business.internalId,req.params.target);
 if(document&&!document.active)throw new ApiError(409,'DOCUMENT_DETACHED','This document is detached. Historical content restoration is unavailable.');
 let fileId;
 if(input){
   if(lifecycle.prepared.error)throw lifecycle.prepared.error;
   const requiredStage=disclosureStage(req.method==='POST'?req.params.target:document.kind);
   if(!requiredStage||input.stage!==requiredStage)throw new ApiError(400,'INVALID_FILE','Document category and protected disclosure stage must match.');
   if(!document){await storage.capacity(db,business.internalId);document=await repository.create(db,business.internalId,req.params.target);}
   const file=await storage.store(db,await files.directory(req,true),lifecycle.prepared.file,req.auth.participant.account_db_id,'business_pdf',lifecycle);
   await repository.append(db,document,file.internalId,requiredStage,business.revision+1);fileId=file.id;
 }else{
   const [[file]]=await db.execute('SELECT public_id FROM protected_files WHERE id=?',[document.fileInternalId]);fileId=file.public_id;
   await db.execute('UPDATE business_evidence_documents SET active=0 WHERE id=?',[document.internalId]);
 }
 await db.execute('UPDATE businesses SET revision=revision+1,content_revision=content_revision+1 WHERE id=?',[business.internalId]);
 await db.execute(`INSERT INTO business_file_operations(business_id,operation_key,fingerprint,action,file_public_id,resulting_revision,slot,collection_document_id) VALUES(?,?,?,?,?,?,?,?)`,[business.internalId,key,fingerprint,input?'upload':'detach',fileId,business.revision+1,document.kind,document.internalId]);
 if(req.aborted||req.res.destroyed)throw new ApiError(400,'INVALID_FILE','Document request was interrupted.');
 return {data:await repository.list(db,{...business,revision:business.revision+1})};
}
module.exports={preflight,mutate,disclosureStage};
