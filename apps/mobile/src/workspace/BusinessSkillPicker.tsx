import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { FormField } from '../components/FormField';
import type { RequiredSkill } from '../services/businessApi';
import type { CatalogEntry } from '../services/profileApi';
import { colors, radius } from '../theme';

export function BusinessSkillPicker({ selected, catalogue, disabled, error, onChange, limit = 50 }: {
  selected: RequiredSkill[];
  catalogue: CatalogEntry[];
  disabled: boolean;
  error?: string;
  onChange: (skills: RequiredSkill[]) => void;
  limit?: number;
}) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const needle = query.trim().toLowerCase();
  const matches = catalogue.filter(({ code, label }) =>
    !selected.some((skill) => skill.code === code) && label.toLowerCase().includes(needle));
  return <View style={styles.picker}>
    <Text accessibilityRole="header" style={styles.title}>Required skills</Text>
    <Text style={styles.hint}>{selected.length} catalogue skills selected (50 total including unlisted)</Text>
    <View style={styles.chips}>
      {selected.map((skill) => <Pressable key={skill.code} accessibilityRole="button"
        accessibilityLabel={`Remove ${skill.label}`} disabled={disabled} style={styles.chip}
        onPress={() => onChange(selected.filter(({ code }) => code !== skill.code))}>
        <Text style={styles.label}>{skill.label}{skill.active ? '' : ' (inactive)'} ×</Text>
      </Pressable>)}
    </View>
    <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} disabled={disabled}
      onPress={() => { setOpen(!open); setQuery(''); }} style={styles.row}>
      <Text style={styles.label}>{open ? 'Close skill catalogue' : '+ Browse skill catalogue'}</Text>
    </Pressable>
    {open && <>
      <FormField label="Search skills" value={query} onChangeText={setQuery} editable={!disabled} maxLength={120} refined />
      {matches.length === 0 && <Text style={styles.hint}>No matching skills.</Text>}
      {matches.map((skill) => <Pressable key={skill.code} accessibilityRole="button"
        disabled={disabled || selected.length >= limit} accessibilityLabel={`Add ${skill.label}`}
        onPress={() => onChange([...selected, { ...skill, active: true }])} style={styles.row}>
        <Text style={styles.label}>{skill.label}</Text>
      </Pressable>)}
    </>}
    {!!error && <Text accessibilityLiveRegion="polite" style={styles.error}>{error}</Text>}
  </View>;
}

const styles = StyleSheet.create({
  picker: { gap: 8 },
  title: { fontSize: 16, fontWeight: '800', color: colors.ink },
  hint: { fontSize: 13, color: colors.inkMuted },
  chips: { flexDirection: 'row', gap: 6, flexWrap: 'wrap' },
  chip: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 12, borderRadius: radius.small, backgroundColor: colors.mint, maxWidth: '100%' },
  row: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  label: { color: colors.evergreenDark, fontWeight: '700' },
  error: { color: colors.danger, fontSize: 13 },
});
