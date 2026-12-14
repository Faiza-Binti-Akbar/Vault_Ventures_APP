export type PublicParticipant = { accountId: string; role: 'investor' | 'professional'; displayName: string | null;
  headline: string | null; bio: string | null; industries: { code: string; label: string }[]; skills?: { code: string; label: string }[] };
export type Discoverability = { role: 'investor' | 'professional'; consents: {
  generalDiscovery: { granted: boolean; status: string; version: string };
  matchCandidate: { granted: boolean; status: string; version: string };
}; disclosures: { generalDiscovery: string; matchCandidate: string; ownRecommendations: string } };
export type SavedItem = { bookmarkId: string; targetType: 'business' | 'investor' | 'professional'; createdAt: string;
  available: boolean; target: PublicParticipant | { businessId: string; businessName: string; industry: string | null; location: string | null } | null };
type Fetcher = (path: string, init?: RequestInit) => Promise<Response>;
async function request<T>(fetcher: Fetcher, path: string, init?: RequestInit): Promise<T> {
  const response = await fetcher(path, init);
  const body = await response.json().catch(() => ({})) as { data?: T; error?: { message?: string } };
  if (!response.ok || body.data === undefined) throw new Error(body.error?.message ?? 'Discovery privacy information is unavailable.');
  return body.data;
}
export function getDiscoverability(fetcher: Fetcher) { return request<Discoverability>(fetcher, '/api/v1/me/discoverability/consents'); }
export function getDiscoveryPreview(fetcher: Fetcher) { return request<{ role: string; fields: PublicParticipant; fieldAllowlist: string[] }>(fetcher, '/api/v1/me/discoverability/preview'); }
export function discoverParticipants(fetcher: Fetcher, options: { businessId: string; role: 'investor'|'professional'; q?: string; industry?: string; skill?: string; limit?: number; cursor?: string }) {
  const query = new URLSearchParams(); for (const [key,value] of Object.entries(options)) if (value) query.set(key,String(value));
  return request<{ status: 'ready'|'locked'; reason?: string; role?: string; items: PublicParticipant[]; nextCursor: string|null }>(fetcher,`/api/v1/discovery/participants?${query}`);
}
export function getParticipantDetail(fetcher: Fetcher, businessId: string, role: 'investor'|'professional', accountId: string) {
  return request<PublicParticipant>(fetcher,`/api/v1/discovery/participants/${role}/${encodeURIComponent(accountId)}?businessId=${encodeURIComponent(businessId)}`);
}
export function setDiscoverability(fetcher: Fetcher, purpose: 'general_discovery' | 'match_candidate', version: string, granted: boolean) {
  const path = '/api/v1/me/discoverability/consents';
  return granted ? request(fetcher, path, { method: 'PUT', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ confirm: true, purpose, disclosureVersion: version }) })
    : request(fetcher, `${path}?purpose=${encodeURIComponent(purpose)}`, { method: 'DELETE' });
}
export function getSavedItems(fetcher: Fetcher, options: { businessId?: string; cursor?: string } = {}) {
  const query = new URLSearchParams();
  if (options.businessId) query.set('businessId', options.businessId);
  if (options.cursor) query.set('cursor', options.cursor);
  return request<{ items: SavedItem[]; nextCursor: string | null }>(fetcher, `/api/v1/saved-items${query.size ? `?${query}` : ''}`);
}
export function saveBusiness(fetcher: Fetcher, targetId: string) {
  return request(fetcher, '/api/v1/saved-items', { method: 'PUT', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ targetId, targetType: 'business' }) });
}
export function saveParticipant(fetcher: Fetcher, options: { businessId: string; targetAccountId: string; targetType: 'investor' | 'professional' }) {
  return request(fetcher, '/api/v1/saved-items', { method: 'PUT', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ businessId: options.businessId, targetAccountId: options.targetAccountId, targetType: options.targetType }) });
}
export function removeSavedItem(fetcher: Fetcher, bookmarkId: string, businessId?: string) {
  const query = businessId ? `?businessId=${encodeURIComponent(businessId)}` : '';
  return fetcher(`/api/v1/saved-items/${encodeURIComponent(bookmarkId)}${query}`, { method: 'DELETE' }).then(response => {
    if (!response.ok && response.status !== 204) throw new Error('Saved item could not be removed.');
  });
}
