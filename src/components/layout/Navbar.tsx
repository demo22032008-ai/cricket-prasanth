import { Link, useNavigate } from 'react-router-dom';
import { LogOut, Menu, Shield, Trophy } from 'lucide-react';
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

  const handleLogout = async () => {
    await logout();
    navigate('/');
  };

  return (
    <header className="sticky top-0 z-40 border-b border-slate-200/80 bg-white/80 backdrop-blur-xl dark:border-white/10 dark:bg-[#050b14]/75">
      <div className="flex h-16 w-full items-center justify-between px-4 sm:px-6 lg:px-8">
        <div className="flex items-center gap-3">
          {showSidebarToggle && (
            <button
              type="button"
              onClick={onToggleSidebar}
              aria-label="Toggle navigation sidebar"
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

        {/* Header Controls Only */}
        <div className="flex items-center gap-2 sm:gap-2.5">
          <ThemeToggle />

          {user ? (
            <>
              <NotificationBell />
              <Link
                to="/profile"
                aria-label="User profile"
                className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white/80 p-1 transition hover:border-emerald-400/50 dark:border-white/10 dark:bg-white/5 dark:hover:bg-white/10 sm:py-1.5 sm:pl-1.5 sm:pr-3"
              >
                <UserAvatar
                  name={profile?.displayName ?? user.displayName ?? user.email}
                  src={profile?.photoURL ?? user.photoURL}
                  size="sm"
                  online
                />
                <div className="hidden flex-col text-left sm:flex">
                  <span className="text-xs font-semibold text-slate-900 dark:text-white leading-tight">
                    {profile?.displayName ?? user.displayName ?? 'Player'}
                  </span>
                  <span className="text-[10px] text-emerald-600 dark:text-emerald-400 leading-tight">
                    {isProAdmin
                      ? 'Pro Admin'
                      : isAdmin
                        ? 'Admin'
                        : isTeamLeader
                          ? 'Team Leader'
                          : 'User'}
                  </span>
                </div>
              </Link>
              <button
                type="button"
                onClick={handleLogout}
                title="Sign out"
                aria-label="Sign out"
                className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-white/80 text-slate-600 transition hover:border-rose-400/40 hover:bg-rose-500/10 hover:text-rose-500 dark:border-white/10 dark:bg-white/5 dark:text-slate-300 dark:hover:text-rose-300 cursor-pointer"
              >
                <LogOut className="h-4 w-4" />
              </button>
            </>
          ) : (
            <div className="flex items-center gap-2">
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
