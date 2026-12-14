import { router } from 'expo-router';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import type { ParticipantProfile } from '../services/profileApi';
import { colors, radius, spacing, typography } from '../theme';
import { DashboardIcon } from './DashboardIcon';
import { DashboardExperience, dashboardMoney, dashboardReadable, type DashboardRenderState } from './DashboardExperience';
import type { MatchResult } from '../services/matchingApi';

export function InvestorDashboard({ profile, tier }: { profile: ParticipantProfile; tier: number; emailVerified: boolean }) {
  const fields = profile.profileFields;
  const name = fields.displayName?.trim().split(/\s+/)[0];
  return <DashboardExperience role="investor" profile={profile} tier={tier}>
    {(state) => <>
      <View style={styles.greeting}><Text style={styles.kicker}>INVESTOR WORKSPACE</Text>
        <Text accessibilityRole="header" style={styles.title}>Good morning{name ? `, ${name}` : ''}</Text>
        <Text style={styles.subtitle}>Your investment mandate and eligible opportunities.</Text></View>
      <View style={styles.mandate}>
        <View style={styles.mandateHead}><Text style={styles.mandateTitle}>Investment mandate</Text><View style={styles.privateTag}><DashboardIcon name="shield" color={colors.highlight} /><Text style={styles.privateText}>PRIVATE · YOUR PROFILE</Text></View></View>
        <Text style={styles.amountCaption}>Declared available budget</Text><Text style={styles.amount}>{dashboardMoney(fields.availableAmount)}</Text>
        <View style={styles.rangeRow}><View style={styles.range}><Text style={styles.rangeLabel}>Minimum investment</Text><Text style={styles.rangeValue}>{dashboardMoney(fields.minAmount)}</Text></View><View style={styles.range}><Text style={styles.rangeLabel}>Maximum investment</Text><Text style={styles.rangeValue}>{dashboardMoney(fields.maxAmount)}</Text></View></View>
        <View style={styles.preferences}><Text style={styles.prefTitle}>Preferences</Text>
          <Text style={styles.prefText}>{[fields.industries?.join(', '), fields.stagePreference ? dashboardReadable(fields.stagePreference) : undefined, fields.riskPreference ? `${dashboardReadable(fields.riskPreference)} risk` : undefined, fields.involvementPreference ? dashboardReadable(fields.involvementPreference) : undefined].filter(Boolean).join(' · ') || 'Investment preferences not set'}</Text>
        </View>
        <Pressable accessibilityRole="button" onPress={() => router.push({ pathname: '/edit-profile', params: { section: 'investor' } })} style={styles.editMandate}><DashboardIcon name="sliders" color={colors.white} /><Text style={styles.editMandateText}>Edit investment preferences</Text><DashboardIcon name="chevron" color={colors.white} /></Pressable>
      </View>
      <Section title="Recommended Businesses" action="Discover" onPress={() => router.push('/discovery')} />
      <Recommendations state={state} />
      <Section title="Matching consent" action="Review disclosure" onPress={() => router.push('/matches')} />
      <View style={styles.consentCard}><View style={styles.consentIcon}><DashboardIcon name="shield" color={colors.accent} /></View><View style={styles.consentCopy}><Text style={styles.cardTitle}>Profile matching</Text><Text style={styles.secondary}>{state.matchingConsent ? state.matchingConsent.granted ? 'Consent granted' : 'Consent not granted' : 'Consent status unavailable'}</Text></View><Pressable accessibilityRole="button" accessibilityLabel="Review matching disclosure and consent" onPress={() => router.push('/matches')} style={styles.touch}><DashboardIcon name="chevron" color={colors.accent} /></Pressable></View>
      <Section title="Discoverability & consent" action="Privacy controls" onPress={() => router.push('/discoverability')} />
      <View style={styles.consentCard}>
        <View style={styles.consentIcon}><DashboardIcon name="shield" color={colors.accent} /></View>
        <View style={styles.consentCopy}><Text style={styles.cardTitle}>Your profile visibility</Text><Text style={styles.secondary}>{state.discoverability ? `${state.discoverability.consents.generalDiscovery.granted ? 'Discovery on' : 'Discovery off'} · ${state.discoverability.consents.matchCandidate.granted ? 'matching consent on' : 'matching consent off'}` : 'Consent status unavailable'}</Text></View>
        <Pressable accessibilityRole="button" onPress={() => router.push('/discoverability')} style={styles.touch}><DashboardIcon name="chevron" color={colors.accent} /></Pressable>
      </View>
      <Section title="Saved Businesses" action="View saved" onPress={() => router.push('/saved-items')} />
      <SavedSummary state={state} />
      <Section title="Profile readiness" action="Edit profile" onPress={() => router.push('/profile')} />
      <ProfileSummary />
    </>}
  </DashboardExperience>;
}

