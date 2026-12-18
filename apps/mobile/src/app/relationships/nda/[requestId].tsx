import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAuth } from '../../../auth/AuthContext';
import { Notice } from '../../../components/Notice';
import { colors, radius, spacing } from '../../../theme';
import { acceptNda, declineNda, getNdaRequest, type NdaRequest } from '../../../services/relationshipApi';

export default function NdaReviewScreen() {
  const { authenticatedFetch } = useAuth();
  const { requestId } = useLocalSearchParams<{ requestId: string }>();
  const [item,setItem]=useState<NdaRequest>();const [loading,setLoading]=useState(true);const [busy,setBusy]=useState(false);
  const [confirmed,setConfirmed]=useState(false);const [error,setError]=useState('');const ticket=useRef(0);
  const load=useCallback(async()=>{const current=++ticket.current;setLoading(true);setError('');setItem(undefined);setConfirmed(false);
    try{const value=await getNdaRequest(authenticatedFetch,requestId);if(current===ticket.current)setItem(value);}
    catch(e){if(current===ticket.current)setError(e instanceof Error?e.message:'Agreement could not be loaded.');}
    finally{if(current===ticket.current)setLoading(false);}},[authenticatedFetch,requestId]);
  useFocusEffect(useCallback(()=>{void load();return()=>{ticket.current+=1;};},[load]));
  async function act(action:()=>Promise<NdaRequest>){if(busy)return;setBusy(true);setError('');setItem(undefined);setConfirmed(false);
    try{await action();await load();}catch(e){const message=e instanceof Error?e.message:'Agreement action could not be completed.';await load();setError(message);}
    finally{setBusy(false);}}
  function confirmAccept(){if(!item||!confirmed||busy)return;Alert.alert('Accept this agreement?',`Your acceptance will be recorded for version ${item.agreement.version}. The other party must accept separately.`,
    [{text:'Cancel',style:'cancel'},{text:'Accept agreement',onPress:()=>void act(()=>acceptNda(authenticatedFetch,item))}]);}
  function confirmDecline(){if(!item||busy)return;Alert.alert('Decline this request?', 'This request will be closed as declined. Any earlier individual acceptance record is preserved.',
    [{text:'Cancel',style:'cancel'},{text:'Decline request',style:'destructive',onPress:()=>void act(()=>declineNda(authenticatedFetch,item))}]);}
  return <SafeAreaView edges={['bottom']} style={s.safe}><ScrollView style={s.scroll} contentContainerStyle={s.page}>
    <Pressable accessibilityRole="button" onPress={()=>router.back()} style={s.back}><Text style={s.backText}>‹  Connection</Text></Pressable>
    {loading?<ActivityIndicator accessibilityLabel="Loading agreement" color={colors.evergreen}/>:null}
    {error?<Notice tone="error" title="Agreement unavailable" message={error}/>:null}
    {error?<Pressable accessibilityRole="button" accessibilityLabel="Retry loading the confidentiality agreement" onPress={()=>void load()} style={s.secondary}><Text style={s.secondaryText}>Retry</Text></Pressable>:null}
    {item?<View style={s.card}>
      <Text style={s.kicker}>BILATERAL CONFIDENTIALITY AGREEMENT · {item.status.replace('_',' ').toUpperCase()}</Text>
      <Text accessibilityRole="header" style={s.title}>{item.agreement.title}</Text>
      <Text style={s.body}>{item.business.name||'Business'} · Version {item.agreement.version}</Text>
      <Text style={s.meta}>Connection-specific request · Current disclosure remains Stage 1 or Stage 2 only</Text>
      <View style={s.parties}>
        <Party label={`${item.parties.founder.identity.displayName||'Founder'} · ${item.parties.founder.identity.role}`} accepted={item.parties.founder.accepted}/>
        <Party label={`${item.parties.viewer.identity.displayName||item.parties.viewer.identity.role} · ${item.parties.viewer.identity.role}`} accepted={item.parties.viewer.accepted}/>
      </View>
      <Text style={s.label}>Complete agreement text</Text>
      <View style={s.document}><Text selectable style={s.documentText}>{item.agreement.content}</Text></View>
      <Text style={s.meta}>This acceptance applies only to this Connection and the exact agreement version shown above.</Text>
      {item.status==='mutually_accepted'?<Notice tone="success" title="Both parties accepted" message="The technical bilateral acceptance is recorded. Stage 3 and Stage 4 remain locked in this phase."/>:null}
      {item.status==='declined'?<Notice tone="demo" title="Request declined" message="This request is terminal. Only the owning Founder may create a separate new request when all prerequisites are current."/>:null}
      {!item.canAccept&&item.status==='pending'?<Text style={s.meta}>Acceptance is unavailable because current relationship or disclosure prerequisites are not satisfied, or you already accepted this request.</Text>:null}
      <Text style={s.label}>Recorded request history</Text>
      {item.history.map(event=><View key={event.eventId} style={s.event}><Text style={s.body}>{event.action.replaceAll('_',' ')} · {event.actor.displayName||event.actor.role}</Text>
        <Text style={s.meta}>{new Date(event.createdAt).toLocaleString()} · revision {event.revision}</Text></View>)}
      <Text style={s.notice}>Technical acceptance records do not establish legal enforceability. No Stage 3 or Stage 4 information or protected documents are available here.</Text>
    </View>:null}
  </ScrollView>{item&&(item.canAccept||item.canDecline)?<View style={s.actionDock}>
    {item.canAccept?<Pressable accessibilityRole="checkbox" accessibilityLabel="I have reviewed and explicitly accept this exact agreement version" accessibilityState={{checked:confirmed}}
      onPress={()=>setConfirmed(value=>!value)} disabled={busy} style={s.confirmRow}>
      <View style={[s.checkbox,confirmed&&s.checkboxChecked]}><Text style={s.check}>{confirmed?'✓':''}</Text></View>
      <Text style={s.confirmText}>I reviewed version {item.agreement.version} and choose to accept it.</Text>
    </Pressable>:null}
    {item.canAccept?<Pressable accessibilityRole="button" accessibilityLabel="Accept this confidentiality agreement" disabled={busy||!confirmed} onPress={confirmAccept} style={[s.primary,(busy||!confirmed)&&s.disabled]}>
      <Text style={s.primaryText}>{busy?'Recording…':'Accept agreement'}</Text></Pressable>:null}
    {item.canDecline?<Pressable accessibilityRole="button" accessibilityLabel="Decline this pending confidentiality agreement" disabled={busy} onPress={confirmDecline} style={s.secondary}>
      <Text style={s.secondaryText}>{busy?'Working…':'Decline request'}</Text></Pressable>:null}
  </View>:null}</SafeAreaView>;
}
function Party({label,accepted}:{label:string;accepted:boolean}){return <View style={s.party}><Text style={s.label}>{label}</Text><Text style={accepted?s.accepted:s.pending}>{accepted?'Accepted':'Awaiting acceptance'}</Text></View>;}
const s=StyleSheet.create({back:{minHeight:44,justifyContent:'center'},backText:{color:colors.evergreenDark,fontWeight:'700'},
 safe:{flex:1,backgroundColor:colors.canvas},scroll:{flex:1},page:{flexGrow:1,padding:spacing.large,paddingBottom:spacing.medium,gap:spacing.medium,maxWidth:700,width:'100%',alignSelf:'center'},
 card:{padding:spacing.large,gap:spacing.medium,borderRadius:radius.large,backgroundColor:colors.surface,borderWidth:1,borderColor:colors.border},kicker:{color:colors.evergreen,fontWeight:'800',fontSize:12,letterSpacing:0.7},title:{fontSize:25,fontWeight:'800',color:colors.ink},label:{fontSize:15,fontWeight:'800',color:colors.ink},body:{fontSize:15,lineHeight:23,color:colors.ink},meta:{fontSize:12,lineHeight:18,color:colors.inkMuted},parties:{flexDirection:'row',flexWrap:'wrap',gap:spacing.medium},party:{minWidth:150,flexGrow:1,padding:spacing.medium,borderWidth:1,borderColor:colors.border,borderRadius:radius.medium,gap:6},accepted:{fontWeight:'700',color:colors.evergreenDark},pending:{fontWeight:'700',color:colors.inkMuted},document:{padding:spacing.medium,borderWidth:1,borderColor:colors.border,borderRadius:radius.medium,backgroundColor:colors.canvas},documentText:{fontSize:15,lineHeight:26,color:colors.ink},actionDock:{paddingHorizontal:spacing.large,paddingTop:spacing.small,paddingBottom:spacing.small,gap:spacing.xsmall,borderTopWidth:StyleSheet.hairlineWidth,borderTopColor:colors.border,backgroundColor:colors.surface},confirmRow:{minHeight:48,flexDirection:'row',alignItems:'center',gap:spacing.medium},confirmText:{flex:1,fontSize:13,lineHeight:18,color:colors.ink},checkbox:{width:24,height:24,borderWidth:2,borderColor:colors.evergreen,borderRadius:5,alignItems:'center',justifyContent:'center'},checkboxChecked:{backgroundColor:colors.evergreen},check:{color:colors.white,fontWeight:'800'},primary:{minHeight:48,borderRadius:radius.medium,backgroundColor:colors.evergreen,alignItems:'center',justifyContent:'center',paddingHorizontal:spacing.large},primaryText:{color:colors.white,fontWeight:'800'},secondary:{minHeight:44,borderRadius:radius.medium,borderWidth:1,borderColor:colors.border,alignItems:'center',justifyContent:'center',paddingHorizontal:spacing.large},secondaryText:{color:colors.evergreenDark,fontWeight:'700'},disabled:{opacity:0.45},event:{paddingVertical:spacing.small,borderTopWidth:1,borderTopColor:colors.border,gap:4},notice:{fontSize:13,lineHeight:19,color:colors.inkMuted}});
