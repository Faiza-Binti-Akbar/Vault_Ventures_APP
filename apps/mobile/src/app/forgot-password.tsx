import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { AuthShell } from '../components/AuthShell';
import { Button } from '../components/Button';
import { FormField } from '../components/FormField';
import { Notice } from '../components/Notice';
import { RegistrationApiError, requestPasswordRecovery } from '../services/authApi';
import { colors, radius } from '../theme';
import { validateEmail } from '../utils/validation';

export default function ForgotPasswordScreen() {
  const [email, setEmail] = useState('');
  const [emailError, setEmailError] = useState('');
  const [busy, setBusy] = useState(false);
  const [requested, setRequested] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [resendUntil, setResendUntil] = useState(0);
  const [now, setNow] = useState(0);
  const inFlight = useRef(false);
  const resendWait = Math.max(0, Math.ceil((resendUntil - now) / 1000));
  const waitingForResend = resendWait > 0;

  useEffect(() => {
    if (!waitingForResend) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [waitingForResend]);

  async function submit() {
    if (inFlight.current) return;
    const validation = validateEmail(email);
    if (validation) {
      setEmailError(validation);
      setFeedback('');
      return;
    }

    inFlight.current = true;
    setBusy(true);
    setEmailError('');
    setFeedback('');
    try {
      const result = await requestPasswordRecovery(email);
      const time = Date.now();
      setNow(time);
      setResendUntil(time + result.resendAfter * 1000);
      setRequested(true);
    } catch (error) {
      setFeedback(error instanceof RegistrationApiError && error.status === 503
        ? 'Password recovery is temporarily unavailable. Please try again later.'
        : error instanceof RegistrationApiError && error.status === 400
          ? error.fieldErrors.email ?? 'Enter a valid email address.'
          : 'We could not submit your request. Check your connection and try again.');
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  function useDifferentEmail() {
    setRequested(false);
    setFeedback('');
    setResendUntil(0);
    setNow(0);
  }

  return (
    <AuthShell
      compact
      eyebrow="Account recovery"
      title={requested ? 'Request received' : 'Forgot password?'}
      subtitle={requested
        ? 'If an account exists for this email, we will send a recovery code. Check your inbox and spam folder.'
        : 'Enter the email address linked to your account. We will help you request a recovery code securely.'}
    >
      <View style={styles.card}>
        {!requested ? (
          <>
            <FormField
              autoComplete="email"
              editable={!busy}
              error={emailError}
              keyboardType="email-address"
              label="Email address"
              maxLength={254}
              onChangeText={(value) => {
                setEmail(value);
                setEmailError('');
                setFeedback('');
              }}
              onSubmitEditing={() => void submit()}
              placeholder="you@example.com"
              returnKeyType="send"
              value={email}
            />
            {feedback ? <Notice tone="error" title="Recovery request" message={feedback} /> : null}
            <Button label="Send recovery code" disabled={busy} loading={busy} onPress={() => void submit()} />
          </>
        ) : (
          <>
            <Text style={styles.message}>
              For privacy, this confirmation is the same whether or not an account matches the address.
              A recovery code expires after 10 minutes.
            </Text>
            {feedback ? <Notice tone="error" title="Recovery request" message={feedback} /> : null}
            <Button
              label={resendWait ? `Request another code in ${resendWait}s` : 'Request another code'}
              disabled={busy || resendWait > 0}
              loading={busy}
              onPress={() => void submit()}
              variant="secondary"
            />
            <Button label="Use a different email" disabled={busy} onPress={useDifferentEmail} variant="ghost" />
          </>
        )}
      </View>
      <Button
        label="Back to sign in"
        disabled={busy}
        onPress={() => router.replace('/login')}
        variant="ghost"
      />
    </AuthShell>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.large,
    backgroundColor: colors.paper,
  },
  message: { color: colors.inkMuted, fontSize: 14, lineHeight: 21 },
});
