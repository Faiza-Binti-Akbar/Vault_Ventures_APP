import { StyleSheet, Text, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';

import { useAuth } from '../auth/AuthContext';
import { AuthShell } from '../components/AuthShell';
import { Button } from '../components/Button';
import { Notice } from '../components/Notice';
import { getMyProfile, type ParticipantProfile } from '../services/profileApi';
import { colors, radius } from '../theme';

export default function HomeScreen() {
  const { account, authenticatedFetch } = useAuth();
  const [completion, setCompletion] = useState<ParticipantProfile['completeness']>();
  const [profileError, setProfileError] = useState(false);
  useFocusEffect(useCallback(() => {
    let active = true;
    setCompletion(undefined);
    setProfileError(false);
    void getMyProfile(authenticatedFetch)
      .then((profile) => { if (active) { setCompletion(profile.completeness); setProfileError(false); } })
      .catch(() => { if (active) { setCompletion(undefined); setProfileError(true); } });
    return () => { active = false; };
  }, [authenticatedFetch]));

  return (
    <AuthShell
      eyebrow="Authenticated participant"
      title="Welcome to Vault Ventures."
      subtitle="Keep your profile current so others can understand your experience and interests."
    >
      <View style={styles.card}>
        <Text style={styles.label}>SIGNED IN AS</Text>
        <Text style={styles.email}>{account?.email}</Text>
        <Text style={styles.meta}>
          Roles: {account?.roles.join(', ') || 'None'} · Tier {account?.verificationTier ?? 0}
        </Text>
      </View>
      {completion?.calculationStatus === 'demo' ? <View style={styles.card}>
        <Text style={styles.label}>{completion.percentage < 20 ? 'GET STARTED WITH YOUR PROFILE' : `PROFILE COMPLETION · ${completion.percentage}%`}</Text>
        {completion.percentage < 20 ? completion.missing.map((item) => <Text key={item} style={styles.meta}>• {item}</Text>) : null}
        {completion.missing.length ? <Button label="Complete profile" variant="secondary" onPress={() => router.push('/edit-profile')} /> : null}
      </View> : null}
      {profileError ? <Notice tone="error" title="Profile progress unavailable" message="Your profile summary could not be loaded. Open My profile to try again." /> : null}
      <View style={styles.actions}>
        <Button label="My profile" onPress={() => router.push('/profile')} />
        {account && !account.emailVerified ? <Button label="Verify email" variant="secondary" onPress={() => router.push('/verify-email')} /> : null}
        <Button label="Account settings" onPress={() => router.push('/settings')} variant="secondary" />
      </View>
    </AuthShell>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.paper,
    borderColor: colors.border,
    borderRadius: radius.large,
    borderWidth: 1,
    gap: 8,
    marginBottom: 16,
    padding: 20,
  },
  label: { color: colors.gold, fontSize: 11, fontWeight: '800', letterSpacing: 1.2 },
  email: { color: colors.ink, fontSize: 20, fontWeight: '800' },
  meta: { color: colors.inkMuted, fontSize: 13, lineHeight: 19 },
  actions: { marginTop: 18, gap: 12 },
});
