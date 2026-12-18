import { router } from 'expo-router';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import React, { useEffect, useState } from 'react';
import { useAuth } from '../auth/AuthContext';
import { DashboardExperience, type DashboardRenderState } from './DashboardExperience';
import type { ParticipantProfile } from '../services/profileApi';
import { colors, radius, spacing, typography } from '../theme';
import { DashboardIcon } from './DashboardIcon';
import { getMatches, type MatchPage, type MatchResult } from '../services/matchingApi';
import type { BusinessListItem } from '../services/businessApi';
import { businessStatusLabel } from '../services/businessPresentation';
import { readinessLabel } from '../services/readinessApi';
import { DashboardRelationships } from './DashboardRelationships';

export function FounderDashboard({ profile, tier }: { profile: ParticipantProfile; tier: number; emailVerified: boolean }) {
  const { authenticatedFetch } = useAuth();
  const name = profile.profileFields.displayName?.trim().split(/\s+/)[0];
  return <DashboardExperience role="founder" profile={profile} tier={tier}>
    {(state) => {
      const { business, businessItems, businessState, summary, selectBusiness, refreshBusiness } = state;
      return <>
      <View style={styles.greeting}>
        <View style={styles.greetingCopy}>
          <Text style={styles.role}>FOUNDER WORKSPACE</Text>
          <Text accessibilityRole="header" style={styles.title}>Good morning{name ? `, ${name}` : ''}</Text>
          <Text style={styles.sub}>Your venture, review queue and next action.</Text>
        </View>
      </View>
        <Pressable accessibilityRole="button" accessibilityLabel={`Select active Business. Current: ${business?.businessName || 'none selected'}`} onPress={selectBusiness} style={styles.selector}>
          <View style={styles.selectorCopy}><Text style={styles.selectorCaption}>ACTIVE BUSINESS</Text>
            <Text numberOfLines={1} style={styles.selectorName}>{business?.businessName || (businessState === 'empty' ? 'Create your first' : businessState === 'loading' ? 'Loading Businesses' : 'Choose a Business')}</Text></View>
          <View style={styles.selectorIcon}><DashboardIcon name="chevron" color={colors.accent} /></View>
        </Pressable>
      <View style={styles.hero}>
        <View style={styles.heroHead}><View><Text style={styles.heroEyebrow}>BUSINESS OVERVIEW</Text><Text style={styles.heroTitle}>{business?.businessName || 'Your venture'}</Text></View>
          {business ? <Text style={styles.heroStatus}>{businessStatusLabel[business.status] ?? 'Status unavailable'}</Text> : null}</View>
        {summary ? <View style={styles.metrics}>
          <Metric label="Owned Businesses" value={String(summary.totalBusinesses)} />
          <Metric label="In review" value={String(summary.pendingBusinesses)} />
          <Metric label="Published" value={String(summary.publishedBusinesses)} />
        </View> : <Text style={styles.heroHint}>{businessState === 'loading' ? 'Loading your businesses…' : 'Business totals are unavailable.'}</Text>}
        {business ? <Text style={styles.heroHint}>{business.industryLabel || 'Industry not set'}{business.stageLabel ? ` · ${business.stageLabel}` : ''}</Text> : null}
        <View style={styles.heroBottom}>
          <View style={styles.heroActionCopy}><Text style={styles.heroActionLabel}>NEXT ACTION</Text><Text numberOfLines={1} style={styles.heroActionTitle}>{nextStep(business?.status)}</Text><Text numberOfLines={1} style={styles.heroHint}>{business?.readiness?.recommendation || nextDetail(business?.status)}</Text></View>
          {business ? <Pressable accessibilityRole="button" accessibilityLabel={`Continue: ${nextStep(business.status)}`} onPress={() => router.push({ pathname: business.status === 'published' ? '/readiness' : '/businesses', params: { id: business.id, ...(business.status === 'published' ? {} : !['pending_review', 'published'].includes(business.status) ? { mode: 'edit' } : {}) } })} style={styles.nextButton}><Text style={styles.nextButtonText}>{business.status === 'published' ? 'Readiness' : business.status === 'pending_review' ? 'View status' : 'Continue'}</Text><DashboardIcon name="chevron" color={colors.white} /></Pressable> : <Pressable accessibilityRole="button" onPress={() => router.push({ pathname: '/businesses', params: { mode: 'new' } })} style={styles.nextButton}><Text style={styles.nextButtonText}>Create Business</Text></Pressable>}
        </View>
      </View>
      <View style={styles.actionRail} accessibilityLabel="Active Business shortcuts">
        <ActionLink icon="folder" title="Documents" disabled={!business} onPress={() => business && router.push({ pathname: '/businesses', params: { id: business.id } })} />
        <ActionLink icon="search" title="Discover people" disabled={!business || business.status !== 'published'} onPress={() => business?.status === 'published' && router.push({ pathname: '/discovery/participants', params: { businessId: business.id } })} />
        <ActionLink icon="plus" title="New Business" onPress={() => router.push({ pathname: '/businesses', params: { mode: 'new' } })} />
      </View>
      <DashboardRelationships role="founder" businessId={business?.id} />
      <SectionTitle title="My Businesses" action="View all" onPress={() => router.push('/businesses')} />
      <View style={styles.card}>
        {businessState === 'loading' ? <Loading label="Loading Businesses" /> : null}
        {businessState === 'error' ? <Unavailable title="Businesses unavailable" detail="Your owned Businesses could not be loaded." action="Retry" onPress={refreshBusiness} /> : null}
        {businessState === 'empty' ? <Unavailable title="Your venture workspace starts here" detail="Create a Business to build a profile, assess readiness and prepare for eligible discovery." action="Create Business" onPress={() => router.push({ pathname: '/businesses', params: { mode: 'new' } })} /> : null}
        {businessState === 'ready' && businessItems.length ? businessItems.slice(0, 3).map((item) => <Pressable key={item.id} accessibilityRole="button" accessibilityLabel={`Open ${item.businessName || 'unnamed Business'} details`} onPress={() => router.push({ pathname: '/businesses', params: { id: item.id } })} style={styles.businessRow}>
          <View style={styles.businessMark}><Text style={styles.markText}>{(item.businessName || 'B').charAt(0).toUpperCase()}</Text></View>
          <View style={styles.businessCopy}><Text style={styles.businessName}>{item.businessName || 'Unnamed Business'}</Text>
            <Text style={styles.muted}>{[item.industryLabel, item.stageLabel].filter(Boolean).join(' · ') || businessStatusLabel[item.status]}</Text></View>
          <View style={styles.businessState}><Text style={styles.stateLabel}>{businessStatusLabel[item.status] ?? 'Status unavailable'}</Text><Text style={styles.readinessLabel}>{readinessLabel(item.readiness)}</Text></View>
        </Pressable>) : null}
      </View>
      <SectionTitle title="Recommended Investors" action={business?.status === 'published' ? 'Manage consent' : undefined}
        onPress={() => business && router.push({ pathname: '/matches', params: { businessId: business.id } })} />
      <RecommendationSection fetcher={authenticatedFetch} business={business} role="investor" />
      <SectionTitle title="Recommended Skilled Professionals" action={business?.status === 'published' ? 'Manage consent' : undefined}
        onPress={() => business && router.push({ pathname: '/matches', params: { businessId: business.id } })} />
      <RecommendationSection fetcher={authenticatedFetch} business={business} role="professional" />
      <SectionTitle title="Saved for this Business" action={business ? 'View saved' : undefined}
        onPress={() => business && router.push({ pathname: '/saved-items', params: { businessId: business.id } })} />
      <SavedCounterparties state={state} business={business} />
      </>;
    }}
  </DashboardExperience>;
}

