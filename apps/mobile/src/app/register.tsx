import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { AuthShell } from '../components/AuthShell';
import { Button } from '../components/Button';
import { FormField } from '../components/FormField';
import { Notice } from '../components/Notice';
import { getSignupResources, registerParticipant, RegistrationApiError, type SignupResources } from '../services/authApi';
import { colors, radius } from '../theme';
import { validateEmail } from '../utils/validation';

const roles = [
  { code: 'founder', name: 'Founder', description: 'Build a venture and connect with potential partners.' },
  { code: 'investor', name: 'Investor', description: 'Discover ventures aligned with your investment interests.' },
  { code: 'professional', name: 'Skilled Professional', description: 'Bring your expertise to growing ventures.' },
] as const;
const headings = ['Choose your starting role', 'Set up your account', 'Tell us about your work', 'Review and create account'];
const labels: Record<string, string> = {
  name: 'Full name', email: 'Email address', phone: 'Phone number', location: 'Location', password: 'Password',
  confirmation: 'Confirm password', occupation: 'Current occupation', industry: 'Industry', experience: 'Relevant experience',
  investorType: 'Investor category', minAmount: 'Minimum budget (BDT)', maxAmount: 'Maximum budget (BDT)',
  industries: 'Preferred industries', stage: 'Preferred business stage', title: 'Professional title',
  skills: 'Primary skills', level: 'Experience level', hours: 'Availability (hours per week)', availableFrom: 'Available from (YYYY-MM-DD)',
};
const personal = ['name', 'email', 'phone', 'location', 'password', 'confirmation'];
const roleFields = {
  founder: ['occupation', 'industry', 'experience'],
  investor: ['investorType', 'minAmount', 'maxAmount', 'industries', 'stage'],
  professional: ['title', 'skills', 'level', 'hours', 'availableFrom'],
};
const listByField: Record<string, string> = { industry: 'industry', industries: 'industry', stage: 'business_stage', skills: 'skill', level: 'skill_proficiency' };
type Role = typeof roles[number]['code'];

