import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useAuth } from '../../auth/AuthContext';
import { colors } from '../../theme';
import { BusinessTeaser, getDiscoveredBusiness } from '../../services/discoveryApi';
import { createInterest, requestDisclosure, submitApplication } from '../../services/relationshipApi';
import { readWorkspace } from '../../workspace/WorkspaceContext';

export default function DiscoveryDetailScreen() {
  const { businessId } = useLocalSearchParams<{ businessId: string }>();
  const { authenticatedFetch } = useAuth();
  const [loaded, setLoaded] = useState<{ businessId: string; item?: BusinessTeaser; role?: string; error?: string }>();
  const [success, setSuccess] = useState('');
  const [interestedRole, setInterestedRole] = useState('');
  const [applicationNote, setApplicationNote] = useState('');
  const [busy, setBusy] = useState(false);
  const ticket = useRef(0);
  const item = loaded?.businessId === businessId ? loaded.item : undefined;
  const role = loaded?.businessId === businessId ? loaded.role : undefined;
  const error = loaded?.businessId === businessId ? loaded.error : undefined;

  const reload = useCallback(async (current: number) => {
    const [value, workspace] = await Promise.all([getDiscoveredBusiness(authenticatedFetch, businessId), readWorkspace(authenticatedFetch)]);
    if (current === ticket.current) setLoaded({ businessId, item: value, role: workspace.roleCode });
  }, [authenticatedFetch, businessId]);
  useFocusEffect(useCallback(() => {
    const current = ++ticket.current;
    setLoaded(undefined); setSuccess('');
    void reload(current).catch(e => { if (current === ticket.current) setLoaded({ businessId, error: e instanceof Error ? e.message : 'Business could not be loaded.' }); });
    return () => { ticket.current += 1; };
  }, [businessId, reload]));

  async function act(action: () => Promise<unknown>, message?: string) {
    if (busy) return;
    setBusy(true);
    setSuccess('');
    try { await action(); if (message) setSuccess(message); await reload(ticket.current); }
    catch (e) {
      const actionError = e instanceof Error ? e.message : 'The action could not be completed.';
      setLoaded(undefined);
      try { await reload(ticket.current); setLoaded(current => current?.businessId === businessId ? { ...current, error: actionError } : current); }
      catch { setLoaded({ businessId, error: actionError }); }
    }
    finally { setBusy(false); }
  }

  if (!item && !error) return <View style={s.center}><ActivityIndicator accessibilityLabel="Loading business" color={colors.evergreen} /></View>;
  return <ScrollView contentContainerStyle={s.page}>
    <Pressable accessibilityRole="button" onPress={() => router.back()}><Text style={s.back}>‹  Back to Discovery</Text></Pressable>
    {error ? <View accessibilityRole="alert" style={s.errorBox}><Text style={s.error}>{error}</Text><Pressable accessibilityRole="button" accessibilityLabel="Reload Business and authorization" onPress={()=>{setLoaded(undefined);void reload(++ticket.current).catch(e=>setLoaded({businessId,error:e instanceof Error?e.message:'Business could not be loaded.'}));}} style={s.secondaryAction}><Text style={s.secondaryText}>Reload Business</Text></Pressable></View> : null}
    {item ? <>
      <Text style={s.kicker}>PUBLISHED BUSINESS · DISCLOSURE STAGE {item.disclosureStage}</Text>
      <Text accessibilityRole="header" style={s.title}>{item.businessName}</Text>
      <Text style={s.meta}>{[item.industryLabel,item.stageLabel,item.location].filter(Boolean).join(' · ') || 'Some details are undisclosed'}</Text>
      <Section title="Overview" body={item.description}/><Section title="Business model" body={item.businessModelSummary}/>
      <Section title="Market & competition" body={item.marketCompetitionSummary}/><Section title="Traction & validation" body={item.tractionValidationSummary}/>
      <View style={s.card}>
        <Text accessibilityRole="header" style={s.heading}>Disclosure progress</Text>
        <Text style={s.body}>Effective stage: {item.disclosureStage === 4 ? 'Stage 4 · Founder Authorized Proposal' : item.disclosureStage === 3 ? 'Stage 3 · NDA Protected' : item.disclosureStage === 2 ? 'Stage 2 · Extended Information' : 'Stage 1 · Teaser'}</Text>
        <Text style={s.body}>Request/authorization: {disclosureLabel(item.authorizationState)}</Text>
        {item.staleGrant ? <Text style={s.body}>Business information changed. A new Founder confirmation is required before access resumes.</Text> : null}
        {item.unavailableReason ? <Text style={s.body}>{item.unavailableReason}</Text> : null}
        {item.disclosureStage >= 2 ? <Stage2Fields item={item} role={role}/> :
          <Text style={s.body}>{item.staleGrant ? 'The approved Business version changed. Stage 2 is locked until the Founder reviews and confirms the current information.' :
            item.authorizationState==='pending' ? 'Your request is awaiting Founder review. Protected information stays locked until approval.' :
              item.authorizationState==='declined' ? 'The Founder declined this request. You cannot submit another request under the current policy; the Founder may grant access directly.' :
                item.authorizationState==='revoked' ? 'The Founder revoked Stage 2 access. You cannot request it again; the Founder may re-grant access to this active Connection.' :
                  item.unavailableReason ? 'No Stage 2 request can be sent because this approved submission has no safe disclosure snapshot.' :
                    item.connectionStatus === 'closed' ? 'Your Connection is closed. Stage 2 access is unavailable.' :
                    item.connectionStatus === 'active' ? 'An active Connection may request Stage 2. Only its owning Founder can approve access.' :
                      'Stage 2 requires an active Business-specific Connection and separate Founder approval. Interest and Applications do not unlock it.'}</Text>}
        {item.canRequest && item.connectionId ? <Pressable accessibilityRole="button" disabled={busy}
          onPress={() => Alert.alert('Request Stage 2 access?', 'This sends a request to the Founder and will not unlock information.',
            [{text:'Cancel',style:'cancel'},{text:'Request access',onPress:()=>void act(()=>requestDisclosure(authenticatedFetch,item.connectionId!), 'Stage 2 request sent.') }])}
          style={[s.action,busy&&s.disabled]}><Text style={s.actionText}>{busy?'Sending…':'Request Stage 2 access'}</Text></Pressable> : null}
        <View style={s.stage3}><Text style={s.heading}>Stage 3 · {item.stage3?.status === 'active' ? 'Entitlement active' : 'Locked'}</Text>
          <Text style={s.locked}>{item.stage3?.reason || 'Requires this active Connection, current Founder-approved Stage 2 grant, both parties accepting the same immutable NDA version, and current Tier 1 verification for this account-role.'}</Text>
          <Text style={s.locked}>No confidential fields are approved for Stage 3 or Stage 4 yet. Pitch-deck and business-plan entitlements are reserved; protected file delivery and viewer access history are Phase 06.5.</Text></View>
        {item.connectionId?<Pressable accessibilityRole="button" accessibilityLabel="Open Connection details and full disclosure history" onPress={()=>router.push({pathname:'/relationships/connections/[connectionId]',params:{connectionId:item.connectionId!}})} style={s.secondaryAction}><Text style={s.secondaryText}>View Connection and full access history</Text></Pressable>:null}
      </View>
      <Text style={s.foot}>Stage 1 remains unchanged. Readiness, private contact details and internal matching inputs stay private.</Text>
      {role==='investor'?<Pressable accessibilityRole="button" disabled={busy}
        onPress={()=>Alert.alert('Express interest?','Send a Business-specific interest to '+item.businessName+'?',
          [{text:'Cancel',style:'cancel'},{text:'Send interest',onPress:()=>void act(()=>createInterest(authenticatedFetch,{businessId}),'Interest sent.') }])}
        style={[s.action,busy&&s.disabled]}><Text style={s.actionText}>{busy?'Sending…':'Express interest'}</Text></Pressable>:null}
      {role==='professional'?<View style={s.application}><Text accessibilityRole="header" style={s.heading}>Apply to this Business</Text>
        <Text style={s.label}>Interested role</Text><TextInput accessibilityLabel="Interested role" value={interestedRole} onChangeText={setInterestedRole} placeholder="Role you are interested in" style={s.input}/>
        <Text style={s.label}>Application note</Text><TextInput accessibilityLabel="Application note" value={applicationNote} onChangeText={setApplicationNote} placeholder="Share how your relevant experience fits" multiline textAlignVertical="top" style={[s.input,s.noteInput]}/>
        <Pressable accessibilityRole="button" disabled={busy||!interestedRole.trim()||!applicationNote.trim()}
          onPress={()=>Alert.alert('Submit application?','Send your application to '+item.businessName+'?',
            [{text:'Review',style:'cancel'},{text:'Submit',onPress:()=>void act(()=>submitApplication(authenticatedFetch,{businessId,interestedRole,applicationNote}),'Application submitted with status Applied.')}])}
          style={[s.action,(busy||!interestedRole.trim()||!applicationNote.trim())&&s.disabled]}><Text style={s.actionText}>{busy?'Submitting…':'Submit application'}</Text></Pressable>
      </View>:null}
      {success?<Text accessibilityRole="summary" style={s.success}>{success}</Text>:null}
    </>:null}
  </ScrollView>;
}

