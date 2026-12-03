import { useState } from 'react';
import { httpsCallable } from 'firebase/functions';
import { doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { AlertCircle, BadgeCheck, Calendar, CheckCircle2, Send } from 'lucide-react';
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
  const [consentChecked, setConsentChecked] = useState(
    Boolean(profile?.verificationConsentAccepted)
  );
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const status = profile?.verificationStatus ?? 'not_verified';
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
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/80 pb-4 dark:border-white/10">
        <div className="flex items-center gap-2.5">
          <BadgeCheck className="h-5 w-5 text-emerald-500" />
          <div>
            <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
              Identity Verification
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Only Normal Admin or Pro Admin can approve your Verified badge.
            </p>
          </div>
        </div>
        <VerificationStatusBadge status={status} />
      </div>

      {/* Verification Metadata: Submission Date & Result */}
      <div className="grid gap-3 text-xs sm:grid-cols-2">
        <div className="rounded-xl border border-slate-200/80 bg-slate-50/80 p-3 dark:border-white/10 dark:bg-white/[0.02]">
          <p className="flex items-center gap-1.5 font-medium text-slate-500 dark:text-slate-400">
            <Calendar className="h-3.5 w-3.5 text-emerald-500" />
            Submission Date
          </p>
          <p className="mt-1 font-semibold text-slate-900 dark:text-white">
            {profile?.verificationSubmittedAt
              ? new Date(profile.verificationSubmittedAt).toLocaleString()
              : 'Not submitted yet'}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200/80 bg-slate-50/80 p-3 dark:border-white/10 dark:bg-white/[0.02]">
          <p className="font-medium text-slate-500 dark:text-slate-400">Verification Result</p>
          <p className="mt-1 font-semibold text-slate-900 dark:text-white">
            {status === 'verified'
              ? 'Approved by Admin'
              : status === 'pending'
                ? 'Submitted for Review'
                : status === 'rejected'
                  ? 'Request Not Approved'
                  : status === 'resubmission_required'
                    ? 'More Information Required'
                    : 'Incomplete Profile'}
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
    </GlassCard>
  );
}
