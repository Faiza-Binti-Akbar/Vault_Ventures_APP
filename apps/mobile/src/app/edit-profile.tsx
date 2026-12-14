import { Alert, ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { router, useFocusEffect, useLocalSearchParams, usePreventRemove } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '../auth/AuthContext';
import { AuthShell } from '../components/AuthShell';
import { Button } from '../components/Button';
import { FormField } from '../components/FormField';
import { Notice } from '../components/Notice';
import { ProfilePhoto } from '../components/ProfilePhoto';
import { getMyProfile, getProfileCatalog, updateMyProfile, type CatalogEntry, type ParticipantProfile, type ProfileFields } from '../services/profileApi';
import { colors, radius } from '../theme';

type ExperienceForm = { roleTitle: string; organisation: string; durationMonths: string; industryCode: string; startDate: string; endDate: string; current: boolean; description: string };
const emptyExperience = (): ExperienceForm => ({ roleTitle: '', organisation: '', durationMonths: '', industryCode: '', startDate: '', endDate: '', current: false, description: '' });
type ProjectForm = { title: string; contribution: string; year: string; description: string; url: string; skillCodes: string[] };
const emptyProject = (): ProjectForm => ({ title: '', contribution: '', year: '', description: '', url: '', skillCodes: [] });

export default function EditProfileScreen() {
  const { media, section } = useLocalSearchParams<{ media?: string; section?: string }>();
  const mediaKind = media === 'photo' || media === 'cover' ? media : undefined;
  const personalOnly = section === 'personal';
  const { account, authenticatedFetch } = useAuth();
  const [profile, setProfile] = useState<ParticipantProfile>();
  const [form, setForm] = useState<Record<string, string>>({});
  const [experienceForms, setExperienceForms] = useState<ExperienceForm[]>([]);
  const [projectForms, setProjectForms] = useState<ProjectForm[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savedSection, setSavedSection] = useState<'personal' | 'role'>();
  const [catalogs, setCatalogs] = useState<Record<string, CatalogEntry[]>>();
  const [catalogLoading, setCatalogLoading] = useState(false);
  const [catalogError, setCatalogError] = useState('');
  const [catalogRetry, setCatalogRetry] = useState(0);
  const [selections, setSelections] = useState<Partial<ProfileFields>>({});
  const [personalDirty, setPersonalDirty] = useState(false);
  const [roleDirty, setRoleDirty] = useState(false);
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const profileRequest = useRef(0);
  const accountId = account?.accountId;
  const hasUnsavedChanges = personalDirty || roleDirty;
  const roleCode = profile?.roleCode;
  const experienceOnly = section === 'experience';
  const projectOnly = section === 'projects';
  const activityOnly = experienceOnly || projectOnly;
  const supportsExperience = roleCode === 'founder' || roleCode === 'professional';

  const loadProfile = useCallback(async () => {
    if (!accountId) {
      setError('Sign in to view your profile.');
      setLoading(false);
      return;
    }
    const requestId = ++profileRequest.current;
    setLoading(true);
    setError('');
    try {
      const value = await getMyProfile(authenticatedFetch);
      if (requestId !== profileRequest.current) return;
      const f = value.profileFields;
      setProfile(value);
      setForm({
        displayName: f.displayName ?? '', bio: f.bio ?? '', headline: f.headline ?? '',
        location: f.location ?? '', investorType: f.investorType ?? '',
        primaryIndustryCode: f.primaryIndustryCode ?? '', relevantExperience: f.relevantExperience ?? '',
        availableAmount: f.availableAmount ?? '', minAmount: f.minAmount ?? '', maxAmount: f.maxAmount ?? '',
        locationPreference: f.locationPreference ?? '', involvementLevel: f.involvementLevel ?? '', involvementPreference: f.involvementPreference ?? '',
        availabilityHoursPerWeek: f.availabilityHoursPerWeek?.toString() ?? '',
        availabilityCommitment: f.availabilityCommitment ?? '', professionalExperienceLevel: f.professionalExperienceLevel ?? '',
        availableFrom: f.availableFrom ?? '', compensationType: f.compensationType ?? '',
        compensationMin: f.compensationMin ?? '', compensationMax: f.compensationMax ?? '',
        equityPct: f.equityPct ?? '',
      });
      setExperienceForms((f.experiences ?? []).map((item) => ({
        roleTitle: item.roleTitle, organisation: item.organisation ?? '',
        durationMonths: item.durationMonths?.toString() ?? '', industryCode: item.industryCode ?? '',
        startDate: item.startDate ?? '', endDate: item.endDate ?? '', current: item.current ?? false, description: item.description ?? '',
      })));
      setProjectForms((f.projects ?? []).map((item) => ({ ...emptyProject(), title: item.title, contribution: item.contribution,
        year: item.year?.toString() ?? '', description: item.description ?? '', url: item.url ?? '', skillCodes: item.skillCodes ?? [] })));
      setCatalogs(undefined);
      setCatalogError('');
      setCatalogLoading(!personalOnly);
    } catch (issue) {
      if (requestId === profileRequest.current) {
        setError(issue instanceof Error ? issue.message : 'Your profile could not be loaded.');
      }
    } finally {
      if (requestId === profileRequest.current) setLoading(false);
    }
  }, [accountId, authenticatedFetch, personalOnly]);

  useFocusEffect(useCallback(() => {
    profileRequest.current += 1;
    setProfile(undefined);
    setForm({});
    setExperienceForms([]);
    setProjectForms([]);
    setSelections({});
    setCatalogs(undefined);
    setCatalogError('');
    setCatalogLoading(false);
    setSaving(false);
    setError('');
    setFieldErrors({});
    setSavedSection(undefined);
    setPersonalDirty(false);
    setRoleDirty(false);
    if (!mediaKind) void loadProfile();
    return () => { profileRequest.current += 1; };
  }, [loadProfile, mediaKind]));

  useEffect(() => {
    if (!roleCode || personalOnly) return;
    if (activityOnly && !supportsExperience) return;
    const lists = projectOnly ? ['skill'] : experienceOnly || roleCode === 'founder' ? ['industry'] : roleCode === 'investor' ? ['industry', 'business_stage', 'risk_level'] : ['skill', 'skill_proficiency', 'industry'];
    let active = true;
    void Promise.all(lists.map(async (list) => [list, await getProfileCatalog(authenticatedFetch, list)] as const))
      .then((entries) => { if (active) setCatalogs(Object.fromEntries(entries)); })
      .catch((issue: Error) => { if (active) setCatalogError(issue.message); })
      .finally(() => { if (active) setCatalogLoading(false); });
    return () => { active = false; };
  }, [accountId, activityOnly, authenticatedFetch, catalogRetry, experienceOnly, personalOnly, projectOnly, roleCode, supportsExperience]);

  usePreventRemove(hasUnsavedChanges && Boolean(accountId), ({ repeat }) => {
    if (saving) {
      Alert.alert('Saving changes', 'Please wait for the save to finish before leaving this screen.');
      return;
    }
    Alert.alert('Discard unsaved changes?', 'Your edits have not been saved.', [
      { text: 'Keep editing', style: 'cancel' },
      { text: 'Discard changes', style: 'destructive', onPress: () => {
        setPersonalDirty(false);
        setRoleDirty(false);
        repeat();
      } },
    ]);
  });

  const set = (key: string, value: string) => {
    if (saving) return;
    setForm((current) => ({ ...current, [key]: value }));
    setFieldErrors((current) => ({ ...current, [key]: '' }));
    if (['displayName', 'bio', 'headline', 'location'].includes(key)) setPersonalDirty(true);
    else setRoleDirty(true);
    setSavedSection(undefined);
  };
  const updateSelections = (update: (current: Partial<ProfileFields>) => Partial<ProfileFields>) => {
    if (saving) return;
    setSelections(update);
    setFieldErrors({});
    setRoleDirty(true);
    setSavedSection(undefined);
  };
  const nullable = (value: string) => value.trim() || null;
  const money = (key: string, label: string) => (
    <MoneyField label={label} value={form[key]} error={fieldErrors[key]} disabled={saving} onChange={(value) => set(key, value)} />
  );
  const setExperience = <K extends keyof ExperienceForm>(index: number, key: K, value: ExperienceForm[K]) => {
    if (saving) return;
    setExperienceForms((current) => current.map((item, itemIndex) => itemIndex === index
      ? { ...item, [key]: value, ...(key === 'current' && value === true ? { endDate: '' } : {}) } : item));
    setFieldErrors((current) => ({ ...current, [`experiences[${index}].${key}`]: '' }));
    setRoleDirty(true);
    setSavedSection(undefined);
  };
  function moveExperience(index: number, offset: number) {
    const target = index + offset;
    if (target < 0 || target >= experienceForms.length) return;
    setFieldErrors({});
    setSavedSection(undefined);
    setRoleDirty(true);
    setExperienceForms((current) => {
      const next = [...current];
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  }
  function changeProjects(update: (items: ProjectForm[]) => ProjectForm[]) {
    setProjectForms(update);
    setRoleDirty(true);
    setSavedSection(undefined);
    setFieldErrors({});
  }
  async function save(section: 'personal' | 'role') {
    if (!profile || saving) return;
    if (activityOnly && !supportsExperience) return;
    if (section === 'role' && supportsExperience) {
      const errors: Record<string, string> = {};
      if (projectOnly) {
        projectForms.forEach(({ year }, index) => {
          if (year.trim() && !/^[1-9]\d{3}$/.test(year.trim())) errors[`projects[${index}].year`] = 'Enter a four-digit year.';
        });
      } else {
        experienceForms.forEach(({ durationMonths }, index) => {
          if (durationMonths.trim() && !/^\d+$/.test(durationMonths.trim())) errors[`experiences[${index}].durationMonths`] = 'Enter a whole number of months.';
        });
      }
      if (Object.keys(errors).length) {
        setFieldErrors(errors);
        return;
      }
    }
    if (section === 'personal') {
      const displayName = form.displayName.trim();
      const bio = form.bio.trim();
      const errors: Record<string, string> = {};
      if (!displayName) errors.displayName = 'Enter your full name.';
      else if (displayName.length > 120) errors.displayName = 'Use 120 characters or fewer.';
      if (bio.length > 5000) errors.bio = 'Use 5,000 characters or fewer.';
      if (form.headline.trim().length > 120) errors.headline = 'Use 120 characters or fewer.';
      if (form.location.trim().length > 160) errors.location = 'Use 160 characters or fewer.';
      if (Object.keys(errors).length) {
        setFieldErrors(errors);
        return;
      }
    }
    setSaving(true); setSavedSection(undefined); setError(''); setFieldErrors({});
    const fields: Partial<ProfileFields> = section === 'personal'
      ? {
          displayName: nullable(form.displayName),
          bio: nullable(form.bio),
          ...(nullable(form.headline) !== (profile.profileFields.headline ?? null) && { headline: nullable(form.headline) }),
          ...(nullable(form.location) !== (profile.profileFields.location ?? null) && { location: nullable(form.location) }),
        }
      : {};
    if (section === 'role') {
    if (!activityOnly) Object.assign(fields, selections);
    const experiences = experienceForms.map((item) => ({
      roleTitle: item.roleTitle.trim(),
      durationMonths: item.durationMonths.trim() ? Number(item.durationMonths) : null,
      industryCode: nullable(item.industryCode), organisation: nullable(item.organisation),
      startDate: nullable(item.startDate), endDate: nullable(item.endDate), current: item.current, description: nullable(item.description),
    }));
    if (projectOnly) {
      fields.projects = projectForms.map((item) => ({ ...item, year: item.year.trim() ? Number(item.year) : null,
        description: nullable(item.description), url: nullable(item.url) }));
    } else if (experienceOnly) {
      if (supportsExperience) fields.experiences = experiences;
    } else if (profile.roleCode === 'founder') {
      fields.experiences = experiences;
      const industry = nullable(form.primaryIndustryCode);
      const background = nullable(form.relevantExperience);
      if (industry !== (profile.profileFields.primaryIndustryCode ?? null)) fields.primaryIndustryCode = industry;
      if (background !== (profile.profileFields.relevantExperience ?? null)) fields.relevantExperience = background;
    }
    if (!activityOnly && profile.roleCode === 'investor') Object.assign(fields, { investorType: nullable(form.investorType), availableAmount: nullable(form.availableAmount), minAmount: nullable(form.minAmount), maxAmount: nullable(form.maxAmount), locationPreference: nullable(form.locationPreference), involvementLevel: nullable(form.involvementLevel), ...(nullable(form.involvementPreference) !== (profile.profileFields.involvementPreference ?? null) && { involvementPreference: nullable(form.involvementPreference) }) });
    if (!activityOnly && profile.roleCode === 'professional') Object.assign(fields, { availabilityHoursPerWeek: form.availabilityHoursPerWeek ? Number(form.availabilityHoursPerWeek) : null, ...(nullable(form.availabilityCommitment) !== (profile.profileFields.availabilityCommitment ?? null) && { availabilityCommitment: nullable(form.availabilityCommitment) }), ...(nullable(form.professionalExperienceLevel) !== (profile.profileFields.professionalExperienceLevel ?? null) && { professionalExperienceLevel: nullable(form.professionalExperienceLevel) }), availableFrom: nullable(form.availableFrom), compensationType: nullable(form.compensationType), compensationMin: nullable(form.compensationMin), compensationMax: nullable(form.compensationMax), equityPct: nullable(form.equityPct), experiences });
    }
    try {
      const updated = await updateMyProfile(authenticatedFetch, fields, profile.roleCode);
      setProfile(updated);
      setSavedSection(section);
      if (section === 'personal') setPersonalDirty(false);
      else setRoleDirty(false);
    }
    catch (e) { const issue = e as Error & { fieldErrors?: Record<string, string> }; setError(issue.message); setFieldErrors(issue.fieldErrors ?? {}); }
    finally { setSaving(false); }
  }
  if (mediaKind) return <AuthShell compact title={mediaKind === 'cover' ? 'Cover photo' : 'Profile photo'} subtitle="Choose, preview or remove your photo.">
    <View style={styles.form}>
      <ProfilePhoto key={`${accountId}-${mediaKind}`} kind={mediaKind} editable />
      <Button label="Back to profile" variant="ghost" onPress={() => router.canGoBack() ? router.back() : router.replace('/profile')} />
    </View>
  </AuthShell>;

  const founderOnly = section === 'founder' && roleCode === 'founder';
  const investorOnly = section === 'investor' && roleCode === 'investor';
  const professionalOnly = section === 'professional' && roleCode === 'professional';
  const roleOnly = founderOnly || investorOnly || professionalOnly || activityOnly;
  return <AuthShell compact
    title={projectOnly ? 'Professional portfolio' : experienceOnly ? 'Experience' : professionalOnly ? 'Professional details' : investorOnly ? 'Investment preferences' : founderOnly ? 'Founder background' : personalOnly ? 'Personal information' : 'Edit profile'}
    subtitle={projectOnly ? 'Add and arrange examples of your work.' : experienceOnly ? 'Add and arrange your professional roles.' : 'Update the details shown on your profile.'}>
    {loading ? <ActivityIndicator accessibilityLabel="Loading profile" color={colors.evergreen} /> : null}
    {error ? <Notice tone="error" title={profile ? 'Changes could not be saved' : 'Profile unavailable'} message={error} /> : null}
    {!loading && !profile && error ? <Button label="Try again" variant="secondary" onPress={() => void loadProfile()} /> : null}
    {!loading && profile ? <View style={styles.form}>
      {!roleOnly ? <>
      {!personalOnly ? <>
        <ProfilePhoto key={accountId ?? 'no-account'} editable />
        <ProfilePhoto key={`cover-${accountId ?? 'no-account'}`} kind="cover" editable />
      </> : null}
      <FormField label="Full name" editable={!saving} value={form.displayName} error={fieldErrors.displayName} onChangeText={(v) => set('displayName', v)} />
      <FormField label="Professional headline" editable={!saving} value={form.headline} error={fieldErrors.headline} onChangeText={(v) => set('headline', v)} />
      <FormField label="Location" editable={!saving} value={form.location} error={fieldErrors.location} onChangeText={(v) => set('location', v)} />
      <FormField label="About" editable={!saving} value={form.bio} error={fieldErrors.bio} onChangeText={(v) => set('bio', v)} multiline numberOfLines={4} />
      <Button label="Save personal details" loading={saving && personalOnly} disabled={saving || !personalDirty} onPress={() => void save('personal')} />
      </> : null}
      {!personalOnly ? <>
      {!activityOnly && profile.roleCode === 'investor' ? <>
        <Choice label="Investor category" disabled={saving} error={fieldErrors.investorType} value={form.investorType} options={[['large', 'Large'], ['small_micro', 'Small / Micro']]} onChange={(v) => set('investorType', v)} />
        <Text accessibilityRole="header" style={styles.section}>Investment budget</Text>
        {money('availableAmount', 'Available budget')}
        {money('minAmount', 'Minimum investment')}
        {money('maxAmount', 'Maximum investment')}
        <Text accessibilityRole="header" style={styles.section}>Investment focus</Text>
        <FormField label="Preferred investment location" editable={!saving} value={form.locationPreference} error={fieldErrors.locationPreference} onChangeText={(v) => set('locationPreference', v)} />
        <FormField label="Involvement level" editable={!saving} value={form.involvementLevel} error={fieldErrors.involvementLevel} onChangeText={(v) => set('involvementLevel', v)} />
        <Choice label="Preferred involvement" disabled={saving} error={fieldErrors.involvementPreference} value={form.involvementPreference} options={[[ '', 'Not specified'], ['passive', 'Passive'], ['advisory', 'Advisory'], ['hands_on', 'Hands-on'], ['flexible', 'Flexible']]} onChange={(v) => set('involvementPreference', v)} />
        {catalogs ? <>
          <Text style={styles.section}>Preferred industries</Text>
          <View style={styles.choiceRow}>{catalogs.industry?.map(({code, label}) => {
            const current = selections.industries ?? profile.profileFields.industries ?? [];
            const selected = current.includes(code);
            return <Pressable key={code} accessibilityRole="checkbox" accessibilityLabel={label}
              accessibilityState={{ checked: selected, disabled: saving }} disabled={saving}
              style={[styles.choiceButton, selected && styles.choiceSelected, saving && styles.choiceDisabled]}
              onPress={() => updateSelections((value) => {
                const industries = value.industries ?? profile.profileFields.industries ?? [];
                const alreadySelected = industries.includes(code);
                return { ...value, industries: alreadySelected ? industries.filter((item) => item !== code) : [...industries, code] };
              })}><Text style={[styles.choiceText, selected && styles.choiceTextSelected]}>{selected ? '✓ ' : ''}{label}</Text></Pressable>;
          })}</View>
          {(selections.industries ?? profile.profileFields.industries ?? []).length > 0
            ? <Button label="Clear industry preferences" variant="ghost" disabled={saving} onPress={() => updateSelections((value) => ({ ...value, industries: [] }))} /> : null}
          {fieldErrors.industries ? <Text accessibilityLiveRegion="polite" style={styles.fieldError}>{fieldErrors.industries}</Text> : null}
          <Choice label="Business stage" disabled={saving} error={fieldErrors.stagePreference} value={selections.stagePreference === undefined ? profile.profileFields.stagePreference ?? '' : selections.stagePreference ?? ''}
            options={[['', 'No preference'], ...(catalogs.business_stage ?? []).map(({ code, label }): [string, string] => [code, label])]} onChange={(code) => { if (!saving) updateSelections((value) => ({ ...value, stagePreference: code || null })); }} />
          <Choice label="Risk preference" disabled={saving} error={fieldErrors.riskPreference} value={selections.riskPreference === undefined ? profile.profileFields.riskPreference ?? '' : selections.riskPreference ?? ''}
            options={[['', 'No preference'], ...(catalogs.risk_level ?? []).map(({ code, label }): [string, string] => [code, label])]} onChange={(code) => { if (!saving) updateSelections((value) => ({ ...value, riskPreference: code || null })); }} />
        </> : catalogLoading ? <ActivityIndicator accessibilityLabel="Loading preferences" color={colors.evergreen} /> : null}
      </> : null}
      {!activityOnly && profile.roleCode === 'professional' ? <>
        <Text accessibilityRole="header" style={styles.section}>Availability</Text>
        <FormField label="Availability hours per week" editable={!saving} keyboardType="number-pad" value={form.availabilityHoursPerWeek} error={fieldErrors.availabilityHoursPerWeek} onChangeText={(v) => set('availabilityHoursPerWeek', v)} />
        <FormField label="Available from (YYYY-MM-DD)" editable={!saving} value={form.availableFrom} error={fieldErrors.availableFrom} onChangeText={(v) => set('availableFrom', v)} />
        <Choice label="Availability commitment" disabled={saving} error={fieldErrors.availabilityCommitment} value={form.availabilityCommitment} options={[[ '', 'Not specified'], ['part_time', 'Part-time'], ['full_time', 'Full-time'], ['flexible', 'Flexible']]} onChange={(v) => set('availabilityCommitment', v)} />
        <Choice label="Professional experience" disabled={saving} error={fieldErrors.professionalExperienceLevel} value={form.professionalExperienceLevel} options={[[ '', 'Not specified'], ['entry', 'Entry'], ['experienced', 'Experienced'], ['expert', 'Expert']]} onChange={(v) => set('professionalExperienceLevel', v)} />
        <Text accessibilityRole="header" style={styles.section}>Compensation preferences</Text>
        <Choice label="Compensation model" disabled={saving} error={fieldErrors.compensationType} value={form.compensationType} options={[['', 'Not set'], ['salary', 'Salary'], ['equity', 'Equity'], ['hybrid', 'Hybrid']]} onChange={(v) => set('compensationType', v)} />
        {money('compensationMin', 'Minimum compensation')}
        {money('compensationMax', 'Maximum compensation')}
        <FormField label="Equity percent" editable={!saving} keyboardType="decimal-pad" value={form.equityPct} error={fieldErrors.equityPct} onChangeText={(v) => set('equityPct', v)} />
        <Text accessibilityRole="header" style={styles.section}>Skills and experience</Text>
        {catalogs?.skill_proficiency ? <Choice label="Skill proficiency level" disabled={saving}
          error={fieldErrors.experienceLevel}
          value={(selections.experienceLevel === undefined ? profile.profileFields.experienceLevel : selections.experienceLevel) ?? ''}
          options={[['', 'Not set'], ...catalogs.skill_proficiency.map(({ code, label }): [string, string] => [code, label])]}
          onChange={(code) => updateSelections((value) => ({ ...value, experienceLevel: code || null }))} />
          : catalogLoading ? <ActivityIndicator accessibilityLabel="Loading skills" color={colors.evergreen} /> : null}
        {fieldErrors.primarySkillCodes ? <Text accessibilityLiveRegion="polite" style={styles.fieldError}>{fieldErrors.primarySkillCodes}</Text> : null}
        {fieldErrors.skills ? <Text accessibilityLiveRegion="polite" style={styles.fieldError}>{fieldErrors.skills}</Text> : null}
        {catalogs?.skill?.map(({ code, label }) => {
          const current = selections.skills ?? profile.profileFields.skills ?? [];
          const primary = (selections.primarySkillCodes ?? profile.profileFields.primarySkillCodes ?? []).includes(code);
          return <View key={code} style={styles.choice}>
            <Text style={styles.section}>{label}</Text>
            <View style={styles.choiceRow}>
              <Pressable accessibilityRole="checkbox" accessibilityLabel={`Primary skill: ${label}`}
                accessibilityState={{ checked: primary, disabled: saving }} disabled={saving}
                style={[styles.choiceButton, primary && styles.choiceSelected, saving && styles.choiceDisabled]}
                onPress={() => updateSelections((value) => {
                  const codes = value.primarySkillCodes ?? profile.profileFields.primarySkillCodes ?? [];
                  return { ...value, primarySkillCodes: codes.includes(code) ? codes.filter((item) => item !== code) : [...codes, code] };
                })}>
                <Text style={[styles.choiceText, primary && styles.choiceTextSelected]}>{primary ? '✓ Primary skill' : 'Mark as primary'}</Text>
              </Pressable>
            </View>
            <Choice label="Proficiency" disabled={saving} value={current.find((item) => item.code === code)?.proficiency ?? ''}
            options={[['', 'No proficiency'], ...(catalogs.skill_proficiency ?? []).map((item): [string, string] => [item.code, item.label])]}
            onChange={(proficiency) => {
              if (saving) return;
              updateSelections((value) => {
                const savedSkills = value.skills ?? profile.profileFields.skills ?? [];
                const remaining = savedSkills.filter((item) => item.code !== code);
                return { ...value, skills: proficiency ? [...remaining, { code, proficiency }] : remaining };
              });
            }} />
          </View>;
        })}
      </> : null}
      {!activityOnly && profile.roleCode === 'founder' ? <>
        {!founderOnly ? <Text accessibilityRole="header" style={styles.section}>Founder background</Text> : null}
        {catalogs?.industry ? <Choice label="Primary industry" disabled={saving} error={fieldErrors.primaryIndustryCode}
          value={form.primaryIndustryCode} options={[
            ['', 'No industry selected'],
            ...(profile.profileFields.primaryIndustryCode && !catalogs.industry.some(({ code }) => code === profile.profileFields.primaryIndustryCode)
              ? [[profile.profileFields.primaryIndustryCode, profile.profileFields.signupIndustry ?? profile.profileFields.primaryIndustryCode] as [string, string]] : []),
            ...catalogs.industry.map(({ code, label }): [string, string] => [code, label]),
          ]} onChange={(value) => set('primaryIndustryCode', value)} />
          : catalogLoading ? <ActivityIndicator accessibilityLabel="Loading industries" color={colors.evergreen} /> : null}
        <FormField label="Relevant experience" editable={!saving} multiline numberOfLines={4}
          value={form.relevantExperience} error={fieldErrors.relevantExperience}
          onChangeText={(value) => set('relevantExperience', value)} />
      </> : null}
      {supportsExperience && !projectOnly ? <>
        {!experienceOnly ? <Text style={styles.section}>Structured experience</Text> : null}
        {fieldErrors.experiences ? <Text accessibilityLiveRegion="polite" style={styles.fieldError}>{fieldErrors.experiences}</Text> : null}
        {experienceForms.length ? experienceForms.map((experience, index) => <View key={index} style={styles.experienceCard}>
          <Text style={styles.experienceHeading}>Experience {index + 1}</Text>
          <FormField label="Role title" editable={!saving} value={experience.roleTitle} error={fieldErrors[`experiences[${index}].roleTitle`]} onChangeText={(v) => setExperience(index, 'roleTitle', v)} />
          <FormField label="Organisation" editable={!saving} value={experience.organisation} error={fieldErrors[`experiences[${index}].organisation`]} onChangeText={(v) => setExperience(index, 'organisation', v)} />
          <Choice label="Industry" disabled={saving} value={experience.industryCode} error={fieldErrors[`experiences[${index}].industryCode`]}
            options={[['', 'Select industry'], ...(catalogs?.industry ?? []).map(({ code, label }): [string, string] => [code, label])]}
            onChange={(value) => setExperience(index, 'industryCode', value)} />
          <FormField label="Start date (YYYY-MM-DD)" editable={!saving} value={experience.startDate} error={fieldErrors[`experiences[${index}].startDate`]} onChangeText={(value) => setExperience(index, 'startDate', value)} />
          <Choice label="Position status" disabled={saving} value={experience.current ? 'current' : 'past'}
            options={[['past', 'Past role'], ['current', 'Currently working']]} onChange={(value) => setExperience(index, 'current', value === 'current')} />
          <FormField label="End date (YYYY-MM-DD)" editable={!saving && !experience.current} value={experience.endDate} error={fieldErrors[`experiences[${index}].endDate`]} onChangeText={(value) => setExperience(index, 'endDate', value)} />
          <FormField label="Responsibilities and achievements" editable={!saving} multiline value={experience.description} error={fieldErrors[`experiences[${index}].description`]} onChangeText={(value) => setExperience(index, 'description', value)} />
          <FormField label="Duration in months" editable={!saving} keyboardType="number-pad" value={experience.durationMonths} error={fieldErrors[`experiences[${index}].durationMonths`]} onChangeText={(v) => setExperience(index, 'durationMonths', v)} />
          {experienceForms.length > 1 ? <View style={styles.choiceRow}>
            <Button label="Move up" disabled={saving || index === 0} onPress={() => moveExperience(index, -1)} variant="ghost" />
            <Button label="Move down" disabled={saving || index === experienceForms.length - 1} onPress={() => moveExperience(index, 1)} variant="ghost" />
          </View> : null}
          <Button label="Remove experience" disabled={saving} onPress={() => {
            setExperienceForms((current) => current.filter((_, itemIndex) => itemIndex !== index));
            setFieldErrors({});
            setRoleDirty(true);
            setSavedSection(undefined);
          }} variant="ghost" />
        </View>) : <Text style={styles.empty}>No experience entries. Add one if applicable.</Text>}
        <Button label="Add experience" disabled={saving || experienceForms.length >= 20} onPress={() => {
          setExperienceForms((current) => [...current, emptyExperience()]);
          setRoleDirty(true);
          setSavedSection(undefined);
        }} variant="secondary" />
      </> : null}
      {projectOnly && supportsExperience ? <>
        {fieldErrors.projects ? <Text style={styles.fieldError}>{fieldErrors.projects}</Text> : null}
        {projectForms.length === 0 ? <Text style={styles.empty}>No projects added yet.</Text> : null}
        {projectForms.map((project, index) => {
          const update = (changes: Partial<ProjectForm>) => changeProjects((items) =>
            items.map((item, position) => position === index ? { ...item, ...changes } : item));
          const move = (offset: number) => changeProjects((items) => {
            const next = [...items];
            [next[index], next[index + offset]] = [next[index + offset], next[index]];
            return next;
          });
          const errorFor = (field: keyof ProjectForm) => fieldErrors[`projects[${index}].${field}`];
          return <View key={index} style={styles.experienceCard}>
            <Text accessibilityRole="header" style={styles.experienceHeading}>Project {index + 1}</Text>
            <FormField label="Project title" editable={!saving} value={project.title} error={errorFor('title')} onChangeText={(title) => update({ title })} />
            <FormField label="Role or contribution" editable={!saving} value={project.contribution} error={errorFor('contribution')} onChangeText={(contribution) => update({ contribution })} />
            <FormField label="Year (optional)" editable={!saving} keyboardType="number-pad" value={project.year} error={errorFor('year')} onChangeText={(year) => update({ year })} />
            <FormField label="Description (optional)" editable={!saving} multiline value={project.description} error={errorFor('description')} onChangeText={(description) => update({ description })} />
            <FormField label="Project link (optional)" editable={!saving} keyboardType="url" autoCapitalize="none" value={project.url} error={errorFor('url')} onChangeText={(url) => update({ url })} />
            <Text style={styles.section}>Relevant skills</Text>
            <View style={styles.choiceRow}>{catalogs?.skill?.map(({ code, label }) => {
              const selected = project.skillCodes.includes(code);
              return <Pressable key={code} accessibilityRole="checkbox" accessibilityState={{ checked: selected, disabled: saving }}
                disabled={saving} style={[styles.choiceButton, selected && styles.choiceSelected]}
                onPress={() => update({ skillCodes: selected ? project.skillCodes.filter((item) => item !== code) : [...project.skillCodes, code] })}>
                <Text style={[styles.choiceText, selected && styles.choiceTextSelected]}>{label}</Text>
              </Pressable>;
            })}</View>
            {errorFor('skillCodes') ? <Text style={styles.fieldError}>{errorFor('skillCodes')}</Text> : null}
            {projectForms.length > 1 ? <View style={styles.choiceRow}>
              <Button label="Move up" variant="ghost" disabled={saving || index === 0} onPress={() => move(-1)} />
              <Button label="Move down" variant="ghost" disabled={saving || index === projectForms.length - 1} onPress={() => move(1)} />
            </View> : null}
            <Button label="Remove project" variant="ghost" disabled={saving} onPress={() => changeProjects((items) => items.filter((_, position) => position !== index))} />
          </View>;
        })}
        <Button label="Add project" variant="secondary" disabled={saving || projectForms.length >= 20} onPress={() => changeProjects((items) => [...items, emptyProject()])} />
      </> : null}
      {activityOnly && catalogLoading && supportsExperience ? <ActivityIndicator accessibilityLabel="Loading reference lists" color={colors.evergreen} /> : null}
      {catalogError ? <>
        <Notice tone="error" title="Reference lists unavailable" message={catalogError} />
        <Button label="Retry loading preferences" variant="ghost" disabled={saving} onPress={() => {
          setCatalogError('');
          setCatalogLoading(true);
          setCatalogRetry((value) => value + 1);
        }} />
      </> : null}
      {activityOnly && !supportsExperience
        ? <Text style={styles.empty}>Available for Founder and Skilled Professional profiles.</Text>
        : <Button label={projectOnly ? 'Save projects' : experienceOnly ? 'Save experience' : professionalOnly ? 'Save professional details' : investorOnly ? 'Save investment preferences' : founderOnly ? 'Save founder background' : 'Save role details'} loading={saving && roleOnly} disabled={saving || !roleDirty} onPress={() => void save('role')} />}
      </> : null}
      {savedSection ? <Text accessibilityLiveRegion="polite">{projectOnly ? 'Projects saved.' : experienceOnly ? 'Experience saved.' : savedSection === 'personal' ? 'Personal details saved.' : 'Role details saved.'}</Text> : null}
    </View> : null}
    <Button label="Back" disabled={saving} onPress={() => router.canGoBack() ? router.back() : router.replace('/profile')} variant="ghost" />
  </AuthShell>;
}

function MoneyField({ label, value, error, disabled = false, onChange }: { label: string; value: string; error?: string; disabled?: boolean; onChange(value: string): void }) {
  const [focused, setFocused] = useState(false);
  const formatted = value.replace(/^\d+/, (integer) => integer.replace(/\B(?=(\d{3})+(?!\d))/g, ','));
  return <FormField label={`${label} (৳)`} editable={!disabled} keyboardType="decimal-pad" value={focused ? value : formatted}
    error={error} onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
    onChangeText={(text) => onChange(text.replace(/,/g, ''))} />;
}

function Choice({ label, value, options, disabled = false, error, onChange }: { label: string; value: string; options: [string, string][]; disabled?: boolean; error?: string; onChange(value: string): void }) {
  return <View style={styles.choice}><Text style={styles.section}>{label}</Text><View style={styles.choiceRow}>{options.map(([key, text]) => <Pressable accessibilityRole="radio" accessibilityLabel={`${label}: ${text}`} accessibilityState={{ checked: value === key, disabled }} disabled={disabled} key={key} onPress={() => onChange(key)} style={[styles.choiceButton, value === key && styles.choiceSelected, disabled && styles.choiceDisabled]}><Text style={[styles.choiceText, value === key && styles.choiceTextSelected]}>{text}</Text></Pressable>)}</View>{error ? <Text accessibilityLiveRegion="polite" style={styles.fieldError}>{error}</Text> : null}</View>;
}
const styles = StyleSheet.create({ form: { gap: 16 }, section: { color: colors.ink, fontSize: 17, fontWeight: '800', marginTop: 4 }, choice: { gap: 8 }, choiceRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 }, choiceButton: { minHeight: 48, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.paper, borderColor: colors.border, borderRadius: radius.medium, borderWidth: 1.5, paddingHorizontal: 14, paddingVertical: 11 }, choiceSelected: { backgroundColor: colors.evergreen, borderColor: colors.evergreen }, choiceDisabled: { opacity: 0.6 }, choiceText: { color: colors.ink, fontWeight: '700' }, choiceTextSelected: { color: colors.white }, fieldError: { color: colors.danger, fontSize: 13, lineHeight: 18 }, experienceCard: { backgroundColor: colors.paper, borderColor: colors.border, borderRadius: radius.medium, borderWidth: 1, gap: 12, padding: 16 }, experienceHeading: { color: colors.ink, fontSize: 15, fontWeight: '800' }, empty: { color: colors.inkMuted, fontSize: 14, lineHeight: 20 } });
