import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { AuthShell } from '../components/AuthShell';
import { Button } from '../components/Button';
import { FormField } from '../components/FormField';
import { Notice } from '../components/Notice';
import { RegistrationApiError, requestPasswordRecovery, resetParticipantPassword } from '../services/authApi';
import { colors, radius } from '../theme';
import { validateEmail } from '../utils/validation';

export default function ForgotPasswordScreen() {
  const [email, setEmail] = useState('');
  const [emailError, setEmailError] = useState('');
  const [busy, setBusy] = useState(false);
  const [requested, setRequested] = useState(false);
  const [stage, setStage] = useState<'request' | 'code' | 'password' | 'done'>('request');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [visible, setVisible] = useState(false);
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

  async function reset() {
    if (inFlight.current) return;
    if (!/^\d{6}$/.test(code)) {
      setFeedback('Enter the six-digit recovery code.');
      return;
    }
    if (stage === 'code') {
      setFeedback('');
      setStage('password');
      return;
    }
    if (password.length < 12 || !/[A-Z]/.test(password) || !/[a-z]/.test(password) || !/[0-9]/.test(password)) {
      setFeedback('Use at least 12 characters with uppercase, lowercase and a number.');
      return;
    }
    if (password !== confirmation) {
      setFeedback('Passwords do not match.');
      return;
    }
    inFlight.current = true;
    setBusy(true);
    setFeedback('');
    try {
      await resetParticipantPassword(email, code, password);
      setCode('');
      setPassword('');
      setConfirmation('');
      setStage('done');
    } catch (error) {
      if (error instanceof RegistrationApiError && error.code === 'RECOVERY_CODE_INVALID') {
        setCode('');
        setStage('code');
      }
      setFeedback(error instanceof RegistrationApiError ? error.message : 'Could not reset your password. Try again.');
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  if (stage !== 'request') return (
    <AuthShell compact eyebrow="Account recovery"
      title={stage === 'done' ? 'Password updated' : stage === 'code' ? 'Recovery code' : 'Reset password'}
      subtitle={stage === 'done' ? 'Sign in with your new password.' : stage === 'code' ? 'Enter the six-digit code from your email.' : 'Choose and confirm your new password.'}>
      <View style={styles.card}>
        {stage === 'code' ? <FormField label="Recovery code" value={code} onChangeText={setCode}
          keyboardType="number-pad" maxLength={6} editable={!busy} /> : null}
        {stage === 'password' ? <>
          <FormField label="New password" value={password} onChangeText={setPassword} secureTextEntry={!visible} editable={!busy} />
          <FormField label="Confirm password" value={confirmation} onChangeText={setConfirmation} secureTextEntry={!visible} editable={!busy} />
          <Button label={visible ? 'Hide passwords' : 'Show passwords'} variant="ghost" disabled={busy} onPress={() => setVisible(!visible)} />
        </> : null}
        {feedback ? <Notice tone="error" title="Password recovery" message={feedback} /> : null}
        {stage === 'done' ? <Button label="Sign in" onPress={() => router.replace('/login')} /> : <>
          <Button label={stage === 'code' ? 'Continue' : 'Reset password'} disabled={busy} loading={busy} onPress={() => void reset()} />
          <Button label={stage === 'code' ? 'Back to recovery request' : 'Edit recovery code'} variant="ghost" disabled={busy}
            onPress={() => { setFeedback(''); setStage(stage === 'code' ? 'request' : 'code'); }} />
        </>}
      </View>
    </AuthShell>
  );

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
            <Button label="Enter recovery code" disabled={busy} onPress={() => { setFeedback(''); setStage('code'); }} />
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
