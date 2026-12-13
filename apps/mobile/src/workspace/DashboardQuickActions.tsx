import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, radius } from '../theme';
import { DashboardIcon, type DashboardIconName } from './DashboardIcon';

export type DashboardAction = {
  label: string;
  section: 'founder' | 'investor' | 'professional' | 'experience' | 'projects' | 'personal';
};

const icons: Record<DashboardAction['section'], DashboardIconName> = {
  founder: 'edit', investor: 'sliders', professional: 'sliders', personal: 'edit',
  experience: 'briefcase', projects: 'folder',
};

export function DashboardQuickActions({ actions }: { actions: DashboardAction[] }) {
  return <View style={styles.section}>
    <Text accessibilityRole="header" style={styles.heading}>Quick actions</Text>
    <View style={styles.grid}>
      {actions.map(({ label, section }) => (
        <Pressable key={section} accessibilityRole="button"
          onPress={() => router.push({ pathname: '/edit-profile', params: { section } })}
          style={({ pressed }) => [styles.action, pressed && styles.pressed]}>
          <DashboardIcon name={icons[section]} color={colors.evergreen} />
          <Text style={styles.label}>{label}</Text>
          <Text accessible={false} style={styles.arrow}>›</Text>
        </Pressable>
      ))}
    </View>
  </View>;
}

const styles = StyleSheet.create({
  section: { gap: 8 },
  heading: { color: colors.ink, fontSize: 16, fontWeight: '800' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  action: { flexGrow: 1, flexBasis: 130, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    minHeight: 50, maxWidth: '100%', gap: 8, paddingHorizontal: 12, paddingVertical: 9,
    backgroundColor: colors.paper, borderWidth: 1, borderColor: colors.border, borderRadius: radius.small },
  pressed: { opacity: 0.7 },
  label: { color: colors.evergreenDark, fontSize: 13, fontWeight: '700', flex: 1 },
  arrow: { color: colors.evergreen, fontSize: 18 },
});
