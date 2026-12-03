import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { ChevronDown, LogOut, Menu, Shield, Trophy, User } from 'lucide-react';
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
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleOutside = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setAccountMenuOpen(false);
      }
    };
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setAccountMenuOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, []);

  const handleLogout = async () => {
    setAccountMenuOpen(false);
    await logout();
    navigate('/');
  };

  const roleLabel = isProAdmin
    ? 'Pro Admin'
    : isAdmin
      ? 'Admin'
      : isTeamLeader
        ? 'Team Leader'
        : 'Player';

  return (
    <header className="sticky top-0 z-40 border-b border-slate-200/80 bg-white/85 backdrop-blur-xl dark:border-[#00E6A0]/20 dark:bg-[#020B16]/90">
      <div className="flex h-16 w-full items-center justify-between gap-2 px-3.5 sm:px-6 lg:px-8">
        <div className="flex min-w-0 items-center gap-2.5">
          {showSidebarToggle && (
            <button
              type="button"
              onClick={onToggleSidebar}
              aria-label="Toggle navigation sidebar"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white/80 text-slate-700 hover:border-[#00E6A0]/50 dark:border-[#00E6A0]/20 dark:bg-[#071526] dark:text-[#F4F8FF] dark:hover:text-[#00E6A0] lg:hidden cursor-pointer sm:h-10 sm:w-10"
            >
              <Menu className="h-5 w-5" />
            </button>
          )}

          <Link to="/" className="flex items-center gap-2.5 group min-w-0">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#00E6A0]/35 bg-[#00E6A0]/10 text-emerald-600 shadow-[0_0_18px_-3px_rgba(0,230,160,0.55)] transition-transform group-hover:scale-105 dark:text-[#00E6A0]">
              <Trophy className="h-5 w-5" />
            </div>
            <div className="flex flex-col leading-[1.1]">
              <span className="font-display text-sm font-bold tracking-tight text-slate-900 dark:text-[#F4F8FF]">
                Cricket
              </span>
              <span className="font-display text-xs font-semibold tracking-tight text-emerald-600 dark:text-[#00E6A0]">
                Community
              </span>
            </div>
          </Link>
        </div>

        {/* Header Controls Only */}
        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2.5">
          <ThemeToggle />

          {user ? (
            <>
              <NotificationBell />
              <div ref={menuRef} className="relative">
                <button
                  type="button"
                  onClick={() => setAccountMenuOpen((prev) => !prev)}
                  aria-expanded={accountMenuOpen}
                  aria-haspopup="menu"
                  aria-label="Account menu"
                  className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white/85 py-1 pl-1 pr-2 transition hover:border-[#00E6A0]/50 dark:border-[#00E6A0]/25 dark:bg-[#071526] dark:hover:bg-[#0B1B30] sm:gap-2 sm:py-1.5 sm:pl-1.5 sm:pr-2.5 cursor-pointer"
                >
                  <UserAvatar
                    name={profile?.displayName ?? user.displayName ?? user.email}
                    src={profile?.photoURL ?? user.photoURL}
                    size="sm"
                    online
                  />
                  <div className="hidden flex-col text-left sm:flex">
                    <span className="max-w-[110px] truncate text-xs font-semibold text-slate-900 dark:text-[#F4F8FF] leading-tight">
                      {profile?.displayName ?? user.displayName ?? 'Player'}
                    </span>
                    <span className="text-[10px] text-emerald-600 dark:text-[#00E6A0] leading-tight">
                      {roleLabel}
                    </span>
                  </div>
                  <ChevronDown
                    className={`h-3.5 w-3.5 text-slate-500 transition-transform dark:text-[#A7B5CC] ${
                      accountMenuOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>

                <AnimatePresence>
                  {accountMenuOpen && (
                    <motion.div
                      role="menu"
                      initial={{ opacity: 0, y: 8, scale: 0.96 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: 6, scale: 0.96 }}
                      transition={{ duration: 0.15 }}
                      className="absolute right-0 z-50 mt-2 w-56 origin-top-right rounded-2xl border border-slate-200 bg-white/95 p-2 shadow-2xl backdrop-blur-2xl dark:border-[#00E6A0]/25 dark:bg-[#071526]/95"
                    >
                      <div className="border-b border-slate-200/80 px-3 py-2 dark:border-white/10">
                        <p className="truncate text-xs font-bold text-slate-900 dark:text-[#F4F8FF]">
                          {profile?.displayName ?? user.displayName ?? 'Cricket Player'}
                        </p>
                        <p className="truncate text-[11px] text-slate-500 dark:text-[#A7B5CC]">
                          {user.email}
                        </p>
                        <span className="mt-1 inline-block rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-[#00E6A0]">
                          {roleLabel}
                        </span>
                      </div>

                      <div className="mt-1.5 space-y-1">
                        <Link
                          role="menuitem"
                          to="/profile"
                          onClick={() => setAccountMenuOpen(false)}
                          className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium text-slate-700 transition hover:bg-slate-100 dark:text-[#F4F8FF] dark:hover:bg-white/10"
                        >
                          <User className="h-3.5 w-3.5 text-emerald-500 dark:text-[#00E6A0]" />
                          <span>My Profile</span>
                        </Link>
                        {isAdmin && (
                          <Link
                            role="menuitem"
                            to="/admin"
                            onClick={() => setAccountMenuOpen(false)}
                            className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium text-slate-700 transition hover:bg-slate-100 dark:text-[#F4F8FF] dark:hover:bg-white/10"
                          >
                            <Shield className="h-3.5 w-3.5 text-emerald-500 dark:text-[#00E6A0]" />
                            <span>Admin Panel</span>
                          </Link>
                        )}
                        {isProAdmin && (
                          <Link
                            role="menuitem"
                            to="/pro-admin"
                            onClick={() => setAccountMenuOpen(false)}
                            className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium text-slate-700 transition hover:bg-slate-100 dark:text-[#F4F8FF] dark:hover:bg-white/10"
                          >
                            <Shield className="h-3.5 w-3.5 text-teal-400" />
                            <span>Pro Admin Panel</span>
                          </Link>
                        )}
                        <button
                          type="button"
                          role="menuitem"
                          onClick={handleLogout}
                          className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium text-rose-600 transition hover:bg-rose-500/10 dark:text-rose-300 cursor-pointer"
                        >
                          <LogOut className="h-3.5 w-3.5" />
                          <span>Sign Out</span>
                        </button>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </>
          ) : (
            <div className="flex items-center gap-1.5 sm:gap-2">
              <Link to="/login">
                <PrimaryButton variant="ghost" size="sm">
                  Sign In
                </PrimaryButton>
              </Link>
              <Link to="/register" className="hidden sm:inline-block">
                <PrimaryButton size="sm" rightIcon={<Shield className="h-3.5 w-3.5" />}>
                  Get Started
                </PrimaryButton>
              </Link>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
