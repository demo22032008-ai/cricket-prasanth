import { useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { LogOut, Menu, Shield, Trophy, X } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { NotificationBell } from '@/components/ui/NotificationBell';
import { ThemeToggle } from '@/components/ui/ThemeToggle';
import { UserAvatar } from '@/components/ui/UserAvatar';
import { PrimaryButton } from '@/components/ui/PrimaryButton';

interface NavbarProps {
  onToggleSidebar?: () => void;
  showSidebarToggle?: boolean;
}

export function Navbar({ onToggleSidebar, showSidebarToggle = false }: NavbarProps) {
  const { user, profile, isProAdmin, isAdmin, isTeamLeader, logout } = useAuth();
  const navigate = useNavigate();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const handleLogout = async () => {
    await logout();
    setMobileMenuOpen(false);
    navigate('/');
  };

  const navLinkClass = ({ isActive }: { isActive: boolean }) =>
    `whitespace-nowrap text-sm font-medium transition-colors ${
      isActive
        ? 'text-emerald-600 dark:text-emerald-400'
        : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
    }`;

  return (
    <header className="sticky top-0 z-40 border-b border-slate-200/80 bg-white/80 backdrop-blur-xl dark:border-white/10 dark:bg-[#050b14]/75">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
        <div className="flex items-center gap-3">
          {showSidebarToggle && (
            <button
              type="button"
              onClick={onToggleSidebar}
              aria-label="Toggle sidebar"
              className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-white/80 text-slate-700 hover:border-emerald-400/50 dark:border-white/10 dark:bg-white/5 dark:text-slate-300 dark:hover:text-white lg:hidden cursor-pointer"
            >
              <Menu className="h-5 w-5" />
            </button>
          )}

          <Link to="/" className="flex items-center gap-2.5 group">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-500 to-teal-500 text-white shadow-[0_0_20px_-4px_rgba(16,185,129,0.55)] transition-transform group-hover:scale-105 dark:text-slate-950">
              <Trophy className="h-5 w-5" />
            </div>
            <div className="flex flex-col">
              <span className="font-display text-base font-bold tracking-tight text-slate-900 dark:text-white">
                Cricket <span className="text-emerald-600 dark:text-emerald-400">Community</span>
              </span>
            </div>
          </Link>
        </div>

        {/* Desktop navigation */}
        <nav className="hidden items-center gap-4 lg:flex xl:gap-5">
          <NavLink to="/" className={navLinkClass}>
            Home
          </NavLink>
          <NavLink to="/players" className={navLinkClass}>
            Search Players
          </NavLink>
          <NavLink to="/teams" className={navLinkClass}>
            Teams
          </NavLink>
          <NavLink to="/tournaments" className={navLinkClass}>
            Tournaments
          </NavLink>
          <NavLink to="/about" className={navLinkClass}>
            About
          </NavLink>
          <NavLink to="/terms" className={navLinkClass}>
            Terms
          </NavLink>
          {user && (
            <NavLink to="/profile" className={navLinkClass}>
              My Profile
            </NavLink>
          )}
          {isAdmin && (
            <NavLink to="/admin" className={navLinkClass}>
              Admin
            </NavLink>
          )}
          {isProAdmin && (
            <NavLink to="/pro-admin" className={navLinkClass}>
              Pro Admin
            </NavLink>
          )}
          {isTeamLeader && !isAdmin && (
            <NavLink to="/teams" className={navLinkClass}>
              Leader
            </NavLink>
          )}
        </nav>

        {/* Right side actions */}
        <div className="flex items-center gap-2.5">
          <div className="hidden sm:block">
            <ThemeToggle />
          </div>

          {user ? (
            <>
              <div className="hidden sm:block">
                <NotificationBell />
              </div>
              <Link
                to="/profile"
                className="hidden items-center gap-2.5 rounded-xl border border-slate-200 bg-white/80 py-1.5 pl-1.5 pr-3 transition hover:border-emerald-400/50 dark:border-white/10 dark:bg-white/5 dark:hover:bg-white/10 sm:flex"
              >
                <UserAvatar
                  name={profile?.displayName ?? user.displayName ?? user.email}
                  src={profile?.photoURL ?? user.photoURL}
                  size="sm"
                  online
                />
                <div className="flex flex-col text-left">
                  <span className="text-xs font-semibold text-slate-900 dark:text-white leading-tight">
                    {profile?.displayName ?? user.displayName ?? 'Player'}
                  </span>
                  <span className="text-[10px] text-emerald-600 dark:text-emerald-400 leading-tight">
                    {isProAdmin ? 'Pro Admin' : isAdmin ? 'Admin' : isTeamLeader ? 'Team Leader' : 'User'}
                  </span>
                </div>
              </Link>
              <button
                type="button"
                onClick={handleLogout}
                title="Sign out"
                className="hidden h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-white/80 text-slate-600 transition hover:border-rose-400/40 hover:bg-rose-500/10 hover:text-rose-500 dark:border-white/10 dark:bg-white/5 dark:text-slate-300 dark:hover:text-rose-300 sm:flex cursor-pointer"
              >
                <LogOut className="h-4 w-4" />
              </button>
            </>
          ) : (
            <div className="hidden items-center gap-2 sm:flex">
              <Link to="/login">
                <PrimaryButton variant="ghost" size="sm">
                  Sign In
                </PrimaryButton>
              </Link>
              <Link to="/register">
                <PrimaryButton size="sm" rightIcon={<Shield className="h-3.5 w-3.5" />}>
                  Get Started
                </PrimaryButton>
              </Link>
            </div>
          )}

          {!showSidebarToggle && (
            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              aria-label="Toggle menu"
              className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-white/80 text-slate-700 dark:border-white/10 dark:bg-white/5 dark:text-slate-300 lg:hidden cursor-pointer"
            >
              {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          )}
        </div>
      </div>

      <AnimatePresence>
        {mobileMenuOpen && !showSidebarToggle && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            className="overflow-hidden border-t border-slate-200 bg-white/95 backdrop-blur-xl dark:border-white/10 dark:bg-slate-950/95 lg:hidden"
          >
            <div className="flex flex-col gap-1.5 px-4 py-4">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  Theme
                </span>
                <ThemeToggle />
              </div>
              <NavLink to="/" onClick={() => setMobileMenuOpen(false)} className="rounded-xl px-3 py-2 text-sm font-medium text-slate-700 dark:text-slate-200">
                Home
              </NavLink>
              <NavLink to="/players" onClick={() => setMobileMenuOpen(false)} className="rounded-xl px-3 py-2 text-sm font-medium text-slate-700 dark:text-slate-200">
                Search Players
              </NavLink>
              <NavLink to="/teams" onClick={() => setMobileMenuOpen(false)} className="rounded-xl px-3 py-2 text-sm font-medium text-slate-700 dark:text-slate-200">
                Teams
              </NavLink>
              <NavLink to="/tournaments" onClick={() => setMobileMenuOpen(false)} className="rounded-xl px-3 py-2 text-sm font-medium text-slate-700 dark:text-slate-200">
                Tournaments
              </NavLink>
              <NavLink to="/about" onClick={() => setMobileMenuOpen(false)} className="rounded-xl px-3 py-2 text-sm font-medium text-slate-700 dark:text-slate-200">
                About
              </NavLink>
              <NavLink to="/terms" onClick={() => setMobileMenuOpen(false)} className="rounded-xl px-3 py-2 text-sm font-medium text-slate-700 dark:text-slate-200">
                Terms and Conditions
              </NavLink>
              {user && (
                <NavLink to="/profile" onClick={() => setMobileMenuOpen(false)} className="rounded-xl px-3 py-2 text-sm font-medium text-slate-700 dark:text-slate-200">
                  My Profile
                </NavLink>
              )}
              {isAdmin && (
                <NavLink to="/admin" onClick={() => setMobileMenuOpen(false)} className="rounded-xl px-3 py-2 text-sm font-semibold text-emerald-600 dark:text-emerald-400">
                  Admin Panel
                </NavLink>
              )}
              {isProAdmin && (
                <NavLink to="/pro-admin" onClick={() => setMobileMenuOpen(false)} className="rounded-xl px-3 py-2 text-sm font-semibold text-teal-600 dark:text-teal-400">
                  Pro Admin Panel
                </NavLink>
              )}
              {isTeamLeader && !isAdmin && (
                <NavLink to="/teams" onClick={() => setMobileMenuOpen(false)} className="rounded-xl px-3 py-2 text-sm font-semibold text-teal-600 dark:text-teal-400">
                  Team Leader Panel
                </NavLink>
              )}

              <div className="mt-2 flex flex-col gap-2 border-t border-slate-200 pt-3 dark:border-white/10">
                {user ? (
                  <PrimaryButton variant="danger" size="sm" fullWidth onClick={handleLogout}>
                    Sign Out
                  </PrimaryButton>
                ) : (
                  <>
                    <Link to="/login" onClick={() => setMobileMenuOpen(false)}>
                      <PrimaryButton variant="secondary" size="sm" fullWidth>
                        Sign In
                      </PrimaryButton>
                    </Link>
                    <Link to="/register" onClick={() => setMobileMenuOpen(false)}>
                      <PrimaryButton size="sm" fullWidth>
                        Create Account
                      </PrimaryButton>
                    </Link>
                  </>
                )}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </header>
  );
}
