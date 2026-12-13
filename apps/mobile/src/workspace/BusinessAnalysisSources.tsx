import {useCallback,useRef,useState} from 'react';
import {useFocusEffect} from 'expo-router';
import {Pressable,Text,View} from 'react-native';
import {useAuth} from '../auth/AuthContext';
import {Button} from '../components/Button';
import {businessMessage,businessRequest} from '../services/businessApi';
import {colors} from '../theme';
const choices=[['businessName','Business name'],['description','Description'],['industryLabel','Industry'],['stageLabel','Business stage'],['location','Location'],['businessModelSummary','Business model summary'],['marketCompetitionSummary','Market summary'],['tractionValidationSummary','Traction summary'],['problemStatement','Customer problem'],['proposedSolution','Solution'],['targetCustomer','Target customers'],['revenueMethod','Revenue narrative'],['industryDetail','Specific industry'],['stageDetail','Stage context']] as const;
type Preview={sourceHash:string;contentRevision:number;notice:string;readinessNotice:string|null;consentRecorded:boolean;providerAvailable:boolean;source:{business:Record<string,string|null>;readiness?:{overallScore:number|null;rubricVersion:string;factors:{code:string;score:number|null}[]}}};
export function BusinessAnalysisSources({businessId}:{businessId:string}){
 const {authenticatedFetch}=useAuth();const [expanded,setExpanded]=useState(false);const [fields,setFields]=useState<string[]>([]);const [includeReadiness,setIncludeReadiness]=useState(false);const [preview,setPreview]=useState<Preview>();const [busy,setBusy]=useState(false);const [error,setError]=useState('');const generation=useRef(0);const lock=useRef(false);
 useFocusEffect(useCallback(()=>{if(!businessId)return;generation.current++;setPreview(undefined);setFields([]);setIncludeReadiness(false);setBusy(false);setError('');lock.current=false;return()=>{generation.current++;};},[businessId]));
 async function inspect(){if(lock.current)return;lock.current=true;const ticket=generation.current;setBusy(true);setError('');try{const result=await businessRequest<Preview>(authenticatedFetch,`/${businessId}/analysis/source-preview`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({selectedFields:fields,includeReadiness})});if(ticket===generation.current)setPreview(result.data);}catch(reason){if(ticket===generation.current)setError(businessMessage(reason));}finally{if(ticket===generation.current){lock.current=false;setBusy(false);}}}
 return <View style={{gap:10,paddingVertical:12}}><Text style={{fontSize:18,fontWeight:'700',color:colors.ink}}>AI analysis source controls</Text><Text style={{color:colors.inkMuted}}>AI generation is unavailable until an actual provider/model and data-use policy are approved. No data is sent by this preview. A rule-based Readiness score is not AI analysis.</Text>
 <Button label={expanded?'Hide analysis sources':'Choose analysis sources'} variant="secondary" disabled={busy} onPress={()=>setExpanded(!expanded)}/>
 {expanded&&<><Text>Choose saved fields to inspect. No third-party sharing consent is recorded here. Check text itself for sensitive information.</Text>
 {choices.map(([field,label])=><Pressable key={field} accessibilityRole="checkbox" accessibilityState={{checked:fields.includes(field),disabled:busy}} disabled={busy} style={{minHeight:44,padding:10,borderWidth:1,borderColor:colors.border,backgroundColor:fields.includes(field)?colors.mint:colors.paper}} onPress={()=>{setPreview(undefined);setFields(previous=>previous.includes(field)?previous.filter(value=>value!==field):[...previous,field]);}}><Text>{label}</Text></Pressable>)}
 <Pressable accessibilityRole="checkbox" accessibilityState={{checked:includeReadiness,disabled:busy}} disabled={busy} style={{minHeight:44,padding:10,borderWidth:1,borderColor:colors.border}} onPress={()=>{setPreview(undefined);setIncludeReadiness(!includeReadiness);}}><Text>Include aggregate Readiness context (no raw answers or exact funding)</Text></Pressable>
 <Button label="Preview selected sources" disabled={busy} loading={busy} onPress={()=>void inspect()}/>
 {!!error&&<Text accessibilityRole="alert">{error}</Text>}
 {preview&&<View style={{gap:8}}><Text style={{fontWeight:'700'}}>Private analysis source preview</Text><Text>{preview.notice}</Text><Text>Content revision {preview.contentRevision} · No provider consent recorded</Text>
 {Object.entries(preview.source.business).map(([field,value])=><View key={field}><Text style={{fontWeight:'600'}}>{choices.find(([code])=>code===field)?.[1]??field}</Text><Text>{value??'Not supplied'}</Text></View>)}
 {preview.source.readiness&&<Text>Aggregate Readiness: {preview.source.readiness.overallScore??'Incomplete'} · {preview.source.readiness.rubricVersion} · {preview.source.readiness.factors.length} factors</Text>}
 {!!preview.readinessNotice&&<Text>{preview.readinessNotice}</Text>}
 <Text>Source SHA-256: {preview.sourceHash.match(/.{1,16}/g)?.join(' ')}</Text></View>}
 </>}
 </View>;
}
