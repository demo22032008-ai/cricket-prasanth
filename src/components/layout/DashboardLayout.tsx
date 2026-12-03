import { useState, type ReactNode } from 'react';
import { NavLink } from 'react-router-dom';
import { Home, Search, Trophy, User } from 'lucide-react';
import { Navbar } from './Navbar';
import { Sidebar } from './Sidebar';
import { Footer } from './Footer';

interface DashboardLayoutProps {
  children: ReactNode;
  contentClassName?: string;
}

const mobileBottomNav = [
  { label: 'Home', to: '/', icon: Home, end: true },
  { label: 'Search', to: '/players', icon: Search, end: false },
  { label: 'Tournaments', to: '/tournaments', icon: Trophy, end: false },
  { label: 'Profile', to: '/profile', icon: User, end: false },
];

export function DashboardLayout({
  children,
  contentClassName = 'mx-auto max-w-6xl',
}: DashboardLayoutProps) {
  const [sidebarOpen, setSidebarOpen] = useState(false);

  return (
    <div className="flex min-h-screen flex-col bg-pitch-grid">
      <Navbar showSidebarToggle onToggleSidebar={() => setSidebarOpen(true)} />
      <div className="flex flex-1">
        <Sidebar open={sidebarOpen} onClose={() => setSidebarOpen(false)} />
        <main className="flex-1 overflow-x-hidden px-4 pb-24 pt-5 sm:px-6 lg:px-8 lg:py-8">
          <div className={contentClassName}>{children}</div>
        </main>
      </div>
      <div className="pb-16 lg:pb-0">
        <Footer />
      </div>

      {/* Fixed 4-Item Mobile Bottom Navigation */}
      <nav
        aria-label="Mobile bottom navigation"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-200/80 bg-white/95 backdrop-blur-xl pb-safe dark:border-[#00E6A0]/20 dark:bg-[#020B16]/95 lg:hidden"
      >
        <div className="grid grid-cols-4">
          {mobileBottomNav.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  `relative flex flex-col items-center justify-center gap-1 py-2.5 text-[11px] font-medium transition-colors ${
                    isActive
                      ? 'text-emerald-600 dark:text-[#00E6A0]'
                      : 'text-slate-500 hover:text-slate-700 dark:text-[#7F93B0] dark:hover:text-[#F4F8FF]'
                  }`
                }
              >
                {({ isActive }) => (
                  <>
                    {isActive && (
                      <span className="absolute top-0 h-0.5 w-8 rounded-full bg-emerald-500 dark:bg-[#00E6A0] shadow-[0_0_8px_#00FFC3]" />
                    )}
                    <Icon className="h-4.5 w-4.5" />
                    <span>{item.label}</span>
                  </>
                )}
              </NavLink>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