function RecommendationSection({ fetcher, business, role }: { fetcher: Parameters<typeof getMatches>[0]; business?: BusinessListItem; role: 'investor'|'professional' }) {
  const [response, setResponse] = useState<{ key: string; page?: MatchPage; error?: string }>();
  const [attempt, setAttempt] = useState(0);
  const businessId = business?.id;
  const businessStatus = business?.status;
  const key = `${business?.id ?? ''}:${business?.status ?? ''}:${role}:${attempt}`;
  useEffect(() => {
    let active = true;
    if (!businessId || businessStatus !== 'published') return () => { active = false; };
    void getMatches(fetcher, { businessId, role, limit: 3 })
      .then((page) => { if (active) setResponse({ key, page }); })
      .catch((issue: unknown) => { if (active) setResponse({ key, error: issue instanceof Error ? issue.message : 'Matching is unavailable.' }); });
    return () => { active = false; };
  }, [businessId, businessStatus, fetcher, key, role]);
  const current = response?.key === key ? response : undefined;
  if (!business || business.status !== 'published') return <Unavailable title="Recommendations unlock after publication" detail={business ? `This Business is ${business.status.replace('_', ' ')}. Only an eligible published revision can request ranked recommendations.` : 'Select an eligible published Business to see role-specific recommendations.'} action={business ? 'Manage Business' : undefined} onPress={business ? () => router.push({ pathname: '/businesses', params: { id: business.id } }) : undefined} />;
  if (!current) return <Loading label="Checking eligible, consented matches" />;
  if (current.error) return <Unavailable title="Recommendations unavailable" detail="The matching service could not be reached." action="Retry" onPress={() => setAttempt((value) => value + 1)} />;
  if (current.page?.status === 'locked') return <Unavailable title="Recommendations are currently unavailable" detail="Listing review, publication and moderation controls must be connected before recommendations can be shown." action="Review matching consent" onPress={() => router.push({ pathname: '/matches', params: { businessId: business.id } })} />;
  if (current.page?.status === 'consent_required') return <Unavailable title="Business matching consent needed" detail="Allow this recommendation purpose for the selected published Business revision to request a match." action="Review consent" onPress={() => router.push({ pathname: '/matches', params: { businessId: business.id } })} />;
  if (!current.page || current.page.results.length === 0) return <Unavailable title="No eligible people yet" detail="Only current, consented participants with enough matching evidence appear here." action="Manage consent" onPress={() => router.push({ pathname: '/matches', params: { businessId: business.id } })} />;
  return <View style={styles.recommendations}>{current.page.results.map((item) => <RecommendationCard key={item.publicId} item={item} business={business} role={role} />)}</View>;
}

