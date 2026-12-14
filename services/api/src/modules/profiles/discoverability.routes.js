const express = require('express');
const { ApiError } = require('../../middleware/api-error');
const { participantAuth } = require('../auth/auth.controller');
const { accountRoles, resolveRole } = require('./profile.roles');
const DISCOVERABILITY_MIGRATION = '20261214130000_participant_discovery_bookmarks';
const { consentState, appendConsent, DISCLOSURES, DISCOVERY_PURPOSE, MATCH_CANDIDATE_PURPOSE,
  DISCLOSURE_VERSION, MATCH_CANDIDATE_VERSION } = require('../discovery/participant-consent');
const { loadPublicProfiles } = require('../discovery/participant-profiles');

function invalid(message, field = 'body') { throw new ApiError(400,'VALIDATION_FAILED',message,[{field,message}]); }

async function actorFor(db,req) {
  const accountId=req.auth?.participant?.account_db_id;
  if(!Number.isSafeInteger(accountId)||accountId<1) throw new ApiError(401,'UNAUTHENTICATED','Participant session required.');
  const [role]=resolveRole(await accountRoles(db,accountId));
  if(!role||!['investor','professional'].includes(role.role_code)) throw new ApiError(403,'FORBIDDEN','Discoverability controls are available to Investors and Skilled Professionals.');
  const [[account]]=await db.execute('SELECT status FROM accounts WHERE id=? LIMIT 1',[accountId]);
  if(account?.status!=='active') throw new ApiError(403,'ACCOUNT_SUSPENDED','Account is unavailable.');
  return {accountId,roleId:role.id,role:role.role_code};
}

async function schemaReady(db) {
  const [rows]=await db.execute('SELECT version FROM schema_migrations WHERE version=? LIMIT 1',[DISCOVERABILITY_MIGRATION]);
  return rows.length===1;
}

async function withLockedActor(db,req,fn) {
  const connection=await db.getConnection();
  try {
    await connection.beginTransaction();
    const [[account]]=await connection.execute('SELECT status FROM accounts WHERE id=? FOR UPDATE',[req.auth?.participant?.account_db_id]);
    if(account?.status!=='active') throw new ApiError(403,'ACCOUNT_SUSPENDED','Account is unavailable.');
    const actor=await actorFor(connection,req);
    const result=await fn(connection,actor);
    await connection.commit();
    return result;
  } catch(error) { await connection.rollback().catch(()=>{}); throw error; }
  finally { connection.release(); }
}

async function ownPreview(db,actor) {
  const table=actor.role==='investor'?'investor_profiles':'professional_profiles';
  const headline=actor.role==='investor'?'p.headline':'p.professional_title';
  const [[row]]=await db.execute(`SELECT a.public_id AS accountPublicId,a.display_name AS displayName,${headline} AS headline,
      p.bio,ar.id AS accountRoleId,p.id AS profileId FROM accounts a JOIN account_roles ar ON ar.account_id=a.id
      JOIN ${table} p ON p.account_role_id=ar.id WHERE a.id=? AND ar.id=? AND ar.role_code=? AND ar.removed_at IS NULL LIMIT 1`,
  [actor.accountId,actor.roleId,actor.role]);
  if(!row) throw new ApiError(404,'PROFILE_NOT_FOUND','Profile is unavailable.');
  return (await loadPublicProfiles(db,[row],actor.role))[0];
}

