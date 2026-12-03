import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { httpsCallable } from 'firebase/functions';
import {
  collection,
  doc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import {
  AlertCircle,
  BadgeCheck,
  Camera,
  Check,
  CheckCircle2,
  Edit3,
  Eye,
  Lock,
  Plus,
  Shield,
  Trophy,
  Unlock,
  UserCog,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { db, functions } from '@/config/firebase';
import { uploadProfileImageToCloudinary } from '@/config/cloudinary';
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { GlassCard } from '@/components/ui/GlassCard';
import { PrimaryButton } from '@/components/ui/PrimaryButton';
import { UserAvatar } from '@/components/ui/UserAvatar';
import { VerificationStatusBadge } from '@/components/ui/VerificationStatusBadge';
import {
  formatKolkataDateTime,
  fromKolkataInputValue,
  toKolkataInputValue,
} from '@/utils/player';
import type {
  Tournament,
  TournamentApplication,
  TournamentFormat,
  TournamentStatus,
  UserProfile,
  UserRole,
} from '@/types';

const formats: TournamentFormat[] = ['Knockout', 'League', 'Friendly'];
const statuses: TournamentStatus[] = [
  'Draft',
  'Upcoming',
  'Registration Open',
  'Registration Closed',
  'Under Review',
  'Teams Confirmed',
  'Completed',
  'Cancelled',
];

export function ProAdminDashboardPage() {
  const { user } = useAuth();
  const bannerInputRef = useRef<HTMLInputElement>(null);

  const [tournaments, setTournaments] = useState<Tournament[]>([]);
  const [applications, setApplications] = useState<TournamentApplication[]>([]);
  const [usersList, setUsersList] = useState<UserProfile[]>([]);
  const [userSearch, setUserSearch] = useState('');
  const [roleUpdatingUid, setRoleUpdatingUid] = useState<string | null>(null);
  const [selectedTournamentId, setSelectedTournamentId] = useState<string>('');
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | undefined>(undefined);

  // Form state (Asia/Kolkata inputs)
  const [tournamentName, setTournamentName] = useState('');
  const [description, setDescription] = useState('');
  const [bannerUrl, setBannerUrl] = useState<string | null>(null);
  const [location, setLocation] = useState('');
  const [format, setFormat] = useState<TournamentFormat>('Knockout');
  const [maxTeams, setMaxTeams] = useState(16);
  const [minPlayers, setMinPlayers] = useState(11);
  const [maxPlayers, setMaxPlayers] = useState(15);
  const [regOpenIst, setRegOpenIst] = useState('');
  const [regCloseIst, setRegCloseIst] = useState('');
  const [teamVerIst, setTeamVerIst] = useState('');
  const [finalRosterIst, setFinalRosterIst] = useState('');
  const [rosterLockIst, setRosterLockIst] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [requireVerifiedTeam, setRequireVerifiedTeam] = useState(true);
  const [requireVerifiedPlayers, setRequireVerifiedPlayers] = useState(true);
  const [eligibilityNotes, setEligibilityNotes] = useState('');
  const [status, setStatus] = useState<TournamentStatus>('Registration Open');
  const [isPublished, setIsPublished] = useState(true);

  const [uploadingBanner, setUploadingBanner] = useState(false);
  const [saving, setSaving] = useState(false);
  const [actionLoadingId, setActionLoadingId] = useState<string | null>(null);
  const [reviewingApp, setReviewingApp] = useState<TournamentApplication | null>(null);
  const [decisionReason, setDecisionReason] = useState('');
  const [exceptionReason, setExceptionReason] = useState('');
  const [banner, setBanner] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!db) return;

    const unsubT = onSnapshot(
      query(collection(db, 'tournaments'), orderBy('createdAt', 'desc')),
      (snap) => {
        const list = snap.docs.map((d) => d.data() as Tournament);
        setTournaments(list);
        if (list.length > 0 && !selectedTournamentId) {
          setSelectedTournamentId(list[0].tournamentId);
        }
      },
      (err) => {
        setError(err.message || 'Failed to load tournaments.');
      }
    );

    const unsubA = onSnapshot(
      query(collection(db, 'tournamentApplications'), orderBy('submittedAt', 'desc')),
      (snap) => {
        setApplications(snap.docs.map((d) => d.data() as TournamentApplication));
      },
      (err) => {
        setError(err.message || 'Failed to load tournament applications.');
      }
    );

    const unsubU = onSnapshot(
      collection(db, 'users'),
      (snap) => {
        setUsersList(snap.docs.map((d) => d.data() as UserProfile));
      },
      (err) => {
        setError(err.message || 'Failed to load users.');
      }
    );

    return () => {
      unsubT();
      unsubA();
      unsubU();
    };
  }, [selectedTournamentId]);

  const stats = useMemo(() => {
    const totalSlots = tournaments.reduce((acc, t) => acc + (t.maxTeams ?? 0), 0);
    const takenSlots = tournaments.reduce((acc, t) => acc + (t.registeredTeamsCount ?? 0), 0);
    return {
      totalTournaments: tournaments.length,
      upcoming: tournaments.filter((t) => t.status === 'Upcoming').length,
      openRegistrations: tournaments.filter(
        (t) => t.status === 'Registration Open' && !t.registrationLocked
      ).length,
      totalApplications: applications.length,
      pendingReviews: applications.filter(
        (a) => a.status === 'Submitted' || a.status === 'Under Review'
      ).length,
      approvedTeams: applications.filter((a) => a.status === 'Approved').length,
      rejectedTeams: applications.filter(
        (a) => a.status === 'Rejected' || a.status === 'Disqualified'
      ).length,
      availableSlots: Math.max(0, totalSlots - takenSlots),
    };
  }, [tournaments, applications]);

  const filteredApps = useMemo(
    () =>
      selectedTournamentId
        ? applications.filter((a) => a.tournamentId === selectedTournamentId)
        : applications,
    [applications, selectedTournamentId]
  );

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    if (!q) return usersList;
    return usersList.filter(
      (u) =>
        u.displayName?.toLowerCase().includes(q) ||
        u.email?.toLowerCase().includes(q) ||
        u.playerId?.toLowerCase().includes(q) ||
        u.role?.toLowerCase().includes(q)
    );
  }, [usersList, userSearch]);

  const handleSetUserRole = async (
    targetUid: string,
    role: UserRole,
    canVerifyAadhaar?: boolean
  ) => {
    if (!functions) return;
    setRoleUpdatingUid(targetUid);
    setError(null);
    setBanner(null);
    try {
      if (functions) {
        try {
          const fn = httpsCallable(functions, 'proAdminSetUserRole');
          await fn({ targetUid, role, canVerifyAadhaar });
          setBanner(
            `Updated role to ${role}${canVerifyAadhaar ? ' (with Aadhaar verification access)' : ''}.`
          );
          return;
        } catch (fnErr) {
          const code = (fnErr as { code?: string })?.code ?? '';
          const msg = fnErr instanceof Error ? fnErr.message : '';
          if (
            !code.includes('internal') &&
            !code.includes('not-found') &&
            !code.includes('unavailable') &&
            msg !== 'internal'
          ) {
            throw fnErr;
          }
        }
      }

      if (!db) throw new Error('Firebase Firestore is not configured.');
      await updateDoc(doc(db, 'users', targetUid), {
        role,
        canVerifyAadhaar: Boolean(canVerifyAadhaar),
        isTeamLeader: role === 'team_leader',
        updatedAt: serverTimestamp(),
      });
      setBanner(
        `Updated role to ${role}${canVerifyAadhaar ? ' (with Aadhaar verification access)' : ''}.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update user role.');
    } finally {
      setRoleUpdatingUid(null);
    }
  };

  const resetForm = () => {
    setEditingId(undefined);
    setTournamentName('');
    setDescription('');
    setBannerUrl(null);
    setLocation('');
    setFormat('Knockout');
    setMaxTeams(16);
    setMinPlayers(11);
    setMaxPlayers(15);
    setRegOpenIst('');
    setRegCloseIst('');
    setTeamVerIst('');
    setFinalRosterIst('');
    setRosterLockIst('');
    setStartDate('');
    setEndDate('');
    setRequireVerifiedTeam(true);
    setRequireVerifiedPlayers(true);
    setEligibilityNotes('');
    setStatus('Registration Open');
    setIsPublished(true);
  };

  const openEdit = (t: Tournament) => {
    setEditingId(t.tournamentId);
    setTournamentName(t.tournamentName);
    setDescription(t.description);
    setBannerUrl(t.bannerUrl ?? null);
    setLocation(t.location);
    setFormat(t.format);
    setMaxTeams(t.maxTeams);
    setMinPlayers(t.minPlayers);
    setMaxPlayers(t.maxPlayers);
    setRegOpenIst(toKolkataInputValue(t.registrationOpenAt));
    setRegCloseIst(toKolkataInputValue(t.registrationCloseAt));
    setTeamVerIst(toKolkataInputValue(t.teamVerificationDeadline));
    setFinalRosterIst(toKolkataInputValue(t.finalRosterDeadline));
    setRosterLockIst(toKolkataInputValue(t.rosterLockAt));
    setStartDate(t.tournamentStartDate.slice(0, 10));
    setEndDate(t.tournamentEndDate.slice(0, 10));
    setRequireVerifiedTeam(t.requireVerifiedTeam);
    setRequireVerifiedPlayers(t.requireVerifiedPlayers);
    setEligibilityNotes(t.eligibilityNotes ?? '');
    setStatus(t.status);
    setIsPublished(t.isPublished);
    setShowForm(true);
  };

  const handleBannerUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingBanner(true);
    setError(null);
    try {
      const res = await uploadProfileImageToCloudinary(file, 'cricpulse/tournaments');
      setBannerUrl(res.secureUrl);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Banner upload failed.');
    } finally {
      setUploadingBanner(false);
      if (bannerInputRef.current) bannerInputRef.current.value = '';
    }
  };

  const handleSaveTournament = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setBanner(null);

    const registrationOpenAt = fromKolkataInputValue(regOpenIst);
    const registrationCloseAt = fromKolkataInputValue(regCloseIst);
    const teamVerificationDeadline = fromKolkataInputValue(teamVerIst);
    const finalRosterDeadline = fromKolkataInputValue(finalRosterIst);
    const rosterLockAt = fromKolkataInputValue(rosterLockIst);
    const tournamentStartDate = `${startDate}T09:00:00+05:30`;
    const tournamentEndDate = `${endDate}T18:00:00+05:30`;

    if (new Date(registrationCloseAt) <= new Date(registrationOpenAt)) {
      setError('Registration Close (IST) must be after Registration Open (IST).');
      setSaving(false);
      return;
    }

    const payload = {
      tournamentId: editingId,
      tournamentName,
      description,
      bannerUrl,
      location,
      format,
      maxTeams,
      minPlayers,
      maxPlayers,
      registrationOpenAt,
      registrationCloseAt,
      teamVerificationDeadline,
      finalRosterDeadline,
      rosterLockAt,
      tournamentStartDate,
      tournamentEndDate,
      requireVerifiedTeam,
      requireVerifiedPlayers,
      eligibilityNotes,
      status,
      isPublished,
    };

    try {
      if (functions) {
        try {
          const fn = httpsCallable(functions, 'proAdminUpsertTournament');
          await fn(payload);
          setShowForm(false);
          resetForm();
          setBanner(editingId ? 'Tournament updated.' : 'Tournament created.');
          return;
        } catch (fnErr) {
          const code = (fnErr as { code?: string })?.code ?? '';
          const msg = fnErr instanceof Error ? fnErr.message : '';
          const isUnavailable =
            code.includes('internal') ||
            code.includes('not-found') ||
            code.includes('unavailable') ||
            msg === 'internal';
          if (!isUnavailable) throw fnErr;
        }
      }

      if (!db) throw new Error('Firebase Firestore is not configured.');

      const tournamentId =
        editingId ||
        `TOUR-${new Date().getFullYear()}-${Math.random().toString(36).substring(2, 8).toUpperCase()}`;

      await setDoc(
        doc(db, 'tournaments', tournamentId),
        {
          ...payload,
          tournamentId,
          registrationLocked: false,
          ...(!editingId ? { registeredTeamsCount: 0, createdBy: user?.uid ?? '', createdAt: serverTimestamp() } : {}),
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
      setShowForm(false);
      resetForm();
      setBanner(editingId ? 'Tournament updated.' : 'Tournament created.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save tournament.');
    } finally {
      setSaving(false);
    }
  };

  const handleStateToggle = async (
    t: Tournament,
    updates: { isPublished?: boolean; registrationLocked?: boolean; status?: TournamentStatus }
  ) => {
    setActionLoadingId(t.tournamentId);
    setError(null);
    setBanner(null);
    try {
      if (functions) {
        try {
          const fn = httpsCallable(functions, 'proAdminSetTournamentState');
          await fn({ tournamentId: t.tournamentId, ...updates });
          setBanner(`Updated ${t.tournamentName}.`);
          return;
        } catch (fnErr) {
          const code = (fnErr as { code?: string })?.code ?? '';
          const msg = fnErr instanceof Error ? fnErr.message : '';
          if (
            !code.includes('internal') &&
            !code.includes('not-found') &&
            !code.includes('unavailable') &&
            msg !== 'internal'
          ) {
            throw fnErr;
          }
        }
      }

      if (!db) throw new Error('Firebase Firestore is not configured.');
      await updateDoc(doc(db, 'tournaments', t.tournamentId), {
        ...updates,
        updatedAt: serverTimestamp(),
      });
      setBanner(`Updated ${t.tournamentName}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update tournament state.');
    } finally {
      setActionLoadingId(null);
    }
  };

  const handleReviewApp = async (
    applicationId: string,
    decision: 'Under Review' | 'Approved' | 'Rejected' | 'Disqualified',
    reason = ''
  ) => {
    setActionLoadingId(applicationId);
    setError(null);
    setBanner(null);
    try {
      if (functions) {
        try {
          const fn = httpsCallable(functions, 'proAdminReviewApplication');
          await fn({
            applicationId,
            decision,
            reason,
            ...(exceptionReason.trim() ? { exceptionReason: exceptionReason.trim() } : {}),
          });
          setReviewingApp(null);
          setDecisionReason('');
          setExceptionReason('');
          setBanner(`Application marked as ${decision}.`);
          return;
        } catch (fnErr) {
          const code = (fnErr as { code?: string })?.code ?? '';
          const msg = fnErr instanceof Error ? fnErr.message : '';
          if (
            !code.includes('internal') &&
            !code.includes('not-found') &&
            !code.includes('unavailable') &&
            msg !== 'internal'
          ) {
            throw fnErr;
          }
        }
      }

      if (!db) throw new Error('Firebase Firestore is not configured.');
      await updateDoc(doc(db, 'tournamentApplications', applicationId), {
        status: decision,
        reviewNote: reason,
        updatedAt: serverTimestamp(),
      });
      setReviewingApp(null);
      setDecisionReason('');
      setExceptionReason('');
      setBanner(`Application marked as ${decision}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to review application.');
    } finally {
      setActionLoadingId(null);
    }
  };

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <GlassCard className="p-6" glow="emerald">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
            <div>
              <div className="inline-flex items-center gap-2 rounded-full border border-emerald-400/30 bg-emerald-500/15 px-3 py-1 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                <Shield className="h-3.5 w-3.5" />
                <span>Pro Admin Tournament Panel</span>
              </div>
              <h1 className="mt-3 font-display text-2xl font-bold text-slate-900 dark:text-white sm:text-3xl">
                Tournament Creation &amp; Registration Control
              </h1>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                All deadlines use Asia/Kolkata (IST) and are enforced on the server.
              </p>
            </div>

            <PrimaryButton
              onClick={() => {
                if (showForm) {
                  setShowForm(false);
                  resetForm();
                } else {
                  resetForm();
                  setShowForm(true);
                }
              }}
              leftIcon={showForm ? <X className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
            >
              {showForm ? 'Close Form' : 'Create Tournament'}
            </PrimaryButton>
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-200/70 pt-4 dark:border-white/10">
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              Quick Panel Switcher:
            </span>
            <Link
              to="/pro-admin"
              className="rounded-xl border border-emerald-400/40 bg-emerald-500/15 px-3 py-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300"
            >
              Pro Admin Panel
            </Link>
            <Link
              to="/admin"
              className="rounded-xl border border-slate-200 bg-white/70 px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:border-teal-400/50 dark:border-white/10 dark:bg-white/5 dark:text-slate-200"
            >
              Community Admin Panel
            </Link>
            <Link
              to="/teams"
              className="rounded-xl border border-slate-200 bg-white/70 px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:border-teal-400/50 dark:border-white/10 dark:bg-white/5 dark:text-slate-200"
            >
              Teams &amp; Leader View
            </Link>
            <Link
              to="/profile"
              className="rounded-xl border border-slate-200 bg-white/70 px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:border-teal-400/50 dark:border-white/10 dark:bg-white/5 dark:text-slate-200"
            >
              My Profile
            </Link>
          </div>
        </GlassCard>

        {/* 8 Pro Admin KPIs */}
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {[
            { label: 'Total Tournaments', value: stats.totalTournaments },
            { label: 'Upcoming Tournaments', value: stats.upcoming },
            { label: 'Open Registrations', value: stats.openRegistrations },
            { label: 'Total Applications', value: stats.totalApplications },
            { label: 'Pending Team Reviews', value: stats.pendingReviews },
            { label: 'Approved Teams', value: stats.approvedTeams },
            { label: 'Rejected / Disqualified', value: stats.rejectedTeams },
            { label: 'Available Team Slots', value: stats.availableSlots },
          ].map((k) => (
            <GlassCard key={k.label} className="p-4" glow="teal">
              <p className="text-xs text-slate-500 dark:text-slate-400">{k.label}</p>
              <p className="mt-1 font-display text-2xl font-bold text-slate-900 dark:text-white">
                {k.value}
              </p>
            </GlassCard>
          ))}
        </div>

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

        {/* Create / Edit Tournament Form */}
        {showForm && (
          <GlassCard className="p-6" glow="emerald">
            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
              {editingId ? `Edit Tournament (${editingId})` : 'Create New Tournament'}
            </h2>

            <form onSubmit={handleSaveTournament} className="mt-4 space-y-4">
              <div className="flex items-center gap-4">
                <UserAvatar name={tournamentName || 'TRN'} src={bannerUrl} size="lg" />
                <input
                  ref={bannerInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handleBannerUpload}
                  className="hidden"
                />
                <PrimaryButton
                  type="button"
                  size="sm"
                  variant="secondary"
                  loading={uploadingBanner}
                  onClick={() => bannerInputRef.current?.click()}
                  leftIcon={<Camera className="h-3.5 w-3.5" />}
                >
                  Upload Logo / Banner
                </PrimaryButton>
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                <input
                  type="text"
                  required
                  value={tournamentName}
                  onChange={(e) => setTournamentName(e.target.value)}
                  placeholder="Tournament Name"
                  className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm text-slate-900 dark:border-white/10 dark:bg-white/5 dark:text-white"
                />
                <input
                  type="text"
                  required
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  placeholder="Location / Venue"
                  className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm text-slate-900 dark:border-white/10 dark:bg-white/5 dark:text-white"
                />
                <select
                  value={format}
                  onChange={(e) => setFormat(e.target.value as TournamentFormat)}
                  className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 dark:border-white/10 dark:bg-slate-900 dark:text-white"
                >
                  {formats.map((f) => (
                    <option key={f} value={f}>
                      Format: {f}
                    </option>
                  ))}
                </select>
              </div>

              <textarea
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Tournament description..."
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm text-slate-900 dark:border-white/10 dark:bg-white/5 dark:text-white"
              />

              <div className="grid gap-3 sm:grid-cols-5">
                <div>
                  <label className="mb-1 block text-[11px] text-slate-500">Max Teams</label>
                  <input
                    type="number"
                    min={2}
                    required
                    value={maxTeams}
                    onChange={(e) => setMaxTeams(Number(e.target.value))}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm dark:border-white/10 dark:bg-white/5"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] text-slate-500">Min Players</label>
                  <input
                    type="number"
                    min={5}
                    required
                    value={minPlayers}
                    onChange={(e) => setMinPlayers(Number(e.target.value))}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm dark:border-white/10 dark:bg-white/5"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] text-slate-500">Max Players</label>
                  <input
                    type="number"
                    min={minPlayers}
                    required
                    value={maxPlayers}
                    onChange={(e) => setMaxPlayers(Number(e.target.value))}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm dark:border-white/10 dark:bg-white/5"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] text-slate-500">Start Date</label>
                  <input
                    type="date"
                    required
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-white/10 dark:bg-white/5"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] text-slate-500">End Date</label>
                  <input
                    type="date"
                    required
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-white/10 dark:bg-white/5"
                  />
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                {[
                  { label: 'Reg. Open (IST)', val: regOpenIst, set: setRegOpenIst },
                  { label: 'Reg. Close (IST)', val: regCloseIst, set: setRegCloseIst },
                  { label: 'Team Verify Deadline', val: teamVerIst, set: setTeamVerIst },
                  { label: 'Final Roster Deadline', val: finalRosterIst, set: setFinalRosterIst },
                  { label: 'Roster Lock (IST)', val: rosterLockIst, set: setRosterLockIst },
                ].map((d) => (
                  <div key={d.label}>
                    <label className="mb-1 block text-[11px] text-slate-500">{d.label}</label>
                    <input
                      type="datetime-local"
                      required
                      value={d.val}
                      onChange={(e) => d.set(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs dark:border-white/10 dark:bg-white/5"
                    />
                  </div>
                ))}
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value as TournamentStatus)}
                  className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-white/10 dark:bg-slate-900"
                >
                  {statuses.map((s) => (
                    <option key={s} value={s}>
                      Status: {s}
                    </option>
                  ))}
                </select>
                <label className="flex items-center gap-2 text-xs">
                  <input
                    type="checkbox"
                    checked={requireVerifiedTeam}
                    onChange={(e) => setRequireVerifiedTeam(e.target.checked)}
                  />
                  Require Verified Team
                </label>
                <label className="flex items-center gap-2 text-xs">
                  <input
                    type="checkbox"
                    checked={requireVerifiedPlayers}
                    onChange={(e) => setRequireVerifiedPlayers(e.target.checked)}
                  />
                  Require Verified Players
                </label>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <label className="flex items-center gap-2 text-xs font-medium">
                  <input
                    type="checkbox"
                    checked={isPublished}
                    onChange={(e) => setIsPublished(e.target.checked)}
                  />
                  Publish to Public Website
                </label>
                <PrimaryButton type="submit" loading={saving}>
                  {editingId ? 'Save Tournament' : 'Create Tournament'}
                </PrimaryButton>
              </div>
            </form>
          </GlassCard>
        )}

        {/* Tournament Management Table */}
        <GlassCard className="p-6 overflow-x-auto" glow="teal">
          <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
            Tournament Management Table
          </h2>
          <table className="mt-4 w-full min-w-[700px] text-left text-xs">
            <thead className="border-b border-slate-200 text-slate-500 dark:border-white/10 dark:text-slate-400">
              <tr>
                <th className="py-2.5 pr-4">Tournament</th>
                <th className="py-2.5 pr-4">Status</th>
                <th className="py-2.5 pr-4">Teams</th>
                <th className="py-2.5 pr-4">Reg. Deadline (IST)</th>
                <th className="py-2.5">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/70 dark:divide-white/10">
              {tournaments.map((t) => (
                <tr key={t.tournamentId}>
                  <td className="py-3 pr-4 font-semibold text-slate-900 dark:text-white">
                    {t.tournamentName}
                    <span className="ml-2 font-mono text-[10px] text-emerald-500">
                      {t.tournamentId}
                    </span>
                  </td>
                  <td className="py-3 pr-4">
                    <span className="rounded-full border border-emerald-400/30 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                      {t.status} {!t.isPublished && '(Unpublished)'}
                    </span>
                  </td>
                  <td className="py-3 pr-4">
                    {t.registeredTeamsCount} / {t.maxTeams}
                  </td>
                  <td className="py-3 pr-4 text-slate-500 dark:text-slate-400">
                    {formatKolkataDateTime(t.registrationCloseAt)}
                  </td>
                  <td className="py-3 flex flex-wrap gap-1.5">
                    <Link to={`/tournaments/${t.tournamentId}`}>
                      <PrimaryButton size="sm" variant="ghost" leftIcon={<Eye className="h-3 w-3" />}>
                        View
                      </PrimaryButton>
                    </Link>
                    <PrimaryButton
                      size="sm"
                      variant="secondary"
                      onClick={() => openEdit(t)}
                      leftIcon={<Edit3 className="h-3 w-3" />}
                    >
                      Edit
                    </PrimaryButton>
                    <PrimaryButton
                      size="sm"
                      variant="secondary"
                      onClick={() => setSelectedTournamentId(t.tournamentId)}
                    >
                      Applications
                    </PrimaryButton>
                    <PrimaryButton
                      size="sm"
                      variant="secondary"
                      loading={actionLoadingId === t.tournamentId}
                      onClick={() => handleStateToggle(t, { isPublished: !t.isPublished })}
                    >
                      {t.isPublished ? 'Unpublish' : 'Publish'}
                    </PrimaryButton>
                    <PrimaryButton
                      size="sm"
                      variant={t.registrationLocked ? 'secondary' : 'danger'}
                      loading={actionLoadingId === t.tournamentId}
                      onClick={() =>
                        handleStateToggle(t, {
                          registrationLocked: !t.registrationLocked,
                          status: t.registrationLocked ? 'Registration Open' : 'Registration Closed',
                        })
                      }
                      leftIcon={
                        t.registrationLocked ? (
                          <Unlock className="h-3 w-3" />
                        ) : (
                          <Lock className="h-3 w-3" />
                        )
                      }
                    >
                      {t.registrationLocked ? 'Reopen' : 'Close Reg'}
                    </PrimaryButton>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </GlassCard>

        {/* Application Review Panel */}
        <GlassCard className="p-6" glow="blue">
          <div className="flex flex-col justify-between gap-3 border-b border-slate-200/80 pb-4 dark:border-white/10 sm:flex-row sm:items-center">
            <div className="flex items-center gap-2">
              <Trophy className="h-5 w-5 text-emerald-500" />
              <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                Tournament Applications ({filteredApps.length})
              </h2>
            </div>

            <select
              value={selectedTournamentId}
              onChange={(e) => setSelectedTournamentId(e.target.value)}
              className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-white/10 dark:bg-slate-900"
            >
              <option value="">All Tournaments</option>
              {tournaments.map((t) => (
                <option key={t.tournamentId} value={t.tournamentId}>
                  {t.tournamentName}
                </option>
              ))}
            </select>
          </div>

          {filteredApps.length === 0 ? (
            <p className="py-8 text-center text-sm text-slate-500 dark:text-slate-400">
              No team applications found for this selection.
            </p>
          ) : (
            <div className="mt-4 space-y-3">
              {filteredApps.map((app) => (
                <div
                  key={app.applicationId}
                  className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200/80 bg-slate-50/80 p-4 dark:border-white/10 dark:bg-white/[0.03] sm:flex-row sm:items-center"
                >
                  <div className="flex items-start gap-3">
                    <UserAvatar name={app.teamName} src={app.teamLogoURL} size="md" />
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-sm font-bold text-slate-900 dark:text-white">
                          {app.teamName}
                        </p>
                        <VerificationStatusBadge status={app.teamVerificationStatus} />
                        <span className="rounded-full border border-blue-400/30 bg-blue-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-blue-600 dark:text-blue-300">
                          {app.status}
                        </span>
                      </div>
                      <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                        {app.tournamentName} • Leader: {app.leaderName} • {app.roster.length} players
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <PrimaryButton
                      size="sm"
                      variant="secondary"
                      onClick={() => {
                        setDecisionReason('');
                        setReviewingApp(app);
                      }}
                    >
                      Review Roster
                    </PrimaryButton>
                    {app.status !== 'Approved' && (
                      <PrimaryButton
                        size="sm"
                        loading={actionLoadingId === app.applicationId}
                        onClick={() => handleReviewApp(app.applicationId, 'Approved')}
                        leftIcon={<Check className="h-3.5 w-3.5" />}
                      >
                        Approve
                      </PrimaryButton>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </GlassCard>

        {/* One-Click User Role & Admin Switcher */}
        <GlassCard className="p-6" glow="emerald">
          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
            <div>
              <h2 className="flex items-center gap-2 font-display text-lg font-bold text-slate-900 dark:text-white">
                <UserCog className="h-5 w-5 text-emerald-500" />
                <span>One-Click Role &amp; Admin Switcher</span>
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Assign or switch any user between User, Team Leader, Admin, and Pro Admin with one click.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Users className="h-4 w-4 text-slate-400" />
              <input
                type="text"
                value={userSearch}
                onChange={(e) => setUserSearch(e.target.value)}
                placeholder="Search name, email, Player ID..."
                className="w-64 rounded-xl border border-slate-200 bg-white/80 px-3 py-1.5 text-xs text-slate-900 outline-none focus:border-emerald-400 dark:border-white/15 dark:bg-white/5 dark:text-white"
              />
            </div>
          </div>

          <div className="mt-4 space-y-2.5">
            {filteredUsers.slice(0, 30).map((u) => {
              const isSelf = u.uid === user?.uid;
              const isUpdating = roleUpdatingUid === u.uid;
              return (
                <div
                  key={u.uid}
                  className="flex flex-col justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white/60 p-3.5 dark:border-white/10 dark:bg-white/[0.03] lg:flex-row lg:items-center"
                >
                  <div className="flex items-center gap-3">
                    <UserAvatar name={u.displayName} src={u.photoURL} size="sm" />
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-slate-900 dark:text-white">
                          {u.displayName || 'Unnamed User'}
                        </span>
                        <span className="rounded-full bg-slate-200/80 px-2 py-0.5 text-[11px] font-semibold uppercase text-slate-700 dark:bg-white/10 dark:text-slate-200">
                          {u.role}
                        </span>
                        {u.canVerifyAadhaar && (
                          <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                            Aadhaar Reviewer
                          </span>
                        )}
                        {isSelf && (
                          <span className="rounded-full bg-teal-500/15 px-2 py-0.5 text-[11px] font-semibold text-teal-700 dark:text-teal-300">
                            You
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {u.email} • {u.playerId}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    <PrimaryButton
                      size="sm"
                      variant={u.role === 'user' ? 'primary' : 'secondary'}
                      disabled={isSelf || isUpdating || u.role === 'user'}
                      loading={isUpdating}
                      onClick={() => handleSetUserRole(u.uid, 'user', false)}
                    >
                      User
                    </PrimaryButton>
                    <PrimaryButton
                      size="sm"
                      variant={u.role === 'team_leader' ? 'primary' : 'secondary'}
                      disabled={isSelf || isUpdating || u.role === 'team_leader'}
                      loading={isUpdating}
                      onClick={() => handleSetUserRole(u.uid, 'team_leader', false)}
                    >
                      Team Leader
                    </PrimaryButton>
                    <PrimaryButton
                      size="sm"
                      variant={u.role === 'admin' && !u.canVerifyAadhaar ? 'primary' : 'secondary'}
                      disabled={isSelf || isUpdating || (u.role === 'admin' && !u.canVerifyAadhaar)}
                      loading={isUpdating}
                      onClick={() => handleSetUserRole(u.uid, 'admin', false)}
                    >
                      Make Admin
                    </PrimaryButton>
                    <PrimaryButton
                      size="sm"
                      variant={u.role === 'admin' && u.canVerifyAadhaar ? 'primary' : 'secondary'}
                      disabled={isSelf || isUpdating || (u.role === 'admin' && Boolean(u.canVerifyAadhaar))}
                      loading={isUpdating}
                      onClick={() => handleSetUserRole(u.uid, 'admin', true)}
                    >
                      Admin + Aadhaar
                    </PrimaryButton>
                    <PrimaryButton
                      size="sm"
                      variant={u.role === 'pro_admin' ? 'primary' : 'secondary'}
                      disabled={isUpdating || u.role === 'pro_admin'}
                      loading={isUpdating}
                      onClick={() => handleSetUserRole(u.uid, 'pro_admin', false)}
                    >
                      Pro Admin
                    </PrimaryButton>
                  </div>
                </div>
              );
            })}
            {filteredUsers.length === 0 && (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                No users match your search.
              </p>
            )}
          </div>
        </GlassCard>
      </div>

      {/* Full Roster & Decision Modal */}
      {reviewingApp && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            onClick={() => setReviewingApp(null)}
            className="fixed inset-0 bg-black/70 backdrop-blur-sm"
          />
          <div className="relative z-10 max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-white/15 dark:bg-[#07101f]">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-white/10">
              <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                {reviewingApp.teamName} — Roster Review
              </h3>
              <button
                type="button"
                onClick={() => setReviewingApp(null)}
                className="rounded-lg p-1 text-slate-400 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-2">
              {reviewingApp.roster.map((m) => (
                <div
                  key={m.playerId}
                  className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-white/10 dark:bg-white/[0.03]"
                >
                  <div className="flex items-center gap-2">
                    <UserAvatar name={m.displayName} src={m.photoURL} size="sm" />
                    <span className="font-semibold text-slate-900 dark:text-white">
                      {m.displayName}
                    </span>
                    <span className="font-mono text-[10px] text-slate-400">{m.playerId}</span>
                  </div>
                  <VerificationStatusBadge
                    status={m.verificationStatus ?? 'not_verified'}
                  />
                </div>
              ))}
            </div>

            <textarea
              rows={2}
              value={decisionReason}
              onChange={(e) => setDecisionReason(e.target.value)}
              placeholder="Reason (required for Rejection or Disqualification)..."
              className="mt-4 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs dark:border-white/10 dark:bg-white/5"
            />
            <input
              type="text"
              value={exceptionReason}
              onChange={(e) => setExceptionReason(e.target.value)}
              placeholder="Optional exception reason (if overriding verification deadline)..."
              className="mt-2 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs dark:border-white/10 dark:bg-white/5"
            />

            <div className="mt-4 flex flex-wrap justify-end gap-2">
              <PrimaryButton
                size="sm"
                variant="secondary"
                loading={actionLoadingId === reviewingApp.applicationId}
                onClick={() =>
                  handleReviewApp(reviewingApp.applicationId, 'Under Review')
                }
              >
                Mark Under Review
              </PrimaryButton>
              <PrimaryButton
                size="sm"
                variant="danger"
                loading={actionLoadingId === reviewingApp.applicationId}
                onClick={() =>
                  handleReviewApp(
                    reviewingApp.applicationId,
                    reviewingApp.status === 'Approved' ? 'Disqualified' : 'Rejected',
                    decisionReason
                  )
                }
              >
                {reviewingApp.status === 'Approved' ? 'Disqualify Team' : 'Reject Team'}
              </PrimaryButton>
              <PrimaryButton
                size="sm"
                loading={actionLoadingId === reviewingApp.applicationId}
                onClick={() => handleReviewApp(reviewingApp.applicationId, 'Approved')}
                leftIcon={<BadgeCheck className="h-3.5 w-3.5" />}
              >
                Approve Team
              </PrimaryButton>
            </div>
          </div>
        </div>
      )}
    </DashboardLayout>
  );
}

