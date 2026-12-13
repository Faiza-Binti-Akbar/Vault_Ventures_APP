import { router, useFocusEffect, useLocalSearchParams, usePreventRemove } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useAuth } from '../auth/AuthContext';
import { Button } from '../components/Button';
import { Notice } from '../components/Notice';
import { businessMessage, businessRequest, BusinessError, type Business } from '../services/businessApi';
import { type ReadinessAssessment, type ReadinessCurrent, type ReadinessInputs, type ReadinessResult, type ReadinessRubric } from '../services/readinessApi';
import { colors, radius } from '../theme';

type Snapshot = { business: Business; rubric: ReadinessRubric; inputs: ReadinessInputs; current: ReadinessCurrent };
type ViewMode = 'overview' | 'questionnaire' | 'history' | 'historical';
type Action = 'continue' | 'back' | 'exit' | 'calculate';
const questionLabels: Record<string, string> = {
  market_segment: 'Target customer segment', market_evidence: 'Evidence of demand', model_revenue: 'Revenue model',
  model_costs: 'Operating cost categories', competition_review: 'Customer alternatives review',
  competition_difference: 'Customer-tested advantage', scale_delivery: 'Repeatable delivery process',
  scale_capacity: 'Growth capacity plan', founder_experience: 'Relevant team experience',
  founder_gaps: 'Execution capability review', funding_basis: 'Funding plan or operating budget',
  funding_use: 'Uses and timing of spending', risk_review: 'Material risks review',
  risk_response: 'Risk response plan', validation_method: 'Customer validation completed',
  validation_findings: 'Customer validation findings', funding_target_bdt: 'Declared funding target (BDT)',
};
const humanizeMissing = (ids: string[]) => ids.map((id) => questionLabels[id] ?? id.replaceAll('_', ' '));
const formatAssessmentDate = (value: string) => new Intl.DateTimeFormat(undefined,
  { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value));

export default function ReadinessRoute() {
  const { account } = useAuth();
  const { id, edit } = useLocalSearchParams<{ id?: string; edit?: string }>();
  return account && typeof id === 'string' ? <ReadinessScreen key={`${account.accountId}:${id}:${edit}`} id={id} edit={edit === '1'} />
    : <SafeAreaView style={styles.screen}><Button label="My Businesses" onPress={() => router.replace('/businesses')} /></SafeAreaView>;
}

