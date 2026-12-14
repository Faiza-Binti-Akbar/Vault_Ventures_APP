import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAuth } from '../auth/AuthContext';
import { Button } from '../components/Button';
import { Notice } from '../components/Notice';
import { ProfilePhoto } from '../components/ProfilePhoto';
import { getHeldRoles, getMyProfile, type ParticipantProfile } from '../services/profileApi';
import { useWorkspace } from '../workspace/WorkspaceContext';
import { colors, radius } from '../theme';

const participantRoles = ['founder', 'investor', 'professional'] as const;
const roleLabel = (role: ParticipantProfile['roleCode']) => role === 'professional' ? 'Skilled Professional' : role === 'founder' ? 'Founder' : 'Investor';
const roleSummary = {
  founder: 'Build your founder profile and describe your background.',
  investor: 'Set your investment budget and preferences.',
  professional: 'Share your skills, availability and work.',
};
const readable = (code: string) => code.split('_').map((part) => part.length <= 3 ? part.toUpperCase() : part[0].toUpperCase() + part.slice(1)).join(' ');
const money = (value?: string | null) => value ? `BDT ${Number(value).toLocaleString('en-BD', { maximumFractionDigits: 2 })}` : 'Not set';

function Action({ label, primary, expanded, disabled, onPress }: { label: string; primary?: boolean; expanded?: boolean; disabled?: boolean; onPress(): void }) {
  return <Pressable accessibilityRole="button" accessibilityState={{ expanded, disabled }} disabled={disabled} onPress={onPress} style={({ pressed }) => [styles.action, primary && styles.primaryAction, disabled && styles.pressed, pressed && styles.pressed]}>
    <Text style={[styles.actionLabel, primary && styles.primaryLabel]}>{label}</Text>
  </Pressable>;
}
function Section({ title, children }: { title: string; children: ReactNode }) {
  return <View style={styles.section}><Text accessibilityRole="header" style={styles.sectionTitle}>{title}</Text>{children}</View>;
}
function Detail({ label, value }: { label: string; value?: string | number | null }) {
  if (value === undefined || value === null || value === '') return null;
  return <View style={styles.detail}><Text style={styles.detailLabel}>{label}</Text><Text style={styles.detailValue}>{value}</Text></View>;
}

