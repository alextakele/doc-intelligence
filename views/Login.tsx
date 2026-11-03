import React, { useState } from 'react';
import { validateEmail, required } from '../utils/validation';
import { User } from '../types';
import { ScanSearch, Mail, Lock, Eye, EyeOff, AlertCircle, Sparkles } from 'lucide-react';
import { AuthService, DEMO_LOGIN, LoginCredentials } from '../services/authService';

interface LoginProps {
  onLogin: (user: User, token: string, refreshToken?: string) => void;
  onSwitchToRegister?: () => void;
}

const Login: React.FC<LoginProps> = ({ onLogin, onSwitchToRegister }) => {
  const [email, setEmail] = useState(DEMO_LOGIN.email);
  const [password, setPassword] = useState(DEMO_LOGIN.password);
  const [showPw, setShowPw] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState<{ email?: string; password?: string }>({});

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    const fe = {
      email: validateEmail(email) ?? undefined,
      password: required('Password')(password) ?? undefined,
    };
    setFieldErrors(fe);
    if (fe.email || fe.password) return;

    setLoading(true);
    setError('');
    const result = await AuthService.login({ email, password } as LoginCredentials);
    if (result.success && result.user && result.token) {
      onLogin(result.user, result.token, result.refreshToken);
    } else {
      setError(result.error || 'Sign-in failed.');
    }
    setLoading(false);
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-4" style={{ background: 'var(--navy-950)' }}>
      <div className="absolute inset-0 overflow-hidden pointer-events-none">
        <div className="absolute top-1/4 left-1/2 -translate-x-1/2 w-96 h-96 bg-cyan-500/10 rounded-full blur-3xl" />
      </div>

      <div className="w-full max-w-md relative">
        <div className="text-center mb-8">
          <div className="inline-flex items-center justify-center w-16 h-16 rounded-2xl mb-4 shadow-xl" style={{ background: 'linear-gradient(135deg, #22d3ee, #0891b2)' }}>
            <ScanSearch className="w-8 h-8 text-white" />
          </div>
          <h1 className="text-3xl font-black text-white tracking-tight">Filewise</h1>
          <p className="text-cyan-300/80 text-sm mt-1">AI document review for startups</p>
        </div>

        <form onSubmit={handleLogin} className="bg-white/5 border border-white/10 rounded-2xl p-6 backdrop-blur-md space-y-4">
          {error && (
            <div className="flex gap-2 text-sm text-rose-200 bg-rose-500/10 border border-rose-500/20 rounded-xl px-3 py-2">
              <AlertCircle className="w-4 h-4 mt-0.5 flex-shrink-0" /> {error}
            </div>
          )}

          <label className="block">
            <span className="text-xs font-semibold text-slate-300">Work email</span>
            <div className="relative mt-1">
              <Mail className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="email"
                value={email}
                onChange={e => setEmail(e.target.value)}
                className="w-full bg-white/5 border border-white/10 rounded-xl pl-9 pr-3 py-2.5 text-sm text-white outline-none focus:border-cyan-400/50"
                placeholder="you@startup.com"
              />
            </div>
            {fieldErrors.email && <p className="text-xs text-rose-300 mt-1">{fieldErrors.email}</p>}
          </label>

          <label className="block">
            <span className="text-xs font-semibold text-slate-300">Password</span>
            <div className="relative mt-1">
              <Lock className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type={showPw ? 'text' : 'password'}
                value={password}
                onChange={e => setPassword(e.target.value)}
                className="w-full bg-white/5 border border-white/10 rounded-xl pl-9 pr-10 py-2.5 text-sm text-white outline-none focus:border-cyan-400/50"
              />
              <button type="button" onClick={() => setShowPw(v => !v)} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500">
                {showPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
            {fieldErrors.password && <p className="text-xs text-rose-300 mt-1">{fieldErrors.password}</p>}
          </label>

          <button type="submit" disabled={loading} className="btn-primary w-full py-2.5 disabled:opacity-60">
            {loading ? 'Signing in…' : 'Enter workspace'}
          </button>

          <button
            type="button"
            onClick={() => { setEmail(DEMO_LOGIN.email); setPassword(DEMO_LOGIN.password); }}
            className="w-full text-xs text-cyan-300 hover:text-cyan-200 flex items-center justify-center gap-1"
          >
            <Sparkles className="w-3.5 h-3.5" /> Use founder demo · {DEMO_LOGIN.email}
          </button>
        </form>

        <p className="text-center text-sm text-slate-400 mt-5">
          New team?{' '}
          <button onClick={onSwitchToRegister} className="text-cyan-300 font-semibold hover:text-cyan-200">
            Create a workspace
          </button>
        </p>
      </div>
    </div>
  );
};

export default Login;
