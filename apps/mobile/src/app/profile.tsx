import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { useAuth } from '../auth/AuthContext';
import { AuthShell } from '../components/AuthShell';
import { Button } from '../components/Button';
import { Notice } from '../components/Notice';
import { getMyProfile, type ParticipantProfile } from '../services/profileApi';
import { colors, radius } from '../theme';

export default function ProfileScreen() {
  const { account, authenticatedFetch } = useAuth();
  const [profile, setProfile] = useState<ParticipantProfile>();
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  useFocusEffect(useCallback(() => { let active = true; setLoading(true); setError(''); void getMyProfile(authenticatedFetch).then((value) => active && setProfile(value)).catch((e) => active && setError(e.message)).finally(() => active && setLoading(false)); return () => { active = false; }; }, [authenticatedFetch]));
  const fields = profile?.profileFields;
  return <AuthShell compact eyebrow="Participant profile" title="My profile" subtitle="Your role-specific information is isolated to your authenticated participant account.">
    {loading ? <ActivityIndicator color={colors.evergreen} /> : null}
    {error ? <Notice tone="error" title="Profile unavailable" message={error} /> : null}
    {!loading && !error && profile ? <>
      <View style={styles.card}>
        <Text style={styles.role}>{profile.roleCode.toUpperCase()}</Text>
        <Text style={styles.name}>{fields?.displayName || 'Display name not set'}</Text>
        <Text style={styles.bio}>{fields?.bio || 'No bio added yet.'}</Text>
        <View style={styles.divider} />
        <Text style={styles.detail}>Account: {account?.email}</Text>
        <Text style={styles.detail}>Status: {account?.status || 'Unknown'}</Text>
        <Text style={styles.detail}>Email: {account?.emailVerified ? 'Verified' : 'Not verified'}</Text>
        {(account?.verificationTier ?? 0) > 0 ? <Text style={styles.verification}>Identity verification tier {account?.verificationTier}</Text> : null}
      </View>
      <Notice tone="demo" title="Completion status pending" message="The server does not invent a percentage while the profile-completeness formula remains undecided." />
      {profile.roleCode === 'investor' ? <View style={styles.card}><Text style={styles.section}>Investment preferences</Text><Text style={styles.detail}>Investor type: {fields?.investorType || 'Not set'}</Text><Text style={styles.detail}>Available: BDT {fields?.availableAmount || '—'}</Text><Text style={styles.detail}>Range: BDT {fields?.minAmount || '—'} to {fields?.maxAmount || '—'}</Text><Text style={styles.detail}>Location: {fields?.locationPreference || 'Not set'}</Text><Text style={styles.detail}>Involvement: {fields?.involvementLevel || 'Not set'}</Text></View> : null}
      {profile.roleCode === 'professional' ? <View style={styles.card}><Text style={styles.section}>Availability and compensation</Text><Text style={styles.detail}>Availability: {fields?.availabilityHoursPerWeek ?? '—'} hours/week</Text><Text style={styles.detail}>Available from: {fields?.availableFrom || 'Not set'}</Text><Text style={styles.detail}>Compensation: {fields?.compensationType || 'Not set'}</Text><Text style={styles.detail}>BDT range: {fields?.compensationMin || '—'} to {fields?.compensationMax || '—'}</Text><Text style={styles.detail}>Equity: {fields?.equityPct ? `${fields.equityPct}%` : 'Not set'}</Text></View> : null}
      {profile.roleCode !== 'investor' ? <View style={styles.card}><Text style={styles.section}>{profile.roleCode === 'founder' ? 'Prior experience' : 'Experience'}</Text>{fields?.experiences?.length ? fields.experiences.map((experience, index) => <View key={`${experience.roleTitle}-${index}`} style={styles.experience}><Text style={styles.experienceTitle}>{experience.roleTitle}</Text>{experience.organisation ? <Text style={styles.detail}>{experience.organisation}</Text> : null}<Text style={styles.detail}>{experience.durationMonths ?? '—'} months</Text></View>) : <Text style={styles.bio}>No experience added yet.</Text>}</View> : null}
      <Button label="Edit profile" onPress={() => router.push('/edit-profile')} />
    </> : null}
    <Button label="Back to home" onPress={() => router.replace('/home')} variant="ghost" />
  </AuthShell>;
}
const styles = StyleSheet.create({ card: { backgroundColor: colors.paper, borderColor: colors.border, borderRadius: radius.medium, borderWidth: 1, gap: 8, marginBottom: 16, padding: 18 }, role: { color: colors.gold, fontSize: 12, fontWeight: '900', letterSpacing: 1 }, name: { color: colors.ink, fontSize: 22, fontWeight: '800' }, bio: { color: colors.inkMuted, fontSize: 14, lineHeight: 21 }, detail: { color: colors.ink, fontSize: 14, lineHeight: 21 }, divider: { backgroundColor: colors.border, height: 1, marginVertical: 4 }, verification: { color: colors.evergreen, fontSize: 14, fontWeight: '800' }, section: { color: colors.ink, fontSize: 17, fontWeight: '800', marginBottom: 4 }, experience: { borderTopColor: colors.border, borderTopWidth: 1, gap: 3, paddingTop: 10 }, experienceTitle: { color: colors.ink, fontSize: 15, fontWeight: '700' } });
