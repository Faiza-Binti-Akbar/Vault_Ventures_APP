const {ApiError}=require('../../../middleware/api-error');
const repository=require('./repository');
const service=require('./service');
const storage=require('../business.file-storage');
const evidence=require('../business.evidence');
function mount(router,operation,findBusiness,files){
 const base='/:businessId/documents';
 const check=req=>{if(!files.pdfAllowed(req))throw new ApiError(404,'NOT_FOUND','Document collection is unavailable.');};
 const scoped=handler=>operation(async(req,db,owner,lifecycle)=>{check(req);const business=await findBusiness(db,owner,req.params.businessId,req.method!=='GET');return handler(req,db,owner,business,lifecycle);});
 router.get(base,scoped(async(req,db,_owner,b)=>({data:await repository.list(db,b,req.query.cursor)})));
 router.get(base+'/:documentId/versions',scoped(async(req,db,_owner,b)=>({data:await repository.versions(db,b.internalId,req.params.documentId,req.query.cursor)})));
 router.get(base+'/:documentId/:fileId/content',scoped(async(req,db,_owner,b)=>{
   const {document,file}=await repository.content(db,b.internalId,req.params.documentId,req.params.fileId);
   const content=await storage.content(await files.directory(req,true),file);
   await evidence.recordAccess(db,b.internalId,file.internalId,req.auth.participant.account_db_id,document.kind);
   return {content,headers:{'Content-Type':'application/pdf','X-Content-Type-Options':'nosniff','Content-Disposition':`attachment; filename="${file.filename}"`}};
 }));
 const mutate=uploading=>operation(async(req,db,owner,lifecycle)=>{
   check(req);return service.mutate(req,db,owner,await findBusiness(db,owner,req.params.businessId,true),lifecycle,files);
 },uploading?{
   preflight:async(req,db,owner)=>{check(req);await service.preflight(req,db,await findBusiness(db,owner,req.params.businessId));},
   prepare:req=>files.prepareUpload(req,true),
 }:undefined);
 router.post(base+'/:target',files.limited,mutate(true));
 router.put(base+'/:target',files.limited,mutate(true));
 router.delete(base+'/:target',files.limited,mutate(false));
}
module.exports={mount};
