import { Link } from 'react-router-dom';
import { Trophy } from 'lucide-react';

export function Footer() {
  return (
    <footer className="border-t border-slate-200/80 bg-white/75 backdrop-blur-xl dark:border-white/10 dark:bg-[#050b14]/80">
      <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-4 px-4 py-6 sm:flex-row sm:px-6 lg:px-8">
        <div className="flex items-center gap-2 text-sm text-slate-500 dark:text-slate-400">
          <Trophy className="h-4 w-4 text-emerald-500" />
          <span className="font-display font-semibold text-slate-900 dark:text-slate-200">
            Cricket Community
          </span>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-5 text-xs text-slate-500 dark:text-slate-400">
          <Link to="/" className="hover:text-emerald-500 transition-colors">
            Home
          </Link>
          <Link to="/players" className="hover:text-emerald-500 transition-colors">
            Players
          </Link>
          <Link to="/teams" className="hover:text-emerald-500 transition-colors">
            Teams
          </Link>
          <Link to="/about" className="hover:text-emerald-500 transition-colors">
            About
          </Link>
          <Link to="/terms" className="hover:text-emerald-500 transition-colors">
            Terms and Conditions
          </Link>
          <Link to="/profile" className="hover:text-emerald-500 transition-colors">
            Profile
          </Link>
        </div>
      </div>
    </footer>
  );
}
