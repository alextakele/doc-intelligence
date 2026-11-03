import React, { useEffect, useState } from 'react';
import { User } from '../../types';
import { documentReviewService } from '../../services/documentReviewService';
import {
  LayoutDashboard, FolderOpen, FileCheck, UserCheck, LogOut,
  ChevronLeft, ChevronRight, BarChart3, Bot, ScanSearch, LucideIcon
} from 'lucide-react';

interface NavItem {
  id: string;
  label: string;
  icon: LucideIcon;
  badge?: number;
  section?: string;
}

interface SidebarProps {
  user: User;
  onLogout: () => void;
  activeItem?: string;
  onNavigate?: (itemId: string) => void;
}

const NAV: NavItem[] = [
  { id: 'dashboard', label: 'Overview', icon: LayoutDashboard, section: 'Workspace' },
  { id: 'documents', label: 'Documents', icon: FolderOpen },
  { id: 'review', label: 'AI review', icon: FileCheck },
  { id: 'verification', label: 'Face verify', icon: UserCheck, section: 'Identity' },
  { id: 'reports', label: 'Export', icon: BarChart3 },
];

const Sidebar: React.FC<SidebarProps> = ({ user, onLogout, activeItem = 'dashboard', onNavigate }) => {
  const [collapsed, setCollapsed] = useState(false);
  const [pending, setPending] = useState(0);

  useEffect(() => {
    const refresh = () => {
      try {
        setPending(documentReviewService.getStats(user).pending);
      } catch {
        setPending(0);
      }
    };
    refresh();
    window.addEventListener('filewise:workspace', refresh);
    return () => window.removeEventListener('filewise:workspace', refresh);
  }, [user]);

  const items = NAV.map(item =>
    item.id === 'review' && pending > 0 ? { ...item, badge: pending } : item
  );

  const grouped = items.reduce<{ section: string; items: NavItem[] }[]>((acc, item) => {
    if (item.section) acc.push({ section: item.section, items: [item] });
    else if (acc.length) acc[acc.length - 1].items.push(item);
    else acc.push({ section: '', items: [item] });
    return acc;
  }, []);

  return (
    <aside
      className="niis-sidebar flex-shrink-0 relative flex flex-col"
      style={{ width: collapsed ? 68 : 260, transition: 'width 0.3s cubic-bezier(0.4,0,0.2,1)' }}
    >
      <div className={`flex items-center gap-3 px-4 py-5 border-b border-white/5 flex-shrink-0 ${collapsed ? 'justify-center' : ''}`}>
        <div className="w-9 h-9 bg-gradient-to-br from-cyan-400 to-cyan-600 rounded-xl flex items-center justify-center flex-shrink-0 shadow-lg">
          <ScanSearch className="w-5 h-5 text-white" />
        </div>
        {!collapsed && (
          <div className="min-w-0">
            <div className="font-bold text-white text-sm leading-tight">Filewise</div>
            <div className="text-[10px] text-cyan-400/80 font-medium tracking-wider uppercase">Document AI</div>
          </div>
        )}
      </div>

      <button
        onClick={() => setCollapsed(c => !c)}
        className="absolute -right-3 top-16 w-6 h-6 bg-slate-800 border border-white/10 rounded-full flex items-center justify-center text-slate-400 hover:text-cyan-400 hover:border-cyan-400/40 transition-all z-10 shadow-md"
        title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
      >
        {collapsed ? <ChevronRight className="w-3 h-3" /> : <ChevronLeft className="w-3 h-3" />}
      </button>

      {!collapsed && (
        <div className="px-4 py-2 flex-shrink-0">
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-bold border bg-cyan-500/20 text-cyan-300 border-cyan-500/30 uppercase tracking-wider">
            <span className="w-1.5 h-1.5 rounded-full bg-current" />
            {user.orgName || 'Workspace'}
          </span>
        </div>
      )}

      <nav className="flex-1 px-3 py-3 overflow-y-auto niis-scroll space-y-0.5">
        {grouped.map(({ section, items: groupItems }) => (
          <div key={section} className="mb-3">
            {section && !collapsed && (
              <div className="px-3 mb-1.5 text-[10px] font-bold text-slate-500 uppercase tracking-widest">
                {section}
              </div>
            )}
            {groupItems.map(item => {
              const Icon = item.icon;
              const isActive = activeItem === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => onNavigate?.(item.id)}
                  title={collapsed ? item.label : undefined}
                  className={`nav-item w-full ${isActive ? 'active' : ''} ${collapsed ? 'justify-center px-2' : ''}`}
                >
                  <Icon className="w-[18px] h-[18px] flex-shrink-0" style={isActive ? { color: 'rgb(34, 211, 238)' } : undefined} />
                  {!collapsed && (
                    <>
                      <span className="flex-1 text-sm text-left">{item.label}</span>
                      {item.badge !== undefined && item.badge > 0 && (
                        <span className="nav-badge">{item.badge}</span>
                      )}
                    </>
                  )}
                </button>
              );
            })}
          </div>
        ))}

        <div className="mt-2 pt-3 border-t border-white/5">
          {!collapsed && (
            <div className="px-3 mb-1.5 text-[10px] font-bold text-slate-500 uppercase tracking-widest">
              Assistant
            </div>
          )}
          <button
            className={`nav-item w-full ${collapsed ? 'justify-center px-2' : ''}`}
            title={collapsed ? 'Review assistant' : undefined}
            onClick={() => window.dispatchEvent(new CustomEvent('filewise:open-assistant'))}
          >
            <Bot className="w-[18px] h-[18px] flex-shrink-0 text-cyan-400" />
            {!collapsed && (
              <span className="flex-1 text-sm font-semibold text-cyan-300">Ask Filewise</span>
            )}
          </button>
        </div>
      </nav>

      <div className={`p-3 border-t border-white/5 flex-shrink-0 ${collapsed ? 'flex flex-col items-center gap-2' : ''}`}>
        {!collapsed && (
          <div className="flex items-center gap-3 px-2 py-2 mb-1 rounded-lg">
            <div className="w-8 h-8 rounded-full bg-gradient-to-br from-cyan-500 to-cyan-600 flex items-center justify-center text-white font-bold text-sm flex-shrink-0">
              {user.name.charAt(0).toUpperCase()}
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold text-white truncate">{user.name}</p>
              <p className="text-[10px] text-slate-400 truncate">{user.email}</p>
            </div>
          </div>
        )}
        <button
          onClick={onLogout}
          title={collapsed ? 'Log out' : undefined}
          className={`w-full flex items-center gap-2 px-3 py-2 rounded-lg text-rose-400 hover:bg-rose-500/10 hover:text-rose-300 transition-all text-sm font-medium ${collapsed ? 'justify-center' : ''}`}
        >
          <LogOut className="w-4 h-4 flex-shrink-0" />
          {!collapsed && <span>Log out</span>}
        </button>
      </div>
    </aside>
  );
};

export default Sidebar;
