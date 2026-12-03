import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { collection, doc, limit, onSnapshot, query, serverTimestamp, setDoc, where } from 'firebase/firestore';
import {
  AlertCircle,
  BadgeCheck,
  BarChart3,
  Calendar,
  Camera,
  CheckCircle2,
  ChevronRight,
  Edit3,
  Globe,
  Lock,
  Mail,
  MapPin,
  Phone,
  Save,
  Shield,
  Trash2,
  Trophy,
  User,
  Users,
  X,
} from 'lucide-react';
import { db } from '@/config/firebase';
import {
  isCloudinaryUploadConfigured,
  uploadProfileImageToCloudinary,
} from '@/config/cloudinary';
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { GlassCard } from '@/components/ui/GlassCard';
import { PrimaryButton } from '@/components/ui/PrimaryButton';
import { UserAvatar } from '@/components/ui/UserAvatar';
import { VerificationStatusBadge } from '@/components/ui/VerificationStatusBadge';
import { PlayerVerificationCard } from '@/components/profile/PlayerVerificationCard';
import { AadhaarVerificationCard } from '@/components/profile/AadhaarVerificationCard';
import { TeamLeaderRequestCard } from '@/components/profile/TeamLeaderRequestCard';
import { TeamInvitationsPanel } from '@/components/teams/TeamInvitationsPanel';
import { DigitalPlayerCard } from '@/components/profile/DigitalPlayerCard';
import { useAuth } from '@/hooks/useAuth';
import { calculateAge } from '@/utils/player';
import type { CricketRole, CricketTeam, TournamentApplication } from '@/types';

type ProfileTab = 'profile' | 'teams' | 'stats';

const cricketRoleOptions: CricketRole[] = [
  'Batsman',
  'Bowler',
  'All-rounder',
  'Wicketkeeper',
  'Spinner',
];

const battingOptions = ['Right-hand Bat', 'Left-hand Bat', 'Wicketkeeper Bat'];
const bowlingOptions = [
  'Right-arm Fast',
  'Right-arm Medium',
  'Right-arm Off Spin',
  'Right-arm Leg Spin',
  'Left-arm Fast',
  'Left-arm Orthodox',
  'None',
];

