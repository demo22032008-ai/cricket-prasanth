import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { collection, onSnapshot } from 'firebase/firestore';
import { BadgeCheck, Search, Shield, Trophy, Users } from 'lucide-react';
import { db } from '@/config/firebase';
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { GlassCard } from '@/components/ui/GlassCard';
import { UserAvatar } from '@/components/ui/UserAvatar';
import { LoadingSpinner } from '@/components/ui/LoadingSpinner';
import { PrimaryButton } from '@/components/ui/PrimaryButton';
import { VerificationStatusBadge } from '@/components/ui/VerificationStatusBadge';
import type { PublicPlayerProfile } from '@/types';

export function PlayersPage() {
  const [players, setPlayers] = useState<PublicPlayerProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [gameFilter, setGameFilter] = useState('all');
  const [teamFilter, setTeamFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');

  useEffect(() => {
    if (!db) {
      setLoading(false);
      return;
    }

    const unsub = onSnapshot(
      collection(db, 'publicPlayers'),
      (snap) => {
        setPlayers(
          snap.docs
            .map((d) => d.data() as PublicPlayerProfile)
            .filter((p) => p.isActive !== false)
        );
        setLoading(false);
      },
      () => setLoading(false)
    );

    return () => unsub();
  }, []);

  const gameOptions = useMemo(() => {
    const set = new Set<string>(['Cricket']);
    players.forEach((p) => {
      if (p.gameName) set.add(p.gameName);
    });
    return Array.from(set);
  }, [players]);

  const teamOptions = useMemo(() => {
    const set = new Set<string>();
    players.forEach((p) => {
      if (p.teamName) set.add(p.teamName);
    });
    return Array.from(set).sort();
  }, [players]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return players.filter((p) => {
      const matchSearch =
        !q ||
        p.displayName.toLowerCase().includes(q) ||
        (p.username ?? '').toLowerCase().includes(q) ||
        p.playerId.toLowerCase().includes(q) ||
        (p.hometown ?? '').toLowerCase().includes(q);

      const game = p.gameName || 'Cricket';
      const matchGame = gameFilter === 'all' || game === gameFilter;
      const matchTeam = teamFilter === 'all' || (p.teamName ?? '') === teamFilter;
      const matchStatus =
        statusFilter === 'all' ||
        (statusFilter === 'not_verified'
          ? p.verificationStatus === 'not_verified' || p.verificationStatus === 'not_requested'
          : p.verificationStatus === statusFilter);

      return matchSearch && matchGame && matchTeam && matchStatus;
    });
  }, [players, search, gameFilter, teamFilter, statusFilter]);

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white sm:text-3xl">
              Search Players
            </h1>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
              Search players by name, username, Player ID, or Game ID. Only public details are
              shown.
            </p>
          </div>
        </div>

        {/* Search & Filters */}
        <GlassCard className="p-4" glow="emerald">
          <div className="grid gap-3 md:grid-cols-4">
            <div className="relative md:col-span-2">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by player name, username, Player ID, or Game ID..."
                className="w-full rounded-xl border border-slate-200 bg-white/80 py-2.5 pl-10 pr-4 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-400 focus:outline-none dark:border-white/10 dark:bg-white/5 dark:text-white"
              />
            </div>

            <select
              value={gameFilter}
              onChange={(e) => setGameFilter(e.target.value)}
              aria-label="Filter by game"
              className="rounded-xl border border-slate-200 bg-white/80 px-3 py-2.5 text-sm text-slate-900 dark:border-white/10 dark:bg-slate-900 dark:text-white"
            >
              <option value="all">All Games</option>
              {gameOptions.map((g) => (
                <option key={g} value={g}>
                  {g}
                </option>
              ))}
            </select>

            <div className="grid grid-cols-2 gap-2">
              <select
                value={teamFilter}
                onChange={(e) => setTeamFilter(e.target.value)}
                aria-label="Filter by team"
                className="rounded-xl border border-slate-200 bg-white/80 px-2.5 py-2.5 text-xs text-slate-900 dark:border-white/10 dark:bg-slate-900 dark:text-white"
              >
                <option value="all">All Teams</option>
                {teamOptions.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>

              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                aria-label="Filter by verified status"
                className="rounded-xl border border-slate-200 bg-white/80 px-2.5 py-2.5 text-xs text-slate-900 dark:border-white/10 dark:bg-slate-900 dark:text-white"
              >
                <option value="all">All Status</option>
                <option value="verified">Verified</option>
                <option value="pending">Pending</option>
                <option value="not_verified">Incomplete</option>
              </select>
            </div>
          </div>
        </GlassCard>

        {loading ? (
          <GlassCard className="p-12">
            <LoadingSpinner label="Loading players..." />
          </GlassCard>
        ) : filtered.length === 0 ? (
          <GlassCard className="p-10 text-center">
            <Users className="mx-auto h-10 w-10 text-emerald-500/60" />
            <h2 className="mt-3 font-display text-lg font-bold text-slate-900 dark:text-white">
              No Matching Players Found
            </h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Try adjusting your search query or filters.
            </p>
          </GlassCard>
        ) : (
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {filtered.map((player) => {
              const isVerified = player.verificationStatus === 'verified';
              const primaryRole =
                player.cricketRoles && player.cricketRoles.length > 0
                  ? player.cricketRoles[0]
                  : 'All-rounder';
              return (
                <GlassCard
                  key={player.playerId}
                  hoverEffect
                  glow={isVerified ? 'emerald' : 'teal'}
                  className="overflow-hidden rounded-2xl p-5"
                >
                  {/* Player Identity Card Header */}
                  <div className="flex items-center justify-between border-b border-slate-200/70 pb-3 dark:border-white/10">
                    <span className="inline-flex items-center gap-1.5 font-display text-[10px] font-bold uppercase tracking-widest text-emerald-600 dark:text-emerald-400">
                      <Shield className="h-3.5 w-3.5" />
                      Player Identity Card
                    </span>
                    <VerificationStatusBadge status={player.verificationStatus} />
                  </div>

                  {/* Contained Image + Identity */}
                  <div className="mt-4 flex items-center gap-3.5">
                    <div className="shrink-0 overflow-hidden rounded-2xl border border-emerald-400/35 bg-slate-900/5 p-0.5 dark:bg-white/5">
                      <UserAvatar name={player.displayName} src={player.photoURL} size="lg" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <h3 className="truncate font-display text-base font-bold text-slate-900 dark:text-white">
                          {player.displayName}
                        </h3>
                        {isVerified && (
                          <BadgeCheck className="h-4 w-4 shrink-0 text-emerald-500" />
                        )}
                      </div>
                      <p className="mt-0.5 font-mono text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                        Player ID: {player.playerId}
                      </p>
                      {player.username && (
                        <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                          @{player.username}
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Clean Player Info Grid */}
                  <div className="mt-4 grid grid-cols-2 gap-2 text-xs">
                    <div className="rounded-xl border border-slate-200/70 bg-slate-50/80 px-3 py-2 dark:border-white/10 dark:bg-white/[0.02]">
                      <p className="text-[10px] uppercase tracking-wider text-slate-400">Age</p>
                      <p className="mt-0.5 font-semibold text-slate-900 dark:text-white">
                        {player.age !== null && player.age !== undefined
                          ? `${player.age} years`
                          : '—'}
                      </p>
                    </div>
                    <div className="rounded-xl border border-slate-200/70 bg-slate-50/80 px-3 py-2 dark:border-white/10 dark:bg-white/[0.02]">
                      <p className="text-[10px] uppercase tracking-wider text-slate-400">Game</p>
                      <p className="mt-0.5 truncate font-semibold text-slate-900 dark:text-white">
                        {player.gameName || 'Cricket'}
                      </p>
                    </div>
                    <div className="rounded-xl border border-slate-200/70 bg-slate-50/80 px-3 py-2 dark:border-white/10 dark:bg-white/[0.02]">
                      <p className="text-[10px] uppercase tracking-wider text-slate-400">Team</p>
                      <p className="mt-0.5 truncate font-semibold text-slate-900 dark:text-white">
                        {player.teamName || 'Free Agent'}
                      </p>
                    </div>
                    <div className="rounded-xl border border-slate-200/70 bg-slate-50/80 px-3 py-2 dark:border-white/10 dark:bg-white/[0.02]">
                      <p className="text-[10px] uppercase tracking-wider text-slate-400">
                        Game Role
                      </p>
                      <p className="mt-0.5 truncate font-semibold text-slate-900 dark:text-white">
                        {primaryRole}
                      </p>
                    </div>
                  </div>

                  <div className="mt-4">
                    <Link to={`/player/${player.playerId}`}>
                      <PrimaryButton
                        variant="secondary"
                        size="sm"
                        fullWidth
                        leftIcon={<Trophy className="h-3.5 w-3.5" />}
                      >
                        View Profile
                      </PrimaryButton>
                    </Link>
                  </div>
                </GlassCard>
              );
            })}
          </div>
        )}
      </div>
    </DashboardLayout>
  );
}
