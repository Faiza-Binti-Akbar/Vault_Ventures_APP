import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useAuth } from '../auth/AuthContext';
import { AuthShell } from '../components/AuthShell';
import { Button } from '../components/Button';
import { FormField } from '../components/FormField';
import { Notice } from '../components/Notice';

export default function ChangePasswordScreen() {
  const { changePassword } = useAuth();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);

  async function save() {
    if (inFlight.current) return;
    const issues: Record<string, string> = {};
    if (!currentPassword) issues.currentPassword = 'Enter your current password.';
    if (newPassword.length < 12 || !/[A-Z]/.test(newPassword) || !/[a-z]/.test(newPassword) || !/\d/.test(newPassword)) {
      issues.newPassword = 'Use at least 12 characters with uppercase, lowercase and a number.';
    } else if (newPassword === currentPassword) issues.newPassword = 'Choose a different new password.';
    if (!confirmPassword || confirmPassword !== newPassword) issues.confirmPassword = 'Passwords do not match.';
    setErrors(issues);
    setMessage('');
    if (Object.keys(issues).length) return;
    inFlight.current = true;
    setBusy(true);
    try {
      await changePassword({ currentPassword, newPassword, confirmPassword });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
    } catch (error) {
      const issue = error as { message?: string; fieldErrors?: Record<string, string> };
      setErrors(issue.fieldErrors ?? {});
      setMessage(issue.message || 'Could not confirm the change. Check your connection and try again.');
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  return <AuthShell compact title="Change password" subtitle="After you update your password, you’ll be signed out on all devices.">
    <View style={styles.form}>
      <FormField label="Current password" password autoComplete="current-password" editable={!busy} value={currentPassword} error={errors.currentPassword} onChangeText={setCurrentPassword} />
      <FormField label="New password" password autoComplete="new-password" editable={!busy} value={newPassword} error={errors.newPassword} onChangeText={setNewPassword} />
      <FormField label="Confirm new password" password autoComplete="new-password" editable={!busy} value={confirmPassword} error={errors.confirmPassword} onChangeText={setConfirmPassword} />
      {message ? <Notice tone="error" title="Password change" message={message} /> : null}
      <Button label="Update password" loading={busy} onPress={() => void save()} />
      <Button label="Back to settings" variant="ghost" disabled={busy} onPress={() => router.canGoBack() ? router.back() : router.replace('/settings')} />
    </View>
  </AuthShell>;
}

const styles = StyleSheet.create({ form: { gap: 14 } });
