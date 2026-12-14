import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAuth } from '../auth/AuthContext';
import { businessRequest, type BusinessListItem, type BusinessSummary } from '../services/businessApi';
import { getMatches, getMatchingConsent, type MatchPage, type MatchingConsent } from '../services/matchingApi';
import { getDiscoverability, getSavedItems, type Discoverability, type SavedItem } from '../services/participantDiscoveryApi';
import type { ParticipantProfile } from '../services/profileApi';
import { colors, radius, spacing, typography } from '../theme';
import { DashboardIcon } from './DashboardIcon';
import { isDashboardOnboarding } from './dashboardProfile';
import { businessStatusLabel } from '../services/businessPresentation';
import { formatBdt } from '../utils/formatBdt';

type Role = ParticipantProfile['roleCode'];
const selectedBusinesses = new Map<string, string>();
export type DashboardRenderState = {
  business?: BusinessListItem;
  businessItems: BusinessListItem[];
  businessState: 'loading'|'ready'|'empty'|'error';
  businessNext: string|null;
  summary?: BusinessSummary;
  selectedBusinessId: string;
  selectBusiness: () => void;
  refreshBusiness: () => void;
  matchPage?: MatchPage;
  matchingConsent?: MatchingConsent;
  discoverability?: Discoverability;
  savedItems: SavedItem[];
  savedItemsError: string;
  refreshSavedItems: () => void;
  loading: boolean;
  failure?: string;
  refresh: () => void;
};

