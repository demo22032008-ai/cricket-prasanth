import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { motion } from 'framer-motion';
import { httpsCallable } from 'firebase/functions';
import {
  collection,
  limit,
  onSnapshot,
  orderBy,
  query,
  where,
} from 'firebase/firestore';
import {
  AlertCircle,
  BadgeCheck,
  Camera,
  CheckCircle2,
  Clock,
  Edit3,
  MapPin,
  Plus,
  Search,
  Send,
  Shield,
  Trash2,
  Trophy,
  UserPlus,
  Users,
} from 'lucide-react';
import { db, functions } from '@/config/firebase';
import { uploadProfileImageToCloudinary } from '@/config/cloudinary';
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { GlassCard } from '@/components/ui/GlassCard';
import { PrimaryButton } from '@/components/ui/PrimaryButton';
import { UserAvatar } from '@/components/ui/UserAvatar';
import { LoadingSpinner } from '@/components/ui/LoadingSpinner';
import { TeamLeaderRequestCard } from '@/components/teams/TeamLeaderRequestCard';
import { PlayerInvitationsCard } from '@/components/teams/PlayerInvitationsCard';
import { useAuth } from '@/hooks/useAuth';
import type {
  CricketTeam,
  TeamInvitation,
  VerifiedPlayerRecord,
} from '@/types';

const statusBadgeMap: Record<string, { label: string; classes: string }> = {
  draft: {
    label: 'Draft',
    classes: 'border-slate-500/35 bg-white/5 text-slate-300',
  },
  pending_review: {
    label: 'Submitted for Registration',
    classes: 'border-amber-400/35 bg-amber-500/15 text-amber-300',
  },
  approved: {
    label: 'Approved',
    classes: 'border-emerald-400/40 bg-emerald-500/20 text-emerald-300',
  },
  rejected: {
    label: 'Rejected',
    classes: 'border-rose-400/35 bg-rose-500/15 text-rose-300',
  },
};

