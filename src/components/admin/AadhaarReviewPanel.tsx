import { useCallback, useEffect, useState } from 'react';
import { httpsCallable } from 'firebase/functions';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  serverTimestamp,
  updateDoc,
} from 'firebase/firestore';
import { getDownloadURL, ref } from 'firebase/storage';
import {
  AlertCircle,
  BadgeCheck,
  Eye,
  EyeOff,
  Lock,
  RefreshCw,
  ShieldAlert,
  X,
} from 'lucide-react';
import { db, functions, storage } from '@/config/firebase';
import { GlassCard } from '@/components/ui/GlassCard';
import { PrimaryButton } from '@/components/ui/PrimaryButton';
import { LoadingSpinner } from '@/components/ui/LoadingSpinner';
import type { AadhaarVerificationStatus } from '@/types';

interface AadhaarListItem {
  uid: string;
  playerId: string;
  displayName: string;
  maskedAadhaar: string;
  aadhaarLast4: string;
  verificationMode: 'masked_last4' | 'full';
  status: AadhaarVerificationStatus;
  privateRejectionReason?: string;
  submittedAt?: string | null;
}

interface AadhaarDetail extends AadhaarListItem {
  aadhaarNumber: string;
  frontSignedUrl: string | null;
  backSignedUrl: string | null;
}

