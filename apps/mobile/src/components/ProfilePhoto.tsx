import * as ImagePicker from 'expo-image-picker';
import { File } from 'expo-file-system';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Image, Platform, StyleSheet, Text, View } from 'react-native';
import { useAuth } from '../auth/AuthContext';
import { requestProfilePhoto } from '../services/profileApi';
import { Button } from './Button';
import { Notice } from './Notice';
import { colors } from '../theme';

const maxBytes = 5 * 1024 * 1024;

export function ProfilePhoto({ editable = false, compact = false, kind = 'photo', profileHeader = false, displayName, fallbackOnly = false }: {
  editable?: boolean; compact?: boolean; kind?: 'photo' | 'cover';
  profileHeader?: boolean; displayName?: string | null; fallbackOnly?: boolean;
}) {
  const { account, authenticatedFetch } = useAuth();
  const [saved, setSaved] = useState<string>();
  const [draft, setDraft] = useState<ImagePicker.ImagePickerAsset>();
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [confirmRemoval, setConfirmRemoval] = useState(false);
  const label = kind === 'cover' ? 'cover photo' : 'profile photo';
  const frame = kind === 'cover' ? [styles.cover, profileHeader && styles.headerCover]
    : [styles.avatar, compact && styles.compactAvatar, fallbackOnly && styles.dashboardAvatar];
  const initials = displayName?.trim().split(/\s+/).slice(0, 2).map((part) => Array.from(part)[0]).join('').toUpperCase();

  useEffect(() => {
    let active = true;
    void requestProfilePhoto(authenticatedFetch, 'GET', undefined, kind)
      .then((uri) => { if (active) { setSaved(uri); setError(''); } })
      .catch((issue: Error) => { if (active) setError(issue.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [account?.accountId, authenticatedFetch, kind]);

  async function run(operation: () => Promise<void>) {
    if (busy || loading) return;
    setBusy(true);
    setError('');
    try { await operation(); }
    catch (issue) { setError(issue instanceof Error ? issue.message : 'Could not manage the photo.'); }
    finally { setBusy(false); }
  }

  const uri = draft?.uri ?? saved;
  return <View style={styles.container}>
    {uri
      ? <Image accessibilityLabel={draft ? `Selected ${label} preview` : label} source={{ uri }} style={frame} resizeMode="cover" />
      : <View style={[frame, kind === 'cover' ? styles.coverFallback : styles.placeholder]} accessible={!loading} accessibilityLabel={`No ${label} added`}>
        {loading ? <ActivityIndicator accessibilityLabel={`Loading ${label}`} color={kind === 'cover' ? colors.paper : colors.evergreen} /> :
          kind === 'photo' ? <Text style={initials ? styles.initials : styles.placeholderText}>{initials || 'Your photo'}</Text> :
            profileHeader ? <><View style={styles.coverArc} /><View style={[styles.coverArc, styles.innerArc]} /></> : null}
      </View>}
    {error && !fallbackOnly ? <Notice tone="error" title={kind === 'cover' ? 'Cover photo' : 'Profile photo'} message={error} /> : null}
    {error && !draft && !fallbackOnly ? <Button label={`Retry ${label}`} disabled={loading || busy} onPress={() => void run(async () => {
      const photo = await requestProfilePhoto(authenticatedFetch, 'GET', undefined, kind);
      setSaved(photo);
      setDraft(undefined);
    })} variant="ghost" /> : null}
    {editable ? <>
      <Button label={`Choose ${label}`} disabled={loading || busy} onPress={() => void run(async () => {
        const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1,
          preferredAssetRepresentationMode: ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Current,
          ...(kind === 'cover' && Platform.OS === 'android' ? { allowsEditing: true, aspect: [3, 1] } : {}),
        });
        if (result.canceled) return;
        const asset = result.assets[0];
        if ((asset.fileSize ?? 0) > maxBytes) throw new Error('Choose an image up to 5 MB.');
        setConfirmRemoval(false);
        setDraft(asset);
      })} variant="secondary" />
      {draft ? <>
        <Button label={`Upload ${label}`} loading={busy} onPress={() => void run(async () => {
          const file = Platform.OS === 'web' ? draft.file : new File(draft.uri);
          if (!file) throw new Error('Choose the image again.');
          if (file.size > maxBytes) throw new Error('Choose an image up to 5 MB.');
          const body = 'base64' in file ? await file.base64() : await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onerror = () => reject(new Error('Could not read the selected image.'));
            reader.onload = () => resolve(String(reader.result).split(',')[1]);
            reader.readAsDataURL(file);
          });
          setSaved(await requestProfilePhoto(authenticatedFetch, 'PUT', body, kind));
          setDraft(undefined);
        })} />
        <Button label="Discard preview" disabled={busy} onPress={() => setDraft(undefined)} variant="ghost" />
      </> : null}
      {saved && !draft && !confirmRemoval ? <Button label={`Remove ${label}`} disabled={busy}
        onPress={() => setConfirmRemoval(true)} variant="ghost" /> : null}
      {confirmRemoval ? <>
        <Text>Remove your {label}?</Text>
        <Button label="Confirm removal" disabled={busy} onPress={() => void run(async () => {
        await requestProfilePhoto(authenticatedFetch, 'DELETE', undefined, kind);
        setSaved(undefined);
        setDraft(undefined);
        setConfirmRemoval(false);
      })} variant="secondary" />
        <Button label="Keep photo" disabled={busy} onPress={() => setConfirmRemoval(false)} variant="ghost" />
      </> : null}
    </> : null}
  </View>;
}

const styles = StyleSheet.create({
  container: { alignItems: 'stretch', gap: 10 },
  avatar: { width: 112, height: 112, borderRadius: 56, alignSelf: 'center' },
  compactAvatar: { width: 88, height: 88, borderRadius: 44, alignSelf: 'auto' },
  dashboardAvatar: { width: 52, height: 52, borderRadius: 26, alignSelf: 'auto' },
  cover: { width: '100%', aspectRatio: 3, maxHeight: 220, minHeight: 112, borderRadius: 12 },
  headerCover: { borderRadius: 0, minHeight: 136, overflow: 'hidden' },
  coverArc: { position: 'absolute', width: 300, height: 300, borderRadius: 150, borderColor: colors.gold, borderWidth: 1, opacity: 0.45, right: -28, top: 44 },
  innerArc: { right: 0, top: 62 },
  initials: { color: colors.evergreenDark, fontSize: 25, fontWeight: '700' },
  coverFallback: { backgroundColor: colors.evergreen, alignItems: 'center', justifyContent: 'center' },
  placeholder: { backgroundColor: colors.surfaceRaised, alignItems: 'center', justifyContent: 'center' },
  placeholderText: { color: colors.inkMuted, fontSize: 12, fontWeight: '700' },
});
