import { useEffect, useState, type FormEvent } from 'react';
import { httpsCallable } from 'firebase/functions';
import { addDoc, collection, doc, onSnapshot, query, serverTimestamp, updateDoc, where } from 'firebase/firestore';
import {
  AlertCircle,
  ArrowRightLeft,
  Check,
  CheckCircle2,
  Clock,
  Mail,
  UserMinus,
  X,
} from 'lucide-react';
import { db, functions } from '@/config/firebase';
import { GlassCard } from '@/components/ui/GlassCard';
import { PrimaryButton } from '@/components/ui/PrimaryButton';
import { UserAvatar } from '@/components/ui/UserAvatar';
import { useAuth } from '@/hooks/useAuth';
import { isPaymentApproved } from '@/utils/payment';
import type { CricketTeam, TeamInvitation, TeamMembershipChangeRequest } from '@/types';

interface TeamInvitationsPanelProps {
  currentTeam?: CricketTeam | null;
  availableTeams?: CricketTeam[];
}

export function TeamInvitationsPanel({
  currentTeam = null,
  availableTeams = [],
}: TeamInvitationsPanelProps) {
  const { user, profile } = useAuth();
  const [invitations, setInvitations] = useState<TeamInvitation[]>([]);
  const [changeRequests, setChangeRequests] = useState<TeamMembershipChangeRequest[]>([]);
  const [actionId, setActionId] = useState<string | null>(null);

  const [requestType, setRequestType] = useState<'removal' | 'transfer' | null>(null);
  const [targetTeamId, setTargetTeamId] = useState('');
  const [reason, setReason] = useState('');
  const [banner, setBanner] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!db || !user?.uid) return;

    const unsubInv = onSnapshot(
      query(collection(db, 'teamInvitations'), where('playerUid', '==', user.uid)),
      (snap) => {
        setInvitations(snap.docs.map((d) => d.data() as TeamInvitation));
      },
      () => {}
    );

    const unsubReq = onSnapshot(
      query(collection(db, 'teamMembershipRequests'), where('playerUid', '==', user.uid)),
      (snap) => {
        setChangeRequests(snap.docs.map((d) => d.data() as TeamMembershipChangeRequest));
      },
      () => {}
    );

    return () => {
      unsubInv();
      unsubReq();
    };
  }, [user?.uid]);

  if (!user) return null;

  const handleRespondInvitation = async (inv: TeamInvitation, accept: boolean) => {
    setActionId(inv.invitationId);
    setError(null);
    setBanner(null);

    try {
      if (accept) {
        if (!functions) {
          throw new Error(
            'Cloud Functions are required to atomically accept team invitations (one active team rule).'
          );
        }
        const fn = httpsCallable(functions, 'respondTeamInvitation');
        await fn({ invitationId: inv.invitationId, accept: true });
        setBanner(`Joined ${inv.teamName}! You are now an active squad member.`);
        return;
      }

      // Declining can safely fall back to Firestore if Cloud Functions are unavailable
      if (functions) {
        try {
          const fn = httpsCallable(functions, 'respondTeamInvitation');
          await fn({ invitationId: inv.invitationId, accept: false });
          setBanner(`Declined invitation from ${inv.teamName}.`);
          return;
        } catch (fnErr) {
          const msg = fnErr instanceof Error ? fnErr.message : '';
          if (msg !== 'internal' && !msg.includes('unavailable') && !msg.includes('not-found')) {
            throw fnErr;
          }
        }
      }

      if (!db) throw new Error('Firestore is not configured.');
      await updateDoc(doc(db, 'teamInvitations', inv.invitationId), {
        status: 'Declined',
        respondedAt: new Date().toISOString(),
      });
      setBanner(`Declined invitation from ${inv.teamName}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to respond to invitation.');
    } finally {
      setActionId(null);
    }
  };

  const handleSubmitMembershipChange = async (e: FormEvent) => {
    e.preventDefault();
    if (!currentTeam || !profile || !requestType || !reason.trim()) return;
    setActionId('membership-change');
    setError(null);
    setBanner(null);

    try {
      if (functions) {
        try {
          const fn = httpsCallable(functions, 'submitTeamMembershipChangeRequest');
          await fn({
            type: requestType,
            teamId: currentTeam.id,
            playerId: profile.playerId,
            targetTeamId: requestType === 'transfer' ? targetTeamId : undefined,
            reason: reason.trim(),
          });
          setRequestType(null);
          setReason('');
          setTargetTeamId('');
          setBanner('Request sent to Normal Admin for review.');
          return;
        } catch (fnErr) {
          const msg = fnErr instanceof Error ? fnErr.message : '';
          if (msg !== 'internal' && !msg.includes('unavailable') && !msg.includes('not-found')) {
            throw fnErr;
          }
        }
      }

      if (!db) throw new Error('Firestore not configured.');
      const targetTeam = availableTeams.find((t) => t.id === targetTeamId);
      const reqRef = await addDoc(collection(db, 'teamMembershipRequests'), {
        type: requestType,
        teamId: currentTeam.id,
        teamName: currentTeam.name,
        targetTeamId: requestType === 'transfer' ? targetTeamId : null,
        targetTeamName: requestType === 'transfer' ? targetTeam?.name ?? null : null,
        playerUid: user.uid,
        playerId: profile.playerId,
        playerName: profile.displayName,
        requestedByUid: user.uid,
        requestedByRole: 'player',
        reason: reason.trim(),
        status: 'pending',
        createdAt: serverTimestamp(),
      });
      await updateDoc(reqRef, { requestId: reqRef.id });
      setRequestType(null);
      setReason('');
      setTargetTeamId('');
      setBanner('Request sent to Normal Admin for review.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to submit membership request.');
    } finally {
      setActionId(null);
    }
  };

  const pendingInvites = invitations.filter((i) => i.status === 'Pending');
  const transferTargets = availableTeams.filter(
    (t) =>
      t.id !== currentTeam?.id &&
      t.teamStatus !== 'Suspended' &&
      (isPaymentApproved(t.paymentStatus) || t.teamStatus === 'Active' || t.teamStatus === 'Verified')
  );

  return (
    <GlassCard className="p-5 sm:p-6 space-y-4" glow="blue">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 pb-3 dark:border-white/10">
        <div className="flex items-center gap-2">
          <Mail className="h-5 w-5 text-emerald-500" />
          <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
            Team Invitations &amp; Membership
          </h3>
        </div>
        {pendingInvites.length > 0 && (
          <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
            {pendingInvites.length} Pending
          </span>
        )}
      </div>

      {banner && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-400/35 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-700 dark:text-emerald-300">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{banner}</span>
        </div>
      )}

      {error && (
        <div className="flex items-center gap-2 rounded-xl border border-rose-400/35 bg-rose-500/10 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Pending & Recent Invitations */}
      {invitations.length === 0 ? (
        <p className="text-xs text-slate-500 dark:text-slate-400">
          No team invitations received yet.
        </p>
      ) : (
        <div className="space-y-2.5">
          {invitations.map((inv) => {
            const isExpired = inv.status === 'Pending' && Date.parse(inv.expiresAt) < Date.now();
            const displayStatus = isExpired ? 'Expired' : inv.status;
            return (
              <div
                key={inv.invitationId}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200/80 bg-slate-50/80 p-3 text-xs dark:border-white/10 dark:bg-white/[0.02]"
              >
                <div className="flex items-center gap-3">
                  <UserAvatar name={inv.teamName} src={inv.teamLogoURL} size="sm" />
                  <div>
                    <p className="font-semibold text-slate-900 dark:text-white">{inv.teamName}</p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Invited by {inv.leaderName} • {inv.gameCategory || 'Cricket'} • Status:{' '}
                      <strong>{displayStatus}</strong>
                    </p>
                  </div>
                </div>

                {displayStatus === 'Pending' && (
                  <div className="flex gap-2">
                    <PrimaryButton
                      size="sm"
                      disabled={Boolean(currentTeam) || actionId === inv.invitationId}
                      loading={actionId === inv.invitationId}
                      onClick={() => handleRespondInvitation(inv, true)}
                      leftIcon={<Check className="h-3.5 w-3.5" />}
                    >
                      Accept
                    </PrimaryButton>
                    <PrimaryButton
                      size="sm"
                      variant="danger"
                      disabled={actionId === inv.invitationId}
                      onClick={() => handleRespondInvitation(inv, false)}
                      leftIcon={<X className="h-3.5 w-3.5" />}
                    >
                      Decline
                    </PrimaryButton>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* One-Active-Team Rule: Request Removal or Transfer */}
      {currentTeam && (
        <div className="border-t border-slate-200/80 pt-4 space-y-3 dark:border-white/10">
          <p className="text-xs text-slate-600 dark:text-slate-300">
            Active Team: <strong>{currentTeam.name}</strong>. Players cannot leave or switch teams
            directly; submit an Admin-approved request below.
          </p>

          {!requestType && (
            <div className="flex flex-wrap gap-2">
              <PrimaryButton
                size="sm"
                variant="secondary"
                onClick={() => setRequestType('removal')}
                leftIcon={<UserMinus className="h-3.5 w-3.5" />}
              >
                Request Team Removal
              </PrimaryButton>
              <PrimaryButton
                size="sm"
                variant="secondary"
                onClick={() => setRequestType('transfer')}
                leftIcon={<ArrowRightLeft className="h-3.5 w-3.5" />}
              >
                Request Team Transfer
              </PrimaryButton>
            </div>
          )}

          {requestType && (
            <form onSubmit={handleSubmitMembershipChange} className="space-y-3">
              {requestType === 'transfer' && (
                <select
                  required
                  value={targetTeamId}
                  onChange={(e) => setTargetTeamId(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-white/10 dark:bg-slate-900"
                >
                  <option value="">Select Target Team for Transfer</option>
                  {transferTargets.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name} ({t.town})
                    </option>
                  ))}
                </select>
              )}
              <textarea
                rows={2}
                required
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Reason for removal or transfer..."
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-white/10 dark:bg-white/5"
              />
              <div className="flex gap-2">
                <PrimaryButton type="submit" size="sm" loading={actionId === 'membership-change'}>
                  Submit Request to Admin
                </PrimaryButton>
                <PrimaryButton
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => setRequestType(null)}
                >
                  Cancel
                </PrimaryButton>
              </div>
            </form>
          )}

          {changeRequests.length > 0 && (
            <div className="space-y-1.5 pt-2">
              {changeRequests.map((cr) => (
                <div
                  key={cr.requestId}
                  className="flex items-center justify-between rounded-lg border border-slate-200/70 bg-slate-50/70 px-3 py-1.5 text-[11px] dark:border-white/10 dark:bg-white/[0.02]"
                >
                  <span>
                    <Clock className="mr-1 inline h-3 w-3 text-amber-500" />
                    {cr.type === 'transfer'
                      ? `Transfer to ${cr.targetTeamName}`
                      : `Removal from ${cr.teamName}`}
                  </span>
                  <span className="font-semibold uppercase text-slate-600 dark:text-slate-300">
                    {cr.status}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </GlassCard>
  );
}

