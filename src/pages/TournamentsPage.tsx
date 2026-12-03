import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { ArrowRight, Calendar, Clock, MapPin, Trophy, Users } from 'lucide-react';
import { db } from '@/config/firebase';
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { GlassCard } from '@/components/ui/GlassCard';
import { PrimaryButton } from '@/components/ui/PrimaryButton';
import { UserAvatar } from '@/components/ui/UserAvatar';
import { LoadingSpinner } from '@/components/ui/LoadingSpinner';
import { formatKolkataDateTime } from '@/utils/player';
import type { Tournament } from '@/types';

export function TournamentsPage() {
  const [tournaments, setTournaments] = useState<Tournament[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!db) {
      setLoading(false);
      return;
    }

    const q = query(collection(db, 'tournaments'), where('isPublished', '==', true));

    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs.map((d) => d.data() as Tournament);
        list.sort((a, b) => String(b.createdAt ?? '').localeCompare(String(a.createdAt ?? '')));
        setTournaments(list);
        setLoading(false);
      },
      () => setLoading(false)
    );

    return () => unsub();
  }, []);

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white sm:text-3xl">
            Tournaments
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Browse published community tournaments, registration deadlines (IST), and approved
            teams.
          </p>
        </div>

        {loading ? (
          <GlassCard className="p-12">
            <LoadingSpinner label="Loading tournaments..." />
          </GlassCard>
        ) : tournaments.length === 0 ? (
          <GlassCard className="p-10 text-center">
            <Trophy className="mx-auto h-10 w-10 text-emerald-500/60" />
            <h2 className="mt-3 font-display text-lg font-bold text-slate-900 dark:text-white">
              No Published Tournaments Yet
            </h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Check back soon for upcoming community tournaments.
            </p>
          </GlassCard>
        ) : (
          <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
            {tournaments.map((t) => {
              const slotsLeft = Math.max(0, t.maxTeams - t.registeredTeamsCount);
              return (
                <GlassCard
                  key={t.tournamentId}
                  hoverEffect
                  glow="emerald"
                  className="flex flex-col justify-between p-5"
                >
                  <div>
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <UserAvatar name={t.tournamentName} src={t.bannerUrl} size="md" />
                        <div className="min-w-0">
                          <h2 className="truncate font-display text-base font-bold text-slate-900 dark:text-white">
                            {t.tournamentName}
                          </h2>
                          <span className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                            {t.format}
                          </span>
                        </div>
                      </div>
                      <span className="shrink-0 rounded-full border border-emerald-400/30 bg-emerald-500/10 px-2.5 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                        {t.status}
                      </span>
                    </div>

                    <div className="mt-4 space-y-2 rounded-xl border border-slate-200/70 bg-slate-50/80 p-3 text-xs text-slate-600 dark:border-white/10 dark:bg-white/[0.02] dark:text-slate-300">
                      <p className="flex items-center gap-1.5">
                        <MapPin className="h-3.5 w-3.5 text-teal-500" />
                        {t.location}
                      </p>
                      <p className="flex items-center gap-1.5">
                        <Calendar className="h-3.5 w-3.5 text-blue-500" />
                        {new Date(t.tournamentStartDate).toLocaleDateString()} –{' '}
                        {new Date(t.tournamentEndDate).toLocaleDateString()}
                      </p>
                      <p className="flex items-center gap-1.5">
                        <Clock className="h-3.5 w-3.5 text-amber-500" />
                        Deadline: {formatKolkataDateTime(t.registrationCloseAt)}
                      </p>
                      <p className="flex items-center justify-between pt-1">
                        <span className="flex items-center gap-1.5">
                          <Users className="h-3.5 w-3.5 text-emerald-500" />
                          {t.registeredTeamsCount} Registered
                        </span>
                        <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                          {slotsLeft} slots left
                        </span>
                      </p>
                    </div>
                  </div>

                  <div className="mt-4">
                    <Link to={`/tournaments/${t.tournamentId}`}>
                      <PrimaryButton
                        size="sm"
                        fullWidth
                        rightIcon={<ArrowRight className="h-3.5 w-3.5" />}
                      >
                        View Details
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

