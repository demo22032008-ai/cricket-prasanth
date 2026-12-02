import { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { httpsCallable } from 'firebase/functions';
import { collection, onSnapshot, orderBy, query } from 'firebase/firestore';
import {
  AlertCircle,
  AlertTriangle,
  BadgeCheck,
  Check,
  Eye,
  History,
  MapPin,
  Search,
  UserCheck,
  X,
} from 'lucide-react';
import { db, functions } from '@/config/firebase';
import { GlassCard } from '@/components/ui/GlassCard';
import { PrimaryButton } from '@/components/ui/PrimaryButton';
import { UserAvatar } from '@/components/ui/UserAvatar';
import { LoadingSpinner } from '@/components/ui/LoadingSpinner';
import { VerificationStatusBadge } from '@/components/ui/VerificationStatusBadge';
import { calculateAge } from '@/utils/player';
import type { VerificationRequest, VerificationStatus } from '@/types';

type PendingDecision = {
  request: VerificationRequest;
  decision: 'verified' | 'rejected' | 'resubmission_required';
};

export function VerificationReviewPanel() {
  const [requests, setRequests] = useState<VerificationRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);

  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<VerificationStatus | 'all'>('all');
  const [hometownFilter, setHometownFilter] = useState<string>('all');

  const [actionLoadingId, setActionLoadingId] = useState<string | null>(null);
  const [modalState, setModalState] = useState<PendingDecision | null>(null);
  const [decisionReason, setDecisionReason] = useState('');
  const [modalError, setModalError] = useState<string | null>(null);

  useEffect(() => {
    if (!db) {
      setLoading(false);
      return;
    }

    const q = query(
      collection(db, 'verificationRequests'),
      orderBy('submittedAt', 'desc')
    );

    const unsubscribe = onSnapshot(
      q,
      (snap) => {
        const items = snap.docs.map((docSnap) => ({
          id: docSnap.id,
          ...(docSnap.data() as Omit<VerificationRequest, 'id'>),
        }));
        setRequests(items);
        setLoading(false);
      },
      (err) => {
        setError(err.message);
        setLoading(false);
      }
    );

    return () => unsubscribe();
  }, []);

  const hometownOptions = useMemo(() => {
    const set = new Set<string>();
    requests.forEach((r) => {
      if (r.hometown?.trim()) set.add(r.hometown.trim());
    });
    return Array.from(set).sort();
  }, [requests]);

  const filteredRequests = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return requests.filter((req) => {
      const matchesSearch =
        !q ||
        req.displayName.toLowerCase().includes(q) ||
        req.playerId.toLowerCase().includes(q);
      const matchesStatus = statusFilter === 'all' || req.status === statusFilter;
      const matchesHometown =
        hometownFilter === 'all' ||
        req.hometown?.trim().toLowerCase() === hometownFilter.toLowerCase();
      return matchesSearch && matchesStatus && matchesHometown;
    });
  }, [requests, searchTerm, statusFilter, hometownFilter]);

  const handleMarkUnderReview = async (requestId: string) => {
    if (!functions) return;
    setActionLoadingId(requestId);
    setError(null);
    setBanner(null);
    try {
      const fn = httpsCallable(functions, 'markVerificationUnderReview');
      await fn({ requestId });
      setBanner('Verification request marked as Under Review.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update status.');
    } finally {
      setActionLoadingId(null);
    }
  };

  const openDecisionModal = (
    request: VerificationRequest,
    decision: PendingDecision['decision']
  ) => {
    setDecisionReason('');
    setModalError(null);
    setModalState({ request, decision });
  };

  const handleConfirmDecision = async () => {
    if (!modalState || !functions) return;

    const { request, decision } = modalState;
    if (
      (decision === 'rejected' || decision === 'resubmission_required') &&
      decisionReason.trim().length < 5
    ) {
      setModalError('Please enter a reason (at least 5 characters).');
      return;
    }

    setActionLoadingId(request.id);
    setModalError(null);
    setError(null);
    setBanner(null);

    try {
      const fn = httpsCallable(functions, 'reviewVerificationRequest');
      await fn({
        requestId: request.id,
        decision,
        reason: decisionReason.trim(),
      });
      setModalState(null);
      setBanner(
        decision === 'verified'
          ? `${request.displayName} (${request.playerId}) is now Verified.`
          : `Updated ${request.displayName} (${request.playerId}) to ${decision.replace('_', ' ')}.`
      );
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'Decision failed.');
    } finally {
      setActionLoadingId(null);
    }
  };

  return (
    <GlassCard className="p-6" glow="emerald">
      <div className="flex flex-col justify-between gap-3 border-b border-white/10 pb-4 sm:flex-row sm:items-center">
        <div className="flex items-center gap-2.5">
          <UserCheck className="h-5 w-5 text-emerald-400" />
          <div>
            <h2 className="font-display text-lg font-bold text-white">
              Player Verification Queue
            </h2>
            <p className="text-xs text-slate-400">
              Review player profiles, mark under review, and approve or reject verification.
            </p>
          </div>
        </div>
        <span className="w-fit rounded-full border border-white/10 bg-white/5 px-3 py-1 text-xs text-slate-300">
          {filteredRequests.length} of {requests.length} requests
        </span>
      </div>

      {/* Search & Filters */}
      <div className="mt-4 grid gap-3 sm:grid-cols-3">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search name or Player ID..."
            className="w-full rounded-xl border border-white/10 bg-white/5 py-2 pl-10 pr-3 text-xs text-white placeholder:text-slate-500 focus:border-emerald-400/50 focus:outline-none"
          />
        </div>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as VerificationStatus | 'all')}
          className="w-full rounded-xl border border-white/10 bg-slate-900/90 px-3 py-2 text-xs text-white focus:border-emerald-400/50 focus:outline-none"
        >
          <option value="all">All Statuses</option>
          <option value="pending">Pending</option>
          <option value="under_review">Under Review</option>
          <option value="verified">Verified</option>
          <option value="resubmission_required">Resubmission Required</option>
          <option value="rejected">Rejected</option>
        </select>

        <select
          value={hometownFilter}
          onChange={(e) => setHometownFilter(e.target.value)}
          className="w-full rounded-xl border border-white/10 bg-slate-900/90 px-3 py-2 text-xs text-white focus:border-emerald-400/50 focus:outline-none"
        >
          <option value="all">All Hometowns</option>
          {hometownOptions.map((city) => (
            <option key={city} value={city}>
              {city}
            </option>
          ))}
        </select>
      </div>

      {banner && (
        <div className="mt-4 rounded-xl border border-emerald-400/30 bg-emerald-500/10 px-4 py-3 text-xs font-medium text-emerald-300">
          {banner}
        </div>
      )}

      {error && (
        <div className="mt-4 flex items-center gap-2 rounded-xl border border-rose-400/30 bg-rose-500/10 px-4 py-3 text-xs text-rose-200">
          <AlertCircle className="h-4 w-4 shrink-0 text-rose-400" />
          <span>{error}</span>
        </div>
      )}

      {loading ? (
        <div className="py-12">
          <LoadingSpinner label="Loading verification requests..." />
        </div>
      ) : filteredRequests.length === 0 ? (
        <p className="py-10 text-center text-sm text-slate-400">
          No verification requests match your current filters.
        </p>
      ) : (
        <div className="mt-5 grid gap-4 md:grid-cols-2">
          {filteredRequests.map((req) => {
            const age = calculateAge(req.dateOfBirth);
            const canReview = req.status === 'pending' || req.status === 'under_review';
            return (
              <div
                key={req.id}
                className="flex flex-col justify-between rounded-2xl border border-white/10 bg-white/[0.03] p-4 space-y-4"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <UserAvatar name={req.displayName} src={req.photoURL} size="md" />
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-white">
                          {req.displayName}
                        </p>
                        <p className="font-mono text-xs text-emerald-400">{req.playerId}</p>
                      </div>
                    </div>
                    <VerificationStatusBadge status={req.status} />
                  </div>

                  <div className="grid grid-cols-2 gap-2 rounded-xl border border-white/10 bg-white/[0.02] p-3 text-[11px] text-slate-300">
                    <span className="flex items-center gap-1 truncate">
                      <MapPin className="h-3 w-3 text-teal-400 shrink-0" />
                      {req.hometown || '—'}
                    </span>
                    <span>Age: {age !== null ? `${age} yrs` : '—'}</span>
                    <span className="truncate">Bat: {req.battingStyle || '—'}</span>
                    <span className="truncate">Bowl: {req.bowlingStyle || '—'}</span>
                  </div>

                  {req.cricketRoles?.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {req.cricketRoles.map((role) => (
                        <span
                          key={role}
                          className="rounded-full border border-teal-400/25 bg-teal-500/10 px-2 py-0.5 text-[10px] font-medium text-teal-200"
                        >
                          {role}
                        </span>
                      ))}
                    </div>
                  )}

                  {req.notes && (
                    <p className="text-xs text-slate-300">
                      <span className="text-slate-500">Player note:</span> {req.notes}
                    </p>
                  )}

                  {req.rejectionReason && (
                    <p className="text-xs text-amber-300">
                      <span className="font-semibold">Decision note:</span> {req.rejectionReason}
                    </p>
                  )}

                  {req.reviewerEmail && (
                    <p className="text-[11px] text-slate-400">
                      Reviewed by <span className="text-slate-200">{req.reviewerEmail}</span>
                    </p>
                  )}

                  {req.history && req.history.length > 0 && (
                    <details className="rounded-xl border border-white/10 bg-white/[0.02] p-2.5 text-[11px]">
                      <summary className="flex cursor-pointer items-center gap-1.5 font-medium text-slate-300">
                        <History className="h-3 w-3 text-teal-400" />
                        Verification History ({req.history.length})
                      </summary>
                      <div className="mt-2 space-y-1.5 border-t border-white/10 pt-2">
                        {req.history.map((h, i) => (
                          <div key={`${h.timestamp}-${i}`} className="text-slate-400">
                            <span className="font-semibold capitalize text-emerald-300">
                              {h.status.replace('_', ' ')}
                            </span>{' '}
                            — {h.note || 'Updated'} (
                            {new Date(h.timestamp).toLocaleDateString()})
                          </div>
                        ))}
                      </div>
                    </details>
                  )}
                </div>

                {canReview && (
                  <div className="flex flex-wrap gap-2 border-t border-white/10 pt-3">
                    {req.status === 'pending' && (
                      <PrimaryButton
                        size="sm"
                        variant="secondary"
                        loading={actionLoadingId === req.id}
                        onClick={() => handleMarkUnderReview(req.id)}
                        leftIcon={<Eye className="h-3.5 w-3.5" />}
                      >
                        Under Review
                      </PrimaryButton>
                    )}
                    <PrimaryButton
                      size="sm"
                      disabled={actionLoadingId === req.id}
                      onClick={() => openDecisionModal(req, 'verified')}
                      leftIcon={<Check className="h-3.5 w-3.5" />}
                    >
                      Approve
                    </PrimaryButton>
                    <PrimaryButton
                      size="sm"
                      variant="secondary"
                      disabled={actionLoadingId === req.id}
                      onClick={() => openDecisionModal(req, 'resubmission_required')}
                      leftIcon={<AlertTriangle className="h-3.5 w-3.5 text-amber-400" />}
                    >
                      Resubmit
                    </PrimaryButton>
                    <PrimaryButton
                      size="sm"
                      variant="danger"
                      disabled={actionLoadingId === req.id}
                      onClick={() => openDecisionModal(req, 'rejected')}
                      leftIcon={<X className="h-3.5 w-3.5" />}
                    >
                      Reject
                    </PrimaryButton>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Confirmation Modal */}
      <AnimatePresence>
        {modalState && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setModalState(null)}
              className="fixed inset-0 bg-black/70 backdrop-blur-sm"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 10 }}
              className="relative z-10 w-full max-w-md rounded-2xl border border-white/15 bg-[#07101f]/95 p-6 backdrop-blur-2xl shadow-2xl"
            >
              <div className="flex items-center gap-2.5">
                <BadgeCheck className="h-5 w-5 text-emerald-400" />
                <h3 className="font-display text-lg font-bold text-white">
                  {modalState.decision === 'verified'
                    ? 'Confirm Player Verification'
                    : modalState.decision === 'resubmission_required'
                      ? 'Request Profile Resubmission'
                      : 'Confirm Verification Rejection'}
                </h3>
              </div>

              <p className="mt-2 text-xs text-slate-300">
                Player:{' '}
                <span className="font-semibold text-white">
                  {modalState.request.displayName}
                </span>{' '}
                (<span className="font-mono text-emerald-400">{modalState.request.playerId}</span>)
              </p>

              {(modalState.decision === 'rejected' ||
                modalState.decision === 'resubmission_required') && (
                <div className="mt-4">
                  <label
                    htmlFor="decision-reason"
                    className="mb-1.5 block text-xs font-medium text-slate-300"
                  >
                    Reason (Required)
                  </label>
                  <textarea
                    id="decision-reason"
                    rows={3}
                    value={decisionReason}
                    onChange={(e) => setDecisionReason(e.target.value)}
                    placeholder="Explain clearly what needs to be corrected..."
                    className="w-full rounded-xl border border-white/10 bg-white/5 px-3.5 py-2 text-sm text-white placeholder:text-slate-500 focus:border-emerald-400/50 focus:outline-none"
                  />
                </div>
              )}

              {modalError && (
                <p className="mt-3 text-xs text-rose-300">{modalError}</p>
              )}

              <div className="mt-5 flex justify-end gap-2.5">
                <PrimaryButton
                  variant="ghost"
                  size="sm"
                  onClick={() => setModalState(null)}
                >
                  Cancel
                </PrimaryButton>
                <PrimaryButton
                  size="sm"
                  variant={modalState.decision === 'rejected' ? 'danger' : 'primary'}
                  loading={actionLoadingId === modalState.request.id}
                  onClick={handleConfirmDecision}
                >
                  Confirm
                </PrimaryButton>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </GlassCard>
  );
}

