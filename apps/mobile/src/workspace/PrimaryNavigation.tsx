import { router, useGlobalSearchParams, usePathname } from 'expo-router';
import { useEffect, useState } from 'react';
import { useAuth } from '../auth/AuthContext';
import { readWorkspace } from './WorkspaceContext';
import { isDashboardOnboarding } from './dashboardProfile';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { colors } from '../theme';

const baseDestinations = [
  { path: '/home', label: 'Dashboard', icon: '⌂' },
  { path: '/profile', label: 'Profile', icon: '◎' },
] as const;

export function PrimaryNavigation() {
  const pathname = usePathname();
  const { mode } = useGlobalSearchParams<{ mode?: string }>();
  const { account, authenticatedFetch } = useAuth();
  const [eligibleFor, setEligibleFor] = useState('');
  const accountId = account?.accountId;
  useEffect(() => {
    let current = true;
    if (accountId && (pathname === '/home' || pathname === '/businesses')) {
      void readWorkspace(authenticatedFetch).then((profile) => {
        if (current) setEligibleFor(profile.roleCode === 'founder' && !isDashboardOnboarding(profile.completeness) ? accountId : '');
      }).catch(() => { if (current) setEligibleFor(''); });
    }
    return () => { current = false; };
  }, [pathname, accountId, authenticatedFetch]);
  const business = { path: '/businesses', label: 'Businesses', icon: '▣' } as const;
  const destinations = eligibleFor === accountId && pathname !== '/profile'
    ? [baseDestinations[0], business, baseDestinations[1]] : baseDestinations;
  if (pathname === '/businesses' && (mode === 'new' || mode === 'edit')) return null;
  if (!destinations.some(({ path }) => path === pathname)) return null;

  return <SafeAreaView edges={['bottom', 'left', 'right']} style={styles.bar}>
    <View style={styles.items}>
      {destinations.map(({ path, label, icon }) => {
        const selected = pathname === path;
        return <Pressable key={path} accessibilityRole="tab" accessibilityState={{ selected }}
          onPress={() => {
            if (selected) return;
            if (path === '/home') router.dismissTo('/home');
            else router.navigate(path);
          }}
          style={({ pressed }) => [styles.item, selected && styles.selected, pressed && styles.pressed]}>
          <View style={[styles.iconFrame, selected && styles.selectedIcon]}>
            <Text accessible={false} style={[styles.icon, selected && styles.active]}>{icon}</Text>
          </View>
          <Text style={[styles.label, selected && styles.active]}>{label}</Text>
        </Pressable>;
      })}
    </View>
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  bar: { backgroundColor: colors.paper, borderTopColor: colors.border, borderTopWidth: 1 },
  items: { flexDirection: 'row', alignSelf: 'center', width: '100%', maxWidth: 720, paddingHorizontal: 12, gap: 6 },
  item: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 3, minHeight: 58, borderTopWidth: 2, borderTopColor: 'transparent', paddingVertical: 5 },
  selected: { borderTopColor: colors.evergreen },
  iconFrame: { minWidth: 46, minHeight: 27, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  selectedIcon: { backgroundColor: colors.mint },
  pressed: { opacity: 0.68 },
  icon: { color: colors.inkMuted, fontSize: 21 },
  label: { color: colors.inkMuted, fontSize: 12, fontWeight: '600' },
  active: { color: colors.evergreenDark, fontWeight: '800' },
});
