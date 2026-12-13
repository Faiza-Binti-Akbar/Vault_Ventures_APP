import { useState, type PropsWithChildren } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { ParticipantProfile } from '../services/profileApi';
import { colors, radius } from '../theme';
import { identityStatus } from './dashboardProfile';

export function DashboardAccountDetails({ children, onboarding, completion, tier }: PropsWithChildren<{
  onboarding: boolean;
  completion: ParticipantProfile['completeness'];
  tier: number;
}>) {
  const [expanded, setExpanded] = useState(false);
  if (onboarding) return <>{children}</>;
  return <View style={styles.section}>
    <Pressable accessibilityRole="button" accessibilityState={{ expanded }}
      onPress={() => setExpanded((value) => !value)} style={styles.control}>
      <View style={styles.copy}>
        <Text style={styles.label}>Profile & verification</Text>
        <Text style={styles.detail}>{completion.calculationStatus === 'demo'
          ? `${completion.percentage}% profile complete · ${identityStatus(tier)}`
          : identityStatus(tier)}</Text>
      </View>
      <Text accessible={false} style={styles.label}>{expanded ? '−' : '+'}</Text>
    </Pressable>
    {expanded ? <View style={styles.expanded}>{children}</View> : null}
  </View>;
}

const styles = StyleSheet.create({
  section: { borderRadius: radius.large, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.paper },
  control: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 60, paddingHorizontal: 15, paddingVertical: 10 },
  copy: { flex: 1, gap: 3 },
  label: { color: colors.evergreenDark, fontSize: 15, fontWeight: '700' },
  detail: { color: colors.inkMuted, fontSize: 13, lineHeight: 19 },
  expanded: { padding: 12, gap: 12 },
});