function disclosureLabel(state:string|undefined){return ({none:'No request or grant',pending:'Pending Founder review',granted:'Founder granted Stage 2',declined:'Declined by Founder',revoked:'Revoked by Founder',connection_closed:'Unavailable · Connection closed'} as Record<string,string>)[state??'none'];}
function Section({title,body}:{title:string;body:string|null}){return <View style={s.card}><Text style={s.heading}>{title}</Text><Text style={s.body}>{body||'Not disclosed in this preview.'}</Text></View>;}
function Stage2Fields({item,role}:{item:BusinessTeaser;role:string|undefined}){
 const common:[string,string][]=[
  ['Problem statement',item.problemStatement??''],['Proposed solution',item.proposedSolution??''],
  ['Target customer',item.targetCustomer??''],['Revenue method',item.revenueMethod??''],
 ];
 const fields:[string,string][]=role==='investor'?[
  ['Business-wide funding target',item.fundingTargetBdt?'BDT '+item.fundingTargetBdt+' (not an individual commitment)':''],
  ['Intended use of funding',item.fundingPurpose??''],['Accepted investment types',item.acceptedInvestmentTypes?.join(', ')??''],
  ['Declared Business risk preference',item.riskLevel??''],['Expected Investor involvement',item.expectedInvolvement??''],
 ]:[
  ['Required skills',item.requiredSkills?.map(x=>x.label).join(', ')??''],
  ['Required experience',item.requiredExperienceLevel??''],['Required availability',item.requiredAvailability??''],
  ['Compensation preference',item.compensationPreference??''],['Business team capability',item.teamCapabilitySummary??''],
 ];
 const availableCommon=common.filter(([,value])=>value); const availableRole=fields.filter(([,value])=>value);
 return <View style={s.stage2}><Text accessibilityRole="header" style={s.heading}>Approved Stage 2 information</Text>
  <Text style={s.label}>Business context</Text>
  {availableCommon.map(([label,value])=><View key={label} style={s.field}><Text style={s.label}>{label}</Text><Text selectable style={s.body}>{value}</Text></View>)}
  {!availableCommon.length?<Text style={s.meta}>No additional Business context fields were included in this approved submission.</Text>:null}
  <Text style={s.label}>{role==='investor'?'Investor information':'Professional requirements'}</Text>
  {availableRole.map(([label,value])=><View key={label} style={s.field}><Text style={s.label}>{label}</Text><Text selectable style={s.body}>{value}</Text></View>)}
  {!availableRole.length?<Text style={s.meta}>No role-specific fields were included in this approved submission.</Text>:null}
  <Text style={s.meta}>Extended market, competition and customer-validation detail is not yet captured as an approved disclosure source.</Text>
  <Text style={s.meta}>Only information approved for this active account-role is shown.</Text></View>;
}
const s=StyleSheet.create({
 page:{padding:20,paddingBottom:40,gap:16,maxWidth:760,width:'100%',alignSelf:'center'},center:{flex:1,alignItems:'center',justifyContent:'center'},
 back:{color:colors.evergreenDark,fontWeight:'700',paddingVertical:8},kicker:{color:colors.evergreen,fontSize:11,fontWeight:'800',letterSpacing:1},
 title:{color:colors.ink,fontSize:30,fontWeight:'800'},meta:{color:colors.inkMuted},card:{backgroundColor:colors.paper,borderColor:colors.border,borderWidth:1,borderRadius:14,padding:16,gap:8},
 heading:{color:colors.ink,fontWeight:'800',fontSize:17},body:{color:colors.inkMuted,lineHeight:22},foot:{color:colors.inkMuted,fontSize:12},error:{color:'#8f2830'},
 action:{minHeight:48,alignSelf:'flex-start',justifyContent:'center',paddingHorizontal:18,backgroundColor:colors.evergreen,borderRadius:12},actionText:{color:colors.white,fontWeight:'800'},disabled:{opacity:.5},
 application:{padding:16,gap:10,backgroundColor:colors.paper,borderColor:colors.border,borderWidth:1,borderRadius:14},label:{color:colors.ink,fontWeight:'700'},
 input:{minHeight:46,borderWidth:1,borderColor:colors.border,borderRadius:10,paddingHorizontal:12,color:colors.ink,backgroundColor:colors.white},noteInput:{minHeight:120,paddingTop:12},
 success:{color:colors.evergreenDark,fontWeight:'700'},locked:{color:colors.inkMuted,fontSize:13,lineHeight:20},stage2:{marginTop:8,padding:14,gap:10,borderWidth:1,borderColor:colors.border,borderRadius:12,backgroundColor:colors.accentSoft},
 errorBox:{gap:8,padding:12,borderWidth:1,borderColor:colors.border,borderRadius:10,backgroundColor:colors.paper},stage3:{marginTop:8,padding:12,gap:6,borderRadius:10,backgroundColor:colors.accentSoft},secondaryAction:{minHeight:44,alignSelf:'flex-start',justifyContent:'center',paddingHorizontal:14,borderWidth:1,borderColor:colors.border,borderRadius:10},secondaryText:{color:colors.evergreenDark,fontWeight:'700'},field:{gap:3,paddingVertical:4},
});
