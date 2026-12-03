import { router } from 'expo-router';
import { useRef, useState, type ComponentRef } from 'react';
import { Pressable, StyleSheet, Text, View, type TextInput } from 'react-native';

import { AuthShell } from '../components/AuthShell';
import { Button } from '../components/Button';
import { FormField } from '../components/FormField';
import { Notice } from '../components/Notice';
import { colors, radius } from '../theme';
import { type FieldErrors, validateLogin } from '../utils/validation';
import { useAuth } from '../auth/AuthContext';
import { RegistrationApiError } from '../services/authApi';

type Status = 'idle' | 'loading';

export default function LoginScreen() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<FieldErrors>({});
  const [status, setStatus] = useState<Status>('idle');
  const [info, setInfo] = useState<string>();
  const submitting = useRef(false);
  const passwordInput = useRef<ComponentRef<typeof TextInput>>(null);
  const busy = status === 'loading';
  const { signIn } = useAuth();

  async function submit() {
    if (submitting.current) return;
    const nextErrors = validateLogin(email, password);
    setErrors(nextErrors);
    setInfo(undefined);
    if (Object.keys(nextErrors).length > 0) return;

    submitting.current = true;
    setStatus('loading');
    try {
      await signIn(email, password);
      setPassword('');
    } catch (error) {
      const authError = error instanceof RegistrationApiError
        ? error
        : new RegistrationApiError('Login could not be completed.');
      setErrors((current) => ({ ...current, ...authError.fieldErrors }));
      setInfo(authError.status === 429
        ? 'Too many attempts. Wait before trying again.'
        : authError.status && authError.status >= 500
          ? 'Sign in is temporarily unavailable. Try again shortly.'
          : authError.message);
    } finally {
      submitting.current = false;
      setStatus('idle');
    }
  }

  return (
    <AuthShell
      compact
      eyebrow="Participant access"
      title="Welcome back"
      subtitle="Sign in to your Vault Ventures account."
    >
      <View style={styles.form}>
        <FormField
          editable={!busy}
          autoComplete="email"
          error={errors.email}
          keyboardType="email-address"
          label="Email address"
          onChangeText={(value) => {
            setEmail(value);
            setInfo(undefined);
            if (errors.email) setErrors((current) => ({ ...current, email: '' }));
          }}
          placeholder="you@example.com"
          onSubmitEditing={() => passwordInput.current?.focus()}
          returnKeyType="next"
          value={email}
        />
        <FormField
          ref={passwordInput}
          editable={!busy}
          autoComplete="current-password"
          error={errors.password}
          label="Password"
          onChangeText={(value) => {
            setPassword(value);
            setInfo(undefined);
            if (errors.password) setErrors((current) => ({ ...current, password: '' }));
          }}
          onSubmitEditing={submit}
          password
          placeholder="Enter your password"
          returnKeyType="done"
          value={password}
        />

        <Pressable
          accessibilityRole="link"
          disabled={busy}
          onPress={() => router.push('/forgot-password')}
          style={styles.forgot}
        >
          <Text style={styles.link}>Forgot password?</Text>
        </Pressable>

        {info ? <Notice tone="error" title="Unable to sign in" message={info} /> : null}

        <Button label="Sign in" disabled={busy} loading={busy} onPress={submit} />
      </View>

      <View style={styles.switchRow}>
        <Text style={styles.switchText}>New to Vault Ventures?</Text>
        <Pressable accessibilityRole="link" disabled={busy} onPress={() => router.replace('/register')}>
          <Text style={styles.link}>Create an account</Text>
        </Pressable>
      </View>
      <Button label="Back to welcome" disabled={busy} onPress={() => router.replace('/')} variant="ghost" />
    </AuthShell>
  );
}

const styles = StyleSheet.create({
  form: { gap: 16, padding: 16, borderWidth: 1, borderColor: colors.border, borderRadius: radius.large, backgroundColor: colors.paper },
  forgot: { alignSelf: 'flex-end', minHeight: 44, justifyContent: 'center' },
  link: { color: colors.evergreen, fontSize: 14, fontWeight: '800' },
  switchRow: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 6, marginTop: 26 },
  switchText: { color: colors.inkMuted, fontSize: 14 },
});
