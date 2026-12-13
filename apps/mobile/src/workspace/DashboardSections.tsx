import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import type { ParticipantProfile } from '../services/profileApi';
import { colors, radius } from '../theme';
import { DashboardIcon, type DashboardIconName } from './DashboardIcon';

type Row = {
  id: string;
  title: string;
  detail?: string;
  status?: string;
  logo?: React.ReactNode;
  onOpen?: () => void;
};

type SectionState =
  | { kind: 'unavailable' }
  | { kind: 'loading' }
  | { kind: 'error'; retry: () => void }
  | { kind: 'ready'; rows: Row[] };

type Layout = 'list' | 'summary' | 'discovery' | 'timeline';
type Section = { title: string; icon: DashboardIconName; layout: Layout; empty: string };

export const dashboardSections = {
  founder: [
    { title: 'Recommended investors', icon: 'spark', layout: 'discovery', empty: 'No investor matches yet.' },
    { title: 'Recommended professionals', icon: 'spark', layout: 'discovery', empty: 'No professional matches yet.' },
    { title: 'Deal Rooms & funding', icon: 'folder', layout: 'summary', empty: 'No deal or funding records yet.' },
  ],
  investor: [
    { title: 'Recommended startups', icon: 'spark', layout: 'discovery', empty: 'No startup matches yet.' },
    { title: 'Saved opportunities & connections', icon: 'folder', layout: 'list', empty: 'No saved opportunities or connections yet.' },
    { title: 'Active Deal Rooms', icon: 'briefcase', layout: 'list', empty: 'No active Deal Rooms.' },
    { title: 'Simulated portfolio', icon: 'chart', layout: 'summary', empty: 'No simulated portfolio records yet.' },
  ],
  professional: [
    { title: 'Recommended opportunities', icon: 'spark', layout: 'discovery', empty: 'No opportunity matches yet.' },
    { title: 'Applications & engagements', icon: 'briefcase', layout: 'list', empty: 'No applications or engagements yet.' },
    { title: 'Workspace & tasks', icon: 'check', layout: 'summary', empty: 'No workspace assignments yet.' },
    { title: 'Deal Rooms & milestones', icon: 'folder', layout: 'list', empty: 'No deal or milestone records yet.' },
  ],
} satisfies Record<ParticipantProfile['roleCode'], Section[]>;

const activity: Section = { title: 'Recent activity & reputation', icon: 'activity', layout: 'timeline', empty: 'No activity yet.' };
const unavailable: SectionState = { kind: 'unavailable' };

export function DashboardSection({ section, state }: { section: Section; state: SectionState }) {
  const { title, icon, layout, empty } = section;
  return <View style={styles.section}>
    <View style={styles.headingRow}>
      <DashboardIcon name={icon} color={colors.evergreen} />
      <Text accessibilityRole="header" style={styles.heading}>{title}</Text>
      {state.kind === 'unavailable' ? <Text style={styles.status}>Unavailable</Text> : null}
    </View>
    {state.kind === 'loading' ? <ActivityIndicator accessibilityLabel={`Loading ${title}`} color={colors.evergreen} /> : null}
    {state.kind === 'error' ? <Pressable accessibilityRole="button" onPress={state.retry} style={styles.retry}>
      <Text style={styles.detail}>Couldn’t load this section. Try again.</Text>
    </Pressable> : null}
    {state.kind === 'ready' && state.rows.length === 0 ? <Text style={styles.detail}>{empty}</Text> : null}
    {state.kind === 'ready' && state.rows.length > 0 ? <View style={[styles.rows, (layout === 'discovery' || layout === 'summary') && styles.grid]}>
      {state.rows.map(({ id, title: label, detail, status, logo, onOpen }) => {
        const content = <>
          {logo ?? (layout === 'timeline' ? <View style={styles.dot} /> : null)}
          <View style={styles.copy}><Text style={styles.rowTitle}>{label}</Text>{detail ? <Text style={styles.detail}>{detail}</Text> : null}</View>
          {status ? <Text style={styles.status}>{status}</Text> : null}
          {onOpen ? <Text accessible={false} style={styles.rowTitle}>›</Text> : null}
        </>;
        const rowStyle = [styles.row, layout === 'discovery' && styles.discoveryRow, layout === 'summary' && styles.summaryRow];
        return onOpen ? <Pressable key={id} accessibilityRole="button" onPress={onOpen} style={rowStyle}>{content}</Pressable>
          : <View key={id} style={rowStyle}>{content}</View>;
      })}
    </View> : null}
  </View>;
}

export function DashboardSections({ role }: { role: ParticipantProfile['roleCode'] }) {
  return <View style={styles.collection}>
    {[...dashboardSections[role], activity].map((section) => <DashboardSection key={section.title} section={section} state={unavailable} />)}
  </View>;
}

const styles = StyleSheet.create({
  collection: { gap: 0, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  section: { paddingVertical: 13, gap: 9, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  headingRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  heading: { flex: 1, color: colors.ink, fontSize: 15, fontWeight: '700' },
  status: { backgroundColor: colors.accentSoft, borderRadius: radius.pill, paddingHorizontal: 9, paddingVertical: 4, color: colors.inkMuted, fontSize: 11, fontWeight: '700' },
  detail: { color: colors.inkMuted, fontSize: 13, lineHeight: 19 },
  retry: { minHeight: 48, justifyContent: 'center' },
  rows: { gap: 5 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  row: { minHeight: 50, padding: 11, flexDirection: 'row', alignItems: 'center', gap: 9, borderRadius: radius.small, backgroundColor: colors.paper, borderWidth: 1, borderColor: colors.border },
  discoveryRow: { flexBasis: 140, flexGrow: 1 },
  summaryRow: { flexBasis: 116, flexGrow: 1, backgroundColor: colors.accentSoft },
  copy: { flex: 1, gap: 3 },
  rowTitle: { color: colors.evergreenDark, fontWeight: '700', fontSize: 14 },
  dot: { width: 7, height: 7, borderRadius: 4, backgroundColor: colors.gold },
});
