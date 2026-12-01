import { createContext, type PropsWithChildren, useCallback, useContext, useEffect, useRef, useState } from 'react';

import {
  type AuthSession,
  type ParticipantAccount,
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
  retrySession(): Promise<void>;
  signIn(email: string, password: string): Promise<void>;
  signOut(): Promise<void>;
  authenticatedFetch(path: string, init?: RequestInit): Promise<Response>;
  syncParticipantRoles(accountId: string, roles: ParticipantAccount['roles']): void;
  syncEmailVerified(accountId: string): void;
};

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: PropsWithChildren) {
  const [session, setSession] = useState<AuthSession>();
  const [restoring, setRestoring] = useState(true);
  const [recoveryRequired, setRecoveryRequired] = useState(false);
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
    await saveSession(next);
    sessionGeneration.current += 1;
    renewal.current = null;
    setSession(next);
  }

  async function signOut() {
    const current = session;
    const inFlight = renewal.current;
    sessionGeneration.current += 1;
    renewal.current = null;
    pendingStorage.current = undefined;
    setRestoring(true);
    setSession(undefined);
    try {
      const active = await inFlight?.promise.catch(() => undefined) ?? current;
      await clearSession();
      if (active) {
        try {
          await logoutParticipant(active.accessToken);
        } catch (error) {
          if (!isRejectedSession(error) || !isExpiredSession((error as { status?: number }).status)) return;
          const renewed = await refreshParticipant(active.refreshToken);
          await logoutParticipant(renewed.accessToken);
        }
      }
    } catch {
      // Local sign-out still completes if the server cannot be reached.
    } finally {
      setRestoring(false);
    }
  }

  const accessToken = session?.accessToken;
  const refreshToken = session?.refreshToken;
  const authenticatedFetch = useCallback(async (path: string, init: RequestInit = {}) => {
    if (!accessToken || !refreshToken) throw new Error('Authentication is required.');
    const generation = sessionGeneration.current;
    const send = (accessToken: string) => fetch(path, {
      ...init,
      headers: { ...init.headers, Authorization: `Bearer ${accessToken}` },
    });
    const response = await send(accessToken);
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
    if (generation !== sessionGeneration.current) return response;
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
    if (generation !== sessionGeneration.current) return response;
    const retried = await send(renewed.accessToken);
    await invalidateIfCurrent(retried);
    return retried;
  }, [accessToken, refreshToken]);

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

  return (
    <AuthContext.Provider value={{ account: session?.account, restoring, recoveryRequired, retrySession, signIn, signOut, authenticatedFetch, syncParticipantRoles, syncEmailVerified }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside AuthProvider');
  return context;
}
