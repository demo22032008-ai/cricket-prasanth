import { useEffect, useState, type FormEvent } from 'react';
import { doc, onSnapshot, serverTimestamp, setDoc } from 'firebase/firestore';
import { AlertCircle, CheckCircle2, Clock, Lock, Shield, Users } from 'lucide-react';
import { db } from '@/config/firebase';
import { GlassCard } from '@/components/ui/GlassCard';
import { PrimaryButton } from '@/components/ui/PrimaryButton';
import { useAuth } from '@/hooks/useAuth';
import type { TeamLeaderRequest } from '@/types';

const gameCategories = ['Cricket', 'Leather Ball Cricket', 'Tennis Ball Cricket', 'Box Cricket'];

export function TeamLeaderRequestCard() {
  const { user, profile, isTeamLeader, isAdmin } = useAuth();
  const [existingRequest, setExistingRequest] = useState<TeamLeaderRequest | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [proposedTeamName, setProposedTeamName] = useState('');
  const [town, setTown] = useState('');
  const [gameCategory, setGameCategory] = useState('Cricket');
  const [reason, setReason] = useState('');
  const [rulesAccepted, setRulesAccepted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  useEffect(() => {
    if (!db || !user?.uid) return;
    const unsub = onSnapshot(
      doc(db, 'teamLeaderRequests', user.uid),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as TeamLeaderRequest;
          setExistingRequest(data);
          setProposedTeamName((prev) => prev || data.proposedTeamName || '');
          setTown((prev) => prev || data.town || '');
          if (data.gameCategory) setGameCategory(data.gameCategory);
        } else {
          setExistingRequest(null);
        }
      },
      () => {}
    );
    return () => unsub();
  }, [user?.uid]);

  if (isTeamLeader || isAdmin) {
    return null;
  }

  const isVerified = profile?.verificationStatus === 'verified';
  const isPending = existingRequest?.status === 'pending';
  const canApplyOrResubmit =
    !existingRequest ||
    existingRequest.status === 'rejected' ||
    existingRequest.status === 'resubmission_required';

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!user || !profile || !db) return;
    if (!isVerified) {
      setError('Your profile must be Verified by an Admin before requesting Team Leader role.');
      return;
    }
    if (isPending) {
      setError('You already have a pending Team Leader request.');
      return;
    }
    if (!rulesAccepted) {
      setError('Please accept the team rules and Team Leader responsibilities.');
      return;
    }

    setSubmitting(true);
    setError(null);
    setSuccess(null);
    try {
      const payload: TeamLeaderRequest = {
        uid: user.uid,
        playerId: profile.playerId,
        displayName: profile.displayName || user.displayName || 'Player',
        email: profile.email || user.email || '',
        proposedTeamName: proposedTeamName.trim(),
        town: town.trim() || profile.hometown || '',
        gameCategory,
        reason: reason.trim(),
        rulesAccepted: true,
        status: 'pending',
        submittedAt: new Date().toISOString(),
      };
      await setDoc(doc(db, 'teamLeaderRequests', user.uid), {
        ...payload,
        updatedAt: serverTimestamp(),
      });
      setShowForm(false);
      setSuccess('Team Leader request submitted! A Normal Admin will review your request.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to submit Team Leader request.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <GlassCard className="p-5 sm:p-6 space-y-4" glow="teal">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/80 pb-4 dark:border-white/10">
        <div className="flex items-center gap-2.5">
          <Users className="h-5 w-5 text-teal-500" />
          <div>
            <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
              Apply to Become a Team Leader
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Verified players can apply to become a Team Leader and register a team.
            </p>
          </div>
        </div>

        {isPending && (
          <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-300 bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-700 dark:border-amber-400/35 dark:bg-amber-500/15 dark:text-amber-300">
            <Clock className="h-3.5 w-3.5" />
            Request Pending
          </span>
        )}
      </div>

      {!isVerified ? (
        <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600 dark:border-white/10 dark:bg-white/[0.03] dark:text-slate-300">
          <Lock className="h-4 w-4 shrink-0 text-amber-500" />
          <span>
            Complete your profile and get <strong>Verified</strong> by a Normal Admin first to
            unlock <strong>Become a Team Leader</strong>.
          </span>
        </div>
      ) : (
        <>
          {isPending && (
            <div className="rounded-xl border border-amber-400/30 bg-amber-500/10 p-3 text-xs text-amber-800 dark:text-amber-200">
              Your request for <strong>{existingRequest?.proposedTeamName}</strong> (
              {existingRequest?.gameCategory || 'Cricket'}) is awaiting Normal Admin approval.
            </div>
          )}

          {existingRequest?.status === 'rejected' && (
            <div className="rounded-xl border border-rose-400/30 bg-rose-500/10 p-3 text-xs text-rose-700 dark:text-rose-200">
              Previous request rejected
              {existingRequest.reviewerNote ? `: ${existingRequest.reviewerNote}` : '.'}
            </div>
          )}

          {existingRequest?.status === 'resubmission_required' && (
            <div className="rounded-xl border border-amber-400/30 bg-amber-500/10 p-3 text-xs text-amber-800 dark:text-amber-200">
              Resubmission requested by Admin
              {existingRequest.reviewerNote ? `: ${existingRequest.reviewerNote}` : '.'}
            </div>
          )}

          {canApplyOrResubmit && !showForm && (
            <PrimaryButton
              type="button"
              size="sm"
              onClick={() => setShowForm(true)}
              leftIcon={<Shield className="h-3.5 w-3.5" />}
            >
              {existingRequest?.status === 'resubmission_required'
                ? 'Update & Resubmit Request'
                : 'Become a Team Leader'}
            </PrimaryButton>
          )}

          {showForm && (
            <form onSubmit={handleSubmit} className="space-y-3">
              <div className="grid gap-3 sm:grid-cols-3">
                <input
                  type="text"
                  required
                  value={proposedTeamName}
                  onChange={(e) => setProposedTeamName(e.target.value)}
                  placeholder="Requested Team Name"
                  className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-white/10 dark:bg-white/5"
                />
                <input
                  type="text"
                  required
                  value={town}
                  onChange={(e) => setTown(e.target.value)}
                  placeholder="City / Location"
                  className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-white/10 dark:bg-white/5"
                />
                <select
                  value={gameCategory}
                  onChange={(e) => setGameCategory(e.target.value)}
                  aria-label="Game or category"
                  className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-white/10 dark:bg-slate-900"
                >
                  {gameCategories.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>
              <textarea
                rows={2}
                required
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Reason for becoming a Team Leader..."
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-white/10 dark:bg-white/5"
              />
              <label className="flex items-start gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={rulesAccepted}
                  onChange={(e) => setRulesAccepted(e.target.checked)}
                  className="mt-0.5"
                />
                <span>
                  I agree to the Cricket Community team rules, one-active-team policy, and roster
                  verification responsibilities.
                </span>
              </label>
              <div className="flex gap-2">
                <PrimaryButton type="submit" size="sm" loading={submitting}>
                  Submit Team Leader Request
                </PrimaryButton>
                <PrimaryButton
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => setShowForm(false)}
                >
                  Cancel
                </PrimaryButton>
              </div>
            </form>
          )}
        </>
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
    </GlassCard>
  );
}
