import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useAuth } from '../../auth/AuthContext';
import { colors } from '../../theme';
import { BusinessTeaser, getDiscoveredBusiness } from '../../services/discoveryApi';

export default function DiscoveryDetailScreen() {
  const { businessId } = useLocalSearchParams<{ businessId: string }>();
  const { authenticatedFetch } = useAuth(); const [item, setItem] = useState<BusinessTeaser | null>(null); const [error, setError] = useState('');
  useEffect(() => { let alive = true; void getDiscoveredBusiness(authenticatedFetch, businessId).then((value) => { if (alive) setItem(value); }).catch((e) => { if (alive) setError(e instanceof Error ? e.message : 'Business could not be loaded.'); }); return () => { alive = false; }; }, [authenticatedFetch, businessId]);
  if (!item && !error) return <View style={s.center}><ActivityIndicator accessibilityLabel="Loading business" color={colors.evergreen} /></View>;
  return <ScrollView contentContainerStyle={s.page}><Pressable accessibilityRole="button" onPress={() => router.back()}><Text style={s.back}>‹  Back to Discovery</Text></Pressable>{error ? <Text style={s.error}>{error}</Text> : item && <><Text style={s.kicker}>PUBLISHED BUSINESS · STAGE 1 DISCLOSURE</Text><Text style={s.title}>{item.businessName}</Text><Text style={s.meta}>{[item.industryLabel,item.stageLabel,item.location].filter(Boolean).join(' · ') || 'Some details are undisclosed'}</Text><Section title="Overview" body={item.description}/><Section title="Business model" body={item.businessModelSummary}/><Section title="Market & competition" body={item.marketCompetitionSummary}/><Section title="Traction & validation" body={item.tractionValidationSummary}/><Text style={s.foot}>This read-only preview contains information approved for Stage 1 disclosure.</Text></>}</ScrollView>;
}
function Section({title,body}:{title:string;body:string|null}) { return <View style={s.card}><Text style={s.heading}>{title}</Text><Text style={s.body}>{body || 'Not disclosed in this preview.'}</Text></View>; }
const s=StyleSheet.create({page:{padding:20,paddingBottom:40,gap:16,maxWidth:760,width:'100%',alignSelf:'center'},center:{flex:1,alignItems:'center',justifyContent:'center'},back:{color:colors.evergreenDark,fontWeight:'700',paddingVertical:8},kicker:{color:colors.evergreen,fontSize:11,fontWeight:'800',letterSpacing:1},title:{color:colors.ink,fontSize:30,fontWeight:'800'},meta:{color:colors.inkMuted},card:{backgroundColor:colors.paper,borderColor:colors.border,borderWidth:1,borderRadius:14,padding:16,gap:8},heading:{color:colors.ink,fontWeight:'800',fontSize:17},body:{color:colors.inkMuted,lineHeight:22},foot:{color:colors.inkMuted,fontSize:12},error:{color:'#8f2830'}});