function RecommendationCard({ item, business, role }: { item: MatchResult; business: BusinessListItem; role: 'investor'|'professional' }) {
  const name = item.participant?.displayName || item.participant?.headline || (role === 'investor' ? 'Investor profile' : 'Skilled Professional');
  return <Pressable accessibilityRole="button" accessibilityLabel={`Open ${role} match explanation for ${name}`} onPress={() => router.push({ pathname: '/matches/[matchId]', params: { matchId: item.publicId, businessId: business.id, role } })} style={styles.recommendationCard}>
    <View style={styles.recommendationHead}><View style={styles.personMark}><DashboardIcon name={role === 'investor' ? 'chart' : 'person'} color={colors.accentStrong} /></View><View style={styles.recommendationCopy}><Text numberOfLines={1} style={styles.businessName}>{name}</Text><Text numberOfLines={1} style={styles.muted}>{item.participant?.headline || (role === 'investor' ? 'Investor' : 'Skilled Professional')}{item.participant?.industries.length ? ` · ${item.participant.industries.map((entry) => entry.label).join(', ')}` : ''}</Text></View><DashboardIcon name="chevron" color={colors.inkMuted} /></View>
    <View style={styles.scoreRow}><Score label="Compatibility" value={item.compatibility} /><Score label="Weighted evidence completeness" value={item.completeness} /></View>
    <View style={styles.recommendationFooter}><Text style={styles.rankLabel}>{item.rankable && item.grade ? item.grade : 'Not ranked'}</Text><Text style={styles.explanation}>View match explanation</Text></View>
  </Pressable>;
}

