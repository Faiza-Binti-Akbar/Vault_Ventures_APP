import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, Text, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { useAuth } from '../auth/AuthContext';
import { createBusinessOperationKey } from '../services/businessApi';
import { getProtectedDocumentContent, getProtectedDocuments, type ProtectedDocument, type ProtectedDocumentPage } from '../services/protectedDocumentsApi';
import { colors } from '../theme';

export function ProtectedDocumentAccess({connectionId}:{connectionId:string}){
  const {authenticatedFetch}=useAuth();const generation=useRef(0);const controller=useRef<AbortController|undefined>(undefined);
  const [page,setPage]=useState<ProtectedDocumentPage>();const [busy,setBusy]=useState(false);const [error,setError]=useState('');const [status,setStatus]=useState('');
  useFocusEffect(useCallback(()=>{const current=++generation.current;setPage(undefined);setError('');setStatus('');const abort=new AbortController();controller.current=abort;
    void (async()=>{setBusy(true);try{const value=await getProtectedDocuments(authenticatedFetch,connectionId,abort.signal);if(generation.current===current)setPage(value);}
      catch(reason){if(generation.current===current&&!abort.signal.aborted)setError(reason instanceof Error?reason.message:'Protected document status is unavailable.');}
      finally{if(generation.current===current)setBusy(false);}})();
    return()=>{generation.current++;abort.abort();controller.current=undefined;setPage(undefined);};
  },[authenticatedFetch,connectionId]));

  async function open(item:ProtectedDocument){if(!item.available||!item.id||busy)return;const current=generation.current;const abort=new AbortController();controller.current=abort;setBusy(true);setError('');setStatus('');let temp:File|undefined;let blobUrl:string|undefined;
    try{const response=await getProtectedDocumentContent(authenticatedFetch,connectionId,item.id,abort.signal);
      if(Platform.OS==='web'){blobUrl=URL.createObjectURL(await response.blob());if(generation.current!==current)return;const anchor=document.createElement('a');anchor.href=blobUrl;anchor.download=item.filename??`${item.category}.pdf`;anchor.rel='noopener';anchor.click();setStatus('Secure download requested. The server records authorization, not recipient receipt.');}
      else{const bytes=new Uint8Array(await response.arrayBuffer());if(generation.current!==current)return;temp=new File(Paths.cache,`protected-${createBusinessOperationKey()}.pdf`);temp.create();temp.write(bytes);
        if(!await Sharing.isAvailableAsync())throw new Error('No compatible PDF viewer is available.');if(generation.current===current)await Sharing.shareAsync(temp.uri,{mimeType:'application/pdf',UTI:'com.adobe.pdf'});setStatus('Opened the authorized file chooser. Receipt or viewing is not confirmed.');}
    }catch(reason){if(generation.current===current&&!abort.signal.aborted)setError(reason instanceof Error?reason.message:'The protected document could not be opened. Retry after refreshing access.');}
    finally{try{if(temp?.exists)temp.delete();}catch{}if(blobUrl)setTimeout(()=>URL.revokeObjectURL(blobUrl!),1000);if(controller.current===abort)controller.current=undefined;if(generation.current===current)setBusy(false);}
  }

  return <View accessibilityLiveRegion="polite" style={{gap:12,padding:14,borderWidth:1,borderColor:colors.border,borderRadius:12}}>
    <View style={{gap:4}}><Text accessibilityRole="header" style={{fontSize:18,fontWeight:'800',color:colors.ink}}>Protected Business documents</Text>
      <Text style={{color:colors.inkMuted,lineHeight:20}}>Access is checked again for this Connection each time. Downloads already saved by a recipient cannot be remotely recalled.</Text></View>
    {busy&&!page?<ActivityIndicator accessibilityLabel="Checking protected document access" color={colors.evergreen}/>:null}
    {error?<View accessibilityRole="alert" style={{gap:8}}><Text style={{color:colors.ink}}>{error}</Text><Pressable accessibilityRole="button" onPress={()=>{controller.current?.abort();const abort=new AbortController();controller.current=abort;setBusy(true);setError('');void getProtectedDocuments(authenticatedFetch,connectionId,abort.signal).then(value=>{if(!abort.signal.aborted)setPage(value);}).catch(reason=>{if(!abort.signal.aborted)setError(reason instanceof Error?reason.message:'Retry failed.');}).finally(()=>{if(!abort.signal.aborted)setBusy(false);});}} style={{minHeight:44,justifyContent:'center'}}><Text style={{fontWeight:'800',color:colors.evergreenDark}}>Retry access check</Text></Pressable></View>:null}
    {page?.documents.map(item=><View key={item.id??item.category} style={{gap:6,paddingTop:10,borderTopWidth:1,borderColor:colors.border}}>
      <Text style={{fontWeight:'800',color:colors.ink}}>{item.label??(item.category==='pitch-deck'?'Pitch Deck':'Business Plan')} · Stage {item.stage}</Text>
      {item.available?<><Text style={{color:colors.inkMuted}}>Version {item.version} · {Math.ceil((item.byteSize??0)/1024)} KB · Access conditions currently met.</Text>
        <Pressable accessibilityRole="button" accessibilityLabel={`Open authorized ${item.category==='pitch-deck'?'Pitch Deck':'Business Plan'}`} disabled={busy} onPress={()=>void open(item)} style={{minHeight:46,justifyContent:'center',alignItems:'center',backgroundColor:colors.evergreenDark,borderRadius:10}}><Text style={{color:colors.white,fontWeight:'800'}}>{busy?'Opening…':'View / download PDF'}</Text></Pressable></>
        :<Text style={{color:colors.inkMuted,lineHeight:20}}>{item.reason||'This category is locked until its disclosure conditions are met.'}</Text>}
    </View>)}
    {status?<Text accessibilityLiveRegion="polite" style={{color:colors.evergreenDark}}>{status}</Text>:null}
  </View>;
}
