import React, { useState } from 'react';
import { User } from '../types';
import Sidebar from './layout/Sidebar';
import Header from './layout/Header';

interface LayoutProps {
  user: User;
  onLogout: () => void;
  children: React.ReactNode;
  currentPage?: string;
  onNavigate?: (page: string) => void;
}

const Layout: React.FC<LayoutProps> = ({ user, onLogout, children, currentPage = 'dashboard', onNavigate }) => {
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);

  const handleNavigate = (page: string) => {
    onNavigate?.(page);
    setMobileSidebarOpen(false);
  };

  return (
    <div className="flex h-screen overflow-hidden" style={{ background: '#f0f4f8' }}>

      {/* Sidebar — Desktop */}
      <div className="hidden md:flex flex-shrink-0 h-full">
        <Sidebar
          user={user}
          onLogout={onLogout}
          activeItem={currentPage}
          onNavigate={handleNavigate}
        />
      </div>

      {/* Sidebar — Mobile Overlay */}
      {mobileSidebarOpen && (
        <>
          <div
            className="fixed inset-0 bg-black/60 backdrop-blur-sm z-40 md:hidden"
            onClick={() => setMobileSidebarOpen(false)}
          />
          <div className="fixed inset-y-0 left-0 z-50 md:hidden flex">
            <Sidebar
              user={user}
              onLogout={onLogout}
              activeItem={currentPage}
              onNavigate={handleNavigate}
            />
          </div>
        </>
      )}

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        <Header
          user={user}
          onMenuClick={() => setMobileSidebarOpen(true)}
          onNavigate={handleNavigate}
          onLogout={onLogout}
        />

        <main className="flex-1 overflow-y-auto niis-scroll p-5 md:p-7">
          <div className="max-w-7xl mx-auto fade-in">
            {children}
          </div>
        </main>
      </div>
    </div>
  );
};

export default Layout;
