import { Pressable, Text, View } from 'react-native';
import { FormField } from '../components/FormField';
import type { Draft, Business } from '../services/businessApi';
import { colors } from '../theme';
const modes=[['micro','Micro','microProposedTerms'],['large_standard','Large / Standard','largeStandardProposedTerms']] as const;
export function BusinessInvestment({draft,selected,disabled,errors,onModes,onField}:{draft:Draft;selected:string[];disabled:boolean;errors:Record<string,string>;onModes:(modes:string[])=>void;onField:(field:keyof Draft,value:string)=>void}){
 return <View style={{gap:10}}><Text style={{fontSize:18,fontWeight:'700',color:colors.ink}}>Private investment preferences</Text>
 <Text style={{color:colors.inkMuted}}>Optional nonbinding intent. These legacy mode names define no funding threshold, returns, ownership or agreement. Actual terms require a separate Deal agreement. Unselected means undeclared.</Text>
 {modes.map(([code,label,field])=><View key={code} style={{gap:8}}><Pressable accessibilityRole="checkbox" accessibilityState={{checked:selected.includes(code),disabled}} disabled={disabled} onPress={()=>onModes(selected.includes(code)?selected.filter(value=>value!==code):[...selected,code].sort())} style={{minHeight:48,padding:12,borderWidth:1,borderColor:colors.border,borderRadius:10,backgroundColor:selected.includes(code)?colors.mint:colors.paper}}><Text style={{color:colors.ink,fontWeight:'600'}}>{label}</Text></Pressable>
 {(selected.includes(code)||!!draft[field])&&<FormField label={`${label} proposal (nonbinding)`} value={draft[field]??''} multiline maxLength={5000} editable={!disabled} error={errors[field]} onChangeText={value=>onField(field,value)}/>}</View>)}
 {!!errors.acceptedInvestmentTypes&&<Text accessibilityRole="alert">{errors.acceptedInvestmentTypes}</Text>}
 </View>;
}
export function InvestmentSummary({record}:{record:Business}){return <View style={{gap:6}}><Text style={{color:colors.ink,fontWeight:'700'}}>Private nonbinding investment intent</Text>
 <Text style={{color:colors.inkMuted}}>{record.acceptedInvestmentTypes.length?record.acceptedInvestmentTypes.map(code=>modes.find(([value])=>value===code)?.[1]??'Unknown preference').join(', '):'Undeclared'}</Text>
 {modes.map(([code,label,field])=>record[field]?<View key={code}><Text style={{fontWeight:'600',color:colors.ink}}>{label} proposal</Text><Text style={{color:colors.inkMuted}}>{record[field]}</Text></View>:null)}
 <Text style={{color:colors.inkMuted}}>Not published, accepted or agreed terms.</Text></View>;}
