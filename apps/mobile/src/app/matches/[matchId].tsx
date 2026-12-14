import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useAuth } from '../../auth/AuthContext';
import { colors } from '../../theme';
import { getMatchDetail, type MatchResult } from '../../services/matchingApi';

export default function MatchDetailScreen() {
  const { matchId,businessId,role } = useLocalSearchParams<{ matchId: string;businessId?:string;role?:string }>();
  const { account, authenticatedFetch } = useAuth();
  const [result, setResult] = useState<MatchResult>();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  useFocusEffect(useCallback(() => {
    let active = true;
    setResult(undefined);
    setError('');
    setLoading(true);
    void (async () => {
      try {
        if (!account?.accountId || !matchId) throw new Error('Match details are unavailable.');
        const founderRole=role==='investor'||role==='professional'?role:null;
        const detail = await getMatchDetail(authenticatedFetch, matchId,founderRole&&businessId?{businessId,role:founderRole}:null);
        if (active) setResult(detail.result);
      } catch (cause) {
        if (active) setError(cause instanceof Error ? cause.message : 'Match details are unavailable.');
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => { active = false; };
  }, [account, authenticatedFetch, businessId, matchId, role]));

  return <ScrollView contentContainerStyle={s.page}>
    <Pressable accessibilityRole="button" onPress={() => router.back()}><Text style={s.link}>‹ Back to matches</Text></Pressable>
    <Text style={s.kicker}>MATCH EXPLANATION</Text>
    {loading ? <ActivityIndicator accessibilityLabel="Loading match details" color={colors.evergreen} /> : error ? <View accessibilityRole="alert" style={s.card}>
      <Text style={s.body}>{error}</Text><Pressable accessibilityRole="button" onPress={() => router.back()}><Text style={s.link}>Return to recommendations</Text></Pressable>
    </View> : result ? <>
      {result.participant ? <>
        <Text style={s.kicker}>{result.role==='investor'?'INVESTOR':'SKILLED PROFESSIONAL'} · SHARED PROFILE</Text>
        <Text accessibilityRole="header" style={s.title}>{result.participant.displayName||'Name not provided'}</Text>
        {result.participant.headline&&<Text style={s.body}>{result.participant.headline}</Text>}
        {result.participant.bio&&<View style={s.card}><Text style={s.body}>{result.participant.bio}</Text></View>}
        {!!result.participant.industries.length&&<View style={s.card}><Text style={s.heading}>Shared industries</Text><Text style={s.body}>{result.participant.industries.map(tag=>tag.label).join(' · ')}</Text></View>}
        {!!result.participant.skills?.length&&<View style={s.card}><Text style={s.heading}>Shared skills</Text><Text style={s.body}>{result.participant.skills.map(tag=>tag.label).join(' · ')}</Text></View>}
      </> : null}
      {!result.participant && result.business ? <>
      <Text accessibilityRole="header" style={s.title}>{result.business.businessName}</Text>
      <Text style={s.body}>{[result.business.industryLabel, result.business.stageLabel, result.business.location].filter(Boolean).join(' · ')}</Text>
      {result.business.description ? <View style={s.card}><Text style={s.body}>{result.business.description}</Text></View> : null}
      </> : null}
      <View style={s.scoreCard}>
        <Text style={s.kicker}>DETERMINISTIC MATCH · {result.formulaVersion}</Text>
        {result.rankable ? <><Text style={s.score}>{result.compatibility?.toFixed(0)}%</Text>
          <Text style={s.heading}>{result.grade} compatibility</Text>
          <Text style={s.body}>{result.completeness?.toFixed(0)}% weighted evidence coverage</Text></>
          : <><Text style={s.heading}>Insufficient evidence to rank</Text>
            <Text style={s.body}>The result does not meet the evidence and primary-factor requirements for a rank or grade.</Text></>}
      </View>
      <View style={s.card}>
        <Text style={s.heading}>Factor explanation</Text>
        {result.explanation.factors.map(factor => <View key={factor.factor} style={s.factor}>
          <View style={s.factorHead}><Text style={s.factorName}>{factor.factor}</Text><Text style={stateStyle(factor.state)}>{stateLabel(factor.state)}</Text></View>
          <Text style={s.caption}>Evidence: {factor.evidence}</Text>
        </View>)}
        {result.explanation.alignments.length > 0 && <Text style={s.body}>Alignments: {result.explanation.alignments.join(', ')}</Text>}
        {result.explanation.gaps.length > 0 && <Text style={s.body}>Potential gaps: {result.explanation.gaps.join(', ')}</Text>}
        {result.explanation.unknown.length > 0 && <Text style={s.body}>Not enough information: {result.explanation.unknown.join(', ')}</Text>}
      </View>
      {result.explanation.improve.length > 0 && <View style={s.card}>
        <Text style={s.heading}>Your profile actions</Text>{result.explanation.improve.map(item => <Text key={item} style={s.body}>• {item}</Text>)}
      </View>}
      <Text style={s.caption}>Broad explanations may reveal aspects of your preferences and the Business matching inputs. Source values and private provenance are not shown. A score does not guarantee investment or employment.</Text>
    </> : null}
  </ScrollView>;
}

function stateLabel(state: string) { return state === 'aligned' ? 'Aligned' : state === 'gap' ? 'Potential gap' : state === 'partial' ? 'Partially known' : 'Unknown'; }
function stateStyle(state: string) { return [s.state, state === 'aligned' ? s.good : state === 'gap' ? s.gap : s.neutral]; }
const s = StyleSheet.create({
  page: { padding: 20, paddingBottom: 44, gap: 16, maxWidth: 760, width: '100%', alignSelf: 'center' },
  kicker: { fontSize: 11, fontWeight: '800', letterSpacing: 1.2, color: colors.evergreen },
  title: { fontSize: 29, fontWeight: '800', color: colors.ink },
  card: { padding: 18, borderRadius: 16, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.paper, gap: 12 },
  scoreCard: { padding: 20, borderRadius: 18, backgroundColor: colors.mint, gap: 8 },
  heading: { fontSize: 18, fontWeight: '800', color: colors.ink }, body: { fontSize: 14, lineHeight: 21, color: colors.inkMuted },
  caption: { fontSize: 12, lineHeight: 18, color: colors.inkMuted }, link: { color: colors.evergreenDark, fontWeight: '800', paddingVertical: 8 },
  score: { color: colors.evergreenDark, fontSize: 40, fontWeight: '900' }, factor: { paddingVertical: 9, borderTopWidth: 1, borderTopColor: colors.border, gap: 4 },
  factorHead: { flexDirection: 'row', justifyContent: 'space-between', gap: 12 }, factorName: { fontSize: 14, fontWeight: '700', color: colors.ink },
  state: { fontSize: 12, fontWeight: '800' }, good: { color: colors.success }, gap: { color: colors.danger }, neutral: { color: colors.inkMuted },
});
