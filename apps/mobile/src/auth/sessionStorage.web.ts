import type { AuthSession } from '../services/authApi';

// The development web preview has no approved persistent credential store.
// Restrict credentials to this page's memory and require login after a reload.
let stored: string | null = null;

export async function loadSession() {
  return stored;
}

export async function saveSession(session: AuthSession) {
  stored = JSON.stringify(session);
}

export async function clearSession() {
  stored = null;
}
