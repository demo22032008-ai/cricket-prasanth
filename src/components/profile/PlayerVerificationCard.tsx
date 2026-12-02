import { useEffect, useState, type FormEvent } from 'react';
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
  CheckCircle2,
  History,
  Send,
} from 'lucide-react';
import { db, functions } from '@/config/firebase';
import { GlassCard } from '@/components/ui/GlassCard';
import { PrimaryButton } from '@/components/ui/PrimaryButton';
import { VerificationStatusBadge } from '@/components/ui/VerificationStatusBadge';
import { useAuth } from '@/hooks/useAuth';
import type { VerificationRequest } from '@/types';

interface PlayerVerificationCardProps {
  completionPercent: number;
}

export function PlayerVerificationCard({ completionPercent }: PlayerVerificationCardProps) {
  const { user, profile } = useAuth();
  const [latestRequest, setLatestRequest] = useState<VerificationRequest | null>(null);
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const status = profile?.verificationStatus ?? 'not_requested';
  const canSubmit =
    status === 'not_requested' ||
    status === 'rejected' ||
    status === 'resubmission_required';

  useEffect(() => {
    if (!db || !user) return;

    const q = query(
      collection(db, 'verificationRequests'),
      where('uid', '==', user.uid),
      orderBy('submittedAt', 'desc'),
      limit(1)
    );

    const unsubscribe = onSnapshot(
      q,
      (snap) => {
        if (snap.empty) {
          setLatestRequest(null);
          return;
        }
        const docSnap = snap.docs[0];
        setLatestRequest({
          id: docSnap.id,
          ...(docSnap.data() as Omit<VerificationRequest, 'id'>),
        });
      },
      () => {
        // Ignore if index is pending
      }
    );

    return () => unsubscribe();
  }, [user]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    if (completionPercent < 100) {
      setError(
        'Please complete and save 100% of your player profile (photo, DOB, phone, hometown, roles, batting & bowling styles) before requesting verification.'
      );
      return;
    }

    if (!functions) {
      setError('Firebase Functions is not configured.');
      return;
    }

    setSubmitting(true);
    try {
      const fn = httpsCallable(functions, 'submitVerificationRequest');
      await fn({ notes: notes.trim() });
      setNotes('');
      setSuccess('Verification request submitted! A Verification Admin will review your profile.');
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to submit verification request.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <GlassCard className="p-6" glow="blue">
      <div className="flex flex-col justify-between gap-3 border-b border-white/10 pb-4 sm:flex-row sm:items-center">
        <div className="flex items-center gap-2.5">
          <BadgeCheck className="h-5 w-5 text-emerald-400" />
          <div>
            <h2 className="font-display text-lg font-bold text-white">
              Player Verification
            </h2>
            <p className="text-xs text-slate-400">
              Verified players earn the official badge and become eligible for team registration.
            </p>
          </div>
        </div>

        <VerificationStatusBadge status={status} />
      </div>

      {latestRequest?.rejectionReason &&
        (status === 'rejected' || status === 'resubmission_required') && (
          <div className="mt-4 rounded-xl border border-amber-400/30 bg-amber-500/10 p-3.5 text-xs text-amber-200">
            <p className="font-semibold text-amber-300">Reviewer Feedback:</p>
            <p className="mt-1">{latestRequest.rejectionReason}</p>
          </div>
        )}

      {status === 'verified' && (
        <div className="mt-4 flex items-center gap-2.5 rounded-xl border border-emerald-400/30 bg-emerald-500/10 p-3.5 text-xs font-medium text-emerald-200">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
          <span>
            Your player profile is officially verified and eligible for tournament team
            registration.
          </span>
        </div>
      )}

      {(status === 'pending' || status === 'under_review') && (
        <div className="mt-4 rounded-xl border border-blue-400/25 bg-blue-500/10 p-3.5 text-xs text-blue-200">
          Your verification request is currently{' '}
          <span className="font-semibold capitalize">{status.replace('_', ' ')}</span>. You will
          receive a notification as soon as an admin completes the review.
        </div>
      )}

      {error && (
        <div className="mt-4 flex items-start gap-2 rounded-xl border border-rose-400/30 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
          <span>{error}</span>
        </div>
      )}

      {success && (
        <div className="mt-4 flex items-start gap-2 rounded-xl border border-emerald-400/30 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-200">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
          <span>{success}</span>
        </div>
      )}

      {canSubmit && (
        <form onSubmit={handleSubmit} className="mt-4 space-y-3">
          {completionPercent < 100 && (
            <p className="text-xs text-amber-300">
              Complete &amp; save 100% of your profile above to unlock verification submission (
              {completionPercent}% complete).
            </p>
          )}

          <div>
            <label htmlFor="verify-notes" className="mb-1.5 block text-xs font-medium text-slate-300">
              Optional Note for Reviewer (Club / League Context)
            </label>
            <textarea
              id="verify-notes"
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g., Playing for South Zone Club League 2026"
              className="w-full rounded-xl border border-white/10 bg-white/5 px-3.5 py-2 text-sm text-white placeholder:text-slate-500 focus:border-emerald-400/50 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
            />
          </div>

          <PrimaryButton
            type="submit"
            size="sm"
            loading={submitting}
            disabled={completionPercent < 100}
            leftIcon={<Send className="h-3.5 w-3.5" />}
          >
            {status === 'rejected' || status === 'resubmission_required'
              ? 'Resubmit for Verification'
              : 'Request Player Verification'}
          </PrimaryButton>
        </form>
      )}

      {latestRequest?.history && latestRequest.history.length > 0 && (
        <div className="mt-5 border-t border-white/10 pt-4">
          <p className="flex items-center gap-1.5 text-xs font-semibold text-slate-300">
            <History className="h-3.5 w-3.5 text-teal-400" />
            Verification History
          </p>
          <div className="mt-2.5 space-y-2">
            {latestRequest.history.map((item, idx) => (
              <div
                key={`${item.timestamp}-${idx}`}
                className="flex flex-col justify-between gap-1 rounded-lg border border-white/10 bg-white/[0.02] px-3 py-2 text-[11px] sm:flex-row sm:items-center"
              >
                <div>
                  <span className="font-semibold capitalize text-emerald-300">
                    {item.status.replace('_', ' ')}
                  </span>
                  {item.note && <span className="ml-2 text-slate-300">— {item.note}</span>}
                </div>
                <span className="text-slate-500">
                  {new Date(item.timestamp).toLocaleString()}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </GlassCard>
  );
}

