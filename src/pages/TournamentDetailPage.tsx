import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { httpsCallable } from 'firebase/functions';
import {
  collection,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  where,
} from 'firebase/firestore';
import {
  AlertCircle,
  ArrowLeft,
  BadgeCheck,
  Calendar,
  CheckCircle2,
  Clock,
  MapPin,
  Send,
  Shield,
  Users,
} from 'lucide-react';
import { db, functions } from '@/config/firebase';
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { GlassCard } from '@/components/ui/GlassCard';
import { PrimaryButton } from '@/components/ui/PrimaryButton';
import { UserAvatar } from '@/components/ui/UserAvatar';
import { LoadingSpinner } from '@/components/ui/LoadingSpinner';
import { VerificationStatusBadge } from '@/components/ui/VerificationStatusBadge';
import { useAuth } from '@/hooks/useAuth';
import { formatKolkataDateTime } from '@/utils/player';
import type { CricketTeam, Tournament, TournamentApplication } from '@/types';

export function TournamentDetailPage() {
  const { tournamentId } = useParams<{ tournamentId: string }>();
  const { user, isTeamLeader } = useAuth();

  const [tournament, setTournament] = useState<Tournament | null>(null);
  const [approvedApps, setApprovedApps] = useState<TournamentApplication[]>([]);
  const [myTeam, setMyTeam] = useState<CricketTeam | null>(null);
  const [myApp, setMyApp] = useState<TournamentApplication | null>(null);
  const [selectedPlayerIds, setSelectedPlayerIds] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [banner, setBanner] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!db || !tournamentId) {
      setLoading(false);
      return;
    }

    const unsubT = onSnapshot(doc(db, 'tournaments', tournamentId), (snap) => {
      setTournament(snap.exists() ? (snap.data() as Tournament) : null);
      setLoading(false);
    });

    // Public Participating Teams: ONLY Approved applications
    const approvedQ = query(
      collection(db, 'tournamentApplications'),
      where('tournamentId', '==', tournamentId),
      where('status', '==', 'Approved')
    );
    const unsubApproved = onSnapshot(approvedQ, (snap) => {
      setApprovedApps(snap.docs.map((d) => d.data() as TournamentApplication));
    });

    return () => {
      unsubT();
      unsubApproved();
    };
  }, [tournamentId]);

  useEffect(() => {
    if (!db || !user || !isTeamLeader) return;

    const teamQ = query(
      collection(db, 'teams'),
      where('leaderUid', '==', user.uid),
      limit(1)
    );
    const unsubTeam = onSnapshot(teamQ, (snap) => {
      if (snap.empty) {
        setMyTeam(null);
      } else {
        const d = snap.docs[0];
        const tData = { id: d.id, ...(d.data() as Omit<CricketTeam, 'id'>) };
        setMyTeam(tData);
        setSelectedPlayerIds((tData.roster ?? []).map((m) => m.playerId));
      }
    });

    return () => unsubTeam();
  }, [user, isTeamLeader]);

  useEffect(() => {
    if (!db || !tournamentId || !myTeam) return;

    const myAppQ = query(
      collection(db, 'tournamentApplications'),
      where('tournamentId', '==', tournamentId),
      where('teamId', '==', myTeam.id),
      orderBy('submittedAt', 'desc'),
      limit(1)
    );
    const unsubMyApp = onSnapshot(myAppQ, (snap) => {
      setMyApp(snap.empty ? null : (snap.docs[0].data() as TournamentApplication));
    });

    return () => unsubMyApp();
  }, [tournamentId, myTeam]);

  const togglePlayer = (playerId: string) => {
    setSelectedPlayerIds((prev) =>
      prev.includes(playerId) ? prev.filter((id) => id !== playerId) : [...prev, playerId]
    );
  };

  const handleApply = async () => {
    if (!functions || !tournament || !myTeam) return;
    setSubmitting(true);
    setError(null);
    setBanner(null);

    try {
      const fn = httpsCallable(functions, 'applyTeamToTournament');
      await fn({
        tournamentId: tournament.tournamentId,
        teamId: myTeam.id,
        rosterPlayerIds: selectedPlayerIds,
      });
      setBanner('Tournament application submitted for Pro Admin review!');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Application failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleWithdraw = async () => {
    if (!functions || !myApp) return;
    setSubmitting(true);
    setError(null);
    setBanner(null);
    try {
      const fn = httpsCallable(functions, 'withdrawTournamentApplication');
      await fn({ applicationId: myApp.applicationId });
      setBanner('Application withdrawn.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to withdraw application.');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <DashboardLayout>
        <GlassCard className="p-12">
          <LoadingSpinner label="Loading tournament details..." />
        </GlassCard>
      </DashboardLayout>
    );
  }

  if (!tournament) {
    return (
      <DashboardLayout>
        <GlassCard className="p-10 text-center">
          <AlertCircle className="mx-auto h-10 w-10 text-amber-500" />
          <h1 className="mt-3 font-display text-lg font-bold text-slate-900 dark:text-white">
            Tournament Not Found
          </h1>
          <Link to="/tournaments" className="mt-4 inline-block">
            <PrimaryButton size="sm" variant="secondary">
              Back to Tournaments
            </PrimaryButton>
          </Link>
        </GlassCard>
      </DashboardLayout>
    );
  }

  const slotsLeft = Math.max(0, tournament.maxTeams - tournament.registeredTeamsCount);

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <Link
          to="/tournaments"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-emerald-500"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Tournaments
        </Link>

        {/* Tournament Header */}
        <GlassCard className="p-6" glow="emerald">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
            <div className="flex items-start gap-4">
              <UserAvatar name={tournament.tournamentName} src={tournament.bannerUrl} size="xl" />
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-full border border-emerald-400/30 bg-emerald-500/15 px-3 py-0.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                    {tournament.status}
                  </span>
                  <span className="rounded-full border border-teal-400/30 bg-teal-500/10 px-3 py-0.5 text-xs font-semibold text-teal-700 dark:text-teal-300">
                    {tournament.format}
                  </span>
                </div>
                <h1 className="mt-2 font-display text-2xl font-bold text-slate-900 dark:text-white sm:text-3xl">
                  {tournament.tournamentName}
                </h1>
                <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
                  {tournament.description}
                </p>
                <div className="mt-3 flex flex-wrap gap-4 text-xs text-slate-500 dark:text-slate-400">
                  <span className="flex items-center gap-1">
                    <MapPin className="h-3.5 w-3.5 text-teal-500" />
                    {tournament.location}
                  </span>
                  <span className="flex items-center gap-1">
                    <Calendar className="h-3.5 w-3.5 text-blue-500" />
                    {new Date(tournament.tournamentStartDate).toLocaleDateString()} –{' '}
                    {new Date(tournament.tournamentEndDate).toLocaleDateString()}
                  </span>
                  <span className="flex items-center gap-1">
                    <Users className="h-3.5 w-3.5 text-emerald-500" />
                    {tournament.registeredTeamsCount} / {tournament.maxTeams} Teams ({slotsLeft}{' '}
                    slots left)
                  </span>
                </div>
              </div>
            </div>
          </div>

          <div className="mt-5 grid gap-3 border-t border-slate-200/80 pt-4 text-xs dark:border-white/10 sm:grid-cols-3">
            <div>
              <span className="text-slate-500">Registration Opens (IST):</span>
              <p className="font-semibold text-slate-900 dark:text-white">
                {formatKolkataDateTime(tournament.registrationOpenAt)}
              </p>
            </div>
            <div>
              <span className="text-slate-500">Registration Closes (IST):</span>
              <p className="font-semibold text-slate-900 dark:text-white">
                {formatKolkataDateTime(tournament.registrationCloseAt)}
              </p>
            </div>
            <div>
              <span className="text-slate-500">Eligibility:</span>
              <p className="font-semibold text-slate-900 dark:text-white">
                {tournament.minPlayers}–{tournament.maxPlayers} players •{' '}
                {tournament.requireVerifiedTeam ? 'Verified Team' : 'Any Team'} •{' '}
                {tournament.requireVerifiedPlayers ? 'Verified Players' : 'Open Players'}
              </p>
            </div>
          </div>
        </GlassCard>

        {banner && (
          <div className="flex items-center gap-2 rounded-2xl border border-emerald-400/40 bg-emerald-500/10 px-4 py-3 text-xs font-medium text-emerald-700 dark:text-emerald-300">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{banner}</span>
          </div>
        )}

        {error && (
          <div className="flex items-center gap-2 rounded-2xl border border-rose-400/40 bg-rose-500/10 px-4 py-3 text-xs font-medium text-rose-700 dark:text-rose-300">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* Team Leader Application Panel */}
        {isTeamLeader && (
          <GlassCard className="p-6 space-y-4" glow="teal">
            <div className="flex items-center gap-2">
              <Shield className="h-5 w-5 text-teal-500" />
              <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                Team Leader Application
              </h2>
            </div>

            {!myTeam ? (
              <p className="text-xs text-amber-600 dark:text-amber-300">
                No team assigned yet. Create or manage your team on the Teams page first.
              </p>
            ) : (
              <div className="space-y-4">
                {myApp && (
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs dark:border-white/10 dark:bg-white/[0.03]">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-slate-900 dark:text-white">
                        Latest Application for {myApp.teamName}
                      </span>
                      <div className="flex items-center gap-2">
                        <span className="rounded-full border border-emerald-400/30 bg-emerald-500/15 px-3 py-0.5 font-semibold text-emerald-700 dark:text-emerald-300">
                          {myApp.status}
                        </span>
                        {(myApp.status === 'Submitted' || myApp.status === 'Under Review') && (
                          <PrimaryButton
                            size="sm"
                            variant="danger"
                            loading={submitting}
                            onClick={handleWithdraw}
                          >
                            Withdraw
                          </PrimaryButton>
                        )}
                      </div>
                    </div>
                    {myApp.rejectionReason && (
                      <p className="mt-2 text-rose-600 dark:text-rose-300">
                        Reason: {myApp.rejectionReason}
                      </p>
                    )}
                  </div>
                )}

                {(!myApp || myApp.status === 'Rejected' || myApp.status === 'Withdrawn') && (
                  <div className="space-y-3">
                    <p className="text-xs text-slate-600 dark:text-slate-300">
                      Team: <strong>{myTeam.name}</strong> — Select {tournament.minPlayers}–
                      {tournament.maxPlayers} players from your roster to{' '}
                      {myApp ? 'resubmit' : 'submit'}:
                    </p>

                    <div className="grid gap-2 sm:grid-cols-2">
                      {(myTeam.roster ?? []).map((m) => {
                        const checked = selectedPlayerIds.includes(m.playerId);
                        return (
                          <label
                            key={m.playerId}
                            className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-white/10 dark:bg-white/[0.02] cursor-pointer"
                          >
                            <div className="flex items-center gap-2">
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => togglePlayer(m.playerId)}
                              />
                              <span className="font-semibold text-slate-900 dark:text-white">
                                {m.displayName}
                              </span>
                            </div>
                            <VerificationStatusBadge
                              status={m.verificationStatus ?? 'not_verified'}
                            />
                          </label>
                        );
                      })}
                    </div>

                    <PrimaryButton
                      size="sm"
                      loading={submitting}
                      disabled={tournament.registrationLocked}
                      onClick={handleApply}
                      leftIcon={<Send className="h-3.5 w-3.5" />}
                    >
                      {tournament.registrationLocked
                        ? 'Registration Closed'
                        : `${myApp ? 'Resubmit' : 'Submit'} Application (${selectedPlayerIds.length} players)`}
                    </PrimaryButton>
                  </div>
                )}
              </div>
            )}
          </GlassCard>
        )}

        {/* Public Participating Teams (ONLY Approved teams) */}
        <GlassCard className="p-6" glow="emerald">
          <div className="flex items-center justify-between border-b border-slate-200/80 pb-4 dark:border-white/10">
            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
              Participating Teams ({approvedApps.length})
            </h2>
            <span className="flex items-center gap-1 text-xs text-emerald-600 dark:text-emerald-400">
              <BadgeCheck className="h-4 w-4" />
              Approved Squads Only
            </span>
          </div>

          {approvedApps.length === 0 ? (
            <p className="py-8 text-center text-sm text-slate-500 dark:text-slate-400">
              No approved participating teams yet.
            </p>
          ) : (
            <div className="mt-4 grid gap-4 md:grid-cols-2">
              {approvedApps.map((app) => (
                <div
                  key={app.applicationId}
                  className="rounded-2xl border border-slate-200/80 bg-slate-50/80 p-4 dark:border-white/10 dark:bg-white/[0.03]"
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <UserAvatar name={app.teamName} src={app.teamLogoURL} size="md" />
                      <div>
                        <p className="text-sm font-bold text-slate-900 dark:text-white">
                          {app.teamName}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          Leader: {app.leaderName} • {app.roster.length} players
                        </p>
                      </div>
                    </div>
                    <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/35 bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                      <Clock className="h-3 w-3" />
                      Approved
                    </span>
                  </div>

                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {app.roster.map((m) => (
                      <span
                        key={m.playerId}
                        className="rounded-lg border border-slate-200 bg-white px-2 py-0.5 text-[11px] text-slate-700 dark:border-white/10 dark:bg-white/5 dark:text-slate-200"
                      >
                        {m.displayName}
                      </span>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </GlassCard>
      </div>
    </DashboardLayout>
  );
}

