import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { useAuth } from '../auth/AuthContext';
import { AuthShell } from '../components/AuthShell';
import { Button } from '../components/Button';
import { Notice } from '../components/Notice';
import { ProfilePhoto } from '../components/ProfilePhoto';
import { changeProfileRole, getHeldRoles, getMyProfile, type ParticipantProfile } from '../services/profileApi';
import { colors, radius } from '../theme';

function readableCode(code: string) {
  return code.split('_').map((part) => part.length <= 3 ? part.toUpperCase() : part[0].toUpperCase() + part.slice(1)).join(' ');
}
const participantRoles = ['founder', 'investor', 'professional'] as const;
const roleLabel = (role: ParticipantProfile['roleCode']) => role === 'professional' ? 'Skilled Professional' : readableCode(role);

export default function ProfileScreen() {
  const { account, authenticatedFetch, syncParticipantRoles } = useAuth();
  const [profile, setProfile] = useState<ParticipantProfile>();
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [roles, setRoles] = useState<ParticipantProfile['roleCode'][]>();
  const [rolesUnavailable, setRolesUnavailable] = useState(false);
  const [canManage, setCanManage] = useState(false);
  const [changingRole, setChangingRole] = useState(false);
  const [roleError, setRoleError] = useState('');
  const [reload, setReload] = useState(0);
  const [focused, setFocused] = useState(false);
  const accountId = account?.accountId;
  useFocusEffect(useCallback(() => {
    setFocused(true);
    setRoles(undefined);
    setRolesUnavailable(false);
    setLoading(true);
    setError('');
    setProfile(undefined);
    return () => setFocused(false);
  }, []));
  useEffect(() => {
    if (!focused) return;
    let active = true;
    void getHeldRoles(authenticatedFetch).then(({ roles: held, canManage: enabled }) => {
      if (!active) return;
      setRolesUnavailable(false);
      setRoles(held);
      setCanManage(enabled);
      if (accountId) syncParticipantRoles(accountId, held);
    })
      .catch(() => { if (active) setRolesUnavailable(true); });
    return () => { active = false; };
  }, [accountId, authenticatedFetch, focused, reload, syncParticipantRoles]);
  useEffect(() => {
    if (!focused) return;
    let active = true;
    void getMyProfile(authenticatedFetch).then((value) => {
      if (active) { setProfile(value); setError(''); }
    })
      .catch((e) => active && setError(e.message)).finally(() => active && setLoading(false));
    return () => { active = false; };
  }, [authenticatedFetch, focused, reload]);

  async function manageRole(role: ParticipantProfile['roleCode'], enroll: boolean) {
    if (changingRole || !canManage) return;
    setChangingRole(true);
    setRoleError('');
    try {
      await changeProfileRole(authenticatedFetch, role, enroll);
      setLoading(true);
      setError('');
      setProfile(undefined);
      setRoles(undefined);
      setRolesUnavailable(false);
      setReload((value) => value + 1);
    } catch (issue) {
      setRoleError(issue instanceof Error ? issue.message : 'Could not update your role.');
    } finally { setChangingRole(false); }
  }
  const fields = profile?.profileFields;
  const completion = profile?.completeness;
  return <AuthShell compact eyebrow="Participant profile" title="My profile" subtitle="Your role-specific information is isolated to your authenticated participant account.">
    <View style={styles.card}>
      <Text style={styles.section}>Enrolled roles</Text>
      {roles?.map((role) => canManage && profile?.roleCode !== role
        ? <Button key={role} label={`Switch to ${roleLabel(role)}`} disabled={changingRole || loading}
            onPress={() => void manageRole(role, false)} variant="secondary" />
        : <Text style={styles.detail} key={role}>{roleLabel(role)}{profile?.roleCode === role ? ' · Active' : ''}</Text>)}
      {rolesUnavailable ? <Text style={styles.detail}>Enrolled roles unavailable.</Text> : null}
      {roles?.length === 0 ? <Text style={styles.detail}>No enrolled participant roles.</Text> : null}
      {!roles && !rolesUnavailable ? <ActivityIndicator color={colors.evergreen} /> : null}
      {canManage && roles ? participantRoles.filter((role) => !roles.includes(role)).map((role) => (
        <Button key={role} label={`Enroll as ${roleLabel(role)}`} disabled={changingRole || loading}
          onPress={() => void manageRole(role, true)} variant="ghost" />
      )) : null}
      {roleError ? <Notice tone="error" title="Role update failed" message={roleError} /> : null}
    </View>
    {loading ? <ActivityIndicator color={colors.evergreen} /> : null}
    {error ? <Notice tone="error" title="Profile unavailable" message={error} /> : null}
    {!loading && !error && profile ? <>
      <ProfilePhoto />
      <View style={styles.card}>
        <Text style={styles.role}>{profile.roleCode.toUpperCase()}</Text>
        <Text style={styles.name}>{fields?.displayName || 'Display name not set'}</Text>
        <Text style={styles.bio}>{fields?.bio || 'No bio added yet.'}</Text>
        <View style={styles.divider} />
        <Text style={styles.detail}>Account: {account?.email}</Text>
        <Text style={styles.detail}>Status: {account?.status || 'Unknown'}</Text>
        <Text style={styles.detail}>Email: {account?.emailVerified ? 'Verified' : 'Not verified'}</Text>
        {(account?.verificationTier ?? 0) > 0 ? <Text style={styles.verification}>Identity verification tier {account?.verificationTier}</Text> : null}
      </View>
      {completion?.calculationStatus === 'demo' ? <View style={styles.card}>
        <Text style={styles.section}>Demo profile completion · {completion.percentage}%</Text>
        <View accessible accessibilityRole="progressbar" accessibilityLabel="Demo profile completion"
          accessibilityValue={{ min: 0, max: 100, now: completion.percentage }}
          style={{ height: 8, backgroundColor: colors.border, borderRadius: 4 }}>
          <View style={{ height: 8, backgroundColor: colors.evergreen, borderRadius: 4, width: `${completion.percentage}%` }} />
        </View>
        {completion.missing.map((item) => <Text key={item} style={styles.detail}>• {item}</Text>)}
        {completion.missing.length ? <Button label="Complete missing details" variant="secondary" onPress={() => router.push('/edit-profile')} /> : null}
      </View> : <Notice tone="demo" title="Completion unavailable" message="Profile completion is available when the local demo checklist is enabled." />}
      {profile.roleCode === 'investor' ? <View style={styles.card}><Text style={styles.section}>Investment preferences</Text><Text style={styles.detail}>Investor type: {fields?.investorType || 'Not set'}</Text><Text style={styles.detail}>Available: BDT {fields?.availableAmount || '—'}</Text><Text style={styles.detail}>Range: BDT {fields?.minAmount || '—'} to {fields?.maxAmount || '—'}</Text><Text style={styles.detail}>Location: {fields?.locationPreference || 'Not set'}</Text><Text style={styles.detail}>Involvement: {fields?.involvementLevel || 'Not set'}</Text></View> : null}
      {profile.roleCode === 'professional' ? <View style={styles.card}><Text style={styles.section}>Availability and compensation</Text><Text style={styles.detail}>Availability: {fields?.availabilityHoursPerWeek ?? '—'} hours/week</Text><Text style={styles.detail}>Available from: {fields?.availableFrom || 'Not set'}</Text><Text style={styles.detail}>Compensation: {fields?.compensationType || 'Not set'}</Text><Text style={styles.detail}>BDT range: {fields?.compensationMin || '—'} to {fields?.compensationMax || '—'}</Text><Text style={styles.detail}>Equity: {fields?.equityPct ? `${fields.equityPct}%` : 'Not set'}</Text></View> : null}
      {profile.roleCode !== 'investor' ? <View style={styles.card}><Text style={styles.section}>{profile.roleCode === 'founder' ? 'Prior experience' : 'Experience'}</Text>{fields?.experiences?.length ? fields.experiences.map((experience, index) => <View key={`${experience.roleTitle}-${index}`} style={styles.experience}><Text style={styles.experienceTitle}>{experience.roleTitle}</Text>{experience.organisation ? <Text style={styles.detail}>{experience.organisation}</Text> : null}<Text style={styles.detail}>{experience.durationMonths ?? '—'} months</Text></View>) : <Text style={styles.bio}>No experience added yet.</Text>}</View> : null}
      {profile.roleCode === 'investor' && fields?.industries !== undefined ? <View style={styles.card}>
        <Text style={styles.section}>Catalog preferences</Text>
        <Text style={styles.detail}>Industries: {fields.industries.map(readableCode).join(', ') || 'Not set'}</Text>
        <Text style={styles.detail}>Business stage: {fields.stagePreference ? readableCode(fields.stagePreference) : 'Not set'}</Text>
        <Text style={styles.detail}>Risk: {fields.riskPreference ? readableCode(fields.riskPreference) : 'Not set'}</Text>
      </View> : null}
      {profile.roleCode === 'professional' && fields?.skills !== undefined ? <View style={styles.card}>
        <Text style={styles.section}>Professional skills</Text>
        {fields.skills.length ? fields.skills.map(({ code, proficiency }) => (
          <Text key={code} style={styles.detail}>{readableCode(code)} · {readableCode(proficiency)}</Text>
        )) : <Text style={styles.detail}>No skills selected.</Text>}
      </View> : null}
      <Button label="Edit profile" disabled={changingRole} onPress={() => router.push('/edit-profile')} />
    </> : null}
    <Button label="Back to home" onPress={() => router.replace('/home')} variant="ghost" />
  </AuthShell>;
}
const styles = StyleSheet.create({ card: { backgroundColor: colors.paper, borderColor: colors.border, borderRadius: radius.medium, borderWidth: 1, gap: 8, marginBottom: 16, padding: 18 }, role: { color: colors.gold, fontSize: 12, fontWeight: '900', letterSpacing: 1 }, name: { color: colors.ink, fontSize: 22, fontWeight: '800' }, bio: { color: colors.inkMuted, fontSize: 14, lineHeight: 21 }, detail: { color: colors.ink, fontSize: 14, lineHeight: 21 }, divider: { backgroundColor: colors.border, height: 1, marginVertical: 4 }, verification: { color: colors.evergreen, fontSize: 14, fontWeight: '800' }, section: { color: colors.ink, fontSize: 17, fontWeight: '800', marginBottom: 4 }, experience: { borderTopColor: colors.border, borderTopWidth: 1, gap: 3, paddingTop: 10 }, experienceTitle: { color: colors.ink, fontSize: 15, fontWeight: '700' } });