function ReadinessScreen({ id, edit }: { id: string; edit: boolean }) {
  const { authenticatedFetch } = useAuth();
  const base = `/${encodeURIComponent(id)}`;
  const path = base + '/readiness';
  const [snapshot, setSnapshot] = useState<Snapshot>();
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [position, setPosition] = useState(0);
  const [mode, setMode] = useState<ViewMode>('overview');
  const [history, setHistory] = useState<ReadinessAssessment[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [historic, setHistoric] = useState<ReadinessResult>();
  const [sourceAnswers,setSourceAnswers]=useState<{revision:number;answers:Record<string,string>}>();
  const [failure, setFailure] = useState('');
  const [savedNotice, setSavedNotice] = useState(false);
  const [busy, setBusy] = useState(false);
  const [conflict, setConflict] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [leave, setLeave] = useState<(() => void) | null>(null);
  const scope = useRef(0);
  const running = useRef(false);
  const factors = snapshot?.rubric.factors ?? [];
  const factor = factors[position];
  const questions = factors.flatMap((item) => item.questions);
  const changes = questions.filter(({ id: q }) => answers[q] !== snapshot?.inputs.answers[q])
    .map(({ id: q }) => ({ questionId: q, answerCode: answers[q] ?? null }));
  const disablePrevention = usePreventRemove(busy || changes.length > 0, ({ repeat }) => {
    if (!busy) setLeave(() => repeat);
  });

  useFocusEffect(useCallback(() => {
    const ticket = ++scope.current;
    setSnapshot(undefined);
    setFailure('');
    setSavedNotice(false);
    setConflict(false);
    setBusy(false);
    running.current = false;
    void Promise.all([
      businessRequest<Business>(authenticatedFetch, base),
      businessRequest<ReadinessRubric>(authenticatedFetch, path + '/rubric'),
      businessRequest<ReadinessInputs>(authenticatedFetch, path + '/inputs'),
      businessRequest<ReadinessCurrent>(authenticatedFetch, path + '/current'),
    ]).then(([business, rubric, inputs, current]) => {
      if (scope.current !== ticket) return;
      setSnapshot({ business: business.data, rubric: rubric.data, inputs: inputs.data, current: current.data });
      setAnswers(inputs.data.answers);
      setPosition(Math.max(0, rubric.data.factors.findIndex((item) => item.code === inputs.data.resumeFactor)));
      setMode(edit ? 'questionnaire' : 'overview');
    }).catch((error: unknown) => { if (scope.current === ticket) setFailure(businessMessage(error)); });
    return () => { scope.current += 1; };
  // attempt is the explicit reload token for focused requests.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authenticatedFetch, base, edit, path, attempt]));

  async function perform(task: (current: () => boolean) => Promise<void>) {
    if (running.current) return;
    const ticket = scope.current;
    const current = () => scope.current === ticket;
    running.current = true;
    setBusy(true);
    setFailure('');
    try { await task(current); }
    catch (error) {
      if (current()) {
        setFailure(businessMessage(error));
        if (error instanceof BusinessError && error.code === 'STALE_VERSION') setConflict(true);
      }
    } finally {
      if (current()) {
        running.current = false;
        setBusy(false);
      }
    }
  }

  function save(action: Action) {
    if (!snapshot || conflict) return;
    const target = Math.min(factors.length - 1, Math.max(0, position + (action === 'continue' ? 1 : action === 'back' ? -1 : 0)));
    void perform(async (current) => {
      const { data: inputs } = await businessRequest<ReadinessInputs>(authenticatedFetch, path + '/inputs', {
        method: 'PATCH', headers: { 'Content-Type': 'application/json', 'If-Match': `"${snapshot.inputs.revision}"` },
        body: JSON.stringify({ answers: changes, resumeFactor: factors[target].code }),
      });
      if (!current()) return;
      setSnapshot({ ...snapshot, inputs });
      setAnswers(inputs.answers);
      setPosition(target);
      setSavedNotice(true);
      if (action === 'exit') {
        disablePrevention();
        if (router.canGoBack()) router.back();
        else router.replace({ pathname: '/businesses', params: { id } });
      }
      if (action === 'calculate') {
        // Use the reviewed Business revision. A funding edit requires a reload before assessment.
        await businessRequest<ReadinessResult>(authenticatedFetch, path + '/assessments', {
          method: 'POST', headers: { 'If-Match': `"${inputs.revision}"`, 'X-Business-Revision': `"${snapshot.business.revision}"` },
        });
        if (!current()) return;
        const { data: result } = await businessRequest<ReadinessCurrent>(authenticatedFetch, path + '/current');
        if (!current()) return;
        setSnapshot({ ...snapshot, inputs, current: result });
        setMode('overview');
      }
    });
  }

  function loadHistory(next?: string) {
    void perform(async (current) => {
      const page = await businessRequest<ReadinessAssessment[]>(authenticatedFetch, path + '/assessments' +
        (next ? `?cursor=${encodeURIComponent(next)}` : ''));
      if (!current()) return;
      setHistory((previous) => next ? [...previous, ...page.data] : page.data);
      setCursor(page.page?.nextCursor ?? null);
      setMode('history');
    });
  }

  function openHistorical(assessmentId: string) {
    setSourceAnswers(undefined);
    void perform(async (current) => {
      const { data } = await businessRequest<ReadinessResult>(authenticatedFetch, path + '/assessments/' + encodeURIComponent(assessmentId));
      if (!current()) return;
      setHistoric(data);
      setMode('historical');
    });
  }

  return <SafeAreaView style={styles.screen}>
    <ScrollView contentContainerStyle={styles.body}>
      <Button label="Back to Business" variant="ghost" disabled={busy} onPress={() =>
        router.canGoBack() ? router.back() : router.replace({ pathname: '/businesses', params: { id } })} />
      {leave ? <View style={styles.panel}>
        <Notice title="Leave without saving?" message="Your latest selections will be discarded." tone="error" />
        <Button label="Discard selections" onPress={() => {
          setAnswers(snapshot?.inputs.answers ?? {});
          setLeave(null);
          leave();
        }} />
        <Button label="Keep editing" variant="ghost" onPress={() => setLeave(null)} />
      </View> : null}
      {failure ? <Notice title={snapshot ? 'Readiness action needs attention' : 'Readiness unavailable'} message={failure} tone="error" /> : null}
      {(!snapshot && failure || conflict) ? <Button label={conflict ? 'Reload saved assessment' : 'Retry readiness'} variant="secondary"
        onPress={() => setAttempt((value) => value + 1)} /> : null}
      {!snapshot && !failure ? <ActivityIndicator accessibilityLabel="Loading readiness" color={colors.evergreen} /> : null}
      {snapshot && <>
        <View style={styles.hero}>
          <Text style={styles.eyebrow}>{snapshot.business.businessName || 'Untitled Business'}</Text>
          <Text accessibilityRole="header" style={styles.title}>Business readiness</Text>
          <Text style={styles.heroCopy}>Use a rule-based assessment to review your evidence and plan what to improve.</Text>
        </View>
        {mode === 'overview' && <>
          <View style={styles.statusRow}>
            <Text accessibilityRole="header" style={styles.heading}>{snapshot.current.status === 'current' ? 'Current assessment'
              : snapshot.current.status === 'stale' ? 'Assessment needs reassessment'
                : snapshot.current.status === 'incomplete' ? 'Assessment incomplete' : 'Not assessed yet'}</Text>
            {snapshot.current.status !== 'unassessed' && <Text style={styles.statusBadge}>{snapshot.current.status}</Text>}
          </View>
          {snapshot.current.status === 'stale' && <Text style={styles.copy}>Saved answers or Business details changed. Reassess to refresh your result.</Text>}
          {snapshot.current.assessment && <Result result={snapshot.current.assessment} historical={snapshot.current.status === 'stale'} />}
          <View style={styles.actions}>
            <Button label={snapshot.current.assessment ? 'Reassess' : snapshot.inputs.revision || snapshot.inputs.resumeFactor ? 'Resume' : 'Start assessment'}
              disabled={busy} onPress={() => setMode('questionnaire')} />
            <Button label="History" variant="secondary" disabled={busy} onPress={() => loadHistory()} />
          </View>
          <Text style={styles.disclaimer}>Founder-reported, rule-based planning assessment. It is not verification, investment advice, a funding promise or Business approval.</Text>
        </>}
        {mode === 'questionnaire' && factor && <>
          <View style={styles.panel}>
            <Text style={styles.copy}>Factor {position + 1} of {factors.length} · {Object.keys(answers).length} of {questions.length} answered</Text>
            <View style={styles.track} accessible={false}>
              <View style={[styles.fill, { width: `${100 * Object.keys(answers).length / questions.length}%` }]} />
            </View>
            <Text accessibilityRole="header" style={styles.heading}>{factor.label}</Text>
            <Text accessibilityLiveRegion="polite" style={styles.copy}>{changes.length ? 'Unsaved selections'
              : savedNotice ? 'Progress saved' : snapshot.inputs.resumeFactor ? 'Resumed from saved progress' : 'Choose the strongest evidence you have.'}</Text>
            {factor.questions.map((question) => <View key={question.id} style={styles.question}>
              <Text style={styles.questionTitle}>{question.prompt}</Text>
              <View accessibilityRole="radiogroup" style={styles.options}>
                {question.options.map((option) => {
                  const selected = answers[question.id] === option.code;
                  return <Pressable key={option.code} accessibilityRole="radio" accessibilityState={{ checked: selected, disabled: busy }}
                    disabled={busy || conflict} style={[styles.option, selected && styles.selected]}
                    onPress={() => setAnswers((previous) => ({ ...previous, [question.id]: option.code }))}>
                    <View style={[styles.radio, selected && styles.radioSelected]} accessible={false} />
                    <Text style={styles.optionText}>{option.label}</Text>
                  </Pressable>;
                })}
              </View>
              {answers[question.id] && <Button label="Clear answer" variant="ghost" disabled={busy || conflict} onPress={() => setAnswers((previous) => {
                const next = { ...previous };
                delete next[question.id];
                return next;
              })} />}
            </View>)}
          </View>
          {position < factors.length - 1 && <Button label="Continue" disabled={busy || conflict} onPress={() => save('continue')} />}
          <Button label="Calculate assessment" variant={position === factors.length - 1 ? 'primary' : 'secondary'}
            disabled={busy || conflict || !snapshot.inputs.revision && !Object.keys(answers).length} onPress={() => save('calculate')} />
          <Button label="Save and Exit" variant="secondary" disabled={busy || conflict} onPress={() => save('exit')} />
          {position > 0 && <Button label="Previous factor" variant="ghost" disabled={busy || conflict} onPress={() => save('back')} />}
        </>}
        {mode === 'history' && <>
          <Text accessibilityRole="header" style={styles.heading}>Assessment history</Text>
          {!history.length && <Text style={styles.copy}>Saved assessments will appear here.</Text>}
          {history.map((item) => <Pressable accessibilityRole="button" style={styles.panel} key={item.id} disabled={busy}
            onPress={() => openHistorical(item.id)}>
            <Text style={styles.questionTitle}>{item.incomplete ? 'Incomplete assessment' : `Score ${item.overallScore}/100`}</Text>
            <Text style={styles.copy}>{formatAssessmentDate(item.createdAt)} · {item.rubricVersion === 'readiness-r1' ? 'Readiness rubric 1' : item.rubricVersion}</Text>
          </Pressable>)}
          {cursor && <Button label="Load earlier assessments" variant="secondary" disabled={busy} onPress={() => loadHistory(cursor)} />}
          <Button label="Back to assessment" variant="ghost" disabled={busy} onPress={() => setMode('overview')} />
        </>}
        {mode === 'historical' && historic && <>
          <Result result={historic} historical />
          <Button label="View source answers" variant="secondary" disabled={busy} onPress={()=>void perform(async(current)=>{const response=await businessRequest<{revision:number;answers:Record<string,string>}>(authenticatedFetch,path+'/input-versions/'+historic.inputRevision);if(current())setSourceAnswers(response.data);})}/>
          {sourceAnswers&&<View style={styles.panel}><Text style={styles.heading}>Saved answers · revision {sourceAnswers.revision}</Text>{historic.factors.flatMap(factor=>factor.evidence).filter(item=>Object.hasOwn(sourceAnswers.answers,item.questionId)).map(item=><View key={item.questionId}><Text style={styles.questionTitle}>{item.prompt}</Text><Text style={styles.copy}>{item.answerLabel??'Historical option unavailable'}</Text></View>)}</View>}
          <Button label="Back to history" variant="secondary" onPress={() => setMode('history')} />
        </>}
        {busy && <ActivityIndicator accessibilityLabel="Saving or loading assessment" color={colors.evergreen} />}
      </>}
    </ScrollView>
  </SafeAreaView>;
}

function Result({ result, historical }: { result: ReadinessResult; historical: boolean }) {
  const [showEvidence, setShowEvidence] = useState(false);
  return <>
    <View style={styles.panel}>
      <Text style={styles.copy}>{historical ? 'Historical result' : 'Founder-reported planning assessment'} · {result.rubricVersion === 'readiness-r1' ? 'Rubric 1' : result.rubricVersion}</Text>
      {result.overallScore == null ? <Text style={styles.scoreLabel}>More information needed</Text> : <View style={styles.scoreRow}>
        <View style={styles.scoreRing} accessibilityLabel={`Overall readiness score ${result.overallScore} out of 100`}>
          {Array.from({length:100},(_,index)=><View key={index} accessible={false} style={{position:'absolute',width:3,height:5,borderRadius:1,backgroundColor:index<(result.overallScore??0)?colors.evergreen:colors.border,transform:[{rotate:`${index*3.6}deg`},{translateY:-42}]}}/>)}
          <Text style={styles.score}>{result.overallScore}</Text><Text style={styles.scoreOutOf}>/100</Text>
        </View>
        <View style={styles.scoreCopy}><Text style={styles.questionTitle}>{result.incomplete ? 'Incomplete result' : historical ? 'Previous result' : 'Assessment score'}</Text>
          <Text style={styles.copy}>Planning feedback only. This is not verification, investment advice or approval.</Text></View>
      </View>}
      <Text style={styles.copy}>{formatAssessmentDate(result.createdAt)}</Text>
      <Text style={styles.copy}>Input revision {result.inputRevision} · schema {result.source.inputSchemaVersion}</Text>
      <Button label={showEvidence ? 'Hide scoring evidence' : 'Show scoring evidence'} variant="secondary" onPress={() => setShowEvidence(!showEvidence)} />
      {showEvidence && <>
        <Text style={styles.copy}>Evidence is Founder-reported. Documents and AI do not change this score. Overall rounding is applied once after combining the eight equally weighted factors.</Text>
        <Text style={styles.copy}>Funding snapshot: {result.source.fundingTargetBdt === null ? 'Not supplied' : result.source.fundingTargetBdt + ' BDT'}</Text>
        <Text style={styles.copy}>Rubric SHA-256: {result.source.rubricHash.match(/.{1,16}/g)?.join(' ')}</Text>
        <Text style={styles.copy}>Answers SHA-256: {result.source.answersHash.match(/.{1,16}/g)?.join(' ')}</Text>
      </>}
    </View>
    <View style={styles.panel}>
      <Text accessibilityRole="header" style={styles.heading}>Factor breakdown</Text>
      {result.factors.map((factor) => <View key={factor.code} style={styles.factor}>
        <Text style={styles.questionTitle}>{factor.label}</Text>
        <View style={styles.factorLine}><Text style={styles.copy}>{factor.incomplete ? 'Incomplete' : `${factor.score}/100`}</Text>
          {factor.weak && <Text accessibilityLabel="Improvement area" style={styles.weakBadge}>Needs attention</Text>}</View>
        {factor.incomplete ? <Text style={styles.copy}>Complete: {factor.missing.map(id=>factor.evidence.find(item=>item.questionId===id)?.prompt??humanizeMissing([id])[0]).join(', ')}.</Text>
          : <View style={styles.track} accessible={false}><View style={[styles.fill, { width: `${factor.score}%` }]} /></View>}
        {showEvidence && <>
          <Text style={styles.copy}>Weight {factor.weightBps / 100}% · {factor.contribution ? `Contribution ${factor.contribution.numerator / factor.contribution.denominator} of 100 overall points before rounding` : 'Contribution withheld until complete'}</Text>
          {factor.evidence.map(item=><View key={item.questionId}><Text style={styles.questionTitle}>{item.prompt}</Text><Text style={styles.copy}>{item.answerLabel ?? 'Not answered'} · {item.points === null ? 'No points assigned' : `${item.points}/100 question points`}</Text></View>)}
        </>}
      </View>)}
    </View>
    {result.recommendations.length > 0 && <View style={styles.panel}>
      <Text accessibilityRole="header" style={styles.heading}>Improvement suggestions</Text>
      {result.recommendations.map((item) => <Text key={item.factorCode} style={styles.copy}>{item.message}</Text>)}
    </View>}
  </>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.cream },
  body: { width: '100%', maxWidth: 760, alignSelf: 'center', padding: 18, paddingBottom: 44, gap: 16 },
  hero: { backgroundColor: colors.evergreenDark, padding: 21, borderRadius: radius.large, gap: 9 },
  eyebrow: { color: colors.gold, fontSize: 14, fontWeight: '700' },
  title: { color: colors.paper, fontSize: 26, fontWeight: '800' },
  heroCopy: { color: colors.mint, fontSize: 15, lineHeight: 23 },
  panel: { backgroundColor: colors.paper, padding: 17, borderRadius: radius.large, gap: 13, borderWidth: 1, borderColor: colors.border },
  heading: { color: colors.ink, fontWeight: '800', fontSize: 20 },
  statusRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  statusBadge: { overflow: 'hidden', borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 5, backgroundColor: colors.mint, color: colors.evergreenDark, fontSize: 12, fontWeight: '700', textTransform: 'capitalize' },
  copy: { color: colors.inkMuted, lineHeight: 21, fontSize: 14 },
  scoreRow: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  scoreRing: { width: 92, height: 92, borderRadius: 46, backgroundColor: colors.mint, justifyContent: 'center', alignItems: 'center' },
  score: { color: colors.evergreenDark, fontSize: 26, lineHeight: 30, fontWeight: '800' },
  scoreOutOf: { color: colors.inkMuted, fontSize: 12, fontWeight: '700' },
  scoreCopy: { flex: 1, gap: 6 },
  scoreLabel: { color: colors.evergreenDark, fontSize: 21, fontWeight: '800' },
  disclaimer: { color: colors.inkMuted, fontSize: 13, lineHeight: 19, paddingHorizontal: 2 },
  question: { paddingTop: 12, gap: 10, borderTopWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  questionTitle: { color: colors.ink, fontSize: 16, fontWeight: '700', lineHeight: 22 },
  options: { gap: 8 },
  option: { flexDirection: 'row', alignItems: 'center', minHeight: 48, padding: 10, gap: 10,
    borderWidth: 1, borderColor: colors.border, borderRadius: radius.small },
  selected: { backgroundColor: colors.mint, borderColor: colors.evergreen },
  optionText: { flex: 1, color: colors.ink, fontSize: 15, lineHeight: 21 },
  radio: { width: 16, height: 16, borderRadius: 8, borderWidth: 1, borderColor: colors.evergreen },
  radioSelected: { borderWidth: 5 },
  track: { height: 6, borderRadius: 3, backgroundColor: colors.mint, overflow: 'hidden' },
  fill: { height: '100%', backgroundColor: colors.evergreen },
  factor: { gap: 5, paddingVertical: 6 },
  factorLine: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  weakBadge: { color: colors.danger, backgroundColor: colors.dangerSoft, borderRadius: radius.pill, overflow: 'hidden', paddingHorizontal: 8, paddingVertical: 3, fontSize: 11, fontWeight: '700' },
  actions: { flexDirection: 'row', gap: 8 },
});
