import {
  AlertTriangle,
  BadgeCheck,
  Clock,
  Eye,
  ShieldAlert,
  XCircle,
} from 'lucide-react';
import type { VerificationStatus } from '@/types';

interface VerificationStatusBadgeProps {
  status: VerificationStatus;
}

const config: Record<
  VerificationStatus,
  { label: string; classes: string; icon: typeof BadgeCheck }
> = {
  not_requested: {
    label: 'Not Requested',
    classes: 'border-slate-500/35 bg-white/5 text-slate-300',
    icon: ShieldAlert,
  },
  pending: {
    label: 'Pending Review',
    classes: 'border-amber-400/35 bg-amber-500/15 text-amber-300',
    icon: Clock,
  },
  under_review: {
    label: 'Under Review',
    classes: 'border-blue-400/35 bg-blue-500/15 text-blue-300',
    icon: Eye,
  },
  verified: {
    label: 'Verified Player',
    classes:
      'border-emerald-400/45 bg-emerald-500/20 text-emerald-300 shadow-[0_0_16px_-4px_rgba(16,185,129,0.55)]',
    icon: BadgeCheck,
  },
  resubmission_required: {
    label: 'Resubmission Required',
    classes: 'border-amber-400/40 bg-amber-500/15 text-amber-200',
    icon: AlertTriangle,
  },
  rejected: {
    label: 'Rejected',
    classes: 'border-rose-400/35 bg-rose-500/15 text-rose-300',
    icon: XCircle,
  },
};

export function VerificationStatusBadge({ status }: VerificationStatusBadgeProps) {
  const item = config[status] ?? config.not_requested;
  const Icon = item.icon;

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${item.classes}`}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" />
      <span>{item.label}</span>
    </span>
  );
}

