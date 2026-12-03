export const participantRoles = {
  founder: 'Founder',
  investor: 'Investor',
  professional: 'Skilled Professional',
}

export type ParticipantSummary = {
  accountId: string
  displayName: string | null
  roles: (keyof typeof participantRoles)[]
  status: 'active' | 'suspended'
  verificationTier: number
  createdAt: string
}

export type ParticipantDetail = ParticipantSummary & {
  emailVerified: boolean
  phoneVerified: boolean
  version?: string
}

export type BusinessReview = {
  businessId: string
  name: string
  teaser: string
  status: 'published' | 'suspended'
  flagged: boolean
  version: string
  lastReason: string | null
}

export type AuditEvent = {
  event: string
  actor: string | null
  targetId: string | null
  targetType: string
  occurredAt: string
  fromStatus?: string
  toStatus?: string
}
export type AdminPage<T> = { items: T[]; page: number; hasNext: boolean }
export type AdditionalOverview = {
  totalParticipants: number
  accountCounts: { active: number; suspended: number }
  roles: Record<keyof typeof participantRoles, number>
  verification: { approved: number; rejected: number }
}
export class AdminReadError extends Error {
  status: number

  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

export type DirectoryFilters = { q: string; role: string; tier: string; status: string }
export type DirectoryPage = { items: ParticipantSummary[]; page: number; hasNext: boolean }
export type OverviewSnapshot = {
  pendingVerifications: number | null
  newParticipants: number | null
  oldestPendingSeconds: number | null
}

export function formatWaitingTime(seconds: number | null) {
  if (seconds === null) return null
  if (seconds < 60) return 'Less than a minute'
  const minutes = Math.floor(seconds / 60)
  const hours = Math.floor(minutes / 60)
  return hours ? hours + 'h ' + (minutes % 60) + 'm' : minutes + 'm'
}

export function createAdminReadClient(onUnauthorized: () => void, send: typeof fetch = fetch) {
  async function request<T>(path: string, signal?: AbortSignal, input?: Record<string, string>): Promise<T> {
    const response = await send('/api/dev/admin' + path, {
      signal, credentials: 'same-origin', cache: 'no-store',
      ...(input && { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input) }),
    })
    if (response.status === 401 && !signal?.aborted) onUnauthorized()
    const body = await response.json().catch(() => null)
    if (!response.ok || !body || !Object.hasOwn(body, 'data')) {
      throw new AdminReadError(response.status, body?.error?.message ?? 'Admin data is unavailable.')
    }
    return body.data
  }

  return {
    overview: (signal: AbortSignal) => request<OverviewSnapshot>('/overview', signal),
    list(filters: DirectoryFilters, page: number, signal: AbortSignal) {
      const query = new URLSearchParams({ page: String(page), limit: '5' })
      for (const [key, value] of Object.entries(filters)) {
        if (value.trim()) query.set(key, value.trim())
      }
      return request<DirectoryPage>('/users?' + query, signal)
    },
    details: (accountId: string, signal: AbortSignal) =>
      request<ParticipantDetail>('/users/' + encodeURIComponent(accountId), signal),
    accountAction: (accountId: string, action: 'suspension' | 'restoration', reason: string, expectedVersion: string) =>
      request<{ accountId: string; status: ParticipantSummary['status']; version: string }>(
        '/users/' + encodeURIComponent(accountId) + '/' + action, undefined, { reason, expectedVersion },
      ),
    businesses: (page: number, signal: AbortSignal) =>
      request<AdminPage<BusinessReview>>('/businesses?' + new URLSearchParams({ page: String(page), limit: '10' }), signal),
    business: (id: string, signal: AbortSignal) =>
      request<BusinessReview>('/businesses/' + encodeURIComponent(id), signal),
    moderate: (id: string, action: 'flag' | 'suspend' | 'restore', reason: string, expectedVersion: string) =>
      request<BusinessReview>('/businesses/' + encodeURIComponent(id) + '/moderation-actions', undefined, { action, reason, expectedVersion }),
    audit(filters: Record<string, string>, page: number, limit: number, signal: AbortSignal) {
      const query = new URLSearchParams({ page: String(page), limit: String(limit) })
      for (const [key, value] of Object.entries(filters)) if (value.trim()) query.set(key, value.trim())
      return request<AdminPage<AuditEvent>>('/audit?' + query, signal)
    },
    additional: (dates: { from: string; to: string }, signal: AbortSignal) =>
      request<AdditionalOverview>('/overview/additional?' + new URLSearchParams(dates), signal),
  }
}
