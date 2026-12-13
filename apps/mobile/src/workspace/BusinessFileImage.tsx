import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Image, Platform, StyleSheet, Text, View } from 'react-native';
import { useAuth } from '../auth/AuthContext';
import { contentPath, fileRequest } from '../services/businessFilesApi';
import { colors } from '../theme';

export function BusinessFileImage({ businessId, fileId, name, cover = false }: {
  businessId: string; fileId?: string | null; name?: string | null; cover?: boolean;
}) {
  const { account, authenticatedFetch } = useAuth();
  const key = `${account?.accountId}:${businessId}:${fileId}`;
  const [source, setSource] = useState<{ key: string; uri: string }>();
  useFocusEffect(useCallback(() => {
    setSource(undefined);
    if (!fileId || !account?.accountId) return;
    let current = true;
    let url: string | undefined;
    let reader: FileReader | undefined;
    const controller = new AbortController();
    void fileRequest(authenticatedFetch, businessId, contentPath(cover ? 'cover' : 'logo', fileId), { signal: controller.signal })
      .then((response) => response.blob()).then((blob) => {
        if (!current) return;
        if (Platform.OS === 'web') {
          url = URL.createObjectURL(blob);
          setSource({ key, uri: url });
        } else {
          reader = new FileReader();
          reader.onload = () => {
            if (current && typeof reader?.result === 'string') setSource({ key, uri: reader.result });
          };
          reader.readAsDataURL(blob);
        }
      }).catch(() => {});
    return () => {
      current = false;
      controller.abort();
      if (url) URL.revokeObjectURL(url);
      if (reader?.readyState === 1) reader.abort();
      setSource(undefined);
    };
  }, [account?.accountId, authenticatedFetch, businessId, cover, fileId, key]));
  if (source?.key === key) return <Image accessibilityLabel={cover ? 'Saved Business cover' : 'Saved Business logo'}
    source={{ uri: source.uri }} resizeMode={cover ? 'cover' : 'contain'} style={cover ? styles.cover : styles.logo} />;
  if (cover) return null;
  return <View accessible={false} style={[styles.logo, styles.fallback]}>
    <Text style={styles.initials}>{name?.trim().split(/\s+/).slice(0, 2).map((part) => part.slice(0, 1)).join('').toUpperCase() || 'B'}</Text>
  </View>;
}

const styles = StyleSheet.create({
  logo: { width: 48, height: 48, borderRadius: 12, backgroundColor: colors.mint },
  cover: { width: '100%', height: 144, borderRadius: 14, backgroundColor: colors.mint },
  fallback: { alignItems: 'center', justifyContent: 'center' },
  initials: { fontWeight: '800', color: colors.evergreenDark },
});