export function AadhaarReviewPanel() {
  const [items, setItems] = useState<AadhaarListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [detail, setDetail] = useState<AadhaarDetail | null>(null);
  const [loadingDetailUid, setLoadingDetailUid] = useState<string | null>(null);
  const [revealFull, setRevealFull] = useState(false);
  const [privateReason, setPrivateReason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [banner, setBanner] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadList = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      if (functions) {
        try {
          const fn = httpsCallable<undefined, { items: AadhaarListItem[] }>(
            functions,
            'listAadhaarVerifications'
          );
          const res = await fn();
          setItems(res.data.items);
          return;
        } catch {
          // Fall back to direct Firestore query when Cloud Functions are not deployed
        }
      }

      if (!db) {
        setItems([]);
        return;
      }

      const snap = await getDocs(collection(db, 'privateAadhaarVerifications'));
      const list: AadhaarListItem[] = snap.docs.map((d) => {
        const data = d.data() as Record<string, unknown>;
        return {
          uid: String(data.uid ?? d.id),
          playerId: String(data.playerId ?? ''),
          displayName: String(data.displayName ?? 'Player'),
          maskedAadhaar: String(data.maskedAadhaar ?? `XXXX-XXXX-${String(data.aadhaarLast4 ?? '')}`),
          aadhaarLast4: String(data.aadhaarLast4 ?? ''),
          verificationMode: data.verificationMode === 'full' ? 'full' : 'masked_last4',
          status: (data.status as AadhaarVerificationStatus) ?? 'pending',
          privateRejectionReason:
            typeof data.privateRejectionReason === 'string' ? data.privateRejectionReason : undefined,
          submittedAt: typeof data.submittedAt === 'string' ? data.submittedAt : null,
        };
      });
      setItems(list);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      setError(
        msg.toLowerCase().includes('permission')
          ? 'Missing Firestore permissions for Aadhaar queue. Run "firebase deploy --only firestore:rules" and refresh.'
          : msg || 'Unable to load private Aadhaar verification queue.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadList();
  }, [loadList]);

  const handleInspect = async (targetUid: string) => {
    setLoadingDetailUid(targetUid);
    setError(null);
    setRevealFull(false);
    try {
      if (functions) {
        try {
          const fn = httpsCallable<{ targetUid: string }, AadhaarDetail>(
            functions,
            'getAadhaarVerificationDetail'
          );
          const res = await fn({ targetUid });
          setDetail(res.data);
          setPrivateReason(res.data.privateRejectionReason ?? '');
          return;
        } catch {
          // Fall back to direct Firestore/Storage read when Cloud Functions are not deployed
        }
      }

      if (!db) throw new Error('Firestore not configured.');
      const snap = await getDoc(doc(db, 'privateAadhaarVerifications', targetUid));
      if (!snap.exists()) {
        throw new Error('Document not found.');
      }
      const data = snap.data() as Record<string, unknown>;
      let frontUrl: string | null =
        typeof data.frontDataUrl === 'string' ? data.frontDataUrl : null;
      let backUrl: string | null =
        typeof data.backDataUrl === 'string' ? data.backDataUrl : null;

      if (!frontUrl && storage && typeof data.frontStoragePath === 'string') {
        frontUrl = await getDownloadURL(ref(storage, data.frontStoragePath)).catch(() => null);
      }
      if (!backUrl && storage && typeof data.backStoragePath === 'string') {
        backUrl = await getDownloadURL(ref(storage, data.backStoragePath)).catch(() => null);
      }

      const loaded: AadhaarDetail = {
        uid: String(data.uid ?? targetUid),
        playerId: String(data.playerId ?? ''),
        displayName: String(data.displayName ?? 'Player'),
        maskedAadhaar: String(data.maskedAadhaar ?? `XXXX-XXXX-${String(data.aadhaarLast4 ?? '')}`),
        aadhaarLast4: String(data.aadhaarLast4 ?? ''),
        verificationMode: data.verificationMode === 'full' ? 'full' : 'masked_last4',
        status: (data.status as AadhaarVerificationStatus) ?? 'pending',
        privateRejectionReason:
          typeof data.privateRejectionReason === 'string' ? data.privateRejectionReason : undefined,
        submittedAt: typeof data.submittedAt === 'string' ? data.submittedAt : null,
        aadhaarNumber: String(data.aadhaarNumber ?? data.maskedAadhaar ?? ''),
        frontSignedUrl: frontUrl,
        backSignedUrl: backUrl,
      };
      setDetail(loaded);
      setPrivateReason(loaded.privateRejectionReason ?? '');
    } catch {
      setError('Unable to load private Aadhaar documents.');
    } finally {
      setLoadingDetailUid(null);
    }
  };

  const handleDecision = async (
    decision: 'under_review' | 'verified' | 'rejected' | 'resubmission_required'
  ) => {
    if (!detail) return;
    if (
      (decision === 'rejected' || decision === 'resubmission_required') &&
      privateReason.trim().length < 5
    ) {
      setError('A private reason (min 5 characters) is required.');
      return;
    }

    setSubmitting(true);
    setError(null);
    setBanner(null);

    try {
      if (functions) {
        try {
          const fn = httpsCallable(functions, 'reviewAadhaarVerification');
          await fn({
            targetUid: detail.uid,
            decision,
            privateReason: privateReason.trim(),
          });
          setDetail(null);
          setBanner(`Aadhaar status updated to ${decision.replace('_', ' ')}.`);
          await loadList();
          return;
        } catch {
          // Fall back to direct Firestore update when Cloud Functions are not deployed
        }
      }

      if (!db) throw new Error('Firestore not configured.');
      const trimmedReason = privateReason.trim();
      await updateDoc(doc(db, 'privateAadhaarVerifications', detail.uid), {
        status: decision,
        privateRejectionReason: trimmedReason,
        updatedAt: serverTimestamp(),
      });
      await updateDoc(doc(db, 'users', detail.uid), {
        aadhaarStatus: decision,
        aadhaarPrivateNote: trimmedReason,
        ...(decision === 'verified'
          ? { verificationStatus: 'verified', verificationNote: '' }
          : decision === 'rejected' || decision === 'resubmission_required'
            ? { verificationStatus: decision, verificationNote: trimmedReason }
            : {}),
        updatedAt: serverTimestamp(),
      });

      if (
        detail.playerId &&
        (decision === 'verified' ||
          decision === 'rejected' ||
          decision === 'resubmission_required')
      ) {
        await updateDoc(doc(db, 'publicPlayers', detail.playerId), {
          verificationStatus: decision,
          updatedAt: serverTimestamp(),
        }).catch(() => {});
      }

      setDetail(null);
      setBanner(`Aadhaar status updated to ${decision.replace('_', ' ')}.`);
      await loadList();
    } catch {
      setError('Failed to submit Aadhaar verification decision.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <GlassCard className="p-6 space-y-4" glow="blue">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/80 pb-4 dark:border-white/10">
        <div className="flex items-center gap-2.5">
          <Lock className="h-5 w-5 text-emerald-500" />
          <div>
            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
              Private Aadhaar Verification Queue
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Numbers are masked in the list. Opening a review logs access in auditLogs.
            </p>
          </div>
        </div>
        <PrimaryButton
          size="sm"
          variant="secondary"
          onClick={loadList}
          loading={loading}
          leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
        >
          Refresh
        </PrimaryButton>
      </div>

      {banner && (
        <div className="rounded-xl border border-emerald-400/35 bg-emerald-500/10 px-4 py-2.5 text-xs font-medium text-emerald-700 dark:text-emerald-300">
          {banner}
        </div>
      )}

      {error && (
        <div className="flex items-center gap-2 rounded-xl border border-rose-400/35 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-700 dark:text-rose-200">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {loading ? (
        <div className="py-10">
          <LoadingSpinner label="Loading Aadhaar verification queue..." />
        </div>
      ) : items.length === 0 ? (
        <p className="py-8 text-center text-sm text-slate-500 dark:text-slate-400">
          No Aadhaar verification requests submitted yet.
        </p>
      ) : (
        <div className="space-y-3">
          {items.map((item) => (
            <div
              key={item.uid}
              className="flex flex-col justify-between gap-3 rounded-2xl border border-slate-200/80 bg-slate-50/80 p-4 dark:border-white/10 dark:bg-white/[0.03] sm:flex-row sm:items-center"
            >
              <div>
                <p className="text-sm font-bold text-slate-900 dark:text-white">
                  {item.displayName}{' '}
                  <span className="font-mono text-xs text-emerald-600 dark:text-emerald-400">
                    ({item.playerId})
                  </span>
                </p>
                <p className="mt-0.5 font-mono text-xs text-slate-500 dark:text-slate-400">
                  Aadhaar: {item.maskedAadhaar} • Mode: {item.verificationMode}
                </p>
              </div>

              <div className="flex items-center gap-2">
                <span className="rounded-full border border-slate-300 bg-white px-3 py-1 text-xs font-semibold capitalize text-slate-700 dark:border-white/15 dark:bg-white/5 dark:text-slate-200">
                  {item.status.replace('_', ' ')}
                </span>
                <PrimaryButton
                  size="sm"
                  variant="secondary"
                  loading={loadingDetailUid === item.uid}
                  onClick={() => handleInspect(item.uid)}
                  leftIcon={<Eye className="h-3.5 w-3.5" />}
                >
                  Review
                </PrimaryButton>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Secure Review Modal */}
      {detail && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            onClick={() => setDetail(null)}
            className="fixed inset-0 bg-black/75 backdrop-blur-sm"
          />
          <div className="relative z-10 max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-white/15 dark:bg-[#07101f]">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-white/10">
              <div className="flex items-center gap-2">
                <ShieldAlert className="h-5 w-5 text-emerald-500" />
                <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                  Secure Aadhaar Review — {detail.displayName}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setDetail(null)}
                className="rounded-lg p-1 text-slate-400 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs dark:border-white/10 dark:bg-white/[0.03]">
              <span>
                Aadhaar Number:{' '}
                <strong className="font-mono text-sm text-slate-900 dark:text-white">
                  {revealFull ? detail.aadhaarNumber : detail.maskedAadhaar}
                </strong>
              </span>
              {detail.verificationMode === 'full' && (
                <button
                  type="button"
                  onClick={() => setRevealFull((p) => !p)}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-600 dark:text-emerald-400 cursor-pointer"
                >
                  {revealFull ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                  {revealFull ? 'Mask' : 'Reveal Full'}
                </button>
              )}
            </div>

            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <div className="rounded-xl border border-slate-200 p-2 dark:border-white/10">
                <p className="mb-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Front Document (5-min Signed URL)
                </p>
                {detail.frontSignedUrl ? (
                  <img
                    src={detail.frontSignedUrl}
                    alt="Aadhaar front"
                    className="h-44 w-full rounded-lg object-contain bg-black/20"
                  />
                ) : (
                  <p className="py-12 text-center text-xs text-slate-400">
                    Document purged or unavailable
                  </p>
                )}
              </div>

              <div className="rounded-xl border border-slate-200 p-2 dark:border-white/10">
                <p className="mb-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Back Document (5-min Signed URL)
                </p>
                {detail.backSignedUrl ? (
                  <img
                    src={detail.backSignedUrl}
                    alt="Aadhaar back"
                    className="h-44 w-full rounded-lg object-contain bg-black/20"
                  />
                ) : (
                  <p className="py-12 text-center text-xs text-slate-400">
                    Document purged or unavailable
                  </p>
                )}
              </div>
            </div>

            <textarea
              rows={2}
              value={privateReason}
              onChange={(e) => setPrivateReason(e.target.value)}
              placeholder="Private rejection or resubmission reason (visible only to player & verifier)..."
              className="mt-4 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs dark:border-white/10 dark:bg-white/5"
            />

            <div className="mt-4 flex flex-wrap justify-end gap-2">
              <PrimaryButton
                size="sm"
                variant="secondary"
                loading={submitting}
                onClick={() => handleDecision('under_review')}
              >
                Under Review
              </PrimaryButton>
              <PrimaryButton
                size="sm"
                variant="secondary"
                loading={submitting}
                onClick={() => handleDecision('resubmission_required')}
              >
                Request Resubmission
              </PrimaryButton>
              <PrimaryButton
                size="sm"
                variant="danger"
                loading={submitting}
                onClick={() => handleDecision('rejected')}
              >
                Reject
              </PrimaryButton>
              <PrimaryButton
                size="sm"
                loading={submitting}
                onClick={() => handleDecision('verified')}
                leftIcon={<BadgeCheck className="h-3.5 w-3.5" />}
              >
                Approve &amp; Purge Raw Files
              </PrimaryButton>
            </div>
          </div>
        </div>
      )}
    </GlassCard>
  );
}