function Recommendations({ state }: { state: DashboardRenderState }) {
  if (state.loading && !state.matchPage) return <Loading label="Checking eligible recommendations" />;
  if (state.failure && !state.matchPage) return <Unavailable title="Recommendations unavailable" detail="The matching service could not be reached." onPress={state.refresh} action="Retry" />;
  if (state.matchPage?.status === 'locked') return <Unavailable title="Recommendations are currently unavailable" detail="Listing review, publication and moderation controls must be connected before recommendations can be shown." action="Browse published Businesses" onPress={() => router.push('/discovery')} />;
  if (state.matchPage?.status === 'consent_required' || (state.matchPage && !state.matchingConsent?.granted)) return <Unavailable title="Matching consent needed" detail="Review the approved profile-field disclosure before your profile preferences are used to calculate recommendations." action="Review consent" onPress={() => router.push('/matches')} />;
  if (!state.matchPage || state.matchPage.results.length === 0) return <Unavailable title="No eligible recommendations yet" detail="Eligible, published Business opportunities will appear here when your consent and the publication gates allow matching." action="Browse Discovery" onPress={() => router.push('/discovery')} />;
  return <View style={styles.stack}>{state.matchPage.results.slice(0, 3).map((item) => <MatchCard key={item.publicId} item={item} />)}</View>;
}

function MatchCard({ item }: { item: MatchResult }) {
  return <Pressable accessibilityRole="button" onPress={() => router.push({ pathname: '/matches/[matchId]', params: { matchId: item.publicId } })} style={styles.matchCard}>
    <View style={styles.matchHead}><View style={styles.businessIcon}><Text style={styles.businessInitial}>{(item.business?.businessName || 'B').charAt(0).toUpperCase()}</Text></View><View style={styles.matchCopy}><Text style={styles.cardTitle}>{item.business?.businessName || 'Published Business'}</Text><Text style={styles.secondary}>{[item.business?.industryLabel, item.business?.stageLabel].filter(Boolean).join(' · ') || 'Founder-published opportunity'}</Text></View><DashboardIcon name="chevron" color={colors.inkMuted} /></View>
    {item.business?.description ? <Text numberOfLines={2} style={styles.secondary}>{item.business.description}</Text> : null}
    <View style={styles.indicatorRow}><Percent label="Compatibility" value={item.compatibility} tone="accent" /><Percent label="Weighted evidence completeness" value={item.completeness} tone="positive" /></View>
    <View style={styles.matchFooter}><Text style={styles.grade}>{item.rankable && item.grade ? item.grade : 'Not ranked'}</Text><Text style={styles.why}>Why this match? · Score factors</Text></View>
  </Pressable>;
}

export function Percent({ label, value, tone }: { label: string; value: number|null; tone: 'accent'|'positive' }) {
  const color = tone === 'positive' ? colors.positive : colors.accent;
  return <View style={styles.percentBox}><View style={styles.percentHead}><Text style={styles.percentLabel}>{label}</Text><Text style={[styles.percentValue, { color }]}>{value == null ? '—' : `${Math.round(value)}%`}</Text></View>{value != null ? <View style={styles.track}><View style={[styles.trackFill, { width: `${Math.max(0, Math.min(value, 100))}%`, backgroundColor: color }]} /></View> : null}</View>;
}

