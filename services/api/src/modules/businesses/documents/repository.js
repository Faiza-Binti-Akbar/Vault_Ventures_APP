const {randomUUID}=require('node:crypto');
const {ApiError}=require('../../../middleware/api-error');
const fields=`d.public_id AS id,d.kind,d.active,d.current_version AS version,f.public_id AS fileId,
 f.display_filename AS filename,f.mime_type AS mimeType,f.byte_size AS byteSize,f.sha256,v.disclosure_stage AS stage,v.created_at AS uploadedAt`;
const joins=` FROM business_evidence_documents d JOIN protected_files f ON f.id=d.current_file_id
 JOIN business_evidence_versions v ON v.document_id=d.id AND v.version=d.current_version`;
async function list(db,business,cursor){
 let anchor;
 if(cursor!==undefined){const row=await find(db,business.internalId,cursor);anchor=row.internalId;}
 const [rows]=await db.execute(`SELECT ${fields}${joins} WHERE d.business_id=? AND d.active=1 ${anchor?'AND d.id < ?':''} ORDER BY d.id DESC LIMIT 21`,anchor?[business.internalId,anchor]:[business.internalId]);
 const [[count]]=await db.execute(`SELECT (SELECT COUNT(*) FROM business_evidence_documents WHERE business_id=? AND active=1)+(SELECT COUNT(*) FROM business_documents WHERE business_id=? AND slot IN ('pitch-deck','business-plan')) AS activeCount`,[business.internalId,business.internalId]);
 return {revision:business.revision,canEdit:business.status==='draft',activeCount:count.activeCount,documents:rows.slice(0,20).map(row=>({...row,active:Boolean(row.active)})),nextCursor:rows.length>20?rows[19].id:null};
}
async function find(db,businessId,id){
 if(typeof id!=='string'||!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(id))throw new ApiError(400,'VALIDATION_FAILED','Invalid document identifier.');
 const [[row]]=await db.execute('SELECT id AS internalId,public_id AS id,kind,active,current_file_id AS fileInternalId,current_version AS version FROM business_evidence_documents WHERE business_id=? AND public_id=?',[businessId,id]);
 if(!row)throw new ApiError(404,'NOT_FOUND','Document not found.');return row;
}
async function create(db,businessId,kind){const id=randomUUID();const [row]=await db.execute('INSERT INTO business_evidence_documents(public_id,business_id,kind) VALUES(?,?,?)',[id,businessId,kind]);return {internalId:row.insertId,id,kind,active:1,version:0};}
async function append(db,document,fileId,stage,revision){
 await db.execute('INSERT INTO business_evidence_versions(document_id,version,file_id,disclosure_stage,resource_revision) VALUES(?,?,?,?,?)',[document.internalId,document.version+1,fileId,stage,revision]);
 await db.execute('UPDATE business_evidence_documents SET current_file_id=?,current_version=current_version+1 WHERE id=?',[fileId,document.internalId]);
}
async function content(db,businessId,documentId,fileId){
 const document=await find(db,businessId,documentId);
 const [[file]]=await db.execute(`SELECT f.id AS internalId,f.public_id AS id,f.storage_key,f.sha256,f.display_filename AS filename,f.mime_type AS mimeType,f.byte_size AS byteSize FROM protected_files f WHERE f.id=? AND f.public_id=? AND f.purpose='business_pdf'`,[document.fileInternalId,fileId]);
 if(!document.active||!file)throw new ApiError(404,'NOT_FOUND','Document not found.');return {document,file};
}
async function versions(db,businessId,documentId,cursor){
 const document=await find(db,businessId,documentId);
 if(cursor!==undefined&&(typeof cursor!=='string'||!/^[1-9][0-9]{0,9}$/.test(cursor)||Number(cursor)>document.version))throw new ApiError(400,'VALIDATION_FAILED','Invalid document version cursor.');
 const [rows]=await db.execute(`SELECT v.version,v.resource_revision AS resourceRevision,v.disclosure_stage AS stage,v.created_at AS createdAt,f.public_id AS fileId,f.display_filename AS filename,f.byte_size AS byteSize,f.sha256 FROM business_evidence_versions v JOIN protected_files f ON f.id=v.file_id WHERE v.document_id=? ${cursor?'AND v.version < ?':''} ORDER BY v.version DESC LIMIT 21`,cursor?[document.internalId,cursor]:[document.internalId]);
 return {documentId:document.id,active:Boolean(document.active),items:rows.slice(0,20),nextCursor:rows.length>20?String(rows[19].version):null};
}
module.exports={list,find,create,append,content,versions};
