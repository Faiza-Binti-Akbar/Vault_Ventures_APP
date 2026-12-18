import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useAuth } from '../../../../auth/AuthContext';
import { Notice } from '../../../../components/Notice';
import { colors, radius } from '../../../../theme';
import { getParticipantDetail, saveParticipant, type PublicParticipant } from '../../../../services/participantDiscoveryApi';
import { createInterest } from '../../../../services/relationshipApi';

export default function PublicParticipantDetailScreen(){
  const{authenticatedFetch}=useAuth();const{role,accountId,businessId}=useLocalSearchParams<{role:string;accountId:string;businessId:string}>();
  const targetRole=role==='investor'||role==='professional'?role:null;const[profile,setProfile]=useState<PublicParticipant>();const[loading,setLoading]=useState(true);const[error,setError]=useState('');const[saving,setSaving]=useState(false);const[interestBusy,setInterestBusy]=useState(false);const[success,setSuccess]=useState('');const request=useRef(0);
  const load=useCallback(async()=>{const ticket=++request.current;setLoading(true);setError('');if(!targetRole||!accountId||!businessId){setError('This profile is unavailable.');setLoading(false);return;}
    try{const value=await getParticipantDetail(authenticatedFetch,businessId,targetRole,accountId);if(ticket===request.current)setProfile(value);}catch(e){if(ticket===request.current)setError(e instanceof Error?e.message:'This profile is unavailable.');}finally{if(ticket===request.current)setLoading(false);}
  },[accountId,authenticatedFetch,businessId,targetRole]);
  useFocusEffect(useCallback(()=>{void load();return()=>{request.current+=1;};},[load]));
  async function save(){if(!targetRole||!businessId||!accountId)return;setSaving(true);setError('');try{await saveParticipant(authenticatedFetch,{businessId,targetAccountId:accountId,targetType:targetRole});}catch(e){setError(e instanceof Error?e.message:'Profile could not be saved.');}finally{setSaving(false);}}
  async function expressInterest(){if(!targetRole||!businessId||!accountId||interestBusy)return;setInterestBusy(true);setError('');setSuccess('');try{const result=await createInterest(authenticatedFetch,{businessId,targetAccountId:accountId,targetRole});setSuccess(result.direction==='outgoing'?'Your interest is recorded and awaiting the participant’s response.':'An interest request already exists for this Business and role.');}catch(e){setError(e instanceof Error?e.message:'Interest could not be sent.');}finally{setInterestBusy(false);}}
  return <ScrollView contentContainerStyle={s.page}><Pressable accessibilityRole="button" onPress={()=>router.back()}><Text style={s.back}>‹  Back to people</Text></Pressable>
    {loading?<ActivityIndicator accessibilityLabel="Loading participant profile" color={colors.evergreen}/>:null}{error?<Notice tone="error" title="Profile unavailable" message={error}/>:null}
    {profile?<View style={s.card}><Text style={s.kicker}>{profile.role==='investor'?'INVESTOR':'SKILLED PROFESSIONAL'} · SHARED PREVIEW</Text><Text accessibilityRole="header" style={s.title}>{profile.displayName||'Name undisclosed'}</Text>
      {profile.headline?<Text style={s.headline}>{profile.headline}</Text>:null}{profile.bio?<Text style={s.copy}>{profile.bio}</Text>:<Text style={s.copy}>No public introduction provided.</Text>}
      {!!profile.industries.length?<View style={s.group}><Text style={s.label}>Declared industries</Text><Text style={s.copy}>{profile.industries.map(x=>x.label).join(' · ')}</Text></View>:null}
      {!!profile.skills?.length?<View style={s.group}><Text style={s.label}>Shared skills</Text><Text style={s.copy}>{profile.skills.map(x=>x.label).join(' · ')}</Text></View>:null}
      <Text style={s.note}>Private preferences, financial information, experience history, compensation, contact information and verification are not included in this preview.</Text>
      <Pressable accessibilityRole="button" disabled={interestBusy} onPress={()=>Alert.alert('Send interest?',`Send a Business-specific interest to ${profile.displayName||'this participant'}? No confidential information will be unlocked.`,[{text:'Cancel',style:'cancel'},{text:'Send interest',onPress:()=>void expressInterest()}])} style={s.save}><Text style={s.saveText}>{interestBusy?'Sending…':'Express interest'}</Text></Pressable>
      <Pressable accessibilityRole="button" disabled={saving} onPress={()=>void save()} style={s.saveSecondary}><Text style={s.saveSecondaryText}>{saving?'Saving…':'Save under this Business'}</Text></Pressable>
      {success?<Text accessibilityRole="summary" style={s.success}>{success}</Text>:null}
    </View>:null}
  </ScrollView>;
}
const s=StyleSheet.create({page:{padding:20,paddingBottom:36,gap:14,maxWidth:700,width:'100%',alignSelf:'center'},back:{minHeight:38,color:colors.evergreenDark,fontWeight:'700'},card:{padding:20,gap:14,borderWidth:1,borderColor:colors.border,borderRadius:radius.medium,backgroundColor:colors.paper},kicker:{color:colors.evergreen,fontSize:10,fontWeight:'800',letterSpacing:1},title:{color:colors.ink,fontSize:29,fontWeight:'800'},headline:{color:colors.ink,fontSize:17,fontWeight:'700'},copy:{color:colors.inkMuted,fontSize:15,lineHeight:23},group:{gap:5},label:{color:colors.ink,fontWeight:'800'},note:{color:colors.inkMuted,fontSize:12,lineHeight:18,borderTopWidth:1,borderTopColor:colors.border,paddingTop:12},save:{alignSelf:'flex-start',minHeight:44,justifyContent:'center',paddingHorizontal:15,borderRadius:10,backgroundColor:colors.evergreen},saveText:{color:colors.paper,fontWeight:'800'},saveSecondary:{alignSelf:'flex-start',minHeight:44,justifyContent:'center',paddingHorizontal:15,borderRadius:10,borderWidth:1,borderColor:colors.border},saveSecondaryText:{color:colors.evergreenDark,fontWeight:'700'},success:{color:colors.evergreenDark,fontWeight:'700'}});