function Score({ label, value }: { label: string; value: number|null }) {
  const percentage = value == null ? null : Math.max(0, Math.min(100, Math.round(value)));
  return <View style={styles.scoreBox}><View style={styles.scoreHeading}><Text style={styles.scoreLabel}>{label}</Text><Text style={styles.scoreValue}>{percentage == null ? '—' : `${percentage}%`}</Text></View><View style={styles.scoreTrack}>{percentage != null ? <View style={[styles.scoreFill, { width: `${percentage}%` }]} /> : null}</View></View>;
}

function Metric({ label, value }: { label: string; value: string }) { return <View style={styles.metric}><Text style={styles.metricValue}>{value}</Text><Text style={styles.metricLabel}>{label}</Text></View>; }
function SectionTitle({ title, action, onPress }: { title: string; action?: string; onPress?(): void }) { return <View style={styles.sectionHead}><Text style={styles.sectionTitle}>{title}</Text>{action && onPress ? <Pressable accessibilityRole="button" onPress={onPress} style={styles.sectionLink}><Text style={styles.sectionLinkText}>{action}</Text></Pressable> : null}</View>; }
function Loading({ label }: { label: string }) { return <View style={styles.loading}><ActivityIndicator color={colors.accent} /><Text style={styles.muted}>{label}</Text></View>; }
function Unavailable({ title, detail, action, onPress }: { title: string; detail: string; action?: string; onPress?(): void }) { return <View style={styles.unavailable}><Text style={styles.cardTitle}>{title}</Text><Text style={styles.muted}>{detail}</Text>{action && onPress ? <Pressable accessibilityRole="button" onPress={onPress} style={styles.secondaryAction}><Text style={styles.actionText}>{action}</Text></Pressable> : null}</View>; }
function ActionLink({ icon, title, onPress, disabled }: { icon: 'plus'|'search'|'folder'; title: string; onPress(): void; disabled?: boolean }) { return <Pressable accessibilityRole="button" accessibilityState={{ disabled }} disabled={disabled} onPress={onPress} style={[styles.actionLink, disabled && styles.disabled]}><DashboardIcon name={icon} color={disabled ? colors.inkMuted : colors.accent} /><Text style={styles.actionLinkText}>{title}</Text></Pressable>; }
function nextStep(status?: BusinessListItem['status']) { return !status ? 'Select or create a Business' : status === 'published' ? 'Review the latest readiness assessment' : status === 'pending_review' ? 'Your Business is under review' : status === 'approved' ? 'Review publication status' : status === 'rejected' ? 'Review feedback and update your Business' : 'Complete the Business profile and review readiness'; }
function nextDetail(status?: BusinessListItem['status']) { return !status ? 'Your Business data will appear after selection.' : status === 'published' ? 'Recommendation access still checks the current approved revision and required consents.' : status === 'pending_review' ? 'Counterparty discovery stays unavailable while approval is pending.' : 'Draft Businesses are private and are not included in counterparty discovery.'; }
function SavedCounterparties({ state, business }: { state: DashboardRenderState; business?: BusinessListItem }) {
  const items = state.savedItems.filter((item) => item.targetType === 'investor' || item.targetType === 'professional');
  if (!business) return <Unavailable title="Select a Business" detail="Saved counterparties are filtered to your active Business." />;
  if (state.savedItemsError) return <Unavailable title="Saved counterparties unavailable" detail={state.savedItemsError} action="Retry" onPress={state.refreshSavedItems} />;
  if (!items.length) return <Unavailable title="No saved counterparties" detail="Save an opted-in Investor or Skilled Professional from this Business discovery list." />;
  return <View style={styles.card}>{items.map((item) => <View key={item.bookmarkId} style={styles.businessRow}>
    <View style={[styles.businessMark, styles.personMark]}><DashboardIcon name={item.targetType === 'investor' ? 'chart' : 'person'} color={colors.accentStrong} /></View>
    <View style={styles.businessCopy}><Text style={styles.businessName}>{item.available && item.target && 'displayName' in item.target ? item.target.displayName || item.target.headline || 'Saved participant' : 'Unavailable participant'}</Text>
      <Text style={styles.muted}>{item.targetType === 'investor' ? 'Investor' : 'Skilled Professional'}{item.available ? '' : ' · profile no longer available'}</Text></View>
  </View>)}</View>;
}

