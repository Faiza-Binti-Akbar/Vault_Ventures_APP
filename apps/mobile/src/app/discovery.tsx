import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { useAuth } from '../auth/AuthContext';
import { colors } from '../theme';
import { BusinessTeaser, discoverBusinesses, DiscoveryFilters } from '../services/discoveryApi';
import { saveBusiness } from '../services/participantDiscoveryApi';
import { getMyProfile, getProfileCatalog, CatalogEntry } from '../services/profileApi';

export default function DiscoveryScreen() {
  const { account, authenticatedFetch } = useAuth();
  const accountId = account?.accountId ?? '';
  const [filters, setFilters] = useState<DiscoveryFilters>({ sort: 'recent', limit: 20 });
  const [items, setItems] = useState<BusinessTeaser[]>([]);
  const [loadedAccount, setLoadedAccount] = useState('');
  const [next, setNext] = useState<string | null>(null);
  const [count, setCount] = useState(0);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  const [draftQ, setDraftQ] = useState('');
  const [draftLocation, setDraftLocation] = useState('');
  const [draftIndustry, setDraftIndustry] = useState('');
  const [draftStage, setDraftStage] = useState('');
  const [filterVisible, setFilterVisible] = useState(false);
  const [catalogs, setCatalogs] = useState<{ industry: CatalogEntry[]; stage: CatalogEntry[] }>({ industry: [], stage: [] });
  const [roleLabel, setRoleLabel] = useState<'Investor' | 'Skilled Professional'>('Investor');
  const [savingId, setSavingId] = useState('');
  const [savedIds, setSavedIds] = useState<string[]>([]);
  const requestGeneration = useRef(0);
  const load = useCallback(async (f: DiscoveryFilters, append = false) => {
    const ticket = requestGeneration.current;
    try {
      const result = await discoverBusinesses(authenticatedFetch, f);
      if (ticket !== requestGeneration.current) return;
      setItems((old) => append ? [...old, ...result.data] : result.data); setLoadedAccount(accountId); setNext(result.page.nextCursor); setCount(result.page.totalCount); setError('');
    } catch (e) {
      if (ticket !== requestGeneration.current) return;
      setError(e instanceof Error ? e.message : 'Discovery could not be loaded.'); if (!append) setItems([]);
    } finally { if (ticket === requestGeneration.current) setBusy(false); }
  }, [accountId, authenticatedFetch]);
  useFocusEffect(useCallback(() => {
    const ticket = ++requestGeneration.current;
    let active = true;
    setItems([]); setLoadedAccount(''); setNext(null); setCount(0); setError(''); setBusy(true); setRoleLabel('Investor');
    async function refreshResults() {
      try {
        const result = await discoverBusinesses(authenticatedFetch, filters);
        if (!active || ticket !== requestGeneration.current) return;
        setItems(result.data); setLoadedAccount(accountId); setNext(result.page.nextCursor); setCount(result.page.totalCount); setError('');
      } catch (e) {
        if (!active || ticket !== requestGeneration.current) return;
        setError(e instanceof Error ? e.message : 'Discovery could not be loaded.'); setItems([]);
      } finally { if (active && ticket === requestGeneration.current) setBusy(false); }
    }
    async function refreshProfileAndCatalogs() {
      try {
        const [industry, stage, profile] = await Promise.all([getProfileCatalog(authenticatedFetch, 'industry'), getProfileCatalog(authenticatedFetch, 'business_stage'), getMyProfile(authenticatedFetch)]);
        if (!active || ticket !== requestGeneration.current) return;
        setCatalogs({ industry, stage });
        setRoleLabel(profile.roleCode === 'professional' ? 'Skilled Professional' : 'Investor');
      } catch { /* Discovery remains usable without optional filter catalog labels. */ }
    }
    void refreshResults();
    void refreshProfileAndCatalogs();
    return () => { active = false; requestGeneration.current += 1; };
  }, [accountId, authenticatedFetch, filters]));
  const setFilter = (patch: Partial<DiscoveryFilters>) => { setBusy(true); setError(''); setFilters((old) => ({ ...old, ...patch, cursor: undefined })); };
  const chips = Object.entries(filters).filter(([k, v]) => ['q', 'industry', 'stage', 'location'].includes(k) && v);
  const visibleItems = loadedAccount === accountId ? items : [];
  return <>
  <ScrollView contentContainerStyle={s.page} keyboardShouldPersistTaps="handled">
    <Text style={s.kicker}>{roleLabel.toUpperCase()} OPPORTUNITY EXPLORER</Text><Text style={s.title}>Discover businesses</Text>
    <Text style={s.sub}>Explore published businesses using information approved for first-stage disclosure.</Text>
    <View style={s.searchRow}><TextInput accessibilityLabel="Search businesses" placeholder="Search businesses, markets or locations" value={draftQ} onChangeText={setDraftQ} onSubmitEditing={() => setFilter({ q: draftQ.trim() || undefined })} style={[s.input, s.search]} returnKeyType="search" /><Pressable accessibilityRole="button" accessibilityLabel="Search" style={s.searchButton} onPress={() => setFilter({ q: draftQ.trim() || undefined })}><Text style={s.buttonText}>Search</Text></Pressable></View>
    <View style={s.toolbar}><Pressable accessibilityRole="button" accessibilityLabel="Open filters" style={s.filterButton} onPress={() => { setDraftIndustry(filters.industry ?? ''); setDraftStage(filters.stage ?? ''); setDraftLocation(filters.location ?? ''); setFilterVisible(true); }}><Text style={s.filterText}>Filters{chips.length ? ` · ${chips.length}` : ''}</Text></Pressable><Pressable accessibilityRole="button" onPress={() => setFilter({ sort: filters.sort === 'recent' ? 'name' : 'recent' })}><Text style={s.sort}>Sort: {filters.sort === 'recent' ? 'Recently submitted' : 'Business name'}  ↕</Text></Pressable></View>
    {chips.length > 0 && <View style={s.row}>{chips.map(([key, value]) => <Pressable key={key} accessibilityRole="button" accessibilityLabel={`Remove ${key} filter`} onPress={() => setFilter({ [key]: undefined })}><Text style={s.chip}>{key}: {value}  ×</Text></Pressable>)}</View>}
    <View style={s.row}><Text style={s.count}>{busy || loadedAccount !== accountId ? 'Updating opportunities…' : `${count} published ${count === 1 ? 'business' : 'businesses'}`}</Text></View>
    {busy && !visibleItems.length ? <ActivityIndicator accessibilityLabel="Loading businesses" color={colors.evergreen} /> : null}
    {!!error && <View accessibilityRole="alert" style={s.notice}><Text style={s.error}>{error}</Text><Pressable accessibilityRole="button" accessibilityLabel="Retry Discovery request" onPress={() => { setBusy(true); void load(filters); }}><Text style={s.sort}>Retry</Text></Pressable></View>}
    {!busy && loadedAccount === accountId && !error && !visibleItems.length && <View style={s.notice}><Text style={s.cardTitle}>No published businesses found</Text><Text style={s.sub}>Change or clear your filters and search again.</Text></View>}
    {visibleItems.map((item) => <View key={item.id} style={s.card}>
      <Pressable accessibilityRole="link" accessibilityLabel={`View ${item.businessName}`} onPress={() => router.push({ pathname: '/discovery/[businessId]', params: { businessId: item.id } })}>
      <View style={s.cardTop}><Text style={s.meta}>{item.industryLabel || 'Industry undisclosed'}</Text><Text style={s.stage}>{item.stageLabel || 'Stage undisclosed'}</Text></View><Text style={s.cardTitle}>{item.businessName}</Text><Text style={s.sub}>{item.description || 'No public description provided.'}</Text><Text style={s.cardFoot}>{item.location || 'Location undisclosed'}<Text style={s.link}>   View profile  →</Text></Text>
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityState={{ disabled: !!savingId, selected: savedIds.includes(item.id) }} disabled={!!savingId || savedIds.includes(item.id)} onPress={async () => { setSavingId(item.id); setError(''); try { await saveBusiness(authenticatedFetch,item.id); setSavedIds(old=>old.includes(item.id)?old:[...old,item.id]); } catch(e) { setError(e instanceof Error?e.message:'Business could not be saved.'); } finally { setSavingId(''); } }} style={s.saveButton}><Text style={s.saveText}>{savingId===item.id?'Saving…':savedIds.includes(item.id)?'Saved':'Save opportunity'}</Text></Pressable>
    </View>)}
    {next && <Pressable disabled={busy} style={s.more} onPress={() => { setBusy(true); void load({ ...filters, cursor: next }, true); }}><Text style={s.buttonText}>{busy ? 'Loading…' : 'Load more'}</Text></Pressable>}
  </ScrollView>
  <Modal visible={filterVisible} transparent animationType="slide" onRequestClose={() => setFilterVisible(false)}>
    <View style={s.scrim}><View accessibilityViewIsModal style={s.sheet}><View style={s.sheetHeading}><View><Text style={s.sheetKicker}>REFINE RESULTS</Text><Text style={s.sheetTitle}>Business filters</Text></View><Pressable accessibilityRole="button" accessibilityLabel="Close filters" onPress={() => setFilterVisible(false)}><Text style={s.close}>Close</Text></Pressable></View>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={s.sheetContent}>
        <Text style={s.filterLabel}>Industry</Text><View style={s.options}>{catalogs.industry.map(({ code, label }) => <Option key={code} label={label} selected={draftIndustry === code} onPress={() => setDraftIndustry(draftIndustry === code ? '' : code)} />)}</View>
        <Text style={s.filterLabel}>Business stage</Text><View style={s.options}>{catalogs.stage.map(({ code, label }) => <Option key={code} label={label} selected={draftStage === code} onPress={() => setDraftStage(draftStage === code ? '' : code)} />)}</View>
        <Text style={s.filterLabel}>Location</Text><TextInput accessibilityLabel="Filter by location" placeholder="Enter a city or area" value={draftLocation} onChangeText={setDraftLocation} style={s.input} />
        <Text style={s.filterLabel}>Sort results</Text><View style={s.options}><Option label="Recently submitted" selected={filters.sort === 'recent'} onPress={() => setFilter({ sort: 'recent' })} /><Option label="Business name A–Z" selected={filters.sort === 'name'} onPress={() => setFilter({ sort: 'name' })} /></View>
      </ScrollView>
      <View style={s.sheetActions}><Pressable accessibilityRole="button" onPress={() => { setDraftIndustry(''); setDraftStage(''); setDraftLocation(''); }}><Text style={s.clear}>Clear filters</Text></Pressable><Pressable accessibilityRole="button" style={s.button} onPress={() => { setFilter({ industry: draftIndustry || undefined, stage: draftStage || undefined, location: draftLocation.trim() || undefined }); setFilterVisible(false); }}><Text style={s.buttonText}>Show businesses</Text></Pressable></View>
    </View></View>
  </Modal>
  </>;
}
function Option({ label, selected, onPress }: { label: string; selected: boolean; onPress(): void }) { return <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: selected }} onPress={onPress} style={[s.option, selected && s.optionSelected]}><Text style={[s.optionText, selected && s.optionTextSelected]}>{selected ? '✓  ' : ''}{label}</Text></Pressable>; }
const s = StyleSheet.create({ page: { padding: 20, paddingBottom: 36, gap: 14, maxWidth: 760, width: '100%', alignSelf: 'center' }, kicker: { color: colors.evergreen, fontSize: 11, fontWeight: '800', letterSpacing: 1.4 }, title: { color: colors.ink, fontSize: 30, fontWeight: '800', letterSpacing: -0.5 }, sub: { color: colors.inkMuted, fontSize: 14, lineHeight: 21 }, input: { minHeight: 48, backgroundColor: colors.paper, borderColor: colors.border, borderWidth: 1, borderRadius: 12, paddingHorizontal: 14, color: colors.ink }, searchRow: { flexDirection: 'row', gap: 8 }, search: { flex: 1 }, searchButton: { minWidth: 82, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.evergreen, borderRadius: 12 }, toolbar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 }, filterButton: { borderColor: colors.evergreen, borderWidth: 1, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 10 }, filterText: { color: colors.evergreenDark, fontWeight: '800' }, row: { flexDirection: 'row', alignItems: 'center', gap: 10, flexWrap: 'wrap' }, button: { backgroundColor: colors.evergreen, borderRadius: 10, paddingHorizontal: 18, paddingVertical: 12, alignItems: 'center' }, buttonText: { color: '#fff', fontWeight: '800' }, saveButton: { alignSelf: 'flex-start', minHeight: 40, justifyContent: 'center', paddingHorizontal: 12, borderColor: colors.evergreen, borderWidth: 1, borderRadius: 10 }, saveText: { color: colors.evergreenDark, fontWeight: '800' }, clear: { color: colors.evergreenDark, fontWeight: '700', padding: 10 }, chip: { color: colors.evergreenDark, backgroundColor: colors.mint, paddingHorizontal: 10, paddingVertical: 7, borderRadius: 16, fontWeight: '700' }, count: { color: colors.inkMuted, fontSize: 13, fontWeight: '700' }, sort: { color: colors.inkMuted, fontWeight: '700', padding: 8, fontSize: 12 }, card: { backgroundColor: colors.paper, borderColor: colors.border, borderWidth: 1, borderRadius: 16, padding: 17, gap: 10, shadowColor: '#10251d', shadowOpacity: 0.05, shadowRadius: 12, shadowOffset: { width: 0, height: 4 }, elevation: 1 }, cardTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }, meta: { color: colors.evergreenDark, fontSize: 12, fontWeight: '800', flexShrink: 1 }, stage: { color: colors.inkMuted, backgroundColor: colors.cream, borderRadius: 12, overflow: 'hidden', paddingHorizontal: 9, paddingVertical: 5, fontSize: 11, fontWeight: '700' }, cardTitle: { color: colors.ink, fontSize: 20, fontWeight: '800', letterSpacing: -0.2 }, cardFoot: { color: colors.inkMuted, fontSize: 12, fontWeight: '600' }, link: { color: colors.evergreenDark, fontWeight: '800' }, notice: { backgroundColor: colors.paper, borderRadius: 14, padding: 18, gap: 8, borderColor: colors.border, borderWidth: 1 }, error: { color: '#8f2830' }, more: { backgroundColor: colors.evergreen, alignItems: 'center', padding: 14, borderRadius: 12 }, scrim: { flex: 1, backgroundColor: 'rgba(17, 29, 24, 0.42)', justifyContent: 'flex-end' }, sheet: { maxHeight: '88%', backgroundColor: colors.paper, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 20, paddingBottom: 28, gap: 14 }, sheetHeading: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }, sheetKicker: { color: colors.evergreen, fontSize: 10, fontWeight: '800', letterSpacing: 1.3 }, sheetTitle: { color: colors.ink, fontSize: 23, fontWeight: '800', marginTop: 3 }, close: { color: colors.evergreenDark, fontWeight: '800', padding: 10 }, sheetContent: { gap: 12, paddingBottom: 10 }, filterLabel: { color: colors.ink, fontSize: 14, fontWeight: '800', marginTop: 5 }, options: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 }, option: { borderColor: colors.border, borderWidth: 1, borderRadius: 18, paddingHorizontal: 12, paddingVertical: 9, backgroundColor: colors.cream }, optionSelected: { borderColor: colors.evergreen, backgroundColor: colors.mint }, optionText: { color: colors.inkMuted, fontSize: 13, fontWeight: '600' }, optionTextSelected: { color: colors.evergreenDark, fontWeight: '800' }, sheetActions: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 12 } });
