import { AlertCircle, BadgeCheck, Clock, ShieldAlert, XCircle } from 'lucide-react';
import type { VerificationStatus } from '@/types';

interface VerificationStatusBadgeProps {
  status: VerificationStatus;
}

const config: Record<
  VerificationStatus,
  { label: string; classes: string; icon: typeof BadgeCheck }
> = {
  not_verified: {
    label: 'Incomplete',
    classes:
      'border-slate-300 bg-slate-100 text-slate-700 dark:border-slate-500/35 dark:bg-white/5 dark:text-slate-300',
    icon: ShieldAlert,
  },
  not_requested: {
    label: 'Incomplete',
    classes:
      'border-slate-300 bg-slate-100 text-slate-700 dark:border-slate-500/35 dark:bg-white/5 dark:text-slate-300',
    icon: ShieldAlert,
  },
  pending: {
    label: 'Pending',
    classes:
      'border-amber-300 bg-amber-50 text-amber-700 dark:border-amber-400/35 dark:bg-amber-500/15 dark:text-amber-300',
    icon: Clock,
  },
  verified: {
    label: 'Verified',
    classes:
      'border-emerald-400/50 bg-emerald-500/15 text-emerald-700 dark:border-emerald-400/45 dark:bg-emerald-500/20 dark:text-emerald-300 shadow-[0_0_16px_-4px_rgba(16,185,129,0.4)]',
    icon: BadgeCheck,
  },
  rejected: {
    label: 'Rejected',
    classes:
      'border-rose-300 bg-rose-50 text-rose-700 dark:border-rose-400/35 dark:bg-rose-500/15 dark:text-rose-300',
    icon: XCircle,
  },
  resubmission_required: {
    label: 'Resubmission',
    classes:
      'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-400/40 dark:bg-amber-500/15 dark:text-amber-200',
    icon: AlertCircle,
  },
};

export function VerificationStatusBadge({ status }: VerificationStatusBadgeProps) {
  const item = config[status] ?? config.not_verified;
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
