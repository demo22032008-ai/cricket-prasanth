import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { httpsCallable } from 'firebase/functions';
import {
  collection,
  doc,
  limit,
  onSnapshot,
  query,
  where,
} from 'firebase/firestore';
import {
  AlertCircle,
  ArrowLeft,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Lock,
  MapPin,
  Send,
  Shield,
  Unlock,
  Users,
  X,
} from 'lucide-react';
import { db, functions } from '@/config/firebase';
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { GlassCard } from '@/components/ui/GlassCard';
import { PrimaryButton } from '@/components/ui/PrimaryButton';
import { UserAvatar } from '@/components/ui/UserAvatar';
import { LoadingSpinner } from '@/components/ui/LoadingSpinner';
import { KnockoutBracket } from '@/components/tournaments/KnockoutBracket';
import { useAuth } from '@/hooks/useAuth';
import { formatDeadlineCountdown } from '@/utils/player';
import type {
  CricketMatch,
  CricketTeam,
  TieBreakRule,
  Tournament,
  TournamentRegistration,
} from '@/types';

export function TournamentDetailPage() {
  const { tournamentId } = useParams<{ tournamentId: string }>();
  const { user, isTeamLeader, hasPermission } = useAuth();

  const canManage =
    hasPermission('tournament.manage') || hasPermission('team.verify');

  const [tournament, setTournament] = useState<Tournament | null>(null);
  const [registrations, setRegistrations] = useState<TournamentRegistration[]>([]);
  const [matches, setMatches] = useState<CricketMatch[]>([]);
  const [myTeam, setMyTeam] = useState<CricketTeam | null>(null);
  const [tieBreakRule, setTieBreakRule] = useState<TieBreakRule>('super_over');
  const [loading, setLoading] = useState(true);

  const [newDeadline, setNewDeadline] = useState('');
  const [rejectModalReg, setRejectModalReg] = useState<TournamentRegistration | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [actionLoadingId, setActionLoadingId] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!db || !tournamentId) {
      setLoading(false);
      return;
    }

    const unsubTournament = onSnapshot(
      doc(db, 'tournaments', tournamentId),
      (snap) => {
        setTournament(snap.exists() ? (snap.data() as Tournament) : null);
        setLoading(false);
      },
      () => setLoading(false)
    );

    const regQuery = query(
      collection(db, 'tournamentRegistrations'),
      where('tournamentId', '==', tournamentId)
    );
    const unsubRegs = onSnapshot(regQuery, (snap) => {
      setRegistrations(
        snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<TournamentRegistration, 'id'>),
        }))
      );
    });

    const matchQuery = query(
      collection(db, 'matches'),
      where('tournamentId', '==', tournamentId)
    );
    const unsubMatches = onSnapshot(matchQuery, (snap) => {
      const list = snap.docs.map((d) => d.data() as CricketMatch);
      list.sort((a, b) =>
        a.roundIndex !== b.roundIndex
          ? a.roundIndex - b.roundIndex
          : a.matchNumber - b.matchNumber
      );
      setMatches(list);
    });

    return () => {
      unsubTournament();
      unsubRegs();
      unsubMatches();
    };
  }, [tournamentId]);

  useEffect(() => {
    if (!db || !user || !isTeamLeader) return;

    const q = query(
      collection(db, 'teams'),
      where('leaderUid', '==', user.uid),
      limit(1)
    );

    const unsubTeam = onSnapshot(q, (snap) => {
      if (snap.empty) {
        setMyTeam(null);
      } else {
        const d = snap.docs[0];
        setMyTeam({ id: d.id, ...(d.data() as Omit<CricketTeam, 'id'>) });
      }
    });

    return () => unsubTeam();
  }, [user, isTeamLeader]);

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
          <AlertCircle className="mx-auto h-10 w-10 text-amber-400" />
          <h1 className="mt-3 font-display text-xl font-bold text-white">
            Tournament Not Found
          </h1>
          <Link to="/tournaments" className="mt-4 inline-block">
            <PrimaryButton variant="secondary" size="sm">
              Back to Tournaments
            </PrimaryButton>
          </Link>
        </GlassCard>
      </DashboardLayout>
    );
  }

  const countdown = formatDeadlineCountdown(tournament.registrationDeadline);
  const isLocked =
    tournament.registrationLocked ||
    tournament.status === 'registration_closed' ||
    countdown.expired;

  const myRegistration = myTeam
    ? registrations.find((r) => r.teamId === myTeam.id)
    : undefined;

  const approvedTeams = registrations.filter((r) => r.status === 'approved');
  const pendingTeams = registrations.filter((r) => r.status === 'pending');

  const handleRegisterTeam = async () => {
    if (!functions || !myTeam) return;
    setActionLoadingId('register-team');
    setError(null);
    setBanner(null);

    try {
      const fn = httpsCallable(functions, 'registerTeamForTournament');
      await fn({ tournamentId: tournament.tournamentId, teamId: myTeam.id });
      setBanner('Team registration submitted for Tournament Admin approval!');
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to register team for tournament.'
      );
    } finally {
      setActionLoadingId(null);
    }
  };

  const handleApproveTeam = async (registrationId: string) => {
    if (!functions) return;
    setActionLoadingId(registrationId);
    setError(null);
    setBanner(null);

    try {
      const fn = httpsCallable(functions, 'reviewTournamentRegistration');
      await fn({ registrationId, decision: 'approved' });
      setBanner('Team registration approved!');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Approval failed.');
    } finally {
      setActionLoadingId(null);
    }
  };

  const handleRejectTeam = async () => {
    if (!functions || !rejectModalReg) return;
    if (rejectReason.trim().length < 5) {
      setError('Rejection reason must be at least 5 characters.');
      return;
    }

    setActionLoadingId(rejectModalReg.id);
    setError(null);
    setBanner(null);

    try {
      const fn = httpsCallable(functions, 'reviewTournamentRegistration');
      await fn({
        registrationId: rejectModalReg.id,
        decision: 'rejected',
        reason: rejectReason.trim(),
      });
      setRejectModalReg(null);
      setRejectReason('');
      setBanner('Team registration rejected and leader notified.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Rejection failed.');
    } finally {
      setActionLoadingId(null);
    }
  };

  const handleToggleLock = async (lock: boolean) => {
    if (!functions) return;
    setActionLoadingId('toggle-lock');
    setError(null);
    setBanner(null);

    try {
      const fn = httpsCallable(functions, 'toggleTournamentRegistrationLock');
      await fn({
        tournamentId: tournament.tournamentId,
        lock,
        ...(lock ? {} : newDeadline ? { newDeadline } : {}),
      });
      setBanner(lock ? 'Registration locked.' : 'Registration reopened.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update registration lock.');
    } finally {
      setActionLoadingId(null);
    }
  };

  const handleGenerateBracket = async () => {
    if (!functions) return;
    setActionLoadingId('gen-bracket');
    setError(null);
    setBanner(null);

    try {
      const fn = httpsCallable(functions, 'generateKnockoutBracket');
      await fn({ tournamentId: tournament.tournamentId, tieBreakRule });
      setBanner('Knockout bracket generated! Click any match to schedule or enter scores.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to generate knockout bracket.');
    } finally {
      setActionLoadingId(null);
    }
  };

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <Link
          to="/tournaments"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-400 hover:text-emerald-400"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Tournaments
        </Link>

        {/* Tournament Header */}
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35 }}
        >
          <GlassCard className="p-6 sm:p-7" glow="emerald">
            <div className="flex flex-col justify-between gap-5 lg:flex-row lg:items-center">
              <div className="flex items-start gap-4">
                <UserAvatar
                  name={tournament.tournamentName}
                  src={tournament.logoUrl}
                  size="xl"
                />
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-md border border-emerald-400/25 bg-emerald-500/10 px-2.5 py-0.5 font-mono text-xs font-semibold text-emerald-300">
                      {tournament.tournamentId}
                    </span>
                    <span className="rounded-full border border-teal-400/30 bg-teal-500/15 px-3 py-0.5 text-xs font-semibold text-teal-200">
                      {tournament.matchFormat} • {tournament.overs} Overs
                    </span>
                  </div>
                  <h1 className="mt-2 font-display text-2xl font-bold text-white sm:text-3xl">
                    {tournament.tournamentName}
                  </h1>
                  <p className="mt-1 text-sm text-slate-300">{tournament.description}</p>
                  <div className="mt-3 flex flex-wrap gap-4 text-xs text-slate-400">
                    <span className="flex items-center gap-1.5">
                      <MapPin className="h-3.5 w-3.5 text-teal-400" />
                      {tournament.venue}, {tournament.town}
                    </span>
                    <span className="flex items-center gap-1.5">
                      <Users className="h-3.5 w-3.5 text-emerald-400" />
                      {tournament.registeredTeamsCount} / {tournament.maximumTeams} Teams
                    </span>
                    <span className="flex items-center gap-1.5">
                      <Calendar className="h-3.5 w-3.5 text-blue-400" />
                      Squad: {tournament.minimumPlayers}–{tournament.maximumPlayers} players
                    </span>
                  </div>
                </div>
              </div>

              <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4 text-center lg:min-w-56">
                <p className="text-[11px] uppercase tracking-wider text-slate-400">
                  Registration Status
                </p>
                {isLocked ? (
                  <p className="mt-1.5 inline-flex items-center gap-1.5 text-sm font-bold text-rose-300">
                    <Lock className="h-4 w-4" />
                    Closed &amp; Locked
                  </p>
                ) : (
                  <p className="mt-1.5 inline-flex items-center gap-1.5 text-sm font-bold text-emerald-300">
                    <Clock className="h-4 w-4" />
                    {countdown.label}
                  </p>
                )}
                <p className="mt-1 text-[11px] text-slate-500">
                  Deadline: {new Date(tournament.registrationDeadline).toLocaleString()}
                </p>
              </div>
            </div>
          </GlassCard>
        </motion.div>

        {banner && (
          <div className="flex items-center gap-2 rounded-2xl border border-emerald-400/30 bg-emerald-500/10 px-4 py-3 text-xs font-medium text-emerald-300">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{banner}</span>
          </div>
        )}

        {error && (
          <div className="flex items-center gap-2 rounded-2xl border border-rose-400/30 bg-rose-500/10 px-4 py-3 text-xs font-medium text-rose-300">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* Team Leader Registration Panel */}
        {isTeamLeader && (
          <GlassCard className="p-6" glow="teal">
            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
              <div>
                <h2 className="font-display text-lg font-bold text-white">
                  Register Your Team
                </h2>
                {!myTeam ? (
                  <p className="mt-1 text-xs text-amber-300">
                    Create your team first on the{' '}
                    <Link to="/teams" className="underline">
                      Teams &amp; Squads
                    </Link>{' '}
                    page.
                  </p>
                ) : (
                  <p className="mt-1 text-xs text-slate-300">
                    Team: <strong>{myTeam.name}</strong> ({myTeam.roster?.length ?? 0} verified
                    players; required {tournament.minimumPlayers}–{tournament.maximumPlayers})
                  </p>
                )}
              </div>

              {myTeam && myRegistration ? (
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-semibold capitalize ${
                    myRegistration.status === 'approved'
                      ? 'border-emerald-400/35 bg-emerald-500/15 text-emerald-300'
                      : myRegistration.status === 'rejected'
                        ? 'border-rose-400/35 bg-rose-500/15 text-rose-300'
                        : 'border-amber-400/35 bg-amber-500/15 text-amber-300'
                  }`}
                >
                  Registration: {myRegistration.status}
                </span>
              ) : (
                myTeam && (
                  <PrimaryButton
                    disabled={isLocked}
                    loading={actionLoadingId === 'register-team'}
                    onClick={handleRegisterTeam}
                    leftIcon={<Send className="h-4 w-4" />}
                  >
                    {isLocked ? 'Registration Closed' : 'Submit Team Registration'}
                  </PrimaryButton>
                )
              )}
            </div>

            {myRegistration?.status === 'rejected' && myRegistration.rejectionReason && (
              <p className="mt-3 rounded-xl border border-rose-400/25 bg-rose-500/10 p-3 text-xs text-rose-200">
                Rejection Reason: {myRegistration.rejectionReason}
              </p>
            )}
          </GlassCard>
        )}

        {/* Tournament Admin Controls */}
        {canManage && (
          <GlassCard className="p-6 space-y-5" glow="blue">
            <div className="flex flex-col justify-between gap-4 border-b border-white/10 pb-4 sm:flex-row sm:items-center">
              <div className="flex items-center gap-2">
                <Shield className="h-5 w-5 text-blue-400" />
                <h2 className="font-display text-lg font-bold text-white">
                  Tournament Admin Controls
                </h2>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {isLocked ? (
                  <>
                    <input
                      type="datetime-local"
                      value={newDeadline}
                      onChange={(e) => setNewDeadline(e.target.value)}
                      className="rounded-xl border border-white/10 bg-white/5 px-3 py-1.5 text-xs text-white"
                    />
                    <PrimaryButton
                      size="sm"
                      loading={actionLoadingId === 'toggle-lock'}
                      onClick={() => handleToggleLock(false)}
                      leftIcon={<Unlock className="h-3.5 w-3.5" />}
                    >
                      Reopen Registration
                    </PrimaryButton>
                  </>
                ) : (
                  <PrimaryButton
                    size="sm"
                    variant="danger"
                    loading={actionLoadingId === 'toggle-lock'}
                    onClick={() => handleToggleLock(true)}
                    leftIcon={<Lock className="h-3.5 w-3.5" />}
                  >
                    Close &amp; Lock Registration
                  </PrimaryButton>
                )}
              </div>
            </div>

            <div>
              <h3 className="text-sm font-semibold text-white">
                Pending Team Registration Requests ({pendingTeams.length})
              </h3>

              {pendingTeams.length === 0 ? (
                <p className="mt-3 text-xs text-slate-400">
                  No pending team registration requests.
                </p>
              ) : (
                <div className="mt-3 space-y-3">
                  {pendingTeams.map((reg) => (
                    <div
                      key={reg.id}
                      className="flex flex-col justify-between gap-3 rounded-xl border border-white/10 bg-white/[0.03] p-4 sm:flex-row sm:items-center"
                    >
                      <div className="flex items-center gap-3">
                        <UserAvatar name={reg.teamName} src={reg.teamLogoURL} size="md" />
                        <div>
                          <p className="text-sm font-semibold text-white">{reg.teamName}</p>
                          <p className="text-xs text-slate-400">
                            {reg.teamTown} • Leader: {reg.leaderName} •{' '}
                            {reg.rosterSnapshot?.length ?? 0} players
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <PrimaryButton
                          size="sm"
                          loading={actionLoadingId === reg.id}
                          onClick={() => handleApproveTeam(reg.id)}
                          leftIcon={<Check className="h-3.5 w-3.5" />}
                        >
                          Approve
                        </PrimaryButton>
                        <PrimaryButton
                          size="sm"
                          variant="danger"
                          disabled={actionLoadingId === reg.id}
                          onClick={() => {
                            setRejectReason('');
                            setRejectModalReg(reg);
                          }}
                          leftIcon={<X className="h-3.5 w-3.5" />}
                        >
                          Reject
                        </PrimaryButton>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </GlassCard>
        )}

        {/* Approved Teams */}
        <GlassCard className="p-6" glow="emerald">
          <h2 className="font-display text-lg font-bold text-white">
            Approved Teams ({approvedTeams.length})
          </h2>

          {approvedTeams.length === 0 ? (
            <p className="mt-3 text-sm text-slate-400">No teams approved yet.</p>
          ) : (
            <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {approvedTeams.map((reg) => (
                <div
                  key={reg.id}
                  className="flex items-center gap-3 rounded-xl border border-white/10 bg-white/[0.02] p-3.5"
                >
                  <UserAvatar name={reg.teamName} src={reg.teamLogoURL} size="md" />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-white">{reg.teamName}</p>
                    <p className="truncate text-xs text-slate-400">
                      {reg.teamTown} • {reg.rosterSnapshot?.length ?? 0} players
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </GlassCard>

        {/* Knockout Bracket Section */}
        <GlassCard className="p-6 space-y-4" glow="teal">
          <div className="flex flex-col justify-between gap-3 border-b border-white/10 pb-4 sm:flex-row sm:items-center">
            <div>
              <h2 className="font-display text-lg font-bold text-white">
                Knockout Bracket &amp; Fixtures
              </h2>
              <p className="text-xs text-slate-400">
                Click any match card to schedule IST time/venue or confirm results.
              </p>
            </div>

            {canManage && !tournament.bracketGenerated && (
              <div className="flex flex-wrap items-center gap-2">
                <select
                  aria-label="Tie-break rule"
                  value={tieBreakRule}
                  onChange={(e) => setTieBreakRule(e.target.value as TieBreakRule)}
                  className="rounded-xl border border-white/10 bg-slate-900/90 px-3 py-2 text-xs text-white"
                >
                  <option value="super_over">Tie-Break: Super Over</option>
                  <option value="boundary_count">Tie-Break: Boundary Count</option>
                  <option value="higher_seed">Tie-Break: Higher Seed</option>
                  <option value="manual_admin_decision">Tie-Break: Admin Decision</option>
                </select>
                <PrimaryButton
                  size="sm"
                  loading={actionLoadingId === 'gen-bracket'}
                  disabled={approvedTeams.length < 2}
                  onClick={handleGenerateBracket}
                >
                  Generate Knockout Bracket
                </PrimaryButton>
              </div>
            )}
          </div>

          <KnockoutBracket tournament={tournament} matches={matches} />
        </GlassCard>
      </div>

      {/* Rejection Reason Modal */}
      <AnimatePresence>
        {rejectModalReg && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setRejectModalReg(null)}
              className="fixed inset-0 bg-black/70 backdrop-blur-sm"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="relative z-10 w-full max-w-md rounded-2xl border border-white/15 bg-[#07101f]/95 p-6 backdrop-blur-2xl shadow-2xl"
            >
              <h3 className="font-display text-lg font-bold text-white">
                Reject Team Registration
              </h3>
              <p className="mt-1 text-xs text-slate-400">
                Team: <strong className="text-white">{rejectModalReg.teamName}</strong>
              </p>

              <textarea
                rows={3}
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                placeholder="Enter rejection reason (required)..."
                className="mt-4 w-full rounded-xl border border-white/10 bg-white/5 px-3.5 py-2 text-sm text-white focus:border-emerald-400/50 focus:outline-none"
              />

              <div className="mt-4 flex justify-end gap-2">
                <PrimaryButton
                  variant="ghost"
                  size="sm"
                  onClick={() => setRejectModalReg(null)}
                >
                  Cancel
                </PrimaryButton>
                <PrimaryButton
                  variant="danger"
                  size="sm"
                  loading={actionLoadingId === rejectModalReg.id}
                  onClick={handleRejectTeam}
                >
                  Confirm Rejection
                </PrimaryButton>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </DashboardLayout>
  );
}

