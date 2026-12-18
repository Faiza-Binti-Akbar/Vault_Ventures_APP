import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useAuth } from '../../../auth/AuthContext';
import { Notice } from '../../../components/Notice';
import { ProtectedDocumentAccess } from '../../../workspace/ProtectedDocumentAccess';
import { stage3AccessMessage, stage4AccessMessage } from '../../../services/relationshipDisclosureCopy';
import { colors, radius, spacing } from '../../../theme';
import { authorizeStage4, closeConnection, declineDisclosure, getConnection, getConnectionDisclosure, getConnectionDisclosureHistory, grantDisclosure, reevaluateStage3, requestDisclosure, revokeDisclosure, revokeStage4,
  getConnectionNda, initiateNda, listConnectionNdaRequests, type Connection, type ConnectionDisclosure, type ConnectionNda,
  type DisclosureEvent, type NdaRequestSummary } from '../../../services/relationshipApi';

const TEASER = new Set(['id','businessName','description','industry','industryLabel','businessStage','stageLabel','location','businessModelSummary','marketCompetitionSummary','tractionValidationSummary']);

export default function ConnectionDetailScreen() {
  const { authenticatedFetch } = useAuth();
  const { connectionId } = useLocalSearchParams<{ connectionId: string }>();
  const [item,setItem]=useState<Connection>(); const [access,setAccess]=useState<ConnectionDisclosure>();
  const [nda,setNda]=useState<ConnectionNda>(); const [ndaError,setNdaError]=useState(''); const [olderNda,setOlderNda]=useState<NdaRequestSummary[]>([]); const [ndaHistoryLoading,setNdaHistoryLoading]=useState(false);
  const [olderHistory,setOlderHistory]=useState<DisclosureEvent[]>([]); const [historyLoading,setHistoryLoading]=useState(false); const [historyError,setHistoryError]=useState('');
  const [reason,setReason]=useState(''); const [loading,setLoading]=useState(true); const [busy,setBusy]=useState(false); const [error,setError]=useState('');
  const ticket=useRef(0);
  const load=useCallback(async()=>{
    const current=++ticket.current; setLoading(true);setError('');setItem(undefined);setAccess(undefined);setNda(undefined);setNdaError('');setOlderNda([]);setOlderHistory([]);setHistoryError('');
    try{const [connection,disclosure]=await Promise.all([getConnection(authenticatedFetch,connectionId),getConnectionDisclosure(authenticatedFetch,connectionId)]);
      if(current===ticket.current){setItem(connection);setAccess(disclosure);}
      try{const agreement=await getConnectionNda(authenticatedFetch,connectionId);if(current===ticket.current)setNda(agreement);}
      catch(e){if(current===ticket.current)setNdaError(e instanceof Error?e.message:'NDA status could not be loaded.');}}
    catch(e){if(current===ticket.current)setError(e instanceof Error?e.message:'Connection could not be loaded.');}
    finally{if(current===ticket.current)setLoading(false);}
  },[authenticatedFetch,connectionId]);
  useFocusEffect(useCallback(()=>{void load();return()=>{ticket.current+=1;};},[load]));
  async function act(action:()=>Promise<unknown>){if(busy)return;setBusy(true);setError('');setAccess(undefined);setNda(undefined);setOlderHistory([]);setOlderNda([]);try{await action();await load();}catch(e){const message=e instanceof Error?e.message:'Action could not be completed.';await load();setError(message);}finally{setBusy(false);}}
  async function loadMoreHistory(){
    if(!access?.historyCursor||historyLoading||!connectionId)return;
    const current=ticket.current;setHistoryLoading(true);setHistoryError('');
    try{const page=await getConnectionDisclosureHistory(authenticatedFetch,connectionId,{cursor:access.historyCursor,limit:20});
      if(current===ticket.current){setOlderHistory(previous=>{const seen=new Set([...access.history,...previous].map(event=>event.eventId));return [...previous,...page.items.filter(event=>!seen.has(event.eventId))];});setAccess(previous=>previous?{...previous,historyCursor:page.nextCursor}:previous);}}
    catch(e){if(current===ticket.current)setHistoryError(e instanceof Error?e.message:'Disclosure history could not be loaded.');}
    finally{if(current===ticket.current)setHistoryLoading(false);}
  }
  async function loadMoreNdaHistory(){
    if(!nda?.requests.nextCursor||ndaHistoryLoading||!connectionId)return;const current=ticket.current;setNdaHistoryLoading(true);
    try{const page=await listConnectionNdaRequests(authenticatedFetch,connectionId,{cursor:nda.requests.nextCursor,limit:20});
      if(current===ticket.current){setOlderNda(previous=>{const seen=new Set([...nda.requests.items,...previous].map(x=>x.requestId));return [...previous,...page.items.filter(x=>!seen.has(x.requestId))];});setNda(previous=>previous?{...previous,requests:{...previous.requests,nextCursor:page.nextCursor}}:previous);}}
    catch(e){if(current===ticket.current)setNdaError(e instanceof Error?e.message:'NDA history could not be loaded.');}
    finally{if(current===ticket.current)setNdaHistoryLoading(false);}
  }
  async function retryNdaStatus(){if(!item)return;const current=ticket.current;setNdaError('');setNda(undefined);
    try{const value=await getConnectionNda(authenticatedFetch,item.connectionId);if(current===ticket.current)setNda(value);}
    catch(e){if(current===ticket.current)setNdaError(e instanceof Error?e.message:'NDA status could not be loaded.');}}
  function askClose(){if(!item)return;Alert.alert('Close this Connection?','This prevents future protected access through the relationship. Previously viewed information cannot be recalled.',
    [{text:'Keep active',style:'cancel'},{text:'Close Connection',style:'destructive',onPress:()=>void act(()=>closeConnection(authenticatedFetch,item.connectionId,{expectedRevision:item.revision,...(reason.trim()?{reason}:{})}))}]);}
  function askGrant(){if(!item||!access?.preview)return;const label=access.authorizationState==='granted'?'Confirm updated access':'Grant Stage 2 access';
    Alert.alert(label,'Review the audience-specific fields shown below. Confirmation applies only to this Business, account-role and projection version.',
      [{text:'Cancel',style:'cancel'},{text:label,onPress:()=>void act(()=>grantDisclosure(authenticatedFetch,item.connectionId,{expectedRevision:access.revision,
        projectionVersion:access.preview!.projectionVersion,projectionDigest:access.preview!.projectionDigest}))}]);}
  function askRevoke(){if(!item||!access)return;Alert.alert('Revoke Stage 2 access?','Future protected reads will be denied. Previous authorization events remain recorded.',
    [{text:'Cancel',style:'cancel'},{text:'Revoke access',style:'destructive',onPress:()=>void act(()=>revokeDisclosure(authenticatedFetch,item.connectionId,access.revision))}]);}
  function askStage3Reevaluation(){if(!item||!access?.stage3)return;Alert.alert('Recheck Stage 3 eligibility?',
    'The server will verify this active Connection, current Stage 2 grant, bilateral NDA version and current Tier 1 status. This action does not expose additional fields or files.',
    [{text:'Cancel',style:'cancel'},{text:'Recheck eligibility',onPress:()=>void act(()=>reevaluateStage3(authenticatedFetch,item.connectionId,access.stage3!.latestEventId??null))}]);}
  function askStage4Authorization(){if(!item||!access?.stage4)return;Alert.alert('Authorize Stage 4 for this viewer?',
    `This grants Stage 4 entitlement only to ${item.counterparty?.displayName||item.counterpartyRole} (${item.counterpartyRole}) for ${item.business.name||'this Business'}. No Stage 4 fields or files are currently approved for display.`,
    [{text:'Cancel',style:'cancel'},{text:'Authorize Stage 4',onPress:()=>void act(()=>authorizeStage4(authenticatedFetch,item.connectionId,access.stage4!.latestEventId??null))}]);}
  function askStage4Revocation(){if(!item||!access?.stage4)return;Alert.alert('Revoke Stage 4 authorization?',
    'Future Stage 4 reads will be denied. If Stage 3 still qualifies, access returns to Stage 3. History remains preserved.',
    [{text:'Keep Stage 4',style:'cancel'},{text:'Revoke Stage 4',style:'destructive',onPress:()=>void act(()=>revokeStage4(authenticatedFetch,item.connectionId,access.stage4!.latestEventId??null))}]);}

  return <ScrollView contentContainerStyle={s.page}>
    <Pressable accessibilityRole="button" onPress={()=>router.back()} style={s.back}><Text style={s.backText}>‹  Relationships</Text></Pressable>
    {loading?<ActivityIndicator accessibilityLabel="Loading connection" color={colors.evergreen}/>:null}
    {error?<Notice tone="error" title="Connection unavailable" message={error}/>:null}
    {item?<View style={s.card}>
      <Text style={s.kicker}>{item.status==='active'?'ACTIVE CONNECTION':'CLOSED CONNECTION'}</Text>
      <Text accessibilityRole="header" style={s.title}>{item.business.name||'Business'}</Text>
      <Text style={s.body}>{item.counterparty?.displayName||item.counterpartyRole} · {item.counterpartyRole}</Text>
      <Text style={s.meta}>This access applies only to this Business and this account-role.</Text>
      <Text style={s.meta}>Connected {new Date(item.connectedAt).toLocaleString()}</Text>
      <View style={s.disclosure}>
        <Text accessibilityRole="header" style={s.label}>Disclosure access</Text>
        <Text style={s.stageHeadline}>Current effective stage: {access?.effectiveStage??1} of 4</Text>
        <Text style={s.body}>Authorization: {stateLabel(access?.authorizationState)}</Text>
        <Text style={s.body}>{disclosureExplanation(access?.authorizationState,item.status,access?.staleGrant)}</Text>
        <View accessibilityLiveRegion="polite" style={s.stage3Notice}>
          <Text style={s.stageHeadline}>Stage 3 · {access?.stage3?.status==='active'?'Prerequisites met':access?.stage3?.status==='ready'?'Ready, fields remain restricted':'Locked'}</Text>
          <Text style={s.meta}>Requires this active Connection, current Founder-approved Stage 2 grant, both parties accepting the same immutable NDA version, and current Tier 1 verification for this {item.counterpartyRole} account-role.</Text>
          <Text style={s.meta}>{stage3AccessMessage(access)}</Text>
          {access?.stage3?.canReevaluate?<Pressable accessibilityRole="button" disabled={busy} onPress={askStage3Reevaluation} style={s.secondary}><Text style={s.secondaryText}>Recheck Stage 3 eligibility</Text></Pressable>:null}
        </View>
        <View accessibilityLiveRegion="polite" style={s.stage3Notice}>
          <Text style={s.stageHeadline}>Stage 4 · {access?.stage4?.status==='authorized'?'Authorized for this viewer':access?.stage4?.status==='revoked'?'Revoked':'Locked'}</Text>
          <Text style={s.meta}>{access?.stage4?.reason||'Stage 4 requires current Stage 3 eligibility and explicit authorization by the owning Founder for this Business and account-role.'}</Text>
          <Text style={s.meta}>{stage4AccessMessage(access)}</Text>
          {access?.stage4?.canAuthorize?<Pressable accessibilityRole="button" disabled={busy} onPress={askStage4Authorization} style={s.action}><Text style={s.actionText}>Authorize Stage 4</Text></Pressable>:null}
          {access?.stage4?.canRevoke?<Pressable accessibilityRole="button" disabled={busy} onPress={askStage4Revocation} style={s.secondary}><Text style={s.secondaryText}>Revoke Stage 4</Text></Pressable>:null}
        </View>
        {access?<View accessibilityLabel={`Disclosure progression. Current effective stage ${access.effectiveStage} of 4.`} accessibilityLiveRegion="polite" style={s.progressRow}>
          {[1,2,3,4].map(stage=>{const state=stageProgress(stage as 1|2|3|4,access);return <View key={stage} style={s.progressCell}>
            <View style={[s.progressDot,state.tone==='current'&&s.progressDotCurrent,state.tone==='pending'&&s.progressDotPending,state.tone==='authorized'&&s.progressDotAvailable,state.tone==='blocked'&&s.progressDotBlocked]}/>
            <Text style={s.progressLabel}>Stage {stage}</Text><Text style={s.progressState}>{state.label}</Text></View>;})}
        </View>:null}
        {access?.staleGrant?<Text style={s.body}>Approved content changed. Stage 2 remains locked until the Founder confirms the current preview.</Text>:null}
        {access?.staleGrant?<Pressable accessibilityRole="button" accessibilityLabel="Refresh current approved Stage 2 preview" onPress={()=>void load()} style={s.secondary}><Text style={s.secondaryText}>Refresh preview</Text></Pressable>:null}
        {access?.unavailableReason?<Text style={s.body}>{access.unavailableReason}</Text>:null}
        {access?.unavailableReason?<Pressable accessibilityRole="button" accessibilityLabel="Refresh approved disclosure status" onPress={()=>void load()} style={s.secondary}><Text style={s.secondaryText}>Refresh status</Text></Pressable>:null}
        {access?.preview?<View style={s.preview}><Text style={s.label}>Exact Stage 2 preview for this {item.counterpartyRole}</Text>
          {Object.entries(access.preview.fields).filter(([key])=>!TEASER.has(key)).map(([key,value])=><Field key={key} name={key} value={value}/>)}
          <Text style={s.meta}>Extended market, competition and customer-validation detail is not available as a separate approved disclosure source.</Text>
        </View>:null}
        {access?.projection?<View style={s.preview}><Text style={s.label}>Authorized Stage 2 information</Text>
          {Object.entries(access.projection).filter(([key])=>!TEASER.has(key)).map(([key,value])=><Field key={key} name={key} value={value}/>)}
          <Text style={s.meta}>Extended market, competition and customer-validation detail is not available as a separate approved disclosure source.</Text>
        </View>:null}
        {access?.canRequest?<Pressable accessibilityRole="button" accessibilityLabel="Request Stage 2 access for this Connection" disabled={busy} style={s.action}
          onPress={()=>Alert.alert('Request Stage 2 access?','This request does not unlock information; the Founder must approve the exact projection.',
            [{text:'Cancel',style:'cancel'},{text:'Request access',onPress:()=>void act(()=>requestDisclosure(authenticatedFetch,item.connectionId))}])}>
          <Text style={s.actionText}>Request Stage 2 access</Text></Pressable>:null}
        {access?.canGrant?<Pressable accessibilityRole="button" accessibilityLabel="Grant the exact previewed Stage 2 information to this account-role" disabled={busy||!access.preview} style={[s.action,(!access.preview||busy)&&s.disabled]} onPress={askGrant}>
          <Text style={s.actionText}>{access.authorizationState==='granted'?'Confirm current projection':'Grant Stage 2 to this account-role'}</Text></Pressable>:null}
        {access?.canDecline?<Pressable accessibilityRole="button" accessibilityLabel="Decline this request without closing the Connection" disabled={busy} style={s.secondary}
          onPress={()=>Alert.alert('Decline request?','This does not close the Connection or change Interest/Application history.',
            [{text:'Cancel',style:'cancel'},{text:'Decline',style:'destructive',onPress:()=>void act(()=>declineDisclosure(authenticatedFetch,item.connectionId,access.revision))}])}>
          <Text style={s.secondaryText}>Decline request</Text></Pressable>:null}
        {access?.canRevoke?<Pressable accessibilityRole="button" accessibilityLabel="Revoke future Stage 2 access" disabled={busy} style={s.secondary} onPress={askRevoke}><Text style={s.secondaryText}>Revoke Stage 2 access</Text></Pressable>:null}
        <Text style={s.label}>Disclosure history</Text>
        {[...(access?.history??[]),...olderHistory].map(event=><View key={event.eventId} style={s.event}><Text style={s.body}>{event.type.replaceAll('_',' ')} · {event.actor.displayName||event.actor.role}</Text><Text style={s.meta}>{new Date(event.createdAt).toLocaleString()}</Text></View>)}
        {historyError?<View accessibilityRole="alert"><Notice tone="error" title="History could not be loaded" message={historyError}/><Pressable accessibilityRole="button" onPress={()=>void loadMoreHistory()} style={s.secondary}><Text style={s.secondaryText}>Retry history</Text></Pressable></View>:null}
        {access?.historyCursor?<Pressable accessibilityRole="button" accessibilityLabel="Load older disclosure history" disabled={historyLoading} onPress={()=>void loadMoreHistory()} style={s.secondary}><Text style={s.secondaryText}>{historyLoading?'Loading history…':'Load older history'}</Text></Pressable>:null}
      </View>
      {access&&!access.preview&&item.status==='active'?<ProtectedDocumentAccess key={item.connectionId} connectionId={item.connectionId}/>:null}
      <View style={s.disclosure}>
        <Text accessibilityRole="header" style={s.label}>Bilateral confidentiality agreement</Text>
        <Text style={s.body}>Business: {item.business.name||'Business'} · Counterparty: {item.counterparty?.displayName||item.counterpartyRole} ({item.counterpartyRole})</Text>
        <Text style={s.meta}>Connection: {item.status} · Effective disclosure: Stage {nda?.effectiveStage??access?.effectiveStage??1} · Stage 2: {nda?.stage2Authorized?'authorized':'not authorized'}</Text>
        {ndaError?<Notice tone="error" title="NDA status unavailable" message={ndaError}/>:null}
        {ndaError?<Pressable accessibilityRole="button" accessibilityLabel="Retry loading NDA status" onPress={()=>void retryNdaStatus()} style={s.secondary}><Text style={s.secondaryText}>Retry NDA status</Text></Pressable>:null}
        {!ndaError&&!nda?.available?<Text style={s.body}>{nda?.unavailableReason||'Confidentiality agreement is not available yet.'}</Text>:null}
        {nda?.currentRequest?<View style={s.preview}>
          <Text style={s.stageHeadline}>Request status: {nda.currentRequest.status.replace('_',' ')}</Text>
          <Text style={s.body}>Agreement version: {nda.currentRequest.agreement.version}</Text>
          <Text style={s.body}>Founder: {nda.currentRequest.parties.founder.accepted?'Accepted':'Awaiting acceptance'} · {item.counterpartyRole}: {nda.currentRequest.parties.viewer.accepted?'Accepted':'Awaiting acceptance'}</Text>
          <Pressable accessibilityRole="button" accessibilityLabel="Review confidentiality agreement and its history" onPress={()=>router.push({pathname:'/relationships/nda/[requestId]',params:{requestId:nda.currentRequest!.requestId}})} style={s.secondary}><Text style={s.secondaryText}>Review agreement and evidence</Text></Pressable>
        </View>:null}
        {nda?.canInitiate?<Pressable accessibilityRole="button" accessibilityLabel={nda.currentRequest?.status==='declined'?'Create a new NDA request after decline':'Initiate confidentiality agreement'} disabled={busy} style={[s.action,busy&&s.disabled]}
          onPress={()=>Alert.alert(nda.currentRequest?.status==='declined'?'Create a new request?':'Initiate NDA request?','This sends the exact approved agreement for separate Founder and counterparty review. It does not grant advanced disclosure.',
            [{text:'Cancel',style:'cancel'},{text:'Continue',onPress:()=>void act(async()=>{const created=await initiateNda(authenticatedFetch,item.connectionId);router.push({pathname:'/relationships/nda/[requestId]',params:{requestId:created.requestId}});})}])}>
          <Text style={s.actionText}>{busy?'Working…':nda.currentRequest?.status==='declined'?'Create a new NDA request':'Initiate NDA request'}</Text></Pressable>:null}
        <Text style={s.label}>NDA request history</Text>
        {[...(nda?.requests.items??[]),...olderNda].filter(request=>request.requestId!==nda?.currentRequest?.requestId).map(request=><View key={request.requestId} style={s.event}>
          <Text style={s.body}>{request.status.replace('_',' ')} · Version {request.agreementVersion}</Text><Text style={s.meta}>{new Date(request.createdAt).toLocaleString()}</Text>
          <Pressable accessibilityRole="button" accessibilityLabel={`View ${request.status.replace('_',' ')} NDA evidence`} onPress={()=>router.push({pathname:'/relationships/nda/[requestId]',params:{requestId:request.requestId}})} style={s.historyLink}><Text style={s.secondaryText}>View evidence</Text></Pressable>
        </View>)}
        {nda?.requests.nextCursor?<Pressable accessibilityRole="button" disabled={ndaHistoryLoading} onPress={()=>void loadMoreNdaHistory()} style={s.secondary}><Text style={s.secondaryText}>{ndaHistoryLoading?'Loading history…':'Load older NDA history'}</Text></Pressable>:null}
        <Text style={s.meta}>Bilateral acceptance alone does not unlock Stage 3 or Stage 4. Legal enforceability is not assessed by this technical record.</Text>
      </View>
      <View style={s.reference}><Text style={s.label}>Originating Interest</Text><Text selectable style={s.meta}>{item.acceptedInterest?.id||'No accepted Interest reference available'}</Text></View>
      {item.status==='active'?<View style={s.closePanel}>
        <Text style={s.label}>Close this relationship</Text><Text style={s.body}>Closing blocks future protected access through this Connection.</Text>
        <TextInput accessibilityLabel="Optional closure reason" placeholder="Optional reason (300 characters maximum)" placeholderTextColor={colors.inkMuted}
          value={reason} onChangeText={setReason} maxLength={300} multiline numberOfLines={3} editable={!busy} style={s.input}/>
        <Pressable accessibilityRole="button" disabled={busy} onPress={askClose} style={s.closeButton}><Text style={s.closeText}>{busy?'Closing…':'Close Connection'}</Text></Pressable>
      </View>:<View style={s.closedBox}><Text style={s.label}>Closed {item.closedAt?new Date(item.closedAt).toLocaleString():'—'}</Text>
        <Text style={s.body}>{item.closedBy?'Closed by '+(item.closedBy.displayName||item.closedBy.role)+' · '+item.closedBy.role:'Closure actor unavailable'}</Text>
        {item.closureReason?<Text style={s.body}>Reason: {item.closureReason}</Text>:null}</View>}
      <Text style={s.label}>Relationship history</Text>
      {item.history?.map(event=><View key={event.eventId} style={s.event}><Text style={s.body}>{event.type==='connection_established'?'Connection established':'Connection closed'} · {event.actor.displayName||event.actor.role}</Text>
        <Text style={s.meta}>{new Date(event.createdAt).toLocaleString()}</Text>{event.reason?<Text style={s.meta}>Reason: {event.reason}</Text>:null}</View>)}
      <Text style={s.meta}>Closing does not cancel a contract, reverse a payment, or remove information already viewed. No Deal or employment status is associated with this Connection.</Text>
    </View>:null}
  </ScrollView>;
}
function stateLabel(state:string|undefined){return ({none:'No request or grant',pending:'Pending Founder review',granted:'Granted by Founder',declined:'Declined by Founder',revoked:'Revoked by Founder',connection_closed:'Unavailable · Connection closed'} as Record<string,string>)[state??'none'];}
function stageProgress(stage:1|2|3|4,access:ConnectionDisclosure):{label:string;tone:'current'|'pending'|'authorized'|'blocked'}{
 if(stage===1)return{label:access.effectiveStage>=1?'Teaser available':'Unavailable',tone:access.effectiveStage>=1?'current':'blocked'};
 if(access.connectionStatus==='closed')return{label:'Connection closed',tone:'blocked'};
 if(stage===2){if(access.staleGrant)return{label:'Needs review',tone:'pending'};switch(access.authorizationState){case'pending':return{label:'Awaiting Founder',tone:'pending'};case'granted':return{label:'Authorized',tone:'authorized'};case'declined':return{label:'Declined',tone:'blocked'};case'revoked':return{label:'Revoked',tone:'blocked'};case'connection_closed':return{label:'Connection closed',tone:'blocked'};default:return{label:'Locked',tone:'blocked'};}}
 if(stage===3){if(access.stage3?.status==='active')return{label:'Authorized',tone:'authorized'};if(access.stage3?.status==='ready')return{label:'Ready to recheck',tone:'pending'};return{label:'Locked',tone:'blocked'};}
 if(access.stage4?.status==='authorized')return{label:access.stage4.accessAvailable?'Authorized':'Authorized · gated',tone:access.stage4.accessAvailable?'authorized':'pending'};
 if(access.stage4?.status==='revoked')return{label:'Revoked',tone:'blocked'};return{label:'Locked',tone:'blocked'};
}
function disclosureExplanation(state:string|undefined,connectionStatus:'active'|'closed',stale:boolean|undefined){
 if(stale)return 'The approved Business version changed. Stage 2 stays locked until the Founder confirms the current preview.';
 if(state==='pending')return 'This request is awaiting Founder review. No protected information is available while it is pending.';
 if(state==='declined')return 'After a decline, a viewer cannot request again under the current policy; the Founder may grant directly.';
 if(state==='revoked')return 'After revocation, a viewer cannot request again; the Founder may explicitly re-grant this active Connection.';
 if(connectionStatus==='closed')return 'This Connection is closed, so future protected reads are denied.';
 return 'Stage 2 requires this active Connection and explicit approval from its owning Founder.';
}
function Field({name,value}:{name:string;value:unknown}){
 const labels:Record<string,string>={problemStatement:'Problem statement',proposedSolution:'Proposed solution',targetCustomer:'Target customer',revenueMethod:'Revenue method',
  fundingTargetBdt:'Business-wide funding target',fundingPurpose:'Intended use of funding',acceptedInvestmentTypes:'Accepted investment types',riskLevel:'Declared Business risk preference',
  expectedInvolvement:'Expected Investor involvement',requiredSkills:'Required skills',requiredExperienceLevel:'Required experience',requiredAvailability:'Required availability',
  compensationPreference:'Compensation preference',teamCapabilitySummary:'Business team capability'};
 const text=Array.isArray(value)?value.map(x=>typeof x==='object'&&x&&'label'in x?String((x as {label:unknown}).label):String(x)).join(', '):String(value??'');
 return text?<View style={s.field}><Text style={s.label}>{labels[name]??name}</Text><Text selectable style={s.body}>{name==='fundingTargetBdt'?'BDT '+text+' (not an individual commitment)':text}</Text></View>:null;
}
const s=StyleSheet.create({page:{padding:spacing.large,paddingBottom:40,gap:spacing.medium,maxWidth:700,width:'100%',alignSelf:'center'},back:{minHeight:44,justifyContent:'center'},backText:{color:colors.evergreenDark,fontWeight:'700'},historyLink:{minHeight:44,justifyContent:'center',alignSelf:'flex-start'},
 card:{padding:spacing.large,gap:spacing.medium,backgroundColor:colors.paper,borderWidth:1,borderColor:colors.border,borderRadius:radius.medium},kicker:{fontSize:11,color:colors.evergreen,fontWeight:'800',letterSpacing:1},
 title:{fontSize:28,color:colors.ink,fontWeight:'800'},body:{color:colors.inkMuted,fontSize:15,lineHeight:22},meta:{color:colors.inkMuted,fontSize:12,lineHeight:18},label:{color:colors.ink,fontWeight:'800'},stageHeadline:{color:colors.evergreenDark,fontSize:18,fontWeight:'800'},
 progressRow:{flexDirection:'row',gap:4,justifyContent:'space-between',paddingVertical:8},progressCell:{flex:1,minWidth:0,gap:4,alignItems:'center'},progressDot:{width:9,height:9,borderRadius:5,backgroundColor:colors.border},progressDotCurrent:{backgroundColor:colors.evergreen},progressDotAvailable:{backgroundColor:colors.success},progressDotPending:{backgroundColor:colors.warning},progressDotBlocked:{backgroundColor:colors.inkSubtle},progressLabel:{color:colors.inkMuted,fontSize:10,fontWeight:'700',textAlign:'center'},progressState:{color:colors.ink,fontSize:10,lineHeight:13,textAlign:'center'},
 disclosure:{gap:10,padding:14,borderWidth:1,borderColor:colors.border,borderRadius:radius.small},stage3Notice:{gap:6,padding:12,borderRadius:radius.small,backgroundColor:colors.accentSoft},preview:{gap:8,padding:12,borderRadius:radius.small,backgroundColor:colors.accentSoft},
 field:{gap:3,paddingVertical:4},stage:{gap:3,paddingVertical:3},event:{gap:4,paddingVertical:10,borderTopWidth:1,borderTopColor:colors.border},reference:{gap:4,paddingVertical:8},
 closePanel:{gap:10,padding:14,borderWidth:1,borderColor:colors.border,borderRadius:radius.small},input:{minHeight:74,padding:12,borderWidth:1,borderColor:colors.border,borderRadius:radius.small,color:colors.ink,backgroundColor:colors.paper,textAlignVertical:'top'},
 closeButton:{minHeight:48,alignItems:'center',justifyContent:'center',paddingHorizontal:16,backgroundColor:colors.evergreenDark,borderRadius:radius.small},closeText:{color:colors.white,fontWeight:'800'},
 closedBox:{gap:6,padding:14,backgroundColor:colors.accentSoft,borderRadius:radius.small},action:{minHeight:48,alignItems:'center',justifyContent:'center',paddingHorizontal:14,backgroundColor:colors.evergreenDark,borderRadius:radius.small},
 actionText:{color:colors.white,fontWeight:'800'},disabled:{opacity:.5},secondary:{minHeight:44,alignItems:'center',justifyContent:'center',paddingHorizontal:14,borderWidth:1,borderColor:colors.border,borderRadius:radius.small},secondaryText:{color:colors.ink,fontWeight:'700'}});
