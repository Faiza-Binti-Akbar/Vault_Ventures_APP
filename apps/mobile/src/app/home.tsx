import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useAuth } from '../auth/AuthContext';
import { Button } from '../components/Button';
import { Notice } from '../components/Notice';
import { FounderDashboard } from '../workspace/FounderDashboard';
import { InvestorDashboard } from '../workspace/InvestorDashboard';
import { ProfessionalDashboard } from '../workspace/ProfessionalDashboard';
import { DashboardSections } from '../workspace/DashboardSections';
import { isDashboardOnboarding } from '../workspace/dashboardProfile';
import { roleLabel, useWorkspace } from '../workspace/WorkspaceContext';
import { colors } from '../theme';
import type { ParticipantProfile } from '../services/profileApi';
import type { ParticipantAccount } from '../services/authApi';

export default function HomeScreen() {
  const { account } = useAuth();
  const [attempt, setAttempt] = useState(0);
  return account ? <WorkspaceHome key={`${account.accountId}:${attempt}`} retry={() => setAttempt((value) => value + 1)} /> : null;
}

function WorkspaceHome({ retry }: { retry: () => void }) {
  const { account, authenticatedFetch } = useAuth();
  const accountId = account?.accountId;
  const { readDashboard } = useWorkspace();
  const [snapshot, setSnapshot] = useState<{ profile: ParticipantProfile; participant: ParticipantAccount }>();
  const [failure, setFailure] = useState('');
  const [hasLoaded, setHasLoaded] = useState(false);

  useFocusEffect(useCallback(() => {
    let current = true;
    setSnapshot(undefined);
    setFailure('');
    if (!accountId) return;
    const fetchDashboard: typeof authenticatedFetch = async (path, init) => {
      const response = await authenticatedFetch(path, init);
      if (response.status === 403) throw new Error('This workspace could not be authorized.');
      if (response.status >= 500) throw new Error('The workspace service is temporarily unavailable.');
      return response;
    };
    void readDashboard(fetchDashboard, accountId).then((result) => {
      if (!current) return;
      setSnapshot(result);
      setHasLoaded(true);
    }).catch((error: unknown) => {
      if (current) setFailure(error instanceof TypeError
        ? 'Check your internet connection and try again.'
        : error instanceof Error ? error.message : 'Your workspace could not be loaded.');
    });
    return () => {
      current = false;
      setSnapshot(undefined);
    };
  }, [accountId, authenticatedFetch, readDashboard]));

  const profile = snapshot?.profile;
  const Dashboard = profile ? dashboards[profile.roleCode] : undefined;

  return <SafeAreaView edges={['top', 'left', 'right']} style={styles.page}>
    <View style={styles.header}>
      <View style={styles.wordmark}>
        <View accessible={false} style={styles.mark}><Text style={styles.markText}>V</Text></View>
        <Text style={styles.brand}>VAULT VENTURES</Text>
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel={profile ? `Manage workspace roles, active: ${roleLabel[profile.roleCode]}` : 'Manage workspace roles'}
        onPress={() => router.push({ pathname: '/profile', params: { manage: 'roles' } })} style={styles.switcher}>
        <Text style={styles.role}>{profile?.roleCode === 'professional' ? 'Professional' : profile ? roleLabel[profile.roleCode] : 'Workspace'} ›</Text>
      </Pressable>
    </View>
    <ScrollView contentContainerStyle={styles.content}>
      {failure ? <>
        <Notice tone="error" title="Workspace unavailable" message={failure} />
        <Button label="Try again" onPress={retry} />
      </> : Dashboard && snapshot
        ? <>
          <Dashboard profile={snapshot.profile} tier={snapshot.participant.verificationTier} emailVerified={snapshot.participant.emailVerified}
            sections={!isDashboardOnboarding(snapshot.profile.completeness) ? <DashboardSections role={snapshot.profile.roleCode} /> : undefined} />
        </>
        : <ActivityIndicator accessibilityLabel={hasLoaded ? 'Refreshing workspace' : 'Loading workspace'} color={colors.evergreen} />}
    </ScrollView>
  </SafeAreaView>;
}

const dashboards = {
  founder: FounderDashboard,
  investor: InvestorDashboard,
  professional: ProfessionalDashboard,
};

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.cream },
  header: { minHeight: 56, paddingHorizontal: 20, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  brand: { color: colors.evergreenDark, fontSize: 12, fontWeight: '800', letterSpacing: 1.5 },
  wordmark: { flexDirection: 'row', alignItems: 'center', gap: 9, paddingVertical: 6 },
  mark: { width: 30, height: 30, borderRadius: 8, backgroundColor: colors.evergreenDark, alignItems: 'center', justifyContent: 'center' },
  markText: { color: colors.gold, fontSize: 17, fontWeight: '800' },
  switcher: { minHeight: 48, justifyContent: 'center', paddingHorizontal: 8 },
  role: { color: colors.evergreen, fontSize: 15, fontWeight: '700' },
  content: { width: '100%', maxWidth: 1120, alignSelf: 'center', padding: 20, gap: 18 },
});