export default function RegisterScreen() {
  const [step, setStep] = useState(0);
  const [role, setRole] = useState<Role>();
  const [fields, setFields] = useState<Record<string, string>>({});
  const [multiple, setMultiple] = useState<Record<string, string[]>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [resources, setResources] = useState<SignupResources>();
  const [resourceFailed, setResourceFailed] = useState(false);
  const [resourceAttempt, setResourceAttempt] = useState(0);
  const [accepted, setAccepted] = useState<Record<string, boolean>>({});
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [requestError, setRequestError] = useState('');
  const [busy, setBusy] = useState(false);
  const [created, setCreated] = useState(false);
  const submitting = useRef(false);

  useEffect(() => {
    let active = true;
    void getSignupResources().then((value) => {
      if (active) { setResources(value); setAccepted({}); }
    }).catch(() => { if (active) setResourceFailed(true); });
    return () => { active = false; };
  }, [resourceAttempt]);

  const value = (key: string) => fields[key]?.trim() ?? '';
  function update(key: string, text: string) {
    setFields((current) => ({ ...current, [key]: text }));
    setErrors((current) => ({ ...current, [key]: '' }));
  }
  function validate(index: number) {
    const result: Record<string, string> = {};
    const keys = index === 1 ? personal : index === 2 && role ? roleFields[role] : [];
    for (const key of keys) {
      if ((key === 'skills' || key === 'industries') ? !multiple[key]?.length : !value(key)) result[key] = 'Required.';
    }
    if (index === 1) {
      const email = validateEmail(value('email'));
      if (email) result.email = email;
      if (!/^\+[1-9]\d{7,14}$/.test(value('phone'))) result.phone = 'Use international format, for example +880 followed by the local number.';
      const password = fields.password ?? '';
      if (password.length < 12 || !/[A-Z]/.test(password) || !/[a-z]/.test(password) || !/[0-9]/.test(password)) {
        result.password = 'Use at least 12 characters with uppercase, lowercase and a number.';
      }
      if (password !== fields.confirmation) result.confirmation = 'Passwords do not match.';
    }
    if (index === 2 && role === 'investor') {
      const amount = /^\d{1,13}(\.\d{1,2})?$/;
      if (!amount.test(value('minAmount'))) result.minAmount = 'Enter a valid BDT amount.';
      if (!amount.test(value('maxAmount')) || Number(value('maxAmount')) < Number(value('minAmount'))) result.maxAmount = 'Enter a valid amount at least as large as the minimum.';
    }
    if (index === 2 && role === 'professional') {
      if (!/^\d{1,3}$/.test(value('hours')) || Number(value('hours')) > 168) result.hours = 'Enter 0 to 168 whole hours.';
      const date = new Date(value('availableFrom') + 'T00:00:00Z');
      if (!/^\d{4}-\d{2}-\d{2}$/.test(value('availableFrom')) || Number.isNaN(date.getTime()) ||
          date.toISOString().slice(0, 10) !== value('availableFrom') || value('availableFrom') < '1000-01-01') result.availableFrom = 'Enter a valid date.';
    }
    return result;
  }

  function go(index: number) { setStep(index); setErrors({}); setRequestError(''); }

  async function submit() {
    if (submitting.current || !role || !resources || created) return;
    for (const index of [1, 2]) {
      const invalid = validate(index);
      if (Object.keys(invalid).length) { go(index); setErrors(invalid); return; }
    }
    if (resources.documents.length !== 2 || resources.documents.some((document) => !accepted[document.documentCode])) {
      setRequestError('Read and accept both documents to create an account.'); return;
    }
    const details = Object.fromEntries(['name', 'phone', 'location', ...roleFields[role]].map((key) => [
      key, key === 'hours' ? Number(value(key)) : multiple[key] ?? value(key),
    ]));
    submitting.current = true;
    setBusy(true);
    setRequestError('');
    try {
      await registerParticipant({ role, email: value('email'), password: fields.password, details,
        consents: resources.documents.map(({ documentCode, version }) => ({ documentCode, version })) });
      setFields({}); setMultiple({}); setCreated(true);
    } catch (error) {
      if (error instanceof RegistrationApiError) {
        const keys = Object.keys(error.fieldErrors);
        const target = keys.some((key) => personal.includes(key)) ? 1 : keys.some((key) => roleFields[role].includes(key)) ? 2 : 3;
        setStep(target); setErrors(error.fieldErrors);
        setRequestError(error.status === 409
          ? 'Registration could not be completed. Review your email address in Personal details, or sign in if you already have an account.'
          : error.message);
      } else setRequestError('Registration could not be completed. Please try again.');
    } finally { submitting.current = false; setBusy(false); }
  }

  function choices(key: string) {
    return key === 'investorType' ? [{ code: 'large', label: 'Large' }, { code: 'small_micro', label: 'Small / Micro' }]
      : resources?.catalogs[listByField[key]] ?? [];
  }

  function field(key: string) {
    if (listByField[key] || key === 'investorType') {
      const multi = key === 'skills' || key === 'industries';
      return <View key={key} style={styles.group}><Text style={styles.label}>{labels[key]}</Text>
        <View style={styles.choices}>{choices(key).map(({ code, label }) => {
          const selected = multi ? multiple[key]?.includes(code) : value(key) === code;
          return <Pressable key={code} accessibilityRole={multi ? 'checkbox' : 'radio'} accessibilityState={{ checked: Boolean(selected) }}
            onPress={() => {
              if (!multi) update(key, code);
              else {
                setMultiple((current) => ({ ...current, [key]: selected ? current[key].filter((item) => item !== code) : [...(current[key] ?? []), code] }));
                setErrors((current) => ({ ...current, [key]: '' }));
              }
            }} style={[styles.choice, selected && styles.selected]}><Text style={styles.label}>{selected ? '✓ ' : ''}{label}</Text></Pressable>;
        })}</View>
        {errors[key] ? <Text accessibilityLiveRegion="polite" style={styles.error}>{errors[key]}</Text> : null}
      </View>;
    }
    return <FormField key={key} label={labels[key]} value={fields[key] ?? ''} error={errors[key]} onChangeText={(text) => update(key, text)}
      password={key === 'password' || key === 'confirmation'} autoComplete={key === 'email' ? 'email' : key === 'password' || key === 'confirmation' ? 'new-password' : undefined}
      multiline={key === 'experience'} maxLength={{ name: 120, occupation: 120, location: 160, title: 120, experience: 2000, phone: 24 }[key]}
      keyboardType={key === 'email' ? 'email-address' : key === 'phone' ? 'phone-pad' : key.includes('Amount') ? 'decimal-pad' : key === 'hours' ? 'number-pad' : 'default'} />;
  }

  if (created) return <AuthShell compact title="Your account is ready" subtitle="Your account is at Tier 0. Email and phone remain unverified.">
    <Button label="Continue to sign in" onPress={() => router.replace('/login')} />
  </AuthShell>;

  const currentRole = roles.find((item) => item.code === role);
  return <AuthShell compact eyebrow={`Participant registration · Step ${step + 1} of 4`} title={headings[step]}
    subtitle={step === 0 ? 'Choose how you want to begin.' : currentRole?.name ?? 'Local university demonstration'}>
    <View style={styles.group}>
      <View style={styles.progress} accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 4, now: step + 1 }}>
        {headings.map((heading, index) => <View key={heading} style={[styles.segment, index <= step && styles.filled]} />)}
      </View>
      {step === 0 ? roles.map((item) => <Pressable key={item.code} accessibilityRole="radio"
        accessibilityState={{ checked: role === item.code }} onPress={() => setRole(item.code)}
        style={[styles.card, role === item.code && styles.selected]}>
        <Text style={styles.role}>{role === item.code ? '✓ ' : ''}{item.name}</Text><Text style={styles.body}>{item.description}</Text>
      </Pressable>) : null}
      {step === 1 ? <><Text style={styles.body}>Use demo contact details. Passwords need at least 12 characters, uppercase, lowercase and a number.</Text>{personal.map(field)}</> : null}
      {step === 2 && role && resources ? roleFields[role].map(field) : null}
      {step >= 2 && !resources ? resourceFailed ? <>
        <Notice tone="error" title="Registration information unavailable" message="Check your connection and try loading the signup information again." />
        <Button label="Try again" onPress={() => { setResourceFailed(false); setResourceAttempt((attempt) => attempt + 1); }} />
      </> : <Text accessibilityLiveRegion="polite" style={styles.body}>Loading registration information…</Text> : null}
      {step === 3 && role ? <>
        <View style={styles.card}>
          <Text style={styles.role}>Account information</Text>
          {personal.slice(0, 4).map((key) => <Text key={key} style={styles.body}>{labels[key]}: {value(key)}</Text>)}
          <Button label="Edit account information" variant="ghost" disabled={busy} onPress={() => go(1)} />
        </View>
        <View style={styles.card}>
          <Text style={styles.role}>{currentRole?.name}</Text>
          {roleFields[role].map((key) => <Text key={key} style={styles.body}>{labels[key]}: {(multiple[key] ?? [value(key)]).map((code) => choices(key).find((item) => item.code === code)?.label ?? code).join(', ')}</Text>)}
          <Button label="Edit role information" variant="ghost" disabled={busy} onPress={() => go(2)} />
          <Button label="Change starting role" variant="ghost" disabled={busy} onPress={() => go(0)} />
        </View>
        {resources?.documents.map((document) => <View style={styles.card} key={document.documentCode}>
          <Button label={`${expanded[document.documentCode] ? 'Hide' : 'Read'} ${document.title}`} variant="ghost" onPress={() => setExpanded((current) => ({ ...current, [document.documentCode]: !current[document.documentCode] }))} />
          {expanded[document.documentCode] ? <Text style={styles.body}>{document.body}</Text> : null}
          <Pressable style={styles.choice} accessibilityRole="checkbox" disabled={busy} accessibilityState={{ checked: Boolean(accepted[document.documentCode]), disabled: busy }}
            onPress={() => setAccepted((current) => ({ ...current, [document.documentCode]: !current[document.documentCode] }))}>
            <Text style={styles.label}>{accepted[document.documentCode] ? '☑' : '☐'} I accept {document.title} ({document.version})</Text>
          </Pressable>
        </View>)}
      </> : null}
      {requestError ? <Notice tone="error" title="Check your registration" message={requestError} /> : null}
      {step === 3 ? <Button label="Create account" disabled={!resources || busy} loading={busy} onPress={() => void submit()} /> :
        <Button label="Continue" disabled={!role || (step === 2 && !resources)} onPress={() => {
          const invalid = validate(step);
          if (Object.keys(invalid).length) setErrors(invalid); else go(step + 1);
        }} />}
      {step > 0 ? <Button label="Back" disabled={busy} variant="secondary" onPress={() => go(step - 1)} /> : null}
      <Button label="Already registered? Sign in" disabled={busy} variant="ghost" onPress={() => router.replace('/login')} />
      {step === 0 ? <Button label="Back to welcome" variant="ghost" onPress={() => router.replace('/')} /> : null}
    </View>
  </AuthShell>;
}

const styles = StyleSheet.create({
  group: { gap: 16 }, progress: { flexDirection: 'row', gap: 6 },
  segment: { flex: 1, height: 4, borderRadius: 4, backgroundColor: colors.border }, filled: { backgroundColor: colors.gold },
  card: { padding: 16, gap: 9, backgroundColor: colors.paper, borderColor: colors.border, borderWidth: 1.5, borderRadius: radius.large },
  selected: { backgroundColor: colors.mint, borderColor: colors.evergreen },
  role: { fontSize: 18, fontWeight: '800', color: colors.evergreenDark },
  label: { fontSize: 14, fontWeight: '700', color: colors.ink },
  body: { fontSize: 14, lineHeight: 21, color: colors.inkMuted },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  choice: { minHeight: 48, justifyContent: 'center', padding: 10, borderWidth: 1.5, borderColor: colors.border, borderRadius: radius.medium },
  error: { color: colors.danger },
});
