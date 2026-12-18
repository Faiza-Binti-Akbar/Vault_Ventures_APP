const express = require('express');
const { ApiError } = require('../../middleware/api-error');
const { participantAuth } = require('../auth/auth.controller');
const { getConnectionDisclosure, getConnectionDisclosureHistory, listRequests, mutate, mutateAdvanced } = require('./repository');
const protectedDocuments = require('./protected-documents');
const businessFiles = require('../businesses/business.files');
const fileStorage = require('../businesses/business.file-storage');

const REQUIRED_MIGRATION = '20261217120000_participant_stage4_and_entitlement_recheck';

function createDisclosureRouter({ db, authenticate = participantAuth } = {}) {
  const database = db ?? { execute: (...args) => require('../../config/database').execute(...args),
    getConnection: (...args) => require('../../config/database').getConnection(...args) };
  const router = express.Router();
  router.use(authenticate);
  router.use((_req,res,next)=>{res.set('Cache-Control','private, no-store');next();});
  router.use(async(_req,_res,next)=>{
    try {
      const [rows]=await database.execute('SELECT version FROM schema_migrations WHERE version=? LIMIT 1',[REQUIRED_MIGRATION]);
      if(rows.length!==1) throw new ApiError(503,'DISCLOSURE_SCHEMA_REQUIRED','Disclosure services are unavailable until the approved Participant migration is installed.');
      next();
    } catch(error){next(error);}
  });

  router.get('/connections/:connectionId/disclosure',async(req,res,next)=>{
    try{res.status(200).json({data:await getConnectionDisclosure(database,req,req.params.connectionId),meta:{requestId:req.requestId}});}
    catch(error){next(error);}
  });
  router.get('/connections/:connectionId/documents',async(req,res,next)=>{
    try{res.status(200).json({data:await protectedDocuments.list(database,req),meta:{requestId:req.requestId}});}
    catch(error){next(error);}
  });
  router.get('/connections/:connectionId/documents/:documentId/content',async(req,res,next)=>{
    try{
      const result=await protectedDocuments.content(database,req,async row=>
        fileStorage.content(await businessFiles.directory(req,true),{storage_key:row.storageKey,sha256:row.sha256,byteSize:Number(row.byteSize)}));
      res.status(200).set({'Cache-Control':'private, no-store','Content-Type':result.mimeType,'X-Content-Type-Options':'nosniff',
        'Content-Disposition':`attachment; filename="${result.filename}"`}).send(result.bytes);
    }catch(error){next(error);}
  });
  router.get('/connections/:connectionId/disclosure/history',async(req,res,next)=>{
    try{res.status(200).json({data:await getConnectionDisclosureHistory(database,req,req.params.connectionId),meta:{requestId:req.requestId}});}
    catch(error){next(error);}
  });
  for(const action of ['request','grant','decline','revoke']) router.post(`/connections/:connectionId/disclosure/${action}`,
    async(req,res,next)=>{
      try {
        const result=await mutate(database,req,action);
        res.status(action==='request'&&!result.duplicate?201:200).json({data:result.disclosure,meta:{requestId:req.requestId,duplicate:result.duplicate}});
      } catch(error){next(error);}
    });
  for(const [path,action] of [['stage3/reevaluate','stage3-reevaluate'],['stage4/authorize','stage4-authorize'],['stage4/revoke','stage4-revoke']])
    router.post(`/connections/:connectionId/disclosure/${path}`,async(req,res,next)=>{
      try{const result=await mutateAdvanced(database,req,action);res.status(200).json({data:result.disclosure,meta:{requestId:req.requestId,duplicate:result.duplicate}});}
      catch(error){next(error);}
    });
  router.get('/businesses/:businessId/disclosure-requests',async(req,res,next)=>{
    try{res.status(200).json({data:await listRequests(database,req),meta:{requestId:req.requestId}});}
    catch(error){next(error);}
  });
  return router;
}

module.exports={REQUIRED_MIGRATION,createDisclosureRouter};
