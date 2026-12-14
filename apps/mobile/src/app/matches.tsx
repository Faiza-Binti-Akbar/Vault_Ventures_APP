import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useAuth } from '../auth/AuthContext';
import { colors } from '../theme';
import { getMatches, getMatchingConsent, setMatchingConsent, type MatchPage, type MatchingConsent } from '../services/matchingApi';
import { getMyProfile } from '../services/profileApi';

const FOUNDER_PURPOSES = [
  { purpose: 'business_investor', title: 'Investor recommendations' },
  { purpose: 'business_professional', title: 'Professional recommendations' },
] as const;

export default function MatchesScreen() {
  const { businessId } = useLocalSearchParams<{ businessId?: string }>();
  const { account, authenticatedFetch } = useAuth();
  const accountId = account?.accountId;
  const generation = useRef(0);
  const [page, setPage] = useState<MatchPage>();
  const [role, setRole] = useState<'founder' | 'investor' | 'professional' | 'participant'>('participant');
  const [counterpartyRole, setCounterpartyRole] = useState<'investor'|'professional'>('investor');
  const [consent, setConsent] = useState<MatchingConsent>();
  const [loading, setLoading] = useState(true);
  const [consentBusy, setConsentBusy] = useState(false);
  const [error, setError] = useState('');

  const refresh = useCallback(async () => {
    const request = ++generation.current;
    setLoading(true);
    setError('');
    setPage(undefined);
    try {
      if (!accountId) throw new Error('Your session is unavailable. Sign in again to continue.');
      const profile = await getMyProfile(authenticatedFetch);
      if (request !== generation.current) return;
      setRole(profile.roleCode);
      if (profile.roleCode === 'founder' && !businessId) {
        setConsent(undefined);
        return;
      }
      const currentConsent = await getMatchingConsent(authenticatedFetch, profile.roleCode === 'founder' ? businessId : undefined);
      if (request !== generation.current) return;
      setConsent(currentConsent);
      if (profile.roleCode !== 'founder' && !currentConsent.granted) {
        setPage({ status: 'consent_required', reason: 'PROFILE_MATCHING_CONSENT_REQUIRED', formulaVersion: 'participant-match-v1', results: [], nextCursor: null });
        return;
      }
      setPage(await getMatches(authenticatedFetch, profile.roleCode === 'founder' ? { businessId, role: counterpartyRole } : {}));
    } catch (cause) {
      if (request === generation.current) setError(cause instanceof Error ? cause.message : 'Matches are temporarily unavailable.');
    } finally {
      if (request === generation.current) setLoading(false);
    }
  }, [accountId, authenticatedFetch, businessId, counterpartyRole]);

  useFocusEffect(useCallback(() => {
    void refresh();
    return () => { generation.current += 1; };
  }, [refresh]));

  const changeConsent = useCallback(async (purpose: string, granted: boolean) => {
    if (!consent) return;
    setConsentBusy(true);
    setError('');
    try {
      await setMatchingConsent(authenticatedFetch, { disclosureVersion: consent.disclosureVersion, purpose,
        businessId: role === 'founder' ? businessId : undefined, granted });
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Consent could not be updated.');
    } finally {
      setConsentBusy(false);
    }
  }, [authenticatedFetch, businessId, consent, refresh, role]);

  const loadMore = useCallback(async () => {
    if (!page?.nextCursor) return;
    const request = generation.current;
    try {
      const next = await getMatches(authenticatedFetch, role==='founder'
        ? { businessId,role:counterpartyRole,cursor:page.nextCursor,limit:10 } : { cursor: page.nextCursor, limit: 10 });
      if (request === generation.current && next.status === 'ready') {
        setPage(current => current?.status === 'ready' ? { ...next, results: [...current.results, ...next.results] } : next);
      }
    } catch (cause) {
      if (request === generation.current) setError(cause instanceof Error ? cause.message : 'More matches could not be loaded.');
    }
  }, [authenticatedFetch, businessId, counterpartyRole, page, role]);

  const profileDisclosure = typeof consent?.disclosure === 'string' ? consent.disclosure : null;
  const businessDisclosures = consent?.disclosure && typeof consent.disclosure === 'object' ? consent.disclosure as Record<string, string> : {};
  const isFounder = role === 'founder';

  return <ScrollView contentContainerStyle={s.page}>
    <Text style={s.kicker}>{role.toUpperCase()} MATCHES</Text>
    <Text accessibilityRole="header" style={s.title}>Recommended matches</Text>
    <View style={s.switch}>
      <Text style={s.active}>Recommended</Text>
      {!isFounder && <Pressable accessibilityRole="button" onPress={() => router.push('/discovery')}><Text style={s.browse}>Browse in Discover</Text></Pressable>}
    </View>
    {loading ? <ActivityIndicator accessibilityLabel="Loading matches" color={colors.evergreen} /> : error ? <View accessibilityRole="alert" style={s.card}>
      <Text style={s.body}>{error}</Text><Pressable accessibilityRole="button" onPress={() => void refresh()}><Text style={s.link}>Retry</Text></Pressable>
    </View> : null}

    {!loading && !error && isFounder && !businessId && <View style={s.card}>
      <Text style={s.heading}>Choose a Business</Text><Text style={s.body}>Business opt-in applies to one approved and explicitly published revision.</Text>
      <Pressable accessibilityRole="button" onPress={() => router.push('/businesses')}><Text style={s.link}>View my Businesses</Text></Pressable>
    </View>}

    {!loading && !error && isFounder && businessId && consent && <View style={s.card}>
      <Text style={s.heading}>Business-specific matching consent</Text>
      <Text style={s.body}>Each choice applies only to this Business revision and matching purpose. A new revision or publication cycle requires fresh consent.</Text>
      <View style={s.roleSwitch}>
        <Pressable accessibilityRole="tab" accessibilityState={{selected:counterpartyRole==='investor'}} onPress={()=>setCounterpartyRole('investor')}><Text style={counterpartyRole==='investor'?s.activeRole:s.roleOption}>Investors</Text></Pressable>
        <Pressable accessibilityRole="tab" accessibilityState={{selected:counterpartyRole==='professional'}} onPress={()=>setCounterpartyRole('professional')}><Text style={counterpartyRole==='professional'?s.activeRole:s.roleOption}>Skilled professionals</Text></Pressable>
      </View>
      <Text style={s.caption}>Recommendations reuse DEC-015 scoring and include only people who enabled general discovery and matching.</Text>
      {FOUNDER_PURPOSES.map(({ purpose, title }) => {
        const state = consent.purposes?.[purpose];
        return <View key={purpose} style={s.consentGroup}>
          <Text style={s.subheading}>{title}</Text>
          <Text style={s.caption}>{businessDisclosures[purpose]}</Text>
          {!state?.available ? <Text style={s.caption}>Consent becomes available after genuine Admin approval and separate Founder publication.</Text>
            : <Pressable accessibilityRole="button" disabled={consentBusy} onPress={() => void changeConsent(purpose, !state.granted)} style={[s.button, state.granted && s.withdraw]}>
              <Text style={s.buttonText}>{consentBusy ? 'Savingâ€¦' : state.granted ? 'Withdraw consent' : 'Allow this purpose'}</Text>
            </Pressable>}
        </View>;
      })}
    </View>}

    {!loading && !error && !isFounder && consent && <View style={s.card}>
      <Text style={s.heading}>Your matching consent</Text>
      <Text style={s.caption}>{profileDisclosure}</Text>
      <Pressable accessibilityRole="button" disabled={consentBusy} onPress={() => void changeConsent(role === 'investor' ? 'profile_investor' : 'profile_professional', !consent.granted)}
        style={[s.button, consent.granted && s.withdraw]}>
        <Text style={s.buttonText}>{consentBusy ? 'Savingâ€¦' : consent.granted ? 'Withdraw profile consent' : 'Allow profile matching'}</Text>
      </Pressable>
    </View>}

    {!loading && !error && page?.status === 'locked' && <View accessibilityRole="alert" style={s.locked}>
      <Text style={s.heading}>{page.reason === 'FOUNDER_COUNTERPARTY_DISCOVERABILITY_REQUIRES_PHASE_05_3' ? 'Founder matching is not enabled' : 'Recommendations are temporarily unavailable'}</Text>
      <Text style={s.body}>{page.reason === 'FOUNDER_COUNTERPARTY_DISCOVERABILITY_REQUIRES_PHASE_05_3'
        ? 'Your Business consent can be managed above. Private counterparties will not be discovered until the separate eligibility and consent contract is approved.'
        : 'Genuine Admin publication, moderation and revocation integration must be available before external recommendations can run.'}</Text>
    </View>}
    {!loading && !error && page?.status === 'consent_required' && <View style={s.locked}>
      <Text style={s.heading}>{isFounder?'Business matching consent is required':'Consent is required before matching'}</Text><Text style={s.body}>{isFounder?'Enable the selected matching purpose for this published Business revision.':'Review the field disclosure above and allow matching when you are ready.'}</Text>
    </View>}
    {!loading && !error && page?.status === 'ready' && page.results.length === 0 && <View style={s.card}>
      <Text style={s.heading}>{isFounder?'No eligible people yet':'No eligible opportunities yet'}</Text><Text style={s.body}>{isFounder?'People appear after they enable both general discovery and match-candidate consent.':'Only approved, published Businesses with current Founder consent can appear here.'}</Text>
      {!isFounder&&<Pressable accessibilityRole="button" onPress={() => router.push('/discovery')}><Text style={s.link}>Browse published Businesses</Text></Pressable>}
    </View>}
    {!loading && !error && page?.status === 'ready' && page.results.map(item => <Pressable accessibilityRole="button" key={item.publicId} style={s.resultCard}
      onPress={() => router.push({ pathname: '/matches/[matchId]', params: { matchId: item.publicId,...(isFounder?{businessId,role:counterpartyRole}:{}) } })}>
      {isFounder ? <>
        <Text style={s.kicker}>{counterpartyRole === 'investor' ? 'INVESTOR' : 'SKILLED PROFESSIONAL'} · SHARED PROFILE</Text>
        <Text style={s.heading}>{item.participant?.displayName || 'Name not provided'}</Text>
        {item.participant?.headline && <Text style={s.body}>{item.participant.headline}</Text>}
        {item.participant?.bio && <Text numberOfLines={3} style={s.body}>{item.participant.bio}</Text>}
        {!!item.participant?.industries.length && <Text style={s.caption}>Industries: {item.participant.industries.map(tag => tag.label).join(' · ')}</Text>}
        {!!item.participant?.skills?.length && <Text style={s.caption}>Skills: {item.participant.skills.map(tag => tag.label).join(' · ')}</Text>}
      </> : <>
        <Text style={s.kicker}>{item.business?.industryLabel ?? 'Industry not disclosed'} · {item.business?.stageLabel ?? 'Stage not disclosed'}</Text>
        <Text style={s.heading}>{item.business?.businessName}</Text>
        {item.business?.location ? <Text style={s.caption}>{item.business.location}</Text> : null}
        {item.business?.description ? <Text numberOfLines={3} style={s.body}>{item.business.description}</Text> : null}
      </>}      {item.rankable ? <Text style={s.matchValue}>{item.compatibility?.toFixed(0)}% compatibility Â· {item.grade} Â· {item.completeness?.toFixed(0)}% evidence completeness</Text>
        : <Text style={s.notice}>Insufficient evidence to rank this opportunity</Text>}
      <Text style={s.link}>View match explanation</Text>
    </Pressable>)}
    {!loading && !error && page?.status === 'ready' && page.nextCursor && <Pressable accessibilityRole="button" style={s.button} onPress={() => void loadMore()}>
      <Text style={s.buttonText}>Load more opportunities</Text>
    </Pressable>}
    <Text style={s.caption}>Scores explain data alignment only; they do not confirm investment, employment or approval.</Text>
  </ScrollView>;
}

