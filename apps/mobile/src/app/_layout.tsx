import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { ActivityIndicator } from 'react-native';

import { colors } from '../theme';
import { AuthProvider, useAuth } from '../auth/AuthContext';
import { AuthShell } from '../components/AuthShell';
import { Button } from '../components/Button';
import { WorkspaceProvider } from '../workspace/WorkspaceContext';
import { PrimaryNavigation } from '../workspace/PrimaryNavigation';

function SessionStack() {
  const { account, restoring, recoveryRequired, retrySession, logoutStorageError, signOut } = useAuth();

  if (logoutStorageError && !restoring) {
    return (
      <AuthShell compact title="Sign-out needs attention" subtitle="The saved session could not be removed. Try again to finish signing out.">
        <Button label="Retry sign-out" onPress={() => void signOut()} />
      </AuthShell>
    );
  }

  if (restoring || recoveryRequired) {
    return (
      <AuthShell compact title={restoring ? 'Checking your session' : 'Connection interrupted'}
        subtitle={restoring ? 'Please wait a moment.' : 'Check your connection and try again to restore your session.'}>
        {restoring
          ? <ActivityIndicator accessibilityLabel="Checking your session" color={colors.evergreen} />
          : <Button label="Try again" onPress={() => void retrySession()} />}
      </AuthShell>
    );
  }

  return (<>
    <Stack
      screenOptions={{
        headerShown: false,
        animation: 'slide_from_right',
        contentStyle: { backgroundColor: colors.cream },
      }}>
      <Stack.Protected guard={!account}>
        <Stack.Screen name="index" />
        <Stack.Screen name="login" />
        <Stack.Screen name="forgot-password" />
        <Stack.Screen name="register" />
      </Stack.Protected>
      <Stack.Protected guard={Boolean(account)}>
        <Stack.Screen name="home" />
        <Stack.Screen name="businesses" />
        <Stack.Screen name="readiness" />
        <Stack.Screen name="discovery" />
        <Stack.Screen name="discovery/[businessId]" />
        <Stack.Screen name="matches" />
        <Stack.Screen name="matches/[matchId]" />
        <Stack.Screen name="discoverability" />
        <Stack.Screen name="saved-items" />
        <Stack.Screen name="relationships/index" />
        <Stack.Screen name="relationships/interests/[interestId]" />
        <Stack.Screen name="relationships/applications/[applicationId]" />
        <Stack.Screen name="relationships/connections/[connectionId]" />
        <Stack.Screen name="relationships/nda/[requestId]" />
        <Stack.Screen name="discovery/participants" />
        <Stack.Screen name="profile" />
        <Stack.Screen name="edit-profile" />
        <Stack.Screen name="settings" />
        <Stack.Screen name="change-password" />
        <Stack.Screen name="verify-email" />
        <Stack.Screen name="identity-verification" />
      </Stack.Protected>
    </Stack>
    {account ? <PrimaryNavigation /> : null}
    </>
  );
}

export default function RootLayout() {
  return (
    <AuthProvider>
      <WorkspaceProvider>
        <StatusBar style="dark" />
        <SessionStack />
      </WorkspaceProvider>
    </AuthProvider>
  );
}
