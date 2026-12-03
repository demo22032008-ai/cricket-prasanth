import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { collection, doc, getDoc, getDocs, query, where } from 'firebase/firestore';
import {
  AlertCircle,
  ArrowLeft,
  BadgeCheck,
  BarChart3,
  MapPin,
  Shield,
  Trophy,
  Users,
} from 'lucide-react';
import { db } from '@/config/firebase';
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { GlassCard } from '@/components/ui/GlassCard';
import { LoadingSpinner } from '@/components/ui/LoadingSpinner';
import { PrimaryButton } from '@/components/ui/PrimaryButton';
import { UserAvatar } from '@/components/ui/UserAvatar';
import { VerificationStatusBadge } from '@/components/ui/VerificationStatusBadge';
import type { CricketTeam, TournamentApplication } from '@/types';

export function PublicTeamPage() {
  const { teamId } = useParams<{ teamId: string }>();
  const [team, setTeam] = useState<CricketTeam | null>(null);
  const [applications, setApplications] = useState<TournamentApplication[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    async function loadTeam() {
      if (!teamId || !db) {
        setError('Team not found.');
        setLoading(false);
        return;
      }

      try {
        const snap = await getDoc(doc(db, 'teams', teamId));
        if (!active) return;

        if (!snap.exists()) {
          setError('Team profile not found.');
          setLoading(false);
          return;
        }
        const data = { id: snap.id, ...(snap.data() as Omit<CricketTeam, 'id'>) };
        setTeam(data);

        const appsSnap = await getDocs(
          query(
            collection(db, 'tournamentApplications'),
            where('teamId', '==', teamId),
            where('status', '==', 'Approved')
          )
        );
        if (active) {
          setApplications(appsSnap.docs.map((d) => d.data() as TournamentApplication));
        }
      } catch {
        if (active) setError('Unable to load public team profile.');
      } finally {
        if (active) setLoading(false);
      }
    }
    loadTeam();
    return () => {
      active = false;
    };
  }, [teamId]);

  const verifiedRoster = (team?.roster ?? []).filter(
    (m) => m.verificationStatus === 'verified'
  );

  return (
    <DashboardLayout contentClassName="mx-auto max-w-4xl space-y-5">
      <Link
            to="/teams"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-emerald-500 dark:text-slate-400 dark:hover:text-emerald-400"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Community Teams
          </Link>

          {loading ? (
            <GlassCard className="p-12">
              <LoadingSpinner label="Loading public team profile..." />
            </GlassCard>
          ) : error || !team ? (
            <GlassCard className="p-8 text-center">
              <AlertCircle className="mx-auto h-10 w-10 text-amber-400" />
              <h1 className="mt-3 font-display text-lg font-bold text-slate-900 dark:text-white">
                {error ?? 'Team Not Found'}
              </h1>
              <div className="mt-4">
                <Link to="/teams">
                  <PrimaryButton size="sm" variant="secondary">
                    Browse Teams
                  </PrimaryButton>
                </Link>
              </div>
            </GlassCard>
          ) : (
            <div className="space-y-6">
              {/* Public Team Header */}
              <GlassCard className="p-6" glow="emerald">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div className="flex items-center gap-4">
                    <UserAvatar name={team.name} src={team.logoURL} size="xl" />
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
                          {team.name}
                        </h1>
                        {team.verificationStatus === 'verified' && (
                          <BadgeCheck className="h-5 w-5 text-emerald-500" />
                        )}
                      </div>
                      <p className="mt-0.5 font-mono text-xs text-emerald-600 dark:text-emerald-400">
                        Team ID: {team.id}
                      </p>
                      <div className="mt-1.5 flex flex-wrap items-center gap-3 text-xs text-slate-500 dark:text-slate-400">
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="h-3.5 w-3.5 text-teal-500" />
                          {team.town}
                        </span>
                        <span>•</span>
                        <span>{team.gameCategory || 'Cricket'}</span>
                        <span>•</span>
                        <span>
                          Leader:{' '}
                          {team.leaderPlayerId ? (
                            <Link
                              to={`/player/${team.leaderPlayerId}`}
                              className="font-semibold text-emerald-600 hover:underline dark:text-emerald-400"
                            >
                              {team.leaderName}
                            </Link>
                          ) : (
                            team.leaderName
                          )}
                        </span>
                      </div>
                    </div>
                  </div>

                  <VerificationStatusBadge status={team.verificationStatus} />
                </div>

                {team.description && (
                  <p className="mt-4 text-sm text-slate-600 dark:text-slate-300">
                    {team.description}
                  </p>
                )}
              </GlassCard>

              {/* Public Team Stats */}
              <GlassCard className="p-6" glow="teal">
                <h2 className="flex items-center gap-2 font-display text-sm font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  <BarChart3 className="h-4 w-4 text-teal-500" />
                  Public Team Statistics
                </h2>
                <div className="mt-4 grid grid-cols-3 gap-3 text-center">
                  <div className="rounded-xl border border-slate-200/80 bg-slate-50/80 p-3 dark:border-white/10 dark:bg-white/[0.02]">
                    <p className="text-xs text-slate-500 dark:text-slate-400">Verified Roster</p>
                    <p className="mt-1 font-display text-xl font-bold text-slate-900 dark:text-white">
                      {verifiedRoster.length}
                    </p>
                  </div>
                  <div className="rounded-xl border border-slate-200/80 bg-slate-50/80 p-3 dark:border-white/10 dark:bg-white/[0.02]">
                    <p className="text-xs text-slate-500 dark:text-slate-400">Matches</p>
                    <p className="mt-1 font-display text-xl font-bold text-slate-900 dark:text-white">
                      {team.matchesPlayed ?? 0}
                    </p>
                  </div>
                  <div className="rounded-xl border border-slate-200/80 bg-slate-50/80 p-3 dark:border-white/10 dark:bg-white/[0.02]">
                    <p className="text-xs text-slate-500 dark:text-slate-400">Tournaments</p>
                    <p className="mt-1 font-display text-xl font-bold text-slate-900 dark:text-white">
                      {applications.length}
                    </p>
                  </div>
                </div>
              </GlassCard>

              {/* Public Roster of Verified Players */}
              <GlassCard className="p-6" glow="blue">
                <h2 className="flex items-center gap-2 font-display text-sm font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  <Users className="h-4 w-4 text-emerald-500" />
                  Public Verified Roster ({verifiedRoster.length})
                </h2>

                {verifiedRoster.length === 0 ? (
                  <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
                    No verified players listed yet.
                  </p>
                ) : (
                  <div className="mt-4 grid gap-3 sm:grid-cols-2">
                    {verifiedRoster.map((m) => (
                      <Link
                        key={m.playerId}
                        to={`/player/${m.playerId}`}
                        className="flex items-center justify-between rounded-xl border border-slate-200/80 bg-slate-50/80 px-3.5 py-2.5 text-xs transition hover:border-emerald-400/50 dark:border-white/10 dark:bg-white/[0.02]"
                      >
                        <div className="flex items-center gap-2.5">
                          <UserAvatar name={m.displayName} src={m.photoURL} size="sm" />
                          <div>
                            <p className="font-semibold text-slate-900 dark:text-white">
                              {m.displayName}
                            </p>
                            <p className="font-mono text-[10px] text-slate-400">{m.playerId}</p>
                          </div>
                        </div>
                        <VerificationStatusBadge status={m.verificationStatus ?? 'verified'} />
                      </Link>
                    ))}
                  </div>
                )}
              </GlassCard>

              {/* Approved Tournament Participation */}
              <GlassCard className="p-6" glow="emerald">
                <h2 className="flex items-center gap-2 font-display text-sm font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  <Trophy className="h-4 w-4 text-emerald-500" />
                  Tournament Participation ({applications.length})
                </h2>
                {applications.length === 0 ? (
                  <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
                    No approved tournament history yet.
                  </p>
                ) : (
                  <div className="mt-4 space-y-2">
                    {applications.map((app) => (
                      <Link
                        key={app.applicationId}
                        to={`/tournaments/${app.tournamentId}`}
                        className="flex items-center justify-between rounded-xl border border-slate-200/80 bg-slate-50/80 px-4 py-2.5 text-xs transition hover:border-emerald-400/50 dark:border-white/10 dark:bg-white/[0.02]"
                      >
                        <span className="font-semibold text-slate-900 dark:text-white">
                          {app.tournamentName}
                        </span>
                        <span className="inline-flex items-center gap-1 font-semibold text-emerald-600 dark:text-emerald-400">
                          <Shield className="h-3.5 w-3.5" />
                          Approved ({app.roster.length} players)
                        </span>
                      </Link>
                    ))}
                  </div>
                )}
              </GlassCard>
            </div>
          )}
    </DashboardLayout>
  );
}

