import { Link } from 'react-router-dom';
import { Trophy } from 'lucide-react';

export function Footer() {
  return (
    <footer className="border-t border-white/10 bg-[#050b14]/80 backdrop-blur-xl">
      <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-4 px-4 py-6 sm:flex-row sm:px-6 lg:px-8">
        <div className="flex items-center gap-2 text-sm text-slate-400">
          <Trophy className="h-4 w-4 text-emerald-400" />
          <span className="font-display font-semibold text-slate-200">CricPulse</span>
          <span>— Modern Cricket Tournament Management</span>
        </div>

        <div className="flex items-center gap-6 text-xs text-slate-400">
          <Link to="/" className="hover:text-emerald-400 transition-colors">
            Home
          </Link>
          <Link to="/dashboard" className="hover:text-emerald-400 transition-colors">
            Dashboard
          </Link>
          <Link to="/profile" className="hover:text-emerald-400 transition-colors">
            Profile
          </Link>
          <span className="text-slate-600">© {new Date().getFullYear()} CricPulse</span>
        </div>
      </div>
    </footer>
  );
}