export function TeamManagementPage() {
  const { user, isTeamLeader } = useAuth();
  const logoInputRef = useRef<HTMLInputElement>(null);

  const [myTeam, setMyTeam] = useState<CricketTeam | null>(null);
  const [loadingTeam, setLoadingTeam] = useState(true);
  const [editingTeam, setEditingTeam] = useState(false);

  // Team Form State
  const [teamName, setTeamName] = useState('');
  const [teamTown, setTeamTown] = useState('');
  const [logoURL, setLogoURL] = useState<string | null>(null);
  const [logoPublicId, setLogoPublicId] = useState<string | null>(null);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [savingTeam, setSavingTeam] = useState(false);

  // Verified Players & Invitations
  const [verifiedPlayers, setVerifiedPlayers] = useState<VerifiedPlayerRecord[]>([]);
  const [playerSearch, setPlayerSearch] = useState('');
  const [teamInvitations, setTeamInvitations] = useState<TeamInvitation[]>([]);
  const [actionLoadingId, setActionLoadingId] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!db || !user || !isTeamLeader) {
      setLoadingTeam(false);
      return;
    }

    const q = query(
      collection(db, 'teams'),
      where('leaderUid', '==', user.uid),
      limit(1)
    );

    const unsubscribe = onSnapshot(q, (snap) => {
      if (snap.empty) {
        setMyTeam(null);
      } else {
        const docSnap = snap.docs[0];
        const teamData = {
          id: docSnap.id,
          ...(docSnap.data() as Omit<CricketTeam, 'id'>),
        };
        setMyTeam(teamData);
        setTeamName(teamData.name);
        setTeamTown(teamData.town);
        setLogoURL(teamData.logoURL ?? null);
        setLogoPublicId(teamData.logoPublicId ?? null);
      }
      setLoadingTeam(false);
    });

    return () => unsubscribe();
  }, [user, isTeamLeader]);

  useEffect(() => {
    if (!db || !isTeamLeader) return;

    const unsubPlayers = onSnapshot(collection(db, 'verifiedPlayers'), (snap) => {
      setVerifiedPlayers(
        snap.docs.map((d) => d.data() as VerifiedPlayerRecord)
      );
    });

    return () => unsubPlayers();
  }, [isTeamLeader]);

  useEffect(() => {
    if (!db || !myTeam?.id) return;

    const q = query(
      collection(db, 'teamInvitations'),
      where('teamId', '==', myTeam.id),
      orderBy('createdAt', 'desc')
    );

    const unsubInvites = onSnapshot(
      q,
      (snap) => {
        setTeamInvitations(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<TeamInvitation, 'id'>),
          }))
        );
      },
      () => {
        // Ignore if index is pending
      }
    );

    return () => unsubInvites();
  }, [myTeam?.id]);

  const filteredVerifiedPlayers = useMemo(() => {
    const q = playerSearch.trim().toLowerCase();
    return verifiedPlayers.filter((p) => {
      if (!q) return true;
      return (
        p.displayName.toLowerCase().includes(q) ||
        p.playerId.toLowerCase().includes(q) ||
        (p.hometown ?? '').toLowerCase().includes(q)
      );
    });
  }, [verifiedPlayers, playerSearch]);

  const handleLogoUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploadingLogo(true);
    setError(null);
    try {
      const result = await uploadProfileImageToCloudinary(file, 'cricpulse/teams');
      setLogoURL(result.secureUrl);
      setLogoPublicId(result.publicId);
      setBanner('Team logo uploaded. Save team details to apply.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Team logo upload failed.');
    } finally {
      setUploadingLogo(false);
      if (logoInputRef.current) logoInputRef.current.value = '';
    }
  };

  const handleSaveTeam = async (e: FormEvent) => {
    e.preventDefault();
    if (!functions) return;

    setError(null);
    setBanner(null);
    setSavingTeam(true);

    try {
      const fn = httpsCallable(functions, 'createOrUpdateTeam');
      await fn({
        teamId: myTeam?.id,
        name: teamName.trim(),
        town: teamTown.trim(),
        logoURL,
        logoPublicId,
      });
      setEditingTeam(false);
      setBanner(myTeam ? 'Team details updated.' : 'Team created successfully!');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save team.');
    } finally {
      setSavingTeam(false);
    }
  };

  const handleSendInvite = async (player: VerifiedPlayerRecord) => {
    if (!functions || !myTeam) return;
    setActionLoadingId(player.playerId);
    setError(null);
    setBanner(null);

    try {
      const fn = httpsCallable(functions, 'sendTeamInvitation');
      await fn({ teamId: myTeam.id, targetPlayerId: player.playerId });
      setBanner(`Invitation sent to ${player.displayName} (${player.playerId}).`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to send invitation.');
    } finally {
      setActionLoadingId(null);
    }
  };

  const handleRemovePlayer = async (targetUid: string, playerName: string) => {
    if (!functions || !myTeam) return;
    setActionLoadingId(targetUid);
    setError(null);
    setBanner(null);

    try {
      const fn = httpsCallable(functions, 'removeTeamPlayer');
      await fn({ teamId: myTeam.id, targetUid });
      setBanner(`Removed ${playerName} from the squad.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to remove player.');
    } finally {
      setActionLoadingId(null);
    }
  };

  const handleSubmitRegistration = async () => {
    if (!functions || !myTeam) return;
    setActionLoadingId('submit-reg');
    setError(null);
    setBanner(null);

    try {
      const fn = httpsCallable(functions, 'submitTeamForRegistration');
      await fn({ teamId: myTeam.id });
      setBanner('Team submitted for tournament registration readiness!');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to submit team.');
    } finally {
      setActionLoadingId(null);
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
        <div>
          <h1 className="font-display text-2xl font-bold text-white sm:text-3xl">
            Teams &amp; Squad Management
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Manage town leadership, verified player rosters, and official squad invitations.
          </p>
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

        {/* Non-leaders see leader request & player invitations */}
        {!isTeamLeader ? (
          <div className="space-y-6">
            <TeamLeaderRequestCard />
            <PlayerInvitationsCard />
          </div>
        ) : loadingTeam ? (
          <GlassCard className="p-12">
            <LoadingSpinner label="Loading your team dashboard..." />
          </GlassCard>
        ) : !myTeam || editingTeam ? (
          <GlassCard className="p-6 sm:p-7" glow="emerald">
            <div className="flex items-center justify-between border-b border-white/10 pb-4">
              <div className="flex items-center gap-2.5">
                <Trophy className="h-5 w-5 text-emerald-400" />
                <h2 className="font-display text-lg font-bold text-white">
                  {myTeam ? 'Edit Team Details' : 'Create Your Town Team'}
                </h2>
              </div>
              {myTeam && (
                <PrimaryButton
                  variant="ghost"
                  size="sm"
                  onClick={() => setEditingTeam(false)}
                >
                  Cancel
                </PrimaryButton>
              )}
            </div>

            <form onSubmit={handleSaveTeam} className="mt-5 space-y-5">
              <div className="flex flex-col items-start gap-4 sm:flex-row sm:items-center">
                <UserAvatar name={teamName || 'Team'} src={logoURL} size="xl" />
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
                    {uploadingLogo ? 'Uploading...' : 'Upload Team Logo'}
                  </PrimaryButton>
                  <p className="mt-1.5 text-xs text-slate-400">
                    Optional square logo (JPG, PNG, WebP up to 5 MB)
                  </p>
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="team-name" className="mb-1.5 block text-xs font-medium text-slate-300">
                    Team Name
                  </label>
                  <input
                    id="team-name"
                    type="text"
                    required
                    value={teamName}
                    onChange={(e) => setTeamName(e.target.value)}
                    placeholder="e.g., Indiranagar Strikers"
                    className="w-full rounded-xl border border-white/10 bg-white/5 px-4 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-emerald-400/50 focus:outline-none"
                  />
                </div>

                <div>
                  <label htmlFor="team-town" className="mb-1.5 block text-xs font-medium text-slate-300">
                    Town or Village
                  </label>
                  <input
                    id="team-town"
                    type="text"
                    required
                    value={teamTown}
                    onChange={(e) => setTeamTown(e.target.value)}
                    placeholder="e.g., Bengaluru"
                    className="w-full rounded-xl border border-white/10 bg-white/5 px-4 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-emerald-400/50 focus:outline-none"
                  />
                </div>
              </div>

              <PrimaryButton
                type="submit"
                loading={savingTeam}
                leftIcon={myTeam ? <Edit3 className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
              >
                {myTeam ? 'Save Team Changes' : 'Create Team'}
              </PrimaryButton>
            </form>
          </GlassCard>
        ) : (
          <div className="space-y-6">
            {/* Team Dashboard Header */}
            <GlassCard className="p-6" glow="emerald">
              <div className="flex flex-col justify-between gap-5 sm:flex-row sm:items-center">
                <div className="flex items-center gap-4">
                  <UserAvatar name={myTeam.name} src={myTeam.logoURL} size="xl" />
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="font-display text-2xl font-bold text-white">
                        {myTeam.name}
                      </h2>
                      <span
                        className={`rounded-full border px-3 py-0.5 text-xs font-semibold ${
                          (statusBadgeMap[myTeam.registrationStatus] ?? statusBadgeMap.draft)
                            .classes
                        }`}
                      >
                        {(statusBadgeMap[myTeam.registrationStatus] ?? statusBadgeMap.draft).label}
                      </span>
                    </div>
                    <p className="mt-1 flex items-center gap-1.5 text-sm text-slate-300">
                      <MapPin className="h-4 w-4 text-teal-400" />
                      {myTeam.town}
                    </p>
                    <p className="mt-1 flex items-center gap-1.5 text-xs text-slate-400">
                      <Shield className="h-3.5 w-3.5 text-emerald-400" />
                      Leader: <span className="text-slate-200">{myTeam.leaderName}</span> (
                      <span className="font-mono text-emerald-300">{myTeam.leaderPlayerId}</span>)
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2.5">
                  <PrimaryButton
                    variant="secondary"
                    size="sm"
                    onClick={() => setEditingTeam(true)}
                    leftIcon={<Edit3 className="h-3.5 w-3.5" />}
                  >
                    Edit Team
                  </PrimaryButton>
                  {myTeam.registrationStatus === 'draft' && (
                    <PrimaryButton
                      size="sm"
                      loading={actionLoadingId === 'submit-reg'}
                      onClick={handleSubmitRegistration}
                      leftIcon={<Send className="h-3.5 w-3.5" />}
                    >
                      Submit Team
                    </PrimaryButton>
                  )}
                </div>
              </div>
            </GlassCard>

            <div className="grid gap-6 lg:grid-cols-12">
              {/* Verified Player Roster */}
              <GlassCard className="p-6 lg:col-span-6" glow="teal">
                <div className="flex items-center justify-between border-b border-white/10 pb-4">
                  <div className="flex items-center gap-2">
                    <Users className="h-5 w-5 text-teal-400" />
                    <h3 className="font-display text-lg font-bold text-white">
                      Verified Squad Roster
                    </h3>
                  </div>
                  <span className="rounded-full border border-white/10 bg-white/5 px-2.5 py-0.5 text-xs text-slate-300">
                    {myTeam.roster?.length ?? 0} players
                  </span>
                </div>

                <div className="mt-4 space-y-3">
                  {(myTeam.roster ?? []).map((member) => {
                    const isLeader = member.uid === myTeam.leaderUid;
                    return (
                      <div
                        key={member.uid}
                        className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-white/[0.03] p-3.5"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <UserAvatar name={member.displayName} src={member.photoURL} size="md" />
                          <div className="min-w-0">
                            <p className="truncate text-sm font-semibold text-white">
                              {member.displayName}{' '}
                              {isLeader && (
                                <span className="ml-1 rounded-md border border-emerald-400/30 bg-emerald-500/15 px-1.5 py-0.5 text-[10px] text-emerald-300">
                                  Leader
                                </span>
                              )}
                            </p>
                            <p className="font-mono text-xs text-emerald-400">
                              {member.playerId}
                            </p>
                          </div>
                        </div>

                        {!isLeader && (
                          <PrimaryButton
                            size="sm"
                            variant="danger"
                            loading={actionLoadingId === member.uid}
                            onClick={() => handleRemovePlayer(member.uid, member.displayName)}
                            leftIcon={<Trash2 className="h-3.5 w-3.5" />}
                          >
                            Remove
                          </PrimaryButton>
                        )}
                      </div>
                    );
                  })}
                </div>
              </GlassCard>

              {/* Invite Verified Players */}
              <GlassCard className="p-6 lg:col-span-6" glow="blue">
                <div className="flex items-center gap-2 border-b border-white/10 pb-4">
                  <UserPlus className="h-5 w-5 text-blue-400" />
                  <div>
                    <h3 className="font-display text-lg font-bold text-white">
                      Invite Verified Players
                    </h3>
                    <p className="text-xs text-slate-400">
                      Only officially verified players appear here.
                    </p>
                  </div>
                </div>

                <div className="relative mt-4">
                  <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={playerSearch}
                    onChange={(e) => setPlayerSearch(e.target.value)}
                    placeholder="Search by name, Player ID, or hometown..."
                    className="w-full rounded-xl border border-white/10 bg-white/5 py-2.5 pl-10 pr-4 text-xs text-white placeholder:text-slate-500 focus:border-emerald-400/50 focus:outline-none"
                  />
                </div>

                <div className="mt-4 max-h-80 space-y-2.5 overflow-y-auto pr-1">
                  {filteredVerifiedPlayers.length === 0 ? (
                    <p className="py-6 text-center text-xs text-slate-400">
                      No verified players match your search.
                    </p>
                  ) : (
                    filteredVerifiedPlayers.map((player) => {
                      const alreadyInTeam = myTeam.rosterUids?.includes(player.uid);
                      const hasPendingInvite = teamInvitations.some(
                        (inv) => inv.targetUid === player.uid && inv.status === 'pending'
                      );

                      return (
                        <div
                          key={player.playerId}
                          className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-white/[0.02] p-3"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <UserAvatar
                              name={player.displayName}
                              src={player.photoURL}
                              size="sm"
                            />
                            <div className="min-w-0">
                              <p className="flex items-center gap-1 truncate text-xs font-semibold text-white">
                                {player.displayName}
                                <BadgeCheck className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                              </p>
                              <p className="truncate font-mono text-[11px] text-slate-400">
                                {player.playerId} • {player.hometown || '—'}
                              </p>
                            </div>
                          </div>

                          {alreadyInTeam ? (
                            <span className="text-[11px] font-semibold text-emerald-400">
                              In Roster
                            </span>
                          ) : hasPendingInvite ? (
                            <span className="text-[11px] font-semibold text-amber-300">
                              Invited
                            </span>
                          ) : (
                            <PrimaryButton
                              size="sm"
                              variant="secondary"
                              loading={actionLoadingId === player.playerId}
                              onClick={() => handleSendInvite(player)}
                              leftIcon={<Send className="h-3 w-3" />}
                            >
                              Invite
                            </PrimaryButton>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              </GlassCard>
            </div>

            {/* Sent Invitations Status Tracker */}
            <GlassCard className="p-6" glow="emerald">
              <div className="flex items-center justify-between border-b border-white/10 pb-4">
                <h3 className="font-display text-lg font-bold text-white">
                  Team Invitations Tracker
                </h3>
                <span className="text-xs text-slate-400">
                  {teamInvitations.length} total sent
                </span>
              </div>

              {teamInvitations.length === 0 ? (
                <p className="py-6 text-center text-sm text-slate-400">
                  No invitations sent yet.
                </p>
              ) : (
                <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {teamInvitations.map((inv) => (
                    <div
                      key={inv.id}
                      className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-white/[0.02] p-3"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-xs font-semibold text-white">
                          {inv.targetName}
                        </p>
                        <p className="font-mono text-[11px] text-slate-400">
                          {inv.targetPlayerId}
                        </p>
                      </div>
                      <span
                        className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold capitalize ${
                          inv.status === 'accepted'
                            ? 'border-emerald-400/35 bg-emerald-500/15 text-emerald-300'
                            : inv.status === 'declined'
                              ? 'border-rose-400/35 bg-rose-500/15 text-rose-300'
                              : 'border-amber-400/35 bg-amber-500/15 text-amber-300'
                        }`}
                      >
                        <Clock className="h-3 w-3" />
                        {inv.status}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </GlassCard>

            {/* Also allow leaders to see any invitations they received as a player */}
            <PlayerInvitationsCard />
          </div>
        )}
      </motion.div>
    </DashboardLayout>
  );
}

