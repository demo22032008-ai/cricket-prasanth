import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { collection, onSnapshot, orderBy, query, where } from 'firebase/firestore';
import { Calendar, Clock, MapPin, Trophy } from 'lucide-react';
import { db } from '@/config/firebase';
import { Navbar } from '@/components/layout/Navbar';
import { Footer } from '@/components/layout/Footer';
import { GlassCard } from '@/components/ui/GlassCard';
import { LoadingSpinner } from '@/components/ui/LoadingSpinner';
import { PrimaryButton } from '@/components/ui/PrimaryButton';
import { KnockoutBracket } from '@/components/tournaments/KnockoutBracket';
import { formatKolkataDateTime } from '@/utils/player';
import type { CricketMatch, Tournament } from '@/types';

export function PublicFixturesPage() {
  const [tournaments, setTournaments] = useState<Tournament[]>([]);
  const [selectedId, setSelectedId] = useState<string>('');
  const [matches, setMatches] = useState<CricketMatch[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!db) {
      setLoading(false);
      return;
    }

    const q = query(collection(db, 'tournaments'), orderBy('createdAt', 'desc'));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs.map((d) => d.data() as Tournament);
        setTournaments(list);
        if (list.length > 0 && !selectedId) {
          const withBracket = list.find((t) => t.bracketGenerated) ?? list[0];
          setSelectedId(withBracket.tournamentId);
        }
        setLoading(false);
      },
      () => setLoading(false)
    );

    return () => unsub();
  }, [selectedId]);

  useEffect(() => {
    if (!db || !selectedId) {
      setMatches([]);
      return;
    }

    const q = query(
      collection(db, 'matches'),
      where('tournamentId', '==', selectedId)
    );
    const unsub = onSnapshot(q, (snap) => {
      const list = snap.docs.map((d) => d.data() as CricketMatch);
      list.sort((a, b) =>
        a.roundIndex !== b.roundIndex
          ? a.roundIndex - b.roundIndex
          : a.matchNumber - b.matchNumber
      );
      setMatches(list);
    });

    return () => unsub();
  }, [selectedId]);

  const selectedTournament = tournaments.find((t) => t.tournamentId === selectedId);

  return (
    <div className="flex min-h-screen flex-col bg-pitch-grid">
      <Navbar />

      <main className="mx-auto w-full max-w-7xl flex-1 space-y-6 px-4 py-8 sm:px-6 lg:px-8">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <h1 className="font-display text-2xl font-bold text-white sm:text-3xl">
              Fixtures, Brackets &amp; Results
            </h1>
            <p className="mt-1 text-sm text-slate-400">
              All match times are displayed in Asia/Kolkata (IST).
            </p>
          </div>

          {tournaments.length > 0 && (
            <select
              aria-label="Select tournament"
              value={selectedId}
              onChange={(e) => setSelectedId(e.target.value)}
              className="rounded-xl border border-white/15 bg-slate-900/90 px-4 py-2.5 text-sm text-white focus:border-emerald-400/50 focus:outline-none"
            >
              {tournaments.map((t) => (
                <option key={t.tournamentId} value={t.tournamentId}>
                  {t.tournamentName} ({t.matchFormat})
                </option>
              ))}
            </select>
          )}
        </div>

        {loading ? (
          <GlassCard className="p-12">
            <LoadingSpinner label="Loading fixtures and brackets..." />
          </GlassCard>
        ) : !selectedTournament ? (
          <GlassCard className="p-10 text-center">
            <Trophy className="mx-auto h-10 w-10 text-emerald-400/60" />
            <h2 className="mt-3 font-display text-lg font-bold text-white">
              No Tournaments Available
            </h2>
            <p className="mt-1 text-xs text-slate-400">
              Public fixtures will appear once tournaments are published.
            </p>
          </GlassCard>
        ) : (
          <>
            <GlassCard className="p-6" glow="emerald">
              <div className="mb-4 flex items-center justify-between">
                <h2 className="font-display text-lg font-bold text-white">
                  Knockout Bracket — {selectedTournament.tournamentName}
                </h2>
                <span className="text-xs text-slate-400">
                  {matches.length} matches
                </span>
              </div>
              <KnockoutBracket tournament={selectedTournament} matches={matches} />
            </GlassCard>

            <GlassCard className="p-6" glow="teal">
              <h2 className="font-display text-lg font-bold text-white">
                Match Schedule &amp; Results
              </h2>

              {matches.length === 0 ? (
                <p className="mt-4 text-sm text-slate-400">No matches scheduled yet.</p>
              ) : (
                <div className="mt-4 grid gap-4 md:grid-cols-2">
                  {matches.map((m) => (
                    <div
                      key={m.matchId}
                      className="flex flex-col justify-between gap-3 rounded-2xl border border-white/10 bg-white/[0.03] p-4"
                    >
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-emerald-400">
                          {m.roundName} • Match {m.matchNumber}
                        </span>
                        <span className="rounded-full border border-white/10 bg-white/5 px-2.5 py-0.5 text-[11px] font-semibold text-slate-200">
                          {m.status}
                        </span>
                      </div>

                      <div className="flex items-center justify-between text-sm font-bold text-white">
                        <span>{m.teamA?.teamName ?? 'TBD'}</span>
                        <span className="text-xs font-normal text-slate-400">vs</span>
                        <span>{m.teamB?.teamName ?? (m.isBye ? 'BYE' : 'TBD')}</span>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
                        <span className="flex items-center gap-1">
                          <MapPin className="h-3.5 w-3.5 text-teal-400" />
                          {m.venue || 'TBD'}
                        </span>
                        <span className="flex items-center gap-1">
                          <Clock className="h-3.5 w-3.5 text-blue-400" />
                          {formatKolkataDateTime(m.scheduledAt)}
                        </span>
                      </div>

                      {m.resultSummary && (
                        <p className="text-xs font-medium text-emerald-300">
                          {m.resultSummary}
                        </p>
                      )}

                      <Link to={`/matches/${m.matchId}`} className="self-end">
                        <PrimaryButton
                          size="sm"
                          variant="secondary"
                          leftIcon={<Calendar className="h-3.5 w-3.5" />}
                        >
                          Match Details
                        </PrimaryButton>
                      </Link>
                    </div>
                  ))}
                </div>
              )}
            </GlassCard>
          </>
        )}
      </main>

      <Footer />
    </div>
  );
}

