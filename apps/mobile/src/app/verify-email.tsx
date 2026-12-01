import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useAuth } from '../auth/AuthContext';
import { AuthShell } from '../components/AuthShell';
import { Button } from '../components/Button';
import { FormField } from '../components/FormField';
import { Notice } from '../components/Notice';
import { RegistrationApiError, submitEmailVerification } from '../services/authApi';
import { colors, radius } from '../theme';

export default function VerifyEmailScreen() {
  const { account, authenticatedFetch, syncEmailVerified } = useAuth();
  const [code, setCode] = useState('');
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState<'send' | 'confirm'>();
  const [feedback, setFeedback] = useState('');
  const [sendUntil, setSendUntil] = useState(0);
  const [confirmUntil, setConfirmUntil] = useState(0);
  const [now, setNow] = useState(0);
  const inFlight = useRef(false);
  const wait = (until: number) => Math.max(0, Math.ceil((until - now) / 1000));
  const waiting = wait(sendUntil) > 0 || wait(confirmUntil) > 0;

  useEffect(() => {
    if (!waiting) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [waiting]);

  async function submit(action: 'send' | 'confirm') {
    if (!account || inFlight.current || account.emailVerified) return;
    if (Date.now() < (action === 'send' ? sendUntil : confirmUntil)) return;
    if (action === 'confirm' && !/^[0-9]{6}$/.test(code)) {
      setFeedback('Enter the six-digit code.');
      return;
    }
    inFlight.current = true;
    setBusy(action);
    setFeedback('');
    try {
      const result = await submitEmailVerification(authenticatedFetch, action === 'confirm' ? code : undefined);
      const time = Date.now();
      setNow(time);
      if (result.retryAfter) {
        const until = time + result.retryAfter * 1000;
        if (action === 'send') setSendUntil(until);
        else setConfirmUntil(until);
        setFeedback('Too many attempts. Wait before trying again.');
      } else if (result.emailVerified === true) {
        syncEmailVerified(account.accountId);
        setCode('');
      } else if (action === 'send' && result.resendAfter) {
        setSent(true);
        setCode('');
        setConfirmUntil(0);
        setSendUntil(time + result.resendAfter * 1000);
      }
    } catch (error) {
      setFeedback(error instanceof RegistrationApiError && (error.status ?? 500) < 500
        ? error.message
        : error instanceof RegistrationApiError && error.code === 'EMAIL_DELIVERY_UNAVAILABLE'
          ? 'Email delivery is not enabled yet. You can continue using your account.'
          : 'Email verification could not be completed. Try again later.');
    } finally {
      inFlight.current = false;
      setBusy(undefined);
    }
  }

  return <AuthShell compact title={account?.emailVerified ? 'Email verified' : 'Verify your email'}
    subtitle={account?.emailVerified ? 'Your email address has been confirmed.' : 'Confirm the email address on your Vault Ventures account.'}>
    {!account?.emailVerified ? <View style={styles.card}>
      <Text style={styles.email}>{account?.email}</Text>
      {sent ? <Text style={styles.body}>Use the latest code from your inbox within 10 minutes.</Text> : null}
      <Button label={wait(sendUntil) ? `Resend in ${wait(sendUntil)}s` : sent ? 'Resend code' : 'Send verification code'}
        loading={busy === 'send'} disabled={Boolean(busy) || wait(sendUntil) > 0} onPress={() => void submit('send')} />
      <FormField label="Verification code" value={code} editable={!busy} keyboardType="number-pad"
        autoComplete="one-time-code" maxLength={6} onChangeText={(value) => setCode(value.replace(/[^0-9]/g, ''))} />
      <Button label={wait(confirmUntil) ? `Try again in ${wait(confirmUntil)}s` : 'Verify email'}
        loading={busy === 'confirm'} disabled={Boolean(busy) || code.length !== 6 || wait(confirmUntil) > 0} onPress={() => void submit('confirm')} />
      {feedback ? <Notice tone="error" title="Email verification" message={feedback} /> : null}
    </View> : null}
    <Button label="Return to home" variant="ghost" disabled={Boolean(busy)} onPress={() => router.replace('/home')} />
  </AuthShell>;
}

const styles = StyleSheet.create({
  card: { gap: 16, padding: 16, borderWidth: 1, borderRadius: radius.large, borderColor: colors.border, backgroundColor: colors.paper },
  email: { color: colors.evergreenDark, fontSize: 18, fontWeight: '800' },
  body: { color: colors.inkMuted, fontSize: 14, lineHeight: 21 },
});
