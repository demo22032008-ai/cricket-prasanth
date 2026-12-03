import { Link, NavLink, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  FileText,
  Home,
  Info,
  LogOut,
  Shield,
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

const publicNavItems = [
  { label: 'Home', to: '/', icon: Home },
  { label: 'Search Players', to: '/players', icon: Users },
  { label: 'Teams', to: '/teams', icon: Trophy },
  { label: 'Tournaments', to: '/tournaments', icon: Trophy },
  { label: 'About', to: '/about', icon: Info },
  { label: 'Terms and Conditions', to: '/terms', icon: FileText },
];

export function Sidebar({ open, onClose }: SidebarProps) {
  const { user, profile, isProAdmin, isAdmin, isTeamLeader, logout } = useAuth();
  const navigate = useNavigate();

  const handleLogout = async () => {
    await logout();
    onClose();
    navigate('/');
  };

  const navLinkClass = ({ isActive }: { isActive: boolean }) =>
    `flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-all ${
      isActive
        ? 'border border-emerald-400/35 bg-gradient-to-r from-emerald-500/20 via-teal-500/10 to-transparent text-emerald-700 dark:text-emerald-300 shadow-[0_0_20px_-8px_rgba(16,185,129,0.5)]'
        : 'border border-transparent text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-white/5 dark:hover:text-slate-100'
    }`;

  const sidebarContent = (
    <div className="flex h-full flex-col justify-between p-4">
      <div className="space-y-6">
        <div className="flex items-center justify-between lg:hidden">
          <span className="font-display text-sm font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
            Navigation
          </span>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close sidebar"
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-slate-100 text-slate-600 dark:border-white/10 dark:bg-white/5 dark:text-slate-300 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <nav aria-label="Primary navigation" className="space-y-1">
          {publicNavItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === '/'}
                onClick={onClose}
                className={navLinkClass}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </NavLink>
            );
          })}

          {user && (
            <NavLink to="/profile" onClick={onClose} className={navLinkClass}>
              <User className="h-4 w-4 shrink-0" />
              <span>My Profile</span>
            </NavLink>
          )}

          {isTeamLeader && !isAdmin && (
            <NavLink to="/teams" onClick={onClose} className={navLinkClass}>
              <Shield className="h-4 w-4 shrink-0 text-teal-500" />
              <span>Team Leader Panel</span>
            </NavLink>
          )}

          {isAdmin && (
            <NavLink to="/admin" onClick={onClose} className={navLinkClass}>
              <Shield className="h-4 w-4 shrink-0 text-emerald-500" />
              <span>Admin Panel</span>
            </NavLink>
          )}

          {isProAdmin && (
            <NavLink to="/pro-admin" onClick={onClose} className={navLinkClass}>
              <Shield className="h-4 w-4 shrink-0 text-teal-500" />
              <span>Pro Admin Panel</span>
            </NavLink>
          )}
        </nav>
      </div>

      {user ? (
        <div className="rounded-2xl border border-slate-200 bg-slate-50/90 p-3 dark:border-white/10 dark:bg-white/[0.03] backdrop-blur-md">
          <div className="flex items-center gap-3">
            <UserAvatar
              name={profile?.displayName ?? user.displayName ?? user.email}
              src={profile?.photoURL ?? user.photoURL}
              size="md"
              online
            />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                {profile?.displayName ?? user.displayName ?? 'Player'}
              </p>
              <p className="truncate text-xs text-slate-500 dark:text-slate-400">{user.email}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white py-2 text-xs font-medium text-slate-700 transition hover:border-rose-400/40 hover:bg-rose-500/10 hover:text-rose-600 dark:border-white/10 dark:bg-white/5 dark:text-slate-300 dark:hover:text-rose-300 cursor-pointer"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign Out
          </button>
        </div>
      ) : (
        <div className="space-y-2 rounded-2xl border border-slate-200 bg-slate-50/90 p-3 dark:border-white/10 dark:bg-white/[0.03] backdrop-blur-md">
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Sign in to create your player card, join teams, and apply to tournaments.
          </p>
          <div className="grid grid-cols-2 gap-2">
            <Link
              to="/login"
              onClick={onClose}
              className="rounded-xl border border-slate-200 bg-white py-2 text-center text-xs font-semibold text-slate-700 transition hover:border-emerald-400/50 dark:border-white/10 dark:bg-white/5 dark:text-slate-200"
            >
              Sign In
            </Link>
            <Link
              to="/register"
              onClick={onClose}
              className="rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 py-2 text-center text-xs font-semibold text-white dark:text-slate-950"
            >
              Register
            </Link>
          </div>
        </div>
      )}
    </div>
  );

  return (
    <>
      <aside className="hidden w-64 shrink-0 border-r border-slate-200/80 bg-white/60 backdrop-blur-xl dark:border-white/10 dark:bg-slate-950/50 lg:block">
        <div className="sticky top-16 h-[calc(100vh-4rem)]">{sidebarContent}</div>
      </aside>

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
              className="fixed inset-y-0 left-0 w-72 border-r border-slate-200 bg-white/95 backdrop-blur-2xl dark:border-white/15 dark:bg-[#070f1d]/95"
            >
              {sidebarContent}
            </motion.aside>
          </div>
        )}
      </AnimatePresence>
    </>
  );
}
