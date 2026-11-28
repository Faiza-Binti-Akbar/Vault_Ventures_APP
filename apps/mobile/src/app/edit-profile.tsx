import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { useAuth } from '../auth/AuthContext';
import { AuthShell } from '../components/AuthShell';
import { Button } from '../components/Button';
import { FormField } from '../components/FormField';
import { Notice } from '../components/Notice';
import { ProfilePhoto } from '../components/ProfilePhoto';
import { getMyProfile, getProfileCatalog, updateMyProfile, type CatalogEntry, type ParticipantProfile, type ProfileFields } from '../services/profileApi';
import { colors, radius } from '../theme';

type ExperienceForm = { roleTitle: string; organisation: string; durationMonths: string };
const emptyExperience = (): ExperienceForm => ({ roleTitle: '', organisation: '', durationMonths: '' });

export default function EditProfileScreen() {
  const { authenticatedFetch } = useAuth();
  const [profile, setProfile] = useState<ParticipantProfile>();
  const [form, setForm] = useState<Record<string, string>>({});
  const [experienceForms, setExperienceForms] = useState<ExperienceForm[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savedSection, setSavedSection] = useState<'personal' | 'role'>();
  const [catalogs, setCatalogs] = useState<Record<string, CatalogEntry[]>>();
  const [catalogError, setCatalogError] = useState('');
  const [selections, setSelections] = useState<Partial<ProfileFields>>({});
  const roleCode = profile?.roleCode;
  useEffect(() => {
    if (!roleCode || roleCode === 'founder') return;
    const lists = roleCode === 'investor' ? ['industry', 'business_stage', 'risk_level'] : ['skill', 'skill_proficiency'];
    let active = true;
    void Promise.all(lists.map(async (list) => [list, await getProfileCatalog(authenticatedFetch, list)] as const))
      .then((entries) => { if (active) setCatalogs(Object.fromEntries(entries)); })
      .catch((issue: Error) => { if (active) setCatalogError(issue.message); });
    return () => { active = false; };
  }, [authenticatedFetch, roleCode]);
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  useEffect(() => { void getMyProfile(authenticatedFetch).then((value) => { setProfile(value); const f = value.profileFields; setForm({ displayName: f.displayName ?? '', bio: f.bio ?? '', investorType: f.investorType ?? '', availableAmount: f.availableAmount ?? '', minAmount: f.minAmount ?? '', maxAmount: f.maxAmount ?? '', locationPreference: f.locationPreference ?? '', involvementLevel: f.involvementLevel ?? '', availabilityHoursPerWeek: f.availabilityHoursPerWeek?.toString() ?? '', availableFrom: f.availableFrom ?? '', compensationType: f.compensationType ?? '', compensationMin: f.compensationMin ?? '', compensationMax: f.compensationMax ?? '', equityPct: f.equityPct ?? '' }); setExperienceForms((f.experiences ?? []).map((item) => ({ roleTitle: item.roleTitle, organisation: item.organisation ?? '', durationMonths: item.durationMonths?.toString() ?? '' }))); }).catch((e) => setError(e.message)).finally(() => setLoading(false)); }, [authenticatedFetch]);
  const set = (key: string, value: string) => { setForm((current) => ({ ...current, [key]: value })); setFieldErrors((current) => ({ ...current, [key]: '' })); };
  const nullable = (value: string) => value.trim() || null;
  const money = (key: string, label: string) => (
    <MoneyField label={label} value={form[key]} error={fieldErrors[key]} onChange={(value) => set(key, value)} />
  );
  const setExperience = (index: number, key: keyof ExperienceForm, value: string) => setExperienceForms((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, [key]: value } : item));
  function moveExperience(index: number, offset: number) {
    setFieldErrors({});
    setSavedSection(undefined);
    setExperienceForms((current) => {
      const target = index + offset;
      if (target < 0 || target >= current.length) return current;
      const next = [...current];
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  }
  async function save(section: 'personal' | 'role') {
    if (!profile || saving) return;
    setSaving(true); setSavedSection(undefined); setError(''); setFieldErrors({});
    const fields: Partial<ProfileFields> = section === 'personal'
      ? { displayName: nullable(form.displayName), bio: nullable(form.bio) }
      : {};
    if (section === 'role') {
    Object.assign(fields, selections);
    const experiences = experienceForms.map((item) => ({ roleTitle: item.roleTitle.trim(), organisation: nullable(item.organisation), durationMonths: item.durationMonths ? Number(item.durationMonths) : null }));
    if (profile.roleCode === 'founder') fields.experiences = experiences.map(({ roleTitle, durationMonths }) => ({ roleTitle, durationMonths }));
    if (profile.roleCode === 'investor') Object.assign(fields, { investorType: nullable(form.investorType), availableAmount: nullable(form.availableAmount), minAmount: nullable(form.minAmount), maxAmount: nullable(form.maxAmount), locationPreference: nullable(form.locationPreference), involvementLevel: nullable(form.involvementLevel) });
    if (profile.roleCode === 'professional') Object.assign(fields, { availabilityHoursPerWeek: form.availabilityHoursPerWeek ? Number(form.availabilityHoursPerWeek) : null, availableFrom: nullable(form.availableFrom), compensationType: nullable(form.compensationType), compensationMin: nullable(form.compensationMin), compensationMax: nullable(form.compensationMax), equityPct: nullable(form.equityPct), experiences });
    }
    try { await updateMyProfile(authenticatedFetch, fields, profile.roleCode); setSavedSection(section); }
    catch (e) { const issue = e as Error & { fieldErrors?: Record<string, string> }; setError(issue.message); setFieldErrors(issue.fieldErrors ?? {}); }
    finally { setSaving(false); }
  }
  return <AuthShell compact eyebrow="Participant profile" title="Edit profile" subtitle="Only fields defined for your enrolled role are accepted by the server.">
    {loading ? <ActivityIndicator color={colors.evergreen} /> : null}
    {error ? <Notice tone="error" title="Profile update failed" message={error} /> : null}
    {!loading && profile ? <View style={styles.form}>
      <ProfilePhoto editable />
      <FormField label="Display name" value={form.displayName} error={fieldErrors.displayName} onChangeText={(v) => set('displayName', v)} />
      <FormField label="Bio / background" value={form.bio} error={fieldErrors.bio} onChangeText={(v) => set('bio', v)} multiline numberOfLines={4} />
      <Button label="Save personal details" disabled={saving} onPress={() => void save('personal')} />
      {profile.roleCode === 'investor' ? <>
        <Choice label="Investor type" value={form.investorType} options={[['large', 'Large'], ['small_micro', 'Small / Micro']]} onChange={(v) => set('investorType', v)} />
        {money('availableAmount', 'Available amount')}
        {money('minAmount', 'Minimum amount')}
        {money('maxAmount', 'Maximum amount')}
        <FormField label="Location preference" value={form.locationPreference} onChangeText={(v) => set('locationPreference', v)} />
        <FormField label="Involvement level" value={form.involvementLevel} onChangeText={(v) => set('involvementLevel', v)} />
        {catalogs ? <>
          <Text style={styles.section}>Preferred industries</Text>
          {catalogs.industry?.map(({code, label}) => {
            const current = selections.industries ?? profile.profileFields.industries ?? [];
            const selected = current.includes(code);
            return <Button key={code} label={selected ? `Remove ${label}` : `Add ${label}`} variant="secondary" disabled={saving}
              onPress={() => setSelections({ ...selections, industries: selected ? current.filter((item) => item !== code) : [...current, code] })} />;
          })}
          <Choice label="Business stage" value={selections.stagePreference === undefined ? profile.profileFields.stagePreference ?? '' : selections.stagePreference ?? ''}
            options={[['', 'No preference'], ...(catalogs.business_stage ?? []).map(({ code, label }): [string, string] => [code, label])]} onChange={(code) => { if (!saving) setSelections({ ...selections, stagePreference: code || null }); }} />
          <Choice label="Risk preference" value={selections.riskPreference === undefined ? profile.profileFields.riskPreference ?? '' : selections.riskPreference ?? ''}
            options={[['', 'No preference'], ...(catalogs.risk_level ?? []).map(({ code, label }): [string, string] => [code, label])]} onChange={(code) => { if (!saving) setSelections({ ...selections, riskPreference: code || null }); }} />
        </> : null}
      </> : null}
      {profile.roleCode === 'professional' ? <>
        <FormField label="Availability hours per week" keyboardType="number-pad" value={form.availabilityHoursPerWeek} error={fieldErrors.availabilityHoursPerWeek} onChangeText={(v) => set('availabilityHoursPerWeek', v)} />
        <FormField label="Available from (YYYY-MM-DD)" value={form.availableFrom} error={fieldErrors.availableFrom} onChangeText={(v) => set('availableFrom', v)} />
        <Choice label="Compensation type" value={form.compensationType} options={[['salary', 'Salary'], ['equity', 'Equity'], ['hybrid', 'Hybrid']]} onChange={(v) => set('compensationType', v)} />
        {money('compensationMin', 'Minimum compensation')}
        {money('compensationMax', 'Maximum compensation')}
        <FormField label="Equity percent" keyboardType="decimal-pad" value={form.equityPct} error={fieldErrors.equityPct} onChangeText={(v) => set('equityPct', v)} />
        {catalogs?.skill?.map(({ code, label }) => {
          const current = selections.skills ?? profile.profileFields.skills ?? [];
          return <Choice key={code} label={label} value={current.find((item) => item.code === code)?.proficiency ?? ''}
            options={[['', 'Not selected'], ...(catalogs.skill_proficiency ?? []).map((item): [string, string] => [item.code, item.label])]}
            onChange={(proficiency) => {
              if (saving) return;
              const others = current.filter((item) => item.code !== code);
              setSelections({ ...selections, skills: proficiency ? [...others, { code, proficiency }] : others });
            }} />;
        })}
      </> : null}
      {profile.roleCode !== 'investor' ? <>
        <Text style={styles.section}>Structured experience</Text>
        {experienceForms.length ? experienceForms.map((experience, index) => <View key={index} style={styles.experienceCard}>
          <Text style={styles.experienceHeading}>Experience {index + 1}</Text>
          <FormField label="Role title" value={experience.roleTitle} error={fieldErrors[`experiences[${index}].roleTitle`]} onChangeText={(v) => setExperience(index, 'roleTitle', v)} />
          {profile.roleCode === 'professional' ? <FormField label="Organisation" value={experience.organisation} error={fieldErrors[`experiences[${index}].organisation`]} onChangeText={(v) => setExperience(index, 'organisation', v)} /> : null}
          <FormField label="Duration in months" keyboardType="number-pad" value={experience.durationMonths} error={fieldErrors[`experiences[${index}].durationMonths`]} onChangeText={(v) => setExperience(index, 'durationMonths', v)} />
          <Button label="Move up" disabled={saving || index === 0} onPress={() => moveExperience(index, -1)} variant="ghost" />
          <Button label="Move down" disabled={saving || index === experienceForms.length - 1} onPress={() => moveExperience(index, 1)} variant="ghost" />
          <Button label="Remove experience" onPress={() => setExperienceForms((current) => current.filter((_, itemIndex) => itemIndex !== index))} variant="ghost" />
        </View>) : <Text style={styles.empty}>No experience entries. Add one if applicable.</Text>}
        <Button label="Add experience" disabled={experienceForms.length >= 20} onPress={() => setExperienceForms((current) => [...current, emptyExperience()])} variant="secondary" />
      </> : null}
      {catalogError ? <Notice tone="error" title="Reference lists unavailable" message={catalogError} /> : null}
      <Button label="Save role details" disabled={saving} onPress={() => void save('role')} />
      {savedSection ? <Text accessibilityLiveRegion="polite">{savedSection === 'personal' ? 'Personal details saved.' : 'Role details saved.'}</Text> : null}
    </View> : null}
    <Button label="Back to profile" disabled={saving} onPress={() => router.replace('/profile')} variant="ghost" />
  </AuthShell>;
}

function MoneyField({ label, value, error, onChange }: { label: string; value: string; error?: string; onChange(value: string): void }) {
  const [focused, setFocused] = useState(false);
  const formatted = value.replace(/^\d+/, (integer) => integer.replace(/\B(?=(\d{3})+(?!\d))/g, ','));
  return <FormField label={`${label} (৳)`} keyboardType="decimal-pad" value={focused ? value : formatted}
    error={error} onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
    onChangeText={(text) => onChange(text.replace(/,/g, ''))} />;
}

function Choice({ label, value, options, onChange }: { label: string; value: string; options: [string, string][]; onChange(value: string): void }) {
  return <View style={styles.choice}><Text style={styles.section}>{label}</Text><View style={styles.choiceRow}>{options.map(([key, text]) => <Pressable accessibilityRole="radio" accessibilityState={{ checked: value === key }} key={key} onPress={() => onChange(key)} style={[styles.choiceButton, value === key && styles.choiceSelected]}><Text style={[styles.choiceText, value === key && styles.choiceTextSelected]}>{text}</Text></Pressable>)}</View></View>;
}
const styles = StyleSheet.create({ form: { gap: 16 }, section: { color: colors.ink, fontSize: 17, fontWeight: '800', marginTop: 4 }, choice: { gap: 8 }, choiceRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 }, choiceButton: { backgroundColor: colors.paper, borderColor: colors.border, borderRadius: radius.medium, borderWidth: 1.5, paddingHorizontal: 14, paddingVertical: 11 }, choiceSelected: { backgroundColor: colors.evergreen, borderColor: colors.evergreen }, choiceText: { color: colors.ink, fontWeight: '700' }, choiceTextSelected: { color: colors.white }, experienceCard: { backgroundColor: colors.paper, borderColor: colors.border, borderRadius: radius.medium, borderWidth: 1, gap: 12, padding: 16 }, experienceHeading: { color: colors.ink, fontSize: 15, fontWeight: '800' }, empty: { color: colors.inkMuted, fontSize: 14, lineHeight: 20 } });
