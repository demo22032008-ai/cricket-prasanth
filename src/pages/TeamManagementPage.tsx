import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { httpsCallable } from 'firebase/functions';
import { collection, doc, onSnapshot, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import {
  AlertCircle,
  Camera,
  CheckCircle2,
  MapPin,
  Search,
  Send,
  Shield,
  Trash2,
  Trophy,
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
import { useAuth } from '@/hooks/useAuth';
import type { CricketTeam, PublicPlayerProfile, Tournament } from '@/types';

export function TeamManagementPage() {
  const { user, profile, isTeamLeader, isProAdmin } = useAuth();
  const canLeadTeam = isTeamLeader || isProAdmin;
  const logoInputRef = useRef<HTMLInputElement>(null);

  const [teams, setTeams] = useState<CricketTeam[]>([]);
  const [players, setPlayers] = useState<PublicPlayerProfile[]>([]);
  const [tournaments, setTournaments] = useState<Tournament[]>([]);
  const [publicModalTeam, setPublicModalTeam] = useState<CricketTeam | null>(null);

  // Leader edit state
  const [name, setName] = useState('');
  const [town, setTown] = useState('');
  const [description, setDescription] = useState('');
  const [logoURL, setLogoURL] = useState<string | null>(null);
  const [playerSearch, setPlayerSearch] = useState('');

  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [actionId, setActionId] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!db) return;

    const unsubTeams = onSnapshot(collection(db, 'teams'), (snap) => {
      setTeams(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<CricketTeam, 'id'>) })));
    });
    const unsubPlayers = onSnapshot(collection(db, 'publicPlayers'), (snap) => {
      setPlayers(snap.docs.map((d) => d.data() as PublicPlayerProfile));
    });
    const unsubT = onSnapshot(collection(db, 'tournaments'), (snap) => {
      setTournaments(snap.docs.map((d) => d.data() as Tournament));
    });

    return () => {
      unsubTeams();
      unsubPlayers();
      unsubT();
    };
  }, []);

  const myAssignedTeam = useMemo(
    () => (user ? teams.find((t) => t.leaderUid === user.uid) ?? null : null),
    [teams, user]
  );

  useEffect(() => {
    if (myAssignedTeam) {
      setName(myAssignedTeam.name);
      setTown(myAssignedTeam.town);
      setDescription(myAssignedTeam.description ?? '');
      setLogoURL(myAssignedTeam.logoURL ?? null);
    }
  }, [myAssignedTeam]);

  const searchablePlayers = useMemo(() => {
    const q = playerSearch.trim().toLowerCase();
    return players.filter((p) => {
      if (p.isActive === false) return false;
      if (!q) return true;
      return (
        p.displayName.toLowerCase().includes(q) ||
        p.playerId.toLowerCase().includes(q) ||
        (p.hometown ?? '').toLowerCase().includes(q)
      );
    });
  }, [players, playerSearch]);

  const handleLogoUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingLogo(true);
    try {
      const res = await uploadProfileImageToCloudinary(file, 'cricpulse/teams');
      setLogoURL(res.secureUrl);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Logo upload failed.');
    } finally {
      setUploadingLogo(false);
      if (logoInputRef.current) logoInputRef.current.value = '';
    }
  };

  const handleCreateTeam = async (e: FormEvent) => {
    e.preventDefault();
    if (!user || !profile || !db || !canLeadTeam) return;
    setActionId('create-team');
    setError(null);
    setBanner(null);

    try {
      const teamId = `TEAM-${new Date().getFullYear()}-${Math.random().toString(36).substring(2, 8).toUpperCase()}`;
      const leaderMember = {
        uid: user.uid,
        playerId: profile.playerId,
        displayName: profile.displayName || user.displayName || 'Team Leader',
        photoURL: profile.photoURL ?? null,
        hometown: profile.hometown ?? '',
        cricketRoles: profile.cricketRoles ?? [],
        verificationStatus: profile.verificationStatus,
        joinedAt: new Date().toISOString(),
      };

      await setDoc(doc(db, 'teams', teamId), {
        id: teamId,
        name: name.trim(),
        town: town.trim(),
        description: description.trim(),
        logoURL: logoURL ?? null,
        leaderUid: user.uid,
        leaderPlayerId: profile.playerId,
        leaderName: profile.displayName || user.displayName || 'Team Leader',
        roster: [leaderMember],
        rosterUids: [user.uid],
        verificationStatus: 'not_verified',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setBanner('Team created! You can now add verified players to your squad.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create team.');
    } finally {
      setActionId(null);
    }
  };

  const handleSaveTeam = async (e: FormEvent, submitForVerification = false) => {
    e.preventDefault();
    if (!myAssignedTeam) return;
    setActionId(submitForVerification ? 'submit-verify' : 'save-team');
    setError(null);
    setBanner(null);

    try {
      if (functions) {
        try {
          const fn = httpsCallable(functions, 'leaderUpdateTeam');
          await fn({
            teamId: myAssignedTeam.id,
            name: name.trim(),
            town: town.trim(),
            description: description.trim(),
            logoURL,
            submitForVerification,
          });
          setBanner(
            submitForVerification
              ? 'Team submitted for Community Admin verification!'
              : 'Team details updated.'
          );
          return;
        } catch {
          // Fall back to direct Firestore update when Cloud Functions are not deployed
        }
      }

      if (!db) throw new Error('Firestore is not configured.');
      await updateDoc(doc(db, 'teams', myAssignedTeam.id), {
        name: name.trim(),
        town: town.trim(),
        description: description.trim(),
        logoURL: logoURL ?? null,
        ...(submitForVerification ? { verificationStatus: 'pending' } : {}),
        updatedAt: serverTimestamp(),
      });
      setBanner(
        submitForVerification
          ? 'Team submitted for Community Admin verification!'
          : 'Team details updated.'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update team.');
    } finally {
      setActionId(null);
    }
  };

  const handleRosterAction = async (playerId: string, action: 'add' | 'remove') => {
    if (!myAssignedTeam) return;

    const targetPlayer = players.find((p) => p.playerId === playerId);
    if (action === 'add' && targetPlayer?.verificationStatus !== 'verified') {
      setError('Player verification is required before joining a team.');
      return;
    }

    setActionId(playerId);
    setError(null);
    setBanner(null);

    try {
      if (functions) {
        try {
          const fn = httpsCallable(functions, 'manageTeamRoster');
          await fn({ teamId: myAssignedTeam.id, playerId, action });
          setBanner(action === 'add' ? 'Player added to squad.' : 'Player removed from squad.');
          return;
        } catch {
          // Fall back to direct Firestore update when Cloud Functions are not deployed
        }
      }

      if (!db) throw new Error('Firestore is not configured.');
      const currentRoster = myAssignedTeam.roster ?? [];
      let nextRoster = currentRoster;

      if (action === 'add' && targetPlayer) {
        if (!currentRoster.some((m) => m.playerId === playerId)) {
          nextRoster = [
            ...currentRoster,
            {
              uid: targetPlayer.uid,
              playerId: targetPlayer.playerId,
              displayName: targetPlayer.displayName,
              photoURL: targetPlayer.photoURL ?? null,
              hometown: targetPlayer.hometown ?? '',
              cricketRoles: targetPlayer.cricketRoles ?? [],
              isAdminCreated: targetPlayer.isAdminCreated,
              verificationStatus: targetPlayer.verificationStatus,
              joinedAt: new Date().toISOString(),
            },
          ];
        }
      } else if (action === 'remove') {
        nextRoster = currentRoster.filter((m) => m.playerId !== playerId);
      }

      await updateDoc(doc(db, 'teams', myAssignedTeam.id), {
        roster: nextRoster,
        rosterUids: nextRoster.map((m) => m.uid),
        updatedAt: serverTimestamp(),
      });
      setBanner(action === 'add' ? 'Player added to squad.' : 'Player removed from squad.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update squad.');
    } finally {
      setActionId(null);
    }
  };

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white sm:text-3xl">
            Community Teams
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Browse verified town teams or manage your assigned squad if you are a Team Leader.
          </p>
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

        {/* Team Leader Panel */}
        {canLeadTeam && (
          <GlassCard className="p-6 space-y-5" glow="emerald">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/80 pb-4 dark:border-white/10">
              <div className="flex items-center gap-2">
                <Shield className="h-5 w-5 text-emerald-500" />
                <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                  Team Leader Panel
                </h2>
              </div>
              {myAssignedTeam && (
                <VerificationStatusBadge status={myAssignedTeam.verificationStatus} />
              )}
            </div>

            {!myAssignedTeam ? (
              <form onSubmit={handleCreateTeam} className="space-y-4">
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Create your team below. Only verified players can be added to your team.
                </p>
                <div className="flex flex-wrap items-center gap-4">
                  <UserAvatar name={name || 'Team'} src={logoURL} size="lg" />
                  <input
                    ref={logoInputRef}
                    type="file"
                    accept="image/*"
                    onChange={handleLogoUpload}
                    className="hidden"
                  />
                  <PrimaryButton
                    type="button"
                    size="sm"
                    variant="secondary"
                    loading={uploadingLogo}
                    onClick={() => logoInputRef.current?.click()}
                    leftIcon={<Camera className="h-3.5 w-3.5" />}
                  >
                    Upload Team Logo
                  </PrimaryButton>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Team Name"
                    className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm dark:border-white/10 dark:bg-white/5"
                  />
                  <input
                    type="text"
                    required
                    value={town}
                    onChange={(e) => setTown(e.target.value)}
                    placeholder="Town / Location"
                    className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm dark:border-white/10 dark:bg-white/5"
                  />
                </div>
                <textarea
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Team description..."
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm dark:border-white/10 dark:bg-white/5"
                />
                <PrimaryButton type="submit" size="sm" loading={actionId === 'create-team'}>
                  Create Team
                </PrimaryButton>
              </form>
            ) : (
              <>
                <form onSubmit={(e) => handleSaveTeam(e, false)} className="space-y-4">
                  <div className="flex flex-wrap items-center gap-4">
                    <UserAvatar name={name || 'Team'} src={logoURL} size="lg" />
                    <input
                      ref={logoInputRef}
                      type="file"
                      accept="image/*"
                      onChange={handleLogoUpload}
                      className="hidden"
                    />
                    <PrimaryButton
                      type="button"
                      size="sm"
                      variant="secondary"
                      loading={uploadingLogo}
                      onClick={() => logoInputRef.current?.click()}
                      leftIcon={<Camera className="h-3.5 w-3.5" />}
                    >
                      Change Team Logo
                    </PrimaryButton>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <input
                      type="text"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Team Name"
                      className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm dark:border-white/10 dark:bg-white/5"
                    />
                    <input
                      type="text"
                      required
                      value={town}
                      onChange={(e) => setTown(e.target.value)}
                      placeholder="Town / Location"
                      className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm dark:border-white/10 dark:bg-white/5"
                    />
                  </div>
                  <textarea
                    rows={2}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Basic team information..."
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm dark:border-white/10 dark:bg-white/5"
                  />

                  <div className="flex flex-wrap gap-2">
                    <PrimaryButton type="submit" size="sm" loading={actionId === 'save-team'}>
                      Save Team Info
                    </PrimaryButton>
                    {myAssignedTeam.verificationStatus !== 'verified' && (
                      <PrimaryButton
                        type="button"
                        size="sm"
                        variant="secondary"
                        loading={actionId === 'submit-verify'}
                        onClick={(e) => handleSaveTeam(e as unknown as FormEvent, true)}
                        leftIcon={<Send className="h-3.5 w-3.5" />}
                      >
                        Submit for Admin Verification
                      </PrimaryButton>
                    )}
                  </div>
                </form>

                {/* Roster & Select Registered Users */}
                <div className="grid gap-5 border-t border-slate-200/80 pt-5 dark:border-white/10 lg:grid-cols-2">
                  <div>
                    <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                      Current Team Roster ({myAssignedTeam.roster?.length ?? 0})
                    </h3>
                    <div className="mt-3 space-y-2">
                      {(myAssignedTeam.roster ?? []).map((m) => (
                        <div
                          key={m.playerId}
                          className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-white/10 dark:bg-white/[0.02]"
                        >
                          <div className="flex items-center gap-2">
                            <UserAvatar name={m.displayName} src={m.photoURL} size="sm" />
                            <span className="font-semibold text-slate-900 dark:text-white">
                              {m.displayName}
                            </span>
                            <VerificationStatusBadge
                              status={m.verificationStatus ?? 'not_verified'}
                            />
                          </div>
                          {myAssignedTeam.verificationStatus !== 'pending' && (
                            <PrimaryButton
                              size="sm"
                              variant="danger"
                              loading={actionId === m.playerId}
                              onClick={() => handleRosterAction(m.playerId, 'remove')}
                              leftIcon={<Trash2 className="h-3 w-3" />}
                            >
                              Remove
                            </PrimaryButton>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>

                  <div>
                    <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                      Add Registered Users to Team
                    </h3>
                    <div className="relative mt-2">
                      <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                      <input
                        type="text"
                        value={playerSearch}
                        onChange={(e) => setPlayerSearch(e.target.value)}
                        placeholder="Search players by name or ID..."
                        className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-xs dark:border-white/10 dark:bg-white/5"
                      />
                    </div>
                    <div className="mt-2 max-h-60 space-y-2 overflow-y-auto">
                      {searchablePlayers.map((p) => {
                        const inTeam = myAssignedTeam.rosterUids?.includes(p.uid);
                        const isPlayerVerified = p.verificationStatus === 'verified';
                        return (
                          <div
                            key={p.playerId}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-white/10 dark:bg-white/[0.02]"
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <UserAvatar name={p.displayName} src={p.photoURL} size="sm" />
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5">
                                  <p className="truncate font-semibold text-slate-900 dark:text-white">
                                    {p.displayName}
                                  </p>
                                  <VerificationStatusBadge status={p.verificationStatus} />
                                </div>
                                <p className="font-mono text-[10px] text-slate-400">
                                  {p.playerId}
                                </p>
                                {!inTeam && !isPlayerVerified && (
                                  <p className="mt-0.5 text-[11px] font-medium text-amber-600 dark:text-amber-300">
                                    Player verification is required before joining a team.
                                  </p>
                                )}
                              </div>
                            </div>
                            {inTeam ? (
                              <span className="text-[11px] font-semibold text-emerald-500">
                                Added
                              </span>
                            ) : (
                              <PrimaryButton
                                size="sm"
                                variant="secondary"
                                disabled={!isPlayerVerified || actionId === p.playerId}
                                loading={actionId === p.playerId}
                                onClick={() => handleRosterAction(p.playerId, 'add')}
                                leftIcon={<UserPlus className="h-3 w-3" />}
                              >
                                Add
                              </PrimaryButton>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {/* Available Tournaments for Team Leader */}
                <div className="border-t border-slate-200/80 pt-4 dark:border-white/10">
                  <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                    Apply to Available Tournaments
                  </h3>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {tournaments
                      .filter((t) => t.isPublished)
                      .map((t) => (
                        <Link key={t.tournamentId} to={`/tournaments/${t.tournamentId}`}>
                          <PrimaryButton
                            size="sm"
                            variant="secondary"
                            leftIcon={<Trophy className="h-3.5 w-3.5 text-emerald-500" />}
                          >
                            {t.tournamentName}
                          </PrimaryButton>
                        </Link>
                      ))}
                  </div>
                </div>
              </>
            )}
          </GlassCard>
        )}

        {/* Public Teams Grid */}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {teams.map((t) => (
            <GlassCard
              key={t.id}
              hoverEffect
              glow="teal"
              className="flex flex-col justify-between p-5"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-3 min-w-0">
                    <UserAvatar name={t.name} src={t.logoURL} size="md" />
                    <div className="min-w-0">
                      <h3 className="truncate font-display text-base font-bold text-slate-900 dark:text-white">
                        {t.name}
                      </h3>
                      <p className="flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400">
                        <MapPin className="h-3 w-3 text-teal-500" />
                        {t.town}
                      </p>
                    </div>
                  </div>
                  <VerificationStatusBadge status={t.verificationStatus} />
                </div>

                <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
                  Team Leader: <strong className="text-slate-800 dark:text-slate-200">{t.leaderName || 'TBD'}</strong>
                </p>
                <p className="mt-1 flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400">
                  <Users className="h-3.5 w-3.5 text-emerald-500" />
                  {t.roster?.length ?? 0} players
                </p>
              </div>

              <div className="mt-4">
                <PrimaryButton
                  size="sm"
                  variant="secondary"
                  fullWidth
                  onClick={() => setPublicModalTeam(t)}
                >
                  View Public Roster
                </PrimaryButton>
              </div>
            </GlassCard>
          ))}
        </div>
      </div>

      {/* Public Roster Modal */}
      {publicModalTeam && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            onClick={() => setPublicModalTeam(null)}
            className="fixed inset-0 bg-black/70 backdrop-blur-sm"
          />
          <div className="relative z-10 max-h-[85vh] w-full max-w-md overflow-y-auto rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-white/15 dark:bg-[#07101f]">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-white/10">
              <div className="flex items-center gap-3">
                <UserAvatar name={publicModalTeam.name} src={publicModalTeam.logoURL} size="md" />
                <div>
                  <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                    {publicModalTeam.name}
                  </h3>
                  <p className="text-xs text-slate-500">
                    Leader: {publicModalTeam.leaderName || 'TBD'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPublicModalTeam(null)}
                className="rounded-lg p-1 text-slate-400 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-2">
              {(publicModalTeam.roster ?? []).length === 0 ? (
                <p className="py-6 text-center text-xs text-slate-500">
                  No players in this roster yet.
                </p>
              ) : (
                (publicModalTeam.roster ?? []).map((m) => (
                  <div
                    key={m.playerId}
                    className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-white/10 dark:bg-white/[0.03]"
                  >
                    <div className="flex items-center gap-2">
                      <UserAvatar name={m.displayName} src={m.photoURL} size="sm" />
                      <span className="font-semibold text-slate-900 dark:text-white">
                        {m.displayName}
                      </span>
                    </div>
                    <VerificationStatusBadge
                      status={m.verificationStatus ?? 'not_verified'}
                    />
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </DashboardLayout>
  );
}
