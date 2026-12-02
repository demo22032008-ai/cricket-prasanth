import { FileText } from 'lucide-react';
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { GlassCard } from '@/components/ui/GlassCard';

export function TermsPage() {
  return (
    <DashboardLayout>
      <GlassCard className="p-6 sm:p-8 space-y-5" glow="teal">
        <div className="flex items-center gap-2.5 border-b border-slate-200/80 pb-4 dark:border-white/10">
          <FileText className="h-5 w-5 text-emerald-500" />
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
            Terms and Conditions
          </h1>
        </div>

        <div className="space-y-4 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
          <section>
            <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
              1. Community Conduct &amp; Authentic Profiles
            </h2>
            <p className="mt-1 text-xs sm:text-sm">
              Players must provide accurate personal and cricket information. Impersonation or
              falsified profiles may result in verification rejection or account suspension.
            </p>
          </section>

          <section>
            <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
              2. Privacy &amp; Data Protection
            </h2>
            <p className="mt-1 text-xs sm:text-sm">
              Your email address, phone number, and date of birth are stored privately in
              Firestore and are never displayed on public player cards or QR links. We do not
              collect Aadhaar numbers or government ID images.
            </p>
          </section>

          <section>
            <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
              3. Roles &amp; Verification
            </h2>
            <p className="mt-1 text-xs sm:text-sm">
              Only authorized Admins can approve player verification status or grant Team Leader
              permissions. Users cannot modify their own role or verification status.
            </p>
          </section>
        </div>
      </GlassCard>
    </DashboardLayout>
  );
}