function SavedSummary({ state }: { state: DashboardRenderState }) {
  if (state.loading && !state.savedItems.length) return <Loading label="Loading saved Businesses" />;
  if (state.savedItemsError) return <Unavailable title="Saved Businesses unavailable" detail={state.savedItemsError} action="Retry" onPress={state.refreshSavedItems} />;
  if (!state.savedItems.length) return <Unavailable title="Your shortlist is empty" detail="Save an eligible published Business from Discovery to keep it here." action="Explore Discovery" onPress={() => router.push('/discovery')} />;
  return <View style={styles.card}>{state.savedItems.filter((item) => item.targetType === 'business').map((item) => <View key={item.bookmarkId} style={styles.savedRow}><View style={styles.savedIcon}><DashboardIcon name="bookmark" color={colors.accent} /></View><View style={styles.matchCopy}><Text style={styles.cardTitle}>{item.available && item.target && 'businessName' in item.target ? item.target.businessName : 'Saved Business'}</Text><Text style={styles.secondary}>{item.available ? 'Private saved opportunity' : 'This saved target is no longer available'}</Text></View></View>)}</View>;
}

function ProfileSummary() {
  return <View style={styles.card}><Text style={styles.cardTitle}>Investor profile readiness</Text><Text style={styles.secondary}>Profile completion status is not yet available. Review your declared details and investment preferences.</Text>
    <Pressable accessibilityRole="button" onPress={() => router.push('/edit-profile')} style={styles.profileAction}><Text style={styles.actionLabel}>Review profile details</Text><DashboardIcon name="chevron" color={colors.accent} /></Pressable></View>;
}
function Section({ title, action, onPress }: { title: string; action?: string; onPress?(): void }) { return <View style={styles.sectionHead}><Text style={styles.sectionTitle}>{title}</Text>{action && onPress ? <Pressable accessibilityRole="button" onPress={onPress} style={styles.sectionLink}><Text style={styles.link}>{action}  ›</Text></Pressable> : null}</View>; }
function Loading({ label }: { label: string }) { return <View style={styles.unavailable}><ActivityIndicator color={colors.accent} /><Text style={styles.secondary}>{label}</Text></View>; }
function Unavailable({ title, detail, action, onPress }: { title: string; detail: string; action?: string; onPress?(): void }) { return <View style={styles.unavailable}><Text style={styles.cardTitle}>{title}</Text><Text style={styles.secondary}>{detail}</Text>{action && onPress ? <Pressable accessibilityRole="button" onPress={onPress} style={styles.inlineAction}><Text style={styles.actionLabel}>{action}  ›</Text></Pressable> : null}</View>; }

