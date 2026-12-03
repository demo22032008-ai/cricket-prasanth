import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { collection, doc, onSnapshot, query, where } from 'firebase/firestore';
import {
  Activity,
  ArrowRight,
  BadgeCheck,
  Calendar,
  ChevronRight,
  ShieldCheck,
  Trophy,
  Users,
} from 'lucide-react';
import { db } from '@/config/firebase';
import { useAuth } from '@/hooks/useAuth';
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { HeroCarousel, type HeroSlide } from '@/components/home/HeroCarousel';
import { GlassCard } from '@/components/ui/GlassCard';
import { PrimaryButton } from '@/components/ui/PrimaryButton';
import { UserAvatar } from '@/components/ui/UserAvatar';
import type {
  CricketTeam,
  PublicPlayerProfile,
  SiteConfig,
  Tournament,
} from '@/types';

function formatShortTournamentDate(iso?: string): string {
  if (!iso) return 'TBD';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'Asia/Kolkata',
  });
}

function getTournamentBadgeStyle(statusLabel: string): string {
  switch (statusLabel) {
    case 'Registration Open':
      return 'border-[#00E6A0] bg-[#00E6A0] text-[#020B16] shadow-[0_0_14px_-4px_rgba(0,230,160,0.65)]';
    case 'Registration Closed':
      return 'border-rose-400/40 bg-rose-500/15 text-rose-700 dark:text-rose-300';
    case 'Upcoming':
      return 'border-cyan-400/40 bg-cyan-500/15 text-cyan-700 dark:text-cyan-300';
    default:
      return 'border-amber-400/40 bg-amber-500/15 text-amber-700 dark:text-amber-300';
  }
}

