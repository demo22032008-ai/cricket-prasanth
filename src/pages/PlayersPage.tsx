import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { collection, onSnapshot } from 'firebase/firestore';
import { BadgeCheck, MapPin, Search, Users } from 'lucide-react';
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

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return players;
    return players.filter(
      (p) =>
        p.displayName.toLowerCase().includes(q) ||
        p.playerId.toLowerCase().includes(q) ||
        (p.hometown ?? '').toLowerCase().includes(q)
    );
  }, [players, search]);

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white sm:text-3xl">
              Community Players
            </h1>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
              Verified cricket players across the community. Private contact details are never shown.
            </p>
          </div>

          <div className="relative w-full sm:w-72">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, ID, or location..."
              className="w-full rounded-xl border border-slate-200 bg-white/80 py-2.5 pl-10 pr-4 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-400 focus:outline-none dark:border-white/10 dark:bg-white/5 dark:text-white"
            />
          </div>
        </div>

        {loading ? (
          <GlassCard className="p-12">
            <LoadingSpinner label="Loading verified players..." />
          </GlassCard>
        ) : filtered.length === 0 ? (
          <GlassCard className="p-10 text-center">
            <Users className="mx-auto h-10 w-10 text-emerald-500/60" />
            <h2 className="mt-3 font-display text-lg font-bold text-slate-900 dark:text-white">
              No Verified Players Found
            </h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Verified players will appear here once approved by an Admin.
            </p>
          </GlassCard>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {filtered.map((player) => (
              <GlassCard key={player.playerId} hoverEffect glow="emerald" className="p-5">
                <div className="flex items-center gap-3.5">
                  <UserAvatar name={player.displayName} src={player.photoURL} size="lg" />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <h3 className="truncate font-display text-base font-bold text-slate-900 dark:text-white">
                        {player.displayName}
                      </h3>
                      {player.verificationStatus === 'verified' && (
                        <BadgeCheck className="h-4 w-4 shrink-0 text-emerald-500" />
                      )}
                    </div>
                    <p className="font-mono text-xs text-emerald-600 dark:text-emerald-400">
                      {player.playerId} {player.teamName ? `• ${player.teamName}` : ''}
                    </p>
                    <div className="mt-1">
                      <VerificationStatusBadge status={player.verificationStatus} />
                    </div>
                    <p className="mt-0.5 flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400">
                      <MapPin className="h-3 w-3 text-teal-500" />
                      {player.hometown || 'Community Player'}
                    </p>
                  </div>
                </div>

                {player.cricketRoles && player.cricketRoles.length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {player.cricketRoles.map((role) => (
                      <span
                        key={role}
                        className="rounded-full border border-emerald-400/30 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-300"
                      >
                        {role}
                      </span>
                    ))}
                  </div>
                )}

                <div className="mt-4">
                  <Link to={`/player/${player.playerId}`}>
                    <PrimaryButton variant="secondary" size="sm" fullWidth>
                      View Public Card
                    </PrimaryButton>
                  </Link>
                </div>
              </GlassCard>
            ))}
          </div>
        )}
      </div>
    </DashboardLayout>
  );
}

