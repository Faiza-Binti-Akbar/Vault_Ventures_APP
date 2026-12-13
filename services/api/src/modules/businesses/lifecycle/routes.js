const {ApiError}=require('../../../middleware/api-error');
const service=require('./service'); const repository=require('./repository'); const {project}=require('./projection');
function mount(router,operation,findBusiness) {
  const scoped=(handler)=>operation(async(req,db,owner)=>handler(req,db,owner,await findBusiness(db,owner,req.params.businessId,true)));
  const base='/:businessId';
  router.get(base+'/publication-eligibility',scoped(async(_req,db,owner,b)=>({data:{...await service.inspect(db,owner,b),revision:b.revision}})));
  router.get(base+'/preview',scoped(async(_req,_db,_owner,b)=>({data:{projectionVersion:'business-teaser-v1',projection:project(b),revision:b.revision,notice:'Private preview. Funding, skills, media, documents and Readiness answers are excluded.'}})));
  router.get(base+'/lifecycle',scoped(async(_req,db,owner,b)=>({data:{status:b.status,revision:b.revision,contentRevision:b.contentRevision,lifecycleRevision:b.lifecycleRevision,eligibility:await service.inspect(db,owner,b),actions:b.status==='pending_review'?['withdraw']:['draft','rejected'].includes(b.status)?['submit']:[],adminReviewAvailable:false}})));
  router.get(base+'/lifecycle/history',scoped(async(req,db,_owner,b)=>{
    const limit=Number(req.query.limit??20); if(!Number.isInteger(limit)||limit<1||limit>50) throw new ApiError(400,'VALIDATION_FAILED','Limit must be 1–50.');
    let anchor;
    if(req.query.cursor){const [[row]]=await db.execute('SELECT id FROM business_status_events WHERE business_id=? AND public_id=?',[b.internalId,req.query.cursor]);if(!row) throw new ApiError(404,'NOT_FOUND','History cursor not found.');anchor=row.id;}
    const rows=await repository.history(db,b.internalId,limit+1,anchor);return {data:rows.slice(0,limit),page:{nextCursor:rows.length>limit?rows[limit-1].id:null}};
  }));
  for(const [method,path,action] of [['post','/submissions','submit'],['post','/withdrawal','withdraw'],['post','/publication','publish'],['delete','/publication','unpublish']]) router[method](base+path,scoped(async(req,db,owner,b)=>({status:action==='submit'?202:200,data:await service.transition(req,db,owner,b,action)})));
}
module.exports={mount};
