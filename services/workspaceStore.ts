import { Notification, PackReview, User, VerificationSession, Workspace, DocPack } from '../types';

// Legacy browser-only workspace. Used solely by the biometric verification
// flow, which is retained but not routed (owner decision D2). The product's
// review data lives on the server; see services/platformApi.ts.
import { AUTH_KEYS } from './session';

const workspaceKey = (userId: string) => `filewise_workspace_${userId}`;
export { AUTH_KEYS };

export function emptyWorkspace(user: User): Workspace {
  return {
    userId: user.id,
    orgName: user.orgName || 'My workspace',
    documents: [],
    notifications: [],
    packReviews: {
      kyc: undefined,
      legal: undefined,
      finance: undefined,
      people: undefined,
      general: undefined,
    },
    updatedAt: new Date().toISOString(),
  };
}

export function loadWorkspace(user: User): Workspace {
  try {
    const raw = localStorage.getItem(workspaceKey(user.id));
    if (!raw) {
      const ws = emptyWorkspace(user);
      saveWorkspace(ws);
      return ws;
    }
    const parsed = JSON.parse(raw) as Workspace;
    parsed.documents = parsed.documents || [];
    parsed.notifications = parsed.notifications || [];
    parsed.packReviews = parsed.packReviews || emptyWorkspace(user).packReviews;
    return parsed;
  } catch {
    return emptyWorkspace(user);
  }
}

export function saveWorkspace(ws: Workspace): void {
  ws.updatedAt = new Date().toISOString();
  localStorage.setItem(workspaceKey(ws.userId), JSON.stringify(ws));
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('filewise:workspace'));
  }
}

export function currentUser(): User | null {
  const raw = localStorage.getItem(AUTH_KEYS.user);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as User;
  } catch {
    return null;
  }
}

export function pushNotification(
  ws: Workspace,
  n: Omit<Notification, 'id' | 'date' | 'read'>
): void {
  ws.notifications.unshift({
    ...n,
    id: `n-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    date: new Date().toISOString(),
    read: false,
  });
  ws.notifications = ws.notifications.slice(0, 40);
}

export function setPackReview(ws: Workspace, pack: DocPack, review: PackReview): void {
  ws.packReviews[pack] = review;
}

export function setVerification(ws: Workspace, session: VerificationSession): void {
  ws.verification = session;
}
