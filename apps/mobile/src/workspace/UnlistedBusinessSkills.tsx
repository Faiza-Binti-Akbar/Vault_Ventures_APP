import { useState } from 'react';
import { Text, View } from 'react-native';
import { Button } from '../components/Button';
import { FormField } from '../components/FormField';
import { colors } from '../theme';

export function UnlistedBusinessSkills({ values, catalogueCount, disabled, onChange }: {
  values: string[]; catalogueCount: number; disabled: boolean; onChange: (values: string[]) => void;
}) {
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  function add() {
    const label = name.normalize('NFKC').trim().replace(/\s+/gu, ' ');
    if (!label || [...label].length > 120 || /[\p{Cc}\p{Cf}]/u.test(label) || values.some(value => value.toLowerCase() === label.toLowerCase())) {
      setError('Enter a distinct skill name, up to 120 characters.'); return;
    }
    if (values.length + catalogueCount >= 50) { setError('Keep all required skills within 50.'); return; }
    onChange([...values, label]); setName(''); setError('');
  }
  return <View style={{ gap: 8 }}>
    <Text style={{ color: colors.ink, fontWeight: '700' }}>Skills not in the catalogue</Text>
    <Text style={{ color: colors.inkMuted }}>Preserve specialist expertise here. These Business-specific entries do not create global catalogue items or automatic matches.</Text>
    {values.map(value => <View key={value} style={{ gap: 4 }}><Text style={{ color: colors.ink }}>{value} · Unlisted</Text>
      <Button label={`Remove unlisted ${value}`} variant="ghost" disabled={disabled} onPress={() => onChange(values.filter(item => item !== value))} /></View>)}
    <FormField label="Unlisted skill name" value={name} onChangeText={setName} editable={!disabled} maxLength={120} error={error} />
    <Button label="Add unlisted skill" variant="secondary" disabled={disabled || !name.trim() || values.length + catalogueCount >= 50} onPress={add} />
  </View>;
}
