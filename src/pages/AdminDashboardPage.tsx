import { Shield } from 'lucide-react';
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { GlassCard } from '@/components/ui/GlassCard';
import { VerificationReviewPanel } from '@/components/admin/VerificationReviewPanel';
import { TeamLeaderRequestsPanel } from '@/components/admin/TeamLeaderRequestsPanel';

export function AdminDashboardPage() {
  return (
    <DashboardLayout>
      <div className="space-y-6">
        <GlassCard className="p-6" glow="emerald">
          <div className="inline-flex items-center gap-2 rounded-full border border-emerald-400/30 bg-emerald-500/15 px-3 py-1 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
            <Shield className="h-3.5 w-3.5" />
            <span>Admin Panel</span>
          </div>
          <h1 className="mt-3 font-display text-2xl font-bold text-slate-900 dark:text-white sm:text-3xl">
            Community Moderation &amp; Verification
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Review player verification requests and approve Town Team Leaders.
          </p>
        </GlassCard>

        <VerificationReviewPanel />
        <TeamLeaderRequestsPanel />
      </div>
    </DashboardLayout>
  );
}
