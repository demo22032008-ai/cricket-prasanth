import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { collection, doc, onSnapshot, orderBy, query, where } from 'firebase/firestore';
import {
  ArrowRight,
  BadgeCheck,
  Calendar,
  MapPin,
  Trophy,
  Users,
  X,
} from 'lucide-react';
import { db } from '@/config/firebase';
import { Navbar } from '@/components/layout/Navbar';
import { Footer } from '@/components/layout/Footer';
import { GlassCard } from '@/components/ui/GlassCard';
import { PrimaryButton } from '@/components/ui/PrimaryButton';
import { UserAvatar } from '@/components/ui/UserAvatar';
import { VerificationStatusBadge } from '@/components/ui/VerificationStatusBadge';
import { formatKolkataDateTime } from '@/utils/player';
import type {
  CricketTeam,
  PublicPlayerProfile,
  SiteConfig,
  Tournament,
} from '@/types';

export function HomePage() {
  const [config, setConfig] = useState<SiteConfig>({
    websiteName: 'Cricket Community',
    welcomeMessage:
      'Connect with local cricket players, verified teams, and community tournaments.',
    aboutText:
      'Cricket Community brings together local players, verified digital player profiles, town teams, and tournament registrations in one place.',
    termsText:
      'Players must provide authentic profile details. Email, phone number, and date of birth remain private. Only Admins and Pro Admins can approve verifications and tournaments.',
  });

  const [players, setPlayers] = useState<PublicPlayerProfile[]>([]);
  const [teams, setTeams] = useState<CricketTeam[]>([]);
  const [tournaments, setTournaments] = useState<Tournament[]>([]);
  const [selectedTeam, setSelectedTeam] = useState<CricketTeam | null>(null);

  useEffect(() => {
    if (!db) return;

    const unsubCfg = onSnapshot(doc(db, 'siteConfig', 'public'), (snap) => {
      if (snap.exists()) {
        const d = snap.data() as Partial<SiteConfig>;
        setConfig((prev) => ({
          websiteName: d.websiteName || prev.websiteName,
          welcomeMessage: d.welcomeMessage || prev.welcomeMessage,
          aboutText: d.aboutText || prev.aboutText,
          termsText: d.termsText || prev.termsText,
        }));
      }
    });

    const unsubPlayers = onSnapshot(collection(db, 'publicPlayers'), (snap) => {
      setPlayers(
        snap.docs
          .map((d) => d.data() as PublicPlayerProfile)
          .filter((p) => p.isActive !== false)
      );
    });

    const unsubTeams = onSnapshot(collection(db, 'teams'), (snap) => {
      setTeams(
        snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<CricketTeam, 'id'>) }))
      );
    });

    const unsubTournaments = onSnapshot(
      query(
        collection(db, 'tournaments'),
        where('isPublished', '==', true),
        orderBy('createdAt', 'desc')
      ),
      (snap) => {
        setTournaments(snap.docs.map((d) => d.data() as Tournament));
      }
    );

    return () => {
      unsubCfg();
      unsubPlayers();
      unsubTeams();
      unsubTournaments();
    };
  }, []);

  return (
    <div className="flex min-h-screen flex-col bg-pitch-grid">
      <Navbar />

      <main className="mx-auto w-full max-w-7xl flex-1 space-y-12 px-4 py-10 sm:px-6 lg:px-8">
        {/* 1. Welcome Section + 2. Total Registered Users */}
        <section className="text-center space-y-5">
          <h1 className="font-display text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white sm:text-5xl">
            Welcome to{' '}
            <span className="bg-gradient-to-r from-emerald-500 to-teal-400 bg-clip-text text-transparent">
              {config.websiteName}
            </span>
          </h1>
          <p className="mx-auto max-w-2xl text-sm leading-relaxed text-slate-600 dark:text-slate-300 sm:text-base">
            {config.welcomeMessage}
          </p>

          <div className="mx-auto inline-flex items-center gap-3 rounded-2xl border border-emerald-400/30 bg-emerald-500/10 px-6 py-3 backdrop-blur-xl">
            <Users className="h-5 w-5 text-emerald-500" />
            <div className="text-left">
              <p className="text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Total Registered Users
              </p>
              <p className="font-display text-2xl font-extrabold text-slate-900 dark:text-white">
                {players.length}
              </p>
            </div>
          </div>
        </section>

        {/* 3. Public Player List */}
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
              Players
            </h2>
            <Link
              to="/players"
              className="text-xs font-semibold text-emerald-600 hover:underline dark:text-emerald-400"
            >
              View All Players →
            </Link>
          </div>

          {players.length === 0 ? (
            <GlassCard className="p-6 text-center text-xs text-slate-500">
              No public player profiles yet.
            </GlassCard>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {players.slice(0, 8).map((p) => (
                <Link key={p.playerId} to={`/player/${p.playerId}`}>
                  <GlassCard hoverEffect glow="emerald" className="p-4">
                    <div className="flex items-center gap-3">
                      <UserAvatar name={p.displayName} src={p.photoURL} size="md" />
                      <div className="min-w-0">
                        <p className="flex items-center gap-1 truncate text-sm font-bold text-slate-900 dark:text-white">
                          {p.displayName}
                          {p.verificationStatus === 'verified' && (
                            <BadgeCheck className="h-4 w-4 shrink-0 text-emerald-500" />
                          )}
                        </p>
                        <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                          {p.teamName || 'Unassigned'}
                        </p>
                      </div>
                    </div>
                  </GlassCard>
                </Link>
              ))}
            </div>
          )}
        </section>

        {/* 4. Public Team List */}
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
              Teams
            </h2>
            <Link
              to="/teams"
              className="text-xs font-semibold text-emerald-600 hover:underline dark:text-emerald-400"
            >
              View All Teams →
            </Link>
          </div>

          {teams.length === 0 ? (
            <GlassCard className="p-6 text-center text-xs text-slate-500">
              No teams registered yet.
            </GlassCard>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {teams.slice(0, 6).map((t) => (
                <GlassCard
                  key={t.id}
                  hoverEffect
                  glow="teal"
                  onClick={() => setSelectedTeam(t)}
                  className="cursor-pointer p-4"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-3 min-w-0">
                      <UserAvatar name={t.name} src={t.logoURL} size="md" />
                      <div className="min-w-0">
                        <p className="truncate text-sm font-bold text-slate-900 dark:text-white">
                          {t.name}
                        </p>
                        <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                          Leader: {t.leaderName || 'TBD'} • {t.roster?.length ?? 0} players
                        </p>
                      </div>
                    </div>
                    <VerificationStatusBadge status={t.verificationStatus} />
                  </div>
                </GlassCard>
              ))}
            </div>
          )}
        </section>

        {/* 5. Tournament List */}
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
              Tournaments
            </h2>
            <Link
              to="/tournaments"
              className="text-xs font-semibold text-emerald-600 hover:underline dark:text-emerald-400"
            >
              View All Tournaments →
            </Link>
          </div>

          {tournaments.length === 0 ? (
            <GlassCard className="p-6 text-center text-xs text-slate-500">
              No published tournaments yet.
            </GlassCard>
          ) : (
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              {tournaments.slice(0, 6).map((t) => (
                <GlassCard key={t.tournamentId} hoverEffect glow="emerald" className="p-5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-3 min-w-0">
                      <UserAvatar name={t.tournamentName} src={t.bannerUrl} size="md" />
                      <div className="min-w-0">
                        <h3 className="truncate font-display text-sm font-bold text-slate-900 dark:text-white">
                          {t.tournamentName}
                        </h3>
                        <p className="flex items-center gap-1 text-xs text-slate-500">
                          <MapPin className="h-3 w-3 text-teal-500" />
                          {t.location}
                        </p>
                      </div>
                    </div>
                    <span className="rounded-full border border-emerald-400/30 bg-emerald-500/10 px-2.5 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                      {t.status}
                    </span>
                  </div>

                  <div className="mt-3 space-y-1 text-xs text-slate-500 dark:text-slate-400">
                    <p className="flex items-center gap-1">
                      <Calendar className="h-3 w-3 text-blue-500" />
                      Deadline: {formatKolkataDateTime(t.registrationCloseAt)}
                    </p>
                    <p className="flex items-center gap-1">
                      <Trophy className="h-3 w-3 text-emerald-500" />
                      {t.registeredTeamsCount} / {t.maxTeams} teams
                    </p>
                  </div>

                  <div className="mt-4">
                    <Link to={`/tournaments/${t.tournamentId}`}>
                      <PrimaryButton
                        size="sm"
                        variant="secondary"
                        fullWidth
                        rightIcon={<ArrowRight className="h-3.5 w-3.5" />}
                      >
                        View Details
                      </PrimaryButton>
                    </Link>
                  </div>
                </GlassCard>
              ))}
            </div>
          )}
        </section>

        {/* 6. About Section & 7. Terms and Conditions */}
        <section className="grid gap-6 md:grid-cols-2">
          <GlassCard className="p-6" glow="teal">
            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
              About
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
              {config.aboutText}
            </p>
          </GlassCard>

          <GlassCard className="p-6" glow="blue">
            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
              Terms and Conditions
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
              {config.termsText}
            </p>
          </GlassCard>
        </section>
      </main>

      <Footer />

      {/* Public Team Roster Modal */}
      {selectedTeam && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            onClick={() => setSelectedTeam(null)}
            className="fixed inset-0 bg-black/70 backdrop-blur-sm"
          />
          <div className="relative z-10 max-h-[85vh] w-full max-w-md overflow-y-auto rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-white/15 dark:bg-[#07101f]">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-white/10">
              <div className="flex items-center gap-3">
                <UserAvatar name={selectedTeam.name} src={selectedTeam.logoURL} size="md" />
                <div>
                  <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                    {selectedTeam.name}
                  </h3>
                  <p className="text-xs text-slate-500">
                    Team Leader: {selectedTeam.leaderName || 'TBD'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedTeam(null)}
                className="rounded-lg p-1 text-slate-400 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-2">
              {(selectedTeam.roster ?? []).map((m) => (
                <div
                  key={m.playerId}
                  className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-white/10 dark:bg-white/[0.03]"
                >
                  <div className="flex items-center gap-2">
                    <UserAvatar name={m.displayName} src={m.photoURL} size="sm" />
                    <span className="font-semibold text-slate-900 dark:text-white">
                      {m.displayName}
                    </span>
                  </div>
                  <VerificationStatusBadge
                    status={m.verificationStatus ?? 'not_verified'}
                  />
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