const styles = StyleSheet.create({
  greeting: { gap: spacing.xsmall }, kicker: { color: colors.roleInvestor, fontSize: typography.caption, fontWeight: '800', letterSpacing: 1.1 }, title: { color: colors.ink, fontSize: 25, lineHeight: 31, fontWeight: '800', letterSpacing: -0.4 }, subtitle: { color: colors.inkMuted, fontSize: typography.body },
  mandate: { backgroundColor: colors.accentStrong, borderRadius: radius.large, padding: spacing.large, gap: spacing.medium }, mandateHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.small }, mandateTitle: { color: colors.white, fontSize: typography.bodyLarge, fontWeight: '700' }, privateTag: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, minHeight: 30, borderRadius: radius.pill, backgroundColor: colors.whiteMuted }, privateText: { fontSize: 11, color: colors.accentStrong, fontWeight: '800' }, amountCaption: { color: colors.whiteMuted, fontSize: typography.caption }, amount: { color: colors.white, fontSize: 27, fontWeight: '800', letterSpacing: -0.4 }, rangeRow: { flexDirection: 'row', gap: spacing.small }, range: { flex: 1, padding: spacing.small, borderWidth: 1, borderColor: colors.whiteBorder, borderRadius: radius.small, backgroundColor: colors.whiteMuted }, rangeLabel: { color: colors.whiteMuted, fontSize: 11 }, rangeValue: { color: colors.white, fontSize: typography.caption, fontWeight: '700', marginTop: 3 }, preferences: { borderTopWidth: 1, borderTopColor: colors.whiteBorder, paddingTop: spacing.small, gap: 3 }, prefTitle: { color: colors.highlight, fontSize: 11, fontWeight: '800', textTransform: 'uppercase', letterSpacing: 0.7 }, prefText: { color: colors.white, fontSize: typography.caption, lineHeight: 18 }, editMandate: { minHeight: 42, borderTopWidth: 1, borderTopColor: colors.whiteBorder, paddingTop: spacing.small, flexDirection: 'row', alignItems: 'center', gap: spacing.small }, editMandateText: { color: colors.white, flex: 1, fontSize: typography.caption, fontWeight: '700' },
  sectionHead: { minHeight: 35, marginTop: spacing.xsmall, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }, sectionTitle: { color: colors.ink, fontSize: typography.bodyLarge, fontWeight: '700', letterSpacing: -0.2 }, sectionLink: { minHeight: 40, justifyContent: 'center', paddingHorizontal: 3 }, link: { color: colors.accent, fontSize: typography.caption, fontWeight: '700' },
  unavailable: { minHeight: 74, padding: spacing.medium, gap: spacing.xsmall, alignItems: 'flex-start', justifyContent: 'center', backgroundColor: colors.surfaceRaised, borderWidth: 1, borderColor: colors.line, borderRadius: radius.medium }, card: { padding: spacing.medium, gap: spacing.small, backgroundColor: colors.surface, borderRadius: radius.medium, borderWidth: 1, borderColor: colors.line }, cardTitle: { color: colors.ink, fontSize: typography.body, fontWeight: '700' }, secondary: { color: colors.inkMuted, fontSize: typography.caption, lineHeight: 18 }, inlineAction: { minHeight: 40, justifyContent: 'center' }, actionLabel: { color: colors.accent, fontSize: typography.caption, fontWeight: '700' },
  matchCard: { padding: spacing.medium, gap: spacing.small, borderWidth: 1, borderColor: colors.line, borderRadius: radius.medium, backgroundColor: colors.surface }, stack: { gap: spacing.small }, matchHead: { flexDirection: 'row', gap: spacing.small, alignItems: 'center' }, businessIcon: { width: 42, height: 42, borderRadius: 12, backgroundColor: colors.accentSoft, alignItems: 'center', justifyContent: 'center' }, businessInitial: { color: colors.accentStrong, fontSize: typography.body, fontWeight: '800' }, matchCopy: { flex: 1 }, indicatorRow: { flexDirection: 'row', gap: spacing.small }, percentBox: { flex: 1, minWidth: 0, padding: spacing.small, backgroundColor: colors.surfaceRaised, borderWidth: 1, borderColor: colors.line, borderRadius: radius.small, gap: 7 }, percentHead: { gap: 3 }, percentLabel: { color: colors.inkMuted, fontSize: 11, lineHeight: 15 }, percentValue: { fontSize: 16, fontWeight: '800' }, track: { height: 5, borderRadius: 4, backgroundColor: colors.line, overflow: 'hidden' }, trackFill: { height: '100%', borderRadius: 4 }, matchFooter: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line, paddingTop: spacing.small, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }, grade: { color: colors.positive, fontSize: typography.caption, fontWeight: '700' }, why: { color: colors.accent, fontSize: 11, fontWeight: '700' },
  consentCard: { flexDirection: 'row', alignItems: 'center', gap: spacing.small, padding: spacing.medium, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, borderRadius: radius.medium }, consentIcon: { width: 38, height: 38, borderRadius: 11, backgroundColor: colors.accentSoft, alignItems: 'center', justifyContent: 'center' }, consentCopy: { flex: 1, gap: 2 }, touch: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' }, savedRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.small }, savedIcon: { width: 38, height: 38, borderRadius: 11, backgroundColor: colors.accentSoft, alignItems: 'center', justifyContent: 'center' }, profileAction: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 40, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line },
});
