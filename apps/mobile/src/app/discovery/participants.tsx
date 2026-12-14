import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useAuth } from '../../auth/AuthContext';
import { Notice } from '../../components/Notice';
import { colors } from '../../theme';
import { businessRequest, type BusinessListItem } from '../../services/businessApi';
import { discoverParticipants, saveParticipant, type PublicParticipant } from '../../services/participantDiscoveryApi';

export default function ParticipantDiscoveryScreen() {
  const params = useLocalSearchParams<{ businessId?: string; role?: 'investor'|'professional' }>();
  const { authenticatedFetch } = useAuth();
  const [businesses,setBusinesses]=useState<BusinessListItem[]>([]);const [businessId,setBusinessId]=useState('');
  const [role,setRole]=useState<'investor'|'professional'>('investor');const [query,setQuery]=useState('');const [applied,setApplied]=useState('');
  const [items,setItems]=useState<PublicParticipant[]>([]);const [cursor,setCursor]=useState<string|null>(null);const [loading,setLoading]=useState(true);const [error,setError]=useState('');const [saving,setSaving]=useState('');
  const generation=useRef(0);
  const load=useCallback(async(append=false,context=businessId,targetRole=role,term=applied)=>{
    const request=++generation.current;setLoading(true);setError('');
    try{const result=await discoverParticipants(authenticatedFetch,{businessId:context,role:targetRole,q:term||undefined,...(append&&cursor?{cursor}: {})});
      if(request!==generation.current)return;if(result.status==='locked') {setItems([]);setCursor(null);setError('Founder discovery is locked until genuine Admin publication integration is available.');return;}
      setItems(old=>append?[...old,...result.items]:result.items);setCursor(result.nextCursor);
    }catch(e){if(request===generation.current){setError(e instanceof Error?e.message:'Participant discovery is unavailable.');if(!append)setItems([]);}}
    finally{if(request===generation.current)setLoading(false);}
  },[authenticatedFetch,applied,businessId,cursor,role]);
  useFocusEffect(useCallback(()=>{let active=true;setBusinesses([]);setItems([]);setBusinessId('');setLoading(true);void businessRequest<BusinessListItem[]>(authenticatedFetch).then(page=>{
    if(!active)return;const eligible=page.data.filter(x=>x.status==='published');setBusinesses(eligible);const selected=eligible.find((item)=>item.id===params.businessId)?.id??eligible[0]?.id??'';const initialRole=params.role==='professional'?'professional':'investor';setRole(initialRole);setBusinessId(selected);if(selected)void load(false,selected,initialRole,'');else{setLoading(false);setError('Choose a Business that has been published.');}
  }).catch(e=>{if(active){setLoading(false);setError(e instanceof Error?e.message:'Founder Businesses are unavailable.');}});return()=>{active=false;generation.current+=1;};
  // current selection is loaded by this focused effect; explicit filter actions use `load`.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  },[authenticatedFetch,params.businessId,params.role]));
  async function save(item:PublicParticipant){setSaving(item.accountId);setError('');try{await saveParticipant(authenticatedFetch,{businessId,targetAccountId:item.accountId,targetType:role});}catch(e){setError(e instanceof Error?e.message:'Profile could not be saved.');}finally{setSaving('');}}
  return <ScrollView contentContainerStyle={s.page} keyboardShouldPersistTaps="handled">
    <Pressable accessibilityRole="button" onPress={()=>router.back()}><Text style={s.back}>‹  Businesses</Text></Pressable>
    <Text style={s.kicker}>FOUNDER · COUNTERPARTY EXPLORER</Text><Text accessibilityRole="header" style={s.title}>Discover people</Text>
    <Text style={s.copy}>Browse only the limited profile previews each Investor or Professional has chosen to share. Ranked recommendations are a separate, currently gated journey.</Text>
    <View style={s.card}><Text style={s.label}>Business context</Text>{businesses.map(b=><Pressable key={b.id} accessibilityRole="radio" accessibilityState={{checked:b.id===businessId}} onPress={()=>{setBusinessId(b.id);setItems([]);setCursor(null);void load(false,b.id,role,applied);}} style={[s.choice,b.id===businessId&&s.selected]}><Text style={s.label}>{b.businessName||'Business'}</Text></Pressable>)}</View>
    <View style={s.row}><Pressable accessibilityRole="tab" accessibilityState={{selected:role==='investor'}} onPress={()=>{setRole('investor');setItems([]);setCursor(null);void load(false,businessId,'investor',applied);}} style={[s.tab,role==='investor'&&s.activeTab]}><Text style={s.tabText}>Investors</Text></Pressable><Pressable accessibilityRole="tab" accessibilityState={{selected:role==='professional'}} onPress={()=>{setRole('professional');setItems([]);setCursor(null);void load(false,businessId,'professional',applied);}} style={[s.tab,role==='professional'&&s.activeTab]}><Text style={s.tabText}>Skilled professionals</Text></Pressable></View>
    <View style={s.row}><TextInput accessibilityLabel="Search public profile fields" value={query} onChangeText={setQuery} onSubmitEditing={()=>{setApplied(query.trim());setCursor(null);void load(false,businessId,role,query.trim());}} placeholder="Search names, bios, industries or skills" style={s.input}/><Pressable accessibilityRole="button" onPress={()=>{setApplied(query.trim());setCursor(null);void load(false,businessId,role,query.trim());}} style={s.search}><Text style={s.searchText}>Search</Text></Pressable></View>
    {loading?<ActivityIndicator accessibilityLabel="Loading participant profiles" color={colors.evergreen}/>:null}{error?<Notice tone="error" title="Discovery unavailable" message={error}/>:null}
    {!loading&&!error&&!items.length?<View style={s.empty}><Text style={s.label}>No discoverable profiles found</Text><Text style={s.copy}>Try another search, or come back when participants have opted in.</Text></View>:null}
    {items.map(item=><View key={item.accountId} style={s.profile}><View style={s.cardTop}><Text style={s.type}>{role==='investor'?'INVESTOR':'SKILLED PROFESSIONAL'}</Text><Text style={s.name}>{item.displayName||'Name undisclosed'}</Text></View>{item.headline?<Text style={s.headline}>{item.headline}</Text>:null}{item.bio?<Text style={s.copy} numberOfLines={4}>{item.bio}</Text>:null}
      {!!item.industries.length?<Text style={s.tag}>{item.industries.map(x=>x.label).join(' · ')}</Text>:null}{!!item.skills?.length?<Text style={s.tag}>Skills · {item.skills.map(x=>x.label).join(' · ')}</Text>:null}
      <View style={s.row}><Pressable accessibilityRole="link" onPress={()=>router.push({pathname:'/discovery/participants/[role]/[accountId]',params:{role,accountId:item.accountId,businessId}})}><Text style={s.link}>View profile</Text></Pressable><Pressable accessibilityRole="button" disabled={!!saving} onPress={()=>void save(item)} style={s.save}><Text style={s.saveText}>{saving===item.accountId?'Saving…':'Save under this Business'}</Text></Pressable></View>
    </View>)}
    {cursor&&!loading?<Pressable accessibilityRole="button" onPress={()=>void load(true)} style={s.more}><Text style={s.moreText}>Load more</Text></Pressable>:null}
  </ScrollView>;
}
const s=StyleSheet.create({page:{padding:20,paddingBottom:36,gap:14,maxWidth:760,width:'100%',alignSelf:'center'},back:{minHeight:32,color:colors.evergreenDark,fontWeight:'700'},kicker:{color:colors.evergreen,fontSize:11,fontWeight:'800',letterSpacing:1.3},title:{color:colors.ink,fontSize:29,fontWeight:'800'},copy:{color:colors.inkMuted,fontSize:14,lineHeight:21},card:{padding:14,gap:8,backgroundColor:colors.paper,borderColor:colors.border,borderWidth:1,borderRadius:14},label:{color:colors.ink,fontWeight:'700',fontSize:14},choice:{padding:9,borderRadius:9},selected:{backgroundColor:colors.mint},row:{flexDirection:'row',alignItems:'center',gap:9,flexWrap:'wrap'},tab:{borderWidth:1,borderColor:colors.border,padding:10,borderRadius:12},activeTab:{borderColor:colors.evergreen,backgroundColor:colors.mint},tabText:{color:colors.evergreenDark,fontWeight:'700'},input:{flex:1,minWidth:180,minHeight:46,paddingHorizontal:12,borderWidth:1,borderColor:colors.border,borderRadius:11,backgroundColor:colors.paper,color:colors.ink},search:{minHeight:44,justifyContent:'center',paddingHorizontal:15,backgroundColor:colors.evergreen,borderRadius:10},searchText:{color:colors.paper,fontWeight:'800'},empty:{padding:18,gap:6,borderRadius:14,backgroundColor:colors.paper,borderWidth:1,borderColor:colors.border},profile:{padding:16,gap:10,borderRadius:16,backgroundColor:colors.paper,borderWidth:1,borderColor:colors.border},cardTop:{gap:4},type:{color:colors.evergreen,fontSize:10,fontWeight:'800',letterSpacing:1},name:{color:colors.ink,fontSize:19,fontWeight:'800'},headline:{color:colors.ink,fontSize:15,fontWeight:'700'},tag:{color:colors.evergreenDark,fontSize:13,lineHeight:19},link:{color:colors.evergreenDark,fontWeight:'800',minHeight:42,textAlignVertical:'center'},save:{padding:10,borderWidth:1,borderColor:colors.evergreen,borderRadius:10},saveText:{color:colors.evergreenDark,fontWeight:'700'},more:{alignItems:'center',padding:13,borderRadius:10,backgroundColor:colors.evergreen},moreText:{color:colors.paper,fontWeight:'800'}});
