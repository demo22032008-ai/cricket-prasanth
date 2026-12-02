import { useEffect, useState, type FormEvent } from 'react';
import {
  addDoc,
  collection,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  where,
} from 'firebase/firestore';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  RefreshCw,
  Send,
  ShieldPlus,
  XCircle,
} from 'lucide-react';
import { db } from '@/config/firebase';
import { GlassCard } from '@/components/ui/GlassCard';
import { PrimaryButton } from '@/components/ui/PrimaryButton';
import { useAuth } from '@/hooks/useAuth';
import type { AdminRequest } from '@/types';

const roleChoices: {
  value: AdminRequest['requestedRole'];
  label: string;
  permissionsLabel: string;
}[] = [
  {
    value: 'verification_admin',
    label: 'Verification Admin',
    permissionsLabel: 'player.verify',
  },
  {
    value: 'tournament_admin',
    label: 'Tournament Admin',
    permissionsLabel: 'tournament.create, tournament.manage, team.verify, match.manage',
  },
];

export function AdminRequestCard() {
  const { user, profile, isAdmin, refreshClaims } = useAuth();
  const [requestedRole, setRequestedRole] =
    useState<AdminRequest['requestedRole']>('verification_admin');
  const [reason, setReason] = useState('');
  const [latestRequest, setLatestRequest] = useState<AdminRequest | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  useEffect(() => {
    if (!db || !user) return;

    const q = query(
      collection(db, 'adminRequests'),
      where('uid', '==', user.uid),
      orderBy('createdAt', 'desc'),
      limit(1)
    );

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        if (snapshot.empty) {
          setLatestRequest(null);
          return;
        }
        const docSnap = snapshot.docs[0];
        setLatestRequest({
          id: docSnap.id,
          ...(docSnap.data() as Omit<AdminRequest, 'id'>),
        });
      },
      () => {
        // Ignore if index is pending
      }
    );

    return () => unsubscribe();
  }, [user]);

  if (isAdmin) {
    return null;
  }

  const hasPending = latestRequest?.status === 'pending';

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    if (!db || !user || !profile) {
      setError('You must be signed in with a loaded profile to request admin access.');
      return;
    }

    if (reason.trim().length < 10) {
      setError('Please provide a brief reason (at least 10 characters).');
      return;
    }

    setSubmitting(true);
    try {
      await addDoc(collection(db, 'adminRequests'), {
        uid: user.uid,
        playerId: profile.playerId,
        displayName: profile.displayName,
        email: profile.email,
        requestedRole,
        reason: reason.trim(),
        status: 'pending',
        createdAt: serverTimestamp(),
      });
      setReason('');
      setSuccess('Your admin access request has been submitted for Pro Admin review.');
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to submit admin access request.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <GlassCard className="p-6" glow="blue">
      <div className="flex items-center justify-between border-b border-white/10 pb-4">
        <div className="flex items-center gap-2.5">
          <ShieldPlus className="h-5 w-5 text-blue-400" />
          <div>
            <h2 className="font-display text-lg font-bold text-white">Request Admin Access</h2>
            <p className="text-xs text-slate-400">
              Need tournament or verification permissions? Submit a request to a Pro Admin.
            </p>
          </div>
        </div>
      </div>

      {latestRequest && (
        <div className="mt-4 rounded-xl border border-white/10 bg-white/[0.03] p-3.5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-medium text-slate-300">
              Latest Request:{' '}
              <span className="capitalize text-white">
                {latestRequest.requestedRole.replace('_', ' ')}
              </span>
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
                Permissions granted! Refresh your session token to unlock the Admin Dashboard.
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

      {!hasPending && (
        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            {roleChoices.map((choice) => {
              const selected = requestedRole === choice.value;
              return (
                <button
                  key={choice.value}
                  type="button"
                  onClick={() => setRequestedRole(choice.value)}
                  className={`rounded-xl border p-3 text-left transition cursor-pointer ${
                    selected
                      ? 'border-emerald-400/50 bg-emerald-500/15'
                      : 'border-white/10 bg-white/[0.02] hover:bg-white/5'
                  }`}
                >
                  <p className="text-xs font-semibold text-white">{choice.label}</p>
                  <p className="mt-1 font-mono text-[10px] text-slate-400">
                    {choice.permissionsLabel}
                  </p>
                </button>
              );
            })}
          </div>

          <div>
            <label htmlFor="admin-reason" className="mb-1.5 block text-xs font-medium text-slate-300">
              Reason for Request
            </label>
            <textarea
              id="admin-reason"
              rows={2}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Explain which tournament or verification duties you will manage..."
              className="w-full rounded-xl border border-white/10 bg-white/5 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-emerald-400/50 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
            />
          </div>

          <PrimaryButton
            type="submit"
            size="sm"
            loading={submitting}
            leftIcon={<Send className="h-3.5 w-3.5" />}
          >
            Submit Admin Request
          </PrimaryButton>
        </form>
      )}
    </GlassCard>
  );
}

