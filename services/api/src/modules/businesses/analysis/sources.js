const {createHash}=require('node:crypto');
const {ApiError}=require('../../../middleware/api-error');
const readiness=require('../readiness/repository');
const fields=['businessName','description','industryLabel','stageLabel','location','businessModelSummary','marketCompetitionSummary','tractionValidationSummary','problemStatement','proposedSolution','targetCustomer','revenueMethod','industryDetail','stageDetail'];
function selection(body){
 if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).some(key=>!['selectedFields','includeReadiness'].includes(key))||!Array.isArray(body.selectedFields)||body.selectedFields.length>fields.length||new Set(body.selectedFields).size!==body.selectedFields.length||body.selectedFields.some(field=>!fields.includes(field))||(body.includeReadiness!==undefined&&typeof body.includeReadiness!=='boolean'))throw new ApiError(400,'VALIDATION_FAILED','Select distinct permitted analysis source fields.');
 return [...body.selectedFields].sort();
}
async function preview(db,business,body){
 const selected=selection(body);
 const source={business:Object.fromEntries(selected.map(field=>[field,business[field]??null]))};
 let readinessNotice=null;
 if(body.includeReadiness){
   const [summary]=await readiness.summaries(db,[business]);
   if(['current','incomplete'].includes(summary.status)){
     const result=await readiness.detail(db,await readiness.findAssessment(db,business.internalId,summary.assessmentId));
     source.readiness={assessmentId:result.id,rubricVersion:result.rubricVersion,overallScore:result.overallScore,incomplete:result.incomplete,factors:result.factors.map(({code,score,weightBps,incomplete,weak,missing})=>({code,score,weightBps,incomplete,weak,missing})),recommendations:result.recommendations};
   }else readinessNotice='A saved current assessment is required for Readiness insight sources. No stale result is selected.';
 }
 const snapshot={version:'analysis-source-preview-v1',contentRevision:business.contentRevision,source};
 return {...snapshot,sourceHash:createHash('sha256').update(JSON.stringify({version:snapshot.version,source})).digest('hex'),readinessNotice,providerAvailable:false,consentRecorded:false,consentRequiredBeforeProviderUse:true,notice:'Private source preview only. No data was sent to an AI provider. Provider/model and data-use policy approval remain required.'};
}
function mount(router,operation,findBusiness){router.post('/:businessId/analysis/source-preview',operation(async(req,db,owner)=>({data:await preview(db,await findBusiness(db,owner,req.params.businessId),req.body)})));}
module.exports={fields,selection,preview,mount};
