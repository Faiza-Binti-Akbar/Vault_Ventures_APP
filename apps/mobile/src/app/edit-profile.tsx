import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { useAuth } from '../auth/AuthContext';
import { AuthShell } from '../components/AuthShell';
import { Button } from '../components/Button';
import { FormField } from '../components/FormField';
import { Notice } from '../components/Notice';
import { getMyProfile, updateMyProfile, type ParticipantProfile, type ProfileFields } from '../services/profileApi';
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
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  useEffect(() => { void getMyProfile(authenticatedFetch).then((value) => { setProfile(value); const f = value.profileFields; setForm({ displayName: f.displayName ?? '', bio: f.bio ?? '', investorType: f.investorType ?? '', availableAmount: f.availableAmount ?? '', minAmount: f.minAmount ?? '', maxAmount: f.maxAmount ?? '', locationPreference: f.locationPreference ?? '', involvementLevel: f.involvementLevel ?? '', availabilityHoursPerWeek: f.availabilityHoursPerWeek?.toString() ?? '', availableFrom: f.availableFrom ?? '', compensationType: f.compensationType ?? '', compensationMin: f.compensationMin ?? '', compensationMax: f.compensationMax ?? '', equityPct: f.equityPct ?? '' }); setExperienceForms((f.experiences ?? []).map((item) => ({ roleTitle: item.roleTitle, organisation: item.organisation ?? '', durationMonths: item.durationMonths?.toString() ?? '' }))); }).catch((e) => setError(e.message)).finally(() => setLoading(false)); }, [authenticatedFetch]);
  const set = (key: string, value: string) => { setForm((current) => ({ ...current, [key]: value })); setFieldErrors((current) => ({ ...current, [key]: '' })); };
  const nullable = (value: string) => value.trim() || null;
  const setExperience = (index: number, key: keyof ExperienceForm, value: string) => setExperienceForms((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, [key]: value } : item));
  async function save() {
    if (!profile) return;
    setSaving(true); setError(''); setFieldErrors({});
    const fields: Partial<ProfileFields> = { displayName: nullable(form.displayName), bio: nullable(form.bio) };
    const experiences = experienceForms.map((item) => ({ roleTitle: item.roleTitle.trim(), organisation: nullable(item.organisation), durationMonths: item.durationMonths ? Number(item.durationMonths) : null }));
    if (profile.roleCode === 'founder') fields.experiences = experiences.map(({ roleTitle, durationMonths }) => ({ roleTitle, durationMonths }));
    if (profile.roleCode === 'investor') Object.assign(fields, { investorType: nullable(form.investorType), availableAmount: nullable(form.availableAmount), minAmount: nullable(form.minAmount), maxAmount: nullable(form.maxAmount), locationPreference: nullable(form.locationPreference), involvementLevel: nullable(form.involvementLevel) });
    if (profile.roleCode === 'professional') Object.assign(fields, { availabilityHoursPerWeek: form.availabilityHoursPerWeek ? Number(form.availabilityHoursPerWeek) : null, availableFrom: nullable(form.availableFrom), compensationType: nullable(form.compensationType), compensationMin: nullable(form.compensationMin), compensationMax: nullable(form.compensationMax), equityPct: nullable(form.equityPct), experiences });
    try { await updateMyProfile(authenticatedFetch, fields); router.replace('/profile'); }
    catch (e) { const issue = e as Error & { fieldErrors?: Record<string, string> }; setError(issue.message); setFieldErrors(issue.fieldErrors ?? {}); setSaving(false); }
  }
  return <AuthShell compact eyebrow="Participant profile" title="Edit profile" subtitle="Only fields defined for your enrolled role are accepted by the server.">
    {loading ? <ActivityIndicator color={colors.evergreen} /> : null}
    {error ? <Notice tone="error" title="Profile update failed" message={error} /> : null}
    {!loading && profile ? <View style={styles.form}>
      <FormField label="Display name" value={form.displayName} error={fieldErrors.displayName} onChangeText={(v) => set('displayName', v)} />
      <FormField label="Bio / background" value={form.bio} error={fieldErrors.bio} onChangeText={(v) => set('bio', v)} multiline numberOfLines={4} />
      {profile.roleCode === 'investor' ? <>
        <Choice label="Investor type" value={form.investorType} options={[['large', 'Large'], ['small_micro', 'Small / Micro']]} onChange={(v) => set('investorType', v)} />
        <FormField label="Available amount (BDT)" keyboardType="decimal-pad" value={form.availableAmount} error={fieldErrors.availableAmount} onChangeText={(v) => set('availableAmount', v)} />
        <FormField label="Minimum amount (BDT)" keyboardType="decimal-pad" value={form.minAmount} error={fieldErrors.minAmount} onChangeText={(v) => set('minAmount', v)} />
        <FormField label="Maximum amount (BDT)" keyboardType="decimal-pad" value={form.maxAmount} error={fieldErrors.maxAmount} onChangeText={(v) => set('maxAmount', v)} />
        <FormField label="Location preference" value={form.locationPreference} onChangeText={(v) => set('locationPreference', v)} />
        <FormField label="Involvement level" value={form.involvementLevel} onChangeText={(v) => set('involvementLevel', v)} />
        <Notice tone="demo" title="Reference preferences pending" message="Industry, risk and business-stage lists are not enabled until their approved reference values exist." />
      </> : null}
      {profile.roleCode === 'professional' ? <>
        <FormField label="Availability hours per week" keyboardType="number-pad" value={form.availabilityHoursPerWeek} error={fieldErrors.availabilityHoursPerWeek} onChangeText={(v) => set('availabilityHoursPerWeek', v)} />
        <FormField label="Available from (YYYY-MM-DD)" value={form.availableFrom} error={fieldErrors.availableFrom} onChangeText={(v) => set('availableFrom', v)} />
        <Choice label="Compensation type" value={form.compensationType} options={[['salary', 'Salary'], ['equity', 'Equity'], ['hybrid', 'Hybrid']]} onChange={(v) => set('compensationType', v)} />
        <FormField label="Minimum compensation (BDT)" keyboardType="decimal-pad" value={form.compensationMin} error={fieldErrors.compensationMin} onChangeText={(v) => set('compensationMin', v)} />
        <FormField label="Maximum compensation (BDT)" keyboardType="decimal-pad" value={form.compensationMax} error={fieldErrors.compensationMax} onChangeText={(v) => set('compensationMax', v)} />
        <FormField label="Equity percent" keyboardType="decimal-pad" value={form.equityPct} error={fieldErrors.equityPct} onChangeText={(v) => set('equityPct', v)} />
        <Notice tone="demo" title="Skill list pending" message="Skills cannot be selected until the shared approved Skill reference list is available." />
      </> : null}
      {profile.roleCode !== 'investor' ? <>
        <Text style={styles.section}>Structured experience</Text>
        {experienceForms.length ? experienceForms.map((experience, index) => <View key={index} style={styles.experienceCard}>
          <Text style={styles.experienceHeading}>Experience {index + 1}</Text>
          <FormField label="Role title" value={experience.roleTitle} error={fieldErrors[`experiences[${index}].roleTitle`]} onChangeText={(v) => setExperience(index, 'roleTitle', v)} />
          {profile.roleCode === 'professional' ? <FormField label="Organisation" value={experience.organisation} error={fieldErrors[`experiences[${index}].organisation`]} onChangeText={(v) => setExperience(index, 'organisation', v)} /> : null}
          <FormField label="Duration in months" keyboardType="number-pad" value={experience.durationMonths} error={fieldErrors[`experiences[${index}].durationMonths`]} onChangeText={(v) => setExperience(index, 'durationMonths', v)} />
          <Button label="Remove experience" onPress={() => setExperienceForms((current) => current.filter((_, itemIndex) => itemIndex !== index))} variant="ghost" />
        </View>) : <Text style={styles.empty}>No experience entries. Add one if applicable.</Text>}
        <Button label="Add experience" disabled={experienceForms.length >= 20} onPress={() => setExperienceForms((current) => [...current, emptyExperience()])} variant="secondary" />
      </> : null}
      <Button label="Save profile" loading={saving} onPress={() => void save()} />
    </View> : null}
    <Button label="Cancel" onPress={() => router.replace('/profile')} variant="ghost" />
  </AuthShell>;
}

