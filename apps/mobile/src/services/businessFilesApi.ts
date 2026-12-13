import { BusinessError } from './businessApi';

export const fileSlots = ['logo', 'cover', 'pitch-deck', 'business-plan'] as const;
export type FileSlot = typeof fileSlots[number];
export type BusinessFile = {
  slot: FileSlot;
  stage: string | null;
  id: string;
  filename: string;
  mimeType: string;
  byteSize: number;
  uploadedAt: string;
  sha256: string;
};
export type FileState = { files: BusinessFile[]; revision: number; canEdit: boolean; syntheticPdfEnabled: boolean };
export type FileAccessPage = { items: { id: string; slot: string; createdAt: string; fileId: string; filename: string; sha256: string }[]; nextCursor: string | null };
export type FileVersionPage = { items: { id: string; revision: number; action: string; slot: string | null; createdAt: string; fileId: string | null; filename: string | null; sha256: string | null; active: boolean }[]; nextCursor: string | null };
type AuthFetch = (path: string, init?: RequestInit) => Promise<Response>;

export async function fileRequest(fetcher: AuthFetch, businessId: string, suffix = '', options?: RequestInit) {
  return resourceRequest(fetcher,businessId,'files',suffix,options);
}
export async function documentRequest(fetcher:AuthFetch,businessId:string,suffix='',options?:RequestInit){
  return resourceRequest(fetcher,businessId,'documents',suffix,options);
}
async function resourceRequest(fetcher:AuthFetch,businessId:string,resource:string,suffix:string,options?:RequestInit){
  const base = process.env.EXPO_PUBLIC_API_BASE_URL?.trim().replace(/\/$/, '');
  if (!base) throw new BusinessError('Business files are unavailable.', 'UNAVAILABLE');
  const response = await fetcher(`${base}/api/v1/me/businesses/${encodeURIComponent(businessId)}/${resource}${suffix}`, options);
  if (!response.ok) {
    const result = await response.json().catch(() => ({}));
    throw new BusinessError(result.error?.message ?? 'The file request could not be completed.', result.error?.code ?? 'UNAVAILABLE');
  }
  return response;
}
export type CollectionDocument={id:string;kind:'pitch-deck'|'business-plan';active:boolean;version:number;fileId:string;filename:string;mimeType:string;byteSize:number;sha256:string;stage:string;uploadedAt:string};
export type DocumentState={revision:number;canEdit:boolean;activeCount:number;documents:CollectionDocument[];nextCursor:string|null};
export type DocumentVersions={documentId:string;active:boolean;items:{version:number;resourceRevision:number;stage:string;createdAt:string;fileId:string;filename:string;byteSize:number;sha256:string}[];nextCursor:string|null};
export async function getDocumentState(fetcher:AuthFetch,businessId:string,suffix='',options?:RequestInit){return (await(await documentRequest(fetcher,businessId,suffix,options)).json()).data as DocumentState;}

export async function getFileState(fetcher: AuthFetch, businessId: string, suffix = '', options?: RequestInit) {
  const result = await fileRequest(fetcher, businessId, suffix, options);
  return (await result.json()).data as FileState;
}

export function contentPath(slot: FileSlot, id: string) {
  return `/${slot}/${encodeURIComponent(id)}/content`;
}
