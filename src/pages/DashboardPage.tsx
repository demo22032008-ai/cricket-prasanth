import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  Activity,
  ArrowUpRight,
  CalendarDays,
  CheckCircle2,
  Clock,
  Shield,
  Trophy,
  Users,
} from 'lucide-react';
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { GlassCard } from '@/components/ui/GlassCard';
import { PrimaryButton } from '@/components/ui/PrimaryButton';
import { AdminRequestCard } from '@/components/admin/AdminRequestCard';
import { TeamLeaderRequestCard } from '@/components/teams/TeamLeaderRequestCard';
import { PlayerInvitationsCard } from '@/components/teams/PlayerInvitationsCard';
import { useAuth } from '@/hooks/useAuth';
import { calculateAge } from '@/utils/player';

const kpiCards = [
  {
    label: 'Account Status',
    value: 'Active',
    subtext: 'Firebase Auth connected',
    icon: CheckCircle2,
    glow: 'emerald' as const,
    accent: 'text-emerald-400 bg-emerald-500/15 border-emerald-400/25',
  },
  {
    label: 'Tournaments',
    value: '0',
    subtext: 'Module unlocks in Stage 2',
    icon: Trophy,
    glow: 'teal' as const,
    accent: 'text-teal-400 bg-teal-500/15 border-teal-400/25',
  },
  {
    label: 'Squads Joined',
    value: '0',
    subtext: 'Team management pending',
    icon: Users,
    glow: 'blue' as const,
    accent: 'text-blue-400 bg-blue-500/15 border-blue-400/25',
  },
  {
    label: 'Upcoming Fixtures',
    value: '0',
    subtext: 'Scheduler ready for Stage 2',
    icon: CalendarDays,
    glow: 'emerald' as const,
    accent: 'text-emerald-400 bg-emerald-500/15 border-emerald-400/25',
  },
];

const roadmapItems = [
  {
    title: 'Tournament Creation & Brackets',
    description: 'Configure league formats, overs, grounds, and knockout trees.',
    stage: 'Planned',
  },
  {
    title: 'Team & Squad Management',
    description: 'Build rosters, assign captains, and manage squad transfers.',
    stage: 'Planned',
  },
  {
    title: 'Player Verification & Permissions',
    description: 'Role-based organizer controls and verified player IDs.',
    stage: 'Planned',
  },
];

