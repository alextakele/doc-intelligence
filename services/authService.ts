import { User, UserRole } from '../types';
import { AUTH_KEYS } from './workspaceStore';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:3000/api/v1';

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

interface LocalAccount {
  id: string;
  email: string;
  name: string;
  orgName: string;
  role: UserRole;
  passwordHash: string;
  salt: string;
  createdAt: string;
}

const DEMO_EMAIL = 'founder@filewise.ai';
const DEMO_PASSWORD = 'Filewise123!';

async function sha256(input: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
  return Array.from(new Uint8Array(buf))
    .map(b => b.toString(16).padStart(2, '0'))
    .join('');
}

function randomId(): string {
  return `usr_${crypto.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`}`;
}

function makeToken(user: User): string {
  const header = btoa(JSON.stringify({ alg: 'none', typ: 'JWT' }));
  const payload = btoa(
    JSON.stringify({
      sub: user.id,
      email: user.email,
      role: user.role,
      exp: Math.floor(Date.now() / 1000) + 7 * 24 * 60 * 60,
    })
  );
  return `${header}.${payload}.filewise`;
}

function loadAccounts(): LocalAccount[] {
  try {
    return JSON.parse(localStorage.getItem(AUTH_KEYS.accounts) || '[]');
  } catch {
    return [];
  }
}

function saveAccounts(accounts: LocalAccount[]): void {
  localStorage.setItem(AUTH_KEYS.accounts, JSON.stringify(accounts));
}

async function ensureDemoAccount(): Promise<void> {
  const accounts = loadAccounts();
  if (accounts.some(a => a.email === DEMO_EMAIL)) return;
  const salt = randomId();
  accounts.push({
    id: 'usr_demo_founder',
    email: DEMO_EMAIL,
    name: 'Alex Founder',
    orgName: 'Northstar Labs',
    role: UserRole.ADMIN,
    salt,
    passwordHash: await sha256(`${salt}:${DEMO_PASSWORD}`),
    createdAt: new Date().toISOString(),
  });
  saveAccounts(accounts);
}

function toUser(account: LocalAccount): User {
  return {
    id: account.id,
    email: account.email,
    name: account.name,
    role: account.role,
    orgName: account.orgName,
    createdAt: account.createdAt,
  };
}

function mapBackendUser(data: any): User {
  let userName = data.data.user.full_name;
  if (!userName && data.data.profile) {
    userName = `${data.data.profile.first_name || ''} ${data.data.profile.last_name || ''}`.trim();
  }
  const roleRaw = String(data.data.user.role || 'member').toLowerCase();
  const role =
    roleRaw === 'admin' ? UserRole.ADMIN : UserRole.MEMBER;
  return {
    id: data.data.user.id,
    name: userName || data.data.user.email,
    email: data.data.user.email,
    role,
    phone: data.data.profile?.phone_number || '',
    orgName: data.data.profile?.org_name || data.data.user.org_name,
  };
}

export class AuthService {
  static async login(credentials: LoginCredentials): Promise<AuthResult> {
    try {
      const response = await fetch(`${API_BASE_URL}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(credentials),
      });
      const data = await response.json();
      if (response.ok && data.success) {
        return {
          success: true,
          user: mapBackendUser(data),
          token: data.data.access_token,
          refreshToken: data.data.refresh_token,
        };
      }
    } catch {
      // Workspace runs locally if the API is down.
    }
    return this.localLogin(credentials);
  }

  static async register(registerData: RegisterData): Promise<AuthResult> {
    try {
      const response = await fetch(`${API_BASE_URL}/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: registerData.email,
          password: registerData.password,
          first_name: registerData.first_name,
          last_name: registerData.last_name,
          org_name: registerData.orgName,
          role: UserRole.MEMBER,
        }),
      });
      const data = await response.json();
      if (response.ok && data.success) {
        return {
          success: true,
          user: mapBackendUser(data),
          token: data.data.access_token,
          refreshToken: data.data.refresh_token,
        };
      }
      if (response.ok === false && response.status < 500 && data.error) {
        // Fall through to local so the product works without the old API schema.
      }
    } catch {
      // local path
    }
    return this.localRegister(registerData);
  }

  static async localLogin(credentials: LoginCredentials): Promise<AuthResult> {
    await ensureDemoAccount();
    const accounts = loadAccounts();
    const account = accounts.find(a => a.email.toLowerCase() === credentials.email.trim().toLowerCase());
    if (!account) return { success: false, error: 'No workspace found for that email.' };
    const hash = await sha256(`${account.salt}:${credentials.password}`);
    if (hash !== account.passwordHash) return { success: false, error: 'Incorrect password.' };
    const user = toUser(account);
    const token = makeToken(user);
    return { success: true, user, token, refreshToken: token };
  }

  static async localRegister(data: RegisterData): Promise<AuthResult> {
    await ensureDemoAccount();
    const email = data.email.trim().toLowerCase();
    const accounts = loadAccounts();
    if (accounts.some(a => a.email === email)) {
      return { success: false, error: 'An account with this email already exists.' };
    }
    const salt = randomId();
    const account: LocalAccount = {
      id: randomId(),
      email,
      name: `${data.first_name} ${data.last_name}`.trim(),
      orgName: data.orgName?.trim() || `${data.first_name}'s startup`,
      role: UserRole.ADMIN,
      salt,
      passwordHash: await sha256(`${salt}:${data.password}`),
      createdAt: new Date().toISOString(),
    };
    accounts.push(account);
    saveAccounts(accounts);
    const user = toUser(account);
    const token = makeToken(user);
    return { success: true, user, token, refreshToken: token };
  }

  static async verifyCurrentUser(token: string): Promise<User | null> {
    try {
      const response = await fetch(`${API_BASE_URL}/auth/me`, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
      });
      if (response.ok) {
        const data = await response.json();
        if (data.success) return mapBackendUser(data);
      }
    } catch {
      // local
    }
    const saved = localStorage.getItem(AUTH_KEYS.user);
    if (!saved || !this.verifyToken(token)) return null;
    try {
      return JSON.parse(saved) as User;
    } catch {
      return null;
    }
  }

  static async refreshToken(refreshToken: string): Promise<{ accessToken: string; refreshToken: string } | null> {
    try {
      const response = await fetch(`${API_BASE_URL}/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refresh_token: refreshToken }),
      });
      if (response.ok) {
        const data = await response.json();
        if (data.success) {
          return { accessToken: data.data.access_token, refreshToken: data.data.refresh_token };
        }
      }
    } catch {
      // local
    }
    if (this.verifyToken(refreshToken)) {
      return { accessToken: refreshToken, refreshToken };
    }
    return null;
  }

  static async logout(token: string): Promise<void> {
    try {
      await fetch(`${API_BASE_URL}/auth/logout`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      });
    } catch {
      // local session only
    }
  }

  static verifyToken(token: string): boolean {
    if (!token) return false;
    try {
      const payload = JSON.parse(atob(token.split('.')[1]));
      return Date.now() < payload.exp * 1000;
    } catch {
      return false;
    }
  }
}

export const DEMO_LOGIN = { email: DEMO_EMAIL, password: DEMO_PASSWORD };
