import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { httpsCallable } from 'firebase/functions';
import { collection, onSnapshot, orderBy, query } from 'firebase/firestore';
import {
  AlertCircle,
  ArrowRight,
  Calendar,
  Camera,
  CheckCircle2,
  Clock,
  Lock,
  MapPin,
  Plus,
  Trophy,
  Users,
  X,
} from 'lucide-react';
import { db, functions } from '@/config/firebase';
import { uploadProfileImageToCloudinary } from '@/config/cloudinary';
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { GlassCard } from '@/components/ui/GlassCard';
import { PrimaryButton } from '@/components/ui/PrimaryButton';
import { UserAvatar } from '@/components/ui/UserAvatar';
import { LoadingSpinner } from '@/components/ui/LoadingSpinner';
import { useAuth } from '@/hooks/useAuth';
import { formatDeadlineCountdown } from '@/utils/player';
import type { MatchFormat, Tournament, TournamentRegistration } from '@/types';

const matchFormats: MatchFormat[] = ['Knockout', 'League', 'Group Stage'];

export function TournamentsPage() {
  const { hasPermission } = useAuth();
  const canCreate = hasPermission('tournament.create');
  const logoInputRef = useRef<HTMLInputElement>(null);

  const [tournaments, setTournaments] = useState<Tournament[]>([]);
  const [registrations, setRegistrations] = useState<TournamentRegistration[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCreateForm, setShowCreateForm] = useState(false);

  // Create Form State
  const [tournamentName, setTournamentName] = useState('');
  const [logoUrl, setLogoUrl] = useState<string | null>(null);
  const [description, setDescription] = useState('');
  const [venue, setVenue] = useState('');
  const [town, setTown] = useState('');
  const [matchFormat, setMatchFormat] = useState<MatchFormat>('Knockout');
  const [overs, setOvers] = useState(20);
  const [maximumTeams, setMaximumTeams] = useState(16);
  const [minimumPlayers, setMinimumPlayers] = useState(11);
  const [maximumPlayers, setMaximumPlayers] = useState(15);
  const [registrationStart, setRegistrationStart] = useState('');
  const [registrationDeadline, setRegistrationDeadline] = useState('');
  const [tournamentStart, setTournamentStart] = useState('');
  const [tournamentEnd, setTournamentEnd] = useState('');

  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);

  useEffect(() => {
    if (!db) {
      setLoading(false);
      return;
    }

    const q = query(collection(db, 'tournaments'), orderBy('createdAt', 'desc'));
    const unsubTournaments = onSnapshot(
      q,
      (snap) => {
        setTournaments(snap.docs.map((d) => d.data() as Tournament));
        setLoading(false);
      },
      () => {
        setLoading(false);
      }
    );

    const unsubRegs = onSnapshot(
      collection(db, 'tournamentRegistrations'),
      (snap) => {
        setRegistrations(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<TournamentRegistration, 'id'>),
          }))
        );
      },
      () => {
        // Ignore if not accessible
      }
    );

    return () => {
      unsubTournaments();
      unsubRegs();
    };
  }, []);

  const stats = useMemo(() => {
    const now = Date.now();
    const upcoming = tournaments.filter(
      (t) => !t.registrationLocked && Date.parse(t.registrationStart) > now
    ).length;
    const regOpen = tournaments.filter(
      (t) =>
        !t.registrationLocked &&
        t.status !== 'registration_closed' &&
        Date.parse(t.registrationStart) <= now &&
        Date.parse(t.registrationDeadline) > now
    ).length;
    const pendingRegs = registrations.filter((r) => r.status === 'pending').length;
    const approvedRegs = registrations.filter((r) => r.status === 'approved').length;

    return {
      totalTournaments: tournaments.length,
      upcoming,
      regOpen,
      totalRegisteredTeams: registrations.length,
      pendingRegs,
      approvedRegs,
    };
  }, [tournaments, registrations]);

  const handleLogoUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingLogo(true);
    setError(null);
    try {
      const res = await uploadProfileImageToCloudinary(file, 'cricpulse/tournaments');
      setLogoUrl(res.secureUrl);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Logo upload failed.');
    } finally {
      setUploadingLogo(false);
      if (logoInputRef.current) logoInputRef.current.value = '';
    }
  };

  const handleCreateTournament = async (e: FormEvent) => {
    e.preventDefault();
    if (!functions) return;
    setError(null);
    setBanner(null);
    setSubmitting(true);

    try {
      const fn = httpsCallable(functions, 'createTournament');
      await fn({
        tournamentName: tournamentName.trim(),
        logoUrl,
        description: description.trim(),
        venue: venue.trim(),
        town: town.trim(),
        matchFormat,
        overs,
        maximumTeams,
        minimumPlayers,
        maximumPlayers,
        registrationStart,
        registrationDeadline,
        tournamentStart,
        tournamentEnd,
      });

      setShowCreateForm(false);
      setTournamentName('');
      setDescription('');
      setVenue('');
      setTown('');
      setLogoUrl(null);
      setBanner('Tournament created successfully!');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create tournament.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <DashboardLayout>
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35 }}
        className="space-y-6"
      >
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <h1 className="font-display text-2xl font-bold text-white sm:text-3xl">
              Tournaments Hub
            </h1>
            <p className="mt-1 text-sm text-slate-400">
              Browse active cricket championships, track deadlines, and register verified squads.
            </p>
          </div>

          {canCreate && (
            <PrimaryButton
              onClick={() => setShowCreateForm((prev) => !prev)}
              leftIcon={showCreateForm ? <X className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
            >
              {showCreateForm ? 'Close Form' : 'Create Tournament'}
            </PrimaryButton>
          )}
        </div>

        {/* Tournament Dashboard KPIs */}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
          {[
            { label: 'Total Tournaments', value: stats.totalTournaments, color: 'text-white' },
            { label: 'Upcoming', value: stats.upcoming, color: 'text-blue-300' },
            { label: 'Registration Open', value: stats.regOpen, color: 'text-emerald-400' },
            { label: 'Registered Teams', value: stats.totalRegisteredTeams, color: 'text-teal-300' },
            { label: 'Pending Requests', value: stats.pendingRegs, color: 'text-amber-300' },
            { label: 'Approved Teams', value: stats.approvedRegs, color: 'text-emerald-300' },
          ].map((item) => (
            <GlassCard key={item.label} className="p-4" glow="teal">
              <p className="text-[11px] font-medium text-slate-400">{item.label}</p>
              <p className={`mt-1.5 font-display text-2xl font-bold ${item.color}`}>
                {item.value}
              </p>
            </GlassCard>
          ))}
        </div>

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

        {/* Create Tournament Form (tournament.create only) */}
        {canCreate && showCreateForm && (
          <GlassCard className="p-6 sm:p-7" glow="emerald">
            <h2 className="font-display text-lg font-bold text-white">
              Create New Tournament
            </h2>

            <form onSubmit={handleCreateTournament} className="mt-5 space-y-5">
              <div className="flex flex-col items-start gap-4 sm:flex-row sm:items-center">
                <UserAvatar name={tournamentName || 'TRN'} src={logoUrl} size="lg" />
                <div>
                  <input
                    ref={logoInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={handleLogoUpload}
                    className="hidden"
                  />
                  <PrimaryButton
                    type="button"
                    variant="secondary"
                    size="sm"
                    loading={uploadingLogo}
                    onClick={() => logoInputRef.current?.click()}
                    leftIcon={<Camera className="h-3.5 w-3.5" />}
                  >
                    Upload Tournament Logo
                  </PrimaryButton>
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-300">
                    Tournament Name
                  </label>
                  <input
                    type="text"
                    required
                    value={tournamentName}
                    onChange={(e) => setTournamentName(e.target.value)}
                    placeholder="Emerald Premier Cup 2026"
                    className="w-full rounded-xl border border-white/10 bg-white/5 px-3.5 py-2 text-sm text-white focus:border-emerald-400/50 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-300">
                    Venue / Ground
                  </label>
                  <input
                    type="text"
                    required
                    value={venue}
                    onChange={(e) => setVenue(e.target.value)}
                    placeholder="Chinnaswamy Turf"
                    className="w-full rounded-xl border border-white/10 bg-white/5 px-3.5 py-2 text-sm text-white focus:border-emerald-400/50 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-300">
                    Town / City
                  </label>
                  <input
                    type="text"
                    required
                    value={town}
                    onChange={(e) => setTown(e.target.value)}
                    placeholder="Bengaluru"
                    className="w-full rounded-xl border border-white/10 bg-white/5 px-3.5 py-2 text-sm text-white focus:border-emerald-400/50 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-300">
                  Description
                </label>
                <textarea
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Rules, prize pool, and tournament overview..."
                  className="w-full rounded-xl border border-white/10 bg-white/5 px-3.5 py-2 text-sm text-white focus:border-emerald-400/50 focus:outline-none"
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-300">
                    Match Format
                  </label>
                  <select
                    value={matchFormat}
                    onChange={(e) => setMatchFormat(e.target.value as MatchFormat)}
                    className="w-full rounded-xl border border-white/10 bg-slate-900/90 px-3 py-2 text-sm text-white focus:border-emerald-400/50 focus:outline-none"
                  >
                    {matchFormats.map((fmt) => (
                      <option key={fmt} value={fmt}>
                        {fmt}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-300">
                    Overs
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={50}
                    required
                    value={overs}
                    onChange={(e) => setOvers(Number(e.target.value))}
                    className="w-full rounded-xl border border-white/10 bg-white/5 px-3.5 py-2 text-sm text-white focus:border-emerald-400/50 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-300">
                    Max Teams
                  </label>
                  <input
                    type="number"
                    min={2}
                    required
                    value={maximumTeams}
                    onChange={(e) => setMaximumTeams(Number(e.target.value))}
                    className="w-full rounded-xl border border-white/10 bg-white/5 px-3.5 py-2 text-sm text-white focus:border-emerald-400/50 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-300">
                    Min Players
                  </label>
                  <input
                    type="number"
                    min={5}
                    required
                    value={minimumPlayers}
                    onChange={(e) => setMinimumPlayers(Number(e.target.value))}
                    className="w-full rounded-xl border border-white/10 bg-white/5 px-3.5 py-2 text-sm text-white focus:border-emerald-400/50 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-300">
                    Max Players
                  </label>
                  <input
                    type="number"
                    min={minimumPlayers}
                    required
                    value={maximumPlayers}
                    onChange={(e) => setMaximumPlayers(Number(e.target.value))}
                    className="w-full rounded-xl border border-white/10 bg-white/5 px-3.5 py-2 text-sm text-white focus:border-emerald-400/50 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-300">
                    Registration Start
                  </label>
                  <input
                    type="datetime-local"
                    required
                    value={registrationStart}
                    onChange={(e) => setRegistrationStart(e.target.value)}
                    className="w-full rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs text-white focus:border-emerald-400/50 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-300">
                    Registration Deadline
                  </label>
                  <input
                    type="datetime-local"
                    required
                    value={registrationDeadline}
                    onChange={(e) => setRegistrationDeadline(e.target.value)}
                    className="w-full rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs text-white focus:border-emerald-400/50 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-300">
                    Tournament Start
                  </label>
                  <input
                    type="date"
                    required
                    value={tournamentStart}
                    onChange={(e) => setTournamentStart(e.target.value)}
                    className="w-full rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs text-white focus:border-emerald-400/50 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-300">
                    Tournament End
                  </label>
                  <input
                    type="date"
                    required
                    value={tournamentEnd}
                    onChange={(e) => setTournamentEnd(e.target.value)}
                    className="w-full rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs text-white focus:border-emerald-400/50 focus:outline-none"
                  />
                </div>
              </div>

              <PrimaryButton type="submit" loading={submitting}>
                Publish Tournament
              </PrimaryButton>
            </form>
          </GlassCard>
        )}

        {/* Tournament Cards */}
        {loading ? (
          <GlassCard className="p-12">
            <LoadingSpinner label="Loading tournaments..." />
          </GlassCard>
        ) : tournaments.length === 0 ? (
          <GlassCard className="p-10 text-center">
            <Trophy className="mx-auto h-10 w-10 text-emerald-400/60" />
            <h2 className="mt-3 font-display text-lg font-bold text-white">
              No Tournaments Yet
            </h2>
            <p className="mt-1 text-xs text-slate-400">
              {canCreate
                ? 'Click "Create Tournament" above to launch the first tournament.'
                : 'Tournament Admins will publish upcoming tournaments soon.'}
            </p>
          </GlassCard>
        ) : (
          <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
            {tournaments.map((t) => {
              const countdown = formatDeadlineCountdown(t.registrationDeadline);
              const isLocked =
                t.registrationLocked || t.status === 'registration_closed' || countdown.expired;

              return (
                <GlassCard
                  key={t.tournamentId}
                  hoverEffect
                  glow={isLocked ? 'blue' : 'emerald'}
                  className="flex flex-col justify-between p-5"
                >
                  <div>
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <UserAvatar name={t.tournamentName} src={t.logoUrl} size="md" />
                        <div className="min-w-0">
                          <h3 className="truncate font-display text-base font-bold text-white">
                            {t.tournamentName}
                          </h3>
                          <p className="font-mono text-[11px] text-emerald-400">
                            {t.tournamentId}
                          </p>
                        </div>
                      </div>

                      <span className="shrink-0 rounded-full border border-teal-400/30 bg-teal-500/15 px-2.5 py-0.5 text-[10px] font-semibold text-teal-200">
                        {t.matchFormat} • {t.overs} Ov
                      </span>
                    </div>

                    <p className="mt-3 line-clamp-2 text-xs text-slate-400">
                      {t.description || 'Official CricPulse cricket tournament.'}
                    </p>

                    <div className="mt-4 space-y-2 rounded-xl border border-white/10 bg-white/[0.02] p-3 text-xs text-slate-300">
                      <div className="flex items-center justify-between">
                        <span className="flex items-center gap-1.5 text-slate-400">
                          <MapPin className="h-3.5 w-3.5 text-teal-400" />
                          {t.venue}, {t.town}
                        </span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="flex items-center gap-1.5 text-slate-400">
                          <Users className="h-3.5 w-3.5 text-emerald-400" />
                          Teams
                        </span>
                        <span className="font-semibold text-white">
                          {t.registeredTeamsCount} / {t.maximumTeams}
                        </span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="flex items-center gap-1.5 text-slate-400">
                          <Calendar className="h-3.5 w-3.5 text-blue-400" />
                          Starts
                        </span>
                        <span>{new Date(t.tournamentStart).toLocaleDateString()}</span>
                      </div>
                    </div>
                  </div>

                  <div className="mt-4 flex items-center justify-between gap-2 border-t border-white/10 pt-3">
                    {isLocked ? (
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-rose-300">
                        <Lock className="h-3.5 w-3.5" />
                        Registration Closed
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-300">
                        <Clock className="h-3.5 w-3.5" />
                        {countdown.label}
                      </span>
                    )}

                    <Link to={`/tournaments/${t.tournamentId}`}>
                      <PrimaryButton
                        size="sm"
                        variant="secondary"
                        rightIcon={<ArrowRight className="h-3.5 w-3.5" />}
                      >
                        Details
                      </PrimaryButton>
                    </Link>
                  </div>
                </GlassCard>
              );
            })}
          </div>
        )}
      </motion.div>
    </DashboardLayout>
  );
}

