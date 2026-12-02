import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  Activity,
  ArrowRight,
  BarChart3,
  Calendar,
  ShieldCheck,
  Sparkles,
  Trophy,
  Users,
} from 'lucide-react';
import { Navbar } from '@/components/layout/Navbar';
import { Footer } from '@/components/layout/Footer';
import { GlassCard } from '@/components/ui/GlassCard';
import { PrimaryButton } from '@/components/ui/PrimaryButton';
import { useAuth } from '@/hooks/useAuth';

const features = [
  {
    title: 'Tournament Architecture',
    description:
      'Designed for knockout brackets, round-robin leagues, and multi-ground schedules.',
    icon: Trophy,
    glow: 'emerald' as const,
    accent: 'text-emerald-400 bg-emerald-500/15 border-emerald-400/25',
  },
  {
    title: 'Live Match Telemetry',
    description:
      'Real-time run rates, over-by-over momentum, and instant scorecard updates.',
    icon: Activity,
    glow: 'teal' as const,
    accent: 'text-teal-400 bg-teal-500/15 border-teal-400/25',
  },
  {
    title: 'Squad & Player Profiles',
    description:
      'Centralized batting styles, bowling specialties, and verified player identities.',
    icon: Users,
    glow: 'blue' as const,
    accent: 'text-blue-400 bg-blue-500/15 border-blue-400/25',
  },
  {
    title: 'Season Analytics',
    description:
      'Clean sports dashboards tracking NRR, points tables, and milestone leaderboards.',
    icon: BarChart3,
    glow: 'emerald' as const,
    accent: 'text-emerald-400 bg-emerald-500/15 border-emerald-400/25',
  },
];

