import {Text,View} from 'react-native';
import {Button} from '../components/Button';
import type {CollectionDocument,DocumentState,DocumentVersions} from '../services/businessFilesApi';
import {colors} from '../theme';
export function BusinessDocumentCollection({page,versions,disabled,canEdit,onAdd,onReplace,onRemove,onDownload,onMore,onVersions}:{page:DocumentState;versions?:DocumentVersions;disabled:boolean;canEdit:boolean;onAdd:(kind:'pitch-deck'|'business-plan')=>void;onReplace:(document:CollectionDocument)=>void;onRemove:(document:CollectionDocument)=>void;onDownload:(document:CollectionDocument)=>void;onMore:()=>void;onVersions:(id:string,cursor?:string)=>void}){
 return <View style={{gap:12}}><Text style={{color:colors.ink,fontSize:18,fontWeight:'700'}}>Protected pitch decks and business plans</Text>
 <Text style={{color:colors.inkMuted}}>{page.activeCount} of 50 active documents including original slots. Pitch Deck is classified Stage 3; Business Plan is Stage 4. Owner upload never grants access. Replacement preserves prior immutable versions; removal detaches without erasing retained evidence.</Text>
 {(['pitch-deck','business-plan'] as const).map(kind=><Button key={kind} label={`Add another ${kind==='pitch-deck'?'Pitch Deck':'Business Plan'}`} variant="secondary" disabled={disabled||!canEdit||page.activeCount>=50} onPress={()=>onAdd(kind)}/>)}
 {!page.documents.length&&<Text>No additional active documents.</Text>}
 {page.documents.map(document=><View key={document.id} style={{gap:8,borderTopWidth:1,borderColor:colors.border,paddingTop:10}}><Text style={{color:colors.ink,fontWeight:'700'}}>{document.kind==='pitch-deck'?'Pitch Deck':'Business Plan'}</Text><Text style={{color:colors.inkMuted}}>Version {document.version} · {Math.ceil(document.byteSize/1024)} KB · Private · Stage {document.kind==='pitch-deck'?3:4}</Text>
 <Button label={`Download document ${document.filename}`} variant="ghost" disabled={disabled} onPress={()=>onDownload(document)}/>
 <Button label={`Replace document ${document.filename}`} variant="ghost" disabled={disabled||!canEdit} onPress={()=>onReplace(document)}/>
 <Button label={`Remove document ${document.filename}`} variant="ghost" disabled={disabled||!canEdit} onPress={()=>onRemove(document)}/>
 <Button label={`Versions of ${document.filename}`} variant="ghost" disabled={disabled} onPress={()=>onVersions(document.id)}/></View>)}
 {page.nextCursor&&<Button label="More active documents" variant="secondary" disabled={disabled} onPress={onMore}/>}
 {versions&&<View style={{gap:8}}><Text style={{color:colors.ink,fontWeight:'700'}}>Document version history</Text><Text>Only the active current file can be downloaded. Historical content is retained and cannot be restored here.</Text>
 {versions.items.map(item=><View key={item.version}><Text>Version {item.version} · Business revision {item.resourceRevision}</Text><Text style={{color:colors.inkMuted}}>{item.stage==='stage_3'?'Pitch Deck · Stage 3':'Business Plan · Stage 4'} · {item.byteSize} bytes · {new Date(item.createdAt).toLocaleDateString()}</Text></View>)}
 {versions.nextCursor&&<Button label="Earlier document versions" disabled={disabled} onPress={()=>onVersions(versions.documentId,versions.nextCursor??undefined)}/>}</View>}
 </View>;
}
