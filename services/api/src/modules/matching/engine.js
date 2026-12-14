const FORMULA_VERSION = 'participant-match-v1';
const MIN_COMPLETENESS = 70;
const WEIGHTS = Object.freeze({
  investor: Object.freeze({ industry:30, fundingFeasibility:20, businessStage:15, risk:15, location:10, involvement:10 }),
  professional: Object.freeze({ skills:40, industryExperience:15, experienceLevel:15, availability:15, location:10, compensation:5 }),
});
const grades = [[80,'Strong'],[65,'Good'],[50,'Partial'],[0,'Low']];
const norm = v => typeof v === 'string' ? v.normalize('NFKC').trim().toLocaleLowerCase('en-US') : null;
const known = v => v !== null && v !== undefined && v !== '';
function factor(score, coverage=1, details={}) {
  if (score === null) return { score:null, coverage:0, ...details };
  if (!Number.isFinite(score)||score<0||score>1||!Number.isFinite(coverage)||coverage<=0||coverage>1) throw new TypeError('Invalid matching factor evidence.');
  return { score, coverage, ...details };
}
function categorical(a,b,{flex=false}={}) {
  if (!known(a)||!known(b)) return factor(null,0,{state:'unknown'});
  return factor(norm(a)===norm(b)||flex&&(norm(a)==='flexible'||norm(b)==='flexible')?1:0,1,{state:norm(a)===norm(b)||flex&&(norm(a)==='flexible'||norm(b)==='flexible')?'aligned':'mismatch'});
}
function location(a,b) { if(!known(a)||!known(b)) return factor(null,0,{state:'unknown'}); const match=norm(a)===norm(b); return factor(match?1:0,1,{state:match?'aligned':'mismatch'}); }
function industry(business, preferences) {
  if(!known(business)||!Array.isArray(preferences)||preferences.length===0) return factor(null,0,{state:'unknown'});
  const match=preferences.some(x=>norm(x)===norm(business)); return factor(match?1:0,1,{state:match?'aligned':'mismatch'});
}
function risk(business, tolerance) {
  const levels={low:1,moderate:2,high:3}; if(!known(business)||!known(tolerance)||!levels[norm(business)]||!levels[norm(tolerance)])return factor(null,0,{state:'unknown'});
  const match=levels[norm(business)]<=levels[norm(tolerance)];return factor(match?1:0,1,{state:match?'aligned':'mismatch'});
}
function skillFactor(requirements, candidate, declared) {
  if(!Array.isArray(requirements)||requirements.length===0||declared!==true||!Array.isArray(candidate)) return factor(null,0,{state:'unknown',matched:0,resolved:0,total:Array.isArray(requirements)?requirements.length:0});
  const active=requirements.filter(x=>x&&x.active!==false&&known(x.code));
  const unresolved=requirements.length-active.length;
  const candidateCodes=new Set(candidate.filter(x=>x&&known(x.code)).map(x=>norm(x.code)));
  const matched=active.filter(x=>candidateCodes.has(norm(x.code))).length;
  const coverage=active.length/requirements.length;
  if(!active.length)return factor(null,0,{state:'unknown',matched:0,resolved:0,total:requirements.length});
  return factor(matched/active.length,coverage,{state:unresolved?'partial':matched===active.length?'aligned':matched?'partial':'mismatch',matched,resolved:active.length,total:requirements.length,unresolved});
}
function experience(required, actual) {
 const order={entry:1,experienced:2,expert:3};if(!known(required)||!known(actual)||!order[norm(required)]||!order[norm(actual)])return factor(null,0,{state:'unknown'});
 const match=order[norm(actual)]>=order[norm(required)];return factor(match?1:0,1,{state:match?'aligned':'mismatch'});
}
function availability(required,commitment,hours) {
 if(!known(required))return factor(null,0,{state:'unknown'});
 if(hours===0)return factor(0,1,{state:'mismatch',reason:'zero_hours'});
 return categorical(required,commitment,{flex:true});
}
function compensation(business, candidate) {
 if(!known(business)||!known(candidate))return factor(null,0,{state:'unknown'});
 const a=norm(business),b=norm(candidate);const compatible=a===b||a==='hybrid'&&['salary','equity'].includes(b)||b==='hybrid'&&['salary','equity'].includes(a);
 return factor(a===b?1:compatible?0.5:0,1,{state:a===b?'aligned':compatible?'partial':'mismatch'});
}
function investorFactors(b,c) { return { industry:industry(b.industryCode,c.industries), fundingFeasibility:factor(null,0,{state:'unknown',reason:'individual_contribution_contract_unavailable'}), businessStage:industry(b.stageCode,c.stages), risk:risk(b.risk,c.riskTolerance), location:location(b.locationText,c.locationPreference), involvement:categorical(b.involvement,c.involvementPreference,{flex:true}) }; }
function professionalFactors(b,c) { return { skills:skillFactor(b.requiredSkills,c.skills,c.skillsDeclared), industryExperience:industry(b.industryCode,c.declaredIndustryCodes), experienceLevel:experience(b.requiredExperienceLevel,c.professionalExperienceLevel), availability:availability(b.requiredAvailability,c.availabilityCommitment,c.availabilityHoursPerWeek), location:location(b.locationText,c.locationPreference), compensation:compensation(b.compensationPreference,c.compensationType) }; }
function grade(score){return grades.find(([floor])=>score>=floor)?.[1]??null;}
function evaluate(role,factors,inputSnapshotId) {
 const weights=WEIGHTS[role];if(!weights)throw new TypeError('Unsupported matching role.');
 let W=0,E=0,C=0;const output={};
 for(const [code,w] of Object.entries(weights)){W+=w;const f=factors[code]??factor(null,0,{state:'unknown'});if(f.state==='not_applicable')throw new TypeError('Version 1 does not permit data-selected non-applicability.');
  const coverage=f.score===null?0:f.coverage;const contribution=w*coverage*(f.score??0);E+=w*coverage;C+=contribution;
  output[code]={score:f.score===null?null:f.score*100,coverage:coverage*100,weight:w,weightedEvidence:w*coverage,contribution,state:f.state??(f.score===null?'unknown':'known'),details:Object.fromEntries(Object.entries(f).filter(([k])=>!['score','coverage','state'].includes(k)))};
 }
 const compatibility=E===0?null:100*C/E,completeness=100*E/W,rankingValue=100*C/W;
 const primary=role==='investor'?'industry':'skills';const eligible=completeness>=MIN_COMPLETENESS&&output[primary].coverage===100;
 return { formulaVersion:FORMULA_VERSION,inputSnapshotId,compatibility,completeness,rankingValue,grade:eligible?grade(compatibility):null,rankable:eligible,factors:output,explanation:{alignments:Object.entries(output).filter(([,f])=>f.state==='aligned').map(([code])=>code),gaps:Object.entries(output).filter(([,f])=>f.state==='mismatch').map(([code])=>code),unknown:Object.entries(output).filter(([,f])=>f.coverage<100).map(([code])=>code),improve:Object.entries(output).filter(([,f])=>f.coverage<100||f.state==='mismatch').map(([code])=>({factor:code,action:`Review or add accurate ${code} information to improve evidence quality.`}))} };
}
function scoreInvestor(b,c,snapshotId='synthetic'){return evaluate('investor',investorFactors(b,c),snapshotId);}
function scoreProfessional(b,c,snapshotId='synthetic'){return evaluate('professional',professionalFactors(b,c),snapshotId);}
function rank(results){return [...results].sort((a,b)=>{if(a.rankable!==b.rankable)return a.rankable?-1:1;if(!a.rankable)return String(a.publicId).localeCompare(String(b.publicId));return b.rankingValue-a.rankingValue||b.completeness-a.completeness||(b.compatibility??-1)-(a.compatibility??-1)||String(a.publicId).localeCompare(String(b.publicId));});}
module.exports={FORMULA_VERSION,WEIGHTS,MIN_COMPLETENESS,factor,skillFactor,investorFactors,professionalFactors,scoreInvestor,scoreProfessional,rank};
