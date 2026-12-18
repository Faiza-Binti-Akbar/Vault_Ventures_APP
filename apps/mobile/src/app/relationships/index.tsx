import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useAuth } from '../../auth/AuthContext';
import { Notice } from '../../components/Notice';
import { businessRequest, type BusinessListItem } from '../../services/businessApi';
import { appendUniqueBusinesses } from '../../services/relationshipBusinessPagination';
import { readWorkspace } from '../../workspace/WorkspaceContext';
import { colors, radius, spacing } from '../../theme';
import { listApplications, listConnections, listDisclosureRequests, listInterests, type Application, type Connection, type ConnectionStatus, type DisclosureRequest, type Interest, type ParticipantRole } from '../../services/relationshipApi';

type Tab = 'interests' | 'applications' | 'connections';
export default function RelationshipsScreen() {
  const { authenticatedFetch } = useAuth();
  const [role, setRole] = useState<ParticipantRole>();
  const [tab, setTab] = useState<Tab>('interests');
  const [direction, setDirection] = useState<'incoming'|'outgoing'>('incoming');
  const [businesses, setBusinesses] = useState<BusinessListItem[]>([]);
  const [businessId, setBusinessId] = useState('');
  const businessesRef = useRef<BusinessListItem[]>([]);
  const [businessCursor, setBusinessCursor] = useState<string | null>(null);
  const [businessPageLoading, setBusinessPageLoading] = useState(false);
  const [businessPageError, setBusinessPageError] = useState('');
  const businessPageLock = useRef(false);
  const [interests, setInterests] = useState<Interest[]>([]);
  const [applications, setApplications] = useState<Application[]>([]);
  const [connections, setConnections] = useState<Connection[]>([]);
  const [disclosureRequests, setDisclosureRequests] = useState<DisclosureRequest[]>([]);
  const [disclosureError, setDisclosureError] = useState('');
  const [connectionStatus, setConnectionStatus] = useState<ConnectionStatus | 'all'>('active');
  const [connectionRole, setConnectionRole] = useState<'all' | 'investor' | 'professional'>('all');
  const [searchInput, setSearchInput] = useState('');
  const [connectionSearch, setConnectionSearch] = useState('');
  const [connectionCursor, setConnectionCursor] = useState<string | null>(null);
  const [moreLoading, setMoreLoading] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const ticket = useRef(0);

  const load = useCallback(async () => {
    const current = ++ticket.current;
    setLoading(true); setError(''); setDisclosureError(''); setDisclosureRequests([]); setInterests([]); setApplications([]); setConnections([]); setConnectionCursor(null);
    try {
      const workspace = await readWorkspace(authenticatedFetch);
      if (!['founder','investor','professional'].includes(workspace.roleCode)) throw new Error('This workspace is unavailable.');
      const activeRole = workspace.roleCode as ParticipantRole;
      setRole(activeRole);
      let selectedBusinessId = businessId;
      if (activeRole === 'founder') {
        const page = await businessRequest<BusinessListItem[]>(authenticatedFetch, '?limit=50');
        if (current !== ticket.current) return;
        const retainedSelection = businessesRef.current.find(item => item.id === businessId);
        selectedBusinessId = page.data.some(item => item.id === businessId) || retainedSelection
          ? businessId : page.data[0]?.id ?? '';
        const nextBusinesses = appendUniqueBusinesses(page.data, retainedSelection ? [retainedSelection] : []);
        businessesRef.current = nextBusinesses;
        setBusinesses(nextBusinesses);
        setBusinessCursor(page.page?.nextCursor ?? null);
        setBusinessPageError('');
        setBusinessId(selectedBusinessId);
      } else {
        selectedBusinessId = '';
        businessesRef.current = [];
        setBusinesses([]);
        setBusinessCursor(null);
        setBusinessPageError('');
        setBusinessId('');
      }
      const interestBusiness = activeRole === 'founder' && direction === 'outgoing' ? selectedBusinessId : undefined;
      const [interestPage, applicationPage, connectionPage, disclosurePage] = await Promise.all([
        activeRole === 'founder' && direction === 'outgoing' && !selectedBusinessId ? Promise.resolve({ items: [], nextCursor: null, limit: 20 }) : listInterests(authenticatedFetch, { direction, ...(interestBusiness ? { businessId: interestBusiness } : {}) }),
        activeRole === 'professional' ? listApplications(authenticatedFetch) : activeRole === 'founder' && selectedBusinessId ? listApplications(authenticatedFetch, { businessId: selectedBusinessId }) : Promise.resolve({ items: [], nextCursor: null, limit: 20 }),
        activeRole === 'founder' && selectedBusinessId ? listConnections(authenticatedFetch, { businessId: selectedBusinessId,
          status: connectionStatus, role: connectionRole === 'all' ? undefined : connectionRole, search: connectionSearch || undefined, limit: 20 })
          : activeRole !== 'founder' ? listConnections(authenticatedFetch, { status: connectionStatus, search: connectionSearch || undefined, limit: 20 })
            : Promise.resolve({ items: [], nextCursor: null, limit: 20 }),
        activeRole === 'founder' && selectedBusinessId ? listDisclosureRequests(authenticatedFetch, { businessId: selectedBusinessId, state: 'pending', limit: 20 })
          .catch(e => { if (current === ticket.current) setDisclosureError(e instanceof Error ? e.message : 'Disclosure requests could not be loaded.'); return { items: [], nextCursor: null, limit: 20 }; })
          : Promise.resolve({ items: [], nextCursor: null, limit: 20 }),
      ]);
      if (current !== ticket.current) return;
      setInterests(interestPage.items); setApplications(applicationPage.items); setConnections(connectionPage.items); setConnectionCursor(connectionPage.nextCursor); setDisclosureRequests(disclosurePage.items);
    } catch (e) { if (current === ticket.current) setError(e instanceof Error ? e.message : 'Relationships could not be loaded.'); }
    finally { if (current === ticket.current) setLoading(false); }
  }, [authenticatedFetch, businessId, connectionRole, connectionSearch, connectionStatus, direction]);

  function selectBusiness(id: string) {
    if (id === businessId) return;
    ticket.current += 1;
    setBusinessId(id);
  }

  async function loadMoreBusinesses() {
    const current = ticket.current;
    const cursor = businessCursor;
    if (role !== 'founder' || !cursor || businessPageLock.current) return;
    businessPageLock.current = true;
    setBusinessPageLoading(true);
    setBusinessPageError('');
    try {
      const page = await businessRequest<BusinessListItem[]>(authenticatedFetch,
        `?limit=50&cursor=${encodeURIComponent(cursor)}`);
      if (current !== ticket.current || role !== 'founder') return;
      const nextBusinesses = appendUniqueBusinesses(businessesRef.current, page.data);
      businessesRef.current = nextBusinesses;
      setBusinesses(nextBusinesses);
      setBusinessCursor(page.page?.nextCursor ?? null);
    } catch (e) {
      if (current === ticket.current) setBusinessPageError(e instanceof Error ? e.message : 'More Businesses could not be loaded.');
    } finally {
      businessPageLock.current = false;
      setBusinessPageLoading(false);
    }
  }

  const loadDisclosureRequests = useCallback(async () => {
    if (role !== 'founder' || !businessId) { setDisclosureRequests([]); setDisclosureError(''); return; }
    setDisclosureError('');
    try { const page = await listDisclosureRequests(authenticatedFetch, { businessId, state: 'pending', limit: 20 }); setDisclosureRequests(page.items); }
    catch (e) { setDisclosureError(e instanceof Error ? e.message : 'Disclosure requests could not be loaded.'); }
  }, [authenticatedFetch, businessId, role]);

  useFocusEffect(useCallback(() => { void load(); return () => { ticket.current += 1; }; }, [load]));

  async function run(id: string, action: string, operation: () => Promise<unknown>) {
    setBusy(id); setError('');
    try { await operation(); await load(); }
    catch (e) { setError(e instanceof Error ? e.message : 'The action could not be completed.'); }
    finally { setBusy(''); }
  }

  useEffect(() => {
    const timer = setTimeout(() => setConnectionSearch(searchInput.normalize('NFKC').trim()), 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  async function loadMoreConnections() {
    if (!connectionCursor || moreLoading || !role) return;
    const current = ticket.current; setMoreLoading(true);
    try {
      const page = await listConnections(authenticatedFetch, { ...(role === 'founder' ? { businessId } : {}),
        cursor: connectionCursor, status: connectionStatus, ...(role === 'founder' && connectionRole !== 'all' ? { role: connectionRole } : {}),
        ...(connectionSearch ? { search: connectionSearch } : {}), limit: 20 });
      if (current === ticket.current) { setConnections(items => [...items, ...page.items]); setConnectionCursor(page.nextCursor); }
    } catch (e) { setError(e instanceof Error ? e.message : 'More Connections could not be loaded.'); }
    finally { setMoreLoading(false); }
  }

  return <ScrollView contentContainerStyle={s.page}>
    <Text style={s.kicker}>RELATIONSHIPS</Text><Text accessibilityRole="header" style={s.title}>Interests & applications</Text>
    <Text style={s.subtitle}>Track explicit responses and confirmed connections for this workspace.</Text>
    <View style={s.tabs}>{(['interests','applications','connections'] as Tab[]).map(item => <Pressable key={item} accessibilityRole="tab" accessibilityState={{ selected: tab === item }} onPress={() => setTab(item)} style={[s.tab,tab===item&&s.tabActive]}><Text style={[s.tabText,tab===item&&s.tabTextActive]}>{item === 'interests' ? 'Interests' : item === 'applications' ? 'Applications' : 'Connections'}</Text></Pressable>)}</View>
    {role === 'founder' && (tab !== 'interests' || direction === 'outgoing') ? <View style={s.card} accessibilityLabel="Business context selector">
      <Text style={s.label}>Business context</Text>
      {!businesses.length&&!loading&&!error?<Text style={s.muted}>No owned Businesses are available.</Text>:null}
      {businesses.map(b => <Pressable key={b.id} accessibilityRole="radio" accessibilityState={{ checked: b.id === businessId }} onPress={() => selectBusiness(b.id)} style={[s.business,businessId===b.id&&s.selected]}><Text style={s.body}>{b.businessName || 'Unnamed Business'}</Text><Text style={s.muted}>{b.status}</Text></Pressable>)}
      {businessPageError?<View accessibilityRole="alert"><Notice tone="error" title="More Businesses unavailable" message={businessPageError}/><Pressable accessibilityRole="button" accessibilityLabel="Retry loading more Businesses" disabled={businessPageLoading} onPress={()=>void loadMoreBusinesses()} style={s.secondaryButton}><Text style={s.secondaryText}>Retry Businesses</Text></Pressable></View>:null}
      {businessCursor?<Pressable accessibilityRole="button" accessibilityState={{disabled:businessPageLoading,busy:businessPageLoading}} accessibilityLabel="Load more owned Businesses" disabled={businessPageLoading} onPress={()=>void loadMoreBusinesses()} style={s.secondaryButton}>
        {businessPageLoading?<ActivityIndicator accessibilityLabel="Loading more Businesses" color={colors.evergreen}/>:<Text style={s.secondaryText}>Load more Businesses</Text>}
      </Pressable>:null}
    </View> : null}
    {tab === 'interests' ? <View style={s.segment}>{(['incoming','outgoing'] as const).map(value => <Pressable key={value} accessibilityRole="tab" accessibilityState={{ selected: direction === value }} onPress={() => setDirection(value)} style={[s.segmentItem,direction===value&&s.segmentSelected]}><Text style={s.segmentText}>{value === 'incoming' ? 'Incoming' : 'Sent'}</Text></Pressable>)}</View> : null}
    {loading ? <View style={s.state}><ActivityIndicator accessibilityLabel="Loading relationship records" color={colors.evergreen}/><Text style={s.muted}>Loading your records…</Text></View> : null}
    {error ? <View accessibilityRole="alert"><Notice tone="error" title="Relationships unavailable" message={error}/><Pressable accessibilityRole="button" accessibilityLabel="Retry loading relationship records" onPress={()=>void load()} style={s.secondaryButton}><Text style={s.secondaryText}>Retry relationships</Text></Pressable></View> : null}
    {!loading&&!error&&tab==='interests'&&!interests.length ? <Empty title="No interests here yet" body="New interest requests and your sent requests will appear here."/> : null}
    {!loading&&!error&&tab==='applications'&&!applications.length ? <Empty title="No applications to show" body={role==='professional'?'Applications you submit to eligible Businesses will appear here.':'Applications for this Business will appear here when received.'}/> : null}
    {!loading&&!error&&tab==='connections'&&!connections.length ? <Empty title={connectionStatus==='active'?'No active Connections':connectionStatus==='closed'?'No closed Connections':'No Connections yet'} body="Connections are created on explicit acceptance. Closing one ends future relationship access and preserves its history."/> : null}
    {tab==='connections'&&role==='founder'&&businessId?<View style={s.card}><Text style={s.cardTitle}>Stage 2 requests</Text><Text style={s.body}>Only explicit Founder approval grants role-specific extended information.</Text>{disclosureError?<Notice tone="error" title="Requests unavailable" message={disclosureError}/>:null}{!disclosureError&&!disclosureRequests.length?<Text style={s.muted}>No pending Stage 2 requests for this Business.</Text>:null}{disclosureRequests.map(item=><Pressable key={item.authorizationId} accessibilityRole="button" onPress={()=>router.push({pathname:'/relationships/connections/[connectionId]',params:{connectionId:item.connectionId}})} style={s.business}><Text style={s.body}>{item.viewer.displayName||item.viewer.role} · {item.viewer.role==='investor'?'Investor':'Professional'}</Text><Text style={s.muted}>Requested {new Date(item.requestedAt).toLocaleDateString()} · review this Connection</Text></Pressable>)}<Pressable accessibilityRole="button" onPress={()=>void loadDisclosureRequests()} style={s.secondaryButton}><Text style={s.secondaryText}>Refresh requests</Text></Pressable></View>:null}
    {tab==='connections'?<View style={s.filters}>
      <Text style={s.label}>Connection status</Text><View style={s.segment}>{(['active','closed','all'] as const).map(value=><Pressable key={value} accessibilityRole="tab" accessibilityState={{selected:connectionStatus===value}} onPress={()=>{ticket.current+=1;setConnectionStatus(value);}} style={[s.segmentItem,connectionStatus===value&&s.segmentSelected]}><Text style={s.segmentText}>{value==='all'?'All':value==='active'?'Active':'Closed'}</Text></Pressable>)}</View>
      <TextInput accessibilityLabel="Search Connections by Business or participant name" placeholder="Search Business or participant" placeholderTextColor={colors.inkMuted} value={searchInput} onChangeText={value=>{ticket.current+=1;setSearchInput(value);}} maxLength={80} returnKeyType="search" style={s.search}/>
      {searchInput?<Pressable accessibilityRole="button" onPress={()=>{ticket.current+=1;setSearchInput('');}} style={s.secondaryButton}><Text style={s.secondaryText}>Clear search</Text></Pressable>:null}
      {role==='founder'?<><Text style={s.label}>Participant role</Text><View style={s.segment}>{(['all','investor','professional'] as const).map(value=><Pressable key={value} accessibilityRole="tab" accessibilityState={{selected:connectionRole===value}} onPress={()=>{ticket.current+=1;setConnectionRole(value);}} style={[s.segmentItem,connectionRole===value&&s.segmentSelected]}><Text style={s.segmentText}>{value==='all'?'All roles':value==='investor'?'Investor':'Professional'}</Text></Pressable>)}</View></>:null}
    </View>:null}
    {tab==='interests'?interests.map(item=><Pressable key={item.interestId} accessibilityRole="button" onPress={()=>router.push({pathname:'/relationships/interests/[interestId]',params:{interestId:item.interestId}})} style={s.card}>
      <Text style={s.kicker}>{item.direction==='incoming'?'INCOMING INTEREST':'SENT INTEREST'} · {item.status.toUpperCase()}</Text><Text style={s.cardTitle}>{item.direction==='incoming'?item.participant?.displayName||item.participant?.role:item.business?.name||'Business'}</Text><Text style={s.body}>{item.direction==='incoming'?`${item.participant?.role==='professional'?'Skilled Professional':item.participant?.role==='investor'?'Investor':'Founder'} · ${item.business?.name||'Business'}`:`To ${item.participant?.displayName||item.participant?.role||'counterparty'}`}</Text>
      {item.direction==='incoming'&&item.status==='pending'?<View style={s.actions}><Pressable accessibilityRole="button" disabled={!!busy} onPress={e=>{e.stopPropagation();void run(item.interestId,'accept',async()=>{const{respondInterest}=await import('../../services/relationshipApi');return respondInterest(authenticatedFetch,item.interestId,'accept');});}} style={s.primary}><Text style={s.primaryText}>{busy===item.interestId?'Working…':'Accept'}</Text></Pressable><Pressable accessibilityRole="button" disabled={!!busy} onPress={e=>{e.stopPropagation();void run(item.interestId,'decline',async()=>{const{respondInterest}=await import('../../services/relationshipApi');return respondInterest(authenticatedFetch,item.interestId,'decline');});}} style={s.secondaryButton}><Text style={s.secondaryText}>Decline</Text></Pressable></View>:null}
      {item.direction==='outgoing'&&item.status==='pending'?<Pressable accessibilityRole="button" disabled={!!busy} onPress={e=>{e.stopPropagation();void run(item.interestId,'withdraw',async()=>{const{withdrawInterest}=await import('../../services/relationshipApi');return withdrawInterest(authenticatedFetch,item.interestId);});}} style={s.secondaryButton}><Text style={s.secondaryText}>{busy===item.interestId?'Working…':'Withdraw pending interest'}</Text></Pressable>:null}
    </Pressable>):null}
    {tab==='applications'?applications.map(item=><Pressable key={item.applicationId} accessibilityRole="button" onPress={()=>router.push({pathname:'/relationships/applications/[applicationId]',params:{applicationId:item.applicationId}})} style={s.card}><Text style={s.kicker}>APPLICATION · {item.status.replace('_',' ').toUpperCase()}</Text><Text style={s.cardTitle}>{role==='founder'?item.applicant?.displayName||'Professional applicant':item.business?.name||'Business'}</Text><Text style={s.body}>{item.interestedRole}</Text><Text style={s.muted}>Submitted {new Date(item.submittedAt).toLocaleDateString()}</Text></Pressable>):null}
    {tab==='connections'?connections.map(item=><Pressable key={item.connectionId} accessibilityRole="button" onPress={()=>router.push({pathname:'/relationships/connections/[connectionId]',params:{connectionId:item.connectionId}})} style={s.card}><Text style={s.kicker}>{item.status==='active'?'ACTIVE CONNECTION':'CLOSED CONNECTION'} · STAGE 1</Text><Text style={s.cardTitle}>{item.business.name||'Business'}</Text><Text style={s.body}>{item.counterparty?.displayName||item.counterpartyRole}</Text><Text style={s.muted}>Connected {new Date(item.connectedAt).toLocaleDateString()}{item.closedAt?` · Closed ${new Date(item.closedAt).toLocaleDateString()}`:''}</Text></Pressable>):null}
    {tab==='connections'&&connectionCursor&&!loading?<Pressable accessibilityRole="button" disabled={moreLoading} onPress={()=>void loadMoreConnections()} style={s.secondaryButton}><Text style={s.secondaryText}>{moreLoading?'Loading…':'Load more Connections'}</Text></Pressable>:null}
    <Pressable accessibilityRole="button" onPress={()=>router.back()} style={s.back}><Text style={s.secondaryText}>Back</Text></Pressable>
  </ScrollView>;
}
function Empty({title,body}:{title:string;body:string}){return <View style={s.empty}><Text style={s.cardTitle}>{title}</Text><Text style={s.body}>{body}</Text></View>;}
const s=StyleSheet.create({page:{padding:spacing.large,paddingBottom:40,gap:spacing.medium,maxWidth:720,width:'100%',alignSelf:'center'},kicker:{color:colors.evergreen,fontSize:11,fontWeight:'800',letterSpacing:1},title:{color:colors.ink,fontSize:29,fontWeight:'800'},subtitle:{color:colors.inkMuted,fontSize:15,lineHeight:22},tabs:{flexDirection:'row',gap:spacing.xsmall},tab:{flex:1,minHeight:44,alignItems:'center',justifyContent:'center',borderWidth:1,borderColor:colors.border,borderRadius:radius.small,backgroundColor:colors.paper},tabActive:{backgroundColor:colors.evergreen,borderColor:colors.evergreen},tabText:{color:colors.inkMuted,fontWeight:'700',fontSize:12},tabTextActive:{color:colors.white},segment:{flexDirection:'row',gap:spacing.small},segmentItem:{flex:1,minHeight:42,justifyContent:'center',alignItems:'center',borderRadius:radius.small,backgroundColor:colors.paper,borderWidth:1,borderColor:colors.border},segmentSelected:{borderColor:colors.accent,backgroundColor:colors.accentSoft},segmentText:{color:colors.ink,fontWeight:'700'},filters:{gap:spacing.small},search:{minHeight:46,paddingHorizontal:12,borderWidth:1,borderColor:colors.border,borderRadius:radius.small,color:colors.ink,backgroundColor:colors.paper},state:{minHeight:100,alignItems:'center',justifyContent:'center',gap:8},card:{padding:spacing.medium,gap:8,backgroundColor:colors.paper,borderWidth:1,borderColor:colors.border,borderRadius:radius.medium},cardTitle:{color:colors.ink,fontSize:17,fontWeight:'800'},body:{color:colors.inkMuted,fontSize:14,lineHeight:20},muted:{color:colors.inkMuted,fontSize:12},empty:{padding:spacing.large,gap:8,borderWidth:1,borderColor:colors.border,borderRadius:radius.medium,backgroundColor:colors.paper},actions:{flexDirection:'row',gap:8,marginTop:4},primary:{minHeight:44,paddingHorizontal:18,alignItems:'center',justifyContent:'center',backgroundColor:colors.evergreen,borderRadius:radius.small},primaryText:{color:colors.white,fontWeight:'800'},secondaryButton:{minHeight:44,paddingHorizontal:16,alignItems:'center',justifyContent:'center',borderWidth:1,borderColor:colors.border,borderRadius:radius.small},secondaryText:{color:colors.evergreenDark,fontWeight:'700'},business:{padding:10,gap:3,borderWidth:1,borderColor:colors.border,borderRadius:radius.small},selected:{borderColor:colors.accent,backgroundColor:colors.accentSoft},label:{fontWeight:'800',color:colors.ink},back:{minHeight:44,alignItems:'center',justifyContent:'center'}});
