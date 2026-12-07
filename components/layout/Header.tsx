import React, { useEffect, useRef, useState } from 'react';
import { Search, Menu, Shield, ChevronDown, X } from 'lucide-react';
import { User } from '../../types';

interface HeaderProps {
  user: User;
  onMenuClick?: () => void;
  onNavigate?: (page: string) => void;
  onLogout?: () => void;
}

const Header: React.FC<HeaderProps> = ({ user, onMenuClick, onNavigate, onLogout }) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [showProfile, setShowProfile] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setShowProfile(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  const submitSearch = () => {
    const q = searchQuery.trim();
    if (!q) return;
    onNavigate?.('cases');
    window.dispatchEvent(new CustomEvent('filewise:search', { detail: { query: q } }));
  };

  return (
    <header className="niis-topbar no-print">
      <button
        onClick={onMenuClick}
        className="md:hidden w-8 h-8 flex items-center justify-center text-slate-400 hover:text-cyan-400 transition-colors"
        aria-label="Open menu"
      >
        <Menu className="w-5 h-5" />
      </button>

      <div className="niis-search flex-1 max-w-xl">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
          <input
            type="search"
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter') submitSearch(); }}
            placeholder="Find a case by reference or name…"
            className="w-full bg-white/5 border border-white/10 rounded-lg pl-9 pr-9 py-2 text-sm text-slate-200 placeholder-slate-500 outline-none focus:border-cyan-400/50"
          />
          {searchQuery && (
            <button onClick={() => setSearchQuery('')} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500" aria-label="Clear search">
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      <div className="flex items-center gap-2 ml-auto" ref={menuRef}>
        <div className="hidden md:flex secure-badge">
          <Shield className="w-3 h-3" />
          Human-reviewed
        </div>

        <div className="relative">
          <button
            onClick={() => setShowProfile(v => !v)}
            className="flex items-center gap-2 pl-1 pr-2 py-1 rounded-lg hover:bg-white/5 transition-colors"
          >
            <div className="w-7 h-7 rounded-full bg-gradient-to-br from-cyan-500 to-cyan-600 flex items-center justify-center text-white font-bold text-xs">
              {user.name.charAt(0).toUpperCase()}
            </div>
            <div className="hidden md:block text-left">
              <p className="text-xs font-semibold text-white leading-tight">{user.name}</p>
              <p className="text-[10px] text-slate-400">{user.orgName || 'Workspace'}</p>
            </div>
            <ChevronDown className="w-3 h-3 text-slate-500 hidden md:block" />
          </button>
          {showProfile && (
            <div className="absolute right-0 top-full mt-2 w-56 bg-slate-900 border border-white/10 rounded-xl shadow-2xl overflow-hidden z-50 fade-in">
              <div className="px-4 py-3 border-b border-white/5">
                <p className="text-sm font-semibold text-white">{user.name}</p>
                <p className="text-xs text-slate-400">{user.email}</p>
                <p className="text-[10px] text-cyan-300 mt-1 capitalize">
                  {user.platformRole || 'no role'}{user.canReview ? ' · can decide findings' : ''}
                </p>
              </div>
              <button
                onClick={() => { setShowProfile(false); onLogout?.(); }}
                className="w-full text-left px-4 py-2.5 text-sm text-rose-400 hover:bg-rose-500/10"
              >
                Log out
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
};

export default Header;
