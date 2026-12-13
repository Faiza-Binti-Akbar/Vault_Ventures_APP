const crypto=require('node:crypto');
const fs=require('node:fs/promises');
const path=require('node:path');
const {ApiError}=require('../../middleware/api-error');
const digest=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
async function store(db,root,file,accountId,purpose,lifecycle){
  const [[lock]]=await db.query("SELECT GET_LOCK('vault_business_file_quota',5) AS acquired");
  if(lock.acquired!==1)throw new ApiError(503,'FILE_STORAGE_UNAVAILABLE','File storage is busy.');
  lifecycle.release=()=>db.query("SELECT RELEASE_LOCK('vault_business_file_quota')");
  let stored=0;
  for await(const entry of await fs.opendir(root)){
    if(!/^(?:stage-)?[a-f0-9]{64}$/.test(entry.name))continue;
    const stat=await fs.lstat(path.join(root,entry.name));if(stat.isFile())stored+=stat.size;
  }
  const configured=Number(process.env.BUSINESS_FILES_QUOTA_BYTES);
  const quota=Number.isSafeInteger(configured)&&configured>0?configured:512*1024*1024;
  if(stored+file.bytes.length>quota)throw new ApiError(507,'FILE_STORAGE_QUOTA','Business file storage quota has been reached.');
  const storageKey=crypto.randomBytes(32).toString('hex');
  const staged=path.join(root,'stage-'+storageKey),target=path.join(root,storageKey);
  let created=false,moved=false;
  lifecycle.rollback=async()=>{if(created)await fs.unlink(moved?target:staged);};
  const handle=await fs.open(staged,'wx',0o600);created=true;
  try{await handle.writeFile(file.bytes);await handle.sync();}finally{await handle.close();}
  await fs.rename(staged,target);moved=true;
  const id=crypto.randomUUID();
  const [record]=await db.execute(`INSERT INTO protected_files(public_id,uploader_account_id,purpose,storage_key,display_filename,mime_type,byte_size,sha256) VALUES(?,?,?,?,?,?,?,?)`,[id,accountId,purpose,storageKey,file.filename,file.mimeType,file.bytes.length,digest(file.bytes)]);
  return {id,internalId:record.insertId};
}
async function content(root,file){
  if(!/^[a-f0-9]{64}$/.test(file.storage_key))throw new ApiError(404,'NOT_FOUND','File not found.');
  const target=path.join(root,file.storage_key);
  const info=await fs.lstat(target).catch(()=>null);
  if(!info?.isFile()||info.size!==file.byteSize)throw new ApiError(503,'FILE_STORAGE_UNAVAILABLE','File is unavailable.');
  const bytes=await fs.readFile(target);
  if(digest(bytes)!==file.sha256)throw new ApiError(503,'FILE_STORAGE_UNAVAILABLE','File is unavailable.');
  return bytes;
}
async function capacity(db,businessId){
  const [[row]]=await db.execute(`SELECT (SELECT COUNT(*) FROM business_evidence_documents WHERE business_id=? AND active=1)+(SELECT COUNT(*) FROM business_documents WHERE business_id=? AND slot IN ('pitch-deck','business-plan')) AS count`,[businessId,businessId]);
  if(row.count>=50)throw new ApiError(400,'DOCUMENT_LIMIT','A Business can retain at most 50 active documents. Detach one before adding another.');
}
module.exports={store,content,capacity};
