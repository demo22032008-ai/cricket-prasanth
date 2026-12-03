import { useState } from 'react';
import { httpsCallable } from 'firebase/functions';
import { AlertCircle, BadgeCheck, CheckCircle2, Send } from 'lucide-react';
import { functions } from '@/config/firebase';
import { GlassCard } from '@/components/ui/GlassCard';
import { PrimaryButton } from '@/components/ui/PrimaryButton';
import { VerificationStatusBadge } from '@/components/ui/VerificationStatusBadge';
import { useAuth } from '@/hooks/useAuth';

interface PlayerVerificationCardProps {
  completionPercent: number;
}

export function PlayerVerificationCard({ completionPercent }: PlayerVerificationCardProps) {
  const { profile } = useAuth();
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const status = profile?.verificationStatus ?? 'not_verified';
  const canSubmit =
    status === 'not_verified' || status === 'not_requested' || status === 'rejected';

  const handleSubmit = async () => {
    setError(null);
    setSuccess(null);

    if (completionPercent < 50) {
      setError('Please complete your basic profile details before requesting verification.');
      return;
    }

    if (!functions) {
      setError('Firebase Functions is not configured.');
      return;
    }

    setSubmitting(true);
    try {
      const fn = httpsCallable(functions, 'submitPlayerVerification');
      await fn();
      setSuccess('Verification request submitted! A Community Admin will review your profile.');
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to submit verification request.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <GlassCard className="p-5 sm:p-6" glow="blue">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/80 pb-4 dark:border-white/10">
        <div className="flex items-center gap-2.5">
          <BadgeCheck className="h-5 w-5 text-emerald-500" />
          <div>
            <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
              Community Player Verification
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Only Community Admin can approve or change your verification status.
            </p>
          </div>
        </div>
        <VerificationStatusBadge status={status} />
      </div>

      {profile?.verificationNote && status === 'rejected' && (
        <div className="mt-4 rounded-xl border border-rose-400/30 bg-rose-500/10 p-3 text-xs text-rose-700 dark:text-rose-200">
          Reviewer note: {profile.verificationNote}
        </div>
      )}

      {error && (
        <div className="mt-4 flex items-center gap-2 rounded-xl border border-rose-400/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-700 dark:text-rose-200">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {success && (
        <div className="mt-4 flex items-center gap-2 rounded-xl border border-emerald-400/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-700 dark:text-emerald-200">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{success}</span>
        </div>
      )}

      {canSubmit && (
        <div className="mt-4">
          <PrimaryButton
            type="button"
            size="sm"
            loading={submitting}
            onClick={handleSubmit}
            leftIcon={<Send className="h-3.5 w-3.5" />}
          >
            {status === 'rejected' ? 'Resubmit for Verification' : 'Request Verification'}
          </PrimaryButton>
        </div>
      )}
    </GlassCard>
  );
}
