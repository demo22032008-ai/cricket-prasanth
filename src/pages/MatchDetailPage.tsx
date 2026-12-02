import { useEffect, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { httpsCallable } from 'firebase/functions';
import { doc, onSnapshot } from 'firebase/firestore';
import {
  AlertCircle,
  ArrowLeft,
  Calendar,
  CheckCircle2,
  Clock,
  MapPin,
  Save,
  Shield,
  Trophy,
} from 'lucide-react';
import { db, functions } from '@/config/firebase';
import { Navbar } from '@/components/layout/Navbar';
import { Footer } from '@/components/layout/Footer';
import { GlassCard } from '@/components/ui/GlassCard';
import { PrimaryButton } from '@/components/ui/PrimaryButton';
import { UserAvatar } from '@/components/ui/UserAvatar';
import { LoadingSpinner } from '@/components/ui/LoadingSpinner';
import { useAuth } from '@/hooks/useAuth';
import {
  formatKolkataDateTime,
  fromKolkataInputValue,
  toKolkataInputValue,
} from '@/utils/player';
import type { CricketMatch, MatchStatus, Tournament } from '@/types';

const editableStatuses: MatchStatus[] = [
  'Scheduled',
  'Live',
  'Postponed',
  'Cancelled',
];

export function MatchDetailPage() {
  const { matchId } = useParams<{ matchId: string }>();
  const { hasPermission } = useAuth();
  const canManage =
    hasPermission('match.manage') || hasPermission('tournament.manage');

  const [match, setMatch] = useState<CricketMatch | null>(null);
  const [tournament, setTournament] = useState<Tournament | null>(null);
  const [loading, setLoading] = useState(true);

  // Schedule Form State
  const [venue, setVenue] = useState('');
  const [scheduledIst, setScheduledIst] = useState('');
  const [overs, setOvers] = useState(20);
  const [status, setStatus] = useState<MatchStatus>('Scheduled');
  const [savingSchedule, setSavingSchedule] = useState(false);

  // Score & Result Form State
  const [runsA, setRunsA] = useState(0);
  const [wicketsA, setWicketsA] = useState(0);
  const [oversA, setOversA] = useState('20.0');
  const [runsB, setRunsB] = useState(0);
  const [wicketsB, setWicketsB] = useState(0);
  const [oversB, setOversB] = useState('20.0');
  const [tieWinnerId, setTieWinnerId] = useState('');
  const [resultSummary, setResultSummary] = useState('');
  const [confirmingResult, setConfirmingResult] = useState(false);

  const [banner, setBanner] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!db || !matchId) {
      setLoading(false);
      return;
    }

    const unsubMatch = onSnapshot(
      doc(db, 'matches', matchId),
      (snap) => {
        if (!snap.exists()) {
          setMatch(null);
          setLoading(false);
          return;
        }
        const m = snap.data() as CricketMatch;
        setMatch(m);
        setVenue(m.venue ?? '');
        setScheduledIst(toKolkataInputValue(m.scheduledAt));
        setOvers(m.overs ?? 20);
        setStatus(m.status);

        if (m.inningsA) {
          setRunsA(m.inningsA.runs);
          setWicketsA(m.inningsA.wickets);
          setOversA(m.inningsA.overs);
        }
        if (m.inningsB) {
          setRunsB(m.inningsB.runs);
          setWicketsB(m.inningsB.wickets);
          setOversB(m.inningsB.overs);
        }
        if (m.resultSummary) setResultSummary(m.resultSummary);
        if (m.winnerTeamId) setTieWinnerId(m.winnerTeamId);
        setLoading(false);
      },
      () => setLoading(false)
    );

    return () => unsubMatch();
  }, [matchId]);

  useEffect(() => {
    if (!db || !match?.tournamentId) return;

    const unsubT = onSnapshot(doc(db, 'tournaments', match.tournamentId), (snap) => {
      if (snap.exists()) {
        setTournament(snap.data() as Tournament);
      }
    });

    return () => unsubT();
  }, [match?.tournamentId]);

  const handleSaveSchedule = async (e: FormEvent) => {
    e.preventDefault();
    if (!functions || !match) return;

    setSavingSchedule(true);
    setError(null);
    setBanner(null);

    try {
      const fn = httpsCallable(functions, 'scheduleMatch');
      await fn({
        matchId: match.matchId,
        venue: venue.trim(),
        scheduledAt: scheduledIst ? fromKolkataInputValue(scheduledIst) : undefined,
        overs,
        status,
      });
      setBanner('Match schedule updated (Asia/Kolkata IST).');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update schedule.');
    } finally {
      setSavingSchedule(false);
    }
  };

  const handleConfirmResult = async (e: FormEvent) => {
    e.preventDefault();
    if (!functions || !match) return;

    const isTied = runsA === runsB;
    if (isTied && !tieWinnerId) {
      setError(
        `Scores are tied. Select the winner determined by ${tournament?.tieBreakRule ?? 'super_over'}.`
      );
      return;
    }

    setConfirmingResult(true);
    setError(null);
    setBanner(null);

    try {
      const fn = httpsCallable(functions, 'confirmMatchResult');
      const res = await fn({
        matchId: match.matchId,
        inningsA: { runs: runsA, wickets: wicketsA, overs: oversA },
        inningsB: { runs: runsB, wickets: wicketsB, overs: oversB },
        isTied,
        tieBreakMethodUsed: isTied ? (tournament?.tieBreakRule ?? 'super_over') : null,
        winnerTeamId: isTied ? tieWinnerId : undefined,
        resultSummary: resultSummary.trim(),
      });
      const data = res.data as { winnerTeamName?: string };
      setBanner(
        `Result confirmed! ${data.winnerTeamName ?? 'Winner'} advanced to the next round.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to confirm match result.');
    } finally {
      setConfirmingResult(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col bg-pitch-grid">
      <Navbar />

      <main className="mx-auto w-full max-w-5xl flex-1 space-y-6 px-4 py-8 sm:px-6">
        <Link
          to="/fixtures"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-400 hover:text-emerald-400"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Fixtures &amp; Bracket
        </Link>

        {loading ? (
          <GlassCard className="p-12">
            <LoadingSpinner label="Loading match details..." />
          </GlassCard>
        ) : !match ? (
          <GlassCard className="p-10 text-center">
            <AlertCircle className="mx-auto h-10 w-10 text-amber-400" />
            <h1 className="mt-3 font-display text-xl font-bold text-white">Match Not Found</h1>
          </GlassCard>
        ) : (
          <>
            {/* Match Scoreboard Card */}
            <GlassCard className="p-6 sm:p-8" glow="emerald">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-4">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-emerald-400">
                    {match.tournamentName} • {match.roundName} (Match {match.matchNumber})
                  </p>
                  <p className="mt-0.5 font-mono text-[11px] text-slate-400">
                    {match.matchId}
                  </p>
                </div>
                <span className="rounded-full border border-teal-400/35 bg-teal-500/15 px-3 py-1 text-xs font-semibold text-teal-200">
                  {match.status}
                </span>
              </div>

              <div className="mt-6 grid items-center gap-6 sm:grid-cols-3">
                {/* Team A */}
                <div className="flex flex-col items-center text-center">
                  <UserAvatar
                    name={match.teamA?.teamName ?? 'TBD'}
                    src={match.teamA?.teamLogoURL}
                    size="xl"
                  />
                  <h2 className="mt-3 font-display text-lg font-bold text-white">
                    {match.teamA?.teamName ?? 'TBD'}
                  </h2>
                  {match.inningsA && (
                    <p className="mt-1 font-display text-2xl font-extrabold text-emerald-400">
                      {match.inningsA.runs}/{match.inningsA.wickets}{' '}
                      <span className="text-xs font-normal text-slate-400">
                        ({match.inningsA.overs} ov)
                      </span>
                    </p>
                  )}
                </div>

                {/* VS Center */}
                <div className="flex flex-col items-center justify-center text-center">
                  <span className="rounded-full border border-white/15 bg-white/5 px-4 py-1.5 font-display text-xs font-bold uppercase tracking-widest text-slate-300">
                    VS
                  </span>
                  <p className="mt-3 flex items-center gap-1.5 text-xs text-slate-300">
                    <MapPin className="h-3.5 w-3.5 text-teal-400" />
                    {match.venue || 'Venue TBD'}
                  </p>
                  <p className="mt-1 flex items-center gap-1.5 text-xs text-slate-400">
                    <Clock className="h-3.5 w-3.5 text-blue-400" />
                    {formatKolkataDateTime(match.scheduledAt)}
                  </p>
                  <p className="mt-1 flex items-center gap-1.5 text-xs text-slate-400">
                    <Calendar className="h-3.5 w-3.5 text-emerald-400" />
                    {match.overs} Overs
                  </p>
                </div>

                {/* Team B */}
                <div className="flex flex-col items-center text-center">
                  <UserAvatar
                    name={match.teamB?.teamName ?? (match.isBye ? 'BYE' : 'TBD')}
                    src={match.teamB?.teamLogoURL}
                    size="xl"
                  />
                  <h2 className="mt-3 font-display text-lg font-bold text-white">
                    {match.teamB?.teamName ?? (match.isBye ? 'BYE' : 'TBD')}
                  </h2>
                  {match.inningsB && (
                    <p className="mt-1 font-display text-2xl font-extrabold text-teal-300">
                      {match.inningsB.runs}/{match.inningsB.wickets}{' '}
                      <span className="text-xs font-normal text-slate-400">
                        ({match.inningsB.overs} ov)
                      </span>
                    </p>
                  )}
                </div>
              </div>

              {match.resultSummary && (
                <div className="mt-6 flex items-center justify-center gap-2 rounded-2xl border border-emerald-400/30 bg-emerald-500/15 px-4 py-3 text-sm font-semibold text-emerald-200">
                  <Trophy className="h-4 w-4 text-emerald-400" />
                  <span>{match.resultSummary}</span>
                </div>
              )}
            </GlassCard>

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

            {/* Admin Controls */}
            {canManage && !match.isBye && (
              <div className="grid gap-6 lg:grid-cols-2">
                {/* Schedule Editor */}
                <GlassCard className="p-6" glow="blue">
                  <div className="flex items-center gap-2 border-b border-white/10 pb-3">
                    <Shield className="h-4 w-4 text-blue-400" />
                    <h3 className="font-display text-base font-bold text-white">
                      Schedule &amp; Status (Asia/Kolkata)
                    </h3>
                  </div>

                  <form onSubmit={handleSaveSchedule} className="mt-4 space-y-4">
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-300">
                        Venue
                      </label>
                      <input
                        type="text"
                        value={venue}
                        onChange={(e) => setVenue(e.target.value)}
                        disabled={match.resultConfirmed}
                        className="w-full rounded-xl border border-white/10 bg-white/5 px-3.5 py-2 text-sm text-white disabled:opacity-50"
                      />
                    </div>

                    <div className="grid gap-3 sm:grid-cols-2">
                      <div>
                        <label className="mb-1 block text-xs font-medium text-slate-300">
                          Date &amp; Time (IST)
                        </label>
                        <input
                          type="datetime-local"
                          value={scheduledIst}
                          onChange={(e) => setScheduledIst(e.target.value)}
                          disabled={match.resultConfirmed}
                          className="w-full rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs text-white disabled:opacity-50"
                        />
                      </div>

                      <div>
                        <label className="mb-1 block text-xs font-medium text-slate-300">
                          Overs
                        </label>
                        <input
                          type="number"
                          min={1}
                          max={50}
                          value={overs}
                          onChange={(e) => setOvers(Number(e.target.value))}
                          disabled={match.resultConfirmed}
                          className="w-full rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-sm text-white disabled:opacity-50"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-300">
                        Match Status
                      </label>
                      <select
                        value={status}
                        onChange={(e) => setStatus(e.target.value as MatchStatus)}
                        disabled={match.resultConfirmed}
                        className="w-full rounded-xl border border-white/10 bg-slate-900/90 px-3 py-2 text-sm text-white disabled:opacity-50"
                      >
                        {editableStatuses.map((s) => (
                          <option key={s} value={s}>
                            {s}
                          </option>
                        ))}
                      </select>
                    </div>

                    <PrimaryButton
                      type="submit"
                      size="sm"
                      loading={savingSchedule}
                      disabled={match.resultConfirmed}
                      leftIcon={<Save className="h-3.5 w-3.5" />}
                    >
                      Save Schedule
                    </PrimaryButton>
                  </form>
                </GlassCard>

                {/* Score & Result Confirmation */}
                <GlassCard className="p-6" glow="teal">
                  <div className="flex items-center gap-2 border-b border-white/10 pb-3">
                    <Trophy className="h-4 w-4 text-emerald-400" />
                    <h3 className="font-display text-base font-bold text-white">
                      Enter Score &amp; Confirm Result
                    </h3>
                  </div>

                  {!match.teamA || !match.teamB ? (
                    <p className="mt-4 text-xs text-amber-300">
                      Both teams must advance into this match before entering scores.
                    </p>
                  ) : (
                    <form onSubmit={handleConfirmResult} className="mt-4 space-y-4">
                      {/* Team A Innings */}
                      <div className="rounded-xl border border-white/10 bg-white/[0.02] p-3">
                        <p className="mb-2 text-xs font-semibold text-emerald-300">
                          {match.teamA.teamName} Innings
                        </p>
                        <div className="grid grid-cols-3 gap-2">
                          <input
                            type="number"
                            min={0}
                            placeholder="Runs"
                            value={runsA}
                            onChange={(e) => setRunsA(Number(e.target.value))}
                            className="rounded-lg border border-white/10 bg-white/5 px-2.5 py-1.5 text-xs text-white"
                          />
                          <input
                            type="number"
                            min={0}
                            max={10}
                            placeholder="Wkts"
                            value={wicketsA}
                            onChange={(e) => setWicketsA(Number(e.target.value))}
                            className="rounded-lg border border-white/10 bg-white/5 px-2.5 py-1.5 text-xs text-white"
                          />
                          <input
                            type="text"
                            placeholder="Overs"
                            value={oversA}
                            onChange={(e) => setOversA(e.target.value)}
                            className="rounded-lg border border-white/10 bg-white/5 px-2.5 py-1.5 text-xs text-white"
                          />
                        </div>
                      </div>

                      {/* Team B Innings */}
                      <div className="rounded-xl border border-white/10 bg-white/[0.02] p-3">
                        <p className="mb-2 text-xs font-semibold text-teal-300">
                          {match.teamB.teamName} Innings
                        </p>
                        <div className="grid grid-cols-3 gap-2">
                          <input
                            type="number"
                            min={0}
                            placeholder="Runs"
                            value={runsB}
                            onChange={(e) => setRunsB(Number(e.target.value))}
                            className="rounded-lg border border-white/10 bg-white/5 px-2.5 py-1.5 text-xs text-white"
                          />
                          <input
                            type="number"
                            min={0}
                            max={10}
                            placeholder="Wkts"
                            value={wicketsB}
                            onChange={(e) => setWicketsB(Number(e.target.value))}
                            className="rounded-lg border border-white/10 bg-white/5 px-2.5 py-1.5 text-xs text-white"
                          />
                          <input
                            type="text"
                            placeholder="Overs"
                            value={oversB}
                            onChange={(e) => setOversB(e.target.value)}
                            className="rounded-lg border border-white/10 bg-white/5 px-2.5 py-1.5 text-xs text-white"
                          />
                        </div>
                      </div>

                      {/* Tie-break selector if scores are equal */}
                      {runsA === runsB && (
                        <div className="rounded-xl border border-amber-400/30 bg-amber-500/10 p-3">
                          <p className="text-xs font-semibold text-amber-200">
                            Tie-Break Rule: {tournament?.tieBreakRule ?? 'super_over'}
                          </p>
                          <select
                            required
                            value={tieWinnerId}
                            onChange={(e) => setTieWinnerId(e.target.value)}
                            className="mt-2 w-full rounded-lg border border-white/10 bg-slate-900/90 px-3 py-1.5 text-xs text-white"
                          >
                            <option value="">Select tie-break winner</option>
                            <option value={match.teamA.teamId}>{match.teamA.teamName}</option>
                            <option value={match.teamB.teamId}>{match.teamB.teamName}</option>
                          </select>
                        </div>
                      )}

                      <div>
                        <label className="mb-1 block text-xs font-medium text-slate-300">
                          Result Summary
                        </label>
                        <input
                          type="text"
                          required
                          value={resultSummary}
                          onChange={(e) => setResultSummary(e.target.value)}
                          placeholder="e.g., Coastal Strikers won by 18 runs"
                          className="w-full rounded-xl border border-white/10 bg-white/5 px-3.5 py-2 text-sm text-white"
                        />
                      </div>

                      <PrimaryButton
                        type="submit"
                        size="sm"
                        loading={confirmingResult}
                        leftIcon={<CheckCircle2 className="h-3.5 w-3.5" />}
                      >
                        Confirm Result &amp; Advance Winner
                      </PrimaryButton>
                    </form>
                  )}
                </GlassCard>
              </div>
            )}
          </>
        )}
      </main>

      <Footer />
    </div>
  );
}