export function ProfilePage() {
  const { user, profile, isProAdmin, isAdmin, isTeamLeader, updateUserProfile, deleteAccount } =
    useAuth();
  const navigate = useNavigate();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [activeTab, setActiveTab] = useState<ProfileTab>('profile');
  const [editOpen, setEditOpen] = useState(false);
  const [correctionOpen, setCorrectionOpen] = useState(false);
  const [correctionText, setCorrectionText] = useState('');
  const [sendingCorrection, setSendingCorrection] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deletePassword, setDeletePassword] = useState('');
  const [deletingAccount, setDeletingAccount] = useState(false);

  // Form fields
  const [displayName, setDisplayName] = useState('');
  const [username, setUsername] = useState('');
  const [gameName, setGameName] = useState('Cricket');
  const [dateOfBirth, setDateOfBirth] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [hometown, setHometown] = useState('');
  const [nationality, setNationality] = useState('');
  const [cricketRoles, setCricketRoles] = useState<CricketRole[]>([]);
  const [battingStyle, setBattingStyle] = useState('');
  const [bowlingStyle, setBowlingStyle] = useState('');
  const [photoURL, setPhotoURL] = useState<string | null>(null);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);

  // Team & tournament state
  const [userTeam, setUserTeam] = useState<CricketTeam | null>(null);
  const [allTeams, setAllTeams] = useState<CricketTeam[]>([]);
  const [myTournaments, setMyTournaments] = useState<TournamentApplication[]>([]);

  // Status feedback
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedMessage, setSavedMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setDisplayName(profile?.displayName ?? user?.displayName ?? '');
    setUsername(profile?.username ?? '');
    setGameName(profile?.gameName ?? 'Cricket');
    setDateOfBirth(profile?.dateOfBirth ?? '');
    setPhoneNumber(profile?.phoneNumber ?? '');
    setHometown(profile?.hometown ?? '');
    setNationality(profile?.nationality ?? '');
    setCricketRoles(profile?.cricketRoles ?? []);
    setBattingStyle(profile?.battingStyle ?? '');
    setBowlingStyle(profile?.bowlingStyle ?? '');
    setPhotoURL(profile?.photoURL ?? user?.photoURL ?? null);
  }, [profile, user]);

  useEffect(() => {
    if (!db || !user) return;

    const q = query(
      collection(db, 'teams'),
      where('rosterUids', 'array-contains', user.uid),
      limit(1)
    );

    const unsubscribe = onSnapshot(
      q,
      (snap) => {
        if (snap.empty) {
          setUserTeam(null);
        } else {
          const d = snap.docs[0];
          setUserTeam({ id: d.id, ...(d.data() as Omit<CricketTeam, 'id'>) });
        }
      },
      () => setUserTeam(null)
    );

    const unsubAllTeams = onSnapshot(
      collection(db, 'teams'),
      (snap) => {
        setAllTeams(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<CricketTeam, 'id'>) })));
      },
      () => {}
    );

    const unsubTournaments = onSnapshot(
      query(collection(db, 'tournamentApplications'), where('status', '==', 'Approved')),
      (snap) => {
        const list = snap.docs
          .map((d) => d.data() as TournamentApplication)
          .filter((app) =>
            (app.roster ?? []).some(
              (m) => m.uid === user.uid || (profile?.playerId && m.playerId === profile.playerId)
            )
          );
        setMyTournaments(list);
      },
      () => setMyTournaments([])
    );

    return () => {
      unsubscribe();
      unsubAllTeams();
      unsubTournaments();
    };
  }, [user?.uid, profile?.playerId]);

  const computedAge = useMemo(() => calculateAge(dateOfBirth), [dateOfBirth]);
  const todayIso = new Date().toISOString().split('T')[0];

  const completionPercent = useMemo(() => {
    const checks = [
      Boolean(photoURL),
      displayName.trim().length >= 2,
      Boolean(dateOfBirth && computedAge !== null),
      Boolean(phoneNumber.trim()),
      Boolean(hometown.trim()),
      cricketRoles.length > 0,
      Boolean(battingStyle),
      Boolean(bowlingStyle),
    ];
    return Math.round((checks.filter(Boolean).length / checks.length) * 100);
  }, [
    photoURL,
    displayName,
    dateOfBirth,
    computedAge,
    phoneNumber,
    hometown,
    cricketRoles,
    battingStyle,
    bowlingStyle,
  ]);

  const specialRoleBadge = isProAdmin
    ? 'Pro Admin'
    : isAdmin
      ? 'Admin'
      : isTeamLeader
        ? 'Team Leader'
        : null;
  const verificationStatus = profile?.verificationStatus ?? 'not_verified';
  const isVerified = verificationStatus === 'verified';

  const toggleCricketRole = (role: CricketRole) => {
    setCricketRoles((prev) =>
      prev.includes(role) ? prev.filter((r) => r !== role) : [...prev, role]
    );
  };

  const handlePhotoSelect = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setError(null);
    setSavedMessage(null);

    if (!file.type.startsWith('image/')) {
      setError('Please select a valid image file (JPG, PNG, or WebP).');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setError('Image size must be 5 MB or less.');
      return;
    }

    // Immediate local preview
    const previewUrl = URL.createObjectURL(file);
    setPhotoPreview(previewUrl);
    setUploadingPhoto(true);

    try {
      const result = await uploadProfileImageToCloudinary(file, 'cricpulse/profiles');
      setPhotoURL(result.secureUrl);

      await updateUserProfile({
        photoURL: result.secureUrl,
        photoPublicId: result.publicId,
      });
      setSavedMessage('Profile photo updated successfully.');
    } catch (err) {
      setPhotoPreview(null);
      setError(err instanceof Error ? err.message : 'Photo upload failed.');
    } finally {
      setUploadingPhoto(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSavedMessage(null);

    if (displayName.trim().length < 2) {
      setError('Full name must be at least 2 characters.');
      return;
    }
    if (dateOfBirth && computedAge === null) {
      setError('Please enter a valid date of birth.');
      return;
    }
    if (phoneNumber.trim() && !/^[+\d\s()-]{7,18}$/.test(phoneNumber.trim())) {
      setError('Please enter a valid phone number.');
      return;
    }

    setSaving(true);
    try {
      await updateUserProfile({
        displayName: displayName.trim(),
        username: username.trim(),
        gameName: gameName.trim() || 'Cricket',
        dateOfBirth,
        phoneNumber: phoneNumber.trim(),
        hometown: hometown.trim(),
        nationality: nationality.trim(),
        cricketRoles,
        battingStyle,
        bowlingStyle,
      });
      setEditOpen(false);
      setSavedMessage('Personal information saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save profile.');
    } finally {
      setSaving(false);
    }
  };

  const handleSubmitCorrection = async (e: FormEvent) => {
    e.preventDefault();
    if (!user || !profile || !db || !correctionText.trim()) return;
    setSendingCorrection(true);
    setError(null);
    setSavedMessage(null);
    try {
      await setDoc(doc(db, 'profileCorrectionRequests', user.uid), {
        uid: user.uid,
        playerId: profile.playerId,
        displayName: profile.displayName,
        requestedChange: correctionText.trim(),
        status: 'pending',
        submittedAt: new Date().toISOString(),
        updatedAt: serverTimestamp(),
      });
      setCorrectionOpen(false);
      setCorrectionText('');
      setSavedMessage('Correction request sent to Normal Admin for review.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to submit correction request.');
    } finally {
      setSendingCorrection(false);
    }
  };

  const handleDeleteAccount = async (e: FormEvent) => {
    e.preventDefault();
    setDeletingAccount(true);
    setError(null);
    try {
      await deleteAccount(deletePassword);
      setDeleteOpen(false);
      navigate('/');
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Failed to delete account. Please re-authenticate and try again.'
      );
    } finally {
      setDeletingAccount(false);
    }
  };

  const activePhoto = photoPreview ?? photoURL;

  const personalInfoItems = [
    displayName ? { label: 'Full Name', value: displayName, icon: User, mono: false } : null,
    username ? { label: 'Username', value: `@${username.replace(/^@/, '')}`, icon: User, mono: true } : null,
    {
      label: 'Game Name & Game ID',
      value: `${gameName || 'Cricket'} • ${profile?.playerId ?? 'Pending'}`,
      icon: Trophy,
      mono: true,
    },
    computedAge !== null
      ? { label: 'Age', value: `${computedAge} years`, icon: Calendar, mono: false }
      : null,
    hometown ? { label: 'Location', value: hometown, icon: MapPin, mono: false } : null,
    nationality ? { label: 'Nationality', value: nationality, icon: Globe, mono: false } : null,
  ].filter(Boolean) as Array<{
    label: string;
    value: string;
    icon: typeof User;
    mono: boolean;
  }>;

  return (
    <DashboardLayout>
      <div className="space-y-6">
        {savedMessage && (
          <div className="flex items-center gap-2 rounded-2xl border border-emerald-400/40 bg-emerald-500/10 px-4 py-3 text-xs font-medium text-emerald-700 dark:text-emerald-300">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{savedMessage}</span>
          </div>
        )}

        {error && (
          <div className="flex items-center gap-2 rounded-2xl border border-rose-400/40 bg-rose-500/10 px-4 py-3 text-xs font-medium text-rose-700 dark:text-rose-300">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* Compact Player Identity Header */}
        <GlassCard className="relative overflow-hidden p-5 sm:p-6" glow="emerald">
          <div className="pointer-events-none absolute -right-10 -top-10 h-40 w-40 rounded-full bg-emerald-500/10 blur-3xl" />

          <div className="relative flex flex-col justify-between gap-5 md:flex-row md:items-center">
            <div className="flex flex-wrap items-center gap-4">
              <div className="relative">
                <div className="rounded-full bg-gradient-to-tr from-emerald-500 via-teal-400 to-emerald-400 p-[3px] shadow-[0_0_24px_-6px_rgba(16,185,129,0.55)]">
                  <div className="rounded-full bg-white p-0.5 dark:bg-[#050b14]">
                    <UserAvatar name={displayName || user?.email} src={activePhoto} size="xl" />
                  </div>
                </div>
                {!isVerified && (
                  <>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={handlePhotoSelect}
                      className="hidden"
                    />
                    <button
                      type="button"
                      disabled={uploadingPhoto}
                      onClick={() => fileInputRef.current?.click()}
                      title="Update profile photo"
                      aria-label="Update profile photo"
                      className="absolute bottom-0 right-0 flex h-7 w-7 items-center justify-center rounded-full border border-white bg-emerald-500 text-white shadow-md transition hover:bg-emerald-600 dark:border-[#050b14] dark:text-slate-950 cursor-pointer"
                    >
                      <Camera className="h-3.5 w-3.5" />
                    </button>
                  </>
                )}
              </div>

              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="font-display text-xl font-extrabold text-slate-900 dark:text-white sm:text-2xl">
                    {displayName || 'Cricket Player'}
                  </h1>
                  {isVerified ? (
                    <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/50 bg-emerald-500/15 px-2.5 py-0.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                      <BadgeCheck className="h-3.5 w-3.5 text-emerald-500" />
                      <span>Verified</span>
                    </span>
                  ) : (
                    <VerificationStatusBadge status={verificationStatus} />
                  )}
                  {specialRoleBadge && (
                    <span className="inline-flex items-center gap-1 rounded-full border border-teal-400/35 bg-teal-500/10 px-2.5 py-0.5 text-xs font-semibold text-teal-700 dark:text-teal-300">
                      <Shield className="h-3 w-3" />
                      <span>{specialRoleBadge}</span>
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                  {profile?.playerId && (
                    <span className="font-mono font-semibold text-emerald-600 dark:text-emerald-400">
                      {profile.playerId}
                    </span>
                  )}
                  {username && <span>@{username.replace(/^@/, '')}</span>}
                  <span>{gameName || 'Cricket'}</span>
                  {hometown && (
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="h-3 w-3 text-teal-500" />
                      {hometown}
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {isVerified ? (
                <>
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/35 bg-emerald-500/10 px-3 py-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                    <Lock className="h-3.5 w-3.5" />
                    <span>Profile Locked</span>
                  </span>
                  <PrimaryButton
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={() => setCorrectionOpen(true)}
                  >
                    Request Correction
                  </PrimaryButton>
                </>
              ) : (
                <PrimaryButton
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => setEditOpen(true)}
                  leftIcon={<Edit3 className="h-3.5 w-3.5 text-emerald-500" />}
                >
                  Edit Profile
                </PrimaryButton>
              )}
            </div>
          </div>

          {!isVerified && !isCloudinaryUploadConfigured && (
            <p className="mt-3 text-xs text-amber-600 dark:text-amber-300">
              Set <code>VITE_CLOUDINARY_UPLOAD_PRESET</code> in <code>.env</code> to enable photo
              uploads.
            </p>
          )}
        </GlassCard>

        {/* Responsive Grid: Left Summary Column + Right Tabbed Workspace */}
        <div className="grid gap-6 lg:grid-cols-12">
          {/* Left Column: 3-Col Statistics + Compact Team Information */}
          <div className="space-y-5 lg:col-span-4">
            {/* Compact 3-Column Player Statistics */}
            <GlassCard className="p-4 sm:p-5" glow="emerald">
              <div className="mb-3 flex items-center justify-between">
                <h2 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                  Player Statistics
                </h2>
                <BarChart3 className="h-4 w-4 text-emerald-500" />
              </div>
              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="rounded-xl border border-slate-200/70 bg-slate-50/80 p-3 dark:border-white/10 dark:bg-white/[0.03]">
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">Matches</p>
                  <p className="mt-0.5 font-display text-lg font-bold text-slate-900 dark:text-white">
                    {profile?.matchesPlayed ?? 0}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200/70 bg-slate-50/80 p-3 dark:border-white/10 dark:bg-white/[0.03]">
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">Runs</p>
                  <p className="mt-0.5 font-display text-lg font-bold text-slate-900 dark:text-white">
                    {profile?.totalRuns ?? 0}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200/70 bg-slate-50/80 p-3 dark:border-white/10 dark:bg-white/[0.03]">
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">Wickets</p>
                  <p className="mt-0.5 font-display text-lg font-bold text-slate-900 dark:text-white">
                    {profile?.totalWickets ?? 0}
                  </p>
                </div>
              </div>
            </GlassCard>

            {/* Compact Team Information Card */}
            <GlassCard className="p-4 sm:p-5" glow="teal">
              <div className="mb-3 flex items-center justify-between">
                <h2 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                  Team Information
                </h2>
                {userTeam && <VerificationStatusBadge status={userTeam.verificationStatus} />}
              </div>

              {userTeam ? (
                <div className="space-y-3">
                  <div className="flex items-center gap-3 rounded-xl border border-slate-200/80 bg-slate-50/90 p-3 dark:border-white/10 dark:bg-white/[0.03]">
                    <UserAvatar name={userTeam.name} src={userTeam.logoURL} size="md" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-bold text-slate-900 dark:text-white">
                        {userTeam.name}
                      </p>
                      <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                        Team Leader: {userTeam.leaderName}
                      </p>
                    </div>
                  </div>

                  <Link to={`/team/${userTeam.id}`} className="block">
                    <PrimaryButton
                      variant="secondary"
                      size="sm"
                      fullWidth
                      rightIcon={<ChevronRight className="h-3.5 w-3.5" />}
                    >
                      View Team
                    </PrimaryButton>
                  </Link>
                </div>
              ) : (
                <div className="rounded-xl border border-slate-200/80 bg-slate-50/90 p-4 text-center dark:border-white/10 dark:bg-white/[0.02]">
                  <Trophy className="mx-auto h-6 w-6 text-slate-400" />
                  <p className="mt-1.5 text-xs font-medium text-slate-600 dark:text-slate-300">
                    No team assigned yet.
                  </p>
                  <Link to="/teams" className="mt-3 inline-block">
                    <PrimaryButton variant="secondary" size="sm">
                      Explore Teams
                    </PrimaryButton>
                  </Link>
                </div>
              )}
            </GlassCard>
          </div>

          {/* Right Column: Profile / Teams / Stats Tabs */}
          <div className="space-y-5 lg:col-span-8">
            <div
              role="tablist"
              aria-label="Profile sections"
              className="grid grid-cols-3 gap-1.5 rounded-2xl border border-slate-200/80 bg-white/80 p-1.5 backdrop-blur-xl dark:border-white/10 dark:bg-slate-900/60"
            >
              {[
                { id: 'profile' as const, label: 'Profile', icon: User },
                { id: 'teams' as const, label: 'Teams', icon: Users },
                { id: 'stats' as const, label: 'Stats', icon: BarChart3 },
              ].map((tab) => {
                const Icon = tab.icon;
                const active = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    role="tab"
                    aria-selected={active}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={`flex items-center justify-center gap-2 rounded-xl py-2.5 text-xs font-semibold transition cursor-pointer ${
                      active
                        ? 'bg-gradient-to-r from-emerald-500 to-teal-500 text-white shadow-sm dark:text-slate-950'
                        : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-white/5'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>

            {activeTab === 'profile' && (
              <div className="space-y-5">
                {isVerified && (
                  <GlassCard
                    className="flex flex-wrap items-center justify-between gap-3 border-emerald-400/35 bg-emerald-500/10 p-4 sm:p-5"
                    glow="emerald"
                  >
                    <div className="flex items-start gap-3">
                      <Lock className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" />
                      <p className="text-xs leading-relaxed text-slate-700 dark:text-slate-200 sm:text-sm">
                        Your profile has been verified and is locked. Submit a correction request if
                        any information needs to be changed.
                      </p>
                    </div>
                    <PrimaryButton
                      type="button"
                      size="sm"
                      variant="secondary"
                      onClick={() => setCorrectionOpen(true)}
                    >
                      Request Correction
                    </PrimaryButton>
                  </GlassCard>
                )}

                {/* Personal Information */}
                <GlassCard className="p-5 sm:p-6" glow="emerald">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 pb-4 dark:border-white/10">
                    <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                      Personal Information
                    </h2>
                    {!isVerified && (
                      <PrimaryButton
                        size="sm"
                        variant="secondary"
                        onClick={() => setEditOpen(true)}
                        leftIcon={<Edit3 className="h-3.5 w-3.5 text-emerald-500" />}
                      >
                        Edit Profile
                      </PrimaryButton>
                    )}
                  </div>

                  <dl className="mt-4 grid gap-3 sm:grid-cols-2">
                    {personalInfoItems.map((item) => {
                      const Icon = item.icon;
                      return (
                        <div
                          key={item.label}
                          className="flex items-center gap-3 rounded-xl border border-slate-200/70 bg-slate-50/80 px-3.5 py-2.5 dark:border-white/10 dark:bg-white/[0.02]"
                        >
                          <Icon className="h-4 w-4 shrink-0 text-emerald-500" />
                          <div className="min-w-0">
                            <dt className="text-[11px] text-slate-500 dark:text-slate-400">
                              {item.label}
                            </dt>
                            <dd
                              className={`truncate text-sm font-semibold text-slate-900 dark:text-white ${
                                item.mono ? 'font-mono' : ''
                              }`}
                            >
                              {item.value}
                            </dd>
                          </div>
                        </div>
                      );
                    })}
                  </dl>
                </GlassCard>

                {/* Private Account Information (Owner Only) */}
                {(user?.email || phoneNumber) && (
                  <GlassCard className="p-5 sm:p-6" glow="teal">
                    <div className="border-b border-slate-200/80 pb-3 dark:border-white/10">
                      <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                        Account Information
                      </h2>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Private contact details visible only to you and authorized administrators.
                      </p>
                    </div>
                    <dl className="mt-4 grid gap-3 sm:grid-cols-2">
                      {user?.email && (
                        <div className="flex items-center gap-3 rounded-xl border border-slate-200/70 bg-slate-50/80 px-3.5 py-2.5 dark:border-white/10 dark:bg-white/[0.02]">
                          <Mail className="h-4 w-4 shrink-0 text-blue-500" />
                          <div className="min-w-0">
                            <dt className="text-[11px] text-slate-500 dark:text-slate-400">
                              Email
                            </dt>
                            <dd className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                              {user.email}
                            </dd>
                          </div>
                        </div>
                      )}
                      {phoneNumber && (
                        <div className="flex items-center gap-3 rounded-xl border border-slate-200/70 bg-slate-50/80 px-3.5 py-2.5 dark:border-white/10 dark:bg-white/[0.02]">
                          <Phone className="h-4 w-4 shrink-0 text-emerald-500" />
                          <div className="min-w-0">
                            <dt className="text-[11px] text-slate-500 dark:text-slate-400">
                              Phone Number
                            </dt>
                            <dd className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                              {phoneNumber}
                            </dd>
                          </div>
                        </div>
                      )}
                    </dl>
                  </GlassCard>
                )}

                {/* Collapsible Verification Details (Collapsed by default when verified) */}
                <PlayerVerificationCard completionPercent={completionPercent} />

                {/* Private Aadhaar Verification */}
                <AadhaarVerificationCard />

                {/* Account Settings (Delete Account separated from main profile info) */}
                <GlassCard className="border-rose-400/25 p-5 sm:p-6" glow="none">
                  <div className="mb-3 border-b border-slate-200/80 pb-3 dark:border-white/10">
                    <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                      Account Settings
                    </h2>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <div>
                      <p className="text-sm font-semibold text-slate-900 dark:text-white">
                        Delete Account
                      </p>
                      <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                        Permanently deactivate your account and anonymize personal data. Tournament
                        participation records remain retained per policy.
                      </p>
                    </div>
                    <PrimaryButton
                      type="button"
                      variant="danger"
                      size="sm"
                      onClick={() => setDeleteOpen(true)}
                      leftIcon={<Trash2 className="h-3.5 w-3.5" />}
                    >
                      Delete Account
                    </PrimaryButton>
                  </div>
                </GlassCard>
              </div>
            )}

            {activeTab === 'teams' && (
              <div className="space-y-5">
                <GlassCard className="p-5 sm:p-6" glow="teal">
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/80 pb-4 dark:border-white/10">
                    <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                      Current Team &amp; Squad
                    </h2>
                    <Link to={userTeam ? `/team/${userTeam.id}` : '/teams'}>
                      <PrimaryButton size="sm" variant="secondary">
                        {userTeam ? 'View Team' : 'Explore Teams'}
                      </PrimaryButton>
                    </Link>
                  </div>

                  {userTeam ? (
                    <div className="mt-4 space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-center gap-3.5">
                          <UserAvatar name={userTeam.name} src={userTeam.logoURL} size="lg" />
                          <div>
                            <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                              {userTeam.name}
                            </h3>
                            <p className="text-xs text-slate-500 dark:text-slate-400">
                              {userTeam.town} • Team Leader: {userTeam.leaderName}
                            </p>
                          </div>
                        </div>
                        <VerificationStatusBadge status={userTeam.verificationStatus} />
                      </div>

                      <div className="space-y-2">
                        <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                          Squad Members ({userTeam.roster?.length ?? 0})
                        </p>
                        {(userTeam.roster ?? []).map((member) => (
                          <div
                            key={member.uid}
                            className="flex items-center justify-between rounded-xl border border-slate-200/70 bg-slate-50/80 px-3.5 py-2 dark:border-white/10 dark:bg-white/[0.02]"
                          >
                            <div className="flex items-center gap-2.5">
                              <UserAvatar
                                name={member.displayName}
                                src={member.photoURL}
                                size="sm"
                              />
                              <span className="text-xs font-semibold text-slate-900 dark:text-white">
                                {member.displayName}
                              </span>
                            </div>
                            <span className="font-mono text-[11px] text-emerald-600 dark:text-emerald-400">
                              {member.playerId}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : (
                    <div className="py-8 text-center">
                      <p className="text-sm text-slate-500 dark:text-slate-400">
                        No team assigned yet.
                      </p>
                    </div>
                  )}
                </GlassCard>

                <TeamLeaderRequestCard />

                <TeamInvitationsPanel currentTeam={userTeam} availableTeams={allTeams} />
              </div>
            )}

            {activeTab === 'stats' && (
              <div className="space-y-5">
                <GlassCard className="p-5 sm:p-6" glow="emerald">
                  <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                    Career Statistics
                  </h2>
                  <div className="mt-4 grid grid-cols-3 gap-3 text-center">
                    <div className="rounded-xl border border-slate-200/80 bg-slate-50/80 p-3.5 dark:border-white/10 dark:bg-white/[0.02]">
                      <p className="text-xs text-slate-500 dark:text-slate-400">Matches</p>
                      <p className="mt-1 font-display text-2xl font-bold text-slate-900 dark:text-white">
                        {profile?.matchesPlayed ?? 0}
                      </p>
                    </div>
                    <div className="rounded-xl border border-slate-200/80 bg-slate-50/80 p-3.5 dark:border-white/10 dark:bg-white/[0.02]">
                      <p className="text-xs text-slate-500 dark:text-slate-400">Runs</p>
                      <p className="mt-1 font-display text-2xl font-bold text-slate-900 dark:text-white">
                        {profile?.totalRuns ?? 0}
                      </p>
                    </div>
                    <div className="rounded-xl border border-slate-200/80 bg-slate-50/80 p-3.5 dark:border-white/10 dark:bg-white/[0.02]">
                      <p className="text-xs text-slate-500 dark:text-slate-400">Wickets</p>
                      <p className="mt-1 font-display text-2xl font-bold text-slate-900 dark:text-white">
                        {profile?.totalWickets ?? 0}
                      </p>
                    </div>
                  </div>
                </GlassCard>

                {(cricketRoles.length > 0 || battingStyle || bowlingStyle) && (
                  <GlassCard className="p-5 sm:p-6" glow="blue">
                    <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                      Playing Profile
                    </h2>
                    <div className="mt-4 grid gap-3 sm:grid-cols-3">
                      {cricketRoles.length > 0 && (
                        <div className="rounded-xl border border-slate-200/70 bg-slate-50/80 p-3.5 dark:border-white/10 dark:bg-white/[0.02]">
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">Roles</p>
                          <p className="mt-1 text-sm font-semibold text-slate-900 dark:text-white">
                            {cricketRoles.join(', ')}
                          </p>
                        </div>
                      )}
                      {battingStyle && (
                        <div className="rounded-xl border border-slate-200/70 bg-slate-50/80 p-3.5 dark:border-white/10 dark:bg-white/[0.02]">
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">
                            Batting Style
                          </p>
                          <p className="mt-1 text-sm font-semibold text-slate-900 dark:text-white">
                            {battingStyle}
                          </p>
                        </div>
                      )}
                      {bowlingStyle && (
                        <div className="rounded-xl border border-slate-200/70 bg-slate-50/80 p-3.5 dark:border-white/10 dark:bg-white/[0.02]">
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">
                            Bowling Style
                          </p>
                          <p className="mt-1 text-sm font-semibold text-slate-900 dark:text-white">
                            {bowlingStyle}
                          </p>
                        </div>
                      )}
                    </div>
                  </GlassCard>
                )}

                <GlassCard className="p-5 sm:p-6" glow="teal">
                  <div className="flex items-center justify-between border-b border-slate-200/80 pb-3 dark:border-white/10">
                    <h2 className="flex items-center gap-2 font-display text-base font-bold text-slate-900 dark:text-white">
                      <Trophy className="h-4 w-4 text-emerald-500" />
                      <span>Tournament Participation ({myTournaments.length})</span>
                    </h2>
                  </div>
                  {myTournaments.length === 0 ? (
                    <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
                      No approved tournament entries recorded yet.
                    </p>
                  ) : (
                    <div className="mt-3 space-y-2">
                      {myTournaments.map((app) => (
                        <Link
                          key={app.applicationId}
                          to={`/tournaments/${app.tournamentId}`}
                          className="flex items-center justify-between rounded-xl border border-slate-200/80 bg-slate-50/80 px-3.5 py-2.5 text-xs transition hover:border-emerald-400/50 dark:border-white/10 dark:bg-white/[0.02]"
                        >
                          <span className="font-semibold text-slate-900 dark:text-white">
                            {app.tournamentName}
                          </span>
                          <span className="text-emerald-600 dark:text-emerald-400">
                            Team: {app.teamName}
                          </span>
                        </Link>
                      ))}
                    </div>
                  )}
                </GlassCard>

                <DigitalPlayerCard
                  playerId={profile?.playerId ?? 'CP-PENDING'}
                  username={username}
                  gameName={gameName}
                  teamName={userTeam?.name}
                  displayName={displayName || 'Cricket Player'}
                  photoURL={activePhoto}
                  hometown={hometown}
                  age={computedAge}
                  cricketRoles={cricketRoles}
                  battingStyle={battingStyle}
                  bowlingStyle={bowlingStyle}
                  verificationStatus={verificationStatus}
                />
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Edit Profile Modal (disabled when verified) */}
      <AnimatePresence>
        {editOpen && !isVerified && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setEditOpen(false)}
              className="fixed inset-0 bg-black/70 backdrop-blur-sm"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 12 }}
              className="relative z-10 max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-white/15 dark:bg-[#07101f]"
            >
              <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-white/10">
                <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                  Edit Personal Information
                </h3>
                <button
                  type="button"
                  onClick={() => setEditOpen(false)}
                  aria-label="Close modal"
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <form onSubmit={handleSaveProfile} className="mt-4 space-y-4">
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                      Full Name
                    </label>
                    <input
                      type="text"
                      required
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm text-slate-900 dark:border-white/10 dark:bg-white/5 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                      Username
                    </label>
                    <input
                      type="text"
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      placeholder="@player_handle"
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm text-slate-900 dark:border-white/10 dark:bg-white/5 dark:text-white"
                    />
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                      Game Name
                    </label>
                    <input
                      type="text"
                      value={gameName}
                      onChange={(e) => setGameName(e.target.value)}
                      placeholder="Cricket"
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm text-slate-900 dark:border-white/10 dark:bg-white/5 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                      Date of Birth
                    </label>
                    <input
                      type="date"
                      max={todayIso}
                      value={dateOfBirth}
                      onChange={(e) => setDateOfBirth(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm text-slate-900 dark:border-white/10 dark:bg-white/5 dark:text-white"
                    />
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                      Phone Number
                    </label>
                    <input
                      type="tel"
                      value={phoneNumber}
                      onChange={(e) => setPhoneNumber(e.target.value)}
                      placeholder="+91 98765 43210"
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm text-slate-900 dark:border-white/10 dark:bg-white/5 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                      Location / Hometown
                    </label>
                    <input
                      type="text"
                      value={hometown}
                      onChange={(e) => setHometown(e.target.value)}
                      placeholder="Chennai, Tamil Nadu"
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm text-slate-900 dark:border-white/10 dark:bg-white/5 dark:text-white"
                    />
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                    Nationality
                  </label>
                  <input
                    type="text"
                    value={nationality}
                    onChange={(e) => setNationality(e.target.value)}
                    placeholder="India"
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm text-slate-900 dark:border-white/10 dark:bg-white/5 dark:text-white"
                  />
                </div>

                <div>
                  <span className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-300">
                    Cricket Roles
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {cricketRoleOptions.map((r) => {
                      const active = cricketRoles.includes(r);
                      return (
                        <button
                          key={r}
                          type="button"
                          onClick={() => toggleCricketRole(r)}
                          className={`rounded-xl border px-3 py-1.5 text-xs font-medium transition cursor-pointer ${
                            active
                              ? 'border-emerald-400 bg-emerald-500/20 text-emerald-700 dark:text-emerald-300'
                              : 'border-slate-200 bg-slate-50 text-slate-600 dark:border-white/10 dark:bg-white/5 dark:text-slate-400'
                          }`}
                        >
                          {r}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                      Batting Style
                    </label>
                    <select
                      value={battingStyle}
                      onChange={(e) => setBattingStyle(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 dark:border-white/10 dark:bg-slate-900 dark:text-white"
                    >
                      <option value="">Select batting style</option>
                      {battingOptions.map((o) => (
                        <option key={o} value={o}>
                          {o}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                      Bowling Style
                    </label>
                    <select
                      value={bowlingStyle}
                      onChange={(e) => setBowlingStyle(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 dark:border-white/10 dark:bg-slate-900 dark:text-white"
                    >
                      <option value="">Select bowling style</option>
                      {bowlingOptions.map((o) => (
                        <option key={o} value={o}>
                          {o}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="flex justify-end gap-2 pt-2">
                  <PrimaryButton
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setEditOpen(false)}
                  >
                    Cancel
                  </PrimaryButton>
                  <PrimaryButton
                    type="submit"
                    size="sm"
                    loading={saving}
                    leftIcon={<Save className="h-3.5 w-3.5" />}
                  >
                    Save Changes
                  </PrimaryButton>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Request Correction Modal (for verified locked profiles) */}
      {correctionOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            onClick={() => setCorrectionOpen(false)}
            className="fixed inset-0 bg-black/70 backdrop-blur-sm"
          />
          <form
            onSubmit={handleSubmitCorrection}
            className="relative z-10 w-full max-w-md space-y-4 rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-white/15 dark:bg-[#07101f]"
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-white/10">
              <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                Request Verified Profile Correction
              </h3>
              <button
                type="button"
                onClick={() => setCorrectionOpen(false)}
                className="rounded-lg p-1 text-slate-400 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Verified profiles cannot be edited directly. Describe the incorrect detail for an
              authorized Admin to review.
            </p>
            <textarea
              rows={3}
              required
              value={correctionText}
              onChange={(e) => setCorrectionText(e.target.value)}
              placeholder="Example: Correct spelling of my hometown or Game ID..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm dark:border-white/10 dark:bg-white/5"
            />
            <div className="flex justify-end gap-2">
              <PrimaryButton
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => setCorrectionOpen(false)}
              >
                Cancel
              </PrimaryButton>
              <PrimaryButton type="submit" size="sm" loading={sendingCorrection}>
                Send Request
              </PrimaryButton>
            </div>
          </form>
        </div>
      )}

      {/* Delete Account Re-authentication & Confirmation Modal */}
      {deleteOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            onClick={() => setDeleteOpen(false)}
            className="fixed inset-0 bg-black/70 backdrop-blur-sm"
          />
          <form
            onSubmit={handleDeleteAccount}
            className="relative z-10 w-full max-w-md space-y-4 rounded-3xl border border-rose-400/30 bg-white p-6 shadow-2xl dark:border-rose-400/30 dark:bg-[#07101f]"
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-white/10">
              <h3 className="font-display text-base font-bold text-rose-600 dark:text-rose-400">
                Confirm Permanent Account Deletion
              </h3>
              <button
                type="button"
                onClick={() => setDeleteOpen(false)}
                className="rounded-lg p-1 text-slate-400 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300">
              Your personal profile information and private Aadhaar documents will be permanently
              removed or anonymized. Historical tournament records remain intact per retention
              policy.
            </p>
            {user?.providerData.some((p) => p.providerId === 'password') ? (
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                  Enter your password to re-authenticate
                </label>
                <input
                  type="password"
                  required
                  value={deletePassword}
                  onChange={(e) => setDeletePassword(e.target.value)}
                  placeholder="Current password"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm dark:border-white/10 dark:bg-white/5"
                />
              </div>
            ) : (
              <p className="rounded-xl border border-amber-400/30 bg-amber-500/10 p-3 text-xs text-amber-700 dark:text-amber-300">
                Clicking confirm will open Google sign-in to re-authenticate your account before
                permanent deletion.
              </p>
            )}
            <div className="flex justify-end gap-2">
              <PrimaryButton
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => setDeleteOpen(false)}
              >
                Cancel
              </PrimaryButton>
              <PrimaryButton
                type="submit"
                size="sm"
                variant="danger"
                loading={deletingAccount}
              >
                Permanently Delete Account
              </PrimaryButton>
            </div>
          </form>
        </div>
      )}
    </DashboardLayout>
  );
}
