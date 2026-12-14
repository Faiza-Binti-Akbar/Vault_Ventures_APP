const { createHash,createHmac,randomUUID,timingSafeEqual }=require('node:crypto');
const express=require('express');
const {ApiError}=require('../../middleware/api-error');
const {participantAuth}=require('../auth/auth.controller');
const {accountRoles,resolveRole}=require('../profiles/profile.roles');
const {currentBusinessConsent}=require('../matching/routes');
const {snapshotFromRow}=require('../discovery/businesses');
const {consentState,DISCOVERY_PURPOSE}=require('../discovery/participant-consent');
const {loadPublicProfiles,testFixturesEnabled,eligibleBusiness}=require('../discovery/participant-profiles');

const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const MAX_LIMIT=20;
function invalid(message,field='query'){throw new ApiError(400,'VALIDATION_FAILED',message,[{field,message}]);}
function secret(){const value=process.env.JWT_ACCESS_SECRET;return typeof value==='string'&&value.length>=32?value:null;}
async function actorFor(db,req){
  const accountId=req.auth?.participant?.account_db_id;if(!Number.isSafeInteger(accountId)||accountId<1)throw new ApiError(401,'UNAUTHENTICATED','Participant session required.');
  const [role]=resolveRole(await accountRoles(db,accountId));if(!role||!['founder','investor','professional'].includes(role.role_code))throw new ApiError(403,'FORBIDDEN','Saved items are unavailable for this workspace.');
  const [[account]]=await db.execute('SELECT status FROM accounts WHERE id=?',[accountId]);if(account?.status!=='active')throw new ApiError(403,'ACCOUNT_SUSPENDED','Account is unavailable.');
  return {accountId,roleId:role.id,role:role.role_code};
}
async function withActorTransaction(db,req,fn){
  const c=await db.getConnection();try{await c.beginTransaction();const actor=await actorFor(c,req);await c.execute('SELECT id FROM account_roles WHERE id=? AND account_id=? FOR UPDATE',[actor.roleId,actor.accountId]);const result=await fn(c,actor);await c.commit();return result;}
  catch(e){await c.rollback().catch(()=>{});throw e;}finally{c.release();}
}
function encodeCursor(payload,key){const body=Buffer.from(JSON.stringify(payload)).toString('base64url');return `${body}.${createHmac('sha256',key).update(body).digest('base64url')}`;}
function decodeCursor(value,key,scope){if(typeof value!=='string'||value.length>2048||!/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(value))invalid('Invalid or expired cursor.','cursor');const[body,sig]=value.split('.');let p,s;try{p=JSON.parse(Buffer.from(body,'base64url').toString('utf8'));s=Buffer.from(sig,'base64url');}catch{invalid('Invalid or expired cursor.','cursor');}const h=createHmac('sha256',key).update(body).digest();if(s.length!==h.length||!timingSafeEqual(s,h)||p?.v!==1||p.scope!==scope||!/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d\.\d{6}$/.test(p.createdAt??'')||!UUID.test(p.id??''))invalid('Invalid or expired cursor.','cursor');return p;}
async function ownedContext(db,actor,businessPublicId,requireEligible){
  const [[b]]=await db.execute(`SELECT b.id,b.public_id AS publicId FROM businesses b JOIN account_roles r ON r.id=b.owner_account_role_id
    WHERE b.public_id=? AND r.account_id=? AND r.id=? AND r.role_code='founder' AND r.removed_at IS NULL LIMIT 1`,[businessPublicId,actor.accountId,actor.roleId]);
  if(!b)throw new ApiError(404,'NOT_FOUND','Saved item not found.');
  if(requireEligible){const state=await eligibleBusiness(db,actor,businessPublicId);if(!state)return null;return state;}
  return b;
}
async function visibleBusiness(db,actor,businessPublicId){
  const [rows]=await db.execute(`SELECT b.public_id AS businessId,s.snapshot_json AS snapshotJson,s.snapshot_sha256 AS snapshotHash
    FROM businesses b JOIN account_roles owner_role ON owner_role.id=b.owner_account_role_id JOIN accounts owner ON owner.id=owner_role.account_id
    JOIN business_submissions s ON s.business_id=b.id WHERE b.public_id=? AND b.status='published' AND s.status='approved'
      AND s.projection_version='business-teaser-v1' AND s.content_revision=b.content_revision
      AND s.id=(SELECT MAX(last.id) FROM business_submissions last WHERE last.business_id=b.id)
      AND owner_role.role_code='founder' AND owner_role.removed_at IS NULL AND owner.status='active' AND owner.id<>? LIMIT 1`,[businessPublicId,actor.accountId]);
  if(!rows.length)return null;return snapshotFromRow(rows[0]);
}
async function targetProfile(db,accountPublicId,role,lock=false){
  const table=role==='investor'?'investor_profiles':role==='professional'?'professional_profiles':null;
  if(!table||!UUID.test(accountPublicId??''))return null;
  const [[row]]=await db.execute(`SELECT a.id AS accountId,a.public_id AS accountPublicId,a.status,ar.id AS accountRoleId,ar.role_code,
      a.display_name AS displayName,${role==='investor'?'p.headline':'p.professional_title'} AS headline,p.bio,p.id AS profileId
    FROM accounts a JOIN account_roles ar ON ar.account_id=a.id JOIN ${table} p ON p.account_role_id=ar.id
    WHERE a.public_id=? AND ar.role_code=? AND ar.removed_at IS NULL LIMIT 1${lock?' FOR UPDATE':''}`,[accountPublicId,role]);
  if(!row||row.status!=='active')return null;
  const consent=await consentState(db,row.accountRoleId,DISCOVERY_PURPOSE);if(!consent.granted)return null;
  return row;
}
async function visibleBusinessTargets(db,bookmarks,actor){
  const ids=bookmarks.map(row=>Number(row.targetBusinessId)).filter(Number.isSafeInteger);
  if(!ids.length)return new Map();
  const marks=ids.map(()=>'?').join(',');
  const [rows]=await db.execute(`SELECT b.id AS internalBusinessId,b.public_id AS businessId,
      s.snapshot_json AS snapshotJson,s.snapshot_sha256 AS snapshotHash
    FROM businesses b JOIN account_roles r ON r.id=b.owner_account_role_id JOIN accounts a ON a.id=r.account_id
    JOIN business_submissions s ON s.business_id=b.id
    WHERE b.id IN (${marks}) AND b.status='published' AND s.status='approved'
      AND s.projection_version='business-teaser-v1' AND s.content_revision=b.content_revision
      AND s.id=(SELECT MAX(last.id) FROM business_submissions last WHERE last.business_id=b.id)
      AND r.role_code='founder' AND r.removed_at IS NULL AND a.status='active' AND a.id<>?`,[...ids,actor.accountId]);
  return new Map(rows.map(row=>[Number(row.internalBusinessId),snapshotFromRow(row)]));
}
async function visibleBookmarkProfiles(db,bookmarks,role){
  if(!bookmarks.length)return new Map();
  const ids=bookmarks.map(row=>Number(row.targetAccountRoleId)).filter(Number.isSafeInteger);
  if(!ids.length)return new Map();
  const marks=ids.map(()=>'?').join(',');
  const table=role==='investor'?'investor_profiles':'professional_profiles';
  const headline=role==='investor'?'p.headline':'p.professional_title';
  const [rows]=await db.execute(`SELECT ar.id AS accountRoleId,ar.role_code,a.public_id AS accountPublicId,
      a.display_name AS displayName,${headline} AS headline,p.bio,p.id AS profileId,
      a.id AS accountId,a.status
    FROM account_roles ar JOIN accounts a ON a.id=ar.account_id JOIN ${table} p ON p.account_role_id=ar.id
    WHERE ar.id IN (${marks}) AND ar.role_code=? AND ar.removed_at IS NULL AND a.status='active'
      AND EXISTS (SELECT 1 FROM participant_discoverability_consent_events c
        WHERE c.account_role_id=ar.id AND c.role_code=ar.role_code AND c.purpose_code=?
          AND c.event_type='grant' AND c.disclosure_version=?
          AND c.id=(SELECT MAX(last.id) FROM participant_discoverability_consent_events last
            WHERE last.account_role_id=c.account_role_id AND last.purpose_code=c.purpose_code))`,
  [...ids,role,DISCOVERY_PURPOSE,'participant-discovery-v1']);
  const profiles=await loadPublicProfiles(db,rows,role);
  return new Map(rows.map((row,index)=>[Number(row.accountRoleId),profiles[index]]));
}
async function latestEpoch(db){const[[r]]=await db.execute('SELECT COALESCE(MAX(id),0) AS epoch FROM participant_discoverability_consent_events');return Number(r.epoch);}

