import React, { useState, useEffect, lazy, Suspense } from 'react';
import { User } from './types';
import { AuthService } from './services/authService';
import { AUTH_KEYS } from './services/workspaceStore';
import Login from './views/Login';
import Register from './views/Register';
import Layout from './components/Layout';
import ReviewAssistant from './components/ReviewAssistant';

const Dashboard = lazy(() => import('./views/Dashboard'));
const Documents = lazy(() => import('./views/Documents'));
const ReviewInbox = lazy(() => import('./views/ReviewInbox'));
const VerificationPage = lazy(() => import('./views/VerificationPage'));
const Reports = lazy(() => import('./views/Reports'));

const Spinner = () => (
  <div className="flex items-center justify-center h-64">
    <div className="w-10 h-10 border-4 border-cyan-500 border-t-transparent rounded-full animate-spin" />
  </div>
);

const Wrap = ({ children }: { children: React.ReactNode }) => (
  <Suspense fallback={<Spinner />}>{children}</Suspense>
);

const PAGES: Record<string, (props: { user: User }) => React.ReactNode> = {
  dashboard: ({ user }) => <Wrap><Dashboard user={user} /></Wrap>,
  documents: ({ user }) => <Wrap><Documents user={user} /></Wrap>,
  review: ({ user }) => <Wrap><ReviewInbox user={user} /></Wrap>,
  verification: ({ user }) => <Wrap><VerificationPage user={user} /></Wrap>,
  reports: ({ user }) => <Wrap><Reports user={user} /></Wrap>,
};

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
  const [currentPage, setCurrentPage] = useState<string>('dashboard');

  useEffect(() => {
    restoreSession();
    const handleNav = (e: any) => {
      if (e.detail?.page) setCurrentPage(e.detail.page);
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
    const token = localStorage.getItem(AUTH_KEYS.token);
    const refreshToken = localStorage.getItem(AUTH_KEYS.refresh);
    const savedUser = localStorage.getItem(AUTH_KEYS.user);

    if (token && savedUser) {
      if (AuthService.verifyToken(token)) {
        setUser(JSON.parse(savedUser));
        setLoading(false);
        return;
      }
      if (refreshToken) {
        const refreshed = await AuthService.refreshToken(refreshToken);
        if (refreshed) {
          const verified = await AuthService.verifyCurrentUser(refreshed.accessToken);
          if (verified) {
            setUser(verified);
            persist(verified, refreshed.accessToken, refreshed.refreshToken);
            setLoading(false);
            return;
          }
        }
      }
    }
    clearSession();
    setLoading(false);
  };

  const persist = (userData: User, token: string, refresh?: string) => {
    localStorage.setItem(AUTH_KEYS.user, JSON.stringify(userData));
    localStorage.setItem(AUTH_KEYS.token, token);
    if (refresh) localStorage.setItem(AUTH_KEYS.refresh, refresh);
  };

  const clearSession = () => {
    localStorage.removeItem(AUTH_KEYS.token);
    localStorage.removeItem(AUTH_KEYS.refresh);
    localStorage.removeItem(AUTH_KEYS.user);
    setUser(null);
  };

  const handleLogin = (userData: User, authToken: string, refreshToken?: string) => {
    setUser(userData);
    persist(userData, authToken, refreshToken);
    setShowRegister(false);
    setCurrentPage('dashboard');
  };

  const handleLogout = async () => {
    const token = localStorage.getItem(AUTH_KEYS.token);
    if (token) await AuthService.logout(token);
    clearSession();
  };

  if (loading) return <LoadingFallback />;

  if (!user) {
    return showRegister
      ? <Register onRegisterSuccess={handleLogin} onSwitchToLogin={() => setShowRegister(false)} />
      : <Login onLogin={handleLogin} onSwitchToRegister={() => setShowRegister(true)} />;
  }

  const renderContent = () => {
    const renderer = PAGES[currentPage] || PAGES.dashboard;
    return renderer({ user }) as React.ReactElement;
  };

  return (
    <Layout user={user} onLogout={handleLogout} currentPage={currentPage} onNavigate={setCurrentPage}>
      {renderContent()}
      <ReviewAssistant user={user} />
    </Layout>
  );
};

export default App;
