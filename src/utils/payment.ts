import { getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import { storage } from '@/config/firebase';
import type { PaymentStatus } from '@/types';

export const ALLOWED_SCREENSHOT_TYPES = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
export const MAX_SCREENSHOT_BYTES = 5 * 1024 * 1024;

export function normalizeTransactionId(raw: string): string {
  return raw.trim().replace(/\s+/g, '').toUpperCase();
}

export function isPaymentApproved(status?: string | null): boolean {
  return status === 'approved' || status === 'paid';
}

export const paymentStatusMeta: Record<
  PaymentStatus,
  { label: string; badgeClass: string }
> = {
  not_paid: {
    label: 'Not Paid',
    badgeClass:
      'border-slate-300 bg-slate-100 text-slate-700 dark:border-white/15 dark:bg-white/5 dark:text-slate-300',
  },
  submitted: {
    label: 'Submitted',
    badgeClass:
      'border-amber-300 bg-amber-50 text-amber-700 dark:border-amber-400/35 dark:bg-amber-500/15 dark:text-amber-300',
  },
  under_review: {
    label: 'Under Review',
    badgeClass:
      'border-blue-300 bg-blue-50 text-blue-700 dark:border-blue-400/35 dark:bg-blue-500/15 dark:text-blue-300',
  },
  approved: {
    label: 'Approved',
    badgeClass:
      'border-emerald-400/50 bg-emerald-500/15 text-emerald-700 dark:border-emerald-400/45 dark:bg-emerald-500/20 dark:text-emerald-300',
  },
  rejected: {
    label: 'Rejected',
    badgeClass:
      'border-rose-300 bg-rose-50 text-rose-700 dark:border-rose-400/35 dark:bg-rose-500/15 dark:text-rose-300',
  },
  resubmission_required: {
    label: 'Resubmission Required',
    badgeClass:
      'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-400/40 dark:bg-amber-500/15 dark:text-amber-200',
  },
};

export function getPaymentStatusDisplay(status?: string | null): {
  label: string;
  badgeClass: string;
} {
  if (status === 'paid') return paymentStatusMeta.approved;
  if (status === 'unpaid') return paymentStatusMeta.not_paid;
  if (status && status in paymentStatusMeta) {
    return paymentStatusMeta[status as PaymentStatus];
  }
  return paymentStatusMeta.not_paid;
}

export function isApplicationApproved(status?: string | null): boolean {
  return String(status ?? '').toLowerCase() === 'approved';
}

export function isApplicationActive(status?: string | null): boolean {
  const s = String(status ?? '').toLowerCase().replace(/\s+/g, '_');
  return [
    'submitted',
    'payment_pending',
    'payment_under_review',
    'payment_verified',
    'roster_under_review',
    'under_review',
    'approved',
  ].includes(s);
}

export function canResubmitApplication(status?: string | null): boolean {
  if (!status) return true;
  const s = String(status).toLowerCase().replace(/\s+/g, '_');
  return s === 'draft' || s === 'rejected' || s === 'resubmission_required' || s === 'withdrawn';
}

export function getApplicationStatusDisplay(status?: string | null): {
  label: string;
  badgeClass: string;
} {
  const s = String(status ?? 'draft').toLowerCase().replace(/\s+/g, '_');
  switch (s) {
    case 'approved':
      return {
        label: 'Approved',
        badgeClass:
          'border-emerald-400/50 bg-emerald-500/15 text-emerald-700 dark:border-emerald-400/45 dark:bg-emerald-500/20 dark:text-emerald-300',
      };
    case 'payment_verified':
      return {
        label: 'Payment Verified',
        badgeClass:
          'border-teal-400/45 bg-teal-500/15 text-teal-700 dark:border-teal-400/40 dark:bg-teal-500/20 dark:text-teal-300',
      };
    case 'roster_under_review':
    case 'under_review':
      return {
        label: s === 'roster_under_review' ? 'Roster Under Review' : 'Under Review',
        badgeClass:
          'border-blue-300 bg-blue-50 text-blue-700 dark:border-blue-400/35 dark:bg-blue-500/15 dark:text-blue-300',
      };
    case 'payment_under_review':
      return {
        label: 'Payment Under Review',
        badgeClass:
          'border-blue-300 bg-blue-50 text-blue-700 dark:border-blue-400/35 dark:bg-blue-500/15 dark:text-blue-300',
      };
    case 'payment_pending':
      return {
        label: 'Payment Pending',
        badgeClass:
          'border-amber-300 bg-amber-50 text-amber-700 dark:border-amber-400/35 dark:bg-amber-500/15 dark:text-amber-300',
      };
    case 'resubmission_required':
      return {
        label: 'Resubmission Required',
        badgeClass:
          'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-400/40 dark:bg-amber-500/15 dark:text-amber-200',
      };
    case 'rejected':
    case 'disqualified':
      return {
        label: s === 'disqualified' ? 'Disqualified' : 'Rejected',
        badgeClass:
          'border-rose-300 bg-rose-50 text-rose-700 dark:border-rose-400/35 dark:bg-rose-500/15 dark:text-rose-300',
      };
    case 'withdrawn':
      return {
        label: 'Withdrawn',
        badgeClass:
          'border-slate-300 bg-slate-100 text-slate-700 dark:border-white/15 dark:bg-white/5 dark:text-slate-300',
      };
    case 'submitted':
      return {
        label: 'Submitted',
        badgeClass:
          'border-blue-400/35 bg-blue-500/10 text-blue-700 dark:text-blue-300',
      };
    default:
      return {
        label: 'Draft',
        badgeClass:
          'border-slate-300 bg-slate-100 text-slate-700 dark:border-white/15 dark:bg-white/5 dark:text-slate-300',
      };
  }
}

export function generateRegistrationReferenceId(tournamentId: string, teamId: string): string {
  const tPart = tournamentId.replace(/[^A-Z0-9]/gi, '').slice(-5).toUpperCase() || 'TOUR';
  const teamPart = teamId.replace(/[^A-Z0-9]/gi, '').slice(-4).toUpperCase() || 'TEAM';
  const suffix = Math.random().toString(36).substring(2, 6).toUpperCase();
  return `REG-${tPart}-${teamPart}-${suffix}`;
}

async function compressScreenshotToDataUrl(
  file: File,
  maxDim = 820,
  quality = 0.62
): Promise<string> {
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
      reject(new Error('Failed to read payment screenshot'));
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

export async function uploadRestrictedPaymentScreenshot(
  file: File,
  storagePath: string
): Promise<{ screenshotStoragePath: string | null; screenshotDataUrl: string | null }> {
  if (!ALLOWED_SCREENSHOT_TYPES.includes(file.type)) {
    throw new Error('Only JPG, JPEG, PNG, and WebP payment screenshots are allowed.');
  }
  if (file.size > MAX_SCREENSHOT_BYTES) {
    throw new Error('Payment screenshot must be 5 MB or less.');
  }

  if (storage) {
    try {
      storage.maxUploadRetryTime = 3500;
      await withTimeout(
        uploadBytes(ref(storage, storagePath), file, { contentType: file.type }),
        4000,
        'Storage upload'
      );
      return { screenshotStoragePath: storagePath, screenshotDataUrl: null };
    } catch {
      // Fall back to compressed private Firestore payload when Firebase Storage is unavailable
    }
  }

  const dataUrl = await compressScreenshotToDataUrl(file);
  return { screenshotStoragePath: null, screenshotDataUrl: dataUrl };
}

export async function resolvePaymentScreenshotUrl(
  screenshotStoragePath?: string | null,
  screenshotDataUrl?: string | null
): Promise<string | null> {
  if (screenshotDataUrl) return screenshotDataUrl;
  if (storage && screenshotStoragePath) {
    return getDownloadURL(ref(storage, screenshotStoragePath)).catch(() => null);
  }
  return null;
}

