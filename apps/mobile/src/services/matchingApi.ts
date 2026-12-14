type Fetcher = (path: string, init?: RequestInit) => Promise<Response>;

export type MatchFactor = { factor: string; state: 'aligned' | 'gap' | 'partial' | 'unknown'; evidence: 'full' | 'partial' | 'unknown' };
export type MatchResult = {
  publicId: string;
  business?: { businessName: string; description: string | null; industry: string | null; industryLabel: string | null;
    businessStage: string | null; stageLabel: string | null; location: string | null; disclosureStage: number };
  role?: 'investor' | 'professional';
  participant?: { displayName: string | null; headline: string | null; bio: string | null;
    industries: { code: string; label: string }[]; skills?: { code: string; label: string }[] };
  compatibility: number | null;
  completeness: number | null;
  grade: string | null;
  rankable: boolean;
  formulaVersion: string;
  explanation: { factors: MatchFactor[]; alignments: string[]; gaps: string[]; unknown: string[]; improve: string[] };
};
export type MatchPage = {
  status: 'locked' | 'consent_required' | 'ready';
  reason: string | null;
  formulaVersion: string;
  results: MatchResult[];
  nextCursor: string | null;
};
export type MatchingConsent = {
  disclosureVersion: string;
  scope: 'profile' | 'business';
  granted?: boolean;
  status?: 'granted' | 'withdrawn' | 'not_granted';
  disclosure?: string | Record<string, string>;
  purposes?: Record<string, { available: boolean; granted: boolean }>;
};

async function json<T>(fetcher: Fetcher, path: string, init?: RequestInit): Promise<T> {
  const response = await fetcher(path, init);
  const body = await response.json().catch(() => ({})) as { data?: T; error?: { message?: string } };
  if (!response.ok || !body.data) throw new Error(body.error?.message ?? 'Matching information could not be loaded.');
  return body.data;
}

export function getMatches(fetcher: Fetcher, options: { businessId?: string; role?: 'investor'|'professional'; cursor?: string; limit?: number } = {}) {
  const query = new URLSearchParams();
  if (options.businessId) query.set('businessId', options.businessId);
  if (options.role) query.set('role', options.role);
  if (options.cursor) query.set('cursor', options.cursor);
  if (options.limit) query.set('limit', String(options.limit));
  const encoded = query.toString();
  const suffix = encoded ? `?${encoded}` : '';
  return json<MatchPage>(fetcher, `/api/v1/matches${suffix}`);
}

export function getMatchingConsent(fetcher: Fetcher, businessId?: string) {
  const suffix = businessId ? `?businessId=${encodeURIComponent(businessId)}` : '';
  return json<MatchingConsent>(fetcher, `/api/v1/matches/consents${suffix}`);
}

export function setMatchingConsent(fetcher: Fetcher, options: { disclosureVersion: string; purpose: string; businessId?: string; granted: boolean }) {
  const path = options.granted
    ? '/api/v1/matches/consents'
    : `/api/v1/matches/consents${options.businessId
      ? `?businessId=${encodeURIComponent(options.businessId)}&purpose=${encodeURIComponent(options.purpose)}` : ''}`;
  if (options.granted) return json<{ status: string; purpose: string; disclosureVersion: string }>(fetcher, path, {
    method: 'PUT', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ confirm: true, disclosureVersion: options.disclosureVersion, purpose: options.purpose,
      ...(options.businessId ? { businessId: options.businessId } : {}) }),
  });
  return json<{ status: string; purpose: string; disclosureVersion: string }>(fetcher, path, { method: 'DELETE' });
}

export function getMatchDetail(fetcher: Fetcher, matchId: string, context: { businessId: string; role: 'investor'|'professional' } | null = null) {
  const query = new URLSearchParams();
  if (context) { query.set('businessId',context.businessId); query.set('role',context.role); }
  return json<{ status: 'ready'; result: MatchResult; minimumEvidence: number; formulaVersion: string }>(
    fetcher, `/api/v1/matches/${encodeURIComponent(matchId)}${query.size?`?${query}`:''}`,
  );
}
