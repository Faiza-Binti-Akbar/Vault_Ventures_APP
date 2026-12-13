import { createContext, type PropsWithChildren, useCallback, useContext, useEffect, useRef, useState } from 'react';

import {
  type AuthSession,
  type ParticipantAccount,
  changeParticipantPassword,
  getParticipant,
  loginParticipant,
  logoutParticipant,
  refreshParticipant,
} from '../services/authApi';
import { isExpiredSession, isRejectedSession, readStoredSession, restoreValidatedSession } from './sessionRecovery';
import { clearSession, loadSession, saveSession } from './sessionStorage';

type AuthContextValue = {
  account?: ParticipantAccount;
  restoring: boolean;
  recoveryRequired: boolean;
  logoutStorageError: boolean;
  logoutNotice: string;
  retrySession(): Promise<void>;
  signIn(email: string, password: string): Promise<void>;
  signOut(): Promise<void>;
  changePassword(fields: Parameters<typeof changeParticipantPassword>[1]): Promise<void>;
  passwordChanged: boolean;
  authenticatedFetch(path: string, init?: RequestInit): Promise<Response>;
  syncParticipantRoles(accountId: string, roles: ParticipantAccount['roles']): void;
  syncEmailVerified(accountId: string): void;
  syncVerificationStatus(account: ParticipantAccount): void;
};

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: PropsWithChildren) {
  const [session, setSession] = useState<AuthSession>();
  const [restoring, setRestoring] = useState(true);
  const [recoveryRequired, setRecoveryRequired] = useState(false);
  const [logoutStorageError, setLogoutStorageError] = useState(false);
  const [logoutNotice, setLogoutNotice] = useState('');
  const [passwordChanged, setPasswordChanged] = useState(false);
  const signingOut = useRef(false);
  const renewal = useRef<{ token: string; promise: Promise<AuthSession> } | null>(null);
  const restoringNow = useRef(false);
  const pendingStorage = useRef<AuthSession>(undefined);
  const sessionGeneration = useRef(0);

  const retrySession = useCallback(async () => {
    if (restoringNow.current) return;
    restoringNow.current = true;
    sessionGeneration.current += 1;
    setRestoring(true);
    setRecoveryRequired(false);
    try {
      const stored = pendingStorage.current ? null : await loadSession();
      const candidate = pendingStorage.current ?? (stored ? readStoredSession<AuthSession>(stored) : undefined);
      if (stored !== null && !candidate) await clearSession();
      const restored = candidate && await restoreValidatedSession(
        candidate, getParticipant, refreshParticipant, async (renewed) => {
          pendingStorage.current = renewed;
          await saveSession(renewed);
          pendingStorage.current = undefined;
        },
      );
      if (pendingStorage.current && restored) {
        await saveSession(restored);
        pendingStorage.current = undefined;
      }
      setSession(restored);
    } catch (error) {
      if (isRejectedSession(error)) {
        pendingStorage.current = undefined;
        setSession(undefined);
        await clearSession().catch(() => undefined);
      } else {
        setRecoveryRequired(true);
      }
    } finally {
      renewal.current = null;
      restoringNow.current = false;
      setRestoring(false);
    }
  }, []);

  useEffect(() => {
    void retrySession();
  }, [retrySession]);

  async function signIn(email: string, password: string) {
    const next = await loginParticipant(email, password);
    setPasswordChanged(false);
    await saveSession(next);
    sessionGeneration.current += 1;
    renewal.current = null;
    setLogoutNotice('');
    setSession(next);
  }

  async function signOut(alreadyRevoked = false) {
    if (signingOut.current) return;
    signingOut.current = true;
    const current = session;
    const inFlight = renewal.current;
    const pending = pendingStorage.current;
    sessionGeneration.current += 1;
    renewal.current = null;
    pendingStorage.current = undefined;
    setLogoutStorageError(false);
    setRestoring(true);
    setSession(undefined);
    try {
      const active = await inFlight?.promise.catch(() => undefined) ?? pending ?? current;
      try {
        await clearSession();
      } catch {
        setLogoutStorageError(true);
      }
      if (active && !alreadyRevoked) {
        try {
          await logoutParticipant(active.accessToken);
        } catch (error) {
          if (!isExpiredSession((error as { status?: number }).status)) throw error;
          const renewed = await refreshParticipant(active.refreshToken);
          await logoutParticipant(renewed.accessToken);
        }
      }
    } catch (error) {
      if (!isRejectedSession(error)) {
        setLogoutNotice('Server sign-out could not be confirmed. Your session was removed from the app.');
      }
    } finally {
      signingOut.current = false;
      setRestoring(false);
    }
  }

  const accessToken = session?.accessToken;
  const refreshToken = session?.refreshToken;
  const authenticatedFetch = useCallback(async (path: string, init: RequestInit = {}) => {
    if (!accessToken || !refreshToken) throw new Error('Authentication is required.');
    const generation = sessionGeneration.current;
    const assertCurrentSession = () => {
      if (generation !== sessionGeneration.current) throw new Error('The session changed while the request was running.');
    };
    const send = (accessToken: string) => fetch(path, {
      ...init,
      headers: { ...init.headers, Authorization: `Bearer ${accessToken}` },
    });
    const response = await send(accessToken);
    assertCurrentSession();
    async function invalidateIfCurrent(response: Response) {
      if (response.status !== 403 && response.status !== 423 && !isExpiredSession(response.status)) return;
      const body = response.status === 403 ? await response.clone().json().catch(() => null) : null;
      if (generation !== sessionGeneration.current ||
          !isRejectedSession({ status: response.status, code: body?.error?.code })) return;
      sessionGeneration.current += 1;
      renewal.current = null;
      pendingStorage.current = undefined;
      setSession(undefined);
      await clearSession().catch(() => undefined);
    }
    if (!isExpiredSession(response.status)) {
      await invalidateIfCurrent(response);
      return response;
    }
    if (renewal.current?.token !== refreshToken) {
      const rotate = async () => {
        try {
          const renewed = await refreshParticipant(refreshToken);
          if (renewal.current?.token === refreshToken) {
            pendingStorage.current = renewed;
            await saveSession(renewed);
            pendingStorage.current = undefined;
            setSession((current) => current?.refreshToken === refreshToken ? renewed : current);
          }
          return renewed;
        } catch (error) {
          if (renewal.current?.token === refreshToken) {
            if (isRejectedSession(error)) {
              sessionGeneration.current += 1;
              renewal.current = null;
              pendingStorage.current = undefined;
              setSession((current) => current?.refreshToken === refreshToken ? undefined : current);
              await clearSession().catch(() => undefined);
            } else {
              setRecoveryRequired(true);
            }
          }
          throw error;
        }
      };
      renewal.current = { token: refreshToken, promise: rotate() };
    }
    const renewed = await renewal.current.promise;
    assertCurrentSession();
    const method = (init.method ?? 'GET').toUpperCase();
    if (method !== 'GET' && method !== 'HEAD') {
      throw new Error('Your session was refreshed. Review your changes and submit again.');
    }
    const retried = await send(renewed.accessToken);
    assertCurrentSession();
    await invalidateIfCurrent(retried);
    return retried;
  }, [accessToken, refreshToken]);

  async function changePassword(fields: Parameters<typeof changeParticipantPassword>[1]) {
    const generation = sessionGeneration.current;
    await changeParticipantPassword(authenticatedFetch, fields);
    if (generation !== sessionGeneration.current) return;
    setPasswordChanged(true);
    await signOut(true);
  }

  const syncParticipantRoles = useCallback((accountId: string, roles: ParticipantAccount['roles']) => {
    setSession((current) => {
      if (!current || current.account.accountId !== accountId ||
          current.account.roles.join(',') === roles.join(',')) return current;
      return { ...current, account: { ...current.account, roles } };
    });
  }, []);

  const syncEmailVerified = useCallback((accountId: string) => {
    setSession((current) => current?.account.accountId === accountId
      ? { ...current, account: { ...current.account, emailVerified: true } }
      : current);
  }, []);

  const syncVerificationStatus = useCallback(({ accountId, emailVerified, verificationTier }: ParticipantAccount) => {
    setSession((current) => current?.account.accountId === accountId &&
      (current.account.emailVerified !== emailVerified || current.account.verificationTier !== verificationTier)
      ? { ...current, account: { ...current.account, emailVerified, verificationTier } } : current);
  }, []);

  return (
    <AuthContext.Provider value={{ account: session?.account, restoring, recoveryRequired, logoutStorageError, logoutNotice, retrySession, signIn, signOut: () => signOut(passwordChanged), passwordChanged,
      changePassword, authenticatedFetch, syncParticipantRoles, syncEmailVerified, syncVerificationStatus }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside AuthProvider');
  return context;
}
