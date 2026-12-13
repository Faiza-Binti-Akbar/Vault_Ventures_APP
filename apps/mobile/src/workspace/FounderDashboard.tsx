import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, radius } from '../theme';
import { ProfilePhoto } from '../components/ProfilePhoto';
import type { ParticipantProfile } from '../services/profileApi';
import { identityStatus, isDashboardOnboarding } from './dashboardProfile';
import { DashboardAccountDetails } from './DashboardAccountDetails';
import { BusinessOverview } from './BusinessOverview';

export function FounderDashboard({ profile, tier, emailVerified, sections }: {
  profile: ParticipantProfile;
  tier: number;
  emailVerified: boolean;
  sections?: React.ReactNode;
}) {
  const name = profile.profileFields.displayName?.trim();
  const completion = profile.completeness;
  const onboarding = isDashboardOnboarding(completion);

  return <>
    <View style={styles.identity}>
      <View style={styles.copy}>
        <Text style={styles.workspace}>FOUNDER WORKSPACE</Text>
        <Text accessibilityRole="header" style={styles.title}>{name ? `Welcome, ${name}` : 'Welcome'}</Text>
      </View>
      <ProfilePhoto compact fallbackOnly displayName={name || 'Vault Ventures'} />
    </View>

    {!onboarding && <BusinessOverview />}
    {sections}
    <DashboardAccountDetails onboarding={onboarding} completion={completion} tier={tier}>
    <View style={styles.overview}>
    <View style={styles.panel}>
      <View style={styles.heading}>
        <Text accessibilityRole="header" style={styles.headingText}>
          {isDashboardOnboarding(completion) ? 'Get started' : 'Profile completion'}
        </Text>
        {completion.calculationStatus === 'demo' ? <Text style={styles.score}>{completion.percentage}%</Text> : null}
      </View>
      {completion.calculationStatus === 'demo' ? <>
        <View style={styles.track} accessible={false}>
          <View style={[styles.fill, { width: `${completion.percentage}%` }]} />
        </View>
        <Text style={styles.detail}>{
          completion.missing.length ? 'Complete your founder profile with these steps.' : 'Your founder profile checklist is complete.'
        }</Text>
        {completion.actions?.map(({ label, section }) => (
          <Pressable key={label} style={styles.row} accessibilityRole="button"
            onPress={() => router.push({ pathname: '/edit-profile', params: { section } })}>
            <Text style={styles.rowLabel}>{label}</Text><Text accessible={false} style={styles.arrow}>›</Text>
          </Pressable>
        ))}
        {!!completion.missing.length && !completion.actions?.length ? (
          <Pressable style={styles.row} accessibilityRole="button" onPress={() => router.push('/edit-profile')}>
            <Text style={styles.rowLabel}>Edit founder profile</Text>
          </Pressable>
        ) : null}
      </> : <Text style={styles.detail}>Profile completion is unavailable.</Text>}
    </View>

    <View style={styles.trust}>
      <Text accessibilityRole="header" style={styles.headingText}>Account verification</Text>
      <Text style={styles.detail}>{emailVerified ? 'Email verified' : 'Email verification pending'}</Text>
      <Pressable style={styles.row} accessibilityRole="button" onPress={() => router.push('/identity-verification')}>
        <View style={styles.copy}>
          <Text style={styles.rowLabel}>Identity status</Text>
          <Text style={styles.detail}>{identityStatus(tier)}</Text>
        </View>
        <Text accessible={false} style={styles.arrow}>›</Text>
      </Pressable>
      {!emailVerified ? <Pressable style={styles.row} accessibilityRole="button" onPress={() => router.push('/verify-email')}>
        <Text style={styles.rowLabel}>Verify your email</Text><Text accessible={false} style={styles.arrow}>›</Text>
      </Pressable> : null}
    </View>
    </View>
    </DashboardAccountDetails>
  </>;
}

const styles = StyleSheet.create({
  identity: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 2 },
  workspace: { color: colors.evergreen, fontSize: 11, fontWeight: '800', letterSpacing: 1.3, marginBottom: 4 },
  overview: { flexDirection: 'row', flexWrap: 'wrap', gap: 16 },
  copy: { flex: 1 },
  title: { color: colors.ink, fontSize: 23, fontWeight: '700', letterSpacing: -0.4 },
  detail: { color: colors.inkMuted, fontSize: 14, lineHeight: 21 },
  panel: { flexGrow: 2, flexBasis: 400, maxWidth: '100%', backgroundColor: colors.paper, borderColor: colors.border, borderWidth: 1, borderRadius: radius.medium, padding: 18, gap: 10 },
  trust: { flexGrow: 1, flexBasis: 245, maxWidth: '100%', alignSelf: 'flex-start', backgroundColor: colors.mint, borderRadius: radius.medium, padding: 18, gap: 8 },
  heading: { flexDirection: 'row', justifyContent: 'space-between', gap: 10, alignItems: 'center' },
  headingText: { color: colors.ink, fontSize: 17, fontWeight: '700' },
  score: { color: colors.evergreen, fontSize: 19, fontWeight: '700' },
  track: { height: 5, backgroundColor: colors.mint, borderRadius: 3, overflow: 'hidden' },
  fill: { height: '100%', backgroundColor: colors.evergreen },
  row: { minHeight: 48, paddingVertical: 8, flexDirection: 'row', alignItems: 'center', gap: 10, borderTopColor: colors.border, borderTopWidth: StyleSheet.hairlineWidth },
  rowLabel: { flexShrink: 1, flexGrow: 1, color: colors.evergreenDark, fontSize: 14, fontWeight: '700' },
  arrow: { color: colors.evergreen, fontSize: 21 },
});
