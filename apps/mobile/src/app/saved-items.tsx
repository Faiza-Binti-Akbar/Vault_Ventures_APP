import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useAuth } from '../auth/AuthContext';
import { Notice } from '../components/Notice';
import { colors, radius } from '../theme';
import { businessRequest, type BusinessListItem } from '../services/businessApi';
import { getSavedItems, removeSavedItem, type SavedItem } from '../services/participantDiscoveryApi';
import { getMyProfile } from '../services/profileApi';

export default function SavedItemsScreen() {
  const params = useLocalSearchParams<{ businessId?: string }>();
  const { authenticatedFetch } = useAuth();
  const [role, setRole] = useState('');
  const [businesses, setBusinesses] = useState<BusinessListItem[]>([]);
  const [businessId, setBusinessId] = useState('');
  const [items, setItems] = useState<SavedItem[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [removing, setRemoving] = useState('');
  const version = useRef(0);
  const [active, setActive] = useState(false);
  const load = useCallback(async (append = false, selected = businessId) => {
    const ticket = ++version.current; setLoading(true); setError('');
    try {
      const result = await getSavedItems(authenticatedFetch,{ ...(role === 'founder' && selected ? { businessId: selected } : {}), ...(append && cursor ? { cursor } : {}) });
      if (ticket === version.current) { setItems(old => append ? [...old,...result.items] : result.items); setCursor(result.nextCursor); }
    } catch (e) { if (ticket === version.current) { setError(e instanceof Error ? e.message : 'Saved items could not be loaded.'); if (!append) setItems([]); } }
    finally { if (ticket === version.current) setLoading(false); }
  },[authenticatedFetch,businessId,cursor,role,version]);
  useFocusEffect(useCallback(() => {
    let alive=true;setActive(false);setItems([]);setBusinesses([]);setBusinessId('');setLoading(true);setError('');
    void (async()=>{ try { const profile=await getMyProfile(authenticatedFetch);if(!alive)return;setRole(profile.roleCode);
      if(profile.roleCode==='founder'){const page=await businessRequest<BusinessListItem[]>(authenticatedFetch);if(!alive)return;setBusinesses(page.data);const initial=page.data.find((item)=>item.id===params.businessId)?.id??page.data[0]?.id??'';setBusinessId(initial);if(initial)void load(false,initial);else{setItems([]);setLoading(false);}}
      else {setActive(true);}
    }catch(e){if(alive){setError(e instanceof Error?e.message:'Saved items are unavailable.');setLoading(false);}}})();
    return()=>{alive=false;version.current+=1;};
  // `load` is intentionally invoked with the just-resolved role/context above.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  },[authenticatedFetch,params.businessId]));
  useFocusEffect(useCallback(()=>{if(active && role!=='founder')void load(false,'');return()=>{version.current+=1;};},[active,load,role]));
  useFocusEffect(useCallback(()=>{if(active&&role==='founder'&&businessId)void load(false,businessId);return()=>{version.current+=1;};},[active,businessId,load,role]));
  async function remove(item: SavedItem) { setRemoving(item.bookmarkId);setError('');try{await removeSavedItem(authenticatedFetch,item.bookmarkId,role==='founder'?businessId:undefined);setItems(old=>old.filter(x=>x.bookmarkId!==item.bookmarkId));}catch(e){setError(e instanceof Error?e.message:'Saved item could not be removed.');}finally{setRemoving('');} }
  const founder=role==='founder';
  return <ScrollView contentContainerStyle={s.page}>
    <Pressable accessibilityRole="button" onPress={()=>router.back()}><Text style={s.back}>‹  Back</Text></Pressable>
    <Text style={s.kicker}>PRIVATE TO THIS ROLE</Text><Text accessibilityRole="header" style={s.title}>Saved opportunities</Text>
    <Text style={s.copy}>{founder?'Saved Investors and Skilled Professionals are grouped under the Business you selected.':'Your saved Businesses stay private to your active role.'} A saved item never grants contact or profile access.</Text>
    {founder?<View style={s.selector}><Text style={s.label}>Business context</Text>{businesses.map(item=><Pressable key={item.id} accessibilityRole="radio" accessibilityState={{checked:item.id===businessId}} onPress={()=>{setBusinessId(item.id);setItems([]);setCursor(null);void load(false,item.id);}} style={[s.business,item.id===businessId&&s.selected]}><Text style={s.label}>{item.businessName||'Unnamed Business'}</Text><Text style={s.hint}>{item.status.replace('_',' ')}</Text></Pressable>)}{!businesses.length&&!loading?<Text style={s.hint}>Create a Business to organize saved counterparties.</Text>:null}</View>:null}
    {loading?<ActivityIndicator accessibilityLabel="Loading saved opportunities" color={colors.evergreen}/>:null}
    {error?<Notice tone="error" title="Saved items unavailable" message={error}/>:null}
    {!loading&&!error&&(founder?!!businessId:!!role) ? items.map(item=><View key={item.bookmarkId} style={s.card}>
      <Text style={s.type}>{item.targetType==='business'?'BUSINESS OPPORTUNITY':item.targetType==='investor'?'INVESTOR':'SKILLED PROFESSIONAL'}</Text>
      {item.available&&item.target?<><Text style={s.cardTitle}>{'businessName' in item.target?item.target.businessName:item.target.displayName||item.target.headline||'Participant profile'}</Text>
        {'headline' in item.target&&item.target.headline?<Text style={s.copy}>{item.target.headline}</Text>:null}{'industries' in item.target&&item.target.industries.length?<Text style={s.hint}>{item.target.industries.map(x=>x.label).join(' · ')}</Text>:null}</>
        :<Text style={s.copy}>This saved target is no longer available. The private bookmark is retained until you remove it.</Text>}
      <Pressable accessibilityRole="button" accessibilityLabel="Remove saved opportunity" disabled={!!removing} onPress={()=>void remove(item)} style={s.remove}><Text style={s.removeText}>{removing===item.bookmarkId?'Removing…':'Remove saved item'}</Text></Pressable>
    </View>):null}
    {!loading&&!error&&(founder?!!businessId:!!role) ? items.length===0?<View style={s.empty}><Text style={s.cardTitle}>Nothing saved yet</Text><Text style={s.copy}>Save an eligible profile or Business to find it here later.</Text></View>:null:null}
    {cursor&&!loading?<Pressable accessibilityRole="button" onPress={()=>void load(true)} style={s.more}><Text style={s.moreText}>Load more</Text></Pressable>:null}
  </ScrollView>;
}
const s=StyleSheet.create({page:{padding:20,paddingBottom:36,gap:14,maxWidth:720,width:'100%',alignSelf:'center'},back:{color:colors.evergreenDark,minHeight:30,fontWeight:'700'},kicker:{color:colors.evergreen,fontSize:11,letterSpacing:1.3,fontWeight:'800'},title:{color:colors.ink,fontSize:29,fontWeight:'800'},copy:{color:colors.inkMuted,fontSize:14,lineHeight:21},selector:{gap:8},label:{color:colors.ink,fontSize:14,fontWeight:'700'},business:{padding:12,borderWidth:1,borderColor:colors.border,borderRadius:12,backgroundColor:colors.paper},selected:{borderColor:colors.evergreen,backgroundColor:colors.mint},hint:{color:colors.inkMuted,fontSize:12,lineHeight:18},card:{padding:16,gap:9,borderRadius:radius.medium,borderWidth:1,borderColor:colors.border,backgroundColor:colors.paper},type:{color:colors.evergreen,fontSize:10,fontWeight:'800',letterSpacing:1},cardTitle:{color:colors.ink,fontSize:18,fontWeight:'800'},remove:{alignSelf:'flex-start',minHeight:40,justifyContent:'center'},removeText:{color:'#8f2830',fontWeight:'800'},empty:{padding:18,gap:8,borderRadius:14,backgroundColor:colors.paper,borderWidth:1,borderColor:colors.border},more:{alignItems:'center',padding:13,backgroundColor:colors.evergreen,borderRadius:11},moreText:{color:colors.paper,fontWeight:'800'}});
