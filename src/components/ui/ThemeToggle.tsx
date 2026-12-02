import { Moon, Sun } from 'lucide-react';
import { useTheme } from '@/hooks/useTheme';

export function ThemeToggle() {
  const { isDark, toggleTheme } = useTheme();

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
      title={isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
      className="relative inline-flex h-9 w-16 items-center rounded-full border border-emerald-500/35 bg-emerald-500/10 p-1 transition-colors hover:border-emerald-400/60 dark:border-emerald-400/35 dark:bg-slate-900/80 cursor-pointer"
    >
      <span
        className={`flex h-7 w-7 items-center justify-center rounded-full shadow-sm transition-transform duration-200 ${
          isDark
            ? 'translate-x-7 bg-emerald-500 text-slate-950'
            : 'translate-x-0 bg-emerald-500 text-white'
        }`}
      >
        {isDark ? <Moon className="h-3.5 w-3.5" /> : <Sun className="h-3.5 w-3.5" />}
      </span>
    </button>
  );
}

