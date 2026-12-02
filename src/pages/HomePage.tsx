import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ArrowRight, BadgeCheck, Shield, Sparkles, Trophy, Users } from 'lucide-react';
import { Navbar } from '@/components/layout/Navbar';
import { Footer } from '@/components/layout/Footer';
import { GlassCard } from '@/components/ui/GlassCard';
import { PrimaryButton } from '@/components/ui/PrimaryButton';
import { useAuth } from '@/hooks/useAuth';

const highlights = [
  {
    title: 'Verified Player Profiles',
    description:
      'Create your digital cricket profile with photo upload, dynamic age, and admin verification.',
    icon: BadgeCheck,
  },
  {
    title: 'Town Teams & Leaders',
    description:
      'Approved Team Leaders build local squads and invite verified players to join their roster.',
    icon: Users,
  },
  {
    title: 'Privacy & Role Security',
    description:
      'Protected by Firebase Authentication, Cloud Functions, and Firestore Security Rules.',
    icon: Shield,
  },
];

export function HomePage() {
  const { user } = useAuth();

  return (
    <div className="flex min-h-screen flex-col bg-pitch-grid">
      <Navbar />

      <main className="flex-1">
        <section className="px-4 pb-16 pt-14 sm:px-6 sm:pt-20 lg:px-8">
          <div className="mx-auto max-w-5xl text-center">
            <motion.div
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.45 }}
            >
              <div className="inline-flex items-center gap-2 rounded-full border border-emerald-400/30 bg-emerald-500/10 px-3.5 py-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                <Sparkles className="h-3.5 w-3.5" />
                <span>Cricket Community Platform</span>
              </div>

              <h1 className="mt-6 font-display text-4xl font-extrabold tracking-tight text-slate-900 dark:text-white sm:text-5xl lg:text-6xl">
                Your Verified{' '}
                <span className="bg-gradient-to-r from-emerald-500 via-teal-500 to-emerald-400 bg-clip-text text-transparent">
                  Cricket Identity &amp; Squad
                </span>
              </h1>

              <p className="mx-auto mt-5 max-w-2xl text-base leading-relaxed text-slate-600 dark:text-slate-300 sm:text-lg">
                Connect with local cricket players, manage your verified player profile, and join
                official town teams in a modern dark &amp; light experience.
              </p>

              <div className="mt-8 flex flex-wrap items-center justify-center gap-4">
                {user ? (
                  <Link to="/profile">
                    <PrimaryButton size="lg" rightIcon={<ArrowRight className="h-4 w-4" />}>
                      Open My Profile
                    </PrimaryButton>
                  </Link>
                ) : (
                  <>
                    <Link to="/register">
                      <PrimaryButton size="lg" rightIcon={<ArrowRight className="h-4 w-4" />}>
                        Join Community
                      </PrimaryButton>
                    </Link>
                    <Link to="/login">
                      <PrimaryButton variant="secondary" size="lg">
                        Sign In
                      </PrimaryButton>
                    </Link>
                  </>
                )}
                <Link to="/players">
                  <PrimaryButton variant="secondary" size="lg" leftIcon={<Trophy className="h-4 w-4 text-emerald-500" />}>
                    Browse Players
                  </PrimaryButton>
                </Link>
              </div>
            </motion.div>

            <div className="mt-14 grid gap-5 text-left md:grid-cols-3">
              {highlights.map((item) => {
                const Icon = item.icon;
                return (
                  <GlassCard key={item.title} hoverEffect glow="emerald" className="p-6">
                    <div className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-emerald-400/25 bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
                      <Icon className="h-5 w-5" />
                    </div>
                    <h2 className="mt-4 font-display text-base font-bold text-slate-900 dark:text-white">
                      {item.title}
                    </h2>
                    <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                      {item.description}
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
