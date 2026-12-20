/**
 * Central place for API authentication state.
 *
 * Real mode does NOT use this token store: the backend's bearer token is kept
 * by the Next.js auth proxy in an httpOnly cookie
 * (src/lib/server/backend-auth.ts), and the data proxy (src/app/api/v1)
 * attaches it on the server, so scripts never see it. The data proxy ignores
 * any Authorization header the browser sends. This module still carries the
 * client's 401/403 session events.
 *
 * A token set here (tests, or a future non-cookie mode) is kept in memory
 * only: never in localStorage or sessionStorage, where any script on the page
 * could read it. Nothing is ever hardcoded and no token is stored in Redux or
 * environment variables.
 */

/** Key an earlier version used in sessionStorage; removed if still there. */
const LEGACY_STORAGE_KEY = "ebudget.auth.token";

export type AuthEvent = "unauthorized" | "forbidden" | "token-changed";
type Listener = (event: AuthEvent) => void;

let token: string | null = null;
let loaded = false;
const listeners = new Set<Listener>();

function dropLegacyStorage() {
  try {
    if (typeof window !== "undefined") window.sessionStorage.removeItem(LEGACY_STORAGE_KEY);
  } catch {
    // storage unavailable (privacy mode): nothing to remove
  }
}

export function getAuthToken(): string | null {
  if (!loaded) {
    dropLegacyStorage();
    loaded = true;
  }
  return token;
}

export function setAuthToken(next: string | null) {
  token = next;
  loaded = true;
  emitAuthEvent("token-changed");
}

export const clearAuthToken = () => setAuthToken(null);

/** Subscribe to session events raised by the API client (401/403). */
export function onAuthEvent(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function emitAuthEvent(event: AuthEvent) {
  listeners.forEach((l) => l(event));
}
