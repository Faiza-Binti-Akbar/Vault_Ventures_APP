import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { ProfilePhoto } from '../components/ProfilePhoto';
import type { ParticipantProfile } from '../services/profileApi';
import { colors, radius } from '../theme';
import { formatBdt } from '../utils/formatBdt';
import { identityStatus, isDashboardOnboarding } from './dashboardProfile';
import { DashboardAccountDetails } from './DashboardAccountDetails';
import { DashboardQuickActions } from './DashboardQuickActions';

function InvestmentMandate({ fields }: { fields: ParticipantProfile['profileFields'] }) {
  const category = fields.investorType === 'large' ? 'Large investor'
    : fields.investorType === 'small_micro' ? 'Small / Micro investor' : undefined;

  return <View style={styles.mandate}>
    <Text accessibilityRole="header" style={styles.eyebrow}>INVESTMENT OVERVIEW</Text>
    <Text style={styles.mutedLight}>Declared investment budget</Text>
    <Text style={styles.budget}>{formatBdt(fields.availableAmount)}</Text>
    <View style={styles.range}>
      <View style={styles.rangeItem}>
        <Text style={styles.mutedLight}>Minimum investment</Text>
        <Text style={styles.rangeValue}>{formatBdt(fields.minAmount)}</Text>
      </View>
      <View style={styles.rangeItem}>
        <Text style={styles.mutedLight}>Maximum investment</Text>
        <Text style={styles.rangeValue}>{formatBdt(fields.maxAmount)}</Text>
      </View>
    </View>
    {category ? <Text style={styles.mutedLight}>{category}</Text> : null}
    {fields.locationPreference ? <Text style={styles.mutedLight}>Preferred location · {fields.locationPreference}</Text> : null}
  </View>;
}

export function InvestorDashboard({ profile, tier, emailVerified, sections }: {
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
        <Text style={styles.kicker}>INVESTOR WORKSPACE</Text>
        <Text accessibilityRole="header" style={styles.title}>{name ? `Welcome, ${name}` : 'Welcome'}</Text>
      </View>
      <ProfilePhoto compact fallbackOnly displayName={name || 'Vault Ventures'} />
    </View>

    {!onboarding ? <>
      <InvestmentMandate fields={profile.profileFields} />
      <DashboardQuickActions actions={[{ label: 'Edit investment preferences', section: 'investor' }]} />
    </> : null}
    {sections}
    <DashboardAccountDetails onboarding={onboarding} completion={completion} tier={tier}>
    <View style={styles.details}>
      <View style={styles.section}>
        <Text accessibilityRole="header" style={styles.heading}>{onboarding ? 'Set up your investor profile' : 'Investor profile'}</Text>
        {completion.calculationStatus === 'demo' ? <>
          <Text style={styles.detail}>{`${completion.percentage}% profile complete`}</Text>
          {completion.actions?.map(({ label, section }) => (
            <Pressable key={label} accessibilityRole="button" style={styles.row}
              onPress={() => router.push({ pathname: '/edit-profile', params: { section } })}>
              <Text style={styles.action}>{label}</Text><Text accessible={false} style={styles.action}>›</Text>
            </Pressable>
          ))}
          {completion.missing.length > 0 && !completion.actions?.length ? (
            <Pressable accessibilityRole="button" style={styles.row} onPress={() => router.push('/edit-profile')}>
              <Text style={styles.action}>Continue profile setup</Text>
            </Pressable>
          ) : null}
        </> : <Text style={styles.detail}>Profile completion is unavailable.</Text>}
      </View>
      <View style={styles.section}>
        <Text accessibilityRole="header" style={styles.heading}>Verification</Text>
        <Pressable accessibilityRole="button" style={styles.row} onPress={() => router.push('/identity-verification')}>
          <Text style={styles.action}>{identityStatus(tier)}</Text>
          <Text accessible={false} style={styles.action}>›</Text>
        </Pressable>
        {emailVerified ? <Text style={styles.detail}>Email verified</Text>
          : <Pressable accessibilityRole="button" style={styles.row} onPress={() => router.push('/verify-email')}>
            <Text style={styles.action}>Verify your email</Text><Text accessible={false} style={styles.action}>›</Text>
          </Pressable>}
      </View>
    </View>
    </DashboardAccountDetails>
  </>;
}

const styles = StyleSheet.create({
  identity: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  copy: { flex: 1 },
  kicker: { color: colors.evergreen, fontSize: 11, fontWeight: '800', letterSpacing: 1.4 },
  title: { color: colors.ink, fontSize: 23, fontWeight: '700', marginTop: 4 },
  mandate: { backgroundColor: colors.evergreenDark, borderRadius: radius.large, padding: 18, gap: 8 },
  eyebrow: { color: colors.gold, fontSize: 11, fontWeight: '800', letterSpacing: 1.3, marginBottom: 5 },
  mutedLight: { color: colors.mint, fontSize: 13, lineHeight: 20 },
  budget: { color: colors.paper, fontSize: 29, fontWeight: '700' },
  range: { flexDirection: 'row', flexWrap: 'wrap', gap: 14, borderTopWidth: 1, borderTopColor: colors.evergreen, paddingTop: 10, marginTop: 3 },
  rangeItem: { flexGrow: 1, flexBasis: 116 },
  rangeValue: { color: colors.paper, fontSize: 16, fontWeight: '700', marginTop: 3 },
  details: { flexDirection: 'row', flexWrap: 'wrap', gap: 16 },
  section: { flexGrow: 1, flexBasis: 275, maxWidth: '100%', borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 12, gap: 5 },
  heading: { color: colors.ink, fontSize: 17, fontWeight: '700' },
  detail: { color: colors.inkMuted, fontSize: 14, lineHeight: 21 },
  row: { minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  action: { color: colors.evergreenDark, fontSize: 14, fontWeight: '700', flexShrink: 1 },
});
