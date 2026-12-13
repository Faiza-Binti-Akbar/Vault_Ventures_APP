import { useCallback, useRef, useState } from 'react';
import { Text, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { useAuth } from '../auth/AuthContext';
import { Button } from '../components/Button';
import { businessMessage } from '../services/businessApi';
import { fileRequest, type FileAccessPage, type FileVersionPage } from '../services/businessFilesApi';
import { colors } from '../theme';
type ActivityPage = { items: (FileAccessPage['items'][number] | FileVersionPage['items'][number])[]; nextCursor: string | null };

export function BusinessFileHistory({ businessId, versions = false }: { businessId: string; versions?: boolean }) {
  const { authenticatedFetch } = useAuth();
  const [page, setPage] = useState<ActivityPage>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const generation = useRef(0);
  const lock = useRef(false);
  useFocusEffect(useCallback(() => {
    if (!businessId) return;
    generation.current++;
    setPage(undefined); setError(''); setBusy(false); lock.current = false;
    return () => { generation.current++; };
  }, [businessId]));
  async function load(cursor?: string) {
    if (lock.current) return;
    const version = generation.current;
    lock.current = true; setBusy(true); setError('');
    try {
      const response = await fileRequest(authenticatedFetch, businessId, (versions ? '/versions' : '/access-history') + (cursor ? '?cursor=' + encodeURIComponent(cursor) : ''));
      const result = (await response.json()).data as FileAccessPage | FileVersionPage;
      if (version === generation.current) setPage(previous => ({ ...result, items: cursor ? [...(previous?.items ?? []), ...result.items] : result.items }));
    } catch (reason) { if (version === generation.current) setError(businessMessage(reason)); }
    finally { if (version === generation.current) { lock.current = false; setBusy(false); } }
  }
  return <View style={{ gap: 8 }}>
    <Button label={versions ? 'View file version history' : 'View file access history'} variant="secondary" loading={busy} onPress={() => void load()} />
    {!!error && <Text accessibilityRole="alert" style={{ color: colors.ink }}>{error}</Text>}
    {page && <>
      <Text style={{ color: colors.inkMuted }}>{versions ? 'Retained file metadata. Earlier files cannot be downloaded or restored here. Removal detaches the active file; it does not erase retained evidence.' : 'Authorized file release requests. An entry does not confirm delivery or viewing. Files remain private; disclosure tags grant no access.'}</Text>
      {!page.items.length && <Text>{versions ? 'No recorded file changes.' : 'No recorded file access requests.'}</Text>}
      {page.items.map(item => <View key={item.id} style={{ gap: 4 }}><Text style={{ color: colors.ink, fontWeight: '600' }}>{item.filename ?? 'File association removed'}</Text>
        {'revision' in item && <Text style={{ color: colors.inkMuted }}>Revision {item.revision} · {item.action === 'detach' ? 'Detached' : item.active ? 'Current file' : 'Retained previous file'}</Text>}
        <Text style={{ color: colors.inkMuted }}>{item.slot ?? 'Earlier slot not recorded'} · {new Date(item.createdAt).toLocaleString()}</Text>
        {item.sha256 && <Text style={{ color: colors.inkMuted }}>SHA-256: {item.sha256.match(/.{1,16}/g)?.join(' ')}</Text>}</View>)}
      {page.nextCursor && <Button label={versions ? 'Earlier file changes' : 'Earlier file access requests'} disabled={busy} variant="secondary" onPress={() => void load(page.nextCursor ?? undefined)} />}
    </>}
  </View>;
}
