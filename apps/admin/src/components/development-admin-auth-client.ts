export type AdminSession = {
  stage: 'authenticated'
  idleExpiresAt: string
  absoluteExpiresAt: string
  serverNow: string
  recoveryCodes?: string[]
}

export class AdminAuthError extends Error {
  status: number

  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

export function createDevelopmentAdminAuthClient(send: typeof fetch = fetch) {
  async function request<T>(path: string, data?: Record<string, string>): Promise<T> {
    const response = await send('/api/dev/admin-auth' + path, {
      credentials: 'same-origin',
      cache: 'no-store',
      ...(data && {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      }),
    })
    const body = await response.json().catch(() => null)
    if (!response.ok || !body || !Object.hasOwn(body, 'data')) {
      throw new AdminAuthError(response.status, body?.error?.message ?? 'Admin authentication is unavailable.')
    }
    return body.data
  }

  return {
    login: (email: string, password: string) => request<{ stage: 'enroll' | 'mfa' }>('/login', { email, password }),
    beginEnrollment: () => request<{ setupKey: string }>('/enrollment/start', {}),
    confirmEnrollment: (totpCode: string) => request<AdminSession>('/enrollment/confirm', { totpCode }),
    verify: (totpCode: string) => request<AdminSession>('/mfa/verify', { totpCode }),
    recover: (code: string) => request<{ stage: 'enroll' }>('/recovery/consume', { code }),
    regenerate: (totpCode: string) => request<{ recoveryCodes: string[] }>('/recovery/regenerate', { totpCode }),
    session: () => request<AdminSession>('/session'),
    logout: () => request<{ stage: 'signed_out' }>('/logout', {}),
  }
}
