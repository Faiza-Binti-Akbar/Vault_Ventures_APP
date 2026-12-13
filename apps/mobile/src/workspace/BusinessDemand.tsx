import {Text,View,Pressable,StyleSheet} from 'react-native';
import type {Draft} from '../services/businessApi';
import {colors} from '../theme';
export const demandFields=[
 {field:'riskLevel',label:'Founder-reported risk level',step:'market_competition',options:[['low','Low'],['moderate','Moderate'],['high','High']]},
 {field:'expectedInvolvement',label:'Expected investor involvement',step:'team_capability',options:[['passive','Passive'],['advisory','Advisory'],['hands_on','Hands-on']]},
 {field:'requiredExperienceLevel',label:'Professional experience needed',step:'team_capability',options:[['entry','Entry level'],['experienced','Experienced'],['expert','Expert']]},
 {field:'requiredAvailability',label:'Professional commitment needed',step:'team_capability',options:[['part_time','Part-time'],['full_time','Full-time'],['flexible','Flexible']]},
 {field:'compensationPreference',label:'Professional compensation preference',step:'team_capability',options:[['salary','Salary'],['equity','Equity'],['hybrid','Salary and equity']]},
] as const;
export function BusinessDemand({draft,step,disabled,onChange}:{draft:Draft;step:string;disabled:boolean;onChange:(field:keyof Draft,value:string|null)=>void}){
 return <View style={{gap:14}}><Text style={styles.note}>Optional Founder-reported preferences. These are planning needs, not verified risk ratings or agreed investment/employment terms.</Text>
 {demandFields.filter(item=>item.step===step).map(item=><View key={item.field} style={{gap:8}}><Text style={styles.label}>{item.label}</Text><View accessibilityRole="radiogroup" style={styles.options}>
 {([...item.options,['','Not specified']] as readonly (readonly string[])[]).map(([code,label])=><Pressable key={code} disabled={disabled} accessibilityRole="radio" accessibilityState={{checked:(draft[item.field]??'')===code,disabled}} onPress={()=>onChange(item.field,code||null)} style={[styles.option,(draft[item.field]??'')===code&&styles.selected]}><Text style={styles.label}>{label}</Text></Pressable>)}
 </View></View>)}</View>;
}
export function DemandSummary({record}:{record:Draft}){return <View style={{gap:8}}>{demandFields.map(item=>record[item.field]?<View key={item.field}><Text style={styles.label}>{item.label}</Text><Text style={styles.note}>{item.options.find(([code])=>code===record[item.field])?.[1]??'Unavailable preference'}</Text></View>:null)}</View>;}
const styles=StyleSheet.create({label:{color:colors.ink,fontWeight:'600',fontSize:14},note:{color:colors.inkMuted,fontSize:13,lineHeight:20},options:{flexDirection:'row',flexWrap:'wrap',gap:8},option:{minHeight:44,padding:12,borderWidth:1,borderColor:colors.border,borderRadius:10,justifyContent:'center'},selected:{backgroundColor:colors.mint,borderColor:colors.evergreen}});
