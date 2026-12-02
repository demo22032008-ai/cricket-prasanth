import { useState, type ReactNode } from 'react';
import { NavLink } from 'react-router-dom';
import { FileText, Home, Info, Trophy, Users } from 'lucide-react';
import { Navbar } from './Navbar';
import { Sidebar } from './Sidebar';
import { Footer } from './Footer';

interface DashboardLayoutProps {
  children: ReactNode;
}

const mobileBottomNav = [
  { label: 'Home', to: '/', icon: Home },
  { label: 'Players', to: '/players', icon: Users },
  { label: 'Teams', to: '/teams', icon: Trophy },
  { label: 'About', to: '/about', icon: Info },
  { label: 'T&C', to: '/terms', icon: FileText },
];

export function DashboardLayout({ children }: DashboardLayoutProps) {
  const [sidebarOpen, setSidebarOpen] = useState(false);

  return (
    <div className="flex min-h-screen flex-col">
      <Navbar showSidebarToggle onToggleSidebar={() => setSidebarOpen(true)} />
      <div className="flex flex-1">
        <Sidebar open={sidebarOpen} onClose={() => setSidebarOpen(false)} />
        <main className="flex-1 overflow-x-hidden px-4 pb-24 pt-5 sm:px-6 lg:px-8 lg:pb-8 lg:pt-6">
          <div className="mx-auto max-w-6xl">{children}</div>
        </main>
      </div>
      <div className="hidden lg:block">
        <Footer />
      </div>

      {/* Mobile Sticky Bottom Navigation */}
      <nav
        aria-label="Mobile navigation"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-200/80 bg-white/90 backdrop-blur-xl pb-safe dark:border-white/10 dark:bg-[#050b14]/90 lg:hidden"
      >
        <div className="grid grid-cols-5">
          {mobileBottomNav.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) =>
                  `flex flex-col items-center justify-center gap-1 py-2.5 text-[10px] font-medium transition-colors ${
                    isActive
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-slate-500 dark:text-slate-400'
                  }`
                }
              >
                {({ isActive }) => (
                  <>
                    <Icon className="h-4 w-4" />
                    <span>{item.label}</span>
                    {isActive && (
                      <span className="h-0.5 w-6 rounded-full bg-emerald-500" />
                    )}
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
