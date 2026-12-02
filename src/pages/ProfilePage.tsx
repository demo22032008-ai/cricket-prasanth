import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { motion } from 'framer-motion';
import {
  AlertCircle,
  Calendar,
  Camera,
  CheckCircle2,
  Lock,
  MapPin,
  Phone,
  Save,
  Sparkles,
  User,
} from 'lucide-react';
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { GlassCard } from '@/components/ui/GlassCard';
import { PrimaryButton } from '@/components/ui/PrimaryButton';
import { LoadingSpinner } from '@/components/ui/LoadingSpinner';
import { DigitalPlayerCard } from '@/components/profile/DigitalPlayerCard';
import { PlayerVerificationCard } from '@/components/profile/PlayerVerificationCard';
import { useAuth } from '@/hooks/useAuth';
import {
  isCloudinaryUploadConfigured,
  uploadProfileImageToCloudinary,
} from '@/config/cloudinary';
import { calculateAge } from '@/utils/player';
import type { CricketRole } from '@/types';

const cricketRoleOptions: CricketRole[] = [
  'Batsman',
  'Bowler',
  'All-rounder',
  'Wicketkeeper',
  'Spinner',
];

const battingOptions = [
  'Right-hand Bat',
  'Left-hand Bat',
  'Wicketkeeper Bat',
];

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
  const { user, profile, updateUserProfile } = useAuth();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [displayName, setDisplayName] = useState('');
  const [dateOfBirth, setDateOfBirth] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [hometown, setHometown] = useState('');
  const [cricketRoles, setCricketRoles] = useState<CricketRole[]>([]);
  const [battingStyle, setBattingStyle] = useState('');
  const [bowlingStyle, setBowlingStyle] = useState('');
  const [photoURL, setPhotoURL] = useState<string | null>(null);
  const [photoPublicId, setPhotoPublicId] = useState<string | null>(null);

  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedMessage, setSavedMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setDisplayName(profile?.displayName ?? user?.displayName ?? '');
    setDateOfBirth(profile?.dateOfBirth ?? '');
    setPhoneNumber(profile?.phoneNumber ?? '');
    setHometown(profile?.hometown ?? '');
    setCricketRoles(profile?.cricketRoles ?? []);
    setBattingStyle(profile?.battingStyle ?? '');
    setBowlingStyle(profile?.bowlingStyle ?? '');
    setPhotoURL(profile?.photoURL ?? user?.photoURL ?? null);
    setPhotoPublicId(profile?.photoPublicId ?? null);
  }, [profile, user]);

  // Age is always calculated dynamically from Date of Birth, never stored fixed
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
    const completed = checks.filter(Boolean).length;
    return Math.round((completed / checks.length) * 100);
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

  const toggleCricketRole = (role: CricketRole) => {
    setCricketRoles((prev) =>
      prev.includes(role) ? prev.filter((item) => item !== role) : [...prev, role]
    );
  };

  const handlePhotoSelect = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setError(null);
    setSavedMessage(null);
    setUploadingPhoto(true);

    try {
      const result = await uploadProfileImageToCloudinary(file);
      setPhotoURL(result.secureUrl);
      setPhotoPublicId(result.publicId);

      await updateUserProfile({
        photoURL: result.secureUrl,
        photoPublicId: result.publicId,
      });

      setSavedMessage('Profile photo uploaded to Cloudinary and saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Photo upload failed.');
    } finally {
      setUploadingPhoto(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSavedMessage(null);
    setError(null);

    if (displayName.trim().length < 2) {
      setError('Full name must be at least 2 characters.');
      return;
    }

    if (dateOfBirth && computedAge === null) {
      setError('Please enter a valid date of birth (cannot be in the future).');
      return;
    }

    if (phoneNumber.trim() && !/^[+\d\s()-]{7,18}$/.test(phoneNumber.trim())) {
      setError('Please enter a valid phone number (7–18 digits).');
      return;
    }

    setSaving(true);
    try {
      await updateUserProfile({
        displayName: displayName.trim(),
        photoURL,
        photoPublicId,
        dateOfBirth,
        phoneNumber: phoneNumber.trim(),
        hometown: hometown.trim(),
        cricketRoles,
        battingStyle,
        bowlingStyle,
      });
      setSavedMessage('Player profile updated and synced to Cloud Firestore.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update profile.');
    } finally {
      setSaving(false);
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
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <h1 className="font-display text-2xl font-bold text-white sm:text-3xl">
              Player Profile &amp; Digital ID
            </h1>
            <p className="mt-1 text-sm text-slate-400">
              Customize your cricket bio, upload your photo, and preview your official ID card.
            </p>
          </div>

          {/* Profile Completion Pill */}
          <GlassCard className="w-full px-4 py-3 sm:w-64" glow="emerald">
            <div className="flex items-center justify-between text-xs">
              <span className="flex items-center gap-1.5 font-medium text-slate-300">
                <Sparkles className="h-3.5 w-3.5 text-emerald-400" />
                Profile Completion
              </span>
              <span className="font-display font-bold text-emerald-400">
                {completionPercent}%
              </span>
            </div>
            <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-white/10">
              <motion.div
                initial={{ width: 0 }}
                animate={{ width: `${completionPercent}%` }}
                transition={{ duration: 0.45, ease: 'easeOut' }}
                className="h-full rounded-full bg-gradient-to-r from-emerald-500 via-teal-400 to-blue-400"
              />
            </div>
          </GlassCard>
        </div>

        <div className="grid gap-6 lg:grid-cols-12">
          {/* Left: Premium Digital Cricket ID Card */}
          <div className="space-y-4 lg:col-span-5">
            <DigitalPlayerCard
              playerId={profile?.playerId ?? 'CP-PENDING'}
              displayName={displayName || 'Cricket Player'}
              photoURL={photoURL}
              hometown={hometown}
              age={computedAge}
              cricketRoles={cricketRoles}
              battingStyle={battingStyle}
              bowlingStyle={bowlingStyle}
              verificationStatus={profile?.verificationStatus ?? 'not_requested'}
            />

            {/* Photo Upload Controls */}
            <GlassCard className="p-4" glow="teal">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={handlePhotoSelect}
                className="hidden"
              />
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-white">Profile Photograph</p>
                  <p className="mt-0.5 text-[11px] text-slate-400">
                    JPG, PNG, or WebP up to 5 MB via Cloudinary
                  </p>
                </div>
                <PrimaryButton
                  type="button"
                  variant="secondary"
                  size="sm"
                  loading={uploadingPhoto}
                  onClick={() => fileInputRef.current?.click()}
                  leftIcon={<Camera className="h-3.5 w-3.5" />}
                >
                  {uploadingPhoto ? 'Uploading...' : 'Upload Photo'}
                </PrimaryButton>
              </div>

              {!isCloudinaryUploadConfigured && (
                <p className="mt-2.5 flex items-center gap-1.5 text-[11px] text-amber-300">
                  <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                  Set <code>VITE_CLOUDINARY_UPLOAD_PRESET</code> in <code>.env</code> to enable
                  photo uploads.
                </p>
              )}
            </GlassCard>
          </div>

          {/* Right: Edit Form */}
          <GlassCard className="p-6 sm:p-7 lg:col-span-7" glow="teal">
            <div className="flex items-center justify-between border-b border-white/10 pb-4">
              <h2 className="font-display text-lg font-bold text-white">Edit Player Details</h2>
              {uploadingPhoto && <LoadingSpinner size="sm" />}
            </div>

            {savedMessage && (
              <div className="mt-4 flex items-center gap-2 rounded-xl border border-emerald-400/30 bg-emerald-500/10 px-4 py-3 text-xs font-medium text-emerald-300">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>{savedMessage}</span>
              </div>
            )}

            {error && (
              <div className="mt-4 flex items-center gap-2 rounded-xl border border-rose-400/30 bg-rose-500/10 px-4 py-3 text-xs font-medium text-rose-300">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="mt-5 space-y-5">
              {/* Public Identity */}
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="profile-name" className="mb-1.5 block text-xs font-medium text-slate-300">
                    Full Name
                  </label>
                  <div className="relative">
                    <User className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input
                      id="profile-name"
                      type="text"
                      required
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      className="w-full rounded-xl border border-white/10 bg-white/5 py-2.5 pl-10 pr-4 text-sm text-white placeholder:text-slate-500 focus:border-emerald-400/50 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="profile-hometown" className="mb-1.5 block text-xs font-medium text-slate-300">
                    Hometown
                  </label>
                  <div className="relative">
                    <MapPin className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input
                      id="profile-hometown"
                      type="text"
                      value={hometown}
                      onChange={(e) => setHometown(e.target.value)}
                      placeholder="e.g., Bengaluru, Karnataka"
                      className="w-full rounded-xl border border-white/10 bg-white/5 py-2.5 pl-10 pr-4 text-sm text-white placeholder:text-slate-500 focus:border-emerald-400/50 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
                    />
                  </div>
                </div>
              </div>

              {/* Private Fields Section */}
              <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-4 space-y-4">
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1.5 text-xs font-semibold text-slate-200">
                    <Lock className="h-3.5 w-3.5 text-teal-400" />
                    Private Contact &amp; Birth Details
                  </span>
                  <span className="text-[11px] text-slate-400">
                    Hidden from public ID card &amp; QR
                  </span>
                </div>

                <div className="grid gap-4 sm:grid-cols-3">
                  <div className="sm:col-span-2">
                    <label htmlFor="profile-dob" className="mb-1.5 block text-xs font-medium text-slate-300">
                      Date of Birth
                    </label>
                    <div className="relative">
                      <Calendar className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                      <input
                        id="profile-dob"
                        type="date"
                        max={todayIso}
                        value={dateOfBirth}
                        onChange={(e) => setDateOfBirth(e.target.value)}
                        className="w-full rounded-xl border border-white/10 bg-white/5 py-2.5 pl-10 pr-4 text-sm text-white focus:border-emerald-400/50 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
                      />
                    </div>
                  </div>

                  <div>
                    <label htmlFor="profile-age" className="mb-1.5 block text-xs font-medium text-slate-300">
                      Age (Dynamic)
                    </label>
                    <input
                      id="profile-age"
                      type="text"
                      readOnly
                      value={computedAge !== null ? `${computedAge} years` : '—'}
                      className="w-full rounded-xl border border-white/10 bg-white/[0.03] px-3.5 py-2.5 text-sm font-semibold text-emerald-300 focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="profile-phone" className="mb-1.5 block text-xs font-medium text-slate-300">
                    Phone Number
                  </label>
                  <div className="relative">
                    <Phone className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input
                      id="profile-phone"
                      type="tel"
                      value={phoneNumber}
                      onChange={(e) => setPhoneNumber(e.target.value)}
                      placeholder="+91 98765 43210"
                      className="w-full rounded-xl border border-white/10 bg-white/5 py-2.5 pl-10 pr-4 text-sm text-white placeholder:text-slate-500 focus:border-emerald-400/50 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
                    />
                  </div>
                </div>
              </div>

              {/* Cricket Roles */}
              <div>
                <span className="mb-2 block text-xs font-medium text-slate-300">
                  Cricket Roles (Optional)
                </span>
                <div className="flex flex-wrap gap-2">
                  {cricketRoleOptions.map((role) => {
                    const active = cricketRoles.includes(role);
                    return (
                      <button
                        key={role}
                        type="button"
                        onClick={() => toggleCricketRole(role)}
                        className={`rounded-xl border px-3.5 py-2 text-xs font-medium transition cursor-pointer ${
                          active
                            ? 'border-emerald-400/50 bg-emerald-500/20 text-emerald-300 shadow-[0_0_16px_-6px_rgba(16,185,129,0.6)]'
                            : 'border-white/10 bg-white/5 text-slate-400 hover:bg-white/10 hover:text-slate-200'
                        }`}
                      >
                        {role}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Batting & Bowling Styles */}
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="profile-batting" className="mb-1.5 block text-xs font-medium text-slate-300">
                    Batting Style (Optional)
                  </label>
                  <select
                    id="profile-batting"
                    value={battingStyle}
                    onChange={(e) => setBattingStyle(e.target.value)}
                    className="w-full rounded-xl border border-white/10 bg-slate-900/90 px-3.5 py-2.5 text-sm text-white focus:border-emerald-400/50 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
                  >
                    <option value="">Select batting style</option>
                    {battingOptions.map((option) => (
                      <option key={option} value={option}>
                        {option}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="profile-bowling" className="mb-1.5 block text-xs font-medium text-slate-300">
                    Bowling Style (Optional)
                  </label>
                  <select
                    id="profile-bowling"
                    value={bowlingStyle}
                    onChange={(e) => setBowlingStyle(e.target.value)}
                    className="w-full rounded-xl border border-white/10 bg-slate-900/90 px-3.5 py-2.5 text-sm text-white focus:border-emerald-400/50 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
                  >
                    <option value="">Select bowling style</option>
                    {bowlingOptions.map((option) => (
                      <option key={option} value={option}>
                        {option}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="pt-1">
                <PrimaryButton
                  type="submit"
                  loading={saving}
                  leftIcon={<Save className="h-4 w-4" />}
                >
                  Save Profile
                </PrimaryButton>
              </div>
            </form>
          </GlassCard>
        </div>

        {/* Player Verification Section */}
        <PlayerVerificationCard completionPercent={completionPercent} />
      </motion.div>
    </DashboardLayout>
  );
}