function Choice({ label, value, options, onChange }: { label: string; value: string; options: [string, string][]; onChange(value: string): void }) {
  return <View style={styles.choice}><Text style={styles.section}>{label}</Text><View style={styles.choiceRow}>{options.map(([key, text]) => <Pressable accessibilityRole="radio" accessibilityState={{ checked: value === key }} key={key} onPress={() => onChange(key)} style={[styles.choiceButton, value === key && styles.choiceSelected]}><Text style={[styles.choiceText, value === key && styles.choiceTextSelected]}>{text}</Text></Pressable>)}</View></View>;
}
const styles = StyleSheet.create({ form: { gap: 16 }, section: { color: colors.ink, fontSize: 17, fontWeight: '800', marginTop: 4 }, choice: { gap: 8 }, choiceRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 }, choiceButton: { backgroundColor: colors.paper, borderColor: colors.border, borderRadius: radius.medium, borderWidth: 1.5, paddingHorizontal: 14, paddingVertical: 11 }, choiceSelected: { backgroundColor: colors.evergreen, borderColor: colors.evergreen }, choiceText: { color: colors.ink, fontWeight: '700' }, choiceTextSelected: { color: colors.white }, experienceCard: { backgroundColor: colors.paper, borderColor: colors.border, borderRadius: radius.medium, borderWidth: 1, gap: 12, padding: 16 }, experienceHeading: { color: colors.ink, fontSize: 15, fontWeight: '800' }, empty: { color: colors.inkMuted, fontSize: 14, lineHeight: 20 } });
