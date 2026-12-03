import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { httpsCallable } from 'firebase/functions';
import {
  addDoc,
  collection,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  setDoc,
  updateDoc,
  serverTimestamp,
} from 'firebase/firestore';
import {
  AlertCircle,
  BadgeCheck,
  Camera,
  Check,
  CheckCircle2,
  Clock,
  Edit3,
  Plus,
  Search,
  Shield,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { db, functions } from '@/config/firebase';
import { uploadProfileImageToCloudinary } from '@/config/cloudinary';
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { GlassCard } from '@/components/ui/GlassCard';
import { PrimaryButton } from '@/components/ui/PrimaryButton';
import { UserAvatar } from '@/components/ui/UserAvatar';
import { VerificationStatusBadge } from '@/components/ui/VerificationStatusBadge';
import { AadhaarReviewPanel } from '@/components/admin/AadhaarReviewPanel';
import { useAuth } from '@/hooks/useAuth';
import type {
  CricketRole,
  CricketTeam,
  PublicPlayerProfile,
  SiteConfig,
  TeamLeaderRequest,
  UserProfile,
} from '@/types';

type AdminTab = 'players' | 'leader_requests' | 'teams' | 'aadhaar' | 'history' | 'content';

interface AuditHistoryItem {
  id: string;
  action: string;
  actorEmail?: string;
  targetId?: string;
  details?: Record<string, unknown>;
}

const roleOptions: CricketRole[] = [
  'Batsman',
  'Bowler',
  'All-rounder',
  'Wicketkeeper',
  'Spinner',
];

export function AdminDashboardPage() {
  const { user, isAadhaarVerifier } = useAuth();
  const photoInputRef = useRef<HTMLInputElement>(null);

  const [tab, setTab] = useState<AdminTab>('players');
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [players, setPlayers] = useState<PublicPlayerProfile[]>([]);
  const [teams, setTeams] = useState<CricketTeam[]>([]);
  const [leaderRequests, setLeaderRequests] = useState<TeamLeaderRequest[]>([]);
  const [historyLogs, setHistoryLogs] = useState<AuditHistoryItem[]>([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [reasonTarget, setReasonTarget] = useState<{
    playerId: string;
    displayName: string;
    status: 'rejected' | 'resubmission_required';
  } | null>(null);
  const [reviewReason, setReviewReason] = useState('');

  // Create Admin Player Modal
  const [showCreatePlayer, setShowCreatePlayer] = useState(false);
  const [newPlayerName, setNewPlayerName] = useState('');
  const [newPlayerTown, setNewPlayerTown] = useState('');
  const [newPlayerPhoto, setNewPlayerPhoto] = useState<string | null>(null);
  const [newPlayerRoles, setNewPlayerRoles] = useState<CricketRole[]>([]);
  const [newPlayerTeamId, setNewPlayerTeamId] = useState('');

  // Edit Player Modal
  const [editingPlayer, setEditingPlayer] = useState<PublicPlayerProfile | null>(null);
  const [editPlayerName, setEditPlayerName] = useState('');
  const [editPlayerTown, setEditPlayerTown] = useState('');

  // Create / Edit Team Modal
  const [showTeamForm, setShowTeamForm] = useState(false);
  const [editTeamId, setEditTeamId] = useState<string | undefined>(undefined);
  const [teamName, setTeamName] = useState('');
  const [teamTown, setTeamTown] = useState('');
  const [teamLeaderUid, setTeamLeaderUid] = useState('');

  // Site Content State
  const [websiteName, setWebsiteName] = useState('Cricket Community');
  const [welcomeMessage, setWelcomeMessage] = useState(
    'Connect with local cricket players, verified teams, and community tournaments.'
  );
  const [aboutText, setAboutText] = useState('');
  const [termsText, setTermsText] = useState('');

  const [actionId, setActionId] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!db) return;

    const unsubU = onSnapshot(collection(db, 'users'), (snap) => {
      setUsers(snap.docs.map((d) => d.data() as UserProfile));
    });
    const unsubP = onSnapshot(collection(db, 'publicPlayers'), (snap) => {
      setPlayers(snap.docs.map((d) => d.data() as PublicPlayerProfile));
    });
    const unsubT = onSnapshot(collection(db, 'teams'), (snap) => {
      setTeams(
        snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<CricketTeam, 'id'>) }))
      );
    });
    const unsubCfg = onSnapshot(doc(db, 'siteConfig', 'public'), (snap) => {
      if (snap.exists()) {
        const cfg = snap.data() as SiteConfig;
        if (cfg.websiteName) setWebsiteName(cfg.websiteName);
        if (cfg.welcomeMessage) setWelcomeMessage(cfg.welcomeMessage);
        if (cfg.aboutText) setAboutText(cfg.aboutText);
        if (cfg.termsText) setTermsText(cfg.termsText);
      }
    });
    const unsubLR = onSnapshot(collection(db, 'teamLeaderRequests'), (snap) => {
      setLeaderRequests(snap.docs.map((d) => d.data() as TeamLeaderRequest));
    });
    const unsubHist = onSnapshot(
      query(collection(db, 'auditLogs'), orderBy('createdAt', 'desc'), limit(50)),
      (snap) => {
        setHistoryLogs(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AuditHistoryItem, 'id'>) }))
        );
      }
    );

    return () => {
      unsubU();
      unsubP();
      unsubT();
      unsubCfg();
      unsubLR();
      unsubHist();
    };
  }, []);

  const filteredPlayers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return players.filter((p) => {
      const matchSearch =
        !q ||
        p.displayName.toLowerCase().includes(q) ||
        p.playerId.toLowerCase().includes(q) ||
        (p.hometown ?? '').toLowerCase().includes(q);
      const matchStatus = statusFilter === 'all' || p.verificationStatus === statusFilter;
      return matchSearch && matchStatus;
    });
  }, [players, search, statusFilter]);

  const handlePhotoUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setActionId('upload-photo');
    try {
      const res = await uploadProfileImageToCloudinary(file, 'cricpulse/profiles');
      setNewPlayerPhoto(res.secureUrl);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Photo upload failed.');
    } finally {
      setActionId(null);
      if (photoInputRef.current) photoInputRef.current.value = '';
    }
  };

  const handleCreatePlayer = async (e: FormEvent) => {
    e.preventDefault();
    if (!functions) return;
    setActionId('create-player');
    setError(null);
    setBanner(null);

    try {
      const fn = httpsCallable(functions, 'adminCreatePlayerProfile');
      await fn({
        displayName: newPlayerName.trim(),
        hometown: newPlayerTown.trim(),
        photoURL: newPlayerPhoto,
        cricketRoles: newPlayerRoles,
        teamId: newPlayerTeamId || undefined,
      });
      setShowCreatePlayer(false);
      setNewPlayerName('');
      setNewPlayerTown('');
      setNewPlayerPhoto(null);
      setNewPlayerRoles([]);
      setNewPlayerTeamId('');
      setBanner('Admin-created player profile added.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create player.');
    } finally {
      setActionId(null);
    }
  };

  const handleVerifyPlayer = async (
    playerId: string,
    status: 'verified' | 'rejected' | 'resubmission_required' | 'not_verified',
    reason = ''
  ) => {
    setActionId(playerId);
    setError(null);
    setBanner(null);
    try {
      if (functions && status !== 'resubmission_required') {
        try {
          const fn = httpsCallable(functions, 'adminVerifyPlayer');
          await fn({ playerId, status, reason });
          setReasonTarget(null);
          setReviewReason('');
          setBanner(`Player ${playerId} marked as ${status.replace('_', ' ')}.`);
          return;
        } catch {
          // Fall back to direct Firestore update when Cloud Functions are not deployed
        }
      }

      if (!db) {
        throw new Error('Firebase Firestore is not configured.');
      }

      const targetPlayer = players.find((p) => p.playerId === playerId);
      await updateDoc(doc(db, 'publicPlayers', playerId), {
        verificationStatus: status,
        updatedAt: serverTimestamp(),
      });

      if (targetPlayer?.uid && !targetPlayer.uid.startsWith('manual_')) {
        await updateDoc(doc(db, 'users', targetPlayer.uid), {
          verificationStatus: status,
          verificationNote: reason.trim(),
          updatedAt: serverTimestamp(),
        });
      }

      await addDoc(collection(db, 'auditLogs'), {
        actorUid: user?.uid ?? 'admin',
        actorEmail: user?.email ?? '',
        action: `ADMIN_PLAYER_${status.toUpperCase()}`,
        targetId: playerId,
        details: { reason: reason.trim() },
        createdAt: serverTimestamp(),
      });

      setReasonTarget(null);
      setReviewReason('');
      setBanner(`Player ${playerId} marked as ${status.replace('_', ' ')}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to verify player.');
    } finally {
      setActionId(null);
    }
  };

  const handleLeaderRequestDecision = async (
    req: TeamLeaderRequest,
    decision: 'approved' | 'rejected',
    note = ''
  ) => {
    if (!db) return;
    setActionId(req.uid);
    setError(null);
    setBanner(null);
    try {
      await updateDoc(doc(db, 'teamLeaderRequests', req.uid), {
        status: decision,
        reviewerNote: note.trim(),
        reviewedAt: new Date().toISOString(),
        updatedAt: serverTimestamp(),
      });

      if (decision === 'approved') {
        await updateDoc(doc(db, 'users', req.uid), {
          role: 'team_leader',
          isTeamLeader: true,
          updatedAt: serverTimestamp(),
        });
      }

      await addDoc(collection(db, 'auditLogs'), {
        actorUid: user?.uid ?? 'admin',
        actorEmail: user?.email ?? '',
        action: `TEAM_LEADER_REQUEST_${decision.toUpperCase()}`,
        targetId: req.playerId,
        details: { proposedTeamName: req.proposedTeamName, note: note.trim() },
        createdAt: serverTimestamp(),
      });

      setBanner(
        decision === 'approved'
          ? `Approved ${req.displayName} as Team Leader.`
          : `Rejected Team Leader request for ${req.displayName}.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to process Team Leader request.');
    } finally {
      setActionId(null);
    }
  };

  const handleToggleActive = async (player: PublicPlayerProfile) => {
    if (!functions) return;
    setActionId(player.playerId);
    try {
      const fn = httpsCallable(functions, 'adminUpdatePlayerProfile');
      await fn({
        playerId: player.playerId,
        uid: player.uid,
        isActive: player.isActive === false,
      });
      setBanner(`Updated active status for ${player.displayName}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update player.');
    } finally {
      setActionId(null);
    }
  };

  const handleSaveEditPlayer = async (e: FormEvent) => {
    e.preventDefault();
    if (!functions || !editingPlayer) return;
    setActionId('edit-player');
    setError(null);
    try {
      const fn = httpsCallable(functions, 'adminUpdatePlayerProfile');
      await fn({
        playerId: editingPlayer.playerId,
        uid: editingPlayer.uid,
        displayName: editPlayerName.trim(),
        hometown: editPlayerTown.trim(),
      });
      setEditingPlayer(null);
      setBanner(`Updated profile for ${editPlayerName.trim()}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update player.');
    } finally {
      setActionId(null);
    }
  };

  const handleSaveTeam = async (e: FormEvent) => {
    e.preventDefault();
    if (!functions) return;
    setActionId('save-team');
    setError(null);
    try {
      const fn = httpsCallable(functions, 'adminManageTeam');
      await fn({
        action: editTeamId ? 'update' : 'create',
        teamId: editTeamId,
        name: teamName.trim(),
        town: teamTown.trim(),
        leaderUid: teamLeaderUid || undefined,
      });
      setShowTeamForm(false);
      setEditTeamId(undefined);
      setTeamName('');
      setTeamTown('');
      setTeamLeaderUid('');
      setBanner('Team saved and Team Leader assigned.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save team.');
    } finally {
      setActionId(null);
    }
  };

  const handleVerifyTeam = async (teamId: string, status: 'verified' | 'rejected') => {
    setActionId(teamId);
    setError(null);
    setBanner(null);
    try {
      if (functions) {
        try {
          const fn = httpsCallable(functions, 'adminVerifyTeam');
          await fn({ teamId, status });
          setBanner(`Team status updated to ${status}.`);
          return;
        } catch {
          // Fall back to direct Firestore update when Cloud Functions are not deployed
        }
      }

      if (!db) {
        throw new Error('Firebase Firestore is not configured.');
      }

      await updateDoc(doc(db, 'teams', teamId), {
        verificationStatus: status,
        updatedAt: serverTimestamp(),
      });
      setBanner(`Team status updated to ${status}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to verify team.');
    } finally {
      setActionId(null);
    }
  };

  const handleDeleteTeam = async (teamId: string) => {
    if (!functions) return;
    setActionId(teamId);
    try {
      const fn = httpsCallable(functions, 'adminManageTeam');
      await fn({ action: 'delete', teamId });
      setBanner('Team deleted.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete team.');
    } finally {
      setActionId(null);
    }
  };

  const handleSaveContent = async (e: FormEvent) => {
    e.preventDefault();
    if (!db) return;
    setActionId('save-content');
    setError(null);
    try {
      await setDoc(
        doc(db, 'siteConfig', 'public'),
        {
          websiteName: websiteName.trim(),
          welcomeMessage: welcomeMessage.trim(),
          aboutText: aboutText.trim(),
          termsText: termsText.trim(),
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
      setBanner('Home page Welcome, About, and Terms content updated.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save site content.');
    } finally {
      setActionId(null);
    }
  };

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <GlassCard className="p-6" glow="emerald">
          <div className="inline-flex items-center gap-2 rounded-full border border-emerald-400/30 bg-emerald-500/15 px-3 py-1 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
            <Shield className="h-3.5 w-3.5" />
            <span>Community Admin Panel</span>
          </div>
          <h1 className="mt-3 font-display text-2xl font-bold text-slate-900 dark:text-white sm:text-3xl">
            Users, Players, Teams &amp; Site Content
          </h1>
        </GlassCard>

        {/* Basic Statistics */}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[
            { label: 'Total Users', value: users.length },
            { label: 'Total Players', value: players.length },
            { label: 'Total Teams', value: teams.length },
            {
              label: 'Total Verified Players',
              value: players.filter((p) => p.verificationStatus === 'verified').length,
            },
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

        {/* Section Tabs */}
        <div className="flex flex-wrap gap-2">
          {[
            { id: 'players' as const, label: 'Player Verifications', icon: Users },
            {
              id: 'leader_requests' as const,
              label: `Team Leader Requests (${leaderRequests.filter((r) => r.status === 'pending').length})`,
              icon: Shield,
            },
            { id: 'teams' as const, label: 'Teams & Leaders', icon: Shield },
            ...(isAadhaarVerifier
              ? [{ id: 'aadhaar' as const, label: 'Aadhaar Verification', icon: BadgeCheck }]
              : []),
            { id: 'history' as const, label: 'Verification History', icon: Clock },
            { id: 'content' as const, label: 'Welcome / About / T&C', icon: Edit3 },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <PrimaryButton
                key={item.id}
                size="sm"
                variant={tab === item.id ? 'primary' : 'secondary'}
                onClick={() => setTab(item.id)}
                leftIcon={<Icon className="h-3.5 w-3.5" />}
              >
                {item.label}
              </PrimaryButton>
            );
          })}
        </div>

        {/* Tab 1: Users & Players */}
        {tab === 'players' && (
          <GlassCard className="p-6 space-y-4" glow="emerald">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search players..."
                    className="rounded-xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-xs dark:border-white/10 dark:bg-white/5"
                  />
                </div>
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-white/10 dark:bg-slate-900"
                >
                  <option value="all">All Statuses</option>
                  <option value="pending">Pending Verifications</option>
                  <option value="verified">Verified Players</option>
                  <option value="rejected">Rejected Requests</option>
                  <option value="resubmission_required">Resubmission Requests</option>
                  <option value="not_verified">Incomplete Profiles</option>
                </select>
              </div>

              <PrimaryButton
                size="sm"
                onClick={() => setShowCreatePlayer((p) => !p)}
                leftIcon={<UserPlus className="h-3.5 w-3.5" />}
              >
                Create Player Profile
              </PrimaryButton>
            </div>

            {showCreatePlayer && (
              <form
                onSubmit={handleCreatePlayer}
                className="rounded-2xl border border-emerald-400/30 bg-emerald-500/5 p-4 space-y-3"
              >
                <p className="text-xs font-bold text-emerald-700 dark:text-emerald-300">
                  Admin-Created Player Profile (No Google Account Needed)
                </p>
                <div className="flex flex-wrap items-center gap-3">
                  <UserAvatar name={newPlayerName || 'Player'} src={newPlayerPhoto} size="md" />
                  <input
                    ref={photoInputRef}
                    type="file"
                    accept="image/*"
                    onChange={handlePhotoUpload}
                    className="hidden"
                  />
                  <PrimaryButton
                    type="button"
                    size="sm"
                    variant="secondary"
                    loading={actionId === 'upload-photo'}
                    onClick={() => photoInputRef.current?.click()}
                    leftIcon={<Camera className="h-3.5 w-3.5" />}
                  >
                    Upload Photo
                  </PrimaryButton>
                </div>
                <div className="grid gap-3 sm:grid-cols-3">
                  <input
                    type="text"
                    required
                    value={newPlayerName}
                    onChange={(e) => setNewPlayerName(e.target.value)}
                    placeholder="Player Full Name"
                    className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs dark:border-white/10 dark:bg-white/5"
                  />
                  <input
                    type="text"
                    value={newPlayerTown}
                    onChange={(e) => setNewPlayerTown(e.target.value)}
                    placeholder="Hometown"
                    className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs dark:border-white/10 dark:bg-white/5"
                  />
                  <select
                    value={newPlayerTeamId}
                    onChange={(e) => setNewPlayerTeamId(e.target.value)}
                    className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs dark:border-white/10 dark:bg-slate-900"
                  >
                    <option value="">Assign Team (Optional)</option>
                    {teams.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {roleOptions.map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() =>
                        setNewPlayerRoles((prev) =>
                          prev.includes(r) ? prev.filter((x) => x !== r) : [...prev, r]
                        )
                      }
                      className={`rounded-lg border px-2.5 py-1 text-[11px] cursor-pointer ${
                        newPlayerRoles.includes(r)
                          ? 'border-emerald-400 bg-emerald-500/20 text-emerald-700 dark:text-emerald-300'
                          : 'border-slate-200 dark:border-white/10'
                      }`}
                    >
                      {r}
                    </button>
                  ))}
                </div>
                <PrimaryButton type="submit" size="sm" loading={actionId === 'create-player'}>
                  Save Admin-Created Player
                </PrimaryButton>
              </form>
            )}

            <div className="overflow-x-auto">
              <table className="w-full min-w-[680px] text-left text-xs">
                <thead className="border-b border-slate-200 text-slate-500 dark:border-white/10">
                  <tr>
                    <th className="py-2 pr-3">Player</th>
                    <th className="py-2 pr-3">Type</th>
                    <th className="py-2 pr-3">Team</th>
                    <th className="py-2 pr-3">Status</th>
                    <th className="py-2">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/70 dark:divide-white/10">
                  {filteredPlayers.map((p) => (
                    <tr key={p.playerId}>
                      <td className="py-3 pr-3 flex items-center gap-2.5">
                        <UserAvatar name={p.displayName} src={p.photoURL} size="sm" />
                        <div>
                          <p className="font-semibold text-slate-900 dark:text-white">
                            {p.displayName}
                          </p>
                          <p className="font-mono text-[10px] text-slate-400">{p.playerId}</p>
                        </div>
                      </td>
                      <td className="py-3 pr-3">
                        {p.isAdminCreated ? (
                          <span className="rounded-md bg-blue-500/15 px-2 py-0.5 text-[10px] font-semibold text-blue-600 dark:text-blue-300">
                            Admin Created
                          </span>
                        ) : (
                          <span className="text-slate-500">Google User</span>
                        )}
                      </td>
                      <td className="py-3 pr-3">{p.teamName || '—'}</td>
                      <td className="py-3 pr-3">
                        <VerificationStatusBadge status={p.verificationStatus} />
                      </td>
                      <td className="py-3 flex flex-wrap gap-1.5">
                        <PrimaryButton
                          size="sm"
                          loading={actionId === p.playerId}
                          onClick={() => handleVerifyPlayer(p.playerId, 'verified')}
                          leftIcon={<BadgeCheck className="h-3 w-3" />}
                        >
                          Verify
                        </PrimaryButton>
                        <PrimaryButton
                          size="sm"
                          variant="secondary"
                          disabled={actionId === p.playerId}
                          onClick={() => {
                            setReviewReason('');
                            setReasonTarget({
                              playerId: p.playerId,
                              displayName: p.displayName,
                              status: 'resubmission_required',
                            });
                          }}
                          leftIcon={<Clock className="h-3 w-3" />}
                        >
                          Resubmit
                        </PrimaryButton>
                        <PrimaryButton
                          size="sm"
                          variant="danger"
                          disabled={actionId === p.playerId}
                          onClick={() => {
                            setReviewReason('');
                            setReasonTarget({
                              playerId: p.playerId,
                              displayName: p.displayName,
                              status: 'rejected',
                            });
                          }}
                          leftIcon={<X className="h-3 w-3" />}
                        >
                          Reject
                        </PrimaryButton>
                        <PrimaryButton
                          size="sm"
                          variant="secondary"
                          onClick={() => {
                            setEditingPlayer(p);
                            setEditPlayerName(p.displayName);
                            setEditPlayerTown(p.hometown ?? '');
                          }}
                          leftIcon={<Edit3 className="h-3 w-3" />}
                        >
                          Edit
                        </PrimaryButton>
                        <PrimaryButton
                          size="sm"
                          variant="secondary"
                          onClick={() => handleToggleActive(p)}
                        >
                          {p.isActive === false ? 'Activate' : 'Deactivate'}
                        </PrimaryButton>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </GlassCard>
        )}

        {/* Tab 1.5: Team Leader Requests */}
        {tab === 'leader_requests' && (
          <GlassCard className="p-6 space-y-4" glow="teal">
            <div>
              <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                Team Leader Role Requests
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Review requests from Verified Players applying to become Team Leaders.
              </p>
            </div>

            {leaderRequests.length === 0 ? (
              <p className="py-6 text-center text-xs text-slate-500">
                No Team Leader requests submitted yet.
              </p>
            ) : (
              <div className="space-y-3">
                {leaderRequests.map((req) => (
                  <div
                    key={req.uid}
                    className="flex flex-col justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white/60 p-4 dark:border-white/10 dark:bg-white/[0.03] sm:flex-row sm:items-center"
                  >
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-sm font-bold text-slate-900 dark:text-white">
                          {req.displayName}
                        </p>
                        <span className="font-mono text-[11px] text-slate-400">
                          {req.playerId}
                        </span>
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[10px] font-semibold uppercase ${
                            req.status === 'approved'
                              ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                              : req.status === 'rejected'
                                ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                                : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                          }`}
                        >
                          {req.status}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                        Proposed Team: <strong>{req.proposedTeamName}</strong> • {req.town}
                      </p>
                      <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                        Reason: {req.reason}
                      </p>
                    </div>

                    {req.status === 'pending' && (
                      <div className="flex gap-2">
                        <PrimaryButton
                          size="sm"
                          loading={actionId === req.uid}
                          onClick={() => handleLeaderRequestDecision(req, 'approved')}
                          leftIcon={<Check className="h-3.5 w-3.5" />}
                        >
                          Approve Leader
                        </PrimaryButton>
                        <PrimaryButton
                          size="sm"
                          variant="danger"
                          disabled={actionId === req.uid}
                          onClick={() =>
                            handleLeaderRequestDecision(req, 'rejected', 'Not approved by Admin')
                          }
                          leftIcon={<X className="h-3.5 w-3.5" />}
                        >
                          Reject
                        </PrimaryButton>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </GlassCard>
        )}

        {/* Tab 4.5: Verification History */}
        {tab === 'history' && (
          <GlassCard className="p-6 space-y-4" glow="blue">
            <div>
              <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                Verification History
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Recent player verification decisions and Team Leader approvals.
              </p>
            </div>
            {historyLogs.length === 0 ? (
              <p className="py-6 text-center text-xs text-slate-500">
                No verification history recorded yet.
              </p>
            ) : (
              <div className="space-y-2">
                {historyLogs.map((log) => (
                  <div
                    key={log.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200/80 bg-slate-50/70 px-3.5 py-2.5 text-xs dark:border-white/10 dark:bg-white/[0.02]"
                  >
                    <div>
                      <span className="font-semibold text-emerald-700 dark:text-emerald-300">
                        {log.action}
                      </span>{' '}
                      <span className="font-mono text-slate-500">Target: {log.targetId || '—'}</span>
                    </div>
                    <span className="text-slate-500 dark:text-slate-400">
                      By: {log.actorEmail || 'Admin'}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </GlassCard>
        )}

        {/* Tab 2: Teams & Leaders */}
        {tab === 'teams' && (
          <GlassCard className="p-6 space-y-4" glow="teal">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                Community Teams
              </h2>
              <PrimaryButton
                size="sm"
                onClick={() => {
                  setEditTeamId(undefined);
                  setTeamName('');
                  setTeamTown('');
                  setTeamLeaderUid('');
                  setShowTeamForm((p) => !p);
                }}
                leftIcon={<Plus className="h-3.5 w-3.5" />}
              >
                Create Team
              </PrimaryButton>
            </div>

            {showTeamForm && (
              <form
                onSubmit={handleSaveTeam}
                className="grid gap-3 rounded-2xl border border-teal-400/30 bg-teal-500/5 p-4 sm:grid-cols-4"
              >
                <input
                  type="text"
                  required
                  value={teamName}
                  onChange={(e) => setTeamName(e.target.value)}
                  placeholder="Team Name"
                  className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs dark:border-white/10 dark:bg-white/5"
                />
                <input
                  type="text"
                  required
                  value={teamTown}
                  onChange={(e) => setTeamTown(e.target.value)}
                  placeholder="Town / Location"
                  className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs dark:border-white/10 dark:bg-white/5"
                />
                <select
                  value={teamLeaderUid}
                  onChange={(e) => setTeamLeaderUid(e.target.value)}
                  className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs dark:border-white/10 dark:bg-slate-900"
                >
                  <option value="">Assign Team Leader</option>
                  {users.map((u) => (
                    <option key={u.uid} value={u.uid}>
                      {u.displayName} ({u.email})
                    </option>
                  ))}
                </select>
                <PrimaryButton type="submit" size="sm" loading={actionId === 'save-team'}>
                  {editTeamId ? 'Update Team' : 'Create Team'}
                </PrimaryButton>
              </form>
            )}

            <div className="space-y-3">
              {teams.map((t) => (
                <div
                  key={t.id}
                  className="flex flex-col justify-between gap-3 rounded-2xl border border-slate-200 bg-slate-50/80 p-4 dark:border-white/10 dark:bg-white/[0.03] sm:flex-row sm:items-center"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <p className="text-sm font-bold text-slate-900 dark:text-white">
                        {t.name}
                      </p>
                      <VerificationStatusBadge status={t.verificationStatus} />
                    </div>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                      {t.town} • Leader: {t.leaderName || 'Unassigned'} • {t.roster?.length ?? 0}{' '}
                      players
                    </p>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    <PrimaryButton
                      size="sm"
                      loading={actionId === t.id}
                      onClick={() => handleVerifyTeam(t.id, 'verified')}
                      leftIcon={<Check className="h-3 w-3" />}
                    >
                      Verify
                    </PrimaryButton>
                    <PrimaryButton
                      size="sm"
                      variant="danger"
                      disabled={actionId === t.id}
                      onClick={() => handleVerifyTeam(t.id, 'rejected')}
                      leftIcon={<X className="h-3 w-3" />}
                    >
                      Reject
                    </PrimaryButton>
                    <PrimaryButton
                      size="sm"
                      variant="secondary"
                      onClick={() => {
                        setEditTeamId(t.id);
                        setTeamName(t.name);
                        setTeamTown(t.town);
                        setTeamLeaderUid(t.leaderUid);
                        setShowTeamForm(true);
                      }}
                    >
                      Edit
                    </PrimaryButton>
                    <PrimaryButton
                      size="sm"
                      variant="danger"
                      onClick={() => handleDeleteTeam(t.id)}
                      leftIcon={<Trash2 className="h-3 w-3" />}
                    >
                      Delete
                    </PrimaryButton>
                  </div>
                </div>
              ))}
            </div>
          </GlassCard>
        )}

        {/* Tab 3: Private Aadhaar Verification (Verification Admins Only) */}
        {tab === 'aadhaar' && isAadhaarVerifier && <AadhaarReviewPanel />}

        {/* Tab 4: Site Content (Welcome, About, T&C) */}
        {tab === 'content' && (
          <GlassCard className="p-6" glow="blue">
            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
              Edit Public Home Page Content
            </h2>
            <form onSubmit={handleSaveContent} className="mt-4 space-y-4">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                  Website Name
                </label>
                <input
                  type="text"
                  required
                  value={websiteName}
                  onChange={(e) => setWebsiteName(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm dark:border-white/10 dark:bg-white/5"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                  Welcome Message
                </label>
                <textarea
                  rows={2}
                  required
                  value={welcomeMessage}
                  onChange={(e) => setWelcomeMessage(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm dark:border-white/10 dark:bg-white/5"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                  About Section
                </label>
                <textarea
                  rows={3}
                  value={aboutText}
                  onChange={(e) => setAboutText(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm dark:border-white/10 dark:bg-white/5"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                  Terms and Conditions
                </label>
                <textarea
                  rows={4}
                  value={termsText}
                  onChange={(e) => setTermsText(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm dark:border-white/10 dark:bg-white/5"
                />
              </div>
              <PrimaryButton type="submit" loading={actionId === 'save-content'}>
                Publish Content Changes
              </PrimaryButton>
            </form>
          </GlassCard>
        )}
      </div>

      {/* Edit Player Modal */}
      {editingPlayer && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            onClick={() => setEditingPlayer(null)}
            className="fixed inset-0 bg-black/70 backdrop-blur-sm"
          />
          <form
            onSubmit={handleSaveEditPlayer}
            className="relative z-10 w-full max-w-md space-y-4 rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-white/15 dark:bg-[#07101f]"
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-white/10">
              <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                Edit Player ({editingPlayer.playerId})
              </h3>
              <button
                type="button"
                onClick={() => setEditingPlayer(null)}
                className="rounded-lg p-1 text-slate-400 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                Display Name
              </label>
              <input
                type="text"
                required
                value={editPlayerName}
                onChange={(e) => setEditPlayerName(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm dark:border-white/10 dark:bg-white/5"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                Hometown
              </label>
              <input
                type="text"
                value={editPlayerTown}
                onChange={(e) => setEditPlayerTown(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm dark:border-white/10 dark:bg-white/5"
              />
            </div>
            <div className="flex justify-end gap-2">
              <PrimaryButton
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => setEditingPlayer(null)}
              >
                Cancel
              </PrimaryButton>
              <PrimaryButton type="submit" size="sm" loading={actionId === 'edit-player'}>
                Save Changes
              </PrimaryButton>
            </div>
          </form>
        </div>
      )}

      {/* Reject / Resubmission Reason Modal */}
      {reasonTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            onClick={() => setReasonTarget(null)}
            className="fixed inset-0 bg-black/70 backdrop-blur-sm"
          />
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleVerifyPlayer(reasonTarget.playerId, reasonTarget.status, reviewReason);
            }}
            className="relative z-10 w-full max-w-md space-y-4 rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-white/15 dark:bg-[#07101f]"
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-white/10">
              <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                {reasonTarget.status === 'rejected'
                  ? `Reject ${reasonTarget.displayName}`
                  : `Request Resubmission — ${reasonTarget.displayName}`}
              </h3>
              <button
                type="button"
                onClick={() => setReasonTarget(null)}
                className="rounded-lg p-1 text-slate-400 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                Reason / Required Information
              </label>
              <textarea
                rows={3}
                required
                value={reviewReason}
                onChange={(e) => setReviewReason(e.target.value)}
                placeholder="Explain what needs to be corrected or updated..."
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm dark:border-white/10 dark:bg-white/5"
              />
            </div>
            <div className="flex justify-end gap-2">
              <PrimaryButton
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => setReasonTarget(null)}
              >
                Cancel
              </PrimaryButton>
              <PrimaryButton
                type="submit"
                size="sm"
                variant={reasonTarget.status === 'rejected' ? 'danger' : 'primary'}
                loading={actionId === reasonTarget.playerId}
              >
                {reasonTarget.status === 'rejected' ? 'Confirm Reject' : 'Request Resubmission'}
              </PrimaryButton>
            </div>
          </form>
        </div>
      )}
    </DashboardLayout>
  );
}