export function HomePage() {
  const { user } = useAuth();

  return (
    <div className="flex min-h-screen flex-col bg-pitch-grid">
      <Navbar />

      <main className="flex-1">
        {/* Hero Section */}
        <section className="relative overflow-hidden px-4 pb-16 pt-14 sm:px-6 sm:pt-20 lg:px-8 lg:pt-24">
          <div className="mx-auto grid max-w-7xl items-center gap-12 lg:grid-cols-12">
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5 }}
              className="lg:col-span-7"
            >
              <div className="inline-flex items-center gap-2 rounded-full border border-emerald-400/25 bg-emerald-500/10 px-3.5 py-1.5 text-xs font-medium text-emerald-300 backdrop-blur-md">
                <Sparkles className="h-3.5 w-3.5" />
                <span>Next-Gen Cricket Tournament Platform</span>
              </div>

              <h1 className="mt-6 font-display text-4xl font-extrabold tracking-tight text-white sm:text-5xl lg:text-6xl">
                Command Every{' '}
                <span className="bg-gradient-to-r from-emerald-400 via-teal-300 to-blue-400 bg-clip-text text-transparent">
                  Over, Match &amp; League
                </span>
              </h1>

              <p className="mt-5 max-w-2xl text-base leading-relaxed text-slate-300 sm:text-lg">
                CricPulse brings a modern sports command center to local leagues, corporate cups,
                and club championships—built with real-time cloud sync and a sleek glassmorphic
                interface.
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-4">
                {user ? (
                  <Link to="/dashboard">
                    <PrimaryButton size="lg" rightIcon={<ArrowRight className="h-4 w-4" />}>
                      Open Dashboard
                    </PrimaryButton>
                  </Link>
                ) : (
                  <>
                    <Link to="/register">
                      <PrimaryButton size="lg" rightIcon={<ArrowRight className="h-4 w-4" />}>
                        Create Free Account
                      </PrimaryButton>
                    </Link>
                    <Link to="/login">
                      <PrimaryButton variant="secondary" size="lg">
                        Sign In
                      </PrimaryButton>
                    </Link>
                  </>
                )}
              </div>

              <div className="mt-10 flex flex-wrap items-center gap-6 text-xs text-slate-400">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4 text-emerald-400" />
                  <span>Firebase Auth Ready</span>
                </div>
                <div className="flex items-center gap-2">
                  <Calendar className="h-4 w-4 text-teal-400" />
                  <span>Modular Stage-1 Foundation</span>
                </div>
              </div>
            </motion.div>

            {/* Right Visual Preview Card */}
            <motion.div
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.55, delay: 0.1 }}
              className="lg:col-span-5"
            >
              <GlassCard className="p-6" glow="teal">
                <div className="flex items-center justify-between border-b border-white/10 pb-4">
                  <div>
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-emerald-400">
                      Match Center Preview
                    </span>
                    <h2 className="mt-0.5 font-display text-lg font-bold text-white">
                      Emerald Premier T20
                    </h2>
                  </div>
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/30 bg-emerald-500/15 px-2.5 py-1 text-[11px] font-semibold text-emerald-300">
                    <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400" />
                    Preview
                  </span>
                </div>

                <div className="mt-5 space-y-4">
                  <div className="flex items-center justify-between rounded-xl border border-white/10 bg-white/[0.03] p-3.5">
                    <div>
                      <p className="text-sm font-semibold text-white">Coastal Strikers</p>
                      <p className="text-xs text-slate-400">18.4 Overs</p>
                    </div>
                    <div className="text-right">
                      <p className="font-display text-xl font-bold text-emerald-400">176/4</p>
                      <p className="text-[11px] text-slate-400">CRR 9.43</p>
                    </div>
                  </div>

                  <div className="flex items-center justify-between rounded-xl border border-white/10 bg-white/[0.03] p-3.5">
                    <div>
                      <p className="text-sm font-semibold text-white">Metro Titans</p>
                      <p className="text-xs text-slate-400">Yet to bat</p>
                    </div>
                    <div className="text-right">
                      <p className="font-display text-xl font-bold text-slate-400">—</p>
                      <p className="text-[11px] text-teal-400">Target: 177</p>
                    </div>
                  </div>
                </div>

                <div className="mt-5 grid grid-cols-3 gap-2.5 text-center">
                  <div className="rounded-xl border border-white/10 bg-white/[0.02] p-2.5">
                    <p className="text-[11px] text-slate-400">Powerplay</p>
                    <p className="mt-0.5 font-display text-sm font-bold text-white">58/1</p>
                  </div>
                  <div className="rounded-xl border border-white/10 bg-white/[0.02] p-2.5">
                    <p className="text-[11px] text-slate-400">Boundaries</p>
                    <p className="mt-0.5 font-display text-sm font-bold text-teal-300">21</p>
                  </div>
                  <div className="rounded-xl border border-white/10 bg-white/[0.02] p-2.5">
                    <p className="text-[11px] text-slate-400">Run Rate</p>
                    <p className="mt-0.5 font-display text-sm font-bold text-blue-300">9.43</p>
                  </div>
                </div>
              </GlassCard>
            </motion.div>
          </div>
        </section>

        {/* Feature Grid */}
        <section className="px-4 py-14 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-7xl">
            <div className="mb-10 max-w-2xl">
              <h2 className="font-display text-2xl font-bold text-white sm:text-3xl">
                Built for Modern Cricket Operations
              </h2>
              <p className="mt-2 text-sm text-slate-400 sm:text-base">
                A modular foundation ready to scale into full tournament orchestration, player
                verification, and live scoring.
              </p>
            </div>

            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
              {features.map((feature, index) => {
                const Icon = feature.icon;
                return (
                  <GlassCard
                    key={feature.title}
                    hoverEffect
                    glow={feature.glow}
                    initial={{ opacity: 0, y: 16 }}
                    whileInView={{ opacity: 1, y: 0 }}
                    viewport={{ once: true }}
                    transition={{ duration: 0.35, delay: index * 0.06 }}
                    className="p-5"
                  >
                    <div
                      className={`inline-flex h-11 w-11 items-center justify-center rounded-xl border ${feature.accent}`}
                    >
                      <Icon className="h-5 w-5" />
                    </div>
                    <h3 className="mt-4 font-display text-base font-bold text-white">
                      {feature.title}
                    </h3>
                    <p className="mt-2 text-sm leading-relaxed text-slate-400">
                      {feature.description}
                    </p>
                  </GlassCard>
                );
              })}
            </div>
          </div>
        </section>
      </main>

      <Footer />
    </div>
  );
}