function createBookmarksRouter({db,authenticate=participantAuth}={}){
  const database=db??{execute:(...a)=>require('../../config/database').execute(...a),getConnection:(...a)=>require('../../config/database').getConnection(...a)};
  const router=express.Router();router.use(authenticate);router.use((_req,res,next)=>{res.set('Cache-Control','private, no-store');next();});

  router.get('/',async(req,res,next)=>{
    try{
      const actor=await actorFor(database,req);const allowed=actor.role==='founder'?['businessId','cursor','limit']:['cursor','limit'];
      for(const[k,v]of Object.entries(req.query))if(!allowed.includes(k)||typeof v!=='string')invalid('Unsupported or repeated saved-item parameter.',k);
      const limitText=req.query.limit??'10';if(!/^(?:[1-9]|1\d|20)$/.test(limitText))invalid(`Page size must be 1..${MAX_LIMIT}.`,'limit');
      let contextId=null;
      if(actor.role==='founder'){if(!UUID.test(req.query.businessId??''))invalid('Select the Business that owns these saved counterparties.','businessId');const context=await ownedContext(database,actor,req.query.businessId,false);contextId=context.id;}
      const scope=`${actor.accountId}:${actor.roleId}:${contextId??0}`;const key=secret();if(!key)throw new ApiError(503,'BOOKMARKS_UNAVAILABLE','Saved items are temporarily unavailable.');
      const cursor=req.query.cursor?decodeCursor(req.query.cursor,key,scope):null;
      const epoch=await latestEpoch(database);
      const [rows]=await database.execute(`SELECT id,public_id AS bookmarkId,target_type AS targetType,target_business_id AS targetBusinessId,
          target_account_role_id AS targetAccountRoleId,DATE_FORMAT(created_at,'%Y-%m-%d %H:%i:%s.%f') AS createdAt
        FROM participant_bookmarks WHERE owner_account_id=? AND owner_account_role_id=? AND owner_role_code=?
          AND ${actor.role==='founder'?'founder_business_id=?':'founder_business_id IS NULL'}
          ${cursor?'AND (created_at<? OR (created_at=? AND public_id<?))':''}
        ORDER BY created_at DESC,public_id DESC LIMIT ?`,[actor.accountId,actor.roleId,actor.role,...(actor.role==='founder'?[contextId]:[]),...(cursor?[cursor.createdAt,cursor.createdAt,cursor.id]:[]),Number(limitText)+1]);
      const pageRows=rows.slice(0,Number(limitText));
      const businessTargets=await visibleBusinessTargets(database,pageRows.filter(row=>row.targetType==='business'),actor);
      const profileTargets=new Map();
      for(const role of ['investor','professional']){
        const targets=await visibleBookmarkProfiles(database,pageRows.filter(row=>row.targetType===role),role);
        for(const [id,target] of targets)profileTargets.set(id,target);
      }
      const results=pageRows.map(row=>{
        const base={bookmarkId:row.bookmarkId,targetType:row.targetType,createdAt:row.createdAt};
        const target=row.targetType==='business'?businessTargets.get(Number(row.targetBusinessId)):
          profileTargets.get(Number(row.targetAccountRoleId));
        return target?{...base,available:true,target}:{...base,available:false,target:null};
      });
      if(await latestEpoch(database)!==epoch)throw new ApiError(409,'BOOKMARK_SCOPE_CHANGED','Saved-item visibility changed. Reload the list.');
      const last=pageRows.at(-1);const nextCursor=rows.length>Number(limitText)&&last?encodeCursor({v:1,scope,createdAt:last.createdAt,id:last.bookmarkId},key):null;
      return res.status(200).json({data:{items:results,nextCursor},meta:{requestId:req.requestId}});
    }catch(error){next(error);}
  });

  router.put('/',async(req,res,next)=>{
    try{
      const result=await withActorTransaction(database,req,async(db,actor)=>{
        if(Object.keys(req.body??{}).sort().join(',')!== (actor.role==='founder'?'businessId,targetAccountId,targetType':'targetId,targetType'))invalid('Provide exactly the target and required Business context.');
        let targetBusinessId=null,targetRoleId=null,founderBusinessId=null,scopePublicId=null;
        if(actor.role==='founder'){
          if(!['investor','professional'].includes(req.body.targetType)||!UUID.test(req.body.targetAccountId??'')||!UUID.test(req.body.businessId??''))invalid('Choose an Investor or Professional and an eligible Business.');
          const context=await ownedContext(db,actor,req.body.businessId,true);if(!context)throw new ApiError(409,'BUSINESS_NOT_ELIGIBLE','Business is not eligible for saved counterparties.');
          const profile=await targetProfile(db,req.body.targetAccountId,req.body.targetType,true);if(!profile)throw new ApiError(404,'NOT_FOUND','Participant is not currently discoverable.');
          targetRoleId=profile.accountRoleId;founderBusinessId=context.id;scopePublicId=context.publicId;
        }else{
          if(req.body.targetType!=='business'||!UUID.test(req.body.targetId??''))invalid('Investors and Professionals can save an eligible Business.');
          const target=await visibleBusiness(database,actor,req.body.targetId);if(!target)throw new ApiError(404,'NOT_FOUND','Business is not currently discoverable.');
          const [[internal]]=await db.execute('SELECT id FROM businesses WHERE public_id=?',[req.body.targetId]);targetBusinessId=internal.id;
        }
        await db.execute(`INSERT INTO participant_bookmarks
          (public_id,owner_account_id,owner_account_role_id,owner_role_code,target_type,target_business_id,target_account_role_id,founder_business_id)
          VALUES(?,?,?,?,?,?,?,?) ON DUPLICATE KEY UPDATE id=LAST_INSERT_ID(id)`,[randomUUID(),actor.accountId,actor.roleId,actor.role,
          req.body.targetType,targetBusinessId,targetRoleId,founderBusinessId]);
        const [rows]=await db.execute(`SELECT public_id AS bookmarkId FROM participant_bookmarks WHERE owner_account_id=? AND owner_account_role_id=?
          AND owner_role_code=? AND target_type=? AND ${targetBusinessId?'target_business_id=?':'target_account_role_id=? AND founder_business_id=?'} LIMIT 1`,
        [actor.accountId,actor.roleId,actor.role,req.body.targetType,...(targetBusinessId?[targetBusinessId]:[targetRoleId,founderBusinessId])]);
        return {bookmarkId:rows[0].bookmarkId,targetType:req.body.targetType,scopeBusinessId:scopePublicId};
      });
      return res.status(200).json({data:result,meta:{requestId:req.requestId}});
    }catch(error){next(error);}
  });

  router.delete('/:bookmarkId',async(req,res,next)=>{
    try{
      const actor=await actorFor(database,req);if(!UUID.test(req.params.bookmarkId))return res.status(204).end();
      const allowed=actor.role==='founder'?['businessId']:[];for(const[k,v]of Object.entries(req.query))if(!allowed.includes(k)||typeof v!=='string')invalid('Unsupported saved-item removal parameter.',k);
      let contextId=null;if(actor.role==='founder'){if(!UUID.test(req.query.businessId??''))invalid('Provide the original Business context.','businessId');contextId=(await ownedContext(database,actor,req.query.businessId,false)).id;}
      await database.execute(`DELETE FROM participant_bookmarks WHERE public_id=? AND owner_account_id=? AND owner_account_role_id=? AND owner_role_code=?
        AND ${actor.role==='founder'?'founder_business_id=?':'founder_business_id IS NULL'}`,[req.params.bookmarkId,actor.accountId,actor.roleId,actor.role,...(actor.role==='founder'?[contextId]:[])]);
      return res.status(204).end();
    }catch(error){next(error);}
  });
  return router;
}

module.exports={createBookmarksRouter,actorFor,visibleBusiness,targetProfile,ownedContext,encodeCursor,decodeCursor};
