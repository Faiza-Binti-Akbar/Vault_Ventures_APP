import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { ProfilePhoto } from '../components/ProfilePhoto';
import type { ParticipantProfile } from '../services/profileApi';
import { colors, radius } from '../theme';
import { formatBdt } from '../utils/formatBdt';
import { identityStatus, isDashboardOnboarding } from './dashboardProfile';
import { DashboardAccountDetails } from './DashboardAccountDetails';
import { DashboardQuickActions } from './DashboardQuickActions';

const readable = (code: string) => code.split('_').map((part) =>
  part.length <= 3 ? part.toUpperCase() : part.charAt(0).toUpperCase() + part.slice(1)).join(' ');

const dateFormat = new Intl.DateTimeFormat('en-BD', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

function availableDate(value?: string | null) {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return undefined;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isNaN(date.valueOf()) ? undefined : dateFormat.format(date);
}

function edit(section: string) {
  router.push({ pathname: '/edit-profile', params: { section } });
}

function Action({ label, onPress }: { label: string; onPress(): void }) {
  return <Pressable style={styles.action} accessibilityRole="button" onPress={onPress}>
    <Text style={styles.actionText}>{label}</Text><Text accessible={false} style={styles.arrow}>›</Text>
  </Pressable>;
}

function ProfessionalBrief({ fields }: { fields: ParticipantProfile['profileFields'] }) {
  const primary = fields.primarySkillCodes ?? [];
  const proficiency = new Map(fields.skills?.map(({ code, proficiency }) => [code, proficiency]));
  const skills = [...new Set([...primary, ...proficiency.keys()])].slice(0, 4);
  const model = fields.compensationType;
  const firstProject = fields.projects?.[0];
  const firstExperience = fields.experiences?.[0];
  const startDate = availableDate(fields.availableFrom);

  return <>
    <View style={styles.overview}>
      <Text accessibilityRole="header" style={styles.overviewTitle}>Professional overview</Text>
      <View style={styles.overviewTile}>
        <Text style={styles.overviewDetail}>Declared availability · {
          fields.availabilityHoursPerWeek == null ? 'Not set' : `${fields.availabilityHoursPerWeek} hours per week`
        }</Text>
        {startDate ? <Text style={styles.overviewDetail}>Available from {startDate}</Text> : null}
      </View>
      {model ? <Text style={styles.overviewDetail}>Preferred compensation · {readable(model)}</Text> : null}
      {(model === 'salary' || model === 'hybrid') ? (
        <Text style={styles.overviewDetail}>Salary preference · {formatBdt(fields.compensationMin)} to {formatBdt(fields.compensationMax)}</Text>
      ) : null}
      {(model === 'equity' || model === 'hybrid') && fields.equityPct != null ? (
        <Text style={styles.overviewDetail}>Preferred equity · {fields.equityPct}%</Text>
      ) : null}
    </View>
    <DashboardQuickActions actions={[
      { label: 'Edit professional details', section: 'professional' },
      { label: firstExperience ? 'Manage experience' : 'Add experience', section: 'experience' },
      { label: fields.projects?.length === 0 ? 'Add a portfolio project' : 'Manage portfolio projects', section: 'projects' },
    ]} />
    <View style={styles.brief}>
      <Text accessibilityRole="header" style={styles.heading}>Expertise & portfolio</Text>
      {skills.length ? <View style={styles.skills}>{skills.map((code) => {
        const level = proficiency.get(code);
        return <View key={code} style={styles.skill}>
          <Text style={styles.skillName}>{fields.primarySkills?.[primary.indexOf(code)] ?? readable(code)}</Text>
          {level ? <Text style={styles.detail}>{readable(level)}</Text> : null}
        </View>;
      })}</View> : <Text style={styles.detail}>No skills listed yet.</Text>}
      {firstExperience ? <Text style={styles.detail}>{firstExperience.roleTitle}{firstExperience.organisation ? ` · ${firstExperience.organisation}` : ''}</Text> : null}
      {firstProject ? <Text style={styles.detail}>{firstProject.title} · {firstProject.contribution}</Text> : null}
    </View>
  </>;
}

export function ProfessionalDashboard({ profile, tier, emailVerified, sections }: {
  profile: ParticipantProfile;
  tier: number;
  emailVerified: boolean;
  sections?: React.ReactNode;
}) {
  const fields = profile.profileFields;
  const name = fields.displayName?.trim();
  const completion = profile.completeness;
  const onboarding = isDashboardOnboarding(completion);

  return <>
    <View style={styles.identity}>
      <View style={styles.copy}>
        <Text style={styles.kicker}>SKILLED PROFESSIONAL</Text>
        <Text accessibilityRole="header" style={styles.title}>{name ? `Welcome, ${name}` : 'Welcome'}</Text>
        {fields.professionalTitle ? <Text style={styles.detail}>{fields.professionalTitle}</Text> : null}
      </View>
      <ProfilePhoto compact fallbackOnly displayName={name || 'Vault Ventures'} />
    </View>
    {!onboarding ? <ProfessionalBrief fields={fields} /> : null}
    {sections}
    <DashboardAccountDetails onboarding={onboarding} completion={completion} tier={tier}>
    <View style={styles.section}>
      <Text accessibilityRole="header" style={styles.heading}>{onboarding ? 'Set up your professional profile' : 'Profile progress'}</Text>
      {completion.calculationStatus === 'demo' ? <>
        <Text style={styles.detail}>{`${completion.percentage}% profile complete`}</Text>
        {completion.actions?.map(({ label, section }) =>
          <Action key={label} label={label} onPress={() => edit(section)} />)}
        {completion.missing.length > 0 && !completion.actions?.length
          ? <Action label="Continue profile setup" onPress={() => router.push('/edit-profile')} /> : null}
      </> : <Text style={styles.detail}>Profile completion is unavailable.</Text>}
    </View>
    <View style={styles.section}>
      <Text accessibilityRole="header" style={styles.heading}>Verification</Text>
      <Action label={identityStatus(tier)}
        onPress={() => router.push('/identity-verification')} />
      {emailVerified ? <Text style={styles.detail}>Email verified</Text>
        : <Action label="Verify your email" onPress={() => router.push('/verify-email')} />}
    </View>
    </DashboardAccountDetails>
  </>;
}

const styles = StyleSheet.create({
  identity: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 6 },
  copy: { flex: 1, gap: 3 },
  kicker: { color: colors.evergreen, fontWeight: '800', fontSize: 11, letterSpacing: 1.4 },
  title: { color: colors.ink, fontSize: 23, fontWeight: '700' },
  overview: { backgroundColor: colors.evergreenDark, borderRadius: radius.large, padding: 16, gap: 9 },
  overviewTile: { backgroundColor: colors.evergreen, borderRadius: radius.small, padding: 10, gap: 4 },
  overviewTitle: { color: colors.gold, fontSize: 14, fontWeight: '800' },
  overviewDetail: { color: colors.mint, fontSize: 13, lineHeight: 19 },
  brief: { gap: 6 },
  heading: { color: colors.ink, fontSize: 17, fontWeight: '700' },
  detail: { color: colors.inkMuted, fontSize: 14, lineHeight: 21 },
  skills: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginVertical: 3 },
  skill: { backgroundColor: colors.paper, borderRadius: radius.small, paddingVertical: 7, paddingHorizontal: 11, maxWidth: '100%' },
  skillName: { color: colors.evergreenDark, fontSize: 14, fontWeight: '700' },
  section: { borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 12, gap: 4 },
  action: { minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  actionText: { color: colors.evergreenDark, fontSize: 14, fontWeight: '700', flexShrink: 1 },
  arrow: { color: colors.evergreen, fontSize: 19 },
});
