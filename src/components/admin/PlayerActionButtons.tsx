import { BadgeCheck, Clock, Edit3, Eye, Power, X } from 'lucide-react';
import { PrimaryButton } from '@/components/ui/PrimaryButton';
import type { PublicPlayerProfile, VerificationStatus } from '@/types';

export interface PlayerAvailableActions {
  showVerify: boolean;
  showResubmit: boolean;
  resubmitLabel: string;
  showReject: boolean;
  showEdit: boolean;
  showViewDetails: boolean;
  showDeactivate: boolean;
  showReactivate: boolean;
}

/**
 * Computes valid player management actions strictly from the player's current status.
 * Shared by Normal Admin (/admin) and Pro Admin (/pro-admin).
 */
export function getAvailablePlayerActions(
  player: Pick<PublicPlayerProfile, 'verificationStatus' | 'isActive' | 'uid'>,
  options?: { canManageStatus?: boolean }
): PlayerAvailableActions {
  const canManageStatus = options?.canManageStatus ?? true;
  const isDeactivated = player.isActive === false;
  const hasUserAccount = Boolean(player.uid && !player.uid.startsWith('manual_'));

  if (isDeactivated) {
    return {
      showVerify: false,
      showResubmit: false,
      resubmitLabel: 'Resubmit',
      showReject: false,
      showEdit: false,
      showViewDetails: hasUserAccount,
      showDeactivate: false,
      showReactivate: canManageStatus,
    };
  }

  const status: VerificationStatus = player.verificationStatus ?? 'not_verified';

  if (status === 'verified') {
    return {
      showVerify: false,
      showResubmit: false,
      resubmitLabel: 'Resubmit',
      showReject: false,
      showEdit: false,
      showViewDetails: hasUserAccount,
      showDeactivate: canManageStatus,
      showReactivate: false,
    };
  }

  if (status === 'pending') {
    return {
      showVerify: true,
      showResubmit: true,
      resubmitLabel: 'Resubmit',
      showReject: true,
      showEdit: canManageStatus,
      showViewDetails: hasUserAccount,
      showDeactivate: canManageStatus,
      showReactivate: false,
    };
  }

  if (status === 'resubmission_required') {
    return {
      showVerify: false,
      showResubmit: false,
      resubmitLabel: 'Resubmit',
      showReject: true,
      showEdit: canManageStatus,
      showViewDetails: hasUserAccount,
      showDeactivate: canManageStatus,
      showReactivate: false,
    };
  }

  if (status === 'rejected') {
    return {
      showVerify: false,
      showResubmit: true,
      resubmitLabel: 'Reopen Review',
      showReject: false,
      showEdit: canManageStatus,
      showViewDetails: hasUserAccount,
      showDeactivate: canManageStatus,
      showReactivate: false,
    };
  }

  // Incomplete / not_verified / not_requested
  return {
    showVerify: true,
    showResubmit: true,
    resubmitLabel: 'Resubmit',
    showReject: true,
    showEdit: canManageStatus,
    showViewDetails: hasUserAccount,
    showDeactivate: canManageStatus,
    showReactivate: false,
  };
}

interface PlayerActionButtonsProps {
  player: PublicPlayerProfile;
  actionLoadingId: string | null;
  canManageStatus?: boolean;
  onVerify: (playerId: string) => void;
  onRequestResubmission: (player: PublicPlayerProfile, isReopen: boolean) => void;
  onReject: (player: PublicPlayerProfile) => void;
  onEdit?: (player: PublicPlayerProfile) => void;
  onToggleActive: (player: PublicPlayerProfile) => void;
  onViewDetails: (uid: string) => void;
}

export function PlayerActionButtons({
  player,
  actionLoadingId,
  canManageStatus = true,
  onVerify,
  onRequestResubmission,
  onReject,
  onEdit,
  onToggleActive,
  onViewDetails,
}: PlayerActionButtonsProps) {
  const actions = getAvailablePlayerActions(player, { canManageStatus });
  const isBusy = actionLoadingId === player.playerId;

  return (
    <div className="flex flex-wrap gap-1.5">
      {actions.showVerify && (
        <PrimaryButton
          size="sm"
          loading={isBusy}
          onClick={() => onVerify(player.playerId)}
          leftIcon={<BadgeCheck className="h-3 w-3" />}
        >
          Verify
        </PrimaryButton>
      )}

      {actions.showResubmit && (
        <PrimaryButton
          size="sm"
          variant="secondary"
          disabled={isBusy}
          onClick={() =>
            onRequestResubmission(player, player.verificationStatus === 'rejected')
          }
          leftIcon={<Clock className="h-3 w-3" />}
        >
          {actions.resubmitLabel}
        </PrimaryButton>
      )}

      {actions.showReject && (
        <PrimaryButton
          size="sm"
          variant="danger"
          disabled={isBusy}
          onClick={() => onReject(player)}
          leftIcon={<X className="h-3 w-3" />}
        >
          Reject
        </PrimaryButton>
      )}

      {actions.showViewDetails && (
        <PrimaryButton
          size="sm"
          variant="secondary"
          onClick={() => onViewDetails(player.uid)}
          leftIcon={<Eye className="h-3 w-3" />}
        >
          View Details
        </PrimaryButton>
      )}

      {actions.showEdit && onEdit && (
        <PrimaryButton
          size="sm"
          variant="secondary"
          disabled={isBusy}
          onClick={() => onEdit(player)}
          leftIcon={<Edit3 className="h-3 w-3" />}
        >
          Edit
        </PrimaryButton>
      )}

      {actions.showDeactivate && (
        <PrimaryButton
          size="sm"
          variant="secondary"
          loading={isBusy}
          onClick={() => onToggleActive(player)}
          leftIcon={<Power className="h-3 w-3" />}
        >
          Deactivate
        </PrimaryButton>
      )}

      {actions.showReactivate && (
        <PrimaryButton
          size="sm"
          variant="primary"
          loading={isBusy}
          onClick={() => onToggleActive(player)}
          leftIcon={<Power className="h-3 w-3" />}
        >
          Reactivate
        </PrimaryButton>
      )}
    </div>
  );
}

