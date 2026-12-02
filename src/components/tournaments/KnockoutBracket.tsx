import { Link } from 'react-router-dom';
import { Crown, ExternalLink, MapPin, Trophy } from 'lucide-react';
import { UserAvatar } from '@/components/ui/UserAvatar';
import { formatKolkataDateTime } from '@/utils/player';
import type { CricketMatch, MatchStatus, Tournament } from '@/types';

interface KnockoutBracketProps {
  tournament: Tournament;
  matches: CricketMatch[];
}

const statusStyles: Record<MatchStatus, string> = {
  Scheduled: 'border-blue-400/30 bg-blue-500/15 text-blue-300',
  Live: 'border-emerald-400/50 bg-emerald-500/20 text-emerald-300 animate-pulse',
  Completed: 'border-teal-400/35 bg-teal-500/15 text-teal-200',
  Postponed: 'border-amber-400/35 bg-amber-500/15 text-amber-300',
  Cancelled: 'border-rose-400/35 bg-rose-500/15 text-rose-300',
};

export function KnockoutBracket({ tournament, matches }: KnockoutBracketProps) {
  if (matches.length === 0) {
    return (
      <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-8 text-center">
        <Trophy className="mx-auto h-8 w-8 text-slate-500" />
        <p className="mt-2 text-sm text-slate-300">
          Knockout bracket has not been generated yet.
        </p>
      </div>
    );
  }

  const totalRounds = matches[0]?.totalRounds ?? 1;
  const rounds = Array.from({ length: totalRounds }, (_, idx) => {
    const roundNum = idx + 1;
    const roundMatches = matches
      .filter((m) => m.roundIndex === roundNum)
      .sort((a, b) => a.matchNumber - b.matchNumber);
    return {
      roundIndex: roundNum,
      roundName: roundMatches[0]?.roundName ?? `Round ${roundNum}`,
      matches: roundMatches,
    };
  });

  return (
    <div className="space-y-6">
      {/* Champion Banner */}
      {tournament.championTeamName && (
        <div
          role="region"
          aria-label="Tournament Champion"
          className="flex flex-col items-center justify-between gap-4 rounded-2xl border border-emerald-400/40 bg-gradient-to-r from-emerald-500/20 via-teal-500/15 to-blue-500/20 p-5 backdrop-blur-xl shadow-[0_0_35px_-10px_rgba(16,185,129,0.55)] sm:flex-row"
        >
          <div className="flex items-center gap-4">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-500 text-slate-950 shadow-lg">
              <Crown className="h-6 w-6" />
            </div>
            <div>
              <p className="text-[11px] font-bold uppercase tracking-widest text-emerald-300">
                Tournament Champion
              </p>
              <h3 className="font-display text-xl font-extrabold text-white">
                {tournament.championTeamName}
              </h3>
            </div>
          </div>
          <UserAvatar
            name={tournament.championTeamName}
            src={tournament.championTeamLogoURL}
            size="lg"
          />
        </div>
      )}

      {/* Responsive Horizontal Bracket */}
      <div className="overflow-x-auto pb-4">
        <div
          className="grid min-w-[720px] gap-6"
          style={{ gridTemplateColumns: `repeat(${rounds.length}, minmax(230px, 1fr))` }}
        >
          {rounds.map((round) => (
            <section
              key={round.roundIndex}
              aria-label={round.roundName}
              className="flex flex-col gap-4"
            >
              <div className="rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-2 text-center">
                <h4 className="font-display text-xs font-bold uppercase tracking-wider text-emerald-300">
                  {round.roundName}
                </h4>
              </div>

              <div className="flex flex-1 flex-col justify-around gap-4">
                {round.matches.map((match) => {
                  const aWon =
                    match.resultConfirmed &&
                    match.winnerTeamId &&
                    match.teamA?.teamId === match.winnerTeamId;
                  const bWon =
                    match.resultConfirmed &&
                    match.winnerTeamId &&
                    match.teamB?.teamId === match.winnerTeamId;

                  return (
                    <Link
                      key={match.matchId}
                      to={`/matches/${match.matchId}`}
                      className="group block rounded-2xl border border-white/10 bg-slate-900/65 p-3.5 backdrop-blur-xl transition hover:border-emerald-400/40 hover:bg-slate-900/85 focus:outline-none focus:ring-2 focus:ring-emerald-400/50"
                    >
                      <div className="mb-2.5 flex items-center justify-between gap-2">
                        <span className="font-mono text-[10px] text-slate-400">
                          Match {match.matchNumber}
                        </span>
                        <div className="flex items-center gap-1.5">
                          {match.isBye && (
                            <span className="rounded-full border border-slate-500/30 bg-white/5 px-2 py-0.5 text-[10px] text-slate-300">
                              Bye
                            </span>
                          )}
                          <span
                            className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                              statusStyles[match.status] ?? statusStyles.Scheduled
                            }`}
                          >
                            {match.status}
                          </span>
                        </div>
                      </div>

                      {/* Team A */}
                      <div
                        className={`flex items-center justify-between gap-2 rounded-xl border px-2.5 py-2 ${
                          aWon
                            ? 'border-emerald-400/40 bg-emerald-500/15'
                            : 'border-white/5 bg-white/[0.02]'
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <UserAvatar
                            name={match.teamA?.teamName ?? 'TBD'}
                            src={match.teamA?.teamLogoURL}
                            size="sm"
                          />
                          <span
                            className={`truncate text-xs font-semibold ${
                              aWon ? 'text-emerald-200' : 'text-white'
                            }`}
                          >
                            {match.teamA?.teamName ?? 'TBD'}
                          </span>
                        </div>
                        {match.inningsA && (
                          <span className="shrink-0 font-mono text-xs font-bold text-emerald-300">
                            {match.inningsA.runs}/{match.inningsA.wickets}
                          </span>
                        )}
                      </div>

                      {/* Team B */}
                      <div
                        className={`mt-1.5 flex items-center justify-between gap-2 rounded-xl border px-2.5 py-2 ${
                          bWon
                            ? 'border-emerald-400/40 bg-emerald-500/15'
                            : 'border-white/5 bg-white/[0.02]'
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <UserAvatar
                            name={match.teamB?.teamName ?? (match.isBye ? 'BYE' : 'TBD')}
                            src={match.teamB?.teamLogoURL}
                            size="sm"
                          />
                          <span
                            className={`truncate text-xs font-semibold ${
                              bWon
                                ? 'text-emerald-200'
                                : match.isBye
                                  ? 'text-slate-500 italic'
                                  : 'text-white'
                            }`}
                          >
                            {match.teamB?.teamName ?? (match.isBye ? 'BYE' : 'TBD')}
                          </span>
                        </div>
                        {match.inningsB && (
                          <span className="shrink-0 font-mono text-xs font-bold text-teal-300">
                            {match.inningsB.runs}/{match.inningsB.wickets}
                          </span>
                        )}
                      </div>

                      <div className="mt-2.5 flex items-center justify-between text-[10px] text-slate-400">
                        <span className="flex items-center gap-1 truncate">
                          <MapPin className="h-3 w-3 shrink-0 text-teal-400" />
                          {match.venue || 'Venue TBD'}
                        </span>
                        <ExternalLink className="h-3 w-3 shrink-0 text-slate-500 group-hover:text-emerald-400" />
                      </div>
                      <p className="mt-1 text-[10px] text-slate-500">
                        {formatKolkataDateTime(match.scheduledAt)}
                      </p>
                      {match.resultSummary && (
                        <p className="mt-1.5 truncate text-[11px] font-medium text-emerald-300">
                          {match.resultSummary}
                        </p>
                      )}
                    </Link>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}

