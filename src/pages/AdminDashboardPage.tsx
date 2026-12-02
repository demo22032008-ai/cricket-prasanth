import { useCallback, useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { httpsCallable } from 'firebase/functions';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import {
  Activity,
  AlertCircle,
  BadgeCheck,
  Check,
  Clock,
  RefreshCw,
  Shield,
  ShieldAlert,
  ShieldOff,
  Trophy,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { db, functions } from '@/config/firebase';
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { GlassCard } from '@/components/ui/GlassCard';
import { PrimaryButton } from '@/components/ui/PrimaryButton';
import { LoadingSpinner } from '@/components/ui/LoadingSpinner';
import { VerificationReviewPanel } from '@/components/admin/VerificationReviewPanel';
import { TeamLeaderRequestsPanel } from '@/components/admin/TeamLeaderRequestsPanel';
import { useAuth } from '@/hooks/useAuth';
import type { AdminRequest, AuditLogEntry, UserProfile } from '@/types';

interface AdminStats {
  totalUsers: number;
  verifiedPlayers: number;
  pendingVerifications: number;
  totalTournaments: number;
  totalTeams: number;
  pendingTeamRequests: number;
  pendingAdminRequests: number;
  recentActivity: AuditLogEntry[];
}

const initialStats: AdminStats = {
  totalUsers: 0,
  verifiedPlayers: 0,
  pendingVerifications: 0,
  totalTournaments: 0,
  totalTeams: 0,
  pendingTeamRequests: 0,
  pendingAdminRequests: 0,
  recentActivity: [],
};

export function AdminDashboardPage() {
  const { user, claimRole, permissions, hasPermission, isProAdmin } = useAuth();

  const [stats, setStats] = useState<AdminStats>(initialStats);
  const [loadingStats, setLoadingStats] = useState(true);
  const [statsError, setStatsError] = useState<string | null>(null);

  const [pendingRequests, setPendingRequests] = useState<AdminRequest[]>([]);
  const [activeAdmins, setActiveAdmins] = useState<UserProfile[]>([]);
  const [actionLoadingId, setActionLoadingId] = useState<string | null>(null);
  const [actionBanner, setActionBanner] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const loadStats = useCallback(async () => {
    if (!functions) {
      setStatsError('Firebase Functions is not configured.');
      setLoadingStats(false);
      return;
    }

    setLoadingStats(true);
    setStatsError(null);
    try {
      const getStatsFn = httpsCallable<undefined, AdminStats>(
        functions,
        'getAdminDashboardStats'
      );
      const result = await getStatsFn();
      setStats(result.data);
    } catch (err) {
      setStatsError(
        err instanceof Error
          ? err.message
          : 'Unable to load admin metrics. Ensure Cloud Functions are deployed.'
      );
    } finally {
      setLoadingStats(false);
    }
  }, []);

  useEffect(() => {
    loadStats();
  }, [loadStats]);

  // Listen to pending admin requests & active admins only for Pro Admin
  useEffect(() => {
    if (!db || !isProAdmin) return;

    const reqQuery = query(
      collection(db, 'adminRequests'),
      where('status', '==', 'pending')
    );

    const unsubReqs = onSnapshot(reqQuery, (snap) => {
      const list = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<AdminRequest, 'id'>),
      }));
      setPendingRequests(list);
    });

    const adminsQuery = query(
      collection(db, 'users'),
      where('role', 'in', ['verification_admin', 'tournament_admin', 'pro_admin'])
    );

    const unsubAdmins = onSnapshot(adminsQuery, (snap) => {
      const list = snap.docs.map((d) => d.data() as UserProfile);
      setActiveAdmins(list);
    });

    return () => {
      unsubReqs();
      unsubAdmins();
    };
  }, [isProAdmin]);

  const handleApprove = async (requestId: string) => {
    if (!functions) return;
    setActionLoadingId(requestId);
    setActionError(null);
    setActionBanner(null);
    try {
      const fn = httpsCallable(functions, 'approveAdminRequest');
      await fn({ requestId });
      setActionBanner('Admin request approved and permissions assigned via Cloud Functions.');
      await loadStats();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to approve request.');
    } finally {
      setActionLoadingId(null);
    }
  };

  const handleReject = async (requestId: string) => {
    if (!functions) return;
    setActionLoadingId(requestId);
    setActionError(null);
    setActionBanner(null);
    try {
      const fn = httpsCallable(functions, 'rejectAdminRequest');
      await fn({ requestId });
      setActionBanner('Admin request declined and user notified.');
      await loadStats();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to reject request.');
    } finally {
      setActionLoadingId(null);
    }
  };

  const handleRevoke = async (targetUid: string) => {
    if (!functions) return;
    setActionLoadingId(targetUid);
    setActionError(null);
    setActionBanner(null);
    try {
      const fn = httpsCallable(functions, 'revokeAdminAccess');
      await fn({ targetUid });
      setActionBanner('Admin permissions revoked and logged.');
      await loadStats();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to revoke permissions.');
    } finally {
      setActionLoadingId(null);
    }
  };

  const kpiCards = [
    {
      label: 'Total Users',
      value: stats.totalUsers,
      icon: Users,
      visible:
        hasPermission('users.manage') ||
        hasPermission('player.verify') ||
        hasPermission('system.monitor'),
      accent: 'text-emerald-400 bg-emerald-500/15 border-emerald-400/25',
    },
    {
      label: 'Verified Players',
      value: stats.verifiedPlayers,
      icon: BadgeCheck,
      visible: hasPermission('player.verify') || hasPermission('users.manage'),
      accent: 'text-teal-400 bg-teal-500/15 border-teal-400/25',
    },
    {
      label: 'Pending Verifications',
      value: stats.pendingVerifications,
      icon: UserCheck,
      visible: hasPermission('player.verify'),
      accent: 'text-blue-400 bg-blue-500/15 border-blue-400/25',
    },
    {
      label: 'Total Tournaments',
      value: stats.totalTournaments,
      icon: Trophy,
      visible: hasPermission('tournament.create') || hasPermission('tournament.manage'),
      accent: 'text-emerald-400 bg-emerald-500/15 border-emerald-400/25',
    },
    {
      label: 'Total Teams',
      value: stats.totalTeams,
      icon: Shield,
      visible: hasPermission('team.verify') || hasPermission('tournament.manage'),
      accent: 'text-teal-400 bg-teal-500/15 border-teal-400/25',
    },
    {
      label: 'Pending Team Requests',
      value: stats.pendingTeamRequests,
      icon: Clock,
      visible: hasPermission('team.verify'),
      accent: 'text-blue-400 bg-blue-500/15 border-blue-400/25',
    },
    {
      label: 'Pending Admin Requests',
      value: stats.pendingAdminRequests,
      icon: ShieldAlert,
      visible: hasPermission('admins.manage'),
      accent: 'text-amber-400 bg-amber-500/15 border-amber-400/25',
    },
  ].filter((c) => c.visible);

  return (
    <DashboardLayout>
      <div className="space-y-6">
        {/* Header */}
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35 }}
        >
          <GlassCard className="p-6" glow="emerald">
            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
              <div>
                <div className="inline-flex items-center gap-2 rounded-full border border-emerald-400/30 bg-emerald-500/15 px-3 py-1 text-xs font-semibold capitalize text-emerald-300">
                  <Shield className="h-3.5 w-3.5" />
                  <span>{claimRole.replace('_', ' ')}</span>
                </div>
                <h1 className="mt-3 font-display text-2xl font-bold text-white sm:text-3xl">
                  Admin Command Center
                </h1>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {permissions.map((perm) => (
                    <span
                      key={perm}
                      className="rounded-md border border-white/10 bg-white/5 px-2 py-0.5 font-mono text-[10px] text-teal-300"
                    >
                      {perm}
                    </span>
                  ))}
                </div>
              </div>

              <PrimaryButton
                variant="secondary"
                size="sm"
                onClick={loadStats}
                loading={loadingStats}
                leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
              >
                Refresh Metrics
              </PrimaryButton>
            </div>
          </GlassCard>
        </motion.div>

        {statsError && (
          <div className="flex items-start gap-2.5 rounded-2xl border border-amber-400/30 bg-amber-500/10 p-4 text-xs text-amber-200">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
            <span>{statsError}</span>
          </div>
        )}

        {actionBanner && (
          <div className="rounded-2xl border border-emerald-400/30 bg-emerald-500/10 p-4 text-xs font-medium text-emerald-300">
            {actionBanner}
          </div>
        )}

        {actionError && (
          <div className="rounded-2xl border border-rose-400/30 bg-rose-500/10 p-4 text-xs font-medium text-rose-300">
            {actionError}
          </div>
        )}

        {/* KPI Cards */}
        {loadingStats ? (
          <GlassCard className="p-10">
            <LoadingSpinner label="Loading admin telemetry..." />
          </GlassCard>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {kpiCards.map((card) => {
              const Icon = card.icon;
              return (
                <GlassCard key={card.label} hoverEffect glow="teal" className="p-5">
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
                </GlassCard>
              );
            })}
          </div>
        )}

        {/* Verification Admin: Player Verification Queue */}
        {hasPermission('player.verify') && <VerificationReviewPanel />}

        {/* Tournament Admin: Team Leader Requests */}
        {(hasPermission('team.verify') || hasPermission('tournament.manage')) && (
          <TeamLeaderRequestsPanel />
        )}

        {/* Pro Admin: Pending Admin Requests & Active Admins */}
        {hasPermission('admins.manage') && (
          <div className="grid gap-6 lg:grid-cols-12">
            <GlassCard className="p-6 lg:col-span-7" glow="emerald">
              <div className="flex items-center justify-between border-b border-white/10 pb-4">
                <h2 className="font-display text-lg font-bold text-white">
                  Pending Admin Requests
                </h2>
                <span className="rounded-full border border-white/10 bg-white/5 px-2.5 py-0.5 text-xs text-slate-300">
                  {pendingRequests.length} pending
                </span>
              </div>

              {pendingRequests.length === 0 ? (
                <p className="py-8 text-center text-sm text-slate-400">
                  No pending admin requests at the moment.
                </p>
              ) : (
                <div className="mt-4 space-y-3">
                  {pendingRequests.map((req) => (
                    <div
                      key={req.id}
                      className="flex flex-col justify-between gap-3 rounded-xl border border-white/10 bg-white/[0.03] p-4 sm:flex-row sm:items-center"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-white">
                          {req.displayName}{' '}
                          <span className="font-mono text-xs text-emerald-400">
                            ({req.playerId})
                          </span>
                        </p>
                        <p className="text-xs text-slate-400">{req.email}</p>
                        <p className="mt-1 text-xs text-teal-300 capitalize">
                          Requested: {req.requestedRole.replace('_', ' ')}
                        </p>
                        <p className="mt-1 text-xs text-slate-300">{req.reason}</p>
                      </div>

                      <div className="flex shrink-0 items-center gap-2">
                        <PrimaryButton
                          size="sm"
                          loading={actionLoadingId === req.id}
                          onClick={() => handleApprove(req.id)}
                          leftIcon={<Check className="h-3.5 w-3.5" />}
                        >
                          Approve
                        </PrimaryButton>
                        <PrimaryButton
                          size="sm"
                          variant="danger"
                          disabled={actionLoadingId === req.id}
                          onClick={() => handleReject(req.id)}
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

            <GlassCard className="p-6 lg:col-span-5" glow="blue">
              <div className="flex items-center justify-between border-b border-white/10 pb-4">
                <h2 className="font-display text-lg font-bold text-white">Active Admins</h2>
                <span className="rounded-full border border-white/10 bg-white/5 px-2.5 py-0.5 text-xs text-slate-300">
                  {activeAdmins.length}
                </span>
              </div>

              {activeAdmins.length === 0 ? (
                <p className="py-8 text-center text-sm text-slate-400">No active admins found.</p>
              ) : (
                <div className="mt-4 space-y-3">
                  {activeAdmins.map((adm) => {
                    const isSelf = adm.uid === user?.uid;
                    return (
                      <div
                        key={adm.uid}
                        className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-white/[0.03] p-3.5"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-white">
                            {adm.displayName}
                          </p>
                          <p className="truncate text-xs capitalize text-emerald-400">
                            {adm.role.replace('_', ' ')}
                          </p>
                        </div>

                        {!isSelf && (
                          <PrimaryButton
                            size="sm"
                            variant="danger"
                            loading={actionLoadingId === adm.uid}
                            onClick={() => handleRevoke(adm.uid)}
                            leftIcon={<ShieldOff className="h-3.5 w-3.5" />}
                          >
                            Revoke
                          </PrimaryButton>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </GlassCard>
          </div>
        )}

        {/* Recent Admin Activity (Audit Log) */}
        {(isProAdmin || hasPermission('system.monitor')) && (
          <GlassCard className="p-6" glow="teal">
            <div className="flex items-center gap-2 border-b border-white/10 pb-4">
              <Activity className="h-5 w-5 text-teal-400" />
              <h2 className="font-display text-lg font-bold text-white">
                Recent Admin Activity (Audit Log)
              </h2>
            </div>

            {stats.recentActivity.length === 0 ? (
              <p className="py-8 text-center text-sm text-slate-400">
                No privileged admin actions recorded yet.
              </p>
            ) : (
              <div className="mt-4 space-y-2.5">
                {stats.recentActivity.map((log) => (
                  <div
                    key={log.id}
                    className="flex flex-col justify-between gap-1 rounded-xl border border-white/10 bg-white/[0.02] px-4 py-3 text-xs sm:flex-row sm:items-center"
                  >
                    <div>
                      <span className="font-mono font-semibold text-emerald-300">
                        {log.action}
                      </span>
                      <span className="mx-2 text-slate-600">•</span>
                      <span className="text-slate-300">
                        by {log.actorEmail || 'Pro Admin'} → target {log.targetUid}
                      </span>
                    </div>
                    <span className="text-slate-500">
                      {log.createdAt ? new Date(log.createdAt).toLocaleString() : '—'}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </GlassCard>
        )}
      </div>
    </DashboardLayout>
  );
}

