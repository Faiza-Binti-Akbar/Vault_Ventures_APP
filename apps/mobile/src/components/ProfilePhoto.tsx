import * as ImagePicker from 'expo-image-picker';
import { File } from 'expo-file-system';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Image, StyleSheet, Text, View } from 'react-native';
import { useAuth } from '../auth/AuthContext';
import { requestProfilePhoto } from '../services/profileApi';
import { Button } from './Button';
import { Notice } from './Notice';

const maxBytes = 5 * 1024 * 1024;

export function ProfilePhoto({ editable = false }: { editable?: boolean }) {
  const { authenticatedFetch } = useAuth();
  const [saved, setSaved] = useState<string>();
  const [draft, setDraft] = useState<ImagePicker.ImagePickerAsset>();
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    void requestProfilePhoto(authenticatedFetch)
      .then((uri) => { if (active) { setSaved(uri); setError(''); } })
      .catch((issue: Error) => { if (active) setError(issue.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [authenticatedFetch]);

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
    {loading ? <ActivityIndicator /> : uri
      ? <Image accessibilityLabel={draft ? 'Selected photo preview' : 'Profile photo'} source={{ uri }} style={styles.avatar} />
      : <View style={[styles.avatar, styles.placeholder]}><Text>Profile avatar</Text></View>}
    {error ? <Notice tone="error" title="Profile photo" message={error} /> : null}
    {editable ? <>
      <Button label="Choose photo" disabled={loading || busy} onPress={() => void run(async () => {
        const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1, preferredAssetRepresentationMode: ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Current });
        if (result.canceled) return;
        const asset = result.assets[0];
        if ((asset.fileSize ?? 0) > maxBytes) throw new Error('Choose an image up to 5 MB.');
        setDraft(asset);
      })} variant="secondary" />
      {draft ? <>
        <Button label="Upload photo" loading={busy} onPress={() => void run(async () => {
          const file = new File(draft.uri);
          if (file.size > maxBytes) throw new Error('Choose an image up to 5 MB.');
          const body = await file.base64();
          setSaved(await requestProfilePhoto(authenticatedFetch, 'PUT', body));
          setDraft(undefined);
        })} />
        <Button label="Discard preview" disabled={busy} onPress={() => setDraft(undefined)} variant="ghost" />
      </> : null}
      {saved ? <Button label="Remove photo" disabled={busy} onPress={() => void run(async () => {
        await requestProfilePhoto(authenticatedFetch, 'DELETE');
        setSaved(undefined);
        setDraft(undefined);
      })} variant="ghost" /> : null}
    </> : null}
  </View>;
}

const styles = StyleSheet.create({
  container: { alignItems: 'stretch', gap: 10 },
  avatar: { width: 112, height: 112, borderRadius: 56, alignSelf: 'center' },
  placeholder: { backgroundColor: '#E5E9E4', alignItems: 'center', justifyContent: 'center' },
});
