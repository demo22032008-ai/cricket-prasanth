import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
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
  ArrowRight,
  CheckCircle2,
  Clock,
  MapPin,
  RefreshCw,
  Send,
  Shield,
  XCircle,
} from 'lucide-react';
import { db, functions } from '@/config/firebase';
import { GlassCard } from '@/components/ui/GlassCard';
import { PrimaryButton } from '@/components/ui/PrimaryButton';
import { useAuth } from '@/hooks/useAuth';
import type { TeamLeaderRequest } from '@/types';

export function TeamLeaderRequestCard() {
  const { user, profile, isTeamLeader, refreshClaims } = useAuth();
  const [town, setTown] = useState(profile?.hometown ?? '');
  const [reason, setReason] = useState('');
  const [latestRequest, setLatestRequest] = useState<TeamLeaderRequest | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const isVerified = profile?.verificationStatus === 'verified';

  useEffect(() => {
    if (profile?.hometown && !town) {
      setTown(profile.hometown);
    }
  }, [profile?.hometown, town]);

  useEffect(() => {
    if (!db || !user) return;

    const q = query(
      collection(db, 'teamLeaderRequests'),
      where('uid', '==', user.uid),
      orderBy('createdAt', 'desc'),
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
          ...(docSnap.data() as Omit<TeamLeaderRequest, 'id'>),
        });
      },
      () => {
        // Ignore if index is pending
      }
    );

    return () => unsubscribe();
  }, [user]);

  if (isTeamLeader) {
    return (
      <GlassCard className="p-6" glow="emerald">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-emerald-400/30 bg-emerald-500/15 text-emerald-400">
              <Shield className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-display text-lg font-bold text-white">
                Approved Town / Team Leader
              </h2>
              <p className="text-xs text-slate-400">
                You have permission to create and manage your cricket squad.
              </p>
            </div>
          </div>

          <Link to="/teams">
            <PrimaryButton size="sm" rightIcon={<ArrowRight className="h-4 w-4" />}>
              Open Team Manager
            </PrimaryButton>
          </Link>
        </div>
      </GlassCard>
    );
  }

  const hasPending = latestRequest?.status === 'pending';

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    if (!isVerified) {
      setError('Only verified players can request Team Leader access.');
      return;
    }

    if (!functions) {
      setError('Firebase Functions is not configured.');
      return;
    }

    setSubmitting(true);
    try {
      const fn = httpsCallable(functions, 'submitTeamLeaderRequest');
      await fn({ town: town.trim(), reason: reason.trim() });
      setReason('');
      setSuccess('Team Leader request submitted for Tournament Admin approval.');
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to submit Team Leader request.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <GlassCard className="p-6" glow="teal">
      <div className="flex items-center gap-2.5 border-b border-white/10 pb-4">
        <Shield className="h-5 w-5 text-teal-400" />
        <div>
          <h2 className="font-display text-lg font-bold text-white">
            Town / Team Leader Access
          </h2>
          <p className="text-xs text-slate-400">
            Verified players can request permission to create and manage a local cricket team.
          </p>
        </div>
      </div>

      {!isVerified && (
        <div className="mt-4 rounded-xl border border-amber-400/30 bg-amber-500/10 p-3.5 text-xs text-amber-200">
          Your player profile must be <span className="font-semibold">Verified</span> before
          you can request Team Leader access.{' '}
          <Link to="/profile" className="font-semibold text-emerald-300 underline">
            Go to Profile
          </Link>
        </div>
      )}

      {latestRequest && (
        <div className="mt-4 rounded-xl border border-white/10 bg-white/[0.03] p-3.5 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="text-slate-300">
              Town: <strong className="text-white">{latestRequest.town}</strong>
            </span>
            {latestRequest.status === 'pending' && (
              <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/30 bg-amber-500/15 px-2.5 py-0.5 font-semibold text-amber-300">
                <Clock className="h-3 w-3" />
                Pending
              </span>
            )}
            {latestRequest.status === 'approved' && (
              <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/30 bg-emerald-500/15 px-2.5 py-0.5 font-semibold text-emerald-300">
                <CheckCircle2 className="h-3 w-3" />
                Approved
              </span>
            )}
            {latestRequest.status === 'rejected' && (
              <span className="inline-flex items-center gap-1 rounded-full border border-rose-400/30 bg-rose-500/15 px-2.5 py-0.5 font-semibold text-rose-300">
                <XCircle className="h-3 w-3" />
                Rejected
              </span>
            )}
          </div>

          {latestRequest.status === 'approved' && (
            <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-white/10 pt-2.5">
              <span className="text-emerald-300">
                Approved! Refresh your session to unlock Team Creation.
              </span>
              <PrimaryButton
                type="button"
                size="sm"
                variant="secondary"
                onClick={() => refreshClaims()}
                leftIcon={<RefreshCw className="h-3 w-3" />}
              >
                Refresh Access
              </PrimaryButton>
            </div>
          )}
        </div>
      )}

      {error && (
        <div className="mt-4 flex items-center gap-2 rounded-xl border border-rose-400/30 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200">
          <AlertCircle className="h-4 w-4 shrink-0 text-rose-400" />
          <span>{error}</span>
        </div>
      )}

      {success && (
        <div className="mt-4 flex items-center gap-2 rounded-xl border border-emerald-400/30 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-200">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
          <span>{success}</span>
        </div>
      )}

      {isVerified && !hasPending && (
        <form onSubmit={handleSubmit} className="mt-4 space-y-3">
          <div>
            <label htmlFor="leader-town" className="mb-1.5 block text-xs font-medium text-slate-300">
              Town or Village
            </label>
            <div className="relative">
              <MapPin className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                id="leader-town"
                type="text"
                required
                value={town}
                onChange={(e) => setTown(e.target.value)}
                placeholder="e.g., Indiranagar, Bengaluru"
                className="w-full rounded-xl border border-white/10 bg-white/5 py-2.5 pl-10 pr-4 text-sm text-white placeholder:text-slate-500 focus:border-emerald-400/50 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label htmlFor="leader-reason" className="mb-1.5 block text-xs font-medium text-slate-300">
              Why do you want to lead a team?
            </label>
            <textarea
              id="leader-reason"
              rows={2}
              required
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Describe your local squad or club..."
              className="w-full rounded-xl border border-white/10 bg-white/5 px-3.5 py-2 text-sm text-white placeholder:text-slate-500 focus:border-emerald-400/50 focus:outline-none"
            />
          </div>

          <PrimaryButton
            type="submit"
            size="sm"
            loading={submitting}
            leftIcon={<Send className="h-3.5 w-3.5" />}
          >
            Request Team Leader Access
          </PrimaryButton>
        </form>
      )}
    </GlassCard>
  );
}

