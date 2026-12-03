import { router, useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAuth } from '../auth/AuthContext';
import { Button } from '../components/Button';
import { Notice } from '../components/Notice';
import { getAuthenticatedParticipant, type ParticipantAccount } from '../services/authApi';
import { getMyProfile, type ParticipantProfile } from '../services/profileApi';
import { colors } from '../theme';

function Status({ title, value }: { title: string; value: string }) {
  return <View style={styles.row}>
    <Text style={styles.label}>{title}</Text>
    <Text style={styles.detail}>{value}</Text>
  </View>;
}

export default function IdentityVerificationScreen() {
  const { account, authenticatedFetch, syncVerificationStatus } = useAuth();
  const accountId = account?.accountId;
  const sequence = useRef(0);
  const [snapshot, setSnapshot] = useState<{ participant: ParticipantAccount; profile?: ParticipantProfile }>();
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);

  const load = useCallback(async () => {
    const attempt = ++sequence.current;
    setLoading(true);
    setFailed(false);
    setSnapshot(undefined);
    const [participant, profile] = await Promise.allSettled([
      getAuthenticatedParticipant(authenticatedFetch), getMyProfile(authenticatedFetch),
    ]);
    if (attempt !== sequence.current) return;
    if (participant.status === 'fulfilled' && participant.value.accountId === accountId) {
      syncVerificationStatus(participant.value);
      setSnapshot({ participant: participant.value, profile: profile.status === 'fulfilled' ? profile.value : undefined });
      setFailed(profile.status === 'rejected');
    } else setFailed(true);
    setLoading(false);
  }, [accountId, authenticatedFetch, syncVerificationStatus]);

  useFocusEffect(useCallback(() => {
    void load();
    return () => { sequence.current += 1; };
  }, [load]));

  const participant = snapshot?.participant.accountId === accountId ? snapshot?.participant : undefined;
  const phone = participant ? snapshot?.profile?.profileFields : undefined;
  const tier = participant?.verificationTier;
  const tierLabel = tier === 0 ? 'Tier 0 · Identity not verified' : tier === 1 ? 'Tier 1 · Identity verified' :
    tier === 2 ? 'Tier 2 · Track record verified' : 'Unavailable';

  return <SafeAreaView style={styles.page}>
    <View style={styles.navigation}>
      <Pressable accessibilityRole="button" accessibilityLabel="Go back" style={styles.back}
        onPress={() => router.canGoBack() ? router.back() : router.replace('/profile')}>
        <Text style={styles.action}>‹ Back</Text>
      </Pressable>
      <Text accessibilityRole="header" style={styles.title}>Verification</Text>
    </View>
    <ScrollView contentContainerStyle={styles.content}>
      {loading ? <ActivityIndicator accessibilityLabel="Loading verification status" color={colors.evergreen} /> : null}
      {failed ? <>
        <Notice tone="error" title="Some verification details are unavailable" message="Try again to refresh your status." />
        <Button label="Retry verification status" variant="ghost" onPress={() => void load()} />
      </> : null}
      <View style={styles.section}>
        <Text accessibilityRole="header" style={styles.heading}>Identity review</Text>
        {participant ? <Status title="Account tier" value={tierLabel} /> : null}
        <Text style={styles.detail}>Tier 1 requires a manual review of identity evidence. Submissions and review history are currently unavailable.</Text>
        <Text style={styles.detail}>Platform identity verification does not constitute regulatory KYC or AML certification.</Text>
      </View>
      <View style={styles.section}>
        <Text accessibilityRole="header" style={styles.heading}>Contact verification</Text>
        {participant ? <Status title="Email" value={participant.emailVerified ? 'Verified' : 'Not verified'} /> : null}
        {participant?.emailVerified === false ? <Button label="Verify email" variant="secondary" onPress={() => router.push('/verify-email')} /> : null}
        {phone ? <Status title="Phone" value={!phone.phone ? 'Not provided' : phone.phoneVerified === undefined ? 'Status unavailable' : phone.phoneVerified ? 'Verified' : 'Not verified'} /> : null}
      </View>
    </ScrollView>
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.paper },
  navigation: { flexDirection: 'row', alignItems: 'center', minHeight: 52, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  back: { minHeight: 48, justifyContent: 'center', paddingHorizontal: 16 },
  action: { color: colors.evergreen, fontWeight: '700', fontSize: 15 },
  title: { flex: 1, color: colors.ink, fontWeight: '800', fontSize: 17 },
  content: { width: '100%', maxWidth: 620, alignSelf: 'center', padding: 20 },
  section: { gap: 12, paddingVertical: 16, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  heading: { color: colors.ink, fontSize: 19, fontWeight: '800' },
  row: { gap: 3 },
  label: { color: colors.ink, fontSize: 15, fontWeight: '700' },
  detail: { color: colors.inkMuted, fontSize: 14, lineHeight: 21 },
});
