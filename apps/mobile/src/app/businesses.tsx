import { router, useFocusEffect, useLocalSearchParams, usePreventRemove } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAuth } from '../auth/AuthContext';
import { Button } from '../components/Button';
import { FormField } from '../components/FormField';
import { Notice } from '../components/Notice';
import { businessMessage, BusinessError, businessRequest, createBusinessOperationKey, wizardSteps, wizardLabels, type WizardStep, type Business, type BusinessListItem, type Draft, type RequiredSkill } from '../services/businessApi';
import { getProfileCatalog, type CatalogEntry } from '../services/profileApi';
import { colors, radius } from '../theme';
import { readWorkspace } from '../workspace/WorkspaceContext';
import { isDashboardOnboarding } from '../workspace/dashboardProfile';
import { BusinessSkillPicker } from '../workspace/BusinessSkillPicker';
import { formatBdt } from '../utils/formatBdt';
import { BusinessFilesPanel } from '../workspace/BusinessFilesPanel';
import { BusinessFileImage } from '../workspace/BusinessFileImage';
import { BusinessLifecycle } from '../workspace/BusinessLifecycle';
import { businessStatusLabel } from '../services/businessPresentation';
import { readinessLabel } from '../services/readinessApi';
import { BusinessDemand, DemandSummary } from '../workspace/BusinessDemand';
import { UnlistedBusinessSkills } from '../workspace/UnlistedBusinessSkills';
import { BusinessInvestment, InvestmentSummary } from '../workspace/BusinessInvestment';
import {BusinessAnalysisSources} from '../workspace/BusinessAnalysisSources';

const empty: Draft = { businessName: null, description: null, industry: null, businessStage: null, location: null,
  microProposedTerms:null,largeStandardProposedTerms:null,
  declaredTeamSize:null,
  industryDetail:null,stageDetail:null,
  problemStatement:null,proposedSolution:null,targetCustomer:null,revenueMethod:null,
  riskLevel:null,expectedInvolvement:null,requiredExperienceLevel:null,requiredAvailability:null,compensationPreference:null,
  businessModelSummary: null, marketCompetitionSummary: null, teamCapabilitySummary: null, tractionValidationSummary: null,
  fundingTargetBdt: null, fundingPurpose: null, professionalRequirementsNote: null };
const groups = {
  business_model: { field: 'businessModelSummary', label: 'Business model', hint: 'Describe how the Business creates value and earns revenue.' },
  market_competition: { field: 'marketCompetitionSummary', label: 'Market and competition', hint: 'Describe the market, intended customers and alternatives they use today.' },
  team_capability: { field: 'teamCapabilitySummary', label: 'Business team and capability', hint: 'Describe capabilities and roles specific to this Business.' },
  traction_validation: { field: 'tractionValidationSummary', label: 'Traction and customer validation', hint: 'Summarize the evidence you have from customers or early operations.' },
} as const;
const fields = Object.keys(empty) as (keyof Draft)[];
const fieldLabels: Record<keyof Draft, string> = {
  microProposedTerms:'Micro proposal (nonbinding)',largeStandardProposedTerms:'Large / Standard proposal (nonbinding)',
  declaredTeamSize:'Founder-reported team headcount',
  industryDetail:'Specific industry or specialism',stageDetail:'Stage context',
  problemStatement:'Customer problem',proposedSolution:'Proposed solution',targetCustomer:'Target customers',revenueMethod:'Revenue method',
  riskLevel:'Founder-reported risk',expectedInvolvement:'Investor involvement',requiredExperienceLevel:'Required experience',requiredAvailability:'Required commitment',compensationPreference:'Compensation preference',
  businessName: 'Business name', description: 'Description', industry: 'Industry', businessStage: 'Business stage',
  location: 'Location', businessModelSummary: 'Business model', marketCompetitionSummary: 'Market and competition',
  teamCapabilitySummary: 'Business team and capability', tractionValidationSummary: 'Traction and customer validation',
  fundingTargetBdt: 'Declared funding target (BDT)', fundingPurpose: 'Intended use of funds',
  professionalRequirementsNote: 'Additional capability needed',
};
const valuesOf = (record: Business) => Object.fromEntries(fields.map((field) => [field, record[field] ?? null])) as Draft;
const inputs = [
  ['businessName', 'Business name', 160], ['description', 'Description', 5000], ['location', 'Location', 160],
] as const;

