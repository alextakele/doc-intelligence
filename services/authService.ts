/**
 * Authentication against the Express service, plus the tenant identity the
 * review platform resolves for the same token.
 *
 * There is no offline or demo fallback. If the sign-in service cannot be
 * reached the user is told so; a fabricated local session would only fail
 * on the first platform call anyway.
 */

import { User, UserRole } from '../types';
import { platformApi } from './platformApi';
import { AUTH_API_URL, storeTokens, tokenLooksValid } from './session';

export interface LoginCredentials {
  email: string;
  password: string;
}

export interface RegisterData {
  email: string;
  password: string;
  first_name: string;
  last_name: string;
  orgName?: string;
}

export interface AuthResult {
  success: boolean;
  user?: User;
  token?: string;
  refreshToken?: string;
  error?: string;
}

const UNREACHABLE = 'The sign-in service could not be reached. Check that the backend is running.';

interface BackendAuthData {
  user: { id: string; email: string; role?: string; full_name?: string };
  profile?: { first_name?: string; last_name?: string; phone_number?: string } | null;
  organization?: { id: string; name: string; role: string } | null;
  access_token?: string;
  refresh_token?: string;
}

function mapBackendUser(data: BackendAuthData): User {
  const profileName = `${data.profile?.first_name || ''} ${data.profile?.last_name || ''}`.trim();
  const name = data.user.full_name || profileName || data.user.email;
  const orgRole = data.organization?.role;
  return {
    id: data.user.id,
    name,
    email: data.user.email,
    role: orgRole === 'admin' ? UserRole.ADMIN : UserRole.MEMBER,
    phone: data.profile?.phone_number || '',
    orgName: data.organization?.name,
    organizationId: data.organization?.id,
  };
}

/**
 * Ask the review platform who this token is. Adds the organisation-scoped
 * role and review permission. A platform outage does not block sign-in;
 * the views report it when they try to load data.
 */
async function attachPlatformIdentity(user: User): Promise<User> {
  try {
    const me = await platformApi.me();
    return {
      ...user,
      organizationId: me.organization_id,
      platformRole: me.role,
      canReview: me.can_review,
    };
  } catch {
    return { ...user, canReview: false };
  }
}

async function postJson(path: string, body: unknown): Promise<{ ok: boolean; status: number; data: any }> {
  const response = await fetch(`${AUTH_API_URL}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  let data: any = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }
  return { ok: response.ok, status: response.status, data };
}

function backendErrorMessage(data: any, fallback: string): string {
  if (!data) return fallback;
  if (typeof data.error === 'string') return data.error;
  if (Array.isArray(data.errors)) return data.errors.join('; ');
  return fallback;
}

export class AuthService {
  static async login(credentials: LoginCredentials): Promise<AuthResult> {
    let result;
    try {
      result = await postJson('/auth/login', {
        email: credentials.email.trim().toLowerCase(),
        password: credentials.password,
      });
    } catch {
      return { success: false, error: UNREACHABLE };
    }
    if (!result.ok || !result.data?.success) {
      return { success: false, error: backendErrorMessage(result.data, 'Sign-in failed.') };
    }
    const payload: BackendAuthData = result.data.data;
    // Tokens must be stored before the platform identity call can use them.
    const token = payload.access_token!;
    const refreshToken = payload.refresh_token;
    storeTokens(token, refreshToken);
    const user = await attachPlatformIdentity(mapBackendUser(payload));
    return { success: true, user, token, refreshToken };
  }

  static async register(registerData: RegisterData): Promise<AuthResult> {
    let result;
    try {
      result = await postJson('/auth/register', {
        email: registerData.email.trim().toLowerCase(),
        password: registerData.password,
        first_name: registerData.first_name,
        last_name: registerData.last_name,
        org_name: registerData.orgName,
      });
    } catch {
      return { success: false, error: UNREACHABLE };
    }
    if (!result.ok || !result.data?.success) {
      return { success: false, error: backendErrorMessage(result.data, 'Could not create the workspace.') };
    }
    const payload: BackendAuthData = result.data.data;
    const token = payload.access_token!;
    const refreshToken = payload.refresh_token;
    storeTokens(token, refreshToken);
    const user = await attachPlatformIdentity(mapBackendUser(payload));
    return { success: true, user, token, refreshToken };
  }

  /** Re-validate a stored token with both services; null means sign in again. */
  static async verifyCurrentUser(token: string): Promise<User | null> {
    try {
      const response = await fetch(`${AUTH_API_URL}/auth/me`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!response.ok) return null;
      const data = await response.json();
      if (!data?.success) return null;
      return attachPlatformIdentity(mapBackendUser(data.data));
    } catch {
      return null;
    }
  }

  static async logout(refreshToken: string | null): Promise<void> {
    try {
      await postJson('/auth/logout', { refresh_token: refreshToken });
    } catch {
      // The local session is cleared regardless.
    }
  }

  static verifyToken(token: string): boolean {
    return tokenLooksValid(token);
  }
}
