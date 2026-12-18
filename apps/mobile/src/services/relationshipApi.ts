export type ParticipantRole = 'founder' | 'investor' | 'professional';
export type InterestStatus = 'pending' | 'accepted' | 'declined' | 'withdrawn';
export type Interest = { interestId: string; direction: 'incoming' | 'outgoing'; status: InterestStatus;
  business: { id: string; name: string | null } | null; participant: { accountId: string; role: ParticipantRole; displayName: string | null; headline: string | null; bio: string | null } | null;
  createdAt: string; updatedAt: string; connectionId?: string | null; events?: { eventId: string; fromStatus: string | null; toStatus: string; revision: number; createdAt: string;
    actorRole: ParticipantRole; actorAccountId: string; actorDisplayName: string | null }[] };
export type ApplicationStatus = 'applied' | 'under_review' | 'shortlisted' | 'declined' | 'withdrawn';
export type Application = { applicationId: string; business: { id: string; name: string | null } | null; interestedRole: string; applicationNote: string;
  status: ApplicationStatus; submittedAt: string; updatedAt: string; relevantSkills?: { code: string; label: string }[]; applicant?: { accountId: string; role: 'professional'; displayName: string | null; headline: string | null; relevantSkills: { code: string; label: string }[] } | null;
  events?: { eventId: string; fromStatus: string | null; toStatus: string; revision: number; createdAt: string;
    actorRole: ParticipantRole; actorAccountId: string; actorDisplayName: string | null }[] };
export type ConnectionStatus = 'active' | 'closed';
export type Connection = { connectionId: string; status: ConnectionStatus; revision: number; connectedAt: string; closedAt: string | null;
  closureReason?: string | null; closedBy?: { accountId: string; role: ParticipantRole; displayName: string | null } | null;
  business: { id: string; name: string | null }; counterpartyRole: ParticipantRole;
  counterparty: { accountId?: string; role: ParticipantRole; displayName: string | null } | null;
  acceptedInterest?: { id: string; status: string; createdAt: string } | null;
  history?: { eventId: string; type: 'connection_established' | 'connection_closed'; fromStatus: ConnectionStatus | null; toStatus: ConnectionStatus;
    revision: number; createdAt: string; actor: { accountId: string; role: ParticipantRole; displayName: string | null }; reason?: string | null }[] };
export type DisclosureState = 'none' | 'pending' | 'granted' | 'declined' | 'revoked' | 'connection_closed';
export type DisclosureFieldSet = Record<string, unknown>;
export type DisclosureEvent = { eventId: string; type: string; fromState: string | null; toState: string; revision: number | null;
  createdAt: string; actor: { kind?: 'participant'|'system'; accountId: string | null; role: ParticipantRole | 'system' | null; displayName: string | null } };
export type DisclosureRequest = { authorizationId: string; state: DisclosureState; revision: number; connectionId: string;
  connectionStatus: ConnectionStatus; viewer: { accountId: string; role: 'investor' | 'professional'; displayName: string | null }; requestedAt: string };
export type ConnectionDisclosure = { connectionId: string; business: { id: string; name: string | null };
  connectionStatus: ConnectionStatus; effectiveStage: 1 | 2 | 3 | 4; authorizationState: DisclosureState; revision: number;
  stage3?: { status: 'locked' | 'ready' | 'active'; available: boolean; active: boolean; canReevaluate: boolean; reason: string; latestEventId?: string | null };
  stage4?: { status: 'locked' | 'authorized' | 'revoked'; accessAvailable: boolean; authorized: boolean; canAuthorize: boolean; canRevoke: boolean; reason: string; latestEventId?: string | null };
  accessRequestStatus: string; stage2Available: boolean; canRequest: boolean; canGrant: boolean; canDecline: boolean;
  canRevoke: boolean; staleGrant: boolean; unavailableReason: string | null;
  preview?: { projectionVersion: 'business-stage2-v1'; projectionDigest: string; sourceContentRevision: number; fields: DisclosureFieldSet };
  projection?: DisclosureFieldSet; stages: { stage: 1 | 2 | 3 | 4; label: string; available: boolean; effective?: boolean; authorization?: string; canAuthorize?: boolean; reason?: string }[];
  history: DisclosureEvent[]; historyCursor: string | null };
export type DisclosureHistoryPage = { items: DisclosureEvent[]; nextCursor: string | null; limit: number };
export type NdaEvent = { eventId: string; action: string; fromState: string | null; toState: string; revision: number;
  createdAt: string; actor: { accountId: string; displayName: string | null; role: ParticipantRole } };
