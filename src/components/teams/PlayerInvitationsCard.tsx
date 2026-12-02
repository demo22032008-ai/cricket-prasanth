import { useEffect, useState } from 'react';
import { httpsCallable } from 'firebase/functions';
import {
  collection,
  onSnapshot,
  orderBy,
  query,
  where,
} from 'firebase/firestore';
import {
  AlertCircle,
  Check,
  Clock,
  Mail,
  MapPin,
  X,
} from 'lucide-react';
import { db, functions } from '@/config/firebase';
import { GlassCard } from '@/components/ui/GlassCard';
import { PrimaryButton } from '@/components/ui/PrimaryButton';
import { UserAvatar } from '@/components/ui/UserAvatar';
import { useAuth } from '@/hooks/useAuth';
import type { TeamInvitation } from '@/types';

export function PlayerInvitationsCard() {
  const { user } = useAuth();
  const [invitations, setInvitations] = useState<TeamInvitation[]>([]);
  const [loadingId, setLoadingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);

  useEffect(() => {
    if (!db || !user) return;

    const q = query(
      collection(db, 'teamInvitations'),
      where('targetUid', '==', user.uid),
      orderBy('createdAt', 'desc')
    );

    const unsubscribe = onSnapshot(
      q,
      (snap) => {
        setInvitations(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<TeamInvitation, 'id'>),
          }))
        );
      },
      () => {
        // Ignore if index is pending
      }
    );

    return () => unsubscribe();
  }, [user]);

  const handleRespond = async (
    invitationId: string,
    decision: 'accepted' | 'declined'
  ) => {
    if (!functions) return;
    setLoadingId(invitationId);
    setError(null);
    setBanner(null);

    try {
      const fn = httpsCallable(functions, 'respondToTeamInvitation');
      await fn({ invitationId, decision });
      setBanner(
        decision === 'accepted'
          ? 'You have joined the team roster!'
          : 'Invitation declined.'
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to respond to invitation.'
      );
    } finally {
      setLoadingId(null);
    }
  };

  return (
    <GlassCard className="p-6" glow="blue">
      <div className="flex items-center justify-between border-b border-white/10 pb-4">
        <div className="flex items-center gap-2.5">
          <Mail className="h-5 w-5 text-blue-400" />
          <div>
            <h2 className="font-display text-lg font-bold text-white">Team Invitations</h2>
            <p className="text-xs text-slate-400">
              Accept or decline official squad invitations from Team Leaders.
            </p>
          </div>
        </div>
        <span className="rounded-full border border-white/10 bg-white/5 px-2.5 py-0.5 text-xs text-slate-300">
          {invitations.filter((i) => i.status === 'pending').length} pending
        </span>
      </div>

      {error && (
        <div className="mt-4 flex items-center gap-2 rounded-xl border border-rose-400/30 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200">
          <AlertCircle className="h-4 w-4 shrink-0 text-rose-400" />
          <span>{error}</span>
        </div>
      )}

      {banner && (
        <div className="mt-4 rounded-xl border border-emerald-400/30 bg-emerald-500/10 px-3.5 py-2.5 text-xs font-medium text-emerald-300">
          {banner}
        </div>
      )}

      {invitations.length === 0 ? (
        <p className="py-6 text-center text-sm text-slate-400">
          No team invitations received yet.
        </p>
      ) : (
        <div className="mt-4 space-y-3">
          {invitations.map((inv) => (
            <div
              key={inv.id}
              className="flex flex-col justify-between gap-3 rounded-xl border border-white/10 bg-white/[0.03] p-4 sm:flex-row sm:items-center"
            >
              <div className="flex items-center gap-3 min-w-0">
                <UserAvatar name={inv.teamName} src={inv.teamLogoURL} size="md" />
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-white">{inv.teamName}</p>
                  <p className="flex items-center gap-1 text-xs text-slate-400">
                    <MapPin className="h-3 w-3 text-teal-400" />
                    {inv.teamTown} • Led by {inv.leaderName}
                  </p>
                </div>
              </div>

              {inv.status === 'pending' ? (
                <div className="flex shrink-0 items-center gap-2">
                  <PrimaryButton
                    size="sm"
                    loading={loadingId === inv.id}
                    onClick={() => handleRespond(inv.id, 'accepted')}
                    leftIcon={<Check className="h-3.5 w-3.5" />}
                  >
                    Accept
                  </PrimaryButton>
                  <PrimaryButton
                    size="sm"
                    variant="danger"
                    disabled={loadingId === inv.id}
                    onClick={() => handleRespond(inv.id, 'declined')}
                    leftIcon={<X className="h-3.5 w-3.5" />}
                  >
                    Decline
                  </PrimaryButton>
                </div>
              ) : (
                <span
                  className={`inline-flex w-fit items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold capitalize ${
                    inv.status === 'accepted'
                      ? 'border-emerald-400/35 bg-emerald-500/15 text-emerald-300'
                      : 'border-rose-400/35 bg-rose-500/15 text-rose-300'
                  }`}
                >
                  <Clock className="h-3 w-3" />
                  {inv.status}
                </span>
              )}
            </div>
          ))}
        </div>
      )}
    </GlassCard>
  );
}