export function DashboardPage() {
  const { user, profile } = useAuth();
  const displayName = profile?.displayName ?? user?.displayName ?? 'Cricket Player';
  const dynamicAge = calculateAge(profile?.dateOfBirth);

  return (
    <DashboardLayout>
      <div className="space-y-6">
        {/* Welcome Banner */}
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35 }}
        >
          <GlassCard className="p-6 sm:p-7" glow="emerald">
            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
              <div>
                <div className="inline-flex items-center gap-2 rounded-full border border-emerald-400/25 bg-emerald-500/10 px-3 py-1 text-xs font-medium text-emerald-300">
                  <Activity className="h-3.5 w-3.5" />
                  <span>Sports Command Center</span>
                </div>
                <h1 className="mt-3 font-display text-2xl font-bold text-white sm:text-3xl">
                  Welcome, {displayName}
                </h1>
                <p className="mt-1 text-sm text-slate-400">
                  Your foundation workspace is live. Manage your cricket profile while upcoming
                  tournament modules are being prepared.
                </p>
              </div>

              <Link to="/profile" className="shrink-0">
                <PrimaryButton rightIcon={<ArrowUpRight className="h-4 w-4" />}>
                  Edit Profile
                </PrimaryButton>
              </Link>
            </div>
          </GlassCard>
        </motion.div>

        {/* KPI Grid */}
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {kpiCards.map((card, index) => {
            const Icon = card.icon;
            return (
              <GlassCard
                key={card.label}
                hoverEffect
                glow={card.glow}
                initial={{ opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.3, delay: index * 0.05 }}
                className="p-5"
              >
                <div className="flex items-start justify-between">
                  <div>
                    <p className="text-xs font-medium text-slate-400">{card.label}</p>
                    <p className="mt-2 font-display text-2xl font-bold text-white">
                      {card.value}
                    </p>
                  </div>
                  <div
                    className={`flex h-10 w-10 items-center justify-center rounded-xl border ${card.accent}`}
                  >
                    <Icon className="h-5 w-5" />
                  </div>
                </div>
                <p className="mt-3 text-xs text-slate-500">{card.subtext}</p>
              </GlassCard>
            );
          })}
        </div>

        {/* Lower Split: Profile Summary & Roadmap */}
        <div className="grid gap-6 lg:grid-cols-12">
          <GlassCard className="p-6 lg:col-span-7" glow="teal">
            <div className="flex items-center justify-between border-b border-white/10 pb-4">
              <div className="flex items-center gap-2.5">
                <Shield className="h-5 w-5 text-teal-400" />
                <h2 className="font-display text-lg font-bold text-white">
                  Upcoming Platform Modules
                </h2>
              </div>
              <span className="rounded-full border border-white/10 bg-white/5 px-2.5 py-1 text-[11px] font-medium text-slate-300">
                Foundation Stage
              </span>
            </div>

            <div className="mt-4 space-y-3">
              {roadmapItems.map((item) => (
                <div
                  key={item.title}
                  className="flex flex-col justify-between gap-2 rounded-xl border border-white/10 bg-white/[0.02] p-4 sm:flex-row sm:items-center"
                >
                  <div>
                    <h3 className="text-sm font-semibold text-white">{item.title}</h3>
                    <p className="mt-0.5 text-xs text-slate-400">{item.description}</p>
                  </div>
                  <span className="inline-flex w-fit items-center gap-1.5 rounded-lg border border-blue-400/25 bg-blue-500/10 px-2.5 py-1 text-[11px] font-medium text-blue-300">
                    <Clock className="h-3 w-3" />
                    {item.stage}
                  </span>
                </div>
              ))}
            </div>
          </GlassCard>

          <GlassCard className="p-6 lg:col-span-5" glow="blue">
            <h2 className="font-display text-lg font-bold text-white">Player Snapshot</h2>
            <p className="mt-1 text-xs text-slate-400">
              Synced from your CricPulse account profile.
            </p>

            <dl className="mt-5 space-y-3 text-sm">
              <div className="flex items-center justify-between rounded-xl border border-white/10 bg-white/[0.02] px-4 py-2.5">
                <dt className="text-slate-400">Player ID</dt>
                <dd className="font-mono font-semibold text-emerald-300">
                  {profile?.playerId ?? '—'}
                </dd>
              </div>
              <div className="flex items-center justify-between rounded-xl border border-white/10 bg-white/[0.02] px-4 py-2.5">
                <dt className="text-slate-400">Role</dt>
                <dd className="font-medium capitalize text-emerald-400">
                  {profile?.role ?? 'user'}
                </dd>
              </div>
              <div className="flex items-center justify-between rounded-xl border border-white/10 bg-white/[0.02] px-4 py-2.5">
                <dt className="text-slate-400">Verification</dt>
                <dd className="font-medium capitalize text-blue-300">
                  {(profile?.verificationStatus ?? 'not_requested').replace('_', ' ')}
                </dd>
              </div>
              <div className="flex items-center justify-between rounded-xl border border-white/10 bg-white/[0.02] px-4 py-2.5">
                <dt className="text-slate-400">Age</dt>
                <dd className="font-medium text-slate-200">
                  {dynamicAge !== null ? `${dynamicAge} years` : 'Not set'}
                </dd>
              </div>
              <div className="flex items-center justify-between rounded-xl border border-white/10 bg-white/[0.02] px-4 py-2.5">
                <dt className="text-slate-400">Hometown</dt>
                <dd className="font-medium text-slate-200">{profile?.hometown || 'Not set'}</dd>
              </div>
            </dl>

            <div className="mt-5">
              <Link to="/profile">
                <PrimaryButton variant="secondary" fullWidth>
                  Update Cricket Preferences
                </PrimaryButton>
              </Link>
            </div>
          </GlassCard>
        </div>

        {/* Team Leader & Invitations Section */}
        <div className="grid gap-6 lg:grid-cols-2">
          <TeamLeaderRequestCard />
          <PlayerInvitationsCard />
        </div>

        {/* Admin Access Request Section (visible to normal users) */}
        <AdminRequestCard />
      </div>
    </DashboardLayout>
  );
}

