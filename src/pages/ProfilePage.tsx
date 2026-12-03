import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { collection, doc, limit, onSnapshot, query, serverTimestamp, setDoc, where } from 'firebase/firestore';
import {
  AlertCircle,
  ArrowLeft,
  BadgeCheck,
  BarChart3,
  Calendar,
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
  ShieldAlert,
  Trash2,
  Trophy,
  Upload,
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
import { NotificationBell } from '@/components/ui/NotificationBell';
import { ThemeToggle } from '@/components/ui/ThemeToggle';
import { VerificationStatusBadge } from '@/components/ui/VerificationStatusBadge';
import { PlayerVerificationCard } from '@/components/profile/PlayerVerificationCard';
import { AadhaarVerificationCard } from '@/components/profile/AadhaarVerificationCard';
import { TeamLeaderRequestCard } from '@/components/profile/TeamLeaderRequestCard';
import { TeamInvitationsPanel } from '@/components/teams/TeamInvitationsPanel';
import { DigitalPlayerCard } from '@/components/profile/DigitalPlayerCard';
import { useAuth } from '@/hooks/useAuth';
import { calculateAge } from '@/utils/player';
import type { CricketRole, CricketTeam } from '@/types';

type ProfileTab = 'profile' | 'team' | 'stats';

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

function formatDisplayDate(isoDate?: string): string {
  if (!isoDate) return 'Not provided';
  const d = new Date(`${isoDate}T00:00:00`);
  if (Number.isNaN(d.getTime())) return isoDate;
  return d.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function ProfilePage() {
  const { user, profile, isAdmin, isTeamLeader, updateUserProfile, deleteAccount } = useAuth();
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

  // Team state
  const [userTeam, setUserTeam] = useState<CricketTeam | null>(null);
  const [allTeams, setAllTeams] = useState<CricketTeam[]>([]);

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

    const unsubAllTeams = onSnapshot(collection(db, 'teams'), (snap) => {
      setAllTeams(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<CricketTeam, 'id'>) })));
    });

    return () => {
      unsubscribe();
      unsubAllTeams();
    };
  }, [user]);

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

  const roleLabel = isAdmin ? 'Admin' : isTeamLeader ? 'Team Leader' : 'Player';
  const verificationStatus = profile?.verificationStatus ?? 'not_requested';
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

  return (
    <DashboardLayout>
      <div className="space-y-5">
        {/* Mobile Top Sub-Header (Back, Title, Theme Toggle, Bell) */}
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => navigate(-1)}
              aria-label="Go back"
              className="flex h-10 w-10 items-center justify-center rounded-full border border-slate-200 bg-white/80 text-slate-700 shadow-sm transition hover:border-emerald-400/50 dark:border-white/10 dark:bg-white/5 dark:text-slate-200 cursor-pointer"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
            <div>
              <h1 className="font-display text-xl font-bold text-slate-900 dark:text-white sm:text-2xl">
                User Profile
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                View and manage your profile
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 lg:hidden">
            <ThemeToggle />
            <NotificationBell />
          </div>
        </div>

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

        {/* Responsive Grid: Mobile Stacked / Desktop 12-Col Layout */}
        <div className="grid gap-6 lg:grid-cols-12">
          {/* Left Column: Centered Profile Hero + Mobile Team Card */}
          <div className="space-y-5 lg:col-span-4">
            <GlassCard className="relative overflow-hidden p-6 text-center" glow="emerald">
              {/* Subtle cricket pitch accent */}
              <div className="pointer-events-none absolute -right-8 -top-8 h-32 w-32 rounded-full bg-emerald-500/15 blur-2xl" />

              <div className="relative flex flex-col items-center">
                <div className="relative">
                  <div className="rounded-full bg-gradient-to-tr from-emerald-500 via-teal-400 to-emerald-400 p-[3px] shadow-[0_0_25px_-5px_rgba(16,185,129,0.6)]">
                    <div className="rounded-full bg-white p-1 dark:bg-[#050b14]">
                      <UserAvatar name={displayName || user?.email} src={activePhoto} size="xl" />
                    </div>
                  </div>
                  {isVerified && (
                    <span
                      title="Verified Player"
                      className="absolute bottom-1 right-1 flex h-6 w-6 items-center justify-center rounded-full bg-emerald-500 text-white ring-2 ring-white dark:ring-[#050b14]"
                    >
                      <BadgeCheck className="h-4 w-4" />
                    </span>
                  )}
                </div>

                <h2 className="mt-4 font-display text-xl font-extrabold text-slate-900 dark:text-white">
                  {displayName || 'Cricket Player'}
                </h2>

                <div className="mt-2 flex flex-wrap items-center justify-center gap-2">
                  <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/30 bg-emerald-500/10 px-3 py-0.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                    <Shield className="h-3 w-3" />
                    {roleLabel}
                  </span>
                  <VerificationStatusBadge status={verificationStatus} />
                </div>

                <div className="mt-5 grid w-full grid-cols-3 gap-2 border-t border-slate-200/80 pt-4 dark:border-white/10">
                  <div className="rounded-xl bg-slate-100/80 p-2.5 dark:bg-white/[0.03]">
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">Matches</p>
                    <p className="mt-0.5 font-display text-base font-bold text-slate-900 dark:text-white">
                      {profile?.matchesPlayed ?? 0}
                    </p>
                  </div>
                  <div className="rounded-xl bg-slate-100/80 p-2.5 dark:bg-white/[0.03]">
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">Runs</p>
                    <p className="mt-0.5 font-display text-base font-bold text-slate-900 dark:text-white">
                      {profile?.totalRuns ?? 0}
                    </p>
                  </div>
                  <div className="rounded-xl bg-slate-100/80 p-2.5 dark:bg-white/[0.03]">
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">Wickets</p>
                    <p className="mt-0.5 font-display text-base font-bold text-slate-900 dark:text-white">
                      {profile?.totalWickets ?? 0}
                    </p>
                  </div>
                </div>
              </div>
            </GlassCard>

            {/* Team Information Card */}
            <GlassCard className="p-4 sm:p-5" glow="teal">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                  Team Information
                </h3>
                {userTeam && (
                  <span className="rounded-full border border-emerald-400/30 bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-semibold capitalize text-emerald-700 dark:text-emerald-300">
                    {userTeam.verificationStatus.replace('_', ' ')}
                  </span>
                )}
              </div>

              {userTeam ? (
                <div className="space-y-3">
                  <Link
                    to="/teams"
                    className="flex items-center justify-between gap-3 rounded-xl border border-slate-200/80 bg-slate-50/90 p-3 transition hover:border-emerald-400/50 dark:border-white/10 dark:bg-white/[0.03]"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <UserAvatar name={userTeam.name} src={userTeam.logoURL} size="md" />
                      <div className="min-w-0">
                        <p className="truncate text-sm font-bold text-slate-900 dark:text-white">
                          {userTeam.name}
                        </p>
                        <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                          Team Leader: {userTeam.leaderName}
                        </p>
                      </div>
                    </div>
                    <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" />
                  </Link>

                  <Link to="/teams" className="block">
                    <PrimaryButton variant="secondary" size="sm" fullWidth>
                      View Team →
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

          {/* Right Column: Compact Tabs + Tab Content */}
          <div className="space-y-5 lg:col-span-8">
            {/* Compact Profile Navigation Tabs */}
            <div
              role="tablist"
              aria-label="Profile sections"
              className="grid grid-cols-3 gap-1.5 rounded-2xl border border-slate-200/80 bg-white/80 p-1.5 backdrop-blur-xl dark:border-white/10 dark:bg-slate-900/60"
            >
              {[
                { id: 'profile' as const, label: 'Profile', icon: User },
                { id: 'team' as const, label: 'Team', icon: Users },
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
                {/* Personal Information Card */}
                <GlassCard className="p-5 sm:p-6" glow="emerald">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 pb-4 dark:border-white/10">
                    <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                      Personal Information
                    </h3>
                    {isVerified ? (
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/40 bg-emerald-500/15 px-3 py-1 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                          <Lock className="h-3 w-3" />
                          Verified Profile Locked
                        </span>
                        <PrimaryButton
                          size="sm"
                          variant="secondary"
                          onClick={() => setCorrectionOpen(true)}
                        >
                          Request Correction
                        </PrimaryButton>
                      </div>
                    ) : (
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
                    <div className="flex items-center gap-3 rounded-xl border border-slate-200/70 bg-slate-50/80 px-3.5 py-2.5 dark:border-white/10 dark:bg-white/[0.02]">
                      <User className="h-4 w-4 shrink-0 text-emerald-500" />
                      <div className="min-w-0">
                        <dt className="text-[11px] text-slate-500 dark:text-slate-400">
                          Full Name
                        </dt>
                        <dd className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                          {displayName || 'Not provided'}
                        </dd>
                      </div>
                    </div>

                    <div className="flex items-center gap-3 rounded-xl border border-slate-200/70 bg-slate-50/80 px-3.5 py-2.5 dark:border-white/10 dark:bg-white/[0.02]">
                      <User className="h-4 w-4 shrink-0 text-teal-500" />
                      <div className="min-w-0">
                        <dt className="text-[11px] text-slate-500 dark:text-slate-400">
                          Username
                        </dt>
                        <dd className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                          {username || 'Not set'}
                        </dd>
                      </div>
                    </div>

                    <div className="flex items-center gap-3 rounded-xl border border-slate-200/70 bg-slate-50/80 px-3.5 py-2.5 dark:border-white/10 dark:bg-white/[0.02]">
                      <Trophy className="h-4 w-4 shrink-0 text-emerald-500" />
                      <div className="min-w-0">
                        <dt className="text-[11px] text-slate-500 dark:text-slate-400">
                          Game Name &amp; Game ID
                        </dt>
                        <dd className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                          {gameName || 'Cricket'} • {profile?.playerId ?? 'Pending'}
                        </dd>
                      </div>
                    </div>

                    <div className="flex items-center gap-3 rounded-xl border border-slate-200/70 bg-slate-50/80 px-3.5 py-2.5 dark:border-white/10 dark:bg-white/[0.02]">
                      <Calendar className="h-4 w-4 shrink-0 text-teal-500" />
                      <div className="min-w-0">
                        <dt className="text-[11px] text-slate-500 dark:text-slate-400">
                          Date of Birth
                        </dt>
                        <dd className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                          {formatDisplayDate(dateOfBirth)}
                          {computedAge !== null ? ` (${computedAge} yrs)` : ''}
                        </dd>
                      </div>
                    </div>

                    <div className="flex items-center gap-3 rounded-xl border border-slate-200/70 bg-slate-50/80 px-3.5 py-2.5 dark:border-white/10 dark:bg-white/[0.02]">
                      <Mail className="h-4 w-4 shrink-0 text-blue-500" />
                      <div className="min-w-0">
                        <dt className="text-[11px] text-slate-500 dark:text-slate-400">Email</dt>
                        <dd className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                          {user?.email || 'Not provided'}
                        </dd>
                      </div>
                    </div>

                    <div className="flex items-center gap-3 rounded-xl border border-slate-200/70 bg-slate-50/80 px-3.5 py-2.5 dark:border-white/10 dark:bg-white/[0.02]">
                      <Phone className="h-4 w-4 shrink-0 text-emerald-500" />
                      <div className="min-w-0">
                        <dt className="text-[11px] text-slate-500 dark:text-slate-400">
                          Phone Number
                        </dt>
                        <dd className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                          {phoneNumber || 'Not provided'}
                        </dd>
                      </div>
                    </div>

                    <div className="flex items-center gap-3 rounded-xl border border-slate-200/70 bg-slate-50/80 px-3.5 py-2.5 dark:border-white/10 dark:bg-white/[0.02]">
                      <MapPin className="h-4 w-4 shrink-0 text-teal-500" />
                      <div className="min-w-0">
                        <dt className="text-[11px] text-slate-500 dark:text-slate-400">
                          Location
                        </dt>
                        <dd className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                          {hometown || 'Not provided'}
                        </dd>
                      </div>
                    </div>

                    <div className="flex items-center gap-3 rounded-xl border border-slate-200/70 bg-slate-50/80 px-3.5 py-2.5 dark:border-white/10 dark:bg-white/[0.02]">
                      <Globe className="h-4 w-4 shrink-0 text-blue-500" />
                      <div className="min-w-0">
                        <dt className="text-[11px] text-slate-500 dark:text-slate-400">
                          Nationality
                        </dt>
                        <dd className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                          {nationality || 'Not provided'}
                        </dd>
                      </div>
                    </div>
                  </dl>
                </GlassCard>

                {/* Profile Photo Section */}
                <GlassCard className="p-5 sm:p-6" glow="teal">
                  <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                    Profile Photo
                  </h3>
                  <div className="mt-4 flex flex-wrap items-center justify-between gap-4">
                    <div className="flex items-center gap-3.5">
                      <UserAvatar name={displayName || user?.email} src={activePhoto} size="lg" />
                      <div>
                        <p className="text-sm font-semibold text-slate-900 dark:text-white">
                          Your profile photo
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          JPG, PNG up to 5MB
                        </p>
                      </div>
                    </div>

                    {!isVerified ? (
                      <>
                        <input
                          ref={fileInputRef}
                          type="file"
                          accept="image/png,image/jpeg,image/webp"
                          onChange={handlePhotoSelect}
                          className="hidden"
                        />
                        <PrimaryButton
                          type="button"
                          variant="secondary"
                          size="sm"
                          loading={uploadingPhoto}
                          onClick={() => fileInputRef.current?.click()}
                          leftIcon={<Upload className="h-3.5 w-3.5" />}
                        >
                          {uploadingPhoto ? 'Uploading...' : 'Change Photo'}
                        </PrimaryButton>
                      </>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-100 px-3 py-1 text-xs font-medium text-slate-600 dark:border-white/10 dark:bg-white/5 dark:text-slate-300">
                        <Lock className="h-3.5 w-3.5 text-emerald-500" />
                        Locked After Verification
                      </span>
                    )}
                  </div>

                  {!isVerified && !isCloudinaryUploadConfigured && (
                    <p className="mt-3 text-xs text-amber-600 dark:text-amber-300">
                      Set <code>VITE_CLOUDINARY_UPLOAD_PRESET</code> in <code>.env</code> to
                      enable Cloudinary photo uploads.
                    </p>
                  )}
                </GlassCard>

                {/* Verification Status Card */}
                <GlassCard
                  className={`p-5 sm:p-6 ${
                    isVerified
                      ? 'border-emerald-400/40 bg-emerald-500/10 dark:bg-emerald-500/10'
                      : ''
                  }`}
                  glow="emerald"
                >
                  <div className="flex items-start gap-3.5">
                    <div
                      className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl ${
                        isVerified
                          ? 'bg-emerald-500 text-white'
                          : 'bg-slate-200 text-slate-600 dark:bg-white/10 dark:text-slate-300'
                      }`}
                    >
                      {isVerified ? (
                        <BadgeCheck className="h-6 w-6" />
                      ) : (
                        <ShieldAlert className="h-6 w-6 text-amber-500" />
                      )}
                    </div>
                    <div className="flex-1">
                      <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                        Unified Verification Status
                      </p>
                      <h3 className="mt-0.5 font-display text-base font-bold text-slate-900 dark:text-white">
                        {isVerified
                          ? 'Your profile is verified'
                          : verificationStatus === 'pending'
                            ? 'Verification is pending review'
                            : verificationStatus === 'rejected'
                              ? 'Verification was rejected'
                              : verificationStatus === 'resubmission_required'
                                ? 'More information required'
                                : 'Your profile is not verified'}
                      </h3>
                      <div className="mt-2 flex flex-wrap gap-2 text-xs">
                        <span className="rounded-lg border border-slate-200 bg-white/70 px-2.5 py-1 font-medium text-slate-700 dark:border-white/10 dark:bg-white/5 dark:text-slate-200">
                          User Profile: <strong className="capitalize">{verificationStatus.replace(/_/g, ' ')}</strong>
                        </span>
                        <span className="rounded-lg border border-slate-200 bg-white/70 px-2.5 py-1 font-medium text-slate-700 dark:border-white/10 dark:bg-white/5 dark:text-slate-200">
                          Aadhaar ID: <strong className="capitalize">{(profile?.aadhaarStatus ?? 'not_submitted').replace(/_/g, ' ')}</strong>
                        </span>
                      </div>
                    </div>
                  </div>
                </GlassCard>

                {/* Request / Resubmit Player Verification */}
                <PlayerVerificationCard completionPercent={completionPercent} />

                {/* Become a Team Leader (requires Verified status) */}
                <TeamLeaderRequestCard />

                {/* Private Optional Aadhaar Verification */}
                <AadhaarVerificationCard />

                {/* Account Deletion (available even after verification lock) */}
                <GlassCard className="border-rose-400/30 p-5 sm:p-6" glow="none">
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <div>
                      <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                        Delete Account
                      </h3>
                      <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                        Permanently deactivate your account and anonymize personal data. Tournament
                        participation records are retained per policy.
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

            {activeTab === 'team' && (
              <div className="space-y-5">
                <GlassCard className="p-5 sm:p-6" glow="teal">
                  <div className="flex items-center justify-between border-b border-slate-200/80 pb-4 dark:border-white/10">
                    <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                      My Team
                    </h3>
                    <Link to="/teams">
                      <PrimaryButton size="sm" variant="secondary">
                        Open Teams Page
                      </PrimaryButton>
                    </Link>
                  </div>

                  {userTeam ? (
                    <div className="mt-4 space-y-4">
                      <div className="flex items-center gap-3.5">
                        <UserAvatar name={userTeam.name} src={userTeam.logoURL} size="lg" />
                        <div>
                          <h4 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                            {userTeam.name}
                          </h4>
                          <p className="text-xs text-slate-500 dark:text-slate-400">
                            {userTeam.town} • Team Leader: {userTeam.leaderName}
                          </p>
                        </div>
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
                    <p className="py-8 text-center text-sm text-slate-500 dark:text-slate-400">
                      No team assigned yet.
                    </p>
                  )}
                </GlassCard>

                <TeamInvitationsPanel currentTeam={userTeam} availableTeams={allTeams} />
              </div>
            )}

            {activeTab === 'stats' && (
              <div className="space-y-5">
                <GlassCard className="p-5 sm:p-6" glow="blue">
                  <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                    Cricket Profile &amp; Styles
                  </h3>
                  <div className="mt-4 grid gap-3 sm:grid-cols-2">
                    <div className="rounded-xl border border-slate-200/70 bg-slate-50/80 p-3.5 dark:border-white/10 dark:bg-white/[0.02]">
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        Batting Style
                      </p>
                      <p className="mt-1 text-sm font-semibold text-slate-900 dark:text-white">
                        {battingStyle || 'Not set'}
                      </p>
                    </div>
                    <div className="rounded-xl border border-slate-200/70 bg-slate-50/80 p-3.5 dark:border-white/10 dark:bg-white/[0.02]">
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        Bowling Style
                      </p>
                      <p className="mt-1 text-sm font-semibold text-slate-900 dark:text-white">
                        {bowlingStyle || 'Not set'}
                      </p>
                    </div>
                  </div>
                </GlassCard>

                <DigitalPlayerCard
                  playerId={profile?.playerId ?? 'CP-PENDING'}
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
