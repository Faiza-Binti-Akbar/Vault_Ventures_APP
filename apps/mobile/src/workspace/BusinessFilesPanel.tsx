import * as DocumentPicker from 'expo-document-picker';
import { File, Paths } from 'expo-file-system';
import * as ImagePicker from 'expo-image-picker';
import * as Sharing from 'expo-sharing';
import { useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { Image, Platform, StyleSheet, Text, View } from 'react-native';
import { useAuth } from '../auth/AuthContext';
import { Button } from '../components/Button';
import { Notice } from '../components/Notice';
import { businessMessage, BusinessError, createBusinessOperationKey } from '../services/businessApi';
import { contentPath, fileRequest, documentRequest,getDocumentState,fileSlots, getFileState, type BusinessFile, type FileSlot, type FileState,type DocumentState,type DocumentVersions } from '../services/businessFilesApi';
import { colors } from '../theme';
import { BusinessFileImage } from './BusinessFileImage';
import { BusinessFileHistory } from './BusinessFileHistory';
import { BusinessViewerAccessHistory } from './BusinessViewerAccessHistory';
import {BusinessDocumentCollection} from './BusinessDocumentCollection';

const labels: Record<FileSlot, string> = { logo: 'Business logo', cover: 'Cover photo', 'pitch-deck': 'Pitch deck', 'business-plan': 'Business plan' };
type Pick = { slot: FileSlot; uri: string; name: string; mime: string; size?: number; file?: globalThis.File; temporary: boolean;collection?:boolean;documentId?:string };
type Pending = { key: string; revision: number; slot: FileSlot; stage: string; pick?: Pick;collection?:boolean;documentId?:string };
const pdf = (slot: FileSlot) => slot === 'pitch-deck' || slot === 'business-plan';

function removeTemporary(uri: string) {
  if (Platform.OS !== 'web' && uri.startsWith(Paths.cache.uri.replace(/\/+$/, '') + '/')) {
    try { new File(uri).delete(); } catch {}
  }
}

export function BusinessFilesPanel({ businessId, businessName, businessStatus, onRevision }: {
  businessId: string; businessName?: string | null; businessStatus: string; onRevision: (revision: number) => void;
}) {
  const { account, authenticatedFetch } = useAuth();
  const [state, setState] = useState<FileState>();
  const [collection,setCollection]=useState<DocumentState>();
  const [documentVersions,setDocumentVersions]=useState<DocumentVersions>();
  const [selected, setSelected] = useState<Pick>();
  const [stage, setStage] = useState('');
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const [detach, setDetach] = useState<{slot:FileSlot;collection?:boolean;documentId?:string}>();
  const pickRef = useRef<Pick | undefined>(undefined);
  const pendingRef = useRef<Pending | undefined>(undefined);
  const controllerRef = useRef<AbortController | undefined>(undefined);
  const temporaryDownload = useRef<string | undefined>(undefined);
  const focus = useRef(0);
  const lock = useRef(false);
  const canEdit = state?.canEdit === true && businessStatus === 'draft';
  const reload = useCallback(async (version: number, signal?: AbortSignal) => {
    const result = await getFileState(authenticatedFetch, businessId, '', { signal });
    if (focus.current === version) setState((previous) => !previous || previous.revision <= result.revision ? result : previous);
    if(result.syntheticPdfEnabled){const documents=await getDocumentState(authenticatedFetch,businessId,'',{signal});if(focus.current===version)setCollection(documents);}
    return result;
  }, [authenticatedFetch, businessId]);

  useFocusEffect(useCallback(() => {
    if (!account?.accountId) return;
    const version = ++focus.current;
    lock.current = false;
    setBusy(false);
    const controller = new AbortController();
    setState(undefined);
    setCollection(undefined);setDocumentVersions(undefined);
    setSelected(undefined);
    setStage('');
    setUncertain(false);
    setDetach(undefined);
    setStatus(businessStatus === 'draft' ? '' : 'File changes locked in the current Business state.');
    setError('');
    void reload(version, controller.signal).catch((reason: unknown) => {
      if (focus.current === version && (!(reason instanceof BusinessError) || reason.code !== 'NOT_FOUND')) setError(businessMessage(reason));
    });
    return () => {
      focus.current += 1;
      controller.abort();
      controllerRef.current?.abort();
      if (temporaryDownload.current) removeTemporary(temporaryDownload.current);
      if (pickRef.current?.temporary) removeTemporary(pickRef.current.uri);
      pickRef.current = undefined;
      pendingRef.current = undefined;
      setSelected(undefined);
    };
  }, [account?.accountId, businessStatus, reload]));

  function clearPick() {
    if (pickRef.current?.temporary) removeTemporary(pickRef.current.uri);
    pickRef.current = undefined;
    setSelected(undefined);
    setStage('');
  }

  async function select(slot: FileSlot,collection=false,documentId?:string) {
    if (lock.current || pendingRef.current || !canEdit) return;
    lock.current = true;
    const version = focus.current;
    setError('');
    setStatus('');
    try {
      let picked: Pick | undefined;
      if (pdf(slot)) {
        const result = await DocumentPicker.getDocumentAsync({ type: 'application/pdf', copyToCacheDirectory: true });
        const asset = result.canceled ? undefined : result.assets[0];
        if (asset) picked = { slot, uri: asset.uri, name: asset.name, mime: asset.mimeType ?? 'application/pdf',
          size: asset.size, file: asset.file, temporary: true };
      } else {
        const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1, allowsEditing: false });
        const asset = result.canceled ? undefined : result.assets[0];
        if (asset) {
          const mime = asset.mimeType ?? asset.file?.type ?? '';
          const ext = ({ 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' })[mime];
          if (!ext || asset.width > 4096 || asset.height > 4096 || asset.width * asset.height > 12000000) {
            removeTemporary(asset.uri);
            throw new Error('Choose a JPEG, PNG or WebP image within the allowed pixel limits.');
          }
          picked = { slot, uri: asset.uri, name: asset.fileName ?? `${slot}.${ext}`,
            mime, size: asset.fileSize, file: asset.file, temporary: true };
        }
      }
      if (!picked) return;
      picked={...picked,collection,documentId};
      if (focus.current !== version) {
        if (picked.temporary) removeTemporary(picked.uri);
        return;
      }
      if (picked.size !== undefined && picked.size > (pdf(slot) ? 10 : 5) * 1024 * 1024) {
        removeTemporary(picked.uri);
        throw new Error('The selected file exceeds the size limit.');
      }
      clearPick();
      pickRef.current = picked;
      setSelected(picked);
      if (pdf(picked.slot)) setStage(picked.slot === 'pitch-deck' ? 'stage_3' : 'stage_4');
    } catch (reason) {
      if (focus.current === version) setError(businessMessage(reason));
    } finally { if (focus.current === version) lock.current = false; }
  }

  async function mutate(operation: Pending) {
    if (lock.current || !canEdit) return;
    lock.current = true;
    const version = focus.current;
    const controller = new AbortController();
    controllerRef.current = controller;
    pendingRef.current = operation;
    setBusy(true);
    setError('');
    setStatus(operation.pick ? 'Uploading…' : 'Removing…');
    try {
      const body = operation.pick ? new FormData() : undefined;
      if (operation.pick && body) {
        const item = operation.pick;
        if (Platform.OS === 'web') {
          const blob = item.file ?? await (await fetch(item.uri, { signal: controller.signal })).blob();
          body.append('file', blob, item.name);
        } else {
          body.append('file', { uri: item.uri, name: item.name, type: item.mime } as unknown as Blob);
        }
        if (pdf(item.slot)) body.append('stage', operation.stage);
      }
      const options={
        method: operation.pick ? operation.collection&&!operation.documentId?'POST':'PUT' : 'DELETE', body, signal: controller.signal,
        headers: { 'If-Match': `"${operation.revision}"`, 'Idempotency-Key': operation.key },
      };
      const data=operation.collection?await getDocumentState(authenticatedFetch,businessId,'/'+(operation.documentId??operation.slot),options):await getFileState(authenticatedFetch,businessId,'/'+operation.slot,options);
      if (focus.current !== version) return;
      if('files' in data)setState(data);else setCollection(data);
      setDocumentVersions(undefined);
      await reload(version,controller.signal);
      if(focus.current!==version)return;
      onRevision(data.revision);
      pendingRef.current = undefined;
      setUncertain(false);
      setDetach(undefined);
      clearPick();
      setStatus(operation.pick ? 'File saved' : 'File removed from this draft');
    } catch (reason) {
      if (focus.current !== version) return;
      const definitive = reason instanceof BusinessError &&
        ['INVALID_FILE', 'UNSUPPORTED_MEDIA_TYPE', 'FILE_TOO_LARGE', 'VALIDATION_FAILED', 'STALE_VERSION', 'LIFECYCLE_LOCKED', 'IDEMPOTENCY_CONFLICT', 'NOT_FOUND', 'FILE_STORAGE_QUOTA','DOCUMENT_LIMIT','DOCUMENT_DETACHED'].includes(reason.code);
      if (definitive) pendingRef.current = undefined;
      setUncertain(!definitive);
      setStatus(definitive ? '' : 'File change not confirmed. Retry the same operation.');
      setError(controller.signal.aborted ? 'Upload cancelled. The server result could not be confirmed.' : businessMessage(reason));
      if (reason instanceof BusinessError && ['STALE_VERSION','LIFECYCLE_LOCKED'].includes(reason.code)) await reload(version).catch(() => {});
    } finally {
      if (focus.current === version) lock.current = false;
      if (controllerRef.current === controller) controllerRef.current = undefined;
      if (focus.current === version) setBusy(false);
    }
  }

  async function open(file: BusinessFile & {documentId?:string}) {
    const version = focus.current;
    const controller = new AbortController();
    controllerRef.current = controller;
    let temporary: string | undefined;
    let url: string | undefined;
    try {
      const response = file.documentId?await documentRequest(authenticatedFetch,businessId,`/${file.documentId}/${file.id}/content`,{signal:controller.signal}):await fileRequest(authenticatedFetch, businessId, contentPath(file.slot, file.id), { signal: controller.signal });
      if (Platform.OS === 'web') {
        const blob = await response.blob();
        if (focus.current !== version) return;
        url = URL.createObjectURL(blob);
        const anchor = document.createElement('a');
        anchor.href = url;
        anchor.download = file.filename;
        anchor.click();
        setStatus('PDF download requested');
      } else {
        const bytes = new Uint8Array(await response.arrayBuffer());
        if (focus.current !== version) return;
        const target = new File(Paths.cache, `business-${createBusinessOperationKey()}.pdf`);
        temporary = target.uri;
        temporaryDownload.current = temporary;
        target.create();
        target.write(bytes);
        if (!await Sharing.isAvailableAsync()) throw new Error('A compatible system viewer is unavailable.');
        if (focus.current === version) await Sharing.shareAsync(target.uri, { mimeType: 'application/pdf', UTI: 'com.adobe.pdf' });
      }
    } catch (reason) {
      if (focus.current === version) setError(businessMessage(reason));
    } finally {
      if (temporary) removeTemporary(temporary);
      if (temporaryDownload.current === temporary) temporaryDownload.current = undefined;
      const downloadUrl = url;
      if (downloadUrl) setTimeout(() => URL.revokeObjectURL(downloadUrl), 1000);
      if (controllerRef.current === controller) controllerRef.current = undefined;
    }
  }

  async function loadDocuments(cursor?:string,documentId?:string){
    if(lock.current)return;lock.current=true;const version=focus.current;setBusy(true);setError('');
    try{if(documentId){const response=await documentRequest(authenticatedFetch,businessId,`/${documentId}/versions${cursor?'?cursor='+encodeURIComponent(cursor):''}`);const data=(await response.json()).data as DocumentVersions;if(focus.current===version)setDocumentVersions(previous=>({...data,items:cursor?[...(previous?.items??[]),...data.items]:data.items}));}
    else{const data=await getDocumentState(authenticatedFetch,businessId,cursor?'?cursor='+encodeURIComponent(cursor):'');if(focus.current===version)setCollection(previous=>({...data,documents:cursor?[...(previous?.documents??[]),...data.documents]:data.documents}));}}
    catch(reason){if(focus.current===version)setError(businessMessage(reason));}finally{if(focus.current===version){lock.current=false;setBusy(false);}}
  }

  if (!state && !error) return null;
  const cover = state?.files.find(({ slot }) => slot === 'cover');
  const logo = state?.files.find(({ slot }) => slot === 'logo');
  const count = collection?.activeCount ?? state?.files.filter(({ slot }) => pdf(slot)).length ?? 0;
  return <View style={styles.panel}>
    {cover && <BusinessFileImage businessId={businessId} fileId={cover.id} cover />}
    <View style={styles.row}>
      <BusinessFileImage businessId={businessId} fileId={logo?.id} name={businessName} />
      <View style={styles.copy}><Text accessibilityRole="header" style={styles.title}>Business media and documents</Text>
        <Text style={styles.muted}>{count === 1 ? '1 saved document' : `${count} saved documents`} · Private owner files</Text>
      </View>
    </View>
    {error && <Notice tone="error" title="File action needs attention" message={error} />}
    {!!status && <Text accessibilityLiveRegion="polite" style={styles.muted}>{status}</Text>}
    {state ? <Button variant="secondary" label={expanded ? 'Hide file management' : 'Manage media and documents'}
      onPress={() => setExpanded(!expanded)} disabled={busy} /> :
      <Button variant="secondary" label="Retry files" onPress={() => void reload(focus.current).catch(() => {})} />}
    {expanded && state && <>
      {!canEdit && <Text style={styles.muted}>File changes are locked in the current Business state. Existing owner downloads remain available.</Text>}
      <BusinessFileHistory businessId={businessId} />
      <BusinessFileHistory businessId={businessId} versions />
      <BusinessViewerAccessHistory businessId={businessId} />
      {fileSlots.filter((slot) => !pdf(slot) || state.syntheticPdfEnabled).map((slot) => {
        const file = state.files.find((item) => item.slot === slot);
        return <View style={styles.section} key={slot}>
          <Text style={styles.title}>{labels[slot]}</Text>
          <Text style={styles.muted}>{file
            ? `${file.filename} · ${Math.ceil(file.byteSize / 1024)} KB · ${new Date(file.uploadedAt).toLocaleDateString()} ${file.stage ? '· Stored tag: ' + file.stage.replace('_',' ') : ''}`
            : 'No saved file'}</Text>
          <View style={styles.row}>
            <Button variant="ghost" label={`${file ? 'Replace' : 'Select'} ${labels[slot]}`} disabled={busy || uncertain || !canEdit}
              onPress={() => void select(slot)} />
            {file && pdf(slot) && <Button variant="ghost" label={`Download ${labels[slot]}`} disabled={busy} onPress={() => void open(file)} />}
            {file && <Button variant="ghost" label={`Remove ${labels[slot]}`} disabled={busy || uncertain || !canEdit} onPress={() => setDetach({slot})} />}
          </View>
        </View>;
      })}
      {collection&&<BusinessDocumentCollection page={collection} versions={documentVersions} disabled={busy||uncertain} canEdit={canEdit}
        onAdd={kind=>void select(kind,true)} onReplace={document=>void select(document.kind,true,document.id)}
        onRemove={document=>setDetach({slot:document.kind,collection:true,documentId:document.id})}
        onDownload={document=>void open({...document,slot:document.kind,id:document.fileId,documentId:document.id})}
        onMore={()=>void loadDocuments(collection.nextCursor??undefined)} onVersions={(id,cursor)=>void loadDocuments(cursor,id)}/>}
      <Text style={styles.muted}>{state.syntheticPdfEnabled ? 'PDFs are available for non-sensitive synthetic QA files. Malware scanning is unavailable.'
        : 'PDF uploads and downloads are disabled in this environment.'}</Text>
    </>}
    {selected && canEdit && <View style={styles.section}>
      <Text style={styles.title}>Selected · {selected.name}</Text>
      {!pdf(selected.slot) && <Image source={{ uri: selected.uri }} style={styles.preview} resizeMode="contain" accessibilityLabel="Selected image preview" />}
      {pdf(selected.slot) && <Text style={styles.muted}>{selected.slot === 'pitch-deck' ? 'Pitch Deck · Stage 3 · requires current NDA, Tier 1 and active disclosure authorization.' : 'Business Plan · Stage 4 · requires all Stage 3 conditions and current Founder authorization.'} Category controls access; the file stays private until all server checks pass.</Text>}
      {!uncertain && <View style={styles.row}>
        <Button label={`Upload ${labels[selected.slot]}`} loading={busy}
          disabled={!state || (pdf(selected.slot) && !stage)}
          onPress={() => state && void mutate({ key: createBusinessOperationKey(), revision: state.revision, slot: selected.slot, stage, pick: selected,collection:selected.collection,documentId:selected.documentId })} />
        <Button variant="ghost" label={busy ? 'Cancel upload' : 'Clear selection'} onPress={() => busy ? controllerRef.current?.abort() : clearPick()} />
      </View>}
    </View>}
    {detach && state && !uncertain && canEdit && <View style={styles.row}>
      <Button variant="secondary" label="Confirm removal" loading={busy}
        onPress={() => void mutate({ key: createBusinessOperationKey(), revision: state.revision,...detach, stage: '' })} />
      <Button variant="ghost" label="Keep file" disabled={busy} onPress={() => setDetach(undefined)} />
    </View>}
    {uncertain && <Button label="Retry same file change" loading={busy} disabled={!canEdit}
      onPress={() => pendingRef.current && void mutate(pendingRef.current)} />}
  </View>;
}

const styles = StyleSheet.create({
  panel: { gap: 10, padding: 14, backgroundColor: colors.paper, borderRadius: 14, borderWidth: 1, borderColor: colors.border },
  title: { fontSize: 14, fontWeight: '800', color: colors.ink },
  muted: { fontSize: 13, color: colors.inkMuted },
  copy: { flex: 1, gap: 4 },
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  section: { gap: 6, paddingTop: 10, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  preview: { width: '100%', height: 105, backgroundColor: colors.cream, borderRadius: 10 },
  tag: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 10, borderWidth: 1, borderColor: colors.border, borderRadius: 8 },
  selectedTag: { backgroundColor: colors.mint, borderColor: colors.evergreen },
});
