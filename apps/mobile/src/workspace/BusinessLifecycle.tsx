import { useCallback, useRef, useState } from 'react';
import { useFocusEffect, router } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';
import { useAuth } from '../auth/AuthContext';
import { Button } from '../components/Button';
import { businessRequest, businessMessage, createBusinessOperationKey, BusinessError, type Business } from '../services/businessApi';
import { businessStatusLabel, lifecycleEventLabel, lifecycleMessage } from '../services/businessPresentation';
import { colors, radius } from '../theme';

type Lifecycle = {status:string;revision:number;actions:string[];eligibility:{eligible:boolean;blockers:{field:string;message:string;destination:string}[];reviewNotice:string}};
export function BusinessLifecycle({id,onBusiness}:{id:string;onBusiness:(business:Business)=>void}) {
  const {authenticatedFetch}=useAuth();
  const [state,setState]=useState<Lifecycle>();const [error,setError]=useState('');const [busy,setBusy]=useState(false);
  const [preview,setPreview]=useState<Record<string,unknown>>();const [history,setHistory]=useState<{id:string;eventType:string;status:string;createdAt:string}[]>([]);
  const [confirm,setConfirm]=useState<string>();const [attempt,setAttempt]=useState(0);
  const generation=useRef(0);
  const lock=useRef(false);
  const scope=useRef(id);
  const operation=useRef<{key:string;revision:number;action:string}|undefined>(undefined);
  const [historyCursor,setHistoryCursor]=useState<string|null>(null);const [historyLoaded,setHistoryLoaded]=useState(false);
  const [previewRevision,setPreviewRevision]=useState<number>();
  const [retryAvailable,setRetryAvailable]=useState(false);
  const lifecycleRequestKey=`${id}:${attempt}`;
  useFocusEffect(useCallback(()=>{let active=true;const ticket=++generation.current;const businessId=lifecycleRequestKey.split(':')[0];
    if(scope.current!==businessId){scope.current=businessId;operation.current=undefined;setRetryAvailable(false);setPreview(undefined);setPreviewRevision(undefined);setHistory([]);setHistoryLoaded(false);setHistoryCursor(null);setConfirm(undefined);}
    setState(undefined);setError('');setBusy(false);lock.current=false;
    void businessRequest<Lifecycle>(authenticatedFetch,`/${businessId}/lifecycle`).then(r=>{if(active&&ticket===generation.current)setState(r.data);}).catch(e=>{if(active&&ticket===generation.current)setError(businessMessage(e));});return()=>{active=false;generation.current++;};},[authenticatedFetch,lifecycleRequestKey]));
  async function act(action:string) {if(!state||lock.current)return;lock.current=true;const ticket=generation.current;setBusy(true);setError('');try{
    const pending=operation.current??{key:createBusinessOperationKey(),revision:state.revision,action};operation.current=pending;
    await businessRequest(authenticatedFetch,`/${id}/${pending.action==='submit'?'submissions':'withdrawal'}`,{method:'POST',headers:{'Content-Type':'application/json','If-Match':`"${pending.revision}"`,'Idempotency-Key':pending.key},body:JSON.stringify({confirm:true})});
    if(ticket!==generation.current)return;
    operation.current=undefined;setRetryAvailable(false);
    const refreshed=await businessRequest<Business>(authenticatedFetch,`/${id}`);
    if(ticket!==generation.current)return;
    onBusiness(refreshed.data);setPreview(undefined);setPreviewRevision(undefined);setHistory([]);setHistoryLoaded(false);setHistoryCursor(null);
    setConfirm(undefined);setAttempt(v=>v+1);
  }catch(e){if(ticket!==generation.current)return;if(e instanceof BusinessError&&!['UNAVAILABLE','INTERNAL_ERROR'].includes(e.code)){operation.current=undefined;setPreview(undefined);setPreviewRevision(undefined);setConfirm(undefined);setAttempt(v=>v+1);}setRetryAvailable(Boolean(operation.current));setError(businessMessage(e));}finally{if(ticket===generation.current){lock.current=false;setBusy(false);}}}
  async function loadHistory(next?:string){if(lock.current)return;lock.current=true;const ticket=generation.current;setBusy(true);setError('');try{const result=await businessRequest<typeof history>(authenticatedFetch,`/${id}/lifecycle/history${next?`?cursor=${encodeURIComponent(next)}`:''}`);if(ticket!==generation.current)return;setHistory(old=>next?[...old,...result.data]:result.data);setHistoryCursor(result.page?.nextCursor??null);setHistoryLoaded(true);}catch(e){if(ticket===generation.current)setError(businessMessage(e));}finally{if(ticket===generation.current){lock.current=false;setBusy(false);}}}
  async function loadPreview(){if(lock.current)return;lock.current=true;const ticket=generation.current;setBusy(true);setError('');try{const r=await businessRequest<{projection:Record<string,unknown>;revision:number}>(authenticatedFetch,`/${id}/preview`);if(ticket===generation.current){setPreview(r.data.projection);setPreviewRevision(r.data.revision);}}catch(e){if(ticket===generation.current)setError(businessMessage(e));}finally{if(ticket===generation.current){lock.current=false;setBusy(false);}}}
  return <View style={styles.container}>
    <Text accessibilityRole="header" style={{fontWeight:'700',fontSize:18}}>Publication & review</Text>
    {error?<><Text accessibilityRole="alert">{error}</Text><Button label="Retry lifecycle" disabled={busy} onPress={()=>setAttempt(v=>v+1)}/></>:null}
    {retryAvailable&&state&&<Button label="Retry same lifecycle action" disabled={busy} onPress={()=>{const pending=operation.current;if(pending)void act(pending.action);}}/>}
    {state&&<><Text>Status: {businessStatusLabel[state.status]??'Unavailable'}</Text><Text>{lifecycleMessage(state.status,state.eligibility.eligible)}</Text>
      {state.status!=='pending_review'&&state.eligibility.blockers.map(b=><View key={b.field}><Text>{b.message}</Text><Button label={b.destination==='verify-email'?'Verify email':'Edit Business basics'} variant="ghost" onPress={()=>b.destination==='verify-email'?router.push('/verify-email'):router.push({pathname:'/businesses',params:{id,mode:'edit',editStep:'basics'}})}/></View>)}
      <Button label="Preview public text" variant="secondary" disabled={busy} onPress={()=>void loadPreview()}/>
      {preview&&<View style={styles.preview}><Text style={styles.previewLabel}>PRIVATE PREVIEW · NOT PUBLISHED</Text>
        <Text accessibilityRole="header" style={styles.previewTitle}>{String(preview.businessName||'Business name not provided')}</Text>
        <Text>{[preview.industryLabel,preview.stageLabel,preview.location].filter(Boolean).join(' · ')}</Text>
        {preview.description?<View><Text style={{fontWeight:'700'}}>About the Business</Text><Text>{String(preview.description)}</Text></View>:null}
        {preview.businessModelSummary?<View><Text style={{fontWeight:'700'}}>Business model</Text><Text>{String(preview.businessModelSummary)}</Text></View>:null}
        {preview.marketCompetitionSummary?<View><Text style={{fontWeight:'700'}}>Market & competition</Text><Text>{String(preview.marketCompetitionSummary)}</Text></View>:null}
        {preview.tractionValidationSummary?<View><Text style={{fontWeight:'700'}}>Traction & validation</Text><Text>{String(preview.tractionValidationSummary)}</Text></View>:null}
        <Text>Funding, skills, media, documents and Readiness answers are excluded.</Text></View>}
      {state.actions.includes('submit')&&<Button label="Submit for review" disabled={busy||!state.eligibility.eligible||!preview||previewRevision!==state.revision} onPress={()=>setConfirm('submit')}/>}
      {state.actions.includes('withdraw')&&<Button label="Withdraw submission" disabled={busy} onPress={()=>setConfirm('withdraw')}/>}
      {confirm&&<><Text>{confirm==='submit'?'Submit this saved Business revision? It remains private and pending Admin review.':'Withdraw this pending submission and return to draft?'}</Text><Button label="Confirm" disabled={busy} onPress={()=>void act(confirm)}/><Button label="Cancel" variant="ghost" disabled={busy} onPress={()=>setConfirm(undefined)}/></>}
      <Button label="Lifecycle history" variant="ghost" disabled={busy} onPress={()=>void loadHistory()}/>
      {historyLoaded&&history.length===0&&<Text>No lifecycle events yet.</Text>}
      {historyCursor&&<Button label="Earlier lifecycle events" variant="ghost" disabled={busy} onPress={()=>void loadHistory(historyCursor)}/>}
      {history.map(e=><View key={e.id} style={styles.event}><Text style={styles.eventTitle}>● {lifecycleEventLabel[e.eventType]??'Business status updated'}</Text><Text style={styles.eventDate}>{new Intl.DateTimeFormat(undefined,{dateStyle:'medium',timeStyle:'short'}).format(new Date(e.createdAt))}</Text></View>)}
    </>}
  </View>;
}

const styles=StyleSheet.create({
  container:{gap:12,paddingVertical:14},
  preview:{gap:12,padding:18,backgroundColor:colors.accentSoft,borderColor:colors.border,borderWidth:1,borderRadius:radius.large},
  previewLabel:{fontSize:11,fontWeight:'800',letterSpacing:0.7,color:colors.accent},
  previewTitle:{fontSize:24,fontWeight:'800',color:colors.ink},
  event:{paddingVertical:12,borderTopWidth:StyleSheet.hairlineWidth,borderColor:colors.border,gap:5},
  eventTitle:{fontWeight:'700',color:colors.ink},
  eventDate:{fontSize:13,color:colors.inkMuted},
});
