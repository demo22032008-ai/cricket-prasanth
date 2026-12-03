import { useEffect, useState } from 'react';
import { addDoc, collection, doc, getDoc, serverTimestamp } from 'firebase/firestore';
import { getDownloadURL, ref } from 'firebase/storage';
import { BadgeCheck, Eye, EyeOff, Lock, Shield, X } from 'lucide-react';
import { db, storage } from '@/config/firebase';
import { PrimaryButton } from '@/components/ui/PrimaryButton';
import { LoadingSpinner } from '@/components/ui/LoadingSpinner';
import { UserAvatar } from '@/components/ui/UserAvatar';
import { VerificationStatusBadge } from '@/components/ui/VerificationStatusBadge';
import { useAuth } from '@/hooks/useAuth';
import type { AadhaarVerificationStatus, UserProfile } from '@/types';

interface PrivateUserInspectorModalProps {
  targetUid: string | null;
  onClose: () => void;
}

interface PrivateAadhaarDoc {
  aadhaarNumber?: string;
  maskedAadhaar?: string;
  aadhaarLast4?: string;
  status?: AadhaarVerificationStatus;
  frontDataUrl?: string | null;
  backDataUrl?: string | null;
  frontStoragePath?: string | null;
  backStoragePath?: string | null;
  submittedAt?: string;
}

/**
 * Restricted full-profile & Aadhaar viewer for Admin and Pro Admin (Tournament Organizers) only.
 * Team Leaders and regular users are strictly blocked on both client and Firestore rules.
 */
