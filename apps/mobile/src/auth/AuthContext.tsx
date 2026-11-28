import * as SecureStore from 'expo-secure-store';
import { router, useSegments } from 'expo-router';
import { createContext, type PropsWithChildren, useCallback, useContext, useEffect, useRef, useState } from 'react';

import {
  type AuthSession,
  type ParticipantAccount,
  getParticipant,
  loginParticipant,
  logoutParticipant,
  refreshParticipant,
} from '../services/authApi';

const SESSION_KEY = 'vault_ventures.participant_session.v1';

type AuthContextValue = {
  account?: ParticipantAccount;
  restoring: boolean;
  signIn(email: string, password: string): Promise<void>;
  signOut(): Promise<void>;
  authenticatedFetch(path: string, init?: RequestInit): Promise<Response>;
  syncParticipantRoles(accountId: string, roles: ParticipantAccount['roles']): void;
};

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

async function saveSession(session: AuthSession) {
  await SecureStore.setItemAsync(SESSION_KEY, JSON.stringify(session));
}

async function clearSession() {
  await SecureStore.deleteItemAsync(SESSION_KEY);
}

export function AuthProvider({ children }: PropsWithChildren) {
  const [session, setSession] = useState<AuthSession>();
  const [restoring, setRestoring] = useState(true);
  const renewal = useRef<{ token: string; promise: Promise<AuthSession> } | null>(null);
  const segments = useSegments();

  useEffect(() => {
    void (async () => {
      try {
        const stored = await SecureStore.getItemAsync(SESSION_KEY);
        if (!stored) return;
        const candidate = JSON.parse(stored) as AuthSession;
        try {
          const account = await getParticipant(candidate.accessToken);
          setSession({ ...candidate, account });
        } catch {
          const renewed = await refreshParticipant(candidate.refreshToken);
          await saveSession(renewed);
          setSession(renewed);
        }
      } catch {
        await clearSession();
      } finally {
        setRestoring(false);
      }
    })();
  }, []);

  useEffect(() => {
    if (restoring) return;
    const currentRoute = segments[0];
    const protectedRoutes = new Set(['home', 'profile', 'edit-profile']);
    const isProtectedRoute = protectedRoutes.has(currentRoute);
    if (session && !isProtectedRoute) router.replace('/home');
    if (!session && isProtectedRoute) router.replace('/login');
  }, [restoring, segments, session]);

  async function signIn(email: string, password: string) {
    const next = await loginParticipant(email, password);
    await saveSession(next);
    renewal.current = null;
    setSession(next);
  }

  async function signOut() {
    const current = session;
    try {
      if (current) {
        try {
          await logoutParticipant(current.accessToken);
        } catch {
          // An expired access token cannot identify the current server session.
          // Rotate once, then revoke the newly current member of the same family.
          const renewed = await refreshParticipant(current.refreshToken);
          await logoutParticipant(renewed.accessToken);
        }
      }
    } finally {
      renewal.current = null;
      await clearSession();
      setSession(undefined);
    }
  }

  const accessToken = session?.accessToken;
  const refreshToken = session?.refreshToken;
  const authenticatedFetch = useCallback(async (path: string, init: RequestInit = {}) => {
    if (!accessToken || !refreshToken) throw new Error('Authentication is required.');
    const send = (accessToken: string) => fetch(path, {
      ...init,
      headers: { ...init.headers, Authorization: `Bearer ${accessToken}` },
    });
    const response = await send(accessToken);
    if (response.status !== 401) return response;
    if (renewal.current?.token !== refreshToken) {
      const rotate = async () => {
        try {
          const renewed = await refreshParticipant(refreshToken);
          if (renewal.current?.token === refreshToken) {
            await saveSession(renewed);
            setSession((current) => current?.refreshToken === refreshToken ? renewed : current);
          }
          return renewed;
        } catch (error) {
          if (renewal.current?.token === refreshToken) {
            await clearSession();
            setSession((current) => current?.refreshToken === refreshToken ? undefined : current);
          }
          throw error;
        }
      };
      renewal.current = { token: refreshToken, promise: rotate() };
    }
    const renewed = await renewal.current.promise;
    return send(renewed.accessToken);
  }, [accessToken, refreshToken]);

  const syncParticipantRoles = useCallback((accountId: string, roles: ParticipantAccount['roles']) => {
    setSession((current) => {
      if (!current || current.account.accountId !== accountId ||
          current.account.roles.join(',') === roles.join(',')) return current;
      return { ...current, account: { ...current.account, roles } };
    });
  }, []);

  return (
    <AuthContext.Provider value={{ account: session?.account, restoring, signIn, signOut, authenticatedFetch, syncParticipantRoles }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside AuthProvider');
  return context;
}
