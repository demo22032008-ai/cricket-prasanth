import { NavLink, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  CalendarDays,
  Home,
  LayoutDashboard,
  LogOut,
  Shield,
  ShieldCheck,
  Trophy,
  User,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { UserAvatar } from '@/components/ui/UserAvatar';

interface SidebarProps {
  open: boolean;
  onClose: () => void;
}

const activeNavItems = [
  { label: 'Overview', to: '/dashboard', icon: LayoutDashboard },
  { label: 'My Profile', to: '/profile', icon: User },
  { label: 'Teams & Squads', to: '/teams', icon: Users },
  { label: 'Tournaments', to: '/tournaments', icon: Trophy },
  { label: 'Fixtures & Bracket', to: '/fixtures', icon: CalendarDays },
  { label: 'Public Home', to: '/', icon: Home },
];

const upcomingModules = [
  { label: 'Live Scoring Hub', icon: ShieldCheck },
];

export function Sidebar({ open, onClose }: SidebarProps) {
  const { user, profile, isAdmin, logout } = useAuth();
  const navigate = useNavigate();

  const navItems = isAdmin
    ? [...activeNavItems, { label: 'Admin Dashboard', to: '/admin', icon: Shield }]
    : activeNavItems;

  const handleLogout = async () => {
    await logout();
    onClose();
    navigate('/');
  };

  const sidebarContent = (
    <div className="flex h-full flex-col justify-between p-4">
      <div className="space-y-6">
        <div className="flex items-center justify-between lg:hidden">
          <span className="font-display text-sm font-bold uppercase tracking-wider text-emerald-400">
            Navigation
          </span>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close sidebar"
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 bg-white/5 text-slate-300 hover:text-white cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Active Routes */}
        <div>
          <p className="mb-2 px-3 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            Workspace
          </p>
          <nav className="space-y-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  onClick={onClose}
                  className={({ isActive }) =>
                    `flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-all ${
                      isActive
                        ? 'border border-emerald-400/30 bg-gradient-to-r from-emerald-500/20 via-teal-500/10 to-transparent text-emerald-300 shadow-[0_0_20px_-8px_rgba(16,185,129,0.6)]'
                        : 'border border-transparent text-slate-400 hover:bg-white/5 hover:text-slate-100'
                    }`
                  }
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span>{item.label}</span>
                </NavLink>
              );
            })}
          </nav>
        </div>

        {/* Upcoming Foundation Modules */}
        <div>
          <p className="mb-2 px-3 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            Coming Soon
          </p>
          <div className="space-y-1">
            {upcomingModules.map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.label}
                  className="flex items-center justify-between rounded-xl border border-transparent px-3 py-2 text-sm text-slate-500"
                >
                  <div className="flex items-center gap-3">
                    <Icon className="h-4 w-4 shrink-0" />
                    <span>{item.label}</span>
                  </div>
                  <span className="rounded-md border border-white/10 bg-white/5 px-1.5 py-0.5 text-[10px] font-medium text-slate-400">
                    Soon
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* User Footer Card */}
      {user && (
        <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-3 backdrop-blur-md">
          <div className="flex items-center gap-3">
            <UserAvatar
              name={profile?.displayName ?? user.displayName ?? user.email}
              src={profile?.photoURL ?? user.photoURL}
              size="md"
              online
            />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold text-white">
                {profile?.displayName ?? user.displayName ?? 'Player'}
              </p>
              <p className="truncate text-xs text-slate-400">{user.email}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/5 py-2 text-xs font-medium text-slate-300 transition hover:border-rose-400/35 hover:bg-rose-500/10 hover:text-rose-300 cursor-pointer"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign Out
          </button>
        </div>
      )}
    </div>
  );

  return (
    <>
      {/* Desktop persistent sidebar */}
      <aside className="hidden w-64 shrink-0 border-r border-white/10 bg-slate-950/50 backdrop-blur-xl lg:block">
        <div className="sticky top-16 h-[calc(100vh-4rem)]">{sidebarContent}</div>
      </aside>

      {/* Mobile slide-over drawer */}
      <AnimatePresence>
        {open && (
          <div className="fixed inset-0 z-50 lg:hidden">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={onClose}
              className="fixed inset-0 bg-black/65 backdrop-blur-sm"
            />
            <motion.aside
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ type: 'spring', stiffness: 320, damping: 32 }}
              className="fixed inset-y-0 left-0 w-72 border-r border-white/15 bg-[#070f1d]/95 backdrop-blur-2xl"
            >
              {sidebarContent}
            </motion.aside>
          </div>
        )}
      </AnimatePresence>
    </>
  );
}