export default function ProfileScreen() {
  const { manage } = useLocalSearchParams<{ manage?: string }>();
  const { change } = useWorkspace();
  const { account, authenticatedFetch, syncParticipantRoles } = useAuth();
  const [profile, setProfile] = useState<ParticipantProfile>();
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [roles, setRoles] = useState<ParticipantProfile['roleCode'][] | undefined>();
  const [rolesUnavailable, setRolesUnavailable] = useState(false);
  const [canManage, setCanManage] = useState(false);
  const [changingRole, setChangingRole] = useState(false);
  const roleRequest = useRef<Promise<void> | null>(null);
  const focusScope = useRef(0);
  const [enrollmentChoice, setEnrollmentChoice] = useState<ParticipantProfile['roleCode']>();
  const [roleFeedback, setRoleFeedback] = useState('');
  const [roleError, setRoleError] = useState('');
  const [reload, setReload] = useState(0);
  const [focused, setFocused] = useState(false);
  const [showRoles, setShowRoles] = useState(manage === 'roles');
  const [projectLinkError, setProjectLinkError] = useState(false);
  const accountId = account?.accountId;

  useFocusEffect(useCallback(() => {
    focusScope.current += 1;
    setReload((value) => value + 1);
    setFocused(true); setRoles(undefined); setRolesUnavailable(false); setCanManage(false);
    setLoading(true); setError(''); setProfile(undefined); setRoleError('');
    setChangingRole(false); setEnrollmentChoice(undefined); setRoleFeedback('');
    setProjectLinkError(false);
    if (!accountId) { setError('Sign in to view your profile.'); setLoading(false); }
    return () => { focusScope.current += 1; setFocused(false); };
  }, [accountId]));

  useEffect(() => {
    if (!focused) return;
    let active = true;
    void (async () => {
      await roleRequest.current?.catch(() => undefined);
      if (!active) return;
      try {
        const { roles: held, canManage: enabled } = await getHeldRoles(authenticatedFetch);
        if (!active) return;
        setRolesUnavailable(false); setRoles(held); setCanManage(enabled);
        if (accountId) syncParticipantRoles(accountId, held);
      } catch { if (active) setRolesUnavailable(true); }
    })();
    return () => { active = false; };
  }, [accountId, authenticatedFetch, focused, reload, syncParticipantRoles]);

  useEffect(() => {
    if (!focused || !accountId) return;
    let active = true;
    void (async () => {
      await roleRequest.current?.catch(() => undefined);
      if (!active) return;
      try {
        const value = await getMyProfile(authenticatedFetch);
        if (active) { setProfile(value); setError(''); }
      } catch (issue) {
        if (active) setError(issue instanceof Error ? issue.message : 'Your profile could not be loaded.');
      } finally { if (active) setLoading(false); }
    })();
    return () => { active = false; };
  }, [accountId, authenticatedFetch, focused, reload]);

  async function manageRole(role: ParticipantProfile['roleCode'], enroll: boolean) {
    if (roleRequest.current || !canManage || loading) return;
    const scope = focusScope.current;
    const request = change(authenticatedFetch, role, enroll);
    roleRequest.current = request;
    setChangingRole(true); setRoleError(''); setRoleFeedback('');
    try {
      await request;
      if (scope !== focusScope.current) return;
      setEnrollmentChoice(undefined);
      setRoleFeedback(enroll ? `${roleLabel(role)} added. Switch to this role to fill in its profile.` : `Now active as ${roleLabel(role)}.`);
      setLoading(true); setProfile(undefined); setRoles(undefined); setRolesUnavailable(false); setReload((value) => value + 1);
    } catch (issue) {
      if (scope === focusScope.current) setRoleError(issue instanceof Error ? issue.message : 'Your role could not be updated.');
    } finally {
      if (roleRequest.current === request) roleRequest.current = null;
      if (scope === focusScope.current) setChangingRole(false);
    }
  }

  const fields = profile?.profileFields;
  const completion = profile?.completeness;
  const headline = fields?.headline ?? (profile?.roleCode === 'founder' ? fields?.occupation
    : profile?.roleCode === 'professional' ? fields?.professionalTitle
      : fields?.investorType === 'large' ? 'Large investor'
        : fields?.investorType === 'small_micro' ? 'Small / Micro investor' : undefined);
  const primarySkillCodes = fields?.primarySkillCodes ?? [];
  const skillCodes = [...new Set([...primarySkillCodes, ...(fields?.skills ?? []).map(({ code }) => code)])];
  const heldRoles = profile
    ? [...new Set([profile.roleCode, ...(roles ?? account?.roles ?? [])])]
    : [];
  const editMedia = (media: 'photo' | 'cover') => router.push({ pathname: '/edit-profile', params: { media } });

  return <SafeAreaView style={styles.page}>
    <View style={styles.navigation}>
      <Pressable accessibilityRole="button" accessibilityLabel="Back to home" onPress={() => router.replace('/home')} style={styles.navBack}>
        <Text style={styles.backText}>‹  Home</Text>
      </Pressable>
      <Text accessibilityRole="header" style={styles.navTitle}>Profile</Text>
      <Pressable accessibilityRole="button" accessibilityLabel="Account settings"
        onPress={() => router.push('/settings')} style={styles.navBack}>
        <Text style={styles.backText}>Settings</Text>
      </Pressable>
    </View>
    <ScrollView contentContainerStyle={styles.content}>
    {loading ? <View style={styles.loading}><ActivityIndicator accessibilityLabel="Loading profile" color={colors.evergreen} /></View> : null}
    {error ? <Notice tone="error" title="Profile unavailable" message={error} /> : null}
    {!loading && error ? <>
      <Button label="Try again" variant="secondary" disabled={changingRole} onPress={() => { setLoading(true); setReload((value) => value + 1); }} />
      {canManage && roles && roles.length > 1 ? <Section title="Choose an active role">
        {roles.map((role) => <Button key={role} label={roleLabel(role)} variant="ghost" disabled={changingRole} onPress={() => {
          setShowRoles(true);
          void manageRole(role, false);
        }} />)}
        {roleError ? <Notice tone="error" title="Role switch failed" message={roleError} /> : null}
      </Section> : null}
    </> : null}

    {!loading && !error && profile ? <>
      <View style={styles.hero}>
        <View>
          <ProfilePhoto key={`cover-${accountId}`} kind="cover" profileHeader />
          <Pressable accessibilityRole="button" onPress={() => editMedia('cover')} style={styles.coverEdit}>
            <Text style={styles.editMediaText}>Edit cover</Text>
          </Pressable>
        </View>
        <View style={styles.mediaRow}>
          <View style={styles.avatar}><ProfilePhoto key={accountId ?? 'no-account'} compact profileHeader displayName={fields?.displayName} /></View>
          <Pressable accessibilityRole="button" onPress={() => editMedia('photo')} style={styles.photoEdit}>
            <Text style={styles.backText}>Edit photo</Text>
          </Pressable>
        </View>
        <View style={styles.identity}>
          <Text accessibilityRole="header" style={styles.name}>{fields?.displayName || 'Add your display name'}</Text>
          {headline ? <Text style={styles.headline}>{headline}</Text> : null}
          {fields?.location ? <Text style={styles.location}>{fields.location}</Text> : null}
          <View style={styles.badges}>{heldRoles.map((role) => <Text key={role} style={[styles.badge, role === profile.roleCode && styles.activeBadge]}>{roleLabel(role)}{role === profile.roleCode ? ' · Active' : ''}</Text>)}</View>
        </View>
      </View>

      <View style={styles.actions}>
        <Action label="Edit profile" primary disabled={changingRole} onPress={() => router.push('/edit-profile')} />
        <Action label={showRoles ? 'Hide roles' : 'Manage roles'} expanded={showRoles} disabled={changingRole} onPress={() => setShowRoles((value) => !value)} />
        {profile.roleCode !== 'founder' ? <Action label="Profile discoverability & privacy" disabled={changingRole} onPress={() => router.push('/discoverability')} /> : null}
        <Action label="Saved opportunities" disabled={changingRole} onPress={() => router.push('/saved-items')} />
      </View>

      {showRoles ? <Section title="Roles">
        <Text style={styles.muted}>Your roles share one account. Each has its own profile details.</Text>
        {roleFeedback ? <Text style={styles.backText} accessibilityLiveRegion="polite">{roleFeedback}</Text> : null}
        {changingRole ? <ActivityIndicator accessibilityLabel="Updating roles" color={colors.evergreen} /> : null}
        {roles?.map((role) => <View key={role} style={styles.roleRow}>
          <View style={styles.roleCopy}><Text style={styles.roleName}>{roleLabel(role)}</Text><Text style={styles.muted}>{profile.roleCode === role ? 'Currently active' : 'Enrolled'}</Text></View>
          {canManage && profile.roleCode !== role ? <Pressable accessibilityRole="button" accessibilityLabel={`Switch to ${roleLabel(role)}`} accessibilityState={{ disabled: changingRole }} disabled={changingRole} onPress={() => void manageRole(role, false)} style={styles.inlineButton}><Text style={styles.inlineButtonText}>Switch</Text></Pressable> : null}
        </View>)}
        {rolesUnavailable ? <><Text style={styles.muted}>Your enrolled roles could not be loaded.</Text><Button label="Try loading roles again" variant="ghost" onPress={() => setReload((value) => value + 1)} /></> : null}
        {!roles && !rolesUnavailable ? <ActivityIndicator accessibilityLabel="Loading roles" color={colors.evergreen} /> : null}
        {roles && !canManage ? <Text style={styles.muted}>Role switching and enrolment are not available right now.</Text> : null}
        {canManage && roles && !enrollmentChoice ? participantRoles.filter((role) => !roles.includes(role)).map((role) => (
          <Pressable key={role} accessibilityRole="button" disabled={changingRole} onPress={() => setEnrollmentChoice(role)} style={styles.addRole}>
            <Text style={styles.addRoleText}>Add {roleLabel(role)}</Text>
            <Text style={styles.muted}>{roleSummary[role]}</Text>
          </Pressable>
        )) : null}
        {roleFeedback.startsWith('Now active') ? <Button label="Edit active role details" variant="ghost" disabled={changingRole}
          onPress={() => router.push({ pathname: '/edit-profile', params: { section: profile.roleCode } })} /> : null}
        {enrollmentChoice ? <View style={styles.roleConfirmation}>
          <Text style={styles.roleName}>Add {roleLabel(enrollmentChoice)}?</Text>
          <Text style={styles.muted}>{roleSummary[enrollmentChoice]} Your current role will stay active.</Text>
          <Button label="Confirm role enrollment" loading={changingRole} onPress={() => void manageRole(enrollmentChoice, true)} />
          <Button label="Cancel" variant="ghost" disabled={changingRole} onPress={() => setEnrollmentChoice(undefined)} />
        </View> : null}
        {roleError ? <>
          <Notice tone="error" title="Role update failed" message={roleError} />
          <Button label="Refresh role status" variant="ghost" onPress={() => {
            setLoading(true); setProfile(undefined); setRoles(undefined); setRoleError(''); setEnrollmentChoice(undefined);
            setReload((value) => value + 1);
          }} />
        </> : null}
      </Section> : null}

      <View style={styles.trust}>
        <Text style={styles.muted}>Identity tier {account?.verificationTier ?? 0}</Text>
        <Pressable accessibilityRole="button" style={styles.photoEdit} onPress={() => router.push('/identity-verification')}>
          <Text style={styles.backText}>Verification status ›</Text>
        </Pressable>
      </View>
      <Section title="About">
        <Text style={fields?.bio ? styles.bio : styles.empty}>{fields?.bio || 'No bio added yet.'}</Text>
        <View>
        </View>
        <Pressable accessibilityRole="button" style={styles.photoEdit} onPress={() => router.push({ pathname: '/edit-profile', params: { section: 'personal' } })}>
          <Text style={styles.backText}>Edit personal information</Text>
        </Pressable>
      </Section>
      {profile.roleCode === 'founder' ? <Section title="Founder background">
        {fields?.signupIndustry ? <Detail label="Primary industry" value={fields.signupIndustry} /> : null}
        <Text style={fields?.relevantExperience ? styles.bio : styles.empty}>
          {fields?.relevantExperience || 'No founder experience summary added yet.'}
        </Text>
        <Pressable accessibilityRole="button" style={styles.photoEdit} onPress={() => router.push({ pathname: '/edit-profile', params: { section: 'founder' } })}>
          <Text style={styles.backText}>Edit founder background</Text>
        </Pressable>
      </Section> : null}
      <Section title="Account contact">
        <View style={styles.contact}>
          <Detail label="Email" value={account?.email || 'Unavailable'} />
          {account?.email ? <Text style={styles.muted}>{account.emailVerified ? 'Email verified' : 'Email not verified'}</Text> : null}
        </View>
        <View style={styles.contact}>
          <Detail label="Phone" value={fields?.phone || 'Not provided'} />
          {fields?.phone ? <Text style={styles.muted}>
            {fields.phoneVerified === undefined ? 'Phone verification status unavailable' : fields.phoneVerified ? 'Phone verified' : 'Phone not verified'}
          </Text> : null}
        </View>
      </Section>
      {completion?.calculationStatus === 'demo' ? <Section title={`Profile completion · ${completion.percentage}%`}>
        <Text style={styles.muted}>Demo checklist based on saved profile details.</Text>
        <View style={styles.progressTrack} accessible accessibilityRole="progressbar" accessibilityLabel="Profile completion" accessibilityValue={{ min: 0, max: 100, now: completion.percentage }}>
          <View style={[styles.progressFill, { width: `${completion.percentage}%` }]} />
        </View>
        {completion.missing.length === 0 ? <Text style={styles.muted}>All demo checklist items are complete.</Text> : null}
        {completion.actions ? completion.actions.map(({ label, section }) => (
          <Pressable key={label} accessibilityRole="button" accessibilityState={{ disabled: changingRole }} disabled={changingRole}
            style={styles.checklistAction} onPress={() => router.push({ pathname: '/edit-profile', params: { section } })}>
            <Text style={styles.checklistLabel}>{label}</Text>
            <Text accessible={false} style={styles.backText}>›</Text>
          </Pressable>
        )) : completion.missing.length ? <>
          {completion.missing.map((item) => <Text key={item} style={styles.muted}>{item}</Text>)}
          <Button label="Edit profile details" variant="ghost" disabled={changingRole} onPress={() => router.push('/edit-profile')} />
        </> : null}
      </Section> : <Section title="Profile completion"><Text style={styles.muted}>Profile completion is currently unavailable.</Text></Section>}
      <Section title="Profile privacy">
        <Text style={styles.muted}>Your profile is private by default. Investors and Skilled Professionals can separately opt in to an approved public preview and to matching candidacy. Sensitive fields remain private.</Text>
      </Section>

      {profile.roleCode === 'investor' ? <Section title="Investment preferences">
        <View>
        <Detail label="Investor category" value={fields?.investorType === 'large' ? 'Large' : fields?.investorType === 'small_micro' ? 'Small / Micro' : 'Not set'} />
        <Detail label="Available budget" value={money(fields?.availableAmount)} />
        <Detail label="Minimum investment" value={money(fields?.minAmount)} />
        <Detail label="Maximum investment" value={money(fields?.maxAmount)} />
        </View><View>
        <Detail label="Investment location" value={fields?.locationPreference || 'No preference set'} /><Detail label="Involvement" value={fields?.involvementLevel || 'No preference set'} />
        <Detail label="Industries" value={fields?.industries?.length ? fields.industries.map(readable).join(', ') : 'Not set'} /><Detail label="Business stage" value={fields?.stagePreference ? readable(fields.stagePreference) : 'No preference set'} /><Detail label="Risk preference" value={fields?.riskPreference ? readable(fields.riskPreference) : 'No preference set'} />
        </View>
        <Pressable accessibilityRole="button" style={styles.photoEdit} onPress={() => router.push({ pathname: '/edit-profile', params: { section: 'investor' } })}>
          <Text style={styles.backText}>Edit investment preferences</Text>
        </Pressable>
      </Section> : null}

      {profile.roleCode === 'professional' ? <>
        <Section title="Professional skills">
          <Detail label="Overall experience" value={fields?.experienceLevel ? readable(fields.experienceLevel) : 'Not set'} />
          <View style={styles.tags}>{skillCodes.length ? skillCodes.map((code) => {
            const primaryIndex = primarySkillCodes.indexOf(code);
            const proficiency = fields?.skills?.find((skill) => skill.code === code)?.proficiency;
            const description = [primaryIndex >= 0 ? 'Primary skill' : '', proficiency ? readable(proficiency) : ''].filter(Boolean).join(' · ');
            return <View key={code} style={styles.skill}>
              <Text style={styles.skillName}>{fields?.primarySkills?.[primaryIndex] ?? readable(code)}</Text>
              {description ? <Text style={styles.skillLevel}>{description}</Text> : null}
            </View>;
          }) : <Text style={styles.empty}>{fields?.primarySkills?.join(', ') || 'No skills added yet.'}</Text>}</View>
          <Pressable accessibilityRole="button" style={styles.photoEdit} onPress={() => router.push({ pathname: '/edit-profile', params: { section: 'professional' } })}>
            <Text style={styles.backText}>Edit professional details</Text>
          </Pressable>
        </Section>
        <Section title="Availability & compensation"><View><Detail label="Availability" value={fields?.availabilityHoursPerWeek != null ? `${fields.availabilityHoursPerWeek} hours per week` : 'Not set'} /><Detail label="Available from" value={fields?.availableFrom || 'Not set'} /><Detail label="Compensation" value={fields?.compensationType ? readable(fields.compensationType) : 'Not set'} /><Detail label="Range" value={`${money(fields?.compensationMin)} – ${money(fields?.compensationMax)}`} /><Detail label="Equity" value={fields?.equityPct ? `${fields.equityPct}%` : 'Not set'} /></View></Section>
      </> : null}

      {profile.roleCode !== 'investor' ? <Section title={profile.roleCode === 'founder' ? 'Prior experience' : 'Experience'}>
        {fields?.experiences?.length ? fields.experiences.map((experience, index) => {
          const dates = [experience.startDate, experience.current ? 'Present' : experience.endDate].filter(Boolean).join(' – ');
          const metadata = [dates, experience.durationMonths != null ? `${experience.durationMonths} months` : '', experience.industryCode ? readable(experience.industryCode) : ''].filter(Boolean).join(' · ');
          return <View key={`${experience.roleTitle}-${index}`} style={styles.experience}>
            <View style={styles.timelineDot} />
            <View style={styles.experienceCopy}>
              <Text style={styles.experienceTitle}>{experience.roleTitle}</Text>
              {experience.organisation ? <Text style={styles.muted}>{experience.organisation}</Text> : null}
              {metadata ? <Text style={styles.muted}>{metadata}</Text> : null}
              {experience.description ? <Text style={styles.bio}>{experience.description}</Text> : null}
            </View>
          </View>;
        }) : <Text style={styles.empty}>No experience added yet.</Text>}
        <Pressable accessibilityRole="button" style={styles.photoEdit} onPress={() => router.push({ pathname: '/edit-profile', params: { section: 'experience' } })}>
          <Text style={styles.backText}>{fields?.experiences?.length ? 'Edit experience' : 'Add experience'}</Text>
        </Pressable>
      </Section> : null}
      {profile.roleCode !== 'investor' && fields?.projects ? <Section title="Professional portfolio">
        {fields.projects.length ? fields.projects.map((project, index) => <View key={`${project.title}-${index}`} style={styles.detailProject}>
          <Text style={styles.experienceTitle}>{project.title}</Text>
          <Text style={styles.muted}>{project.contribution}{project.year ? ` · ${project.year}` : ''}</Text>
          {project.description ? <Text style={styles.bio}>{project.description}</Text> : null}
          {project.skillCodes?.length ? <View style={styles.tags}>{project.skillCodes.map((code) =>
            <Text key={code} style={styles.badge}>{readable(code)}</Text>)}</View> : null}
          {project.url && /^https?:\/\/[^\s\\]+$/i.test(project.url) ? <Pressable accessibilityRole="link"
            accessibilityLabel={`Open project link for ${project.title}`} style={styles.photoEdit} onPress={() => {
              setProjectLinkError(false);
              void Linking.openURL(project.url as string).catch(() => setProjectLinkError(true));
            }}>
            <Text style={styles.backText}>Open project link ↗</Text>
          </Pressable> : null}
        </View>) : <Text style={styles.empty}>No projects added yet.</Text>}
        {projectLinkError ? <Notice tone="error" title="Project link unavailable" message="Try opening the link again." /> : null}
        <Pressable accessibilityRole="button" style={styles.photoEdit} onPress={() => router.push({ pathname: '/edit-profile', params: { section: 'projects' } })}>
          <Text style={styles.backText}>{fields.projects.length ? 'Edit projects' : 'Add a project'}</Text>
        </Pressable>
      </Section> : null}
    </> : null}
    </ScrollView>
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  loading: { minHeight: 240, alignItems: 'center', justifyContent: 'center' },
  page: { flex: 1, backgroundColor: colors.paper },
  navigation: { flexDirection: 'row', alignItems: 'center', minHeight: 48, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  navBack: { minHeight: 48, justifyContent: 'center', paddingHorizontal: 16 },
  navTitle: { color: colors.ink, fontSize: 16, fontWeight: '700' },
  content: { width: '100%', maxWidth: 680, alignSelf: 'center', paddingHorizontal: 20, paddingBottom: 24 },
  hero: { marginHorizontal: -20 },
  mediaRow: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', paddingHorizontal: 20 },
  avatar: { marginTop: -40, backgroundColor: colors.paper, borderRadius: 54, padding: 4 },
  coverEdit: { position: 'absolute', right: 12, top: 12, minHeight: 44, paddingHorizontal: 12, justifyContent: 'center', borderRadius: 8, backgroundColor: colors.evergreenDark },
  editMediaText: { color: colors.white, fontSize: 13, fontWeight: '700' },
  photoEdit: { minHeight: 44, justifyContent: 'center' },
  trust: { paddingBottom: 14, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  contact: { gap: 4 },
  detailProject: { gap: 6, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border, paddingTop: 12 },
  roleConfirmation: { gap: 8, padding: 14, backgroundColor: colors.mint, borderRadius: radius.small },
  checklistAction: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  checklistLabel: { flex: 1, color: colors.evergreen, fontSize: 14, fontWeight: '700' },
  identity: { paddingHorizontal: 20, paddingTop: 8 },
  name: { color: colors.ink, fontSize: 26, fontWeight: '800', letterSpacing: -0.5 }, headline: { color: colors.ink, fontSize: 15, fontWeight: '600', marginTop: 4 }, location: { color: colors.inkMuted, fontSize: 14, marginTop: 7 },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: 7, marginTop: 14 }, badge: { backgroundColor: colors.cream, borderRadius: radius.pill, color: colors.ink, fontSize: 12, fontWeight: '700', paddingHorizontal: 10, paddingVertical: 6 }, activeBadge: { backgroundColor: colors.evergreen, color: colors.white },
  actions: { flexDirection: 'row', gap: 8, marginVertical: 14 },
  action: { alignItems: 'center', backgroundColor: colors.mint, borderRadius: 8, flex: 1, justifyContent: 'center', minHeight: 48, padding: 8 },
  primaryAction: { backgroundColor: colors.evergreen },
  actionLabel: { color: colors.evergreen, fontSize: 14, fontWeight: '700', textAlign: 'center' },
  primaryLabel: { color: colors.white },
  pressed: { opacity: 0.75 },
  progressTrack: { backgroundColor: colors.mint, borderRadius: 4, height: 4, overflow: 'hidden' },
  progressFill: { backgroundColor: colors.evergreen, height: '100%' },
  section: { borderBottomColor: colors.border, borderBottomWidth: 1, gap: 13, paddingVertical: 22 }, sectionTitle: { color: colors.ink, fontSize: 19, fontWeight: '800', letterSpacing: -0.2 }, bio: { color: colors.ink, fontSize: 15, lineHeight: 23 }, empty: { color: colors.inkMuted, fontSize: 14, fontStyle: 'italic', lineHeight: 21 },
  detail: { borderTopColor: colors.border, borderTopWidth: StyleSheet.hairlineWidth, flexDirection: 'row', gap: 16, justifyContent: 'space-between', paddingVertical: 11 }, detailLabel: { color: colors.inkMuted, flex: 0.42, fontSize: 13 }, detailValue: { color: colors.ink, flex: 0.58, fontSize: 14, fontWeight: '600', lineHeight: 19, textAlign: 'right' },
  roleRow: { alignItems: 'center', borderTopColor: colors.border, borderTopWidth: StyleSheet.hairlineWidth, flexDirection: 'row', gap: 8, minHeight: 58 },
  roleCopy: { flex: 1 },
  roleName: { color: colors.ink, fontSize: 14, fontWeight: '700' },
  muted: { color: colors.inkMuted, fontSize: 13, lineHeight: 19 },
  inlineButton: { backgroundColor: colors.mint, borderRadius: radius.pill, minHeight: 48, justifyContent: 'center', paddingHorizontal: 16 },
  inlineButtonText: { color: colors.evergreen, fontSize: 13, fontWeight: '800' },
  addRole: { minHeight: 48, justifyContent: 'center' },
  addRoleText: { color: colors.evergreen, fontSize: 14, fontWeight: '800' },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 }, skill: { backgroundColor: colors.mint, borderRadius: radius.small, paddingHorizontal: 12, paddingVertical: 9 }, skillName: { color: colors.evergreenDark, fontSize: 13, fontWeight: '800' }, skillLevel: { color: colors.inkMuted, fontSize: 11, marginTop: 2 }, experience: { flexDirection: 'row', gap: 12, paddingBottom: 15 }, timelineDot: { backgroundColor: colors.gold, borderRadius: 5, height: 10, marginTop: 5, width: 10 }, experienceCopy: { flex: 1, gap: 2 }, experienceTitle: { color: colors.ink, fontSize: 15, fontWeight: '800' },
  backText: { color: colors.evergreen, fontSize: 14, fontWeight: '700' },
});