export function HomePage() {
  const { user } = useAuth();

  const [config, setConfig] = useState<SiteConfig>({
    websiteName: 'Cricket Community',
    welcomeMessage:
      'Connect with local cricket players, verified teams, and exciting tournaments.',
    aboutText:
      'Cricket Community brings together local players, verified digital player profiles, town teams, and tournament registrations in one place.',
    termsText:
      'Players must provide authentic profile details. Email, phone number, and date of birth remain private. Only Admins and Pro Admins can approve verifications and tournaments.',
  });

  const [players, setPlayers] = useState<PublicPlayerProfile[]>([]);
  const [teams, setTeams] = useState<CricketTeam[]>([]);
  const [tournaments, setTournaments] = useState<Tournament[]>([]);

  useEffect(() => {
    if (!db) return;

    const unsubCfg = onSnapshot(
      doc(db, 'siteConfig', 'public'),
      (snap) => {
        if (snap.exists()) {
          const d = snap.data() as Partial<SiteConfig>;
          setConfig((prev) => ({
            websiteName: d.websiteName || prev.websiteName,
            welcomeMessage: d.welcomeMessage || prev.welcomeMessage,
            aboutText: d.aboutText || prev.aboutText,
            termsText: d.termsText || prev.termsText,
          }));
        }
      },
      () => {}
    );

    const unsubPlayers = onSnapshot(
      collection(db, 'publicPlayers'),
      (snap) => {
        setPlayers(
          snap.docs
            .map((d) => d.data() as PublicPlayerProfile)
            .filter((p) => p.isActive !== false)
        );
      },
      () => {}
    );

    const unsubTeams = onSnapshot(
      collection(db, 'teams'),
      (snap) => {
        setTeams(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<CricketTeam, 'id'>) }))
        );
      },
      () => {}
    );

    const unsubTournaments = onSnapshot(
      query(collection(db, 'tournaments'), where('isPublished', '==', true)),
      (snap) => {
        const list = snap.docs.map((d) => d.data() as Tournament);
        list.sort((a, b) =>
          String(a.tournamentStartDate ?? '').localeCompare(String(b.tournamentStartDate ?? ''))
        );
        setTournaments(list);
      },
      () => {}
    );

    return () => {
      unsubCfg();
      unsubPlayers();
      unsubTeams();
      unsubTournaments();
    };
  }, []);

  const totalMatchesPlayed = useMemo(() => {
    const teamMatches = teams.reduce((sum, t) => sum + (t.matchesPlayed ?? 0), 0);
    const playerMatches = players.reduce((sum, p) => sum + (p.matchesPlayed ?? 0), 0);
    return Math.max(teamMatches, playerMatches);
  }, [teams, players]);

  const upcomingTournaments = useMemo(() => {
    const now = Date.now();
    return tournaments.filter((t) => {
      if (t.status === 'Completed' || t.status === 'Cancelled' || t.status === 'Draft') {
        return false;
      }
      if (t.tournamentEndDate) {
        const endMs = new Date(t.tournamentEndDate).getTime();
        if (!Number.isNaN(endMs) && endMs < now) return false;
      }
      return true;
    });
  }, [tournaments]);

  const featuredTeams = useMemo(() => {
    const sorted = [...teams].sort((a, b) => {
      if (a.verificationStatus === 'verified' && b.verificationStatus !== 'verified') return -1;
      if (b.verificationStatus === 'verified' && a.verificationStatus !== 'verified') return 1;
      return (b.roster?.length ?? 0) - (a.roster?.length ?? 0);
    });
    return sorted.slice(0, 6);
  }, [teams]);

  const heroSlides: HeroSlide[] = useMemo(
    () => [
      {
        id: 'slide-batsman',
        imageUrl: '/images/hero-cricket-1.jpg',
        imageAlt: 'Cricket batsman under stadium floodlights',
        headingPrefix: 'Welcome to',
        headingHighlight: config.websiteName,
        subheading: config.welcomeMessage,
        ctaLabel: 'Explore Teams',
        ctaTo: '/teams',
      },
      {
        id: 'slide-bowler',
        imageUrl: '/images/hero-cricket-2.jpg',
        imageAlt: 'Cricket fast bowler on floodlit turf pitch',
        headingPrefix: 'Welcome to',
        headingHighlight: config.websiteName,
        subheading:
          'Build verified squads, invite certified local players, and compete in official community leagues.',
        ctaLabel: 'Explore Teams',
        ctaTo: '/teams',
      },
      {
        id: 'slide-trophy',
        imageUrl: '/images/hero-cricket-3.jpg',
        imageAlt: 'Cricket championship trophy and stumps on turf pitch',
        headingPrefix: 'Welcome to',
        headingHighlight: config.websiteName,
        subheading:
          'Follow live tournament registrations, player stats, and verified club standings across your town.',
        ctaLabel: 'Explore Teams',
        ctaTo: '/teams',
      },
    ],
    [config.websiteName, config.welcomeMessage]
  );

  const statCards = [
    {
      label: 'Total Players',
      value: players.length,
      icon: Users,
      iconClass: 'text-emerald-600 dark:text-[#00E6A0]',
    },
    {
      label: 'Teams',
      value: teams.length,
      icon: ShieldCheck,
      iconClass: 'text-emerald-600 dark:text-[#00E6A0]',
    },
    {
      label: 'Tournaments',
      value: tournaments.length,
      icon: Trophy,
      iconClass: 'text-amber-500 dark:text-amber-400',
    },
    {
      label: 'Matches Played',
      value: totalMatchesPlayed,
      icon: Activity,
      iconClass: 'text-emerald-600 dark:text-[#00E6A0]',
    },
  ];

  return (
    <DashboardLayout>
      <div className="space-y-6 sm:space-y-8">
        {/* 1. Sports Hero Carousel */}
        <HeroCarousel slides={heroSlides} />

        {/* 2. Four Live Firestore Statistics Cards (2-col Mobile/Tablet, 4-col Desktop) */}
        <section aria-label="Community statistics" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {statCards.map((stat) => {
            const Icon = stat.icon;
            return (
              <div
                key={stat.label}
                className="relative flex items-center gap-3.5 overflow-hidden rounded-2xl border border-slate-200/90 bg-white/90 px-4 py-4 shadow-[0_8px_24px_rgba(15,23,42,0.06)] backdrop-blur-xl transition hover:border-[#00E6A0]/45 dark:border-[#00E6A0]/25 dark:bg-gradient-to-br dark:from-[#0B1B30] dark:to-[#05121E] dark:shadow-[0_0_28px_-14px_rgba(0,230,160,0.45)] sm:px-5"
              >
                <div className="pointer-events-none absolute -right-4 -bottom-4 h-16 w-16 rounded-full bg-[#00E6A0]/10 blur-xl" />
                <Icon className={`h-9 w-9 shrink-0 ${stat.iconClass}`} />
                <div className="min-w-0">
                  <p className="font-display text-2xl font-extrabold leading-none text-slate-900 dark:text-[#F4F8FF] sm:text-3xl">
                    {stat.value}
                  </p>
                  <p className="mt-1 truncate text-xs font-medium text-slate-500 dark:text-[#A7B5CC]">
                    {stat.label}
                  </p>
                </div>
              </div>
            );
          })}
        </section>

        {/* 3. Featured Teams Section (Horizontal cards on mobile matching reference, grid on sm+/lg+) */}
        <section className="space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 font-display text-base font-bold text-slate-900 dark:text-[#F4F8FF] sm:text-xl">
              <Trophy className="h-4.5 w-4.5 text-emerald-600 dark:text-[#00E6A0]" />
              <span>Featured Teams</span>
            </h2>
            <Link
              to="/teams"
              className="shrink-0 text-xs font-semibold text-emerald-600 transition hover:underline dark:text-[#00E6A0]"
            >
              View All Teams →
            </Link>
          </div>

          {featuredTeams.length === 0 ? (
            <GlassCard className="p-6 text-center text-xs text-slate-500 dark:text-[#A7B5CC]">
              No teams registered yet.
            </GlassCard>
          ) : (
            <div className="-mx-4 flex snap-x snap-mandatory gap-2.5 overflow-x-auto px-4 pb-1 scrollbar-hide sm:mx-0 sm:grid sm:grid-cols-3 sm:gap-3.5 sm:overflow-visible sm:px-0 sm:pb-0 lg:grid-cols-3">
              {featuredTeams.map((t) => (
                <Link
                  key={t.id}
                  to={`/team/${t.id}`}
                  className="w-[128px] shrink-0 snap-start sm:w-auto"
                >
                  <GlassCard
                    hoverEffect
                    glow="emerald"
                    className="flex h-full flex-col items-center justify-center p-3.5 text-center dark:border-[#00E6A0]/25 dark:bg-[#071526]/90 sm:p-5"
                  >
                    <UserAvatar name={t.name} src={t.logoURL} size="lg" />
                    <div className="mt-2.5 flex max-w-full items-center justify-center gap-1">
                      <h3 className="truncate font-display text-xs font-bold text-slate-900 dark:text-[#F4F8FF] sm:text-sm">
                        {t.name}
                      </h3>
                      {t.verificationStatus === 'verified' && (
                        <BadgeCheck className="h-3.5 w-3.5 shrink-0 text-emerald-500 dark:text-[#00E6A0]" />
                      )}
                    </div>
                    <p className="mt-0.5 line-clamp-1 text-[11px] text-slate-500 dark:text-[#A7B5CC]">
                      {t.town || t.description || `Leader: ${t.leaderName}`}
                    </p>
                  </GlassCard>
                </Link>
              ))}
            </div>
          )}
        </section>

        {/* 4. Upcoming Tournaments Section (Horizontal mobile card layout matching reference) */}
        <section className="space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 font-display text-base font-bold text-slate-900 dark:text-[#F4F8FF] sm:text-xl">
              <Calendar className="h-4.5 w-4.5 text-emerald-600 dark:text-[#00E6A0]" />
              <span>Upcoming Tournaments</span>
            </h2>
            <Link
              to="/tournaments"
              className="shrink-0 text-xs font-semibold text-emerald-600 transition hover:underline dark:text-[#00E6A0]"
            >
              View All →
            </Link>
          </div>

          {upcomingTournaments.length === 0 ? (
            <GlassCard className="p-6 text-center text-xs text-slate-500 dark:text-[#A7B5CC]">
              No upcoming tournaments scheduled right now.
            </GlassCard>
          ) : (
            <div className="grid gap-3.5 lg:grid-cols-2">
              {upcomingTournaments.slice(0, 6).map((t) => {
                const displayStatus = t.registrationLocked ? 'Registration Closed' : t.status;
                return (
                  <Link
                    key={t.tournamentId}
                    to={`/tournaments/${t.tournamentId}`}
                    className="group block"
                  >
                    <GlassCard
                      hoverEffect
                      glow="teal"
                      className="flex items-center gap-3.5 overflow-hidden p-3 dark:border-[#00E6A0]/25 dark:bg-gradient-to-r dark:from-[#0B1B30] dark:via-[#071526] dark:to-[#071526] sm:gap-4 sm:p-4"
                    >
                      {/* Thumbnail on the left */}
                      <div className="relative h-24 w-28 shrink-0 overflow-hidden rounded-xl border border-slate-200/80 bg-[#0B1B30] dark:border-[#00E6A0]/20 sm:h-28 sm:w-32">
                        {t.bannerUrl ? (
                          <img
                            src={t.bannerUrl}
                            alt={t.tournamentName}
                            loading="lazy"
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-[#0F2442] to-[#040E1C] text-amber-400">
                            <Trophy className="h-9 w-9" />
                          </div>
                        )}
                      </div>

                      {/* Details on the right */}
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <h3 className="truncate font-display text-sm font-bold text-slate-900 dark:text-[#F4F8FF] sm:text-base">
                          {t.tournamentName}
                        </h3>
                        <p className="flex items-center gap-1.5 truncate text-xs text-slate-500 dark:text-[#A7B5CC]">
                          <Calendar className="h-3.5 w-3.5 shrink-0 text-emerald-500 dark:text-[#00E6A0]" />
                          <span className="truncate">
                            {formatShortTournamentDate(t.tournamentStartDate)} • {t.location}
                          </span>
                        </p>
                        <div>
                          <span
                            className={`inline-block rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${getTournamentBadgeStyle(
                              displayStatus
                            )}`}
                          >
                            {displayStatus}
                          </span>
                        </div>
                      </div>

                      {/* Circular Arrow Button */}
                      <div
                        aria-hidden="true"
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-slate-200 bg-slate-100/80 text-slate-700 transition group-hover:border-[#00E6A0]/60 group-hover:text-[#00E6A0] dark:border-white/20 dark:bg-[#0B1B30]/80 dark:text-[#F4F8FF]"
                      >
                        <ChevronRight className="h-4 w-4" />
                      </div>
                    </GlassCard>
                  </Link>
                );
              })}
            </div>
          )}
        </section>

        {/* 5. Promotional Join Community Banner (Dark Teal-Emerald Glass + Bright Emerald CTA) */}
        <section>
          <div className="relative overflow-hidden rounded-2xl border border-[#00E6A0]/35 bg-gradient-to-r from-[#072B29] via-[#0B3A33] to-[#071D28] p-4 shadow-[0_14px_40px_-14px_rgba(0,230,160,0.4)] sm:rounded-3xl sm:p-6">
            <div className="pointer-events-none absolute -right-10 -top-10 h-40 w-40 rounded-full bg-[#00E6A0]/15 blur-2xl" />
            <div className="relative flex flex-wrap items-center justify-between gap-4">
              <div className="flex min-w-0 items-center gap-3.5">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#00E6A0]/15 text-[#00E6A0]">
                  <Users className="h-6 w-6" />
                </div>
                <div className="min-w-0">
                  <h2 className="font-display text-sm font-extrabold tracking-tight text-[#F4F8FF] sm:text-lg">
                    Join the Cricket Community Today
                  </h2>
                  <p className="mt-0.5 text-xs text-[#A7C4BE] sm:text-sm">
                    Be a part of our growing cricket family!
                  </p>
                </div>
              </div>

              <Link to={user ? '/profile' : '/register'} className="shrink-0">
                <PrimaryButton
                  size="sm"
                  className="!rounded-full !bg-gradient-to-r !from-[#00E6A0] !to-[#00FFC3] px-4 py-2 !text-[#020B16] font-bold shadow-[0_0_20px_-4px_rgba(0,230,160,0.75)] hover:brightness-105 sm:px-5 sm:py-2.5"
                  rightIcon={<ArrowRight className="h-3.5 w-3.5" />}
                >
                  {user ? 'Go to My Profile' : 'Join Now'}
                </PrimaryButton>
              </Link>
            </div>
          </div>
        </section>

        {/* 6. About & Terms Summary */}
        <section className="grid gap-5 md:grid-cols-2">
          <GlassCard className="p-5 sm:p-6 dark:border-[#00E6A0]/20 dark:bg-[#071526]/85" glow="teal">
            <h2 className="font-display text-base font-bold text-slate-900 dark:text-[#F4F8FF] sm:text-lg">
              About
            </h2>
            <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-[#A7B5CC] sm:text-sm">
              {config.aboutText}
            </p>
          </GlassCard>

          <GlassCard className="p-5 sm:p-6 dark:border-[#00E6A0]/20 dark:bg-[#071526]/85" glow="blue">
            <h2 className="font-display text-base font-bold text-slate-900 dark:text-[#F4F8FF] sm:text-lg">
              Terms and Conditions
            </h2>
            <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-[#A7B5CC] sm:text-sm">
              {config.termsText}
            </p>
          </GlassCard>
        </section>
      </div>
    </DashboardLayout>
  );
}