export default function BusinessesRoute() {
  const { account } = useAuth();
  const { mode, id, editStep } = useLocalSearchParams<{ mode?: string; id?: string; editStep?: WizardStep }>();
  return account ? <BusinessScreen key={`${account.accountId}:${mode}:${id}:${editStep}`} mode={mode} id={id} editStep={editStep} /> : null;
}

function BusinessScreen({ mode, id, editStep }: { mode?: string; id?: string; editStep?: WizardStep }) {
  const { authenticatedFetch } = useAuth();
  const creating = mode === 'new';
  const editing = mode === 'edit' || creating;
  const [ready, setReady] = useState(false);
  const [failure, setFailure] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [items, setItems] = useState<BusinessListItem[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [record, setRecord] = useState<Business>();
  const [draft, setDraft] = useState(empty);
  const [skills, setSkills] = useState<RequiredSkill[]>([]);
  const [unlistedSkills, setUnlistedSkills] = useState<string[]>([]);
  const [investmentModes,setInvestmentModes]=useState<string[]>([]);
  const [step, setStep] = useState<WizardStep>('basics');
  const [newer, setNewer] = useState<Business>();
  const [leave, setLeave] = useState<(() => void) | null>(null);
  const [catalogues, setCatalogues] = useState<CatalogEntry[][]>([]);
  const [expanded, setExpanded] = useState('');
  const [busy, setBusy] = useState(false);
  const [conflict, setConflict] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const focusVersion = useRef(0);
  const inFlight = useRef(false);
  const creation = useRef<{ key: string; body: string; target: WizardStep; exit: boolean } | null>(null);
  const [uncertain, setUncertain] = useState(false);
  const title = editing ? (creating && !record ? 'New Business' : 'Edit draft') : id ? 'Business Details' : 'My Businesses';
  const position = wizardSteps.indexOf(step);
  const stepNumber = position + 1;
  const updateFileRevision = (revision: number) => setRecord((previous) =>
    previous && revision === previous.revision + 1 ? { ...previous, revision } : previous);
  const acceptBusiness = useCallback((business:Business)=>setRecord(previous=>!previous||previous.id===business.id&&previous.revision<=business.revision?business:previous),[]);
  const group = step !== 'basics' && step !== 'review' && step !== 'funding_requirement' ? groups[step] : null;
  const dirty = fields.filter((field) => (draft[field]?.trim() || null) !== (record?.[field] ?? null));
  const selectedCodes = skills.map(({ code }) => code).sort();
  const curatedSkillsDirty = JSON.stringify(selectedCodes) !== JSON.stringify((record?.requiredSkills ?? []).map(({ code }) => code).sort());
  const unlistedDirty = JSON.stringify([...unlistedSkills].sort()) !== JSON.stringify([...(record?.unlistedRequiredSkills ?? [])].sort());
  const skillsDirty = curatedSkillsDirty || unlistedDirty;
  const modesDirty=JSON.stringify([...investmentModes].sort())!==JSON.stringify([...(record?.acceptedInvestmentTypes??[])].sort());
  const allowRemoval = usePreventRemove(editing && (busy || uncertain || dirty.length > 0 || skillsDirty || modesDirty), ({ repeat }) => {
    if (!busy && !uncertain) setLeave(() => repeat);
  });

  useFocusEffect(useCallback(() => {
    let current = true;
    focusVersion.current += 1;
    setReady(false);
    setFailure('');
    void (async () => {
      const profile = await readWorkspace(authenticatedFetch);
      if (profile.roleCode !== 'founder' || isDashboardOnboarding(profile.completeness)) {
        throw new Error('Open your eligible Founder workspace to manage businesses.');
      }
      if (id && !creating) {
        const { data } = await businessRequest<Business>(authenticatedFetch, `/${encodeURIComponent(id)}`);
        if (!current) return;
        setRecord(data);
        setDraft(valuesOf(data));
        setSkills(data.requiredSkills ?? []);
        setUnlistedSkills(data.unlistedRequiredSkills ?? []);
        setInvestmentModes(data.acceptedInvestmentTypes??[]);
        setStep(editStep && wizardSteps.includes(editStep) ? editStep : data.wizardResumeStep ?? 'basics');
      } else if (!creating) {
        const page = await businessRequest<BusinessListItem[]>(authenticatedFetch);
        if (!current) return;
        setItems(page.data);
        setCursor(page.page?.nextCursor ?? null);
      }
      if (editing) {
        const lists = await Promise.all(['industry', 'business_stage', 'skill'].map((list) => getProfileCatalog(authenticatedFetch, list)));
        if (!current) return;
        setCatalogues(lists);
      }
      if (current) { setConflict(false); setReady(true); }
    })().catch((error: unknown) => { if (current) setFailure(businessMessage(error)); });
    return () => { current = false; focusVersion.current += 1; };
  // Incrementing attempt explicitly invalidates the focused request.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authenticatedFetch, creating, editing, id, editStep, attempt]));

  async function save(target: WizardStep, exit = false) {
    if (inFlight.current || conflict || (!creating && !record)) return;
    const amount = draft.fundingTargetBdt?.trim();
    if (amount && !/^\d{1,16}(?:\.\d{1,2})?$/.test(amount)) {
      const message = 'Use up to 16 whole digits and 2 decimal places in BDT.';
      setErrors({ fundingTargetBdt: message });
      setFailure(message);
      setStep('funding_requirement');
      return;
    }
    inFlight.current = true;
    const version = focusVersion.current;
    setBusy(true);
    setFailure('');
    setErrors({});
    try {
      const initial = !record;
      const changes = Object.fromEntries(dirty.map((field) => [field, draft[field]]));
      const body = JSON.stringify({ ...changes, ...(curatedSkillsDirty && { requiredSkillCodes: selectedCodes }), ...(unlistedDirty && { unlistedRequiredSkills: unlistedSkills }), ...(modesDirty&&{acceptedInvestmentTypes:investmentModes}),wizardResumeStep: target });
      if (initial && !creation.current) {
        creation.current = { key: createBusinessOperationKey(), body, target, exit };
      }
      if (initial) setUncertain(true);
      const operation = creation.current;
      const result = await businessRequest<Business>(authenticatedFetch, initial ? '' : `/${record?.id}`, {
        method: initial ? 'POST' : 'PATCH',
        headers: initial
          ? { 'Content-Type': 'application/json', 'Idempotency-Key': operation!.key }
          : { 'Content-Type': 'application/json', 'If-Match': `"${record?.revision}"` },
        body: initial ? operation!.body : body,
      });
      if (focusVersion.current !== version) return;
      creation.current = null;
      setUncertain(false);
      setRecord(result.data);
      setDraft(valuesOf(result.data));
      setSkills(result.data.requiredSkills ?? []);
      setUnlistedSkills(result.data.unlistedRequiredSkills ?? []);
      setInvestmentModes(result.data.acceptedInvestmentTypes??[]);
      setStep(operation?.target ?? target);
      setExpanded('');
      if (operation?.exit ?? exit) {
        allowRemoval();
        router.dismissTo('/home');
      }
    } catch (error) {
      if (focusVersion.current !== version) return;
      if (error instanceof BusinessError) {
        setErrors(error.fields);
        setConflict(error.code === 'STALE_VERSION');
        if (error.code === 'VALIDATION_FAILED') creation.current = null;
        if (error.code === 'STALE_VERSION' && record) {
          const latest = await businessRequest<Business>(authenticatedFetch, `/${record.id}`).catch(() => null);
          if (focusVersion.current !== version) return;
          setNewer(latest?.data);
        }
      }
      setFailure(creation.current && (!(error instanceof BusinessError) || ['UNAVAILABLE', 'INTERNAL_ERROR'].includes(error.code))
        ? 'We could not confirm whether your draft was saved. Retry this same save to avoid creating a duplicate.'
        : businessMessage(error));
      setUncertain(Boolean(creation.current));
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  async function nextPage() {
    if (!cursor || inFlight.current) return;
    inFlight.current = true;
    const version = focusVersion.current;
    setBusy(true);
    setFailure('');
    try {
      const page = await businessRequest<BusinessListItem[]>(authenticatedFetch, `?cursor=${encodeURIComponent(cursor)}`);
      if (focusVersion.current !== version) return;
      setItems((previous) => [...previous, ...page.data]);
      setCursor(page.page?.nextCursor ?? null);
    } catch (error) {
      if (focusVersion.current === version) setFailure(businessMessage(error));
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }
  const { saved } = useLocalSearchParams<{ saved?: string }>();
  return <SafeAreaView style={styles.page}>
    <View style={styles.header}>
      <Button label="‹ Back" variant="ghost" disabled={editing && (busy || uncertain || conflict)}
        onPress={() => {
          if (editing && position > 0) { setStep(wizardSteps[position - 1]); setExpanded(''); }
          else if (router.canGoBack()) router.back();
          else router.replace('/home');
        }} />
      <Text style={styles.kicker}>FOUNDER WORKSPACE</Text>
    </View>
    <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <Text role="heading" style={styles.title}>{title}</Text>
      {leave && !busy && !uncertain && <>
        <Notice tone="error" title="Leave without saving?" message="Your unsaved changes will be discarded." />
        <Button label="Keep editing" variant="secondary" onPress={() => setLeave(null)} />
        <Button label="Discard changes and leave" variant="ghost" onPress={() => { allowRemoval(); leave(); }} />
      </>}
      {!!failure && <Notice tone="error" title={ready ? 'Action needs attention' : 'Businesses unavailable'} message={failure} />}
      {!ready ? (failure ? <Button label="Try again" onPress={() => setAttempt(attempt + 1)} /> : <ActivityIndicator color={colors.evergreen} />) : editing && record && ['pending_review','published'].includes(record.status) ? <>
        <Notice tone="demo" title="Business content is locked" message="Review or publication is in progress. Open Business Details for available lifecycle actions." />
        <Button label="View Business Details" onPress={()=>{allowRemoval();router.replace({pathname:'/businesses',params:{id:record.id}});}}/>
      </> : editing ? <>
        <Text style={styles.kicker}>STEP {stepNumber} OF 7</Text>
        <View style={styles.track} accessible={false}><View style={[styles.fill, { width: `${stepNumber / 7 * 100}%` }]} /></View>
        <Text accessibilityRole="header" style={styles.name}>{wizardLabels[step]}</Text>
        <Text style={styles.muted} accessibilityLiveRegion="polite">
          {busy ? 'Saving…' : conflict ? 'Save conflict' : failure ? 'Save not confirmed' : dirty.length || skillsDirty || modesDirty ? 'Unsaved changes'
            : record ? `Saved · Resume at ${wizardLabels[record.wizardResumeStep ?? 'basics']}` : 'Private draft · All fields optional'}
        </Text>
        {step === 'basics' && <>
        <Text style={styles.muted}>Add the identity and context you want to save for this Business.</Text>
        {inputs.map(([field, label, maxLength]) => <FormField key={field} label={label} error={errors[field]} value={draft[field] ?? ''}
          editable={!busy && !uncertain && !conflict} multiline={field === 'description'} roomy={field === 'description'} maxLength={maxLength}
          onChangeText={(value) => setDraft((previous) => ({ ...previous, [field]: value }))} />)}
        {(['industry', 'businessStage'] as const).map((field, index) => {
          const label = index === 0 ? 'Industry' : 'Business stage';
          const options = catalogues[index] ?? [];
          return <View key={field} style={styles.fieldGroup}>
            <Text style={styles.fieldLabel}>{label}</Text>
            <Button variant="secondary" disabled={busy || uncertain || conflict} label={options.find((option) => option.code === draft[field])?.label ?? draft[field] ?? 'Choose an option'}
              onPress={() => setExpanded(expanded === field ? '' : field)} />
            {expanded === field && [ { code: '', label: 'Clear selection' }, ...options ].map((option) =>
              <Button key={option.code} variant="ghost" disabled={busy || uncertain || conflict} label={option.label}
                onPress={() => { setDraft((previous) => ({ ...previous, [field]: option.code || null })); setExpanded(''); }} />)}
            {!!errors[field] && <Text style={styles.muted}>{errors[field]}</Text>}
          </View>;
        })}
        {(['industryDetail','stageDetail'] as const).map(field=><FormField key={field} label={fieldLabels[field]} value={draft[field]??''} editable={!busy&&!uncertain&&!conflict} multiline={field==='stageDetail'} maxLength={field==='industryDetail'?160:500} error={errors[field]} onChangeText={value=>setDraft(previous=>({...previous,[field]:value}))}/>)}
        <Text style={styles.muted}>Add specificity without changing the shared catalogue. These private details do not create new categories or change publication eligibility.</Text>
        </>}
        {step==='business_model'&&(['problemStatement','proposedSolution','targetCustomer','revenueMethod'] as const).map(field=><FormField key={field} label={fieldLabels[field]} value={draft[field]??''} editable={!busy&&!uncertain&&!conflict} multiline maxLength={2000} error={errors[field]} onChangeText={value=>setDraft(previous=>({...previous,[field]:value}))}/>)}
        {group && <>
          <Text style={styles.muted}>{group.hint}</Text>
          <FormField label={group.label} value={draft[group.field] ?? ''} error={errors[group.field]}
            editable={!busy && !uncertain && !conflict} multiline roomy maxLength={2000}
            onChangeText={(value) => setDraft((previous) => ({ ...previous, [group.field]: value }))} />
        </>}
        {(step==='market_competition'||step==='team_capability')&&<BusinessDemand draft={draft} step={step} disabled={busy||uncertain||conflict} onChange={(field,value)=>setDraft(previous=>({...previous,[field]:value}))}/>}
        {step === 'team_capability' && <View style={styles.requirementSection}>
          <FormField label={fieldLabels.declaredTeamSize} value={draft.declaredTeamSize??''} keyboardType="number-pad" editable={!busy&&!uncertain&&!conflict} maxLength={10} error={errors.declaredTeamSize} onChangeText={value=>setDraft(previous=>({...previous,declaredTeamSize:value}))}/>
          <Text style={styles.muted}>People working on this Business, including a working Founder. Blank means unknown. This declaration creates no Team membership or access.</Text>
          <Text accessibilityRole="header" style={styles.name}>Professional requirements</Text>
          <Text style={styles.muted}>Describe additional capabilities the Business needs.</Text>
          <BusinessSkillPicker selected={skills} catalogue={catalogues[2] ?? []} limit={50-unlistedSkills.length}
            disabled={busy || uncertain || conflict} error={errors.requiredSkillCodes} onChange={setSkills} />
          <UnlistedBusinessSkills values={unlistedSkills} catalogueCount={skills.length} disabled={busy||uncertain||conflict} onChange={setUnlistedSkills}/>
          {!!errors.unlistedRequiredSkills&&<Text style={styles.muted}>{errors.unlistedRequiredSkills}</Text>}
          <FormField label="Additional capability needed" value={draft.professionalRequirementsNote ?? ''}
            editable={!busy && !uncertain && !conflict} error={errors.professionalRequirementsNote}
            multiline roomy maxLength={2000}
            onChangeText={(professionalRequirementsNote) => setDraft((previous) => ({ ...previous, professionalRequirementsNote }))} />
        </View>}
        {step === 'funding_requirement' && <>
          <BusinessInvestment draft={draft} selected={investmentModes} disabled={busy||uncertain||conflict} errors={errors} onModes={setInvestmentModes} onField={(field,value)=>setDraft(previous=>({...previous,[field]:value}))}/>
          <Text style={styles.muted}>Set the amount the Business is seeking in Bangladeshi taka. This amount records your funding goal.</Text>
          <FormField label="Declared funding target (BDT)" value={draft.fundingTargetBdt ?? ''}
            error={errors.fundingTargetBdt} placeholder="e.g. 250000.50" inputMode="decimal" keyboardType="decimal-pad"
            editable={!busy && !uncertain && !conflict} refined
            onChangeText={(fundingTargetBdt) => {
              setDraft((previous) => ({ ...previous, fundingTargetBdt }));
              if (errors.fundingTargetBdt) {
                setErrors((previous) => ({ ...previous, fundingTargetBdt: '' }));
                setFailure('');
              }
            }} />
          {!!draft.fundingTargetBdt && !errors.fundingTargetBdt && /^\d{1,16}(?:\.\d{1,2})?$/.test(draft.fundingTargetBdt.trim()) &&
            <Text style={styles.muted}>{formatBdt(draft.fundingTargetBdt, true)}</Text>}
          <FormField label="Intended use of funds" value={draft.fundingPurpose ?? ''} error={errors.fundingPurpose}
            editable={!busy && !uncertain && !conflict} multiline roomy maxLength={2000}
            onChangeText={(fundingPurpose) => setDraft((previous) => ({ ...previous, fundingPurpose }))} />
        </>}
        {step === 'review' && record && <><SavedGroups record={record} edit={(target) => setStep(target)} /><DemandSummary record={record}/><InvestmentSummary record={record}/><Text style={styles.readiness}>{readinessLabel(record.readiness)}</Text><Button label="Review readiness" variant="secondary" onPress={()=>router.push({pathname:'/readiness',params:{id:record.id}})}/><BusinessLifecycle id={record.id} onBusiness={acceptBusiness}/></>}
        {step === 'basics' && !record && <Text style={styles.muted}>Save this draft before adding a logo, cover or supporting files.</Text>}
        {(step === 'basics' || step === 'review') && record && !busy && !conflict && <BusinessFilesPanel
          key={record.id} businessId={record.id} businessName={record.businessName} businessStatus={record.status} onRevision={updateFileRevision} />}
        {conflict ? <>
          {newer && <>
            <Text style={styles.muted}>Compare your unsaved changes with the latest saved version.</Text>
            {dirty.map((field) => <View key={field} style={styles.detailRow}>
              <Text style={styles.fieldLabel}>{fieldLabels[field]}</Text>
              <Text style={styles.body}>Saved: {newer[field] || 'Empty'}</Text>
              <Text style={styles.body}>Your changes: {draft[field] || 'Empty'}</Text>
            </View>)}
            {skillsDirty && <View style={styles.detailRow}>
              <Text style={styles.fieldLabel}>Required skills</Text>
              <Text style={styles.body}>Saved: {newer.requiredSkills.map(({ label }) => label).join(', ') || 'No skills selected'}</Text>
              <Text style={styles.body}>Your changes: {skills.map(({ label }) => label).join(', ') || 'No skills selected'}</Text>
              <Text style={styles.body}>Saved unlisted: {newer.unlistedRequiredSkills.join(', ') || 'None'}</Text>
              <Text style={styles.body}>Your unlisted: {unlistedSkills.join(', ') || 'None'}</Text>
            </View>}
            {modesDirty&&<View style={styles.detailRow}><Text style={styles.body}>Saved modes: {newer.acceptedInvestmentTypes.join(', ')||'Undeclared'}</Text><Text style={styles.body}>Your modes: {investmentModes.join(', ')||'Undeclared'}</Text></View>}
            <Button label="Keep my changes for the next save" onPress={() => {
              setDraft({ ...valuesOf(newer), ...Object.fromEntries(dirty.map((field) => [field, draft[field]])) });
              if (!curatedSkillsDirty) setSkills(newer.requiredSkills ?? []);
              if (!unlistedDirty) setUnlistedSkills(newer.unlistedRequiredSkills ?? []);
              if (!modesDirty) setInvestmentModes(newer.acceptedInvestmentTypes??[]);
              setRecord(newer); setConflict(false); setNewer(undefined); setFailure('');
            }} />
          </>}
          <Button label="Discard changes and reload saved draft" variant="secondary" disabled={busy} onPress={() => {
            if (id) setAttempt(attempt + 1);
            else if (record) {
              allowRemoval();
              router.replace({ pathname: '/businesses', params: { id: record.id, mode: 'edit' } });
            }
          }} />
        </> : uncertain ? <Button label="Retry same save" loading={busy} onPress={() => void save(step)} /> : <View style={styles.actions}>
          {step !== 'review' && <Button label="Continue" style={styles.action} loading={busy} onPress={() => void save(wizardSteps[position + 1])} />}
          <Button label={step === 'review' ? 'Finish for now' : 'Save and exit'} variant={step === 'review' ? 'primary' : 'secondary'}
            style={styles.action} disabled={busy} onPress={() => void save(step, true)} />
        </View>}
      </> : record ? <>
        {saved === '1' && <Text accessibilityLiveRegion="polite" style={styles.muted}>Draft saved</Text>}
        <View style={styles.card}>
          <BusinessIdentity item={record} hideLogo />
        </View>
        <BusinessFilesPanel key={record.id} businessId={record.id} businessName={record.businessName} businessStatus={record.status} onRevision={updateFileRevision} />
        <BusinessLifecycle id={record.id} onBusiness={acceptBusiness}/>
          <Button label="Matching consent and eligibility" variant="secondary" onPress={() => router.push({ pathname: '/matches', params: { businessId: record.id } })} />
        <DemandSummary record={record}/>
        <InvestmentSummary record={record}/>
        <BusinessAnalysisSources businessId={record.id}/>
        {(['problemStatement','proposedSolution','targetCustomer','revenueMethod'] as const).map(field=>record[field]?<View key={field} style={styles.detailRow}><Text style={styles.fieldLabel}>{fieldLabels[field]}</Text><Text style={styles.body}>{record[field]}</Text></View>:null)}
        <View style={styles.card}>
          <Text accessibilityRole="header" style={styles.name}>Business readiness</Text>
          <Text style={styles.readiness}>{readinessLabel(record.readiness)}</Text>
          <Button label={record.readiness?.status === 'unassessed' ? 'Start readiness assessment' : 'View readiness details'}
            variant="secondary" onPress={() => router.push({ pathname: '/readiness', params: { id: record.id } })} />
        </View>
        {Object.entries(groups).map(([key, { field, label }]) => record[field] ? <View key={key} style={styles.detailRow}>
          <Text style={styles.fieldLabel}>{label}</Text>
          <Text style={styles.body}>{record[field]}</Text>
        </View> : null)}
        {record.populatedGroups?.length > 0 && <Text style={styles.muted}>{record.populatedGroups.length} of 7 information groups started</Text>}
        <RequirementDetails record={record} canEdit={!['pending_review','published'].includes(record.status)} edit={(editStep) =>
          router.push({ pathname: '/businesses', params: { id: record.id, mode: 'edit', editStep } })} />
        <View style={styles.fieldGroup}>
          <Text accessibilityRole="header" style={styles.name}>Business basics</Text>
          {([
            ['Description', record.description],
            ['Industry', record.industryLabel],
            ['Business stage', record.stageLabel],
            ['Location', record.location],
            ['Specific industry or specialism',record.industryDetail],['Stage context',record.stageDetail],
          ] as const).map(([label, value]) => value ? <View key={label} style={styles.detailRow}>
            <Text style={styles.fieldLabel}>{label}</Text>
            <Text style={styles.body}>{value}</Text>
          </View> : null)}
          {!record.description && !record.industryLabel && !record.stageLabel && !record.location &&
            <Text style={styles.muted}>Add more information when you continue this draft.</Text>}
        </View>
        {!['pending_review','published'].includes(record.status)&&<Button label="Continue draft" onPress={() => router.push({ pathname: '/businesses', params: { id: record.id, mode: 'edit' } })} />}
      </> : <>
        <Button label="+ New Business" onPress={() => router.push({ pathname: '/businesses', params: { mode: 'new' } })} />
        {items.length === 0 && <View style={styles.card}><Text style={styles.name}>Start your first Business</Text>
          <Text style={styles.muted}>Save a private draft and return to it whenever you’re ready.</Text></View>}
        {items.map((item) => <View key={item.id} style={styles.card}>
          <Pressable accessibilityRole="button" onPress={() => router.push({ pathname: '/businesses', params: { id: item.id } })}>
            <BusinessIdentity item={item} />
          </Pressable>
          <Button label={['pending_review','published'].includes(item.status)?'View review status':'Continue draft'} variant="ghost" onPress={() => router.push({ pathname: '/businesses', params: { id: item.id,...(!['pending_review','published'].includes(item.status)&&{mode:'edit'}) } })} />
          {item.wizardResumeStep && <Text style={styles.muted}>Resume at {wizardLabels[item.wizardResumeStep]}</Text>}
          <Text style={styles.readiness}>{readinessLabel(item.readiness)}</Text>
          <Button label="Readiness" variant="secondary" onPress={() =>
            router.push({ pathname: '/readiness', params: { id: item.id } })} />
          <Text style={styles.muted}>{item.fundingTargetBdt != null ? `Target ${formatBdt(item.fundingTargetBdt, true)} · ` : ''}
            {item.requiredSkillCount} required {item.requiredSkillCount === 1 ? 'skill' : 'skills'}</Text>
        </View>)}
        {cursor && <Button label="Load more" variant="secondary" loading={busy} onPress={() => void nextPage()} />}
      </>}
    </ScrollView>
  </SafeAreaView>;
}

function SavedGroups({ record, edit }: { record: Business; edit: (step: WizardStep) => void }) {
  const sections = [
    { step: 'basics' as const, values: [record.businessName, record.description, record.industryLabel, record.industryDetail, record.stageLabel, record.stageDetail, record.location] },
    ...Object.entries(groups).map(([step, { field }]) => ({ step: step as WizardStep, values: [record[field]] })),
  ];
  return <View style={styles.fieldGroup}>
    {sections.map(({ step, values }) => <View key={step} style={styles.detailRow}>
      <View style={styles.reviewHeading}>
        <Text style={[styles.fieldLabel, styles.reviewLabel]}>{wizardLabels[step]}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel={`Edit ${wizardLabels[step]}`}
          onPress={() => edit(step)} style={styles.reviewEdit}>
          <Text style={styles.reviewEditLabel}>Edit</Text>
        </Pressable>
      </View>
      <Text style={styles.body}>{values.filter(Boolean).join('\n') || 'No saved information yet.'}</Text>
      {step==='business_model'&&(['problemStatement','proposedSolution','targetCustomer','revenueMethod'] as const).map(field=>record[field]?<View key={field}><Text style={styles.fieldLabel}>{fieldLabels[field]}</Text><Text style={styles.body}>{record[field]}</Text></View>:null)}
      {step === 'team_capability' && <RequirementDetails record={record} edit={edit} />}
    </View>)}
  </View>;
}

function RequirementDetails({ record, edit, canEdit = true }: { record: Business; edit: (step: WizardStep) => void; canEdit?: boolean }) {
  const skills = record.requiredSkills?.map(({ label, active }) => active ? label : `${label} (inactive)`).join(', ');
  return <View style={styles.fieldGroup}>
    <View style={styles.detailRow}>
      <View style={styles.reviewHeading}>
        <Text accessibilityRole="header" style={[styles.fieldLabel, styles.reviewLabel]}>Professional requirements</Text>
        {canEdit&&<Pressable accessibilityRole="button" accessibilityLabel="Edit professional requirements"
          onPress={() => edit('team_capability')} style={styles.reviewEdit}><Text style={styles.reviewEditLabel}>Edit</Text></Pressable>}
      </View>
      <Text style={styles.body}>{skills || 'No skills selected'}</Text>
      {record.unlistedRequiredSkills.map(name=><Text key={name} style={styles.body}>{name} · Unlisted skill</Text>)}
      {!!record.professionalRequirementsNote && <Text style={styles.body}>{record.professionalRequirementsNote}</Text>}
      {record.declaredTeamSize !== null && <Text style={styles.body}>Founder-reported team headcount: {record.declaredTeamSize}</Text>}
    </View>
    <View style={styles.detailRow}>
      <View style={styles.reviewHeading}>
        <Text accessibilityRole="header" style={[styles.fieldLabel, styles.reviewLabel]}>Funding requirements</Text>
        {canEdit&&<Pressable accessibilityRole="button" accessibilityLabel="Edit funding requirements"
          onPress={() => edit('funding_requirement')} style={styles.reviewEdit}><Text style={styles.reviewEditLabel}>Edit</Text></Pressable>}
      </View>
      <Text style={styles.body}>Declared target: {record.fundingTargetBdt == null ? 'Not provided' : formatBdt(record.fundingTargetBdt, true)}</Text>
      <Text style={styles.body}>Intended use: {record.fundingPurpose || 'Not provided'}</Text>
    </View>
  </View>;
}

export function BusinessIdentity({ item, hideLogo = false }: { item: BusinessListItem; hideLogo?: boolean }) {
  const descriptor = [item.industryLabel, item.stageLabel].filter(Boolean).join(' · ');
  return <View style={styles.identityRow}>
    {!hideLogo && <BusinessFileImage businessId={item.id} fileId={item.logoFileId} name={item.businessName} />}
    <View style={styles.identity}>
    <Text style={styles.badge}>{businessStatusLabel[item.status]}</Text>
    <Text style={styles.name}>{item.businessName || 'Untitled Business'}</Text>
    {!!descriptor && <Text style={styles.muted}>{descriptor}</Text>}
    <Text style={styles.muted}>Last saved {new Date(item.updatedAt).toLocaleDateString(undefined, {
      day: 'numeric', month: 'short', year: 'numeric',
    })}</Text>
    </View>
  </View>;
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.cream },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 14, borderBottomWidth: 1, borderColor: colors.border },
  kicker: { color: colors.evergreen, fontSize: 11, fontWeight: '800', letterSpacing: 1.2 },
  content: { padding: 20, paddingBottom: 36, gap: 16, width: '100%', maxWidth: 760, alignSelf: 'center' },
  title: { color: colors.evergreenDark, fontSize: 29, fontWeight: '800' },
  card: { backgroundColor: colors.paper, borderColor: colors.border, borderWidth: 1, borderRadius: radius.large, padding: 17, gap: 9 },
  identity: { gap: 5, minHeight: 48, flex: 1 },
  identityRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  badge: { alignSelf: 'flex-start', borderRadius: 8, paddingHorizontal: 8, paddingVertical: 4, overflow: 'hidden', backgroundColor: colors.mint, color: colors.evergreenDark, fontSize: 10, fontWeight: '800' },
  name: { color: colors.ink, fontSize: 18, fontWeight: '700' },
  muted: { color: colors.inkMuted, fontSize: 14 },
  readiness: { color: colors.evergreen, fontSize: 14, fontWeight: '700' },
  body: { color: colors.ink, fontSize: 16, lineHeight: 23 },
  fieldGroup: { gap: 8 },
  fieldLabel: { color: colors.ink, fontSize: 14, fontWeight: '700' },
  detailRow: { gap: 4, paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  track: { height: 5, borderRadius: 3, backgroundColor: colors.mint, overflow: 'hidden' },
  fill: { height: '100%', backgroundColor: colors.evergreen },
  reviewHeading: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  reviewLabel: { flex: 1 },
  reviewEdit: { minHeight: 44, minWidth: 44, justifyContent: 'center', alignItems: 'center' },
  reviewEditLabel: { color: colors.evergreen, fontSize: 14, fontWeight: '700', textDecorationLine: 'underline' },
  requirementSection: { gap: 12, paddingTop: 14, borderTopWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  action: { flexGrow: 1, flexBasis: 120 },
});
