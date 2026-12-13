import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { useAuth } from '../auth/AuthContext';
import { Button } from '../components/Button';
import { Notice } from '../components/Notice';
import { businessMessage, businessRequest, wizardLabels, type BusinessSummary } from '../services/businessApi';
import { readinessLabel } from '../services/readinessApi';
import { businessStatusLabel } from '../services/businessPresentation';
import { colors, radius } from '../theme';
import { formatBdt } from '../utils/formatBdt';
import { BusinessFileImage } from './BusinessFileImage';

export function BusinessOverview() {
  const { authenticatedFetch } = useAuth();
  const [summary, setSummary] = useState<BusinessSummary>();
  const [failure, setFailure] = useState('');
  const [attempt, setAttempt] = useState(0);
  useFocusEffect(useCallback(() => {
    let current = true;
    setFailure('');
    void businessRequest<BusinessSummary>(authenticatedFetch, '/summary')
      .then(({ data }) => { if (current) setSummary(data); })
      .catch((error: unknown) => { if (current) setFailure(businessMessage(error)); });
    return () => { current = false; };
  // Incrementing attempt explicitly invalidates the focused request.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authenticatedFetch, attempt]));
  const latest = summary?.preview[0];
  return <>
    <View style={styles.overview}>
      <Text accessibilityRole="header" style={styles.heading}>Business overview</Text>
      {summary && <View style={styles.metrics}>
        <View style={styles.metric}><Text style={styles.number}>{summary.totalBusinesses}</Text><Text style={styles.caption}>Owned businesses</Text></View>
        <View style={styles.metric}><Text style={styles.number}>{summary.draftBusinesses}</Text><Text style={styles.caption}>Drafts</Text></View>
        <View style={styles.metric}><Text style={styles.number}>{summary.pendingBusinesses}</Text><Text style={styles.caption}>Under review</Text></View>
        <View style={styles.metric}><Text style={styles.number}>{summary.publishedBusinesses}</Text><Text style={styles.caption}>Published</Text></View>
      </View>}
      {!summary && !failure && <ActivityIndicator color={colors.mint} accessibilityLabel="Loading businesses" />}
    </View>
    {!!failure && <>
      <Notice title="Business data unavailable" message={failure} tone="error" />
      <Button label="Retry businesses" variant="secondary" onPress={() => setAttempt(attempt + 1)} />
    </>}
    <Button label="+ New Business" onPress={() => router.push({ pathname: '/businesses', params: { mode: 'new' } })} />
    {!!summary && <View style={styles.panel}>
      <Text accessibilityRole="header" style={styles.title}>My Businesses</Text>
      {summary.preview.length === 0 && <Text style={styles.captionDark}>Start your first Business by saving a private draft.</Text>}
      {summary.preview.map((item) => <Pressable key={item.id} accessibilityRole="button" style={styles.row}
        onPress={() => router.push({ pathname: '/businesses', params: { id: item.id } })}>
        <BusinessFileImage businessId={item.id} fileId={item.logoFileId} name={item.businessName} />
        <View style={styles.copy}>
          <Text style={styles.title}>{item.businessName || 'Untitled Business'}</Text>
          <Text style={styles.captionDark}>{[item.industryLabel, item.stageLabel].filter(Boolean).join(' · ') || 'Private Business'}</Text>
          {(item.fundingTargetBdt != null || item.requiredSkillCount > 0) && <Text style={styles.captionDark}>
            {[item.fundingTargetBdt != null ? `Target ${formatBdt(item.fundingTargetBdt, true)}` : null,
              item.requiredSkillCount > 0 ? `${item.requiredSkillCount} required ${item.requiredSkillCount === 1 ? 'skill' : 'skills'}` : null].filter(Boolean).join(' · ')}
          </Text>}
          <Text style={styles.readiness}>{readinessLabel(item.readiness)}</Text>
        </View>
        <Text style={styles.badge}>{businessStatusLabel[item.status]}</Text>
      </Pressable>)}
      {latest && <Button variant="secondary" label={['pending_review','published'].includes(latest.status)?'View latest Business status':'Continue latest draft'} onPress={() =>
        router.push({ pathname: '/businesses', params: { id: latest.id,...(!['pending_review','published'].includes(latest.status)&&{mode:'edit'}) } })} />}
      {latest && <Button variant="secondary" label="Open latest readiness" onPress={() =>
        router.push({ pathname: '/readiness', params: { id: latest.id } })} />}
      {latest?.wizardResumeStep && <Text style={styles.captionDark}>Resume at {wizardLabels[latest.wizardResumeStep]}</Text>}
      <Button variant="ghost" label="View all businesses" onPress={() => router.push('/businesses')} />
    </View>}
  </>;
}

const styles = StyleSheet.create({
  overview: { backgroundColor: colors.evergreenDark, borderRadius: radius.large, padding: 18, gap: 14 },
  heading: { color: colors.gold, fontSize: 16, fontWeight: '800' },
  metrics: { flexDirection: 'row', flexWrap:'wrap', gap: 10 },
  metric: { flexGrow:1,flexBasis:'40%', backgroundColor: colors.evergreen, padding: 13, borderRadius: radius.small },
  number: { color: colors.paper, fontWeight: '800', fontSize: 25 },
  caption: { color: colors.paper, fontSize: 12, lineHeight: 17 },
  captionDark: { color: colors.inkMuted, fontSize: 13 },
  panel: { backgroundColor: colors.paper, padding: 17, gap: 11, borderRadius: radius.large, borderWidth: 1, borderColor: colors.border },
  title: { color: colors.ink, fontSize: 16, fontWeight: '700' },
  copy: { flex: 1, gap: 4 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 58, borderTopWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  badge: { color: colors.evergreenDark, backgroundColor: colors.mint, padding: 6, borderRadius: 8, overflow: 'hidden', fontWeight: '700' },
  readiness: { color: colors.evergreen, fontSize: 13, fontWeight: '700' },
});
