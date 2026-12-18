type AuthFetch = (path:string,init?:RequestInit)=>Promise<Response>;
export type ProtectedDocument = {
  id?:string;category:'pitch-deck'|'business-plan';stage:3|4;label?:string;available:boolean;reason?:string;
  version?:number;filename?:string;mimeType?:'application/pdf';byteSize?:number;uploadedAt?:string;
};
export type ProtectedDocumentPage = {connectionId:string;documents:ProtectedDocument[]};

async function request(fetcher:AuthFetch,path:string,init?:RequestInit){
  const base=process.env.EXPO_PUBLIC_API_BASE_URL?.trim().replace(/\/$/,'');
  if(!base)throw new Error('Protected documents are unavailable.');
  const response=await fetcher(`${base}${path}`,{...init,cache:'no-store'});
  if(!response.ok){const result=await response.json().catch(()=>({}));throw new Error(result.error?.message??'Protected document request could not be completed.');}
  return response;
}
export async function getProtectedDocuments(fetcher:AuthFetch,connectionId:string,signal?:AbortSignal){
  const response=await request(fetcher,`/api/v1/connections/${encodeURIComponent(connectionId)}/documents`,{signal});
  return (await response.json()).data as ProtectedDocumentPage;
}
export function getProtectedDocumentContent(fetcher:AuthFetch,connectionId:string,documentId:string,signal?:AbortSignal){
  return request(fetcher,`/api/v1/connections/${encodeURIComponent(connectionId)}/documents/${encodeURIComponent(documentId)}/content`,{signal});
}
