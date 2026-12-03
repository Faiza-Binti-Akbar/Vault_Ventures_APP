export const decisions = [
  ['approve', 'Approve', 'The applicant will receive Tier 1 verification.'],
  ['reject', 'Reject', 'The request will close and the applicant will remain at Tier 0.'],
  ['request_more_information', 'Request more information', 'The applicant can resubmit the request with more information.'],
] as const

export type Decision = typeof decisions[number][0]
export type VerificationSummary = {
  requestId: string
  applicantDisplayName: string | null
  applicantSuspended: boolean
  requestedTier: number
  status: 'pending' | 'approved' | 'rejected' | 'more_information_requested'
  submittedAt: string
}
export type VerificationDetail = VerificationSummary & {
  applicantNotes: string | null
  version: string
  decisionReason: string | null
  decidedAt: string | null
}

export class VerificationApiError extends Error {
  status: number

  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

export function reasonError(reason: string) {
  const length = [...reason.trim()].length
  if (length === 0) return 'Enter a decision reason.'
  return length > 500 ? 'Use at most 500 characters.' : ''
}

export function createVerificationClient(send: typeof fetch = fetch, onUnauthorized?: () => void) {
  const base = '/api/v1/admin/verification-requests'
  async function request<T>(path: string, options: RequestInit): Promise<T> {
    const response = await send(base + path, {
      ...options,
      credentials: 'same-origin',
      headers: { Accept: 'application/json', ...options.headers },
    })
    const body = await response.json().catch(() => null)
    if (response.status === 401) onUnauthorized?.()
    if (!response.ok || !body || !Object.hasOwn(body, 'data')) {
      throw new VerificationApiError(response.status, body?.error?.message ?? 'Verification request failed.')
    }
    return body.data
  }

  return {
    list(filters: { from: string; to: string }, cursor: string | null, signal: AbortSignal) {
      const params = new URLSearchParams({ limit: '2' })
      if (filters.from) params.set('submittedFrom', new Date(filters.from).toISOString())
      if (filters.to) params.set('submittedTo', new Date(filters.to).toISOString())
      if (cursor) params.set('cursor', cursor)
      return request<{ items: VerificationSummary[]; nextCursor: string | null }>('?' + params, { signal })
    },
    detail(id: string, signal: AbortSignal) {
      return request<VerificationDetail>('/' + encodeURIComponent(id), { signal })
    },
    decide(id: string, decision: Decision, reason: string, expectedVersion: string) {
      return request<VerificationDetail>('/' + encodeURIComponent(id) + '/decision', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ decision, reason: reason.trim(), expectedVersion }),
      })
    },
  }
}
