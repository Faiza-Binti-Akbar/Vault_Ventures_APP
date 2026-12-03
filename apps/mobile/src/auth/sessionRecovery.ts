type SessionFailure = { status?: number; code?: string };

export function isExpiredSession(status?: number) {
  return status === 401 || status === 419;
}

export function isRejectedSession(error: unknown) {
  if (!error || typeof error !== 'object') return false;
  const { status, code } = error as SessionFailure;
  return isExpiredSession(status) || status === 423 ||
    (status === 403 && code === 'ACCOUNT_SUSPENDED');
}

export function readStoredSession<T extends { accessToken: string; refreshToken: string }>(
  stored: string,
): T | undefined {
  try {
    const candidate = JSON.parse(stored);
    if (typeof candidate?.accessToken === 'string' && candidate.accessToken.trim() &&
        typeof candidate?.refreshToken === 'string' && candidate.refreshToken.trim()) {
      return candidate as T;
    }
  } catch {
    // Invalid local storage is not a retryable network failure.
  }
}

export async function restoreValidatedSession<T extends { accessToken: string; refreshToken: string; account: A }, A>(
  candidate: T,
  getAccount: (token: string) => Promise<A>,
  refresh: (token: string) => Promise<T>,
  persist: (session: T) => Promise<void>,
): Promise<T> {
  let account: A;
  try {
    account = await getAccount(candidate.accessToken);
  } catch (error) {
    if (!error || typeof error !== 'object' || !isExpiredSession((error as SessionFailure).status)) throw error;
    const renewed = await refresh(candidate.refreshToken);
    await persist(renewed);
    return renewed;
  }
  return { ...candidate, account };
}
