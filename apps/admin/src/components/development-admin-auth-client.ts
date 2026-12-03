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

export function developmentAuthMessage(error: unknown, stage: string) {
  if (!(error instanceof AdminAuthError) || error.status >= 500) {
    return 'The local Admin API is unavailable. Check that both development servers are running.'
  }
  if (error.status === 403) return 'Open http://127.0.0.1:5173/ and try again.'
  if (error.status === 429) return 'Too many attempts. Wait a few minutes before trying again.'
  if (error.status !== 401) return error.message
  if (stage === 'login') return 'Sign-in failed. Check the email and password in your local development credentials file.'
  if (stage === 'recovery') return 'This recovery code could not be used. Check the code or sign in again.'
  if (stage === 'mfa' || stage === 'enroll' || stage === 'regenerate') {
    return 'The code could not be verified. Try a fresh code, or sign in again if this step expired.'
  }
  return 'Sign in again to continue.'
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
    }).catch(() => { throw new AdminAuthError(503, 'The local Admin API is unavailable.') })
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
