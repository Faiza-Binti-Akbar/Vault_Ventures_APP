export type BusinessTeaser = {
  id: string; businessName: string; description: string | null; industry: string | null;
  industryLabel: string | null; businessStage: string | null; stageLabel: string | null; location: string | null;
  businessModelSummary: string | null; marketCompetitionSummary: string | null; tractionValidationSummary: string | null;
  projectionVersion: 'business-teaser-v1'; disclosureStage: 1;
};
export type DiscoveryFilters = { q?: string; industry?: string; stage?: string; location?: string; sort?: 'recent' | 'name'; limit?: number; cursor?: string };
export type DiscoveryPage = { data: BusinessTeaser[]; page: { cursor: string | null; nextCursor: string | null; limit: number; totalCount: number }; meta: { requestId?: string } };
export async function discoverBusinesses(authFetch: (path: string) => Promise<Response>, filters: DiscoveryFilters = {}) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) if (value !== undefined && value !== '') query.set(key, String(value));
  const response = await authFetch(`/api/v1/discovery/businesses${query.size ? `?${query}` : ''}`);
  const body = await response.json().catch(() => ({})) as DiscoveryPage & { error?: { message?: string } };
  if (!response.ok) throw new Error(body.error?.message ?? 'Business Discovery is temporarily unavailable.');
  return body;
}
export async function getDiscoveredBusiness(authFetch: (path: string) => Promise<Response>, id: string) {
  const response = await authFetch(`/api/v1/discovery/businesses/${encodeURIComponent(id)}`);
  const body = await response.json().catch(() => ({})) as { data?: BusinessTeaser; error?: { message?: string } };
  if (!response.ok || !body.data) throw new Error(response.status === 404 ? 'This opportunity is no longer available.' : body.error?.message ?? 'Business details could not be loaded.');
  return body.data;
}
