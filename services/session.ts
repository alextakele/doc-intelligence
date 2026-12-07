/**
 * Browser session storage and token refresh.
 *
 * The only place that reads or writes the stored tokens. Kept dependency-free
 * so both the auth service and the platform API client can use it without a
 * circular import.
 */

export const AUTH_KEYS = {
  token: 'filewise_token',
  refresh: 'filewise_refresh_token',
  user: 'filewise_user',
} as const;

/** Express service: authentication only. */
export const AUTH_API_URL: string =
  import.meta.env.VITE_API_BASE_URL || 'http://localhost:3000/api/v1';

/** FastAPI review platform: cases, documents, findings, reports. */
export const PLATFORM_API_URL: string =
  import.meta.env.VITE_PLATFORM_API_URL || 'http://localhost:8000/api/v1';

export function getAccessToken(): string | null {
  return localStorage.getItem(AUTH_KEYS.token);
}

export function getRefreshToken(): string | null {
  return localStorage.getItem(AUTH_KEYS.refresh);
}

export function storeTokens(accessToken: string, refreshToken?: string | null): void {
  localStorage.setItem(AUTH_KEYS.token, accessToken);
  if (refreshToken) localStorage.setItem(AUTH_KEYS.refresh, refreshToken);
}

export function clearStoredSession(): void {
  localStorage.removeItem(AUTH_KEYS.token);
  localStorage.removeItem(AUTH_KEYS.refresh);
  localStorage.removeItem(AUTH_KEYS.user);
}

/** True when a JWT's `exp` claim is still in the future. Signature is not checked here; the servers do that. */
export function tokenLooksValid(token: string | null): boolean {
  if (!token) return false;
  try {
    const payload = JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
    return typeof payload.exp === 'number' && Date.now() < payload.exp * 1000;
  } catch {
    return false;
  }
}

let refreshInFlight: Promise<string | null> | null = null;

/**
 * Exchange the stored refresh token for a new access token. Concurrent
 * callers share one request so a burst of 401s produces one refresh.
 */
export function refreshAccessToken(): Promise<string | null> {
  if (refreshInFlight) return refreshInFlight;
  refreshInFlight = (async () => {
    const refresh = getRefreshToken();
    if (!refresh) return null;
    try {
      const response = await fetch(`${AUTH_API_URL}/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refresh_token: refresh }),
      });
      if (!response.ok) return null;
      const data = await response.json();
      const token: string | undefined = data?.data?.access_token;
      if (!token) return null;
      storeTokens(token, data?.data?.refresh_token);
      return token;
    } catch {
      return null;
    } finally {
      refreshInFlight = null;
    }
  })();
  return refreshInFlight;
}

/** Tell the app shell the session is gone so it returns to the login screen. */
export function announceSessionExpired(): void {
  window.dispatchEvent(new CustomEvent('auth:expired'));
}
