import { useCallback,useRef,useState } from 'react';
import { Text,View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { useAuth } from '../auth/AuthContext';
import { Button } from '../components/Button';
import { documentRequest } from '../services/businessFilesApi';
import { colors } from '../theme';
type Entry={id:string;action:'metadata_authorized'|'content_authorized';category:'pitch-deck'|'business-plan';stage:number;version:number;filename:string;viewer:{accountId:string;displayName:string|null;role:string};connectionId:string;createdAt:string;deliveryOutcome:'not_confirmed'};
type Page={items:Entry[];nextCursor:string|null};
export function BusinessViewerAccessHistory({businessId}:{businessId:string}){
 const {authenticatedFetch}=useAuth();const generation=useRef(0);const lock=useRef(false);const [page,setPage]=useState<Page>();const [error,setError]=useState('');const [busy,setBusy]=useState(false);
 useFocusEffect(useCallback(()=>{if(!businessId)return;generation.current++;setPage(undefined);setError('');lock.current=false;return()=>{generation.current++;setPage(undefined);};},[businessId]));
 async function load(cursor?:string){if(lock.current)return;lock.current=true;const current=generation.current;setBusy(true);setError('');
  try{const response=await documentRequest(authenticatedFetch,businessId,'/viewer-access-history'+(cursor?'?cursor='+encodeURIComponent(cursor):''));const result=(await response.json()).data as Page;
   if(current===generation.current)setPage(previous=>({...result,items:cursor?[...(previous?.items??[]),...result.items]:result.items}));}
  catch(reason){if(current===generation.current)setError(reason instanceof Error?reason.message:'Viewer access history is unavailable.');}
  finally{if(current===generation.current){lock.current=false;setBusy(false);}}
 }
 return <View accessibilityLabel="Founder-only viewer access history" style={{gap:9}}><Button label="Founder-only viewer access history" variant="secondary" loading={busy} onPress={()=>void load()}/>
  {error?<Text accessibilityRole="alert" style={{color:colors.ink}}>{error}</Text>:null}
  {page?<><Text style={{color:colors.inkMuted}}>Each entry records an authorized request. It does not confirm that bytes were received or viewed.</Text>
   {!page.items.length?<Text style={{color:colors.inkMuted}}>No authorized viewer requests are recorded.</Text>:null}
   {page.items.map(item=><View key={item.id} style={{gap:3,paddingTop:8,borderTopWidth:1,borderColor:colors.border}}>
    <Text style={{fontWeight:'700',color:colors.ink}}>{item.category==='pitch-deck'?'Pitch Deck':'Business Plan'} · Version {item.version}</Text>
    <Text style={{color:colors.inkMuted}}>{item.action==='metadata_authorized'?'Metadata access':'Content access'} · Stage {item.stage} · {new Date(item.createdAt).toLocaleString()}</Text>
    <Text style={{color:colors.inkMuted}}>{item.viewer.displayName||'Participant'} · {item.viewer.role} · delivery not confirmed</Text>
   </View>)}
   {page.nextCursor?<Button label="Earlier viewer access" variant="secondary" disabled={busy} onPress={()=>void load(page.nextCursor??undefined)}/>:null}</>:null}
 </View>;
}
