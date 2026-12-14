import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { useAuth } from '../auth/AuthContext';
import { Notice } from '../components/Notice';
import { Button } from '../components/Button';
import type { ParticipantAccount } from '../services/authApi';
import type { ParticipantProfile } from '../services/profileApi';
import { colors } from '../theme';
import { FounderDashboard } from '../workspace/FounderDashboard';
import { InvestorDashboard } from '../workspace/InvestorDashboard';
import { ProfessionalDashboard } from '../workspace/ProfessionalDashboard';
import { useWorkspace } from '../workspace/WorkspaceContext';

type Snapshot = { profile: ParticipantProfile; participant: ParticipantAccount };

export default function HomeScreen() {
  const { account, authenticatedFetch } = useAuth();
  const { readDashboard } = useWorkspace();
  const [snapshot, setSnapshot] = useState<Snapshot>();
  const [failure, setFailure] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [loading, setLoading] = useState(true);
  useFocusEffect(useCallback(() => {
    let active = true;
    setLoading(true); setFailure(''); setSnapshot(undefined);
    const accountId = account?.accountId;
    if (!accountId) { setFailure('Your account session is unavailable.'); setLoading(false); return; }
    const fetchDashboard: typeof authenticatedFetch = async (path, init) => {
      const response = await authenticatedFetch(path, init);
      if (response.status === 403) throw new Error('This workspace could not be authorized.');
      if (response.status >= 500) throw new Error('The workspace service is temporarily unavailable.');
      return response;
    };
    void readDashboard(fetchDashboard, accountId).then((value) => {
      if (active) setSnapshot(value);
    }).catch((error: unknown) => {
      if (active) setFailure(error instanceof TypeError ? 'Check your internet connection and try again.' : error instanceof Error ? error.message : 'Your workspace could not be loaded.');
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- Incrementing this token intentionally reruns the focused dashboard request.
  }, [account?.accountId, authenticatedFetch, attempt, readDashboard]));

  if (failure && !snapshot) return <View style={{ flex: 1, backgroundColor: colors.canvas, padding: 20, gap: 12 }}><Notice tone="error" title="Workspace unavailable" message={failure} /><Button label="Try again" onPress={() => setAttempt((value) => value + 1)} /></View>;
  if (loading && !snapshot) return <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.canvas }}><ActivityIndicator accessibilityLabel="Loading workspace" color={colors.accent} /></View>;
  if (!snapshot) return null;
  const Dashboard = snapshot.profile.roleCode === 'founder' ? FounderDashboard : snapshot.profile.roleCode === 'investor' ? InvestorDashboard : ProfessionalDashboard;
  return <Dashboard key={`${account?.accountId}:${snapshot.profile.roleCode}`} profile={snapshot.profile} tier={snapshot.participant.verificationTier} emailVerified={snapshot.participant.emailVerified} />;
}
