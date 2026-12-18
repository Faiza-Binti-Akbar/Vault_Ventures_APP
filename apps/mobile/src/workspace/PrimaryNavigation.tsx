import { router, usePathname } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAuth } from '../auth/AuthContext';
import { colors, radius, spacing, typography } from '../theme';
import { readWorkspace } from './WorkspaceContext';
import { DashboardIcon, type DashboardIconName } from './DashboardIcon';
import type { ParticipantProfile } from '../services/profileApi';

type Destination = { path: string; title: string; icon: DashboardIconName };

export function PrimaryNavigation() {
  const pathname = usePathname();
  const { account, authenticatedFetch } = useAuth();
  const [role, setRole] = useState<ParticipantProfile['roleCode']>();
  useEffect(() => {
    let active = true;
    if (account?.accountId) void readWorkspace(authenticatedFetch).then((workspace) => { if (active) setRole(workspace.roleCode); }).catch(() => { if (active) setRole(undefined); });
    return () => { active = false; };
  }, [account?.accountId, authenticatedFetch, pathname]);
  const discoveryPath = role === 'founder' ? '/discovery/participants' : '/discovery';
  const destinations: Destination[] = [
    { path: '/home', title: 'Dashboard', icon: 'home' },
    { path: discoveryPath, title: 'Discover', icon: 'search' },
    { path: '/relationships', title: 'Activity', icon: 'activity' },
    { path: '/saved-items', title: 'Saved', icon: 'bookmark' },
    { path: '/profile', title: 'Profile', icon: 'person' },
  ];
  const hidden = pathname === '/businesses' || pathname === '/edit-profile' || pathname === '/login' || pathname === '/register'
    || pathname === '/forgot-password' || pathname === '/change-password' || pathname === '/verify-email'
    || pathname === '/identity-verification' || pathname.startsWith('/matches/');
  if (hidden || !account) return null;
  return <SafeAreaView edges={['bottom', 'left', 'right']} style={styles.safe}>
    <View style={styles.bar}>{destinations.map((item) => {
      const active = item.path === '/discovery' || item.path === '/discovery/participants'
        ? pathname.startsWith('/discovery') : item.path === '/relationships'
          ? pathname === '/relationships' || pathname.startsWith('/relationships/') : pathname === item.path;
      return <Pressable key={item.title} accessibilityRole="tab" accessibilityLabel={item.title} accessibilityState={{ selected: active }}
        onPress={() => { if (active) return; if (item.path === '/home') router.dismissTo('/home'); else router.navigate(item.path); }}
        style={({ pressed }) => [styles.item, active && styles.selected, pressed && styles.pressed]}>
        <View style={[styles.iconFrame, active && styles.selectedIcon]}><DashboardIcon name={item.icon} color={active ? colors.accentStrong : colors.inkMuted} /></View>
        <Text style={[styles.label, active && styles.active]}>{item.title}</Text>
      </Pressable>;
    })}</View>
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  safe: { backgroundColor: colors.surface, borderTopColor: colors.line, borderTopWidth: StyleSheet.hairlineWidth },
  bar: { flexDirection: 'row', alignSelf: 'center', width: '100%', maxWidth: 720, paddingHorizontal: spacing.small, gap: spacing.xsmall },
  item: { flex: 1, minHeight: 60, alignItems: 'center', justifyContent: 'center', gap: 3, borderRadius: radius.small, paddingVertical: spacing.xsmall },
  selected: { backgroundColor: colors.accentSoft }, selectedIcon: { backgroundColor: colors.accentSoftStrong }, pressed: { opacity: 0.68 },
  iconFrame: { minWidth: 42, minHeight: 28, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  label: { color: colors.inkMuted, fontSize: typography.caption, fontWeight: '600' }, active: { color: colors.accentStrong, fontWeight: '800' },
});