export type NdaRequest = { requestId: string; connectionId: string; business: { id: string; name: string | null };
  status: 'pending' | 'mutually_accepted' | 'declined'; revision: number;
  agreement: { type: string; title: string; version: string; content: string; sha256: string };
  parties: { founder: { accepted: boolean; acceptedAt?: string; identity: { accountId: string; displayName: string | null; role: ParticipantRole } };
    viewer: { accepted: boolean; acceptedAt?: string; identity: { accountId: string; displayName: string | null; role: ParticipantRole } } };
  canAccept: boolean; canDecline: boolean; history: NdaEvent[]; historyCursor: string | null };
export type ConnectionNda = { connectionId: string; business: { id: string; name: string | null };
  connectionStatus: ConnectionStatus; effectiveStage: 1 | 2 | 3 | 4; stage2Authorized: boolean; available: boolean;
  unavailableReason: string | null; canInitiate: boolean; currentRequest: NdaRequest | null; requests: Page<NdaRequestSummary>; history: NdaEvent[] };
export type NdaRequestSummary = { requestId: string; status: NdaRequest['status']; revision: number; agreementVersion: string; createdAt: string };
type Page<T> = { items: T[]; nextCursor: string | null; limit: number };
type Fetcher = (path: string, init?: RequestInit) => Promise<Response>;

