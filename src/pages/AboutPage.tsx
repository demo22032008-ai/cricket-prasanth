import { ShieldCheck, Trophy, Users } from 'lucide-react';
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { GlassCard } from '@/components/ui/GlassCard';

export function AboutPage() {
  return (
    <DashboardLayout>
      <div className="space-y-6">
        <GlassCard className="p-6 sm:p-8" glow="emerald">
          <div className="inline-flex items-center gap-2 rounded-full border border-emerald-400/30 bg-emerald-500/10 px-3 py-1 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
            <Trophy className="h-3.5 w-3.5" />
            <span>About Cricket Community</span>
          </div>
          <h1 className="mt-4 font-display text-2xl font-extrabold text-slate-900 dark:text-white sm:text-3xl">
            Built for Local Cricket Players &amp; Teams
          </h1>
          <p className="mt-3 max-w-3xl text-sm leading-relaxed text-slate-600 dark:text-slate-300">
            Cricket Community connects local players, verified digital player identities, and
            town team leaders in one clean, mobile-first platform.
          </p>
        </GlassCard>

        <div className="grid gap-5 md:grid-cols-3">
          <GlassCard className="p-5" glow="emerald">
            <ShieldCheck className="h-6 w-6 text-emerald-500" />
            <h2 className="mt-3 font-display text-base font-bold text-slate-900 dark:text-white">
              Verified Player Profiles
            </h2>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
              Every player receives a unique Player ID and Digital Cricket ID Card with admin-backed
              verification status.
            </p>
          </GlassCard>

          <GlassCard className="p-5" glow="teal">
            <Users className="h-6 w-6 text-teal-500" />
            <h2 className="mt-3 font-display text-base font-bold text-slate-900 dark:text-white">
              Town Teams &amp; Leaders
            </h2>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
              Approved Team Leaders can build local squads and invite verified players to join
              their roster.
            </p>
          </GlassCard>

          <GlassCard className="p-5" glow="blue">
            <Trophy className="h-6 w-6 text-blue-500" />
            <h2 className="mt-3 font-display text-base font-bold text-slate-900 dark:text-white">
              Privacy First
            </h2>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
              Email addresses, phone numbers, and dates of birth remain private and are never shown
              on public player cards.
            </p>
          </GlassCard>
        </div>
      </div>
    </DashboardLayout>
  );
}

