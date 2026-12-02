import { useEffect, useState } from 'react';
import { httpsCallable } from 'firebase/functions';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { Check, MapPin, Shield, X } from 'lucide-react';
import { db, functions } from '@/config/firebase';
import { GlassCard } from '@/components/ui/GlassCard';
import { PrimaryButton } from '@/components/ui/PrimaryButton';
import type { TeamLeaderRequest } from '@/types';

export function TeamLeaderRequestsPanel() {
  const [requests, setRequests] = useState<TeamLeaderRequest[]>([]);
  const [loadingId, setLoadingId] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!db) return;

    const q = query(
      collection(db, 'teamLeaderRequests'),
      where('status', '==', 'pending')
    );

    const unsubscribe = onSnapshot(q, (snap) => {
      setRequests(
        snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<TeamLeaderRequest, 'id'>),
        }))
      );
    });

    return () => unsubscribe();
  }, []);

  const handleReview = async (
    requestId: string,
    decision: 'approved' | 'rejected'
  ) => {
    if (!functions) return;
    setLoadingId(requestId);
    setBanner(null);
    setError(null);

    try {
      const fn = httpsCallable(functions, 'reviewTeamLeaderRequest');
      await fn({ requestId, decision });
      setBanner(`Team Leader request ${decision}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to review request.');
    } finally {
      setLoadingId(null);
    }
  };

  return (
    <GlassCard className="p-6" glow="teal">
      <div className="flex items-center justify-between border-b border-white/10 pb-4">
        <div className="flex items-center gap-2.5">
          <Shield className="h-5 w-5 text-teal-400" />
          <div>
            <h2 className="font-display text-lg font-bold text-white">
              Pending Team Leader Requests
            </h2>
            <p className="text-xs text-slate-400">
              Approve verified players to create and manage town cricket teams.
            </p>
          </div>
        </div>
        <span className="rounded-full border border-white/10 bg-white/5 px-2.5 py-0.5 text-xs text-slate-300">
          {requests.length} pending
        </span>
      </div>

      {banner && (
        <div className="mt-4 rounded-xl border border-emerald-400/30 bg-emerald-500/10 px-4 py-3 text-xs font-medium text-emerald-300">
          {banner}
        </div>
      )}

      {error && (
        <div className="mt-4 rounded-xl border border-rose-400/30 bg-rose-500/10 px-4 py-3 text-xs font-medium text-rose-300">
          {error}
        </div>
      )}

      {requests.length === 0 ? (
        <p className="py-8 text-center text-sm text-slate-400">
          No pending Team Leader requests.
        </p>
      ) : (
        <div className="mt-4 space-y-3">
          {requests.map((req) => (
            <div
              key={req.id}
              className="flex flex-col justify-between gap-3 rounded-xl border border-white/10 bg-white/[0.03] p-4 sm:flex-row sm:items-center"
            >
              <div className="min-w-0">
                <p className="text-sm font-semibold text-white">
                  {req.displayName}{' '}
                  <span className="font-mono text-xs text-emerald-400">({req.playerId})</span>
                </p>
                <p className="mt-0.5 flex items-center gap-1 text-xs text-teal-300">
                  <MapPin className="h-3 w-3" />
                  {req.town}
                </p>
                <p className="mt-1 text-xs text-slate-300">{req.reason}</p>
              </div>

              <div className="flex shrink-0 items-center gap-2">
                <PrimaryButton
                  size="sm"
                  loading={loadingId === req.id}
                  onClick={() => handleReview(req.id, 'approved')}
                  leftIcon={<Check className="h-3.5 w-3.5" />}
                >
                  Approve
                </PrimaryButton>
                <PrimaryButton
                  size="sm"
                  variant="danger"
                  disabled={loadingId === req.id}
                  onClick={() => handleReview(req.id, 'rejected')}
                  leftIcon={<X className="h-3.5 w-3.5" />}
                >
                  Reject
                </PrimaryButton>
              </div>
            </div>
          ))}
        </div>
      )}
    </GlassCard>
  );
}

