import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { useAuth } from '../auth/AuthContext';
import { Notice } from '../components/Notice';
import { colors, radius } from '../theme';
import { getDiscoverability, getDiscoveryPreview, setDiscoverability, type Discoverability, type PublicParticipant } from '../services/participantDiscoveryApi';

export default function DiscoverabilityScreen() {
  const { authenticatedFetch } = useAuth();
  const [snapshot, setSnapshot] = useState<Discoverability>();
  const [preview, setPreview] = useState<PublicParticipant>();
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const generation = useRef(0);
  const load = useCallback(async () => {
    const current = ++generation.current; setLoading(true); setError('');
    try {
      const [consents, sample] = await Promise.all([getDiscoverability(authenticatedFetch), getDiscoveryPreview(authenticatedFetch)]);
      if (current === generation.current) { setSnapshot(consents); setPreview(sample.fields); }
    } catch (e) { if (current === generation.current) setError(e instanceof Error ? e.message : 'Privacy settings are unavailable.'); }
    finally { if (current === generation.current) setLoading(false); }
  }, [authenticatedFetch]);
  useFocusEffect(useCallback(() => { void load(); return () => { generation.current += 1; }; }, [load]));
  async function change(purpose: 'general_discovery' | 'match_candidate') {
    if (!snapshot) return;
    const item = purpose === 'general_discovery' ? snapshot.consents.generalDiscovery : snapshot.consents.matchCandidate;
    setBusy(purpose); setError('');
    try { await setDiscoverability(authenticatedFetch, purpose, item.version, !item.granted); await load(); }
    catch (e) { setError(e instanceof Error ? e.message : 'Consent could not be updated.'); }
    finally { setBusy(''); }
  }
  const roleName = snapshot?.role === 'professional' ? 'Skilled Professional' : 'Investor';
  return <ScrollView contentContainerStyle={s.page}>
    <Pressable accessibilityRole="button" onPress={() => router.back()}><Text style={s.back}>‹  Profile</Text></Pressable>
    <Text style={s.kicker}>PRIVACY CONTROLS</Text><Text accessibilityRole="header" style={s.title}>Profile discoverability</Text>
    <Text style={s.copy}>Choose separately whether eligible Founders can browse your public profile and whether your preferences can contribute to Business recommendations. Both controls start off.</Text>
    {loading ? <ActivityIndicator accessibilityLabel="Loading privacy settings" color={colors.evergreen} /> : null}
    {error ? <Notice tone="error" title="Privacy settings unavailable" message={error} /> : null}
    {snapshot ? <>
      <ConsentCard title="General discovery" status={snapshot.consents.generalDiscovery.granted} busy={busy === 'general_discovery'}
        disclosure={snapshot.disclosures.generalDiscovery} onPress={() => void change('general_discovery')} />
      <View style={[s.card, !snapshot.consents.generalDiscovery.granted && s.disabled]}>
        <Text style={s.cardTitle}>Appear in Founder recommendations</Text><Text style={s.copy}>{snapshot.disclosures.matchCandidate}</Text>
        <Pressable accessibilityRole="switch" accessibilityState={{ checked: snapshot.consents.matchCandidate.granted, disabled: !snapshot.consents.generalDiscovery.granted || !!busy }}
          disabled={!snapshot.consents.generalDiscovery.granted || !!busy} onPress={() => void change('match_candidate')} style={[s.toggle, snapshot.consents.matchCandidate.granted && s.toggleOn]}>
          <Text style={[s.toggleText, snapshot.consents.matchCandidate.granted && s.toggleTextOn]}>{busy === 'match_candidate' ? 'Saving…' : snapshot.consents.matchCandidate.granted ? 'ON · Withdraw' : 'OFF · Enable'}</Text>
        </Pressable>
        {!snapshot.consents.generalDiscovery.granted ? <Text style={s.hint}>Turn on general discovery first; matching consent remains separate.</Text> : null}
      </View>
      <View style={s.card}><Text style={s.cardTitle}>Founder preview · {roleName}</Text><Text style={s.hint}>Only these approved fields are displayed or searched.</Text>
        <Text style={s.name}>{preview?.displayName || 'Name not provided'}{preview?.headline ? ` · ${preview.headline}` : ''}</Text>
        {preview?.bio ? <Text style={s.copy}>{preview.bio}</Text> : null}
        {!!preview?.industries.length ? <Text style={s.tagLine}>Industries: {preview.industries.map(x => x.label).join(' · ')}</Text> : null}
        {!!preview?.skills?.length ? <Text style={s.tagLine}>Skills: {preview.skills.map(x => x.label).join(' · ')}</Text> : null}
        <Text style={s.hint}>Contact details, identity/verification, finances, experience history, compensation, availability details and skill proficiency stay private.</Text>
      </View>
      <Text style={s.foot}>Your consent to receive your own Business recommendations is a separate existing setting in Matches.</Text>
    </> : null}
    {!loading && error ? <Pressable accessibilityRole="button" onPress={() => void load()} style={s.retry}><Text style={s.buttonText}>Retry</Text></Pressable> : null}
  </ScrollView>;
}
function ConsentCard({ title, status, busy, disclosure, onPress }: { title: string; status: boolean; busy: boolean; disclosure: string; onPress: () => void }) {
  return <View style={s.card}><Text style={s.cardTitle}>{title}</Text><Text style={s.copy}>{disclosure}</Text>
    <Pressable accessibilityRole="switch" accessibilityState={{ checked: status, disabled: busy }} disabled={busy} onPress={onPress} style={[s.toggle, status && s.toggleOn]}>
      <Text style={[s.toggleText, status && s.toggleTextOn]}>{busy ? 'Saving…' : status ? 'ON · Withdraw' : 'OFF · Enable'}</Text>
    </Pressable>
  </View>;
}
const s = StyleSheet.create({ page: { padding: 20, paddingBottom: 40, gap: 14, maxWidth: 720, width: '100%', alignSelf: 'center' }, back: { color: colors.evergreenDark, fontWeight: '700', minHeight: 32 }, kicker: { color: colors.evergreen, fontSize: 11, letterSpacing: 1.4, fontWeight: '800' }, title: { color: colors.ink, fontSize: 28, fontWeight: '800' }, copy: { color: colors.inkMuted, fontSize: 14, lineHeight: 21 }, card: { padding: 17, gap: 11, borderWidth: 1, borderColor: colors.border, borderRadius: radius.medium, backgroundColor: colors.paper }, disabled: { opacity: 0.65 }, cardTitle: { color: colors.ink, fontSize: 18, fontWeight: '800' }, toggle: { alignSelf: 'flex-start', borderWidth: 1, borderColor: colors.evergreen, borderRadius: 10, paddingHorizontal: 15, paddingVertical: 11, minHeight: 44, justifyContent: 'center' }, toggleOn: { backgroundColor: colors.evergreen }, toggleText: { color: colors.evergreenDark, fontWeight: '800' }, toggleTextOn: { color: colors.paper }, hint: { color: colors.inkMuted, fontSize: 12, lineHeight: 18 }, name: { color: colors.ink, fontSize: 16, fontWeight: '700' }, tagLine: { color: colors.evergreenDark, fontSize: 13, lineHeight: 19 }, foot: { color: colors.inkMuted, fontSize: 12, lineHeight: 18 }, retry: { alignSelf: 'flex-start', backgroundColor: colors.evergreen, padding: 12, borderRadius: 10 }, buttonText: { color: colors.paper, fontWeight: '800' } });