export function PrivateUserInspectorModal({
  targetUid,
  onClose,
}: PrivateUserInspectorModalProps) {
  const { user: actor, isAdmin, isProAdmin } = useAuth();
  const [loading, setLoading] = useState(false);
  const [profileData, setProfileData] = useState<UserProfile | null>(null);
  const [aadhaarData, setAadhaarData] = useState<PrivateAadhaarDoc | null>(null);
  const [frontUrl, setFrontUrl] = useState<string | null>(null);
  const [backUrl, setBackUrl] = useState<string | null>(null);
  const [revealAadhaar, setRevealAadhaar] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const authorized = isAdmin || isProAdmin;

  useEffect(() => {
    let active = true;
    async function load() {
      if (!targetUid || !db || !authorized) return;
      setLoading(true);
      setError(null);
      setProfileData(null);
      setAadhaarData(null);
      setFrontUrl(null);
      setBackUrl(null);
      setRevealAadhaar(false);

      try {
        const [uSnap, aSnap] = await Promise.all([
          getDoc(doc(db, 'users', targetUid)),
          getDoc(doc(db, 'privateAadhaarVerifications', targetUid)),
        ]);

        if (!active) return;

        if (uSnap.exists()) {
          setProfileData(uSnap.data() as UserProfile);
        } else {
          setError('Full user record not found (may be an admin-created public-only player).');
        }

        if (aSnap.exists()) {
          const a = aSnap.data() as PrivateAadhaarDoc;
          setAadhaarData(a);

          let resolvedFront = a.frontDataUrl ?? null;
          let resolvedBack = a.backDataUrl ?? null;
          if (!resolvedFront && storage && a.frontStoragePath) {
            resolvedFront = await getDownloadURL(ref(storage, a.frontStoragePath)).catch(() => null);
          }
          if (!resolvedBack && storage && a.backStoragePath) {
            resolvedBack = await getDownloadURL(ref(storage, a.backStoragePath)).catch(() => null);
          }
          if (active) {
            setFrontUrl(resolvedFront);
            setBackUrl(resolvedBack);
          }
        }

        await addDoc(collection(db, 'auditLogs'), {
          actorUid: actor?.uid ?? '',
          actorEmail: actor?.email ?? '',
          action: 'INSPECT_FULL_USER_AND_AADHAAR',
          targetId: targetUid,
          createdAt: serverTimestamp(),
        }).catch(() => {});
      } catch (err) {
        if (active) {
          setError(err instanceof Error ? err.message : 'Unable to load full user details.');
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    load();
    return () => {
      active = false;
    };
  }, [targetUid, authorized, actor?.uid, actor?.email]);

  if (!targetUid || !authorized) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div onClick={onClose} className="fixed inset-0 bg-black/75 backdrop-blur-sm" />
      <div className="relative z-10 max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-3xl border border-emerald-400/30 bg-white p-6 shadow-2xl dark:bg-[#07101f]">
        <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-white/10">
          <div className="flex items-center gap-2">
            <Shield className="h-5 w-5 text-emerald-500" />
            <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
              Admin / Organizer Full Player &amp; Aadhaar Details
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {loading ? (
          <div className="py-12">
            <LoadingSpinner label="Loading full player & Aadhaar records..." />
          </div>
        ) : (
          <div className="mt-4 space-y-5">
            {error && (
              <p className="rounded-xl border border-amber-400/30 bg-amber-500/10 p-3 text-xs text-amber-700 dark:text-amber-300">
                {error}
              </p>
            )}

            {profileData && (
              <>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <UserAvatar
                      name={profileData.displayName}
                      src={profileData.photoURL}
                      size="lg"
                    />
                    <div>
                      <h4 className="font-display text-base font-bold text-slate-900 dark:text-white">
                        {profileData.displayName}
                      </h4>
                      <p className="font-mono text-xs text-emerald-600 dark:text-emerald-400">
                        {profileData.playerId} • Role: {profileData.role}
                      </p>
                    </div>
                  </div>
                  <VerificationStatusBadge status={profileData.verificationStatus} />
                </div>

                {/* Complete Private & Profile Details */}
                <dl className="grid gap-2.5 text-xs sm:grid-cols-2">
                  {[
                    { label: 'Full Name', value: profileData.displayName },
                    { label: 'Username', value: profileData.username || 'Not set' },
                    { label: 'Email (Private)', value: profileData.email || 'Not set' },
                    { label: 'Phone Number (Private)', value: profileData.phoneNumber || 'Not set' },
                    { label: 'Date of Birth (Private)', value: profileData.dateOfBirth || 'Not set' },
                    { label: 'Hometown / Nationality', value: [profileData.hometown, profileData.nationality].filter(Boolean).join(', ') || 'Not set' },
                    { label: 'Game Name', value: profileData.gameName || 'Cricket' },
                    { label: 'Roles & Styles', value: [...(profileData.cricketRoles ?? []), profileData.battingStyle, profileData.bowlingStyle].filter(Boolean).join(' • ') || 'Not set' },
                  ].map((item) => (
                    <div
                      key={item.label}
                      className="rounded-xl border border-slate-200/80 bg-slate-50/80 px-3 py-2 dark:border-white/10 dark:bg-white/[0.02]"
                    >
                      <dt className="text-[10px] uppercase tracking-wider text-slate-400">
                        {item.label}
                      </dt>
                      <dd className="mt-0.5 font-semibold text-slate-900 dark:text-white">
                        {item.value}
                      </dd>
                    </div>
                  ))}
                </dl>
              </>
            )}

            {/* Verified / Submitted Private Aadhaar Section */}
            <div className="rounded-2xl border border-emerald-400/30 bg-emerald-500/5 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Lock className="h-4 w-4 text-emerald-500" />
                  <h4 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                    Aadhaar Identity Record (Restricted to Admin &amp; Tournament Organizer)
                  </h4>
                </div>
                <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/35 bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-semibold capitalize text-emerald-700 dark:text-emerald-300">
                  <BadgeCheck className="h-3 w-3" />
                  {(aadhaarData?.status ?? profileData?.aadhaarStatus ?? 'not_submitted').replace(/_/g, ' ')}
                </span>
              </div>

              {aadhaarData ? (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white/70 px-3 py-2 text-xs dark:border-white/10 dark:bg-white/[0.03]">
                    <span className="font-mono font-semibold text-slate-900 dark:text-white">
                      Aadhaar:{' '}
                      {revealAadhaar
                        ? aadhaarData.aadhaarNumber || aadhaarData.maskedAadhaar
                        : aadhaarData.maskedAadhaar || `XXXX-XXXX-${aadhaarData.aadhaarLast4 ?? ''}`}
                    </span>
                    <PrimaryButton
                      type="button"
                      size="sm"
                      variant="secondary"
                      onClick={() => setRevealAadhaar((r) => !r)}
                      leftIcon={revealAadhaar ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                    >
                      {revealAadhaar ? 'Mask' : 'Reveal'}
                    </PrimaryButton>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <p className="mb-1 text-[11px] font-medium text-slate-500">Aadhaar Front</p>
                      {frontUrl ? (
                        <img
                          src={frontUrl}
                          alt="Aadhaar Front"
                          className="h-40 w-full rounded-xl border border-slate-200 object-contain bg-black/40 dark:border-white/10"
                        />
                      ) : (
                        <div className="flex h-40 items-center justify-center rounded-xl border border-dashed border-slate-300 text-xs text-slate-400">
                          No front image stored
                        </div>
                      )}
                    </div>
                    <div>
                      <p className="mb-1 text-[11px] font-medium text-slate-500">Aadhaar Back</p>
                      {backUrl ? (
                        <img
                          src={backUrl}
                          alt="Aadhaar Back"
                          className="h-40 w-full rounded-xl border border-slate-200 object-contain bg-black/40 dark:border-white/10"
                        />
                      ) : (
                        <div className="flex h-40 items-center justify-center rounded-xl border border-dashed border-slate-300 text-xs text-slate-400">
                          No back image stored
                        </div>
                      )}
                    </div>
                  </div>
                </>
              ) : (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  No Aadhaar documents submitted for this user.
                </p>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

