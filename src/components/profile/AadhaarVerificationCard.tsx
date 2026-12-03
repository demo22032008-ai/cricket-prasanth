import { useState, type ChangeEvent, type FormEvent } from 'react';
import { httpsCallable } from 'firebase/functions';
import { deleteDoc, doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { deleteObject, ref, uploadBytes } from 'firebase/storage';
import {
  AlertCircle,
  BadgeCheck,
  CheckCircle2,
  Clock,
  Eye,
  Lock,
  ShieldAlert,
  Trash2,
  Upload,
  XCircle,
} from 'lucide-react';
import { db, functions, storage } from '@/config/firebase';
import { GlassCard } from '@/components/ui/GlassCard';
import { PrimaryButton } from '@/components/ui/PrimaryButton';
import { useAuth } from '@/hooks/useAuth';
import type { AadhaarVerificationStatus } from '@/types';

const ALLOWED_TYPES = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
const MAX_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB

async function compressImageToDataUrl(file: File, maxDim = 760, quality = 0.6): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const objectUrl = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        reject(new Error('Canvas not supported'));
        return;
      }
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      resolve(canvas.toDataURL('image/jpeg', quality));
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Failed to read image'));
    };
    img.src = objectUrl;
  });
}

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${label} timed out.`)), ms);
    promise
      .then((val) => {
        clearTimeout(timer);
        resolve(val);
      })
      .catch((err) => {
        clearTimeout(timer);
        reject(err);
      });
  });
}

const statusConfig: Record<
  AadhaarVerificationStatus,
  { label: string; classes: string; icon: typeof BadgeCheck }
> = {
  not_submitted: {
    label: 'Not Submitted',
    classes: 'border-slate-300 bg-slate-100 text-slate-700 dark:border-white/15 dark:bg-white/5 dark:text-slate-300',
    icon: ShieldAlert,
  },
  pending: {
    label: 'Pending',
    classes: 'border-amber-300 bg-amber-50 text-amber-700 dark:border-amber-400/35 dark:bg-amber-500/15 dark:text-amber-300',
    icon: Clock,
  },
  under_review: {
    label: 'Under Review',
    classes: 'border-blue-300 bg-blue-50 text-blue-700 dark:border-blue-400/35 dark:bg-blue-500/15 dark:text-blue-300',
    icon: Eye,
  },
  verified: {
    label: 'Verified',
    classes: 'border-emerald-400/50 bg-emerald-500/15 text-emerald-700 dark:border-emerald-400/45 dark:bg-emerald-500/20 dark:text-emerald-300',
    icon: BadgeCheck,
  },
  rejected: {
    label: 'Rejected',
    classes: 'border-rose-300 bg-rose-50 text-rose-700 dark:border-rose-400/35 dark:bg-rose-500/15 dark:text-rose-300',
    icon: XCircle,
  },
  resubmission_required: {
    label: 'Resubmission Required',
    classes: 'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-400/40 dark:bg-amber-500/15 dark:text-amber-200',
    icon: AlertCircle,
  },
};

export function AadhaarVerificationCard() {
  const { user, profile } = useAuth();
  const status: AadhaarVerificationStatus = profile?.aadhaarStatus ?? 'not_submitted';
  const badge = statusConfig[status] ?? statusConfig.not_submitted;
  const BadgeIcon = badge.icon;

  const [mode, setMode] = useState<'masked_last4' | 'full'>('masked_last4');
  const [aadhaarDigits, setAadhaarDigits] = useState('');
  const [frontFile, setFrontFile] = useState<File | null>(null);
  const [backFile, setBackFile] = useState<File | null>(null);
  const [frontPreview, setFrontPreview] = useState<string | null>(null);
  const [backPreview, setBackPreview] = useState<string | null>(null);
  const [consentAccepted, setConsentAccepted] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const canSubmit =
    status === 'not_submitted' ||
    status === 'rejected' ||
    status === 'resubmission_required';

  const validateAndSetFile = (
    e: ChangeEvent<HTMLInputElement>,
    side: 'front' | 'back'
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setError(null);
    if (!ALLOWED_TYPES.includes(file.type)) {
      setError('Only JPG, JPEG, PNG, and WebP images are allowed.');
      return;
    }
    if (file.size > MAX_SIZE_BYTES) {
      setError('Each Aadhaar image must be 5 MB or less.');
      return;
    }

    const preview = URL.createObjectURL(file);
    if (side === 'front') {
      setFrontFile(file);
      setFrontPreview(preview);
    } else {
      setBackFile(file);
      setBackPreview(preview);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    if (!user || !db) {
      setError('Authentication or Firestore is not configured.');
      return;
    }

    if (!consentAccepted) {
      setError('Please accept the privacy consent notice before submitting.');
      return;
    }

    const digitsOnly = aadhaarDigits.replace(/\D/g, '');
    if (mode === 'full' && digitsOnly.length !== 12) {
      setError('Please enter a valid 12-digit Aadhaar number.');
      return;
    }
    if (mode === 'masked_last4' && digitsOnly.length !== 4 && digitsOnly.length !== 12) {
      setError('Please enter the last 4 digits (or masked Aadhaar).');
      return;
    }

    if (!frontFile || !backFile) {
      setError('Please upload both front and back images.');
      return;
    }

    setSubmitting(true);
    try {
      const frontExt = frontFile.name.split('.').pop()?.toLowerCase() || 'jpg';
      const backExt = backFile.name.split('.').pop()?.toLowerCase() || 'jpg';
      const frontPath = `privateAadhaar/${user.uid}/front.${frontExt}`;
      const backPath = `privateAadhaar/${user.uid}/back.${backExt}`;
      const last4 = digitsOnly.slice(-4);
      const maskedAadhaar = `XXXX-XXXX-${last4}`;

      let uploadedToStorage = false;
      if (storage) {
        try {
          storage.maxUploadRetryTime = 3500;
          await withTimeout(
            Promise.all([
              uploadBytes(ref(storage, frontPath), frontFile, { contentType: frontFile.type }),
              uploadBytes(ref(storage, backPath), backFile, { contentType: backFile.type }),
            ]),
            4000,
            'Firebase Storage upload'
          );
          uploadedToStorage = true;
        } catch {
          uploadedToStorage = false;
        }
      }

      if (uploadedToStorage && functions) {
        try {
          const fn = httpsCallable(functions, 'submitAadhaarVerification');
          await withTimeout(
            fn({
              aadhaarDigits: digitsOnly,
              verificationMode: mode,
              frontStoragePath: frontPath,
              backStoragePath: backPath,
              consentAccepted: true,
            }),
            5000,
            'Cloud Function submission'
          );
          setAadhaarDigits('');
          setFrontFile(null);
          setBackFile(null);
          setFrontPreview(null);
          setBackPreview(null);
          setSuccess('Private Aadhaar documents submitted for authorized verification.');
          return;
        } catch {
          // Fall back to private Firestore document when Cloud Functions are not deployed
        }
      }

      let frontDataUrl: string | null = null;
      let backDataUrl: string | null = null;
      if (!uploadedToStorage) {
        [frontDataUrl, backDataUrl] = await Promise.all([
          compressImageToDataUrl(frontFile),
          compressImageToDataUrl(backFile),
        ]);
      }

      await setDoc(doc(db, 'privateAadhaarVerifications', user.uid), {
        uid: user.uid,
        playerId: profile?.playerId ?? '',
        displayName: profile?.displayName ?? user.displayName ?? 'Player',
        aadhaarNumber: mode === 'full' ? digitsOnly : maskedAadhaar,
        maskedAadhaar,
        aadhaarLast4: last4,
        verificationMode: mode,
        frontStoragePath: uploadedToStorage ? frontPath : null,
        backStoragePath: uploadedToStorage ? backPath : null,
        frontDataUrl,
        backDataUrl,
        status: 'pending',
        privateRejectionReason: '',
        consentAccepted: true,
        submittedAt: new Date().toISOString(),
        updatedAt: serverTimestamp(),
      });

      await updateDoc(doc(db, 'users', user.uid), {
        aadhaarStatus: 'pending',
        aadhaarLast4: last4,
        updatedAt: serverTimestamp(),
      });

      setAadhaarDigits('');
      setFrontFile(null);
      setBackFile(null);
      setFrontPreview(null);
      setBackPreview(null);
      setSuccess('Private Aadhaar documents submitted for authorized verification.');
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Failed to submit Aadhaar verification. Please check your files and try again.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteDocs = async () => {
    if (!user || !db) return;
    setDeleting(true);
    setError(null);
    setSuccess(null);
    try {
      if (functions) {
        try {
          const fn = httpsCallable(functions, 'deleteMyAadhaarDocuments');
          await fn();
          setSuccess('Your uploaded Aadhaar documents have been permanently deleted.');
          return;
        } catch {
          // Fall back to direct Firestore/Storage delete when Cloud Functions are not deployed
        }
      }

      if (storage) {
        await Promise.allSettled([
          deleteObject(ref(storage, `privateAadhaar/${user.uid}/front.jpg`)),
          deleteObject(ref(storage, `privateAadhaar/${user.uid}/front.png`)),
          deleteObject(ref(storage, `privateAadhaar/${user.uid}/front.webp`)),
          deleteObject(ref(storage, `privateAadhaar/${user.uid}/back.jpg`)),
          deleteObject(ref(storage, `privateAadhaar/${user.uid}/back.png`)),
          deleteObject(ref(storage, `privateAadhaar/${user.uid}/back.webp`)),
        ]);
      }
      await deleteDoc(doc(db, 'privateAadhaarVerifications', user.uid));
      await updateDoc(doc(db, 'users', user.uid), {
        aadhaarStatus: 'not_submitted',
        aadhaarLast4: '',
        aadhaarPrivateNote: '',
        updatedAt: serverTimestamp(),
      });
      setSuccess('Your uploaded Aadhaar documents have been permanently deleted.');
    } catch {
      setError('Unable to delete Aadhaar documents.');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <GlassCard className="p-5 sm:p-6 space-y-4" glow="blue">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/80 pb-4 dark:border-white/10">
        <div className="flex items-center gap-2.5">
          <Lock className="h-5 w-5 text-emerald-500" />
          <div>
            <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
              Optional Aadhaar Identity Verification
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Private only — never shown on public profiles, teams, or tournaments.
            </p>
          </div>
        </div>

        <span
          className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${badge.classes}`}
        >
          <BadgeIcon className="h-3.5 w-3.5" />
          <span>{badge.label}</span>
        </span>
      </div>

      {profile?.aadhaarLast4 && (
        <p className="text-xs text-slate-600 dark:text-slate-300">
          Submitted Reference:{' '}
          <span className="font-mono font-semibold text-emerald-600 dark:text-emerald-400">
            XXXX-XXXX-{profile.aadhaarLast4}
          </span>
        </p>
      )}

      {profile?.aadhaarPrivateNote &&
        (status === 'rejected' || status === 'resubmission_required') && (
          <div className="rounded-xl border border-amber-400/35 bg-amber-500/10 p-3 text-xs text-amber-800 dark:text-amber-200">
            <strong>Private Reviewer Note:</strong> {profile.aadhaarPrivateNote}
          </div>
        )}

      {error && (
        <div className="flex items-center gap-2 rounded-xl border border-rose-400/35 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-200">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {success && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-400/35 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-700 dark:text-emerald-200">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{success}</span>
        </div>
      )}

      {canSubmit && (
        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Data Minimization Choice */}
          <div className="grid gap-2 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => setMode('masked_last4')}
              className={`rounded-xl border p-3 text-left text-xs transition cursor-pointer ${
                mode === 'masked_last4'
                  ? 'border-emerald-400 bg-emerald-500/15'
                  : 'border-slate-200 dark:border-white/10'
              }`}
            >
              <p className="font-semibold text-slate-900 dark:text-white">
                Masked Aadhaar / Last 4 Digits (Recommended)
              </p>
              <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                Data-minimized verification using masked Aadhaar &amp; last 4 digits.
              </p>
            </button>
            <button
              type="button"
              onClick={() => setMode('full')}
              className={`rounded-xl border p-3 text-left text-xs transition cursor-pointer ${
                mode === 'full'
                  ? 'border-emerald-400 bg-emerald-500/15'
                  : 'border-slate-200 dark:border-white/10'
              }`}
            >
              <p className="font-semibold text-slate-900 dark:text-white">
                Full 12-Digit Aadhaar
              </p>
              <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                Use only if required by a specific tournament organizer.
              </p>
            </button>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
              {mode === 'masked_last4'
                ? 'Last 4 Digits of Aadhaar'
                : '12-Digit Aadhaar Number'}
            </label>
            <input
              type="password"
              inputMode="numeric"
              autoComplete="off"
              maxLength={mode === 'masked_last4' ? 4 : 12}
              value={aadhaarDigits}
              onChange={(e) => setAadhaarDigits(e.target.value.replace(/\D/g, ''))}
              placeholder={mode === 'masked_last4' ? '•••• (4 digits)' : '•••••••••••• (12 digits)'}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm text-slate-900 dark:border-white/10 dark:bg-white/5 dark:text-white"
            />
          </div>

          {/* Front & Back Image Uploaders */}
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3 dark:border-white/10 dark:bg-white/[0.02]">
              <p className="text-xs font-semibold text-slate-900 dark:text-white">
                Aadhaar Front Image
              </p>
              <p className="text-[11px] text-slate-500">JPG, JPEG, PNG, WebP ≤ 5 MB</p>
              {frontPreview && (
                <img
                  src={frontPreview}
                  alt="Aadhaar front preview"
                  className="mt-2 h-28 w-full rounded-lg object-cover border border-white/10"
                />
              )}
              <label className="mt-2 inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-emerald-400/40 bg-emerald-500/10 px-3 py-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                <Upload className="h-3.5 w-3.5" />
                <span>{frontFile ? 'Change Front' : 'Upload Front'}</span>
                <input
                  type="file"
                  accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
                  onChange={(e) => validateAndSetFile(e, 'front')}
                  className="hidden"
                />
              </label>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3 dark:border-white/10 dark:bg-white/[0.02]">
              <p className="text-xs font-semibold text-slate-900 dark:text-white">
                Aadhaar Back Image
              </p>
              <p className="text-[11px] text-slate-500">JPG, JPEG, PNG, WebP ≤ 5 MB</p>
              {backPreview && (
                <img
                  src={backPreview}
                  alt="Aadhaar back preview"
                  className="mt-2 h-28 w-full rounded-lg object-cover border border-white/10"
                />
              )}
              <label className="mt-2 inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-emerald-400/40 bg-emerald-500/10 px-3 py-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                <Upload className="h-3.5 w-3.5" />
                <span>{backFile ? 'Change Back' : 'Upload Back'}</span>
                <input
                  type="file"
                  accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
                  onChange={(e) => validateAndSetFile(e, 'back')}
                  className="hidden"
                />
              </label>
            </div>
          </div>

          {/* Privacy Consent Notice */}
          <label className="flex items-start gap-2.5 rounded-xl border border-slate-200 bg-slate-50 p-3 text-[11px] text-slate-600 dark:border-white/10 dark:bg-white/[0.02] dark:text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={consentAccepted}
              onChange={(e) => setConsentAccepted(e.target.checked)}
              className="mt-0.5"
            />
            <span>
              I consent to private storage of my Aadhaar image(s) solely for Cricket Community
              player eligibility verification. Only authorized Verification Admins can access them
              (all access is audit-logged). Raw images are automatically purged upon verification
              or within 30 days, and I may delete them at any time.
            </span>
          </label>

          <PrimaryButton type="submit" size="sm" loading={submitting}>
            Submit Aadhaar for Verification
          </PrimaryButton>
        </form>
      )}

      {status !== 'not_submitted' && (
        <div className="flex justify-end border-t border-slate-200/80 pt-3 dark:border-white/10">
          <PrimaryButton
            type="button"
            size="sm"
            variant="danger"
            loading={deleting}
            onClick={handleDeleteDocs}
            leftIcon={<Trash2 className="h-3.5 w-3.5" />}
          >
            Delete My Aadhaar Documents
          </PrimaryButton>
        </div>
      )}
    </GlassCard>
  );
}