export function DashboardExperience({ role, profile, tier, children }: {
  role: Role; profile: ParticipantProfile; tier: number; children(state: DashboardRenderState): ReactNode;
}) {
  const { account, authenticatedFetch } = useAuth();
  const [summary, setSummary] = useState<BusinessSummary>();
  const [businessItems, setBusinessItems] = useState<BusinessListItem[]>([]);
  const [businessNext, setBusinessNext] = useState<string|null>(null);
  const [selectedBusinessId, setSelectedBusinessId] = useState('');
  const selectedBusinessRef = useRef('');
  const [selectorOpen, setSelectorOpen] = useState(false);
  const [businessState, setBusinessState] = useState<DashboardRenderState['businessState']>('loading');
  const [matchPage, setMatchPage] = useState<MatchPage>();
  const [matchingConsent, setMatchingConsent] = useState<MatchingConsent>();
  const [discoverability, setDiscoverability] = useState<Discoverability>();
  const [savedItems, setSavedItems] = useState<SavedItem[]>([]);
  const [founderSaved, setFounderSaved] = useState<{ businessId: string; items: SavedItem[] }>();
  const [savedItemsError, setSavedItemsError] = useState('');
  const [loading, setLoading] = useState(true);
  const [failure, setFailure] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [businessAttempt, setBusinessAttempt] = useState(0);
  const [savedAttempt, setSavedAttempt] = useState(0);
  const accountId = account?.accountId ?? '';
  const name = profile.profileFields.displayName?.trim().split(/\s+/)[0];
  const business = businessItems.find((item) => item.id === selectedBusinessId);

  const refreshBusiness = useCallback(() => setBusinessAttempt((value) => value + 1), []);
  const refresh = useCallback(() => setAttempt((value) => value + 1), []);
  const refreshSavedItems = useCallback(() => {
    setSavedItemsError('');
    setSavedAttempt((value) => value + 1);
  }, []);
  const loadBusinesses = useCallback(async (isCurrent: () => boolean) => {
    setBusinessState('loading');
    const [stats, firstPage] = await Promise.all([
      businessRequest<BusinessSummary>(authenticatedFetch, '/summary'),
      businessRequest<BusinessListItem[]>(authenticatedFetch, '?limit=50'),
    ]);
    if (!isCurrent()) return;
    setSummary(stats.data);
    setBusinessItems((items) => {
      const selected = items.find((item) => item.id === selectedBusinessRef.current);
      return selected && !firstPage.data.some((item) => item.id === selected.id)
        ? [selected, ...firstPage.data] : firstPage.data;
    });
    setBusinessNext(firstPage.page?.nextCursor ?? null);
    if (!selectedBusinessRef.current && firstPage.data[0]) selectedBusinessRef.current = firstPage.data[0].id;
    setSelectedBusinessId(selectedBusinessRef.current);
    setBusinessState(firstPage.data.length ? 'ready' : 'empty');
  }, [authenticatedFetch]);

  useFocusEffect(useCallback(() => {
    let active = true;
    setFailure(''); setMatchPage(undefined); setMatchingConsent(undefined); setDiscoverability(undefined); setSavedItems([]);
    setLoading(true);
    void (async () => {
      try {
        if (!accountId) throw new Error('Your account session is unavailable.');
        if (role === 'founder') {
          await loadBusinesses(() => active);
          if (!active) return;
          const stored = selectedBusinesses.get(accountId) ?? '';
          if (stored) {
            selectedBusinessRef.current = stored;
            setSelectedBusinessId(stored);
          }
        } else {
          const [consent, matches, discoverabilityResult, saved] = await Promise.allSettled([
            getMatchingConsent(authenticatedFetch),
            getMatches(authenticatedFetch, { limit: 4 }),
            getDiscoverability(authenticatedFetch),
            getSavedItems(authenticatedFetch),
          ]);
          if (!active) return;
          if (consent.status === 'fulfilled') setMatchingConsent(consent.value);
          if (matches.status === 'fulfilled') setMatchPage(matches.value);
          if (discoverabilityResult.status === 'fulfilled') setDiscoverability(discoverabilityResult.value);
          if (saved.status === 'fulfilled') {
            setSavedItemsError('');
            setSavedItems(saved.value.items.filter((item) => item.targetType === 'business').slice(0, 3));
          }
          if (saved.status === 'rejected') setSavedItemsError('Saved items could not be loaded. Retry to check your private list.');
          const errors = [consent, matches, discoverabilityResult, saved]
            .filter((result): result is PromiseRejectedResult => result.status === 'rejected');
          if (errors.length) setFailure(`${errors.length} dashboard section${errors.length === 1 ? '' : 's'} could not be refreshed. Retry to load the missing information.`);
        }
      } catch (error) {
        if (active) { setFailure(error instanceof Error ? error.message : 'Dashboard information is unavailable.'); if (role === 'founder') setBusinessState('error'); }
      } finally { if (active) setLoading(false); }
    })();
    return () => { active = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- Retry tokens intentionally rerun this focus-scoped data request.
  }, [accountId, authenticatedFetch, attempt, businessAttempt, savedAttempt, loadBusinesses, role]));

  useEffect(() => {
    if (role !== 'founder' || !selectedBusinessId) return;
    let active = true;
    void getSavedItems(authenticatedFetch, { businessId: selectedBusinessId })
      .then((result) => { if (active) { setSavedItemsError(''); setFounderSaved({ businessId: selectedBusinessId, items: result.items.slice(0, 3) }); } })
      .catch((error: unknown) => { if (active) setSavedItemsError(error instanceof Error ? error.message : 'Business-scoped saved items are unavailable.'); });
    return () => { active = false; };
  }, [authenticatedFetch, role, selectedBusinessId, savedAttempt]);

  const activeSavedItems = role === 'founder'
    ? founderSaved?.businessId === selectedBusinessId ? founderSaved.items : []
    : savedItems;
  const state: DashboardRenderState = { business, businessItems, businessState, businessNext, summary, selectedBusinessId,
    selectBusiness: () => setSelectorOpen(true), refreshBusiness, matchPage, matchingConsent, discoverability, savedItems: activeSavedItems,
    savedItemsError, refreshSavedItems, loading,
    failure: failure || undefined, refresh };

  return <SafeAreaView edges={['top', 'left', 'right']} style={styles.safe}>
    <View style={styles.header}><View style={styles.brandLine}><View style={styles.mark}><Text style={styles.markText}>V</Text></View><Text style={styles.brand}>VAULT VENTURES</Text></View>
      <Pressable accessibilityRole="button" accessibilityLabel={`Switch active role, currently ${roleTitle[role]}`} onPress={() => router.push({ pathname: '/profile', params: { manage: 'roles' } })} style={styles.roleButton}>
        <Text style={styles.roleText}>{roleTitle[role]}</Text><DashboardIcon name="chevron" color={colors.accent} />
      </Pressable>
    </View>
    <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      {failure ? <Pressable accessibilityRole="alert" onPress={refresh} style={styles.notice}><Text style={styles.noticeTitle}>Some dashboard data is unavailable</Text><Text style={styles.noticeBody}>Tap to retry. Available role profile and Business information remain visible.</Text></Pressable> : null}
      {children(state)}
      <ProfileReadiness profile={profile} tier={tier} name={name} />
    </ScrollView>
    <Modal visible={selectorOpen} transparent animationType="slide" onRequestClose={() => setSelectorOpen(false)}>
      <View style={styles.modalBackdrop}><View style={styles.modal}><View style={styles.modalHeader}><Text style={styles.modalTitle}>Choose a Business</Text><Pressable accessibilityRole="button" onPress={() => setSelectorOpen(false)} style={styles.modalClose}><Text style={styles.modalCloseText}>Close</Text></Pressable></View>
        <Text style={styles.modalHint}>Business context applies to readiness, saved counterparties and eligibility.</Text>
        <ScrollView>{businessItems.map((item) => <Pressable key={item.id} accessibilityRole="radio" accessibilityState={{ selected: item.id === selectedBusinessId }} onPress={() => { selectedBusinessRef.current = item.id; selectedBusinesses.set(accountId, item.id); setSavedItemsError(''); setSelectedBusinessId(item.id); setSelectorOpen(false); }} style={[styles.businessOption, item.id === selectedBusinessId && styles.businessOptionSelected]}>
          <View style={styles.optionMark}><Text style={styles.optionInitial}>{(item.businessName || 'B').trim().charAt(0).toUpperCase()}</Text></View><View style={styles.optionCopy}><Text style={styles.optionName}>{item.businessName || 'Unnamed Business'}</Text><Text style={styles.optionDetail}>{businessStatusLabel[item.status] ?? 'Status unavailable'} · {item.industryLabel || 'Industry not set'}</Text></View><DashboardIcon name={item.id === selectedBusinessId ? 'check' : 'chevron'} color={colors.accent} />
        </Pressable>)}{businessNext ? <Pressable accessibilityRole="button" onPress={() => void businessRequest<BusinessListItem[]>(authenticatedFetch, `?limit=50&cursor=${encodeURIComponent(businessNext)}`).then((page) => { setBusinessItems((items) => [...items, ...page.data]); setBusinessNext(page.page?.nextCursor ?? null); }).catch((error: unknown) => setFailure(error instanceof Error ? error.message : 'More Businesses could not be loaded.'))} style={styles.loadMore}><Text style={styles.loadMoreText}>Load more Businesses</Text></Pressable> : null}</ScrollView>
        <Pressable accessibilityRole="button" onPress={() => { setSelectorOpen(false); router.push({ pathname: '/businesses', params: { mode: 'new' } }); }} style={styles.create}><DashboardIcon name="plus" color={colors.accent} /><Text style={styles.createText}>Create Business</Text></Pressable>
      </View></View>
    </Modal>
  </SafeAreaView>;
}

function ProfileReadiness({ profile, tier, name }: { profile: ParticipantProfile; tier: number; name?: string }) {
  return <View style={styles.profileCard}><View style={styles.profileIcon}><DashboardIcon name="person" color={colors.accent} /></View><View style={styles.profileCopy}><Text style={styles.profileTitle}>{name ? `${name}'s profile` : 'Profile readiness'}</Text>
    <Text style={styles.profileDetail}>Profile completion status is not yet available · Identity tier {tier}</Text></View>
    <Pressable accessibilityRole="button" accessibilityLabel="Open profile and readiness actions" onPress={() => router.push('/profile')} style={styles.profileOpen}><DashboardIcon name="chevron" color={colors.accent} /></Pressable>
  </View>;
}

export const roleTitle: Record<Role, string> = { founder: 'Founder', investor: 'Investor', professional: 'Skilled Professional' };
export const dashboardReadable = (value: string) => value.split('_').map((part) => part.length <= 3 ? part.toUpperCase() : part.charAt(0).toUpperCase() + part.slice(1)).join(' ');
export const dashboardMoney = (value?: string|null) => formatBdt(value);
export const dashboardOnboarding = (profile: ParticipantProfile) => isDashboardOnboarding(profile.completeness);

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.canvas }, header: { minHeight: 58, paddingHorizontal: spacing.large, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line, backgroundColor: colors.surface },
  brandLine: { flexDirection: 'row', alignItems: 'center', gap: spacing.small }, mark: { width: 31, height: 31, borderRadius: 9, backgroundColor: colors.accentStrong, alignItems: 'center', justifyContent: 'center' }, markText: { color: colors.highlight, fontSize: 17, fontWeight: '800' }, brand: { color: colors.accentStrong, fontSize: 12, fontWeight: '800', letterSpacing: 1.1 }, roleButton: { flexDirection: 'row', alignItems: 'center', gap: 2, minHeight: 44, paddingHorizontal: spacing.small }, roleText: { fontSize: typography.caption, color: colors.accent, fontWeight: '700' },
  content: { width: '100%', maxWidth: 720, alignSelf: 'center', paddingHorizontal: spacing.large, paddingTop: spacing.large, paddingBottom: spacing.large, gap: spacing.medium }, notice: { backgroundColor: colors.warningSoft, borderWidth: 1, borderColor: colors.highlightSoft, borderRadius: radius.medium, padding: spacing.medium, gap: spacing.xsmall }, noticeTitle: { color: colors.warning, fontSize: typography.caption, fontWeight: '700' }, noticeBody: { color: colors.inkMuted, fontSize: typography.caption, lineHeight: 18 },
  profileCard: { marginTop: spacing.small, padding: spacing.medium, borderWidth: 1, borderColor: colors.line, borderRadius: radius.medium, backgroundColor: colors.surface, flexDirection: 'row', alignItems: 'center', gap: spacing.small }, profileIcon: { width: 39, height: 39, borderRadius: 11, backgroundColor: colors.accentSoft, justifyContent: 'center', alignItems: 'center' }, profileCopy: { flex: 1 }, profileTitle: { color: colors.ink, fontSize: typography.body, fontWeight: '700' }, profileDetail: { color: colors.inkMuted, fontSize: typography.caption, marginTop: 2 }, profileOpen: { minWidth: 40, minHeight: 40, justifyContent: 'center', alignItems: 'center' },
  modalBackdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: colors.scrim }, modal: { maxHeight: '82%', backgroundColor: colors.canvas, borderTopLeftRadius: radius.large, borderTopRightRadius: radius.large, padding: spacing.large, gap: spacing.small }, modalHeader: { minHeight: 46, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }, modalTitle: { color: colors.ink, fontSize: typography.bodyLarge, fontWeight: '700' }, modalClose: { minWidth: 48, minHeight: 44, alignItems: 'flex-end', justifyContent: 'center' }, modalCloseText: { color: colors.accent, fontSize: typography.caption, fontWeight: '700' }, modalHint: { color: colors.inkMuted, fontSize: typography.caption, lineHeight: 18 }, businessOption: { minHeight: 60, flexDirection: 'row', alignItems: 'center', gap: spacing.small, padding: spacing.small, borderRadius: radius.small }, businessOptionSelected: { backgroundColor: colors.accentSoft }, optionMark: { width: 39, height: 39, borderRadius: 11, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' }, optionInitial: { color: colors.accentStrong, fontWeight: '800', fontSize: typography.body }, optionCopy: { flex: 1 }, optionName: { color: colors.ink, fontSize: typography.body, fontWeight: '700' }, optionDetail: { color: colors.inkMuted, fontSize: typography.caption, textTransform: 'capitalize' }, loadMore: { minHeight: 46, alignItems: 'center', justifyContent: 'center' }, loadMoreText: { color: colors.accent, fontSize: typography.caption, fontWeight: '700' }, create: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: spacing.small, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line, paddingHorizontal: spacing.small, marginTop: spacing.xsmall }, createText: { color: colors.accentStrong, fontSize: typography.caption, fontWeight: '700' },
});