async function request<T>(fetcher: Fetcher, path: string, init?: RequestInit): Promise<T> {
  const response = await fetcher(path, init);
  const body = await response.json().catch(() => ({})) as { data?: T; error?: { message?: string } };
  if (!response.ok || body.data === undefined) throw new Error(body.error?.message ?? 'Relationship request could not be completed.');
  return body.data;
}
function json(method: string, value: unknown): RequestInit { return { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(value) }; }
export function createInterest(fetcher: Fetcher, value: { businessId: string; targetAccountId?: string; targetRole?: 'investor' | 'professional' }) {
  return request<Interest>(fetcher, '/api/v1/interests', json('POST', value));
}
export function listInterests(fetcher: Fetcher, options: { direction?: 'incoming' | 'outgoing' | 'all'; businessId?: string; cursor?: string }) {
  const q = new URLSearchParams(); for (const [k, v] of Object.entries(options)) if (v) q.set(k, String(v));
  return request<Page<Interest>>(fetcher, `/api/v1/interests${q.size ? `?${q}` : ''}`);
}
export function getInterest(fetcher: Fetcher, id: string) { return request<Interest>(fetcher, `/api/v1/interests/${encodeURIComponent(id)}`); }
export function respondInterest(fetcher: Fetcher, id: string, action: 'accept' | 'decline') {
  return request<Interest>(fetcher, `/api/v1/interests/${encodeURIComponent(id)}/respond`, json('POST', { action }));
}
export function withdrawInterest(fetcher: Fetcher, id: string) { return request<Interest>(fetcher, `/api/v1/interests/${encodeURIComponent(id)}/withdraw`, json('POST', {})); }
export function submitApplication(fetcher: Fetcher, value: { businessId: string; interestedRole: string; applicationNote: string }) {
  return request<Application>(fetcher, '/api/v1/applications', json('POST', value));
}
export function listApplications(fetcher: Fetcher, options: { businessId?: string; cursor?: string } = {}) {
  const q = new URLSearchParams(); for (const [k, v] of Object.entries(options)) if (v) q.set(k, v);
  return request<Page<Application>>(fetcher, `/api/v1/applications${q.size ? `?${q}` : ''}`);
}
export function getApplication(fetcher: Fetcher, id: string) { return request<Application>(fetcher, `/api/v1/applications/${encodeURIComponent(id)}`); }
export function transitionApplication(fetcher: Fetcher, id: string, action: 'under_review' | 'shortlisted' | 'declined') {
  return request<Application>(fetcher, `/api/v1/applications/${encodeURIComponent(id)}/respond`, json('POST', { action }));
}
export function withdrawApplication(fetcher: Fetcher, id: string) { return request<Application>(fetcher, `/api/v1/applications/${encodeURIComponent(id)}/withdraw`, json('POST', {})); }
export function listConnections(fetcher: Fetcher, options: { businessId?: string; cursor?: string; limit?: number; status?: 'active' | 'closed' | 'all'; role?: 'investor' | 'professional'; search?: string } = {}) {
  const q = new URLSearchParams(); for (const [k, v] of Object.entries(options)) if (v) q.set(k, String(v));
  return request<Page<Connection>>(fetcher, `/api/v1/connections${q.size ? `?${q}` : ''}`);
}
export function getConnection(fetcher: Fetcher, id: string) { return request<Connection>(fetcher, `/api/v1/connections/${encodeURIComponent(id)}`); }
export function closeConnection(fetcher: Fetcher, id: string, value: { expectedRevision: number; reason?: string }) {
  return request<Connection>(fetcher, `/api/v1/connections/${encodeURIComponent(id)}/close`, json('POST', value));
}
export function getConnectionDisclosure(fetcher: Fetcher, id: string) {
  return request<ConnectionDisclosure>(fetcher, `/api/v1/connections/${encodeURIComponent(id)}/disclosure`);
}
export function getConnectionDisclosureHistory(fetcher: Fetcher, id: string, options: { cursor?: string; limit?: number } = {}) {
  const q = new URLSearchParams(); for (const [k, v] of Object.entries(options)) if (v) q.set(k, String(v));
  return request<DisclosureHistoryPage>(fetcher, `/api/v1/connections/${encodeURIComponent(id)}/disclosure/history${q.size ? `?${q}` : ''}`);
}
export function listDisclosureRequests(fetcher: Fetcher, options: { businessId: string; state?: 'pending' | 'all'; cursor?: string; limit?: number }) {
  const { businessId, ...filters } = options;
  const q = new URLSearchParams(); for (const [k, v] of Object.entries(filters)) if (v) q.set(k, String(v));
  return request<Page<DisclosureRequest>>(fetcher, `/api/v1/businesses/${encodeURIComponent(businessId)}/disclosure-requests?${q}`);
}
export function requestDisclosure(fetcher: Fetcher, id: string) {
  return request<ConnectionDisclosure>(fetcher, `/api/v1/connections/${encodeURIComponent(id)}/disclosure/request`, json('POST', {}));
}
export function grantDisclosure(fetcher: Fetcher, id: string, value: { expectedRevision: number; projectionVersion: 'business-stage2-v1'; projectionDigest: string }) {
  return request<ConnectionDisclosure>(fetcher, `/api/v1/connections/${encodeURIComponent(id)}/disclosure/grant`, json('POST', value));
}
export function declineDisclosure(fetcher: Fetcher, id: string, expectedRevision: number) {
  return request<ConnectionDisclosure>(fetcher, `/api/v1/connections/${encodeURIComponent(id)}/disclosure/decline`, json('POST', { expectedRevision }));
}
export function revokeDisclosure(fetcher: Fetcher, id: string, expectedRevision: number) {
  return request<ConnectionDisclosure>(fetcher, `/api/v1/connections/${encodeURIComponent(id)}/disclosure/revoke`, json('POST', { expectedRevision }));
}
export function reevaluateStage3(fetcher: Fetcher,id:string,expectedEventId:string|null){
  return request<ConnectionDisclosure>(fetcher,`/api/v1/connections/${encodeURIComponent(id)}/disclosure/stage3/reevaluate`,json('POST',{expectedEventId}));
}
export function authorizeStage4(fetcher: Fetcher,id:string,expectedEventId:string|null){
  return request<ConnectionDisclosure>(fetcher,`/api/v1/connections/${encodeURIComponent(id)}/disclosure/stage4/authorize`,json('POST',{expectedEventId}));
}
export function revokeStage4(fetcher: Fetcher,id:string,expectedEventId:string|null){
  return request<ConnectionDisclosure>(fetcher,`/api/v1/connections/${encodeURIComponent(id)}/disclosure/stage4/revoke`,json('POST',{expectedEventId}));
}
export function getConnectionNda(fetcher: Fetcher, id: string) {
  return request<ConnectionNda>(fetcher, `/api/v1/connections/${encodeURIComponent(id)}/nda`);
}
export function listConnectionNdaRequests(fetcher: Fetcher, id: string, options: { cursor?: string; limit?: number } = {}) {
  const q = new URLSearchParams(); for (const [k, v] of Object.entries(options)) if (v) q.set(k, String(v));
  return request<Page<NdaRequestSummary>>(fetcher, `/api/v1/connections/${encodeURIComponent(id)}/nda/requests${q.size ? `?${q}` : ''}`);
}
export function initiateNda(fetcher: Fetcher, id: string) {
  return request<NdaRequest>(fetcher, `/api/v1/connections/${encodeURIComponent(id)}/nda/requests`, json('POST', {}));
}
export function getNdaRequest(fetcher: Fetcher, id: string) {
  return request<NdaRequest>(fetcher, `/api/v1/nda/requests/${encodeURIComponent(id)}`);
}
export function acceptNda(fetcher: Fetcher, item: NdaRequest) {
  return request<NdaRequest>(fetcher, `/api/v1/nda/requests/${encodeURIComponent(item.requestId)}/accept`, json('POST', {
    expectedRevision: item.revision, expectedVersion: item.agreement.version, expectedAgreementDigest: item.agreement.sha256,
  }));
}
export function declineNda(fetcher: Fetcher, item: NdaRequest) {
  return request<NdaRequest>(fetcher, `/api/v1/nda/requests/${encodeURIComponent(item.requestId)}/decline`, json('POST', { expectedRevision: item.revision }));
}
