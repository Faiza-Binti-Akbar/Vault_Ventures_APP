import * as SecureStore from 'expo-secure-store';
import type { AuthSession } from '../services/authApi';

const SESSION_KEY = 'vault_ventures.participant_session.v1';

export const loadSession = () => SecureStore.getItemAsync(SESSION_KEY);
export const saveSession = (session: AuthSession) =>
  SecureStore.setItemAsync(SESSION_KEY, JSON.stringify(session));
export const clearSession = () => SecureStore.deleteItemAsync(SESSION_KEY);