const s = StyleSheet.create({
  page: { padding: 20, paddingBottom: 44, gap: 16, maxWidth: 760, width: '100%', alignSelf: 'center' },
  kicker: { fontSize: 11, fontWeight: '800', letterSpacing: 1.2, color: colors.evergreen },
  title: { fontSize: 30, fontWeight: '800', color: colors.ink },
  switch: { flexDirection: 'row', justifyContent: 'space-between', borderBottomWidth: 1, borderBottomColor: colors.border, paddingBottom: 12 },
  roleSwitch: { flexDirection: 'row', gap: 18, paddingVertical: 8 }, roleOption: { color: colors.inkMuted, fontWeight: '700', paddingVertical: 8 },
  activeRole: { color: colors.evergreenDark, fontWeight: '900', paddingVertical: 8 },
  active: { fontWeight: '800', color: colors.evergreenDark }, browse: { color: colors.inkMuted },
  card: { backgroundColor: colors.paper, borderRadius: 16, borderWidth: 1, borderColor: colors.border, padding: 18, gap: 12 },
  resultCard: { backgroundColor: colors.paper, borderRadius: 18, borderWidth: 1, borderColor: colors.border, padding: 18, gap: 9 },
  heading: { fontSize: 19, fontWeight: '800', color: colors.ink }, subheading: { fontSize: 15, fontWeight: '800', color: colors.ink },
  body: { fontSize: 14, lineHeight: 21, color: colors.inkMuted }, caption: { fontSize: 12, lineHeight: 18, color: colors.inkMuted },
  link: { fontWeight: '800', color: colors.evergreenDark }, matchValue: { fontSize: 14, fontWeight: '800', color: colors.evergreenDark },
  notice: { fontSize: 14, fontWeight: '800', color: colors.inkMuted }, consentGroup: { gap: 8, paddingTop: 10, borderTopWidth: 1, borderTopColor: colors.border },
  button: { alignSelf: 'flex-start', backgroundColor: colors.evergreenDark, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 12 },
  withdraw: { backgroundColor: colors.danger }, buttonText: { color: colors.paper, fontWeight: '800' },
  locked: { backgroundColor: colors.mint, borderRadius: 16, padding: 18, gap: 8 },
});
