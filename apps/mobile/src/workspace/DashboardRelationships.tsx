import { router, useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { useAuth } from '../auth/AuthContext';
import { listApplications, listConnections, listDisclosureRequests, listInterests, type Application, type Connection, type DisclosureRequest, type Interest, type ParticipantRole } from '../services/relationshipApi';
import { colors, radius, spacing, typography } from '../theme';

type Snapshot = { interests: Interest[]; applications: Application[]; connections: Connection[]; disclosures: DisclosureRequest[] };
type SectionKey = keyof Snapshot;
type SectionState = Record<SectionKey, 'loading' | 'ready' | 'error' | 'context'>;
type SectionRequest = { [K in SectionKey]: () => Promise<Snapshot[K]> };
const emptyRetrying: Record<SectionKey, boolean> = { interests: false, applications: false, connections: false, disclosures: false };

/** Small, party-scoped relationship snapshot. Each endpoint keeps its own state so a
 * failed projection can never masquerade as a zero count or a successful empty list. */
export function DashboardRelationships({ role, businessId }: { role: ParticipantRole; businessId?: string }) {
  const { account, authenticatedFetch } = useAuth();
  const [snapshot, setSnapshot] = useState<Snapshot>({ interests: [], applications: [], connections: [], disclosures: [] });
  const [status, setStatus] = useState<SectionState>({ interests: 'loading', applications: 'loading', connections: 'loading', disclosures: 'loading' });
  const [retrying, setRetrying] = useState(emptyRetrying);
  const generation = useRef(0);
  const requests = useRef<Partial<SectionRequest>>({});
  const retryLocks = useRef(new Map<SectionKey, number>());

  useFocusEffect(useCallback(() => {
    let current = true;
    const requestGeneration = ++generation.current;
    retryLocks.current.clear();
    setRetrying(emptyRetrying);
    setSnapshot({ interests: [], applications: [], connections: [], disclosures: [] });
    setStatus({ interests: 'loading', applications: 'loading', connections: 'loading', disclosures: 'loading' });
    const scopedBusiness = role === 'founder' && businessId ? { businessId } : {};
    const sectionRequests: SectionRequest = {
      interests: () => listInterests(authenticatedFetch, { direction: role === 'founder' ? 'incoming' : 'all', ...scopedBusiness }).then((page) => page.items),
      applications: () => role === 'professional' ? listApplications(authenticatedFetch).then((page) => page.items)
        : businessId ? listApplications(authenticatedFetch, { businessId }).then((page) => page.items) : Promise.resolve([]),
      connections: () => listConnections(authenticatedFetch, { ...scopedBusiness, status: 'active', limit: 3 }).then((page) => page.items),
      disclosures: () => role === 'founder' && businessId
        ? listDisclosureRequests(authenticatedFetch, { businessId, state: 'pending', limit: 3 }).then((page) => page.items)
        : Promise.resolve([]),
    };
    requests.current = sectionRequests;
    const load = async <K extends SectionKey>(key: K) => {
      try {
        const result = await sectionRequests[key]();
        if (!current || generation.current !== requestGeneration) return;
        setSnapshot((previous) => ({ ...previous, [key]: result }));
        setStatus((previous) => ({ ...previous, [key]: 'ready' }));
      } catch {
        if (current && generation.current === requestGeneration) setStatus((previous) => ({ ...previous, [key]: 'error' }));
      }
    };
    if (!account?.accountId) {
      setStatus({ interests: 'error', applications: 'error', connections: 'error', disclosures: 'error' });
    } else {
      if (role === 'founder' && !businessId) {
        setStatus((previous) => ({ ...previous, applications: 'context', connections: 'context', disclosures: 'context' }));
      } else {
        void load('applications');
        void load('connections');
        void load('disclosures');
      }
      void load('interests');
    }
    return () => {
      current = false;
      if (generation.current === requestGeneration) generation.current += 1;
      if (requests.current === sectionRequests) requests.current = {};
    };
  }, [account?.accountId, authenticatedFetch, businessId, role]));

  async function retrySection(key: SectionKey) {
    const request = requests.current[key];
    const requestGeneration = generation.current;
    if (!request || retryLocks.current.get(key) === requestGeneration) return;
    retryLocks.current.set(key, requestGeneration);
    setRetrying((previous) => ({ ...previous, [key]: true }));
    setStatus((previous) => ({ ...previous, [key]: 'loading' }));
    try {
      const result = await request();
      if (generation.current !== requestGeneration) return;
      setSnapshot((previous) => ({ ...previous, [key]: result }));
      setStatus((previous) => ({ ...previous, [key]: 'ready' }));
    } catch {
      if (generation.current === requestGeneration) setStatus((previous) => ({ ...previous, [key]: 'error' }));
    } finally {
      if (retryLocks.current.get(key) === requestGeneration) retryLocks.current.delete(key);
      if (generation.current === requestGeneration) setRetrying((previous) => ({ ...previous, [key]: false }));
    }
  }

  const groups: { key: SectionKey; title: string; items: { label: string; detail: string; onPress: () => void }[] }[] = [
    { key: 'interests', title: role === 'founder' ? 'Incoming interests' : 'Interests', items: snapshot.interests.slice(0, 2).map((item) => ({
      label: role === 'founder' ? item.participant?.displayName || 'Participant' : item.business?.name || 'Business',
      detail: `${item.status.replace('_', ' ')} · ${item.direction === 'incoming' ? 'Received' : 'Sent'}`,
      onPress: () => router.push({ pathname: '/relationships/interests/[interestId]', params: { interestId: item.interestId } }),
    })) },
    { key: 'applications', title: role === 'founder' ? 'Professional applications' : 'Applications', items: snapshot.applications.slice(0, 2).map((item) => ({
      label: role === 'founder' ? item.applicant?.displayName || 'Professional applicant' : item.business?.name || 'Business',
      detail: `${item.status.replace('_', ' ')} · ${item.interestedRole}`,
      onPress: () => router.push({ pathname: '/relationships/applications/[applicationId]', params: { applicationId: item.applicationId } }),
    })) },
    { key: 'connections', title: 'Active connections', items: snapshot.connections.slice(0, 2).map((item) => ({
      label: item.business.name || 'Business', detail: `${item.counterparty?.displayName || item.counterpartyRole} · Review NDA & access`,
      onPress: () => router.push({ pathname: '/relationships/connections/[connectionId]', params: { connectionId: item.connectionId } }),
    })) },
    { key: 'disclosures', title: 'Pending access requests', items: snapshot.disclosures.slice(0, 2).map((item) => ({
      label: item.viewer.displayName || (item.viewer.role === 'investor' ? 'Investor' : 'Professional'),
      detail: 'Stage 2 · Founder review required',
      onPress: () => router.push({ pathname: '/relationships/connections/[connectionId]', params: { connectionId: item.connectionId } }),
    })) },
  ];
  const order: SectionKey[] = role === 'founder'
    ? ['disclosures', 'applications', 'interests', 'connections']
    : role === 'professional' ? ['applications', 'interests', 'connections', 'disclosures']
      : ['interests', 'connections', 'applications', 'disclosures'];
  const visibleGroups = groups.filter((group) => role === 'founder' || group.key !== 'disclosures')
    .filter((group) => role !== 'investor' || group.key !== 'applications')
    .sort((left, right) => order.indexOf(left.key) - order.indexOf(right.key));

  return <View style={styles.wrap}>
    <View style={styles.heading}><View><Text accessibilityRole="header" style={styles.title}>Relationship activity</Text><Text style={styles.subtitle}>Current records for this workspace</Text></View>
      <Pressable accessibilityRole="button" onPress={() => router.push('/relationships')} style={styles.open}><Text style={styles.openText}>Open all</Text></Pressable>
    </View>
    <View>{visibleGroups.map((group, index) => <View key={group.key} style={[styles.group, index > 0 && styles.divider, role === 'founder' && group.key === 'disclosures' && styles.priorityGroup]}>
      <Text style={styles.groupTitle}>{group.title}</Text>
      {status[group.key] === 'loading' ? <View style={styles.state}><ActivityIndicator accessibilityLabel={retrying[group.key] ? `Retrying ${group.title}` : `Loading ${group.title}`} size="small" color={colors.accent}/><Text style={styles.muted}>{retrying[group.key] ? 'Retrying…' : 'Refreshing'}</Text></View>
        : status[group.key] === 'error' ? <View style={styles.retryState}><Text accessibilityRole="alert" style={styles.muted}>Unavailable · your other relationship sections are unchanged.</Text><Pressable accessibilityRole="button" accessibilityLabel={`Retry ${group.title.toLowerCase()}`} accessibilityState={{ busy: retrying[group.key], disabled: retrying[group.key] }} disabled={retrying[group.key]} onPress={() => void retrySection(group.key)} style={styles.retryButton}><Text style={styles.openText}>Retry</Text></Pressable></View>
          : status[group.key] === 'context' ? <Text style={styles.muted}>Choose an active Business to view its records</Text>
          : group.items.length ? group.items.map((item, itemIndex) => <Pressable key={`${group.key}-${itemIndex}`} accessibilityRole="button" onPress={item.onPress} style={styles.row}>
            <View style={styles.copy}><Text numberOfLines={1} style={styles.name}>{item.label}</Text><Text numberOfLines={1} style={styles.muted}>{item.detail}</Text></View><Text style={styles.chevron}>›</Text>
          </Pressable>) : <Text style={styles.muted}>{group.key === 'disclosures' ? 'No pending requests' : 'No recent records'}</Text>}
    </View>)}</View>
  </View>;
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.small }, heading: { minHeight: 44, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.small },
  title: { color: colors.ink, fontSize: typography.bodyLarge, fontWeight: '800' }, subtitle: { color: colors.inkMuted, fontSize: typography.caption, marginTop: 2 },
  open: { minHeight: 44, justifyContent: 'center', paddingHorizontal: spacing.small }, openText: { color: colors.accent, fontSize: typography.caption, fontWeight: '800' },
  group: { paddingVertical: spacing.small, gap: spacing.xsmall }, divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line },
  priorityGroup: { paddingHorizontal: spacing.medium, backgroundColor: colors.warningSoft, borderRadius: radius.medium, borderTopWidth: 0, marginBottom: spacing.xsmall },
  groupTitle: { color: colors.inkMuted, fontSize: 11, fontWeight: '800', letterSpacing: 0.45, textTransform: 'uppercase' },
  retryState: { gap: spacing.xsmall, alignItems: 'flex-start' }, retryButton: { minHeight: 44, minWidth: 72, justifyContent: 'center', paddingHorizontal: spacing.small },
  row: { minHeight: 45, flexDirection: 'row', alignItems: 'center', gap: spacing.small }, copy: { flex: 1, gap: 2 },
  name: { color: colors.ink, fontSize: typography.caption, fontWeight: '700' }, muted: { color: colors.inkMuted, fontSize: 11 },
  state: { minHeight: 28, flexDirection: 'row', alignItems: 'center', gap: spacing.small }, chevron: { color: colors.accent, fontSize: 20, paddingHorizontal: spacing.xsmall },
});