function createDiscoverabilityRouter({db,authenticate=participantAuth}={}) {
  const database=db??{execute:(...args)=>require('../../config/database').execute(...args),getConnection:(...args)=>require('../../config/database').getConnection(...args)};
  const router=express.Router();
  router.use(authenticate);
  router.use((_req,res,next)=>{res.set('Cache-Control','private, no-store');next();});

  router.get('/consents',async(req,res,next)=>{
    try {
      if(Object.keys(req.query).length) invalid('Discoverability consent does not accept query parameters.','query');
      const actor=await actorFor(database,req);
      if(!(await schemaReady(database))) throw new ApiError(503,'DISCOVERABILITY_UNAVAILABLE','Discoverability controls are temporarily unavailable.');
      const [generalDiscovery,matchCandidate]=await Promise.all([
        consentState(database,actor.roleId,DISCOVERY_PURPOSE),consentState(database,actor.roleId,MATCH_CANDIDATE_PURPOSE),
      ]);
      return res.status(200).json({data:{role:actor.role,consents:{generalDiscovery,matchCandidate},disclosures:{
        generalDiscovery:DISCLOSURES[DISCOVERY_PURPOSE],matchCandidate:DISCLOSURES[MATCH_CANDIDATE_PURPOSE],
        ownRecommendations:'Receiving your own Business recommendations uses a separate existing Phase 05.2 consent in Matches.'
      }},meta:{requestId:req.requestId}});
    } catch(error){next(error);}
  });

  router.get('/preview',async(req,res,next)=>{
    try {
      if(Object.keys(req.query).length) invalid('Profile preview does not accept query parameters.','query');
      const actor=await actorFor(database,req);
      if(!(await schemaReady(database))) throw new ApiError(503,'DISCOVERABILITY_UNAVAILABLE','Discoverability preview is temporarily unavailable.');
      return res.status(200).json({data:{role:actor.role,fields:await ownPreview(database,actor),fieldAllowlist:actor.role==='investor'
        ? ['displayName','headline','bio','industries'] : ['displayName','headline','bio','skills','industries']},meta:{requestId:req.requestId}});
    } catch(error){next(error);}
  });

  router.put('/consents',async(req,res,next)=>{
    try {
      const result=await withLockedActor(database,req,async(connection,actor)=>{
        if(!(await schemaReady(connection))) throw new ApiError(503,'DISCOVERABILITY_UNAVAILABLE','Discoverability controls are temporarily unavailable.');
        const purpose=req.body?.purpose;
        const version=purpose===DISCOVERY_PURPOSE?DISCLOSURE_VERSION:purpose===MATCH_CANDIDATE_PURPOSE?MATCH_CANDIDATE_VERSION:null;
        if(req.body?.confirm!==true||!version||req.body?.disclosureVersion!==version||Object.keys(req.body??{}).some(key=>!['confirm','purpose','disclosureVersion'].includes(key))) {
          invalid('Review and accept the current disclosure for exactly one consent purpose.');
        }
        const existing=await consentState(connection,actor.roleId,purpose);
        if(existing.granted) return {status:'granted',purpose,disclosureVersion:version};
        await appendConsent(connection,actor,purpose,'grant');
        return {status:'granted',purpose,disclosureVersion:version};
      });
      return res.status(200).json({data:result,meta:{requestId:req.requestId}});
    } catch(error){next(error);}
  });

  router.delete('/consents',async(req,res,next)=>{
    try {
      if(Object.keys(req.query).sort().join(',')!=='purpose'||![DISCOVERY_PURPOSE,MATCH_CANDIDATE_PURPOSE].includes(req.query.purpose)) invalid('Choose one discoverability purpose to withdraw.','purpose');
      const purpose=req.query.purpose;
      const result=await withLockedActor(database,req,async(connection,actor)=>{
        if(!(await schemaReady(connection))) throw new ApiError(503,'DISCOVERABILITY_UNAVAILABLE','Discoverability controls are temporarily unavailable.');
        const current=await consentState(connection,actor.roleId,purpose);
        if(current.status!=='withdrawn') await appendConsent(connection,actor,purpose,'revoke');
        return {status:'withdrawn',purpose,disclosureVersion:current.version};
      });
      return res.status(200).json({data:result,meta:{requestId:req.requestId}});
    } catch(error){next(error);}
  });
  return router;
}

module.exports={createDiscoverabilityRouter,actorFor,ownPreview,schemaReady};

