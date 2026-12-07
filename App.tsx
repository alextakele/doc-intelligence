import React, { useState, useEffect, lazy, Suspense } from 'react';
import { User } from './types';
import { AuthService } from './services/authService';
import {
  AUTH_KEYS, clearStoredSession, getAccessToken, getRefreshToken,
  refreshAccessToken, storeTokens, tokenLooksValid,
} from './services/session';
import Login from './views/Login';
import Register from './views/Register';
import Layout from './components/Layout';

const Dashboard = lazy(() => import('./views/Dashboard'));
const Cases = lazy(() => import('./views/Cases'));
const CaseDetail = lazy(() => import('./views/CaseDetail'));
const ReviewInbox = lazy(() => import('./views/ReviewInbox'));
const Reports = lazy(() => import('./views/Reports'));

const Spinner = () => (
  <div className="flex items-center justify-center h-64">
    <div className="w-10 h-10 border-4 border-cyan-500 border-t-transparent rounded-full animate-spin" />
  </div>
);

const Wrap = ({ children }: { children: React.ReactNode }) => (
  <Suspense fallback={<Spinner />}>{children}</Suspense>
);

interface Route {
  page: string;
  caseId?: string;
}

const LoadingFallback = () => (
  <div className="min-h-screen flex items-center justify-center" style={{ background: 'var(--navy-950)' }}>
    <div className="text-center">
      <div className="w-14 h-14 border-4 border-cyan-500 border-t-transparent rounded-full animate-spin mx-auto mb-4" />
      <p className="text-slate-400 font-medium text-sm">Loading Filewise…</p>
    </div>
  </div>
);

const App: React.FC = () => {
  const [user, setUser] = useState<User | null>(null);
  const [showRegister, setShowRegister] = useState(false);
  const [loading, setLoading] = useState(true);
  const [route, setRoute] = useState<Route>({ page: 'dashboard' });

  useEffect(() => {
    void restoreSession();
    const handleNav = (e: Event) => {
      const detail = (e as CustomEvent).detail;
      if (detail?.page) setRoute({ page: detail.page, caseId: detail.caseId });
    };
    const handleExpiry = () => clearSession();
    window.addEventListener('navigate', handleNav);
    window.addEventListener('auth:expired', handleExpiry);
    return () => {
      window.removeEventListener('navigate', handleNav);
      window.removeEventListener('auth:expired', handleExpiry);
    };
  }, []);

  const restoreSession = async () => {
    let token = getAccessToken();
    const savedUser = localStorage.getItem(AUTH_KEYS.user);

    if (savedUser) {
      if (!tokenLooksValid(token) && getRefreshToken()) {
        token = await refreshAccessToken();
      }
      if (token && tokenLooksValid(token)) {
        const verified = await AuthService.verifyCurrentUser(token);
        if (verified) {
          setUser(verified);
          persist(verified, token);
          setLoading(false);
          return;
        }
      }
    }
    clearSession();
    setLoading(false);
  };

  const persist = (userData: User, token: string, refresh?: string) => {
    localStorage.setItem(AUTH_KEYS.user, JSON.stringify(userData));
    storeTokens(token, refresh);
  };

  const clearSession = () => {
    clearStoredSession();
    setUser(null);
    setRoute({ page: 'dashboard' });
  };

  const handleLogin = (userData: User, authToken: string, refreshToken?: string) => {
    setUser(userData);
    persist(userData, authToken, refreshToken);
    setShowRegister(false);
    setRoute({ page: 'dashboard' });
  };

  const handleLogout = async () => {
    await AuthService.logout(getRefreshToken());
    clearSession();
  };

  if (loading) return <LoadingFallback />;

  if (!user) {
    return showRegister
      ? <Register onRegisterSuccess={handleLogin} onSwitchToLogin={() => setShowRegister(false)} />
      : <Login onLogin={handleLogin} onSwitchToRegister={() => setShowRegister(true)} />;
  }

  const renderContent = () => {
    switch (route.page) {
      case 'cases':
        return <Wrap><Cases user={user} /></Wrap>;
      case 'case':
        return route.caseId
          ? <Wrap><CaseDetail user={user} caseId={route.caseId} /></Wrap>
          : <Wrap><Cases user={user} /></Wrap>;
      case 'review':
        return <Wrap><ReviewInbox user={user} /></Wrap>;
      case 'reports':
        return <Wrap><Reports user={user} /></Wrap>;
      default:
        return <Wrap><Dashboard user={user} /></Wrap>;
    }
  };

  return (
    <Layout
      user={user}
      onLogout={handleLogout}
      currentPage={route.page}
      onNavigate={page => setRoute({ page })}
    >
      {renderContent()}
    </Layout>
  );
};

export default App;
