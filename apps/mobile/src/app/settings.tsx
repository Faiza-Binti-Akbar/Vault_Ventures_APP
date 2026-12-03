import { router, useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAuth } from '../auth/AuthContext';
import { Button } from '../components/Button';
import { Notice } from '../components/Notice';
import { getSignupResources, type SignupResources } from '../services/authApi';
import { getMyProfile, type ParticipantProfile } from '../services/profileApi';
import { colors, radius } from '../theme';

function Section({ title, children }: { title: string; children: ReactNode }) {
  return <View style={styles.section}><Text accessibilityRole="header" style={styles.heading}>{title}</Text>{children}</View>;
}

function Row({ title, detail, onPress, expanded }: { title: string; detail?: string; onPress?: () => void; expanded?: boolean }) {
  const content = <><View style={styles.rowCopy}><Text style={styles.label}>{title}</Text>
    {detail ? <Text style={styles.detail}>{detail}</Text> : null}</View>
    {onPress ? <Text accessible={false} style={styles.chevron}>{expanded ? '−' : '›'}</Text> : null}</>;
  return onPress
    ? <Pressable accessibilityRole="button" accessibilityState={{ expanded }} onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}>{content}</Pressable>
    : <View style={styles.row}>{content}</View>;
}

export default function SettingsScreen() {
  const { account, authenticatedFetch, signOut } = useAuth();
  const accountId = account?.accountId;
  const [profile, setProfile] = useState<ParticipantProfile>();
  const [profileState, setProfileState] = useState<'loading' | 'ready' | 'error'>('loading');
  const profileRequest = useRef(0);
  const [documents, setDocuments] = useState<SignupResources['documents']>();
  const [legalState, setLegalState] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const [legalOpen, setLegalOpen] = useState(false);
  const [documentOpen, setDocumentOpen] = useState<string>();
  const [helpOpen, setHelpOpen] = useState(false);
  const [confirmSignOut, setConfirmSignOut] = useState(false);
  const legalRequest = useRef(false);

  const loadProfile = useCallback(() => {
    const request = ++profileRequest.current;
    setProfile(undefined);
    setProfileState('loading');
    if (accountId) void getMyProfile(authenticatedFetch).then((value) => {
      if (request === profileRequest.current) { setProfile(value); setProfileState('ready'); }
    }).catch(() => { if (request === profileRequest.current) setProfileState('error'); });
  }, [accountId, authenticatedFetch]);

  useFocusEffect(useCallback(() => {
    loadProfile();
    return () => { profileRequest.current += 1; };
  }, [loadProfile]));

  async function loadDocuments() {
    if (legalRequest.current) return;
    legalRequest.current = true;
    setLegalState('loading');
    try {
      const { documents: available } = await getSignupResources();
      if (!available.length) { setLegalState('error'); return; }
      setDocuments(available);
      setLegalState('ready');
    } catch {
      setLegalState('error');
    } finally {
      legalRequest.current = false;
    }
  }

  function back() {
    if (router.canGoBack()) router.back();
    else router.replace('/home');
  }

  const phone = profile?.profileFields.phone;
  const phoneVerified = profile?.profileFields.phoneVerified;
  const phoneStatus = phoneVerified === undefined ? 'Verification status unavailable' : phoneVerified ? 'Verified' : 'Not verified';

  return <SafeAreaView style={styles.page}>
    <View style={styles.navigation}>
      <Pressable accessibilityRole="button" accessibilityLabel="Go back" style={styles.back} onPress={back}>
        <Text style={styles.chevron}>‹ Back</Text>
      </Pressable>
      <Text accessibilityRole="header" style={styles.title}>Account settings</Text>
    </View>
    <ScrollView contentContainerStyle={styles.content}>
      <Section title="Account">
        <Row title="Personal information" detail={profile?.profileFields.displayName ?? undefined}
          onPress={() => router.push({ pathname: '/edit-profile', params: { section: 'personal' } })} />
        <Row title="Email" detail={account?.email ? `${account.email} · ${account.emailVerified ? 'Verified' : 'Not verified'}` : 'Unavailable'} />
        {account && !account.emailVerified ? <Row title="Verify email" onPress={() => router.push('/verify-email')} /> : null}
        {profileState === 'ready' ? <Row title="Phone" detail={phone ? `${phone} · ${phoneStatus}` : 'Not provided'} /> : null}
        {profileState === 'loading' ? <ActivityIndicator accessibilityLabel="Loading account details" color={colors.evergreen} /> : null}
        {profileState === 'error' ? <>
          <Notice tone="error" title="Some account details are unavailable" message="Try loading your profile again." />
          <Row title="Retry account details" onPress={loadProfile} />
        </> : null}
      </Section>
      <Section title="Privacy">
        <Text style={styles.detail}>Only you can view your profile and contact details in the participant app.</Text>
      </Section>
      <Section title="Verification">
        <Row title="Identity verification status" onPress={() => router.push('/identity-verification')} />
      </Section>
      <Section title="Resources">
        <Row title="Terms and simulation disclosure" expanded={legalOpen} onPress={() => {
          setLegalOpen(!legalOpen);
          if (!legalOpen && legalState === 'idle') void loadDocuments();
        }} />
        {legalOpen ? <>
          {legalState === 'loading' ? <ActivityIndicator accessibilityLabel="Loading legal documents" color={colors.evergreen} /> : null}
          {legalState === 'error' ? <>
            <Notice tone="error" title="Documents unavailable" message="Check your connection and try again." />
            <Row title="Retry legal documents" onPress={() => void loadDocuments()} />
          </> : null}
          {documents?.map(({ documentCode, title, version, body }) => <View key={documentCode}>
            <Row title={title} detail={`Version ${version}`} expanded={documentOpen === documentCode}
              onPress={() => setDocumentOpen(documentOpen === documentCode ? undefined : documentCode)} />
            {documentOpen === documentCode ? <Text selectable style={styles.document}>{body}</Text> : null}
          </View>)}
        </> : null}
        <Row title="Help with your account" expanded={helpOpen} onPress={() => setHelpOpen(!helpOpen)} />
        {helpOpen ? <View style={styles.help}>
          <Text style={styles.label}>Where do I manage my roles?</Text>
          <Text style={styles.detail}>Open Profile and choose Manage roles.</Text>
          <Row title="Open Profile" onPress={() => router.push('/profile')} />
        </View> : null}
      </Section>
      <Section title="Session">
        <Row title="Change password" onPress={() => router.push('/change-password')} />
        {confirmSignOut ? <View style={styles.help}>
          <Text style={styles.label}>Sign out of this session?</Text>
          <Text style={styles.detail}>You’ll need to sign in again to access your account.</Text>
          <Button label="Confirm sign out" onPress={() => void signOut()} />
          <Button label="Cancel" variant="ghost" onPress={() => setConfirmSignOut(false)} />
        </View> : <Row title="Sign out" onPress={() => setConfirmSignOut(true)} />}
      </Section>
    </ScrollView>
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.paper },
  navigation: { flexDirection: 'row', alignItems: 'center', minHeight: 52, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  back: { minHeight: 48, justifyContent: 'center', paddingHorizontal: 16 },
  title: { flex: 1, color: colors.ink, fontSize: 17, fontWeight: '800', paddingRight: 16 },
  content: { width: '100%', maxWidth: 620, alignSelf: 'center', paddingHorizontal: 20, paddingBottom: 28 },
  section: { paddingVertical: 18, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border, gap: 5 },
  heading: { color: colors.ink, fontSize: 19, fontWeight: '800', marginBottom: 4 },
  row: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 },
  rowCopy: { flex: 1, gap: 3 },
  label: { color: colors.ink, fontSize: 15, fontWeight: '700' },
  detail: { color: colors.inkMuted, fontSize: 14, lineHeight: 21 },
  chevron: { color: colors.evergreen, fontSize: 16, fontWeight: '700' },
  pressed: { opacity: 0.65 },
  document: { color: colors.ink, fontSize: 14, lineHeight: 22, paddingVertical: 10 },
  help: { gap: 8, backgroundColor: colors.mint, borderRadius: radius.small, padding: 12 },
});