const styles = StyleSheet.create({
  greeting: { gap: spacing.small },
  greetingCopy: { minWidth: 0, gap: spacing.xsmall },
  role: { color: colors.accent, fontSize: typography.caption, fontWeight: '800', letterSpacing: 1.1 },
  title: { color: colors.ink, fontSize: 25, lineHeight: 31, fontWeight: '800', letterSpacing: -0.5 },
  sub: { color: colors.inkMuted, fontSize: typography.body },
  selector: { width: '100%', minHeight: 58, paddingHorizontal: spacing.medium, paddingVertical: spacing.small, flexDirection: 'row', alignItems: 'center', gap: spacing.small, borderWidth: 1, borderColor: colors.lineStrong, borderRadius: radius.medium, backgroundColor: colors.surface },
  selectorCopy: { flex: 1, gap: 1 },
  selectorCaption: { color: colors.inkMuted, fontSize: 11, fontWeight: '700', letterSpacing: 0.5 },
  selectorName: { color: colors.ink, fontSize: typography.body, lineHeight: 21, fontWeight: '700' },
  selectorIcon: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  hero: { backgroundColor: colors.accentStrong, borderRadius: radius.large, padding: spacing.large, gap: spacing.medium, overflow: 'hidden' },
  heroHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.small },
  heroEyebrow: { color: colors.whiteMuted, fontSize: 10, fontWeight: '800', letterSpacing: 1 },
  heroTitle: { color: colors.white, fontSize: 21, lineHeight: 26, fontWeight: '800', letterSpacing: -0.35 },
  heroStatus: { color: colors.highlight, fontSize: typography.caption, fontWeight: '700', textTransform: 'capitalize' },
  heroHint: { color: colors.whiteMuted, fontSize: typography.caption },
  metrics: { flexDirection: 'row', borderTopWidth: 1, borderTopColor: colors.whiteBorder, paddingTop: spacing.medium },
  metric: { flex: 1 }, metricValue: { color: colors.white, fontSize: 20, fontWeight: '800' }, metricLabel: { color: colors.whiteMuted, fontSize: 11, lineHeight: 15 },
  heroBottom: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderTopWidth: 1, borderTopColor: colors.whiteBorder, paddingTop: spacing.small, gap: spacing.small },
  heroActionCopy: { flex: 1, gap: 2 }, heroActionLabel: { color: colors.highlight, fontSize: 10, fontWeight: '800', letterSpacing: 0.7 }, heroActionTitle: { color: colors.white, fontSize: typography.caption, fontWeight: '700' },
  inlineAction: { minHeight: 40, flexDirection: 'row', alignItems: 'center', gap: 2 }, inlineActionText: { color: colors.white, fontSize: typography.caption, fontWeight: '700' },
  sectionHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: spacing.small },
  sectionTitle: { color: colors.ink, fontSize: typography.bodyLarge, fontWeight: '700', letterSpacing: -0.2 }, sectionLink: { minHeight: 40, justifyContent: 'center', paddingHorizontal: spacing.xsmall }, sectionLinkText: { color: colors.accent, fontSize: typography.caption, fontWeight: '700' },
  card: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, borderRadius: radius.medium, padding: spacing.medium, gap: spacing.small },
  businessRow: { minHeight: 54, flexDirection: 'row', alignItems: 'center', gap: spacing.small, paddingVertical: spacing.xsmall },
  businessMark: { width: 40, height: 40, borderRadius: radius.small, backgroundColor: colors.accentSoft, justifyContent: 'center', alignItems: 'center' }, markText: { color: colors.accentStrong, fontSize: 16, fontWeight: '800' }, personMark: { backgroundColor: colors.accentSoftStrong },
  businessCopy: { flex: 1, gap: 2 }, businessName: { color: colors.ink, fontSize: typography.body, fontWeight: '700' }, muted: { color: colors.inkMuted, fontSize: typography.caption, lineHeight: 18 },
  recommendations: { gap: spacing.small }, recommendationCard: { padding: spacing.medium, gap: spacing.small, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, borderRadius: radius.medium }, recommendationHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.small }, recommendationCopy: { flex: 1, gap: 2 }, scoreRow: { flexDirection: 'row', gap: spacing.small }, scoreBox: { flex: 1, minWidth: 0, gap: 6, padding: spacing.small, backgroundColor: colors.surfaceRaised, borderRadius: radius.small }, scoreHeading: { minHeight: 38, justifyContent: 'space-between' }, scoreLabel: { color: colors.inkMuted, fontSize: 12, lineHeight: 16 }, scoreValue: { color: colors.accentStrong, fontSize: 16, lineHeight: 20, fontWeight: '800' }, scoreTrack: { height: 5, borderRadius: radius.pill, backgroundColor: colors.line, overflow: 'hidden' }, scoreFill: { height: '100%', borderRadius: radius.pill, backgroundColor: colors.accent }, recommendationFooter: { minHeight: 34, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line, paddingTop: spacing.xsmall }, rankLabel: { color: colors.positive, fontSize: typography.caption, fontWeight: '700' }, explanation: { color: colors.accent, fontSize: typography.caption, fontWeight: '700' },
  businessState: { alignItems: 'flex-end', gap: 3 }, stateLabel: { color: colors.accentStrong, fontSize: 11, fontWeight: '700', textTransform: 'capitalize' }, readinessLabel: { color: colors.inkMuted, fontSize: 11 },
  secondaryAction: { minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line, paddingTop: spacing.small },
  actionText: { color: colors.accentStrong, fontSize: typography.caption, fontWeight: '700' }, counter: { color: colors.inkMuted, fontSize: 11 },
  nextButton: { minHeight: 44, paddingHorizontal: spacing.medium, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.xsmall, borderRadius: radius.small, backgroundColor: colors.accentStrong },
  nextButtonText: { color: colors.white, fontSize: typography.caption, fontWeight: '800' },
  cardTitle: { color: colors.ink, fontSize: typography.body, fontWeight: '700' },
  actionRail: { flexDirection: 'row', justifyContent: 'space-between', gap: spacing.xsmall, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line, paddingBottom: spacing.small },
  actionLink: { minHeight: 44, paddingHorizontal: spacing.xsmall, flexDirection: 'row', alignItems: 'center', gap: 5 },
  actionLinkText: { color: colors.accentStrong, fontSize: 11, fontWeight: '700' }, disabled: { opacity: 0.52 },
  unavailable: { backgroundColor: colors.surfaceRaised, borderWidth: 1, borderColor: colors.line, borderRadius: radius.medium, padding: spacing.medium, gap: spacing.xsmall }, loading: { minHeight: 60, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.small }, sectionHint: { color: colors.inkMuted, fontSize: 11, lineHeight: 16 },
  profileHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.small }, profileCopy: { flex: 1, gap: 2 },
  modalBackdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: colors.scrim }, modal: { maxHeight: '80%', backgroundColor: colors.canvas, borderTopLeftRadius: radius.large, borderTopRightRadius: radius.large, padding: spacing.large, gap: spacing.medium }, modalHead: { minHeight: 48, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }, selectedBusiness: { backgroundColor: colors.accentSoft, borderRadius: radius.small }, createBusiness: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: spacing.small, paddingHorizontal: spacing.small },
});

