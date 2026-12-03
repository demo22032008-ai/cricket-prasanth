import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { collection, doc, getDoc, getDocs, query, where } from 'firebase/firestore';
import {
  AlertCircle,
  ArrowLeft,
  BadgeCheck,
  BarChart3,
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
import { DigitalPlayerCard } from '@/components/profile/DigitalPlayerCard';
import { useAuth } from '@/hooks/useAuth';
import { calculateAge } from '@/utils/player';
import type { PublicPlayerProfile, TournamentApplication } from '@/types';

export function PublicPlayerPage() {
  const { playerId } = useParams<{ playerId: string }>();
  const { profile: ownProfile } = useAuth();

  const [publicPlayer, setPublicPlayer] = useState<PublicPlayerProfile | null>(null);
  const [tournamentsPlayed, setTournamentsPlayed] = useState<TournamentApplication[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    async function fetchPublicPlayer() {
      if (!playerId) {
        setError('Invalid player ID.');
        setLoading(false);
        return;
      }

      if (!db) {
        setError('Firestore is not configured.');
        setLoading(false);
        return;
      }

      try {
        const snap = await getDoc(doc(db, 'publicPlayers', playerId));
        if (!active) return;

        if (!snap.exists()) {
          setError('Player profile not found.');
          setLoading(false);
          return;
        }

        const data = snap.data() as PublicPlayerProfile;
        if (data.isActive === false) {
          setError('This player account is no longer active.');
          setLoading(false);
          return;
        }
        setPublicPlayer(data);

        // Fetch approved tournament participation without exposing private fields
        const appsSnap = await getDocs(
          query(collection(db, 'tournamentApplications'), where('status', '==', 'Approved'))
        );
        if (active) {
          const matched = appsSnap.docs
            .map((d) => d.data() as TournamentApplication)
            .filter((app) => app.roster?.some((m) => m.playerId === data.playerId));
          setTournamentsPlayed(matched);
        }
      } catch {
        if (active) {
          setError('Unable to load public player profile.');
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    fetchPublicPlayer();
    return () => {
      active = false;
    };
  }, [playerId]);

  const displayAge =
    publicPlayer?.age !== undefined && publicPlayer?.age !== null
      ? publicPlayer.age
      : ownProfile?.playerId === playerId
        ? calculateAge(ownProfile?.dateOfBirth)
        : null;

  return (
    <DashboardLayout contentClassName="mx-auto max-w-4xl space-y-5">
      <Link
            to="/players"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-emerald-500 dark:text-slate-400 dark:hover:text-emerald-400"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Search Players
          </Link>

          {loading ? (
            <GlassCard className="p-12">
              <LoadingSpinner label="Loading public player profile..." />
            </GlassCard>
          ) : error || !publicPlayer ? (
            <GlassCard className="p-8 text-center">
              <AlertCircle className="mx-auto h-10 w-10 text-amber-400" />
              <h1 className="mt-3 font-display text-lg font-bold text-slate-900 dark:text-white">
                {error ?? 'Player Not Found'}
              </h1>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                This profile may belong to an unregistered or deactivated Player ID.
              </p>
              <div className="mt-5">
                <Link to="/players">
                  <PrimaryButton variant="secondary" size="sm">
                    Search Players
                  </PrimaryButton>
                </Link>
              </div>
            </GlassCard>
          ) : (
            <div className="grid gap-6 lg:grid-cols-12">
              {/* Left: View-Only Player Info & Stats */}
              <div className="space-y-5 lg:col-span-7">
                <GlassCard className="p-6" glow="emerald">
                  <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200/80 pb-5 dark:border-white/10">
                    <div className="flex items-center gap-4">
                      <UserAvatar
                        name={publicPlayer.displayName}
                        src={publicPlayer.photoURL}
                        size="xl"
                      />
                      <div>
                        <div className="flex items-center gap-2">
                          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
                            {publicPlayer.displayName}
                          </h1>
                          {publicPlayer.verificationStatus === 'verified' && (
                            <BadgeCheck className="h-5 w-5 text-emerald-500" />
                          )}
                        </div>
                        <p className="mt-0.5 font-mono text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                          {publicPlayer.playerId}
                        </p>
                      </div>
                    </div>

                    <VerificationStatusBadge status={publicPlayer.verificationStatus} />
                  </div>

                  {/* Public Player Information Grid (never displays DOB, phone, email, or Aadhaar) */}
                  <div className="mt-5">
                    <h2 className="flex items-center gap-2 font-display text-sm font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      <Shield className="h-4 w-4 text-emerald-500" />
                      Player Information (View Only)
                    </h2>

                    <dl className="mt-3 grid gap-3 sm:grid-cols-2">
                      {displayAge !== null && (
                        <div className="rounded-xl border border-slate-200/80 bg-slate-50/80 px-3.5 py-2.5 dark:border-white/10 dark:bg-white/[0.02]">
                          <dt className="text-[11px] text-slate-500 dark:text-slate-400">Age</dt>
                          <dd className="mt-0.5 text-sm font-semibold text-slate-900 dark:text-white">
                            {displayAge} years
                          </dd>
                        </div>
                      )}
                      <div className="rounded-xl border border-slate-200/80 bg-slate-50/80 px-3.5 py-2.5 dark:border-white/10 dark:bg-white/[0.02]">
                        <dt className="text-[11px] text-slate-500 dark:text-slate-400">Game</dt>
                        <dd className="mt-0.5 text-sm font-semibold text-slate-900 dark:text-white">
                          {publicPlayer.gameName || 'Cricket'}
                        </dd>
                      </div>
                      <div className="rounded-xl border border-slate-200/80 bg-slate-50/80 px-3.5 py-2.5 dark:border-white/10 dark:bg-white/[0.02]">
                        <dt className="text-[11px] text-slate-500 dark:text-slate-400">
                          Game ID / Handle
                        </dt>
                        <dd className="mt-0.5 font-mono text-sm font-semibold text-slate-900 dark:text-white">
                          {publicPlayer.username || publicPlayer.playerId}
                        </dd>
                      </div>
                      {publicPlayer.cricketRoles && publicPlayer.cricketRoles.length > 0 && (
                        <div className="rounded-xl border border-slate-200/80 bg-slate-50/80 px-3.5 py-2.5 dark:border-white/10 dark:bg-white/[0.02]">
                          <dt className="text-[11px] text-slate-500 dark:text-slate-400">
                            Game Role
                          </dt>
                          <dd className="mt-0.5 text-sm font-semibold text-slate-900 dark:text-white">
                            {publicPlayer.cricketRoles.join(', ')}
                          </dd>
                        </div>
                      )}
                      <div className="rounded-xl border border-slate-200/80 bg-slate-50/80 px-3.5 py-2.5 dark:border-white/10 dark:bg-white/[0.02]">
                        <dt className="text-[11px] text-slate-500 dark:text-slate-400">
                          Current Team
                        </dt>
                        <dd className="mt-0.5 flex items-center gap-1.5 text-sm font-semibold text-slate-900 dark:text-white">
                          <Users className="h-3.5 w-3.5 text-teal-500" />
                          {publicPlayer.teamName || 'Free Agent'}
                        </dd>
                      </div>
                      {(publicPlayer.battingStyle || publicPlayer.bowlingStyle) && (
                        <div className="rounded-xl border border-slate-200/80 bg-slate-50/80 px-3.5 py-2.5 dark:border-white/10 dark:bg-white/[0.02]">
                          <dt className="text-[11px] text-slate-500 dark:text-slate-400">
                            Playing Style
                          </dt>
                          <dd className="mt-0.5 text-sm font-semibold text-slate-900 dark:text-white">
                            {[publicPlayer.battingStyle, publicPlayer.bowlingStyle]
                              .filter(Boolean)
                              .join(' • ')}
                          </dd>
                        </div>
                      )}
                    </dl>
                  </div>
                </GlassCard>

                {/* Public Match Statistics */}
                <GlassCard className="p-6" glow="teal">
                  <h2 className="flex items-center gap-2 font-display text-sm font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    <BarChart3 className="h-4 w-4 text-teal-500" />
                    Public Match Statistics
                  </h2>
                  <div className="mt-4 grid grid-cols-3 gap-3 text-center">
                    <div className="rounded-xl border border-slate-200/80 bg-slate-50/80 p-3 dark:border-white/10 dark:bg-white/[0.02]">
                      <p className="text-xs text-slate-500 dark:text-slate-400">Matches</p>
                      <p className="mt-1 font-display text-xl font-bold text-slate-900 dark:text-white">
                        {publicPlayer.matchesPlayed ?? 0}
                      </p>
                    </div>
                    <div className="rounded-xl border border-slate-200/80 bg-slate-50/80 p-3 dark:border-white/10 dark:bg-white/[0.02]">
                      <p className="text-xs text-slate-500 dark:text-slate-400">Runs</p>
                      <p className="mt-1 font-display text-xl font-bold text-slate-900 dark:text-white">
                        {publicPlayer.totalRuns ?? 0}
                      </p>
                    </div>
                    <div className="rounded-xl border border-slate-200/80 bg-slate-50/80 p-3 dark:border-white/10 dark:bg-white/[0.02]">
                      <p className="text-xs text-slate-500 dark:text-slate-400">Wickets</p>
                      <p className="mt-1 font-display text-xl font-bold text-slate-900 dark:text-white">
                        {publicPlayer.totalWickets ?? 0}
                      </p>
                    </div>
                  </div>
                </GlassCard>

                {/* Tournament Participation */}
                <GlassCard className="p-6" glow="blue">
                  <h2 className="flex items-center gap-2 font-display text-sm font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    <Trophy className="h-4 w-4 text-emerald-500" />
                    Tournament Participation ({tournamentsPlayed.length})
                  </h2>
                  {tournamentsPlayed.length === 0 ? (
                    <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
                      No approved tournament entries recorded yet.
                    </p>
                  ) : (
                    <div className="mt-3 space-y-2">
                      {tournamentsPlayed.map((app) => (
                        <Link
                          key={app.applicationId}
                          to={`/tournaments/${app.tournamentId}`}
                          className="flex items-center justify-between rounded-xl border border-slate-200/80 bg-slate-50/80 px-3.5 py-2.5 text-xs transition hover:border-emerald-400/50 dark:border-white/10 dark:bg-white/[0.02]"
                        >
                          <span className="font-semibold text-slate-900 dark:text-white">
                            {app.tournamentName}
                          </span>
                          <span className="text-emerald-600 dark:text-emerald-400">
                            Team: {app.teamName}
                          </span>
                        </Link>
                      ))}
                    </div>
                  )}
                </GlassCard>
              </div>

              {/* Right: Digital Player Identity Card */}
              <div className="lg:col-span-5">
                <DigitalPlayerCard
                  playerId={publicPlayer.playerId}
                  username={publicPlayer.username}
                  gameName={publicPlayer.gameName}
                  teamName={publicPlayer.teamName}
                  displayName={publicPlayer.displayName}
                  photoURL={publicPlayer.photoURL}
                  hometown={publicPlayer.hometown}
                  age={displayAge}
                  cricketRoles={publicPlayer.cricketRoles}
                  battingStyle={publicPlayer.battingStyle}
                  bowlingStyle={publicPlayer.bowlingStyle}
                  verificationStatus={publicPlayer.verificationStatus}
                  showPublicLink={false}
                />
              </div>
            </div>
          )}
    </DashboardLayout>
  );
}
