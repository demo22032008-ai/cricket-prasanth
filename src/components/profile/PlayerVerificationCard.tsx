import { useState } from 'react';
import { httpsCallable } from 'firebase/functions';
import { doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import {
  AlertCircle,
  BadgeCheck,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Send,
} from 'lucide-react';
import { db, functions } from '@/config/firebase';
import { GlassCard } from '@/components/ui/GlassCard';
import { PrimaryButton } from '@/components/ui/PrimaryButton';
import { VerificationStatusBadge } from '@/components/ui/VerificationStatusBadge';
import { useAuth } from '@/hooks/useAuth';

interface PlayerVerificationCardProps {
  completionPercent: number;
}

export function PlayerVerificationCard({ completionPercent }: PlayerVerificationCardProps) {
  const { user, profile } = useAuth();
  const status = profile?.verificationStatus ?? 'not_verified';
  const isVerified = status === 'verified';
  const [expanded, setExpanded] = useState(!isVerified);
  const [consentChecked, setConsentChecked] = useState(
    Boolean(profile?.verificationConsentAccepted)
  );
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const canSubmit =
    status === 'not_verified' ||
    status === 'not_requested' ||
    status === 'rejected' ||
    status === 'resubmission_required';

  const handleSubmit = async () => {
    setError(null);
    setSuccess(null);

    if (completionPercent < 50) {
      setError('Please complete your basic profile details before requesting verification.');
      return;
    }

    if (!consentChecked) {
      setError('Please confirm consent before submitting your verification request.');
      return;
    }

    if (!user || !db) {
      setError('Authentication or Firestore is not configured.');
      return;
    }

    setSubmitting(true);
    try {
      const submittedAt = new Date().toISOString();

      if (functions) {
        try {
          const fn = httpsCallable(functions, 'submitPlayerVerification');
          await fn({ consentAccepted: true, submittedAt });
          await updateDoc(doc(db, 'users', user.uid), {
            verificationConsentAccepted: true,
            verificationSubmittedAt: submittedAt,
            updatedAt: serverTimestamp(),
          });
          setSuccess('Verification request submitted! A Normal Admin will review your profile.');
          return;
        } catch {
          // Fall back to direct Firestore update when Cloud Functions are not deployed
        }
      }

      await updateDoc(doc(db, 'users', user.uid), {
        verificationStatus: 'pending',
        verificationConsentAccepted: true,
        verificationSubmittedAt: submittedAt,
        updatedAt: serverTimestamp(),
      });

      if (profile?.playerId) {
        await updateDoc(doc(db, 'publicPlayers', profile.playerId), {
          verificationStatus: 'pending',
          updatedAt: serverTimestamp(),
        });
      }

      setSuccess('Verification request submitted! A Normal Admin will review your profile.');
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to submit verification request.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <GlassCard className="p-5 sm:p-6 space-y-4" glow="blue">
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        className="flex w-full flex-wrap items-center justify-between gap-3 text-left cursor-pointer"
      >
        <div className="flex items-center gap-2.5">
          <BadgeCheck className="h-5 w-5 text-emerald-500 shrink-0" />
          <div>
            <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
              Verification Details
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {isVerified
                ? 'Identity check approved by Cricket Community Admin'
                : 'Submit your player profile for Admin verification review'}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <VerificationStatusBadge status={status} />
          <span className="rounded-lg border border-slate-200 bg-slate-50 p-1.5 text-slate-500 dark:border-white/10 dark:bg-white/5 dark:text-slate-400">
            {expanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
          </span>
        </div>
      </button>

      {expanded && (
        <div className="space-y-4 border-t border-slate-200/80 pt-4 dark:border-white/10">
          {/* Verification Metadata: Status, Verification Date, Result & Review Status */}
          <div className="grid gap-3 text-xs sm:grid-cols-3">
            {profile?.verificationSubmittedAt && (
              <div className="rounded-xl border border-slate-200/80 bg-slate-50/80 p-3 dark:border-white/10 dark:bg-white/[0.02]">
                <p className="flex items-center gap-1.5 font-medium text-slate-500 dark:text-slate-400">
                  <Calendar className="h-3.5 w-3.5 text-emerald-500" />
                  Verification Date
                </p>
                <p className="mt-1 font-semibold text-slate-900 dark:text-white">
                  {new Date(profile.verificationSubmittedAt).toLocaleDateString('en-GB', {
                    day: '2-digit',
                    month: 'short',
                    year: 'numeric',
                  })}
                </p>
              </div>
            )}
            <div className="rounded-xl border border-slate-200/80 bg-slate-50/80 p-3 dark:border-white/10 dark:bg-white/[0.02]">
              <p className="font-medium text-slate-500 dark:text-slate-400">Verification Result</p>
              <p className="mt-1 font-semibold text-slate-900 dark:text-white">
                {status === 'verified'
                  ? 'Verified'
                  : status === 'pending'
                    ? 'Submitted for Review'
                    : status === 'rejected'
                      ? 'Not Approved'
                      : status === 'resubmission_required'
                        ? 'Action Required'
                        : 'Incomplete'}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200/80 bg-slate-50/80 p-3 dark:border-white/10 dark:bg-white/[0.02]">
              <p className="font-medium text-slate-500 dark:text-slate-400">
                Admin Review Status
              </p>
              <p className="mt-1 font-semibold text-slate-900 dark:text-white">
                {status === 'verified'
                  ? 'Approved by Admin'
                  : status === 'pending'
                    ? 'Pending Admin Review'
                    : status === 'rejected'
                      ? 'Rejected by Admin'
                      : status === 'resubmission_required'
                        ? 'Resubmission Required'
                        : 'Awaiting Submission'}
              </p>
            </div>
          </div>

          {profile?.verificationNote &&
            (status === 'rejected' || status === 'resubmission_required') && (
              <div className="rounded-xl border border-rose-400/30 bg-rose-500/10 p-3 text-xs text-rose-700 dark:text-rose-200">
                <span className="font-semibold">Admin Reason: </span>
                {profile.verificationNote}
              </div>
            )}

          {error && (
            <div className="flex items-center gap-2 rounded-xl border border-rose-400/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-700 dark:text-rose-200">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {success && (
            <div className="flex items-center gap-2 rounded-xl border border-emerald-400/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-700 dark:text-emerald-200">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{success}</span>
            </div>
          )}

          {canSubmit && (
            <div className="space-y-3">
              <label className="flex items-start gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={consentChecked}
                  onChange={(e) => setConsentChecked(e.target.checked)}
                  className="mt-0.5 rounded border-slate-300 text-emerald-600"
                />
                <span>
                  I confirm that my profile details are accurate and consent to Normal Admin reviewing
                  my verification request.
                </span>
              </label>
              <PrimaryButton
                type="button"
                size="sm"
                loading={submitting}
                onClick={handleSubmit}
                leftIcon={<Send className="h-3.5 w-3.5" />}
              >
                {status === 'rejected' || status === 'resubmission_required'
                  ? 'Resubmit for Verification'
                  : 'Submit Verification Request'}
              </PrimaryButton>
            </div>
          )}
        </div>
      )}
    </GlassCard>
  );
}
