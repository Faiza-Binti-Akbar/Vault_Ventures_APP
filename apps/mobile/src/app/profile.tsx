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

const participantRoles = ['founder', 'investor', 'professional'] as const;
const roleLabel = (role: ParticipantProfile['roleCode']) => role === 'professional'
  ? 'Skilled Professional'
  : role === 'founder' ? 'Founder' : 'Investor';
const readableCode = (code: string) => code.split('_')
  .map((part) => part.length <= 3 ? part.toUpperCase() : part[0].toUpperCase() + part.slice(1))
  .join(' ');
const formatMoney = (value?: string | null) => value
  ? `৳${Number(value).toLocaleString('en-BD', { maximumFractionDigits: 2 })}`
  : 'Not set';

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
    setCanManage(false);
    setLoading(true);
    setError('');
    setProfile(undefined);
    setRoleError('');
    if (!accountId) {
      setError('Sign in to view your profile.');
      setLoading(false);
    }
    return () => setFocused(false);
  }, [accountId]));

  useEffect(() => {
    if (!focused) return;
    let active = true;
    void getHeldRoles(authenticatedFetch).then(({ roles: held, canManage: enabled }) => {
      if (!active) return;
      setRolesUnavailable(false);
      setRoles(held);
      setCanManage(enabled);
      if (accountId) syncParticipantRoles(accountId, held);
    }).catch(() => {
      if (active) setRolesUnavailable(true);
    });
    return () => { active = false; };
  }, [accountId, authenticatedFetch, focused, reload, syncParticipantRoles]);

  useEffect(() => {
    if (!focused || !accountId) return;
    let active = true;
    void getMyProfile(authenticatedFetch).then((value) => {
      if (active) { setProfile(value); setError(''); }
    }).catch((issue) => {
      if (active) setError(issue instanceof Error ? issue.message : 'Your profile could not be loaded.');
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [accountId, authenticatedFetch, focused, reload]);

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
      setRoleError(issue instanceof Error ? issue.message : 'Your role could not be updated.');
    } finally {
      setChangingRole(false);
    }
  }

  const fields = profile?.profileFields;
  const completion = profile?.completeness;
  return <AuthShell compact eyebrow="Your account" title="My profile" subtitle="A clear snapshot of your background, interests and experience.">
    {loading ? <ActivityIndicator accessibilityLabel="Loading profile" color={colors.evergreen} /> : null}
    {error ? <Notice tone="error" title="Profile unavailable" message={error} /> : null}
    {!loading && error ? <Button label="Try again" variant="secondary" onPress={() => {
      setLoading(true);
      setReload((value) => value + 1);
    }} /> : null}

    {!loading && !error && profile ? <>
      <View style={[styles.card, styles.headerCard]}>
        <View style={styles.header}>
          <ProfilePhoto key={accountId ?? 'no-account'} compact />
          <View style={styles.headerDetails}>
            <Text style={styles.role}>{roleLabel(profile.roleCode)}</Text>
            <Text style={styles.name}>{fields?.displayName || 'Add your display name'}</Text>
            <Text style={styles.bio}>{fields?.bio || 'Add a short introduction to your profile.'}</Text>
          </View>
        </View>
        <View style={styles.divider} />
        <Text style={styles.detail}>Account status: {account?.status || 'Unknown'}</Text>
        <Text style={styles.detail}>Email: {account?.emailVerified ? 'Verified' : 'Not verified'}</Text>
        {(account?.verificationTier ?? 0) > 0
          ? <Text style={styles.verification}>Identity verification · Tier {account?.verificationTier}</Text>
          : null}
      </View>

      <View style={styles.card}>
        {completion?.calculationStatus === 'demo' ? <>
          {completion.percentage < 20
            ? <Text style={styles.section}>Start with these details</Text>
            : <>
              <Text style={styles.section}>Profile progress · {completion.percentage}%</Text>
              <View style={styles.progressTrack} accessible accessibilityRole="progressbar"
                accessibilityLabel="Profile completion"
                accessibilityValue={{ min: 0, max: 100, now: completion.percentage }}>
                <View style={[styles.progressFill, { width: `${completion.percentage}%` }]} />
              </View>
            </>}
          {completion.missing.length
            ? completion.missing.map((item) => <Text key={item} style={styles.detail}>• {item}</Text>)
            : <Text style={styles.detail}>Your profile has all the details in this checklist.</Text>}
        </> : <Text style={styles.detail}>Profile progress is not available right now.</Text>}
        {completion?.calculationStatus === 'demo' && completion.missing.length
          ? <Button label="Complete your profile" variant="secondary" onPress={() => router.push('/edit-profile')} /> : null}
      </View>

      <View style={styles.card}>
        <Text style={styles.section}>Your roles</Text>
        {roles?.length ? roles.map((role) => (
          <View key={role} style={styles.roleRow}>
            <Text style={styles.detail}>{roleLabel(role)}{profile.roleCode === role ? ' · Active' : ''}</Text>
            {canManage && profile.roleCode !== role ? <Button label={`Switch to ${roleLabel(role)}`}
              disabled={changingRole || loading} onPress={() => void manageRole(role, false)} variant="secondary" /> : null}
          </View>
        )) : null}
        {rolesUnavailable ? <>
          <Text style={styles.detail}>Your enrolled roles could not be loaded.</Text>
          <Button label="Try loading roles again" variant="ghost" onPress={() => setReload((value) => value + 1)} />
        </> : null}
        {roles?.length === 0 ? <Text style={styles.detail}>No participant roles are enrolled.</Text> : null}
        {!roles && !rolesUnavailable ? <ActivityIndicator accessibilityLabel="Loading roles" color={colors.evergreen} /> : null}
        {roles && !canManage ? <Text style={styles.detail}>Role switching and enrolment are not available right now.</Text> : null}
        {canManage && roles ? participantRoles.filter((role) => !roles.includes(role)).map((role) => (
          <Button key={role} label={`Add ${roleLabel(role)} role`} disabled={changingRole || loading}
            onPress={() => void manageRole(role, true)} variant="ghost" />
        )) : null}
        {roleError ? <Notice tone="error" title="Role update failed" message={roleError} /> : null}
      </View>

      <View style={styles.card}>
        <Text style={styles.section}>About you</Text>
        <Text style={styles.bio}>{fields?.bio || 'No introduction added yet.'}</Text>
        {fields?.phone ? <Text style={styles.detail}>Phone: {fields.phone}</Text> : null}
        {fields?.location ? <Text style={styles.detail}>Location: {fields.location}</Text> : null}
        {fields?.occupation ? <Text style={styles.detail}>Current occupation: {fields.occupation}</Text> : null}
        {fields?.signupIndustry ? <Text style={styles.detail}>Industry: {fields.signupIndustry}</Text> : null}
        {fields?.relevantExperience ? <Text style={styles.detail}>Relevant experience: {fields.relevantExperience}</Text> : null}
        {fields?.professionalTitle ? <Text style={styles.detail}>Professional title: {fields.professionalTitle}</Text> : null}
        {fields?.experienceLevel ? <Text style={styles.detail}>Experience level: {readableCode(fields.experienceLevel)}</Text> : null}
        {fields?.primarySkills?.length ? <Text style={styles.detail}>Primary skills: {fields.primarySkills.join(', ')}</Text> : null}
      </View>

      {profile.roleCode === 'investor' ? <>
        <View style={styles.card}>
          <Text style={styles.section}>Investor preferences</Text>
          <Text style={styles.detail}>Investor category: {fields?.investorType === 'large' ? 'Large' : fields?.investorType === 'small_micro' ? 'Small / Micro' : 'Not set'}</Text>
          <Text style={styles.detail}>Available amount: {formatMoney(fields?.availableAmount)}</Text>
          <Text style={styles.detail}>Preferred range: {formatMoney(fields?.minAmount)} – {formatMoney(fields?.maxAmount)}</Text>
          <Text style={styles.detail}>Location: {fields?.locationPreference || 'Not set'}</Text>
          <Text style={styles.detail}>Involvement: {fields?.involvementLevel || 'Not set'}</Text>
        </View>
        <View style={styles.card}>
          <Text style={styles.section}>Focus areas</Text>
          <Text style={styles.detail}>Industries: {fields?.industries?.length ? fields.industries.map(readableCode).join(', ') : 'Not set'}</Text>
          <Text style={styles.detail}>Business stage: {fields?.stagePreference ? readableCode(fields.stagePreference) : 'No preference set'}</Text>
          <Text style={styles.detail}>Risk preference: {fields?.riskPreference ? readableCode(fields.riskPreference) : 'No preference set'}</Text>
        </View>
      </> : null}

      {profile.roleCode === 'professional' ? <>
        <View style={styles.card}>
          <Text style={styles.section}>Availability and compensation</Text>
          <Text style={styles.detail}>Availability: {fields?.availabilityHoursPerWeek ?? 'Not set'}{fields?.availabilityHoursPerWeek != null ? ' hours per week' : ''}</Text>
          <Text style={styles.detail}>Available from: {fields?.availableFrom || 'Not set'}</Text>
          <Text style={styles.detail}>Compensation: {fields?.compensationType ? readableCode(fields.compensationType) : 'Not set'}</Text>
          <Text style={styles.detail}>Compensation range: {formatMoney(fields?.compensationMin)} – {formatMoney(fields?.compensationMax)}</Text>
          <Text style={styles.detail}>Equity: {fields?.equityPct ? `${fields.equityPct}%` : 'Not set'}</Text>
        </View>
        <View style={styles.card}>
          <Text style={styles.section}>Professional skills</Text>
          {fields?.skills?.length ? fields.skills.map(({ code, proficiency }) => (
            <Text key={code} style={styles.detail}>{readableCode(code)} · {readableCode(proficiency)}</Text>
          )) : <Text style={styles.detail}>No skills added yet.</Text>}
        </View>
      </> : null}

      {profile.roleCode !== 'investor' ? <View style={styles.card}>
        <Text style={styles.section}>{profile.roleCode === 'founder' ? 'Prior experience' : 'Experience'}</Text>
        {fields?.experiences?.length ? fields.experiences.map((experience, index) => (
          <View key={`${experience.roleTitle}-${index}`} style={styles.experience}>
            <Text style={styles.experienceTitle}>{experience.roleTitle}</Text>
            {'organisation' in experience && experience.organisation
              ? <Text style={styles.detail}>{experience.organisation}</Text> : null}
            {experience.durationMonths != null
              ? <Text style={styles.detail}>{experience.durationMonths} months</Text> : null}
            {profile.roleCode === 'founder'
              ? <Text style={styles.detail}>Industry: {experience.industryCode ? readableCode(experience.industryCode) : 'Not set'}</Text> : null}
          </View>
        )) : <Text style={styles.detail}>No experience added yet.</Text>}
      </View> : null}

      <Button label="Edit profile" disabled={changingRole} onPress={() => router.push('/edit-profile')} />
    </> : null}
    <Button label="Back to home" onPress={() => router.replace('/home')} variant="ghost" />
  </AuthShell>;
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.paper, borderColor: colors.border, borderRadius: radius.medium, borderWidth: 1, gap: 10, marginBottom: 16, padding: 18 },
  headerCard: { padding: 16 },
  header: { alignItems: 'center', flexDirection: 'row', gap: 14 },
  headerDetails: { flex: 1, gap: 5 },
  role: { color: colors.gold, fontSize: 12, fontWeight: '900', letterSpacing: 0.7 },
  name: { color: colors.ink, fontSize: 22, fontWeight: '800' },
  bio: { color: colors.inkMuted, fontSize: 14, lineHeight: 21 },
  detail: { color: colors.ink, fontSize: 14, lineHeight: 21 },
  divider: { backgroundColor: colors.border, height: 1, marginVertical: 3 },
  verification: { color: colors.evergreen, fontSize: 14, fontWeight: '800' },
  section: { color: colors.ink, fontSize: 17, fontWeight: '800' },
  progressTrack: { backgroundColor: colors.border, borderRadius: 5, height: 10, overflow: 'hidden' },
  progressFill: { backgroundColor: colors.evergreen, borderRadius: 5, height: 10 },
  roleRow: { borderTopColor: colors.border, borderTopWidth: 1, gap: 8, paddingTop: 10 },
  experience: { borderTopColor: colors.border, borderTopWidth: 1, gap: 4, paddingTop: 10 },
  experienceTitle: { color: colors.ink, fontSize: 15, fontWeight: '700' },
});
