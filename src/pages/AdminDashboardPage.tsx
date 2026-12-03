import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { httpsCallable } from 'firebase/functions';
import {
  addDoc,
  collection,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  setDoc,
  updateDoc,
  serverTimestamp,
} from 'firebase/firestore';
import {
  AlertCircle,
  BadgeCheck,
  Camera,
  Check,
  CheckCircle2,
  Clock,
  CreditCard,
  Edit3,
  ExternalLink,
  Eye,
  Plus,
  QrCode,
  RefreshCw,
  Search,
  Shield,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { db, functions } from '@/config/firebase';
import { uploadProfileImageToCloudinary } from '@/config/cloudinary';
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { GlassCard } from '@/components/ui/GlassCard';
import { PrimaryButton } from '@/components/ui/PrimaryButton';
import { UserAvatar } from '@/components/ui/UserAvatar';
import { VerificationStatusBadge } from '@/components/ui/VerificationStatusBadge';
import { AadhaarReviewPanel } from '@/components/admin/AadhaarReviewPanel';
import { PrivateUserInspectorModal } from '@/components/admin/PrivateUserInspectorModal';
import {
  PlayerActionButtons,
  getAvailablePlayerActions,
} from '@/components/admin/PlayerActionButtons';
import { useAuth } from '@/hooks/useAuth';
import { formatKolkataDateTime } from '@/utils/player';
import {
  getPaymentStatusDisplay,
  isPaymentApproved,
  resolvePaymentScreenshotUrl,
} from '@/utils/payment';
import type {
  CricketRole,
  CricketTeam,
  PublicPlayerProfile,
  SiteConfig,
  TeamLeaderRequest,
  TeamMembershipChangeRequest,
  TeamPaymentRecord,
  UserProfile,
} from '@/types';

type AdminTab =
  | 'players'
  | 'leader_requests'
  | 'teams'
  | 'membership_requests'
  | 'payments'
  | 'aadhaar'
  | 'history'
  | 'content';

interface AuditHistoryItem {
  id: string;
  action: string;
  actorEmail?: string;
  targetId?: string;
  details?: Record<string, unknown>;
}

const roleOptions: CricketRole[] = [
  'Batsman',
  'Bowler',
  'All-rounder',
  'Wicketkeeper',
  'Spinner',
];

export function AdminDashboardPage() {
  const { user, isAadhaarVerifier } = useAuth();
  const photoInputRef = useRef<HTMLInputElement>(null);

  const [tab, setTab] = useState<AdminTab>('players');
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [players, setPlayers] = useState<PublicPlayerProfile[]>([]);
  const [teams, setTeams] = useState<CricketTeam[]>([]);
  const [leaderRequests, setLeaderRequests] = useState<TeamLeaderRequest[]>([]);
  const [membershipRequests, setMembershipRequests] = useState<TeamMembershipChangeRequest[]>([]);
  const [teamPayments, setTeamPayments] = useState<TeamPaymentRecord[]>([]);
  const [historyLogs, setHistoryLogs] = useState<AuditHistoryItem[]>([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [reasonTarget, setReasonTarget] = useState<{
    playerId: string;
    displayName: string;
    status: 'rejected' | 'resubmission_required';
  } | null>(null);
  const [teamReasonTarget, setTeamReasonTarget] = useState<{
    teamId: string;
    teamName: string;
    status: 'rejected' | 'resubmission_required';
  } | null>(null);
  const [reviewReason, setReviewReason] = useState('');
  const [teamCreationFeeInr, setTeamCreationFeeInr] = useState(499);
  const [teamCreationQrUrl, setTeamCreationQrUrl] = useState<string | null>(null);
  const [teamCreationPaymentInstructions, setTeamCreationPaymentInstructions] = useState('');
  const [uploadingAdminQr, setUploadingAdminQr] = useState(false);
  const adminQrInputRef = useRef<HTMLInputElement>(null);
  const [inspectingTeamPayment, setInspectingTeamPayment] = useState<TeamPaymentRecord | null>(
    null
  );
  const [inspectingPaymentScreenshotUrl, setInspectingPaymentScreenshotUrl] = useState<
    string | null
  >(null);
  const [loadingPaymentScreenshot, setLoadingPaymentScreenshot] = useState(false);
  const [teamPaymentReasonTarget, setTeamPaymentReasonTarget] = useState<{
    payment: TeamPaymentRecord;
    decision: 'rejected' | 'resubmission_required';
  } | null>(null);
  const [teamPaymentReason, setTeamPaymentReason] = useState('');
  const [inspectUid, setInspectUid] = useState<string | null>(null);

  // Create Admin Player Modal
  const [showCreatePlayer, setShowCreatePlayer] = useState(false);
  const [newPlayerName, setNewPlayerName] = useState('');
  const [newPlayerTown, setNewPlayerTown] = useState('');
  const [newPlayerPhoto, setNewPlayerPhoto] = useState<string | null>(null);
  const [newPlayerRoles, setNewPlayerRoles] = useState<CricketRole[]>([]);
  const [newPlayerTeamId, setNewPlayerTeamId] = useState('');

  // Edit Player Modal
  const [editingPlayer, setEditingPlayer] = useState<PublicPlayerProfile | null>(null);
  const [editPlayerName, setEditPlayerName] = useState('');
  const [editPlayerTown, setEditPlayerTown] = useState('');

  // Create / Edit Team Modal
  const [showTeamForm, setShowTeamForm] = useState(false);
  const [editTeamId, setEditTeamId] = useState<string | undefined>(undefined);
  const [teamName, setTeamName] = useState('');
  const [teamTown, setTeamTown] = useState('');
  const [teamLeaderUid, setTeamLeaderUid] = useState('');

  // Site Content State
  const [websiteName, setWebsiteName] = useState('Cricket Community');
  const [welcomeMessage, setWelcomeMessage] = useState(
    'Connect with local cricket players, verified teams, and community tournaments.'
  );
  const [aboutText, setAboutText] = useState('');
  const [termsText, setTermsText] = useState('');

  const [actionId, setActionId] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!db) return;

    const unsubU = onSnapshot(
      collection(db, 'users'),
      (snap) => {
        setUsers(snap.docs.map((d) => d.data() as UserProfile));
      },
      (err) => setError(err.message || 'Failed to load users.')
    );
    const unsubP = onSnapshot(
      collection(db, 'publicPlayers'),
      (snap) => {
        setPlayers(snap.docs.map((d) => d.data() as PublicPlayerProfile));
      },
      (err) => setError(err.message || 'Failed to load players.')
    );
    const unsubT = onSnapshot(
      collection(db, 'teams'),
      (snap) => {
        setTeams(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<CricketTeam, 'id'>) }))
        );
      },
      (err) => setError(err.message || 'Failed to load teams.')
    );
    const unsubCfg = onSnapshot(
      doc(db, 'siteConfig', 'public'),
      (snap) => {
        if (snap.exists()) {
          const cfg = snap.data() as SiteConfig;
          if (cfg.websiteName) setWebsiteName(cfg.websiteName);
          if (cfg.welcomeMessage) setWelcomeMessage(cfg.welcomeMessage);
          if (cfg.aboutText) setAboutText(cfg.aboutText);
          if (cfg.termsText) setTermsText(cfg.termsText);
          if (typeof cfg.teamCreationFeeInr === 'number' && cfg.teamCreationFeeInr >= 0) {
            setTeamCreationFeeInr(cfg.teamCreationFeeInr);
          }
          setTeamCreationQrUrl(cfg.teamCreationQrUrl ?? null);
          setTeamCreationPaymentInstructions(cfg.teamCreationPaymentInstructions ?? '');
        }
      },
      () => {}
    );
    const unsubLR = onSnapshot(
      collection(db, 'teamLeaderRequests'),
      (snap) => {
        setLeaderRequests(snap.docs.map((d) => d.data() as TeamLeaderRequest));
      },
      () => {}
    );
    const unsubMR = onSnapshot(
      collection(db, 'teamMembershipRequests'),
      (snap) => {
        setMembershipRequests(snap.docs.map((d) => d.data() as TeamMembershipChangeRequest));
      },
      () => {}
    );
    const unsubPay = onSnapshot(
      query(collection(db, 'teamPayments'), orderBy('submittedAt', 'desc')),
      (snap) => {
        setTeamPayments(snap.docs.map((d) => d.data() as TeamPaymentRecord));
      },
      () => {}
    );
    const unsubHist = onSnapshot(
      query(collection(db, 'auditLogs'), orderBy('createdAt', 'desc'), limit(50)),
      (snap) => {
        setHistoryLogs(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AuditHistoryItem, 'id'>) }))
        );
      },
      () => {}
    );

    return () => {
      unsubU();
      unsubP();
      unsubT();
      unsubCfg();
      unsubLR();
      unsubMR();
      unsubPay();
      unsubHist();
    };
  }, []);

  const mergedPlayers = useMemo(() => {
    const byPlayerId = new Map<string, PublicPlayerProfile>();
    players.forEach((p) => byPlayerId.set(p.playerId, p));
    users.forEach((u) => {
      if (u.playerId && !byPlayerId.has(u.playerId) && u.isActive !== false) {
        byPlayerId.set(u.playerId, {
          uid: u.uid,
          playerId: u.playerId,
          username: u.username ?? '',
          gameName: u.gameName ?? 'Cricket',
          displayName: u.displayName || 'Player',
          photoURL: u.photoURL ?? null,
          hometown: u.hometown ?? '',
          cricketRoles: u.cricketRoles ?? [],
          battingStyle: u.battingStyle ?? '',
          bowlingStyle: u.bowlingStyle ?? '',
          isActive: u.isActive ?? true,
          verificationStatus: u.verificationStatus ?? 'not_verified',
        });
      }
    });
    return Array.from(byPlayerId.values());
  }, [players, users]);

  const filteredPlayers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return mergedPlayers.filter((p) => {
      const matchSearch =
        !q ||
        p.displayName.toLowerCase().includes(q) ||
        p.playerId.toLowerCase().includes(q) ||
        (p.hometown ?? '').toLowerCase().includes(q);
      const matchStatus = statusFilter === 'all' || p.verificationStatus === statusFilter;
      return matchSearch && matchStatus;
    });
  }, [mergedPlayers, search, statusFilter]);

  const handlePhotoUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setActionId('upload-photo');
    try {
      const res = await uploadProfileImageToCloudinary(file, 'cricpulse/profiles');
      setNewPlayerPhoto(res.secureUrl);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Photo upload failed.');
    } finally {
      setActionId(null);
      if (photoInputRef.current) photoInputRef.current.value = '';
    }
  };

  const handleCreatePlayer = async (e: FormEvent) => {
    e.preventDefault();
    if (!functions) return;
    setActionId('create-player');
    setError(null);
    setBanner(null);

    try {
      const fn = httpsCallable(functions, 'adminCreatePlayerProfile');
      await fn({
        displayName: newPlayerName.trim(),
        hometown: newPlayerTown.trim(),
        photoURL: newPlayerPhoto,
        cricketRoles: newPlayerRoles,
        teamId: newPlayerTeamId || undefined,
      });
      setShowCreatePlayer(false);
      setNewPlayerName('');
      setNewPlayerTown('');
      setNewPlayerPhoto(null);
      setNewPlayerRoles([]);
      setNewPlayerTeamId('');
      setBanner('Admin-created player profile added.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create player.');
    } finally {
      setActionId(null);
    }
  };

  const handleVerifyPlayer = async (
    playerId: string,
    status: 'verified' | 'rejected' | 'resubmission_required' | 'not_verified',
    reason = ''
  ) => {
    const targetPlayer = mergedPlayers.find((p) => p.playerId === playerId);
    if (targetPlayer) {
      const allowed = getAvailablePlayerActions(targetPlayer);
      if (status === 'verified' && !allowed.showVerify) {
        setError('This player cannot be verified in their current status.');
        return;
      }
      if (status === 'rejected' && !allowed.showReject) {
        setError('This player cannot be rejected in their current status.');
        return;
      }
      if (status === 'resubmission_required' && !allowed.showResubmit) {
        setError('Resubmission cannot be requested in the player’s current status.');
        return;
      }
    }

    setActionId(playerId);
    setError(null);
    setBanner(null);
    try {
      if (functions && status !== 'resubmission_required') {
        try {
          const fn = httpsCallable(functions, 'adminVerifyPlayer');
          await fn({ playerId, status, reason });
          setReasonTarget(null);
          setReviewReason('');
          setBanner(`Player ${playerId} marked as ${status.replace('_', ' ')}.`);
          return;
        } catch {
          // Fall back to direct Firestore update when Cloud Functions are not deployed
        }
      }

      if (!db) {
        throw new Error('Firebase Firestore is not configured.');
      }

      const targetPlayer = mergedPlayers.find((p) => p.playerId === playerId);
      await setDoc(
        doc(db, 'publicPlayers', playerId),
        {
          ...(targetPlayer ?? { uid: targetPlayer ?? '', playerId, displayName: 'Player' }),
          verificationStatus: status,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );

      if (targetPlayer?.uid && !targetPlayer.uid.startsWith('manual_')) {
        const matchedUser = users.find((u) => u.uid === targetPlayer.uid);
        const shouldSyncAadhaar =
          status === 'verified' &&
          (matchedUser?.aadhaarStatus === 'pending' ||
            matchedUser?.aadhaarStatus === 'under_review');

        await updateDoc(doc(db, 'users', targetPlayer.uid), {
          verificationStatus: status,
          verificationNote: reason.trim(),
          ...(shouldSyncAadhaar ? { aadhaarStatus: 'verified', aadhaarPrivateNote: '' } : {}),
          updatedAt: serverTimestamp(),
        });

        if (shouldSyncAadhaar) {
          await updateDoc(doc(db, 'privateAadhaarVerifications', targetPlayer.uid), {
            status: 'verified',
            privateRejectionReason: '',
            updatedAt: serverTimestamp(),
          }).catch(() => {});
        }
      }

      await addDoc(collection(db, 'auditLogs'), {
        actorUid: user?.uid ?? 'admin',
        actorEmail: user?.email ?? '',
        action: `ADMIN_PLAYER_${status.toUpperCase()}`,
        targetId: playerId,
        details: { reason: reason.trim() },
        createdAt: serverTimestamp(),
      });

      setReasonTarget(null);
      setReviewReason('');
      setBanner(`Player ${playerId} marked as ${status.replace('_', ' ')}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to verify player.');
    } finally {
      setActionId(null);
    }
  };

  const handleLeaderRequestDecision = async (
    req: TeamLeaderRequest,
    decision: 'approved' | 'rejected' | 'resubmission_required',
    note = ''
  ) => {
    if (!db) return;
    setActionId(req.uid);
    setError(null);
    setBanner(null);
    try {
      if (functions) {
        try {
          const fn = httpsCallable(functions, 'reviewTeamLeaderRequest');
          await fn({ targetUid: req.uid, decision, note });
          setBanner(
            decision === 'approved'
              ? `Approved ${req.displayName} as Team Leader.`
              : `Updated Team Leader request for ${req.displayName} to ${decision.replace('_', ' ')}.`
          );
          return;
        } catch (fnErr) {
          const msg = fnErr instanceof Error ? fnErr.message : '';
          if (msg !== 'internal' && !msg.includes('unavailable') && !msg.includes('not-found')) {
            throw fnErr;
          }
        }
      }

      await updateDoc(doc(db, 'teamLeaderRequests', req.uid), {
        status: decision,
        reviewerNote: note.trim(),
        reviewedAt: new Date().toISOString(),
        updatedAt: serverTimestamp(),
      });

      if (decision === 'approved') {
        await updateDoc(doc(db, 'users', req.uid), {
          role: 'team_leader',
          isTeamLeader: true,
          updatedAt: serverTimestamp(),
        });
      }

      await addDoc(collection(db, 'auditLogs'), {
        actorUid: user?.uid ?? 'admin',
        actorEmail: user?.email ?? '',
        action: `TEAM_LEADER_REQUEST_${decision.toUpperCase()}`,
        targetId: req.playerId,
        details: { proposedTeamName: req.proposedTeamName, note: note.trim() },
        createdAt: serverTimestamp(),
      });

      setBanner(
        decision === 'approved'
          ? `Approved ${req.displayName} as Team Leader.`
          : `Updated Team Leader request for ${req.displayName} to ${decision.replace('_', ' ')}.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to process Team Leader request.');
    } finally {
      setActionId(null);
    }
  };

  const handleMembershipRequestDecision = async (
    req: TeamMembershipChangeRequest,
    decision: 'approved' | 'rejected',
    note = ''
  ) => {
    if (!db) return;
    setActionId(req.requestId);
    setError(null);
    setBanner(null);
    try {
      if (functions) {
        try {
          const fn = httpsCallable(functions, 'adminReviewMembershipRequest');
          await fn({ requestId: req.requestId, decision, note });
          setBanner(`Membership ${req.type} request ${decision}.`);
          return;
        } catch (fnErr) {
          const msg = fnErr instanceof Error ? fnErr.message : '';
          if (msg !== 'internal' && !msg.includes('unavailable') && !msg.includes('not-found')) {
            throw fnErr;
          }
        }
      }

      const firestore = db;
      await runTransaction(firestore, async (tx) => {
        const reqRef = doc(firestore, 'teamMembershipRequests', req.requestId);
        const reqSnap = await tx.get(reqRef);
        if (!reqSnap.exists()) throw new Error('Request not found.');
        if (decision === 'rejected') {
          tx.update(reqRef, {
            status: 'rejected',
            reviewerNote: note.trim(),
            reviewedAt: new Date().toISOString(),
          });
          return;
        }

        const oldTeamRef = doc(firestore, 'teams', req.teamId);
        const oldTeamSnap = await tx.get(oldTeamRef);
        const playerRef = doc(firestore, 'publicPlayers', req.playerId);
        const playerSnap = await tx.get(playerRef);
        if (!oldTeamSnap.exists() || !playerSnap.exists()) {
          throw new Error('Team or player record not found.');
        }

        const oldTeam = oldTeamSnap.data() as CricketTeam;
        const pData = playerSnap.data() as PublicPlayerProfile;

        const nextOldRoster = (oldTeam.roster ?? []).filter((m) => m.playerId !== req.playerId);
        const nextOldUids = (oldTeam.rosterUids ?? []).filter((u) => u !== req.playerUid);
        tx.update(oldTeamRef, {
          roster: nextOldRoster,
          rosterUids: nextOldUids,
          updatedAt: serverTimestamp(),
        });

        if (req.type === 'transfer' && req.targetTeamId) {
          const targetRef = doc(firestore, 'teams', req.targetTeamId);
          const targetSnap = await tx.get(targetRef);
          if (!targetSnap.exists()) throw new Error('Target team not found.');
          const targetTeam = targetSnap.data() as CricketTeam;
          const nextRoster = [...(targetTeam.roster ?? [])];
          const nextUids = [...(targetTeam.rosterUids ?? [])];
          if (!nextUids.includes(req.playerUid)) {
            nextRoster.push({
              uid: req.playerUid,
              playerId: pData.playerId,
              displayName: pData.displayName,
              photoURL: pData.photoURL ?? null,
              hometown: pData.hometown ?? '',
              cricketRoles: pData.cricketRoles ?? [],
              verificationStatus: pData.verificationStatus,
              joinedAt: new Date().toISOString(),
            });
            nextUids.push(req.playerUid);
          }
          tx.update(targetRef, {
            roster: nextRoster,
            rosterUids: nextUids,
            updatedAt: serverTimestamp(),
          });
          tx.update(playerRef, {
            teamId: targetTeam.id,
            teamName: targetTeam.name,
            updatedAt: serverTimestamp(),
          });
        } else {
          tx.update(playerRef, {
            teamId: null,
            teamName: null,
            updatedAt: serverTimestamp(),
          });
        }

        tx.update(reqRef, {
          status: 'approved',
          reviewerNote: note.trim(),
          reviewedAt: new Date().toISOString(),
        });
      });

      await addDoc(collection(db, 'auditLogs'), {
        actorUid: user?.uid ?? 'admin',
        actorEmail: user?.email ?? '',
        action: `ADMIN_MEMBERSHIP_${req.type.toUpperCase()}_${decision.toUpperCase()}`,
        targetId: req.playerId,
        details: { teamId: req.teamId, targetTeamId: req.targetTeamId ?? null },
        createdAt: serverTimestamp(),
      });
      setBanner(`Membership ${req.type} request ${decision}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to process membership request.');
    } finally {
      setActionId(null);
    }
  };

  const handleToggleActive = async (player: PublicPlayerProfile) => {
    const nextActive = player.isActive === false;
    setActionId(player.playerId);
    setError(null);
    setBanner(null);
    try {
      if (functions) {
        try {
          const fn = httpsCallable(functions, 'adminUpdatePlayerProfile');
          await fn({
            playerId: player.playerId,
            uid: player.uid,
            isActive: nextActive,
          });
          setBanner(`Updated active status for ${player.displayName}.`);
          return;
        } catch (fnErr) {
          const msg = fnErr instanceof Error ? fnErr.message : '';
          if (msg !== 'internal' && !msg.includes('unavailable') && !msg.includes('not-found')) {
            throw fnErr;
          }
        }
      }

      if (!db) throw new Error('Firestore is not configured.');
      await setDoc(
        doc(db, 'publicPlayers', player.playerId),
        {
          ...(player ?? {}),
          isActive: nextActive,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
      if (player.uid && !player.uid.startsWith('manual_')) {
        await updateDoc(doc(db, 'users', player.uid), {
          isActive: nextActive,
          updatedAt: serverTimestamp(),
        }).catch(() => {});
      }
      await addDoc(collection(db, 'auditLogs'), {
        actorUid: user?.uid ?? 'admin',
        actorEmail: user?.email ?? '',
        action: nextActive ? 'ADMIN_REACTIVATED_PLAYER' : 'ADMIN_DEACTIVATED_PLAYER',
        targetId: player.playerId,
        createdAt: serverTimestamp(),
      });
      setBanner(
        nextActive
          ? `Reactivated ${player.displayName}.`
          : `Deactivated ${player.displayName}.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update player.');
    } finally {
      setActionId(null);
    }
  };

  const handleSaveEditPlayer = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingPlayer) return;
    if (editingPlayer.verificationStatus === 'verified') {
      setError('Verified player details are locked and cannot be edited directly.');
      return;
    }
    setActionId('edit-player');
    setError(null);
    try {
      if (functions) {
        try {
          const fn = httpsCallable(functions, 'adminUpdatePlayerProfile');
          await fn({
            playerId: editingPlayer.playerId,
            uid: editingPlayer.uid,
            displayName: editPlayerName.trim(),
            hometown: editPlayerTown.trim(),
          });
          setEditingPlayer(null);
          setBanner(`Updated profile for ${editPlayerName.trim()}.`);
          return;
        } catch (fnErr) {
          const msg = fnErr instanceof Error ? fnErr.message : '';
          if (msg !== 'internal' && !msg.includes('unavailable') && !msg.includes('not-found')) {
            throw fnErr;
          }
        }
      }

      if (!db) throw new Error('Firestore is not configured.');
      await setDoc(
        doc(db, 'publicPlayers', editingPlayer.playerId),
        {
          displayName: editPlayerName.trim(),
          hometown: editPlayerTown.trim(),
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
      if (editingPlayer.uid && !editingPlayer.uid.startsWith('manual_')) {
        await updateDoc(doc(db, 'users', editingPlayer.uid), {
          displayName: editPlayerName.trim(),
          hometown: editPlayerTown.trim(),
          updatedAt: serverTimestamp(),
        }).catch(() => {});
      }
      setEditingPlayer(null);
      setBanner(`Updated profile for ${editPlayerName.trim()}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update player.');
    } finally {
      setActionId(null);
    }
  };

  const handleSaveTeam = async (e: FormEvent) => {
    e.preventDefault();
    if (!functions) return;
    setActionId('save-team');
    setError(null);
    try {
      const fn = httpsCallable(functions, 'adminManageTeam');
      await fn({
        action: editTeamId ? 'update' : 'create',
        teamId: editTeamId,
        name: teamName.trim(),
        town: teamTown.trim(),
        leaderUid: teamLeaderUid || undefined,
      });
      setShowTeamForm(false);
      setEditTeamId(undefined);
      setTeamName('');
      setTeamTown('');
      setTeamLeaderUid('');
      setBanner('Team saved and Team Leader assigned.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save team.');
    } finally {
      setActionId(null);
    }
  };

  const handleVerifyTeam = async (
    teamId: string,
    status: 'verified' | 'rejected' | 'resubmission_required',
    reason = ''
  ) => {
    setActionId(teamId);
    setError(null);
    setBanner(null);
    try {
      if (functions) {
        try {
          const fn = httpsCallable(functions, 'adminVerifyTeam');
          await fn({ teamId, status, reason });
          setTeamReasonTarget(null);
          setReviewReason('');
          setBanner(`Team status updated to ${status.replace('_', ' ')}.`);
          return;
        } catch (fnErr) {
          const msg = fnErr instanceof Error ? fnErr.message : '';
          if (msg !== 'internal' && !msg.includes('unavailable') && !msg.includes('not-found')) {
            throw fnErr;
          }
        }
      }

      if (!db) {
        throw new Error('Firebase Firestore is not configured.');
      }

      const targetTeam = teams.find((t) => t.id === teamId);
      const nextTeamStatus =
        status === 'verified'
          ? 'Verified'
          : status === 'rejected'
            ? 'Rejected'
            : isPaymentApproved(targetTeam?.paymentStatus)
              ? 'Active'
              : 'Payment Pending';

      await updateDoc(doc(db, 'teams', teamId), {
        verificationStatus: status,
        teamStatus: nextTeamStatus,
        verificationNote: reason.trim(),
        updatedAt: serverTimestamp(),
      });
      await addDoc(collection(db, 'auditLogs'), {
        actorUid: user?.uid ?? 'admin',
        actorEmail: user?.email ?? '',
        action: `ADMIN_TEAM_${status.toUpperCase()}`,
        targetId: teamId,
        details: { reason: reason.trim(), teamName: targetTeam?.name ?? '' },
        createdAt: serverTimestamp(),
      });
      setTeamReasonTarget(null);
      setReviewReason('');
      setBanner(`Team status updated to ${status.replace('_', ' ')}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to verify team.');
    } finally {
      setActionId(null);
    }
  };

  const handleToggleTeamSuspend = async (t: CricketTeam) => {
    if (!db) return;
    setActionId(t.id);
    setError(null);
    try {
      const nextStatus =
        t.teamStatus === 'Suspended'
          ? t.verificationStatus === 'verified'
            ? 'Verified'
            : isPaymentApproved(t.paymentStatus)
              ? 'Active'
              : 'Payment Pending'
          : 'Suspended';
      await updateDoc(doc(db, 'teams', t.id), {
        teamStatus: nextStatus,
        updatedAt: serverTimestamp(),
      });
      await addDoc(collection(db, 'auditLogs'), {
        actorUid: user?.uid ?? 'admin',
        actorEmail: user?.email ?? '',
        action: `ADMIN_TEAM_STATUS_${nextStatus.toUpperCase()}`,
        targetId: t.id,
        details: { teamName: t.name },
        createdAt: serverTimestamp(),
      });
      setBanner(`Team ${t.name} status updated to ${nextStatus}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update team status.');
    } finally {
      setActionId(null);
    }
  };

  const handleDeleteTeam = async (teamId: string) => {
    if (!functions) return;
    setActionId(teamId);
    try {
      const fn = httpsCallable(functions, 'adminManageTeam');
      await fn({ action: 'delete', teamId });
      setBanner('Team deleted.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete team.');
    } finally {
      setActionId(null);
    }
  };

  const handleAdminQrUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingAdminQr(true);
    setError(null);
    try {
      const res = await uploadProfileImageToCloudinary(file, 'cricpulse/admin-qrs');
      setTeamCreationQrUrl(res.secureUrl);
      setBanner('Team creation UPI QR uploaded. Click "Publish Content & Fee Settings" to save.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to upload QR image.');
    } finally {
      setUploadingAdminQr(false);
      if (adminQrInputRef.current) adminQrInputRef.current.value = '';
    }
  };

  const handleSaveContent = async (e: FormEvent) => {
    e.preventDefault();
    if (!db) return;
    setActionId('save-content');
    setError(null);
    try {
      await setDoc(
        doc(db, 'siteConfig', 'public'),
        {
          websiteName: websiteName.trim(),
          welcomeMessage: welcomeMessage.trim(),
          aboutText: aboutText.trim(),
          termsText: termsText.trim(),
          teamCreationFeeInr: Math.max(0, Number(teamCreationFeeInr) || 0),
          teamCreationQrUrl: teamCreationQrUrl || null,
          teamCreationPaymentInstructions: teamCreationPaymentInstructions.trim(),
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
      setBanner('Site content & team creation QR payment settings updated.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save site content.');
    } finally {
      setActionId(null);
    }
  };

  const handleOpenTeamPaymentScreenshot = async (payment: TeamPaymentRecord) => {
    setInspectingTeamPayment(payment);
    setInspectingPaymentScreenshotUrl(null);
    setLoadingPaymentScreenshot(true);
    try {
      const resolved = await resolvePaymentScreenshotUrl(
        payment.screenshotStoragePath,
        payment.screenshotDataUrl
      );
      setInspectingPaymentScreenshotUrl(resolved);
    } catch {
      setInspectingPaymentScreenshotUrl(null);
    } finally {
      setLoadingPaymentScreenshot(false);
    }
  };

  const handleReviewTeamPayment = async (
    payment: TeamPaymentRecord,
    decision: 'under_review' | 'approved' | 'rejected' | 'resubmission_required',
    reason = ''
  ) => {
    setActionId(payment.paymentId);
    setError(null);
    setBanner(null);
    try {
      if (functions) {
        try {
          const fn = httpsCallable(functions, 'adminReviewTeamPayment');
          await fn({ paymentId: payment.paymentId, decision, reason });
          setTeamPaymentReasonTarget(null);
          setTeamPaymentReason('');
          setBanner(
            `Team creation payment for ${payment.teamName} marked as ${decision.replace('_', ' ')}.`
          );
          return;
        } catch (fnErr) {
          const code = (fnErr as { code?: string })?.code ?? '';
          const msg = fnErr instanceof Error ? fnErr.message : '';
          if (
            !code.includes('internal') &&
            !code.includes('not-found') &&
            !code.includes('unavailable') &&
            msg !== 'internal'
          ) {
            throw fnErr;
          }
        }
      }

      if (!db) throw new Error('Firebase Firestore is not configured.');
      const trimmedReason = reason.trim();
      await updateDoc(doc(db, 'teamPayments', payment.paymentId), {
        status: decision,
        rejectionReason:
          decision === 'rejected' || decision === 'resubmission_required' ? trimmedReason : '',
        reviewedBy: user?.uid ?? 'admin',
        reviewedByName: user?.displayName ?? 'Admin',
        reviewedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      const targetTeam = teams.find((t) => t.id === payment.teamId);
      const nextTeamStatus =
        decision === 'approved'
          ? targetTeam?.verificationStatus === 'verified'
            ? 'Verified'
            : 'Active'
          : 'Payment Pending';

      await updateDoc(doc(db, 'teams', payment.teamId), {
        paymentStatus: decision,
        paymentId: payment.paymentId,
        teamStatus: nextTeamStatus,
        ...(decision === 'approved' ? { paymentCompletedAt: serverTimestamp() } : {}),
        updatedAt: serverTimestamp(),
      });

      await addDoc(collection(db, 'notifications'), {
        uid: payment.leaderUid,
        title:
          decision === 'approved'
            ? 'Team Creation Payment Approved'
            : decision === 'resubmission_required'
              ? 'Team Payment Resubmission Required'
              : decision === 'rejected'
                ? 'Team Creation Payment Rejected'
                : 'Team Creation Payment Under Review',
        message:
          decision === 'approved'
            ? `Your ₹${payment.amount ?? teamCreationFeeInr} payment for ${payment.teamName} is approved. Your team is now Active!`
            : trimmedReason ||
              `Team payment status for ${payment.teamName} updated to ${decision.replace('_', ' ')}.`,
        accent: decision === 'approved' ? 'emerald' : 'blue',
        read: false,
        link: `/team/${payment.teamId}/manage`,
        createdAt: serverTimestamp(),
      }).catch(() => {});

      await addDoc(collection(db, 'auditLogs'), {
        actorUid: user?.uid ?? 'admin',
        actorEmail: user?.email ?? '',
        action: `ADMIN_TEAM_PAYMENT_${decision.toUpperCase()}`,
        targetId: payment.paymentId,
        details: {
          teamId: payment.teamId,
          transactionId: payment.transactionId ?? '',
          reason: trimmedReason,
        },
        createdAt: serverTimestamp(),
      });

      setTeamPaymentReasonTarget(null);
      setTeamPaymentReason('');
      setBanner(
        `Team creation payment for ${payment.teamName} marked as ${decision.replace('_', ' ')}.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to review team payment.');
    } finally {
      setActionId(null);
    }
  };

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <GlassCard className="p-6" glow="emerald">
          <div className="inline-flex items-center gap-2 rounded-full border border-emerald-400/30 bg-emerald-500/15 px-3 py-1 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
            <Shield className="h-3.5 w-3.5" />
            <span>Community Admin Panel</span>
          </div>
          <h1 className="mt-3 font-display text-2xl font-bold text-slate-900 dark:text-white sm:text-3xl">
            Users, Players, Teams &amp; Site Content
          </h1>
        </GlassCard>

        {/* Basic Statistics */}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[
            { label: 'Total Users', value: users.length },
            { label: 'Total Players', value: players.length },
            { label: 'Total Teams', value: teams.length },
            {
              label: 'Total Verified Players',
              value: players.filter((p) => p.verificationStatus === 'verified').length,
            },
          ].map((k) => (
            <GlassCard key={k.label} className="p-4" glow="teal">
              <p className="text-xs text-slate-500 dark:text-slate-400">{k.label}</p>
              <p className="mt-1 font-display text-2xl font-bold text-slate-900 dark:text-white">
                {k.value}
              </p>
            </GlassCard>
          ))}
        </div>

        {banner && (
          <div className="flex items-center gap-2 rounded-2xl border border-emerald-400/40 bg-emerald-500/10 px-4 py-3 text-xs font-medium text-emerald-700 dark:text-emerald-300">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{banner}</span>
          </div>
        )}

        {error && (
          <div className="flex items-center gap-2 rounded-2xl border border-rose-400/40 bg-rose-500/10 px-4 py-3 text-xs font-medium text-rose-700 dark:text-rose-300">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* Section Tabs */}
        <div className="flex flex-wrap gap-2">
          {[
            { id: 'players' as const, label: 'Player Verifications', icon: Users },
            {
              id: 'leader_requests' as const,
              label: `Team Leader Requests (${leaderRequests.filter((r) => r.status === 'pending').length})`,
              icon: Shield,
            },
            { id: 'teams' as const, label: 'Teams & Leaders', icon: Shield },
            {
              id: 'membership_requests' as const,
              label: `Membership Requests (${membershipRequests.filter((r) => r.status === 'pending').length})`,
              icon: Users,
            },
            {
              id: 'payments' as const,
              label: `Team Payments (${
                teamPayments.filter(
                  (p) => p.status === 'submitted' || p.status === 'under_review'
                ).length
              })`,
              icon: CreditCard,
            },
            ...(isAadhaarVerifier
              ? [{ id: 'aadhaar' as const, label: 'Aadhaar Verification', icon: BadgeCheck }]
              : []),
            { id: 'history' as const, label: 'Verification History', icon: Clock },
            { id: 'content' as const, label: 'Settings / Content', icon: Edit3 },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <PrimaryButton
                key={item.id}
                size="sm"
                variant={tab === item.id ? 'primary' : 'secondary'}
                onClick={() => setTab(item.id)}
                leftIcon={<Icon className="h-3.5 w-3.5" />}
              >
                {item.label}
              </PrimaryButton>
            );
          })}
        </div>

        {/* Tab 1: Users & Players */}
        {tab === 'players' && (
          <GlassCard className="p-6 space-y-4" glow="emerald">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search players..."
                    className="rounded-xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-xs dark:border-white/10 dark:bg-white/5"
                  />
                </div>
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-white/10 dark:bg-slate-900"
                >
                  <option value="all">All Statuses</option>
                  <option value="pending">Pending Verifications</option>
                  <option value="verified">Verified Players</option>
                  <option value="rejected">Rejected Requests</option>
                  <option value="resubmission_required">Resubmission Requests</option>
                  <option value="not_verified">Incomplete Profiles</option>
                </select>
              </div>

              <PrimaryButton
                size="sm"
                onClick={() => setShowCreatePlayer((p) => !p)}
                leftIcon={<UserPlus className="h-3.5 w-3.5" />}
              >
                Create Player Profile
              </PrimaryButton>
            </div>

            {showCreatePlayer && (
              <form
                onSubmit={handleCreatePlayer}
                className="rounded-2xl border border-emerald-400/30 bg-emerald-500/5 p-4 space-y-3"
              >
                <p className="text-xs font-bold text-emerald-700 dark:text-emerald-300">
                  Admin-Created Player Profile (No Google Account Needed)
                </p>
                <div className="flex flex-wrap items-center gap-3">
                  <UserAvatar name={newPlayerName || 'Player'} src={newPlayerPhoto} size="md" />
                  <input
                    ref={photoInputRef}
                    type="file"
                    accept="image/*"
                    onChange={handlePhotoUpload}
                    className="hidden"
                  />
                  <PrimaryButton
                    type="button"
                    size="sm"
                    variant="secondary"
                    loading={actionId === 'upload-photo'}
                    onClick={() => photoInputRef.current?.click()}
                    leftIcon={<Camera className="h-3.5 w-3.5" />}
                  >
                    Upload Photo
                  </PrimaryButton>
                </div>
                <div className="grid gap-3 sm:grid-cols-3">
                  <input
                    type="text"
                    required
                    value={newPlayerName}
                    onChange={(e) => setNewPlayerName(e.target.value)}
                    placeholder="Player Full Name"
                    className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs dark:border-white/10 dark:bg-white/5"
                  />
                  <input
                    type="text"
                    value={newPlayerTown}
                    onChange={(e) => setNewPlayerTown(e.target.value)}
                    placeholder="Hometown"
                    className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs dark:border-white/10 dark:bg-white/5"
                  />
                  <select
                    value={newPlayerTeamId}
                    onChange={(e) => setNewPlayerTeamId(e.target.value)}
                    className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs dark:border-white/10 dark:bg-slate-900"
                  >
                    <option value="">Assign Team (Optional)</option>
                    {teams.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {roleOptions.map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() =>
                        setNewPlayerRoles((prev) =>
                          prev.includes(r) ? prev.filter((x) => x !== r) : [...prev, r]
                        )
                      }
                      className={`rounded-lg border px-2.5 py-1 text-[11px] cursor-pointer ${
                        newPlayerRoles.includes(r)
                          ? 'border-emerald-400 bg-emerald-500/20 text-emerald-700 dark:text-emerald-300'
                          : 'border-slate-200 dark:border-white/10'
                      }`}
                    >
                      {r}
                    </button>
                  ))}
                </div>
                <PrimaryButton type="submit" size="sm" loading={actionId === 'create-player'}>
                  Save Admin-Created Player
                </PrimaryButton>
              </form>
            )}

            <div className="overflow-x-auto">
              <table className="w-full min-w-[680px] text-left text-xs">
                <thead className="border-b border-slate-200 text-slate-500 dark:border-white/10">
                  <tr>
                    <th className="py-2 pr-3">Player</th>
                    <th className="py-2 pr-3">Type</th>
                    <th className="py-2 pr-3">Team</th>
                    <th className="py-2 pr-3">Status</th>
                    <th className="py-2">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/70 dark:divide-white/10">
                  {filteredPlayers.map((p) => (
                    <tr key={p.playerId}>
                      <td className="py-3 pr-3 flex items-center gap-2.5">
                        <UserAvatar name={p.displayName} src={p.photoURL} size="sm" />
                        <div>
                          <p className="font-semibold text-slate-900 dark:text-white">
                            {p.displayName}
                          </p>
                          <p className="font-mono text-[10px] text-slate-400">{p.playerId}</p>
                        </div>
                      </td>
                      <td className="py-3 pr-3">
                        {p.isAdminCreated ? (
                          <span className="rounded-md bg-blue-500/15 px-2 py-0.5 text-[10px] font-semibold text-blue-600 dark:text-blue-300">
                            Admin Created
                          </span>
                        ) : (
                          <span className="text-slate-500">Google User</span>
                        )}
                      </td>
                      <td className="py-3 pr-3">{p.teamName || '—'}</td>
                      <td className="py-3 pr-3">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <VerificationStatusBadge status={p.verificationStatus} />
                          {p.isActive === false && (
                            <span className="rounded-full bg-rose-500/15 px-2 py-0.5 text-[10px] font-semibold text-rose-600 dark:text-rose-300">
                              Deactivated
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-3">
                        <PlayerActionButtons
                          player={p}
                          actionLoadingId={actionId}
                          onVerify={(pid) => handleVerifyPlayer(pid, 'verified')}
                          onRequestResubmission={(target) => {
                            setReviewReason('');
                            setReasonTarget({
                              playerId: target.playerId,
                              displayName: target.displayName,
                              status: 'resubmission_required',
                            });
                          }}
                          onReject={(target) => {
                            setReviewReason('');
                            setReasonTarget({
                              playerId: target.playerId,
                              displayName: target.displayName,
                              status: 'rejected',
                            });
                          }}
                          onEdit={(target) => {
                            setEditingPlayer(target);
                            setEditPlayerName(target.displayName);
                            setEditPlayerTown(target.hometown ?? '');
                          }}
                          onToggleActive={handleToggleActive}
                          onViewDetails={(targetUid) => setInspectUid(targetUid)}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </GlassCard>
        )}

        {/* Tab 1.5: Team Leader Requests */}
        {tab === 'leader_requests' && (
          <GlassCard className="p-6 space-y-4" glow="teal">
            <div>
              <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                Team Leader Role Requests
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Review requests from Verified Players applying to become Team Leaders.
              </p>
            </div>

            {leaderRequests.length === 0 ? (
              <p className="py-6 text-center text-xs text-slate-500">
                No Team Leader requests submitted yet.
              </p>
            ) : (
              <div className="space-y-3">
                {leaderRequests.map((req) => (
                  <div
                    key={req.uid}
                    className="flex flex-col justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white/60 p-4 dark:border-white/10 dark:bg-white/[0.03] sm:flex-row sm:items-center"
                  >
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-sm font-bold text-slate-900 dark:text-white">
                          {req.displayName}
                        </p>
                        <span className="font-mono text-[11px] text-slate-400">
                          {req.playerId}
                        </span>
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[10px] font-semibold uppercase ${
                            req.status === 'approved'
                              ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                              : req.status === 'rejected'
                                ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                                : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                          }`}
                        >
                          {req.status}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                        Proposed Team: <strong>{req.proposedTeamName}</strong> • {req.town}
                      </p>
                      <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                        Reason: {req.reason}
                      </p>
                    </div>

                    {req.status === 'pending' && (
                      <div className="flex flex-wrap gap-2">
                        <PrimaryButton
                          size="sm"
                          loading={actionId === req.uid}
                          onClick={() => handleLeaderRequestDecision(req, 'approved')}
                          leftIcon={<Check className="h-3.5 w-3.5" />}
                        >
                          Approve Leader
                        </PrimaryButton>
                        <PrimaryButton
                          size="sm"
                          variant="secondary"
                          disabled={actionId === req.uid}
                          onClick={() =>
                            handleLeaderRequestDecision(
                              req,
                              'resubmission_required',
                              'Please provide clearer team & role details.'
                            )
                          }
                        >
                          Resubmit
                        </PrimaryButton>
                        <PrimaryButton
                          size="sm"
                          variant="danger"
                          disabled={actionId === req.uid}
                          onClick={() =>
                            handleLeaderRequestDecision(req, 'rejected', 'Not approved by Admin')
                          }
                          leftIcon={<X className="h-3.5 w-3.5" />}
                        >
                          Reject
                        </PrimaryButton>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </GlassCard>
        )}

        {/* Tab 4.5: Verification History */}
        {tab === 'history' && (
          <GlassCard className="p-6 space-y-4" glow="blue">
            <div>
              <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                Verification History
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Recent player verification decisions and Team Leader approvals.
              </p>
            </div>
            {historyLogs.length === 0 ? (
              <p className="py-6 text-center text-xs text-slate-500">
                No verification history recorded yet.
              </p>
            ) : (
              <div className="space-y-2">
                {historyLogs.map((log) => (
                  <div
                    key={log.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200/80 bg-slate-50/70 px-3.5 py-2.5 text-xs dark:border-white/10 dark:bg-white/[0.02]"
                  >
                    <div>
                      <span className="font-semibold text-emerald-700 dark:text-emerald-300">
                        {log.action}
                      </span>{' '}
                      <span className="font-mono text-slate-500">Target: {log.targetId || '—'}</span>
                    </div>
                    <span className="text-slate-500 dark:text-slate-400">
                      By: {log.actorEmail || 'Admin'}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </GlassCard>
        )}

        {/* Tab 2: Teams & Leaders */}
        {tab === 'teams' && (
          <GlassCard className="p-6 space-y-4" glow="teal">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                Community Teams
              </h2>
              <PrimaryButton
                size="sm"
                onClick={() => {
                  setEditTeamId(undefined);
                  setTeamName('');
                  setTeamTown('');
                  setTeamLeaderUid('');
                  setShowTeamForm((p) => !p);
                }}
                leftIcon={<Plus className="h-3.5 w-3.5" />}
              >
                Create Team
              </PrimaryButton>
            </div>

            {showTeamForm && (
              <form
                onSubmit={handleSaveTeam}
                className="grid gap-3 rounded-2xl border border-teal-400/30 bg-teal-500/5 p-4 sm:grid-cols-4"
              >
                <input
                  type="text"
                  required
                  value={teamName}
                  onChange={(e) => setTeamName(e.target.value)}
                  placeholder="Team Name"
                  className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs dark:border-white/10 dark:bg-white/5"
                />
                <input
                  type="text"
                  required
                  value={teamTown}
                  onChange={(e) => setTeamTown(e.target.value)}
                  placeholder="Town / Location"
                  className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs dark:border-white/10 dark:bg-white/5"
                />
                <select
                  value={teamLeaderUid}
                  onChange={(e) => setTeamLeaderUid(e.target.value)}
                  className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs dark:border-white/10 dark:bg-slate-900"
                >
                  <option value="">Assign Team Leader</option>
                  {users.map((u) => (
                    <option key={u.uid} value={u.uid}>
                      {u.displayName} ({u.email})
                    </option>
                  ))}
                </select>
                <PrimaryButton type="submit" size="sm" loading={actionId === 'save-team'}>
                  {editTeamId ? 'Update Team' : 'Create Team'}
                </PrimaryButton>
              </form>
            )}

            <div className="space-y-3">
              {teams.map((t) => (
                <div
                  key={t.id}
                  className="flex flex-col justify-between gap-3 rounded-2xl border border-slate-200 bg-slate-50/80 p-4 dark:border-white/10 dark:bg-white/[0.03] sm:flex-row sm:items-center"
                >
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-sm font-bold text-slate-900 dark:text-white">
                        {t.name}
                      </p>
                      <span className="rounded-full bg-slate-200/80 px-2 py-0.5 text-[10px] font-semibold text-slate-700 dark:bg-white/10 dark:text-slate-200">
                        {t.teamStatus ?? 'Payment Pending'}
                      </span>
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${getPaymentStatusDisplay(t.paymentStatus ?? 'not_paid').badgeClass}`}
                      >
                        Pay: {getPaymentStatusDisplay(t.paymentStatus ?? 'not_paid').label}
                      </span>
                      <VerificationStatusBadge status={t.verificationStatus} />
                    </div>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                      {t.town} • {t.gameCategory || 'Cricket'} • Leader:{' '}
                      {t.leaderName || 'Unassigned'} • {t.roster?.length ?? 0} players
                    </p>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    <Link to={`/team/${t.id}`}>
                      <PrimaryButton
                        size="sm"
                        variant="secondary"
                        leftIcon={<ExternalLink className="h-3 w-3" />}
                      >
                        Public
                      </PrimaryButton>
                    </Link>
                    <PrimaryButton
                      size="sm"
                      loading={actionId === t.id}
                      onClick={() => handleVerifyTeam(t.id, 'verified')}
                      leftIcon={<Check className="h-3 w-3" />}
                    >
                      Verify
                    </PrimaryButton>
                    <PrimaryButton
                      size="sm"
                      variant="secondary"
                      disabled={actionId === t.id}
                      onClick={() => {
                        setReviewReason('');
                        setTeamReasonTarget({
                          teamId: t.id,
                          teamName: t.name,
                          status: 'resubmission_required',
                        });
                      }}
                    >
                      Resubmit
                    </PrimaryButton>
                    <PrimaryButton
                      size="sm"
                      variant="danger"
                      disabled={actionId === t.id}
                      onClick={() => {
                        setReviewReason('');
                        setTeamReasonTarget({
                          teamId: t.id,
                          teamName: t.name,
                          status: 'rejected',
                        });
                      }}
                      leftIcon={<X className="h-3 w-3" />}
                    >
                      Reject
                    </PrimaryButton>
                    <PrimaryButton
                      size="sm"
                      variant="secondary"
                      disabled={actionId === t.id}
                      onClick={() => handleToggleTeamSuspend(t)}
                    >
                      {t.teamStatus === 'Suspended' ? 'Activate' : 'Suspend'}
                    </PrimaryButton>
                    <PrimaryButton
                      size="sm"
                      variant="secondary"
                      onClick={() => {
                        setEditTeamId(t.id);
                        setTeamName(t.name);
                        setTeamTown(t.town);
                        setTeamLeaderUid(t.leaderUid);
                        setShowTeamForm(true);
                      }}
                    >
                      Edit
                    </PrimaryButton>
                    <PrimaryButton
                      size="sm"
                      variant="danger"
                      onClick={() => handleDeleteTeam(t.id)}
                      leftIcon={<Trash2 className="h-3 w-3" />}
                    >
                      Delete
                    </PrimaryButton>
                  </div>
                </div>
              ))}
            </div>
          </GlassCard>
        )}

        {/* Tab: Player Removal & Transfer Requests */}
        {tab === 'membership_requests' && (
          <GlassCard className="p-6 space-y-4" glow="teal">
            <div>
              <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                Player Removal &amp; Transfer Requests
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Approve or reject player removals and one-active-team transfers.
              </p>
            </div>
            {membershipRequests.length === 0 ? (
              <p className="py-6 text-center text-xs text-slate-500">
                No player removal or transfer requests yet.
              </p>
            ) : (
              <div className="space-y-3">
                {membershipRequests.map((req) => (
                  <div
                    key={req.requestId}
                    className="flex flex-col justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white/60 p-4 dark:border-white/10 dark:bg-white/[0.03] sm:flex-row sm:items-center"
                  >
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-sm font-bold text-slate-900 dark:text-white">
                          {req.playerName} ({req.playerId})
                        </p>
                        <span className="rounded-full bg-teal-500/15 px-2.5 py-0.5 text-[10px] font-semibold uppercase text-teal-700 dark:text-teal-300">
                          {req.type}
                        </span>
                        <span className="rounded-full bg-slate-200/80 px-2.5 py-0.5 text-[10px] font-semibold uppercase text-slate-700 dark:bg-white/10 dark:text-slate-200">
                          {req.status}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                        From: <strong>{req.teamName}</strong>
                        {req.targetTeamName ? ` → To: ${req.targetTeamName}` : ''} • Requested by:{' '}
                        {req.requestedByRole}
                      </p>
                      <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                        Reason: {req.reason}
                      </p>
                    </div>
                    {req.status === 'pending' && (
                      <div className="flex gap-2">
                        <PrimaryButton
                          size="sm"
                          loading={actionId === req.requestId}
                          onClick={() => handleMembershipRequestDecision(req, 'approved')}
                          leftIcon={<Check className="h-3.5 w-3.5" />}
                        >
                          Approve
                        </PrimaryButton>
                        <PrimaryButton
                          size="sm"
                          variant="danger"
                          disabled={actionId === req.requestId}
                          onClick={() =>
                            handleMembershipRequestDecision(req, 'rejected', 'Rejected by Admin')
                          }
                          leftIcon={<X className="h-3.5 w-3.5" />}
                        >
                          Reject
                        </PrimaryButton>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </GlassCard>
        )}

        {/* Tab: Team Payment Verification */}
        {tab === 'payments' && (
          <GlassCard className="p-6 space-y-4" glow="emerald">
            <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
              <div>
                <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                  Team Creation Payment Verification
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Review manual UPI QR payment submissions before activating teams ({teamCreationFeeInr} INR configured).
                </p>
              </div>
              <span className="rounded-full border border-amber-400/30 bg-amber-500/10 px-3 py-1 text-xs font-semibold text-amber-700 dark:text-amber-300">
                Pending Review:{' '}
                {
                  teamPayments.filter(
                    (p) => p.status === 'submitted' || p.status === 'under_review'
                  ).length
                }
              </span>
            </div>
            {teamPayments.length === 0 ? (
              <p className="py-6 text-center text-xs text-slate-500">
                No team payment submissions yet.
              </p>
            ) : (
              <div className="space-y-3">
                {teamPayments.map((pay) => {
                  const badge = getPaymentStatusDisplay(pay.status);
                  const busy = actionId === pay.paymentId;
                  const amount = pay.amount ?? teamCreationFeeInr;
                  const txId = pay.transactionId ?? pay.paymentId;
                  return (
                    <div
                      key={pay.paymentId}
                      className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200/80 bg-slate-50/80 p-4 dark:border-white/10 dark:bg-white/[0.02] lg:flex-row lg:items-center"
                    >
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="text-sm font-bold text-slate-900 dark:text-white">
                            {pay.teamName} ({pay.teamId})
                          </p>
                          <span className="rounded-full border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-700 dark:border-white/10 dark:bg-white/10 dark:text-slate-200">
                            ₹{amount} {pay.currency || 'INR'}
                          </span>
                          <span
                            className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${badge.badgeClass}`}
                          >
                            {badge.label}
                          </span>
                        </div>
                        <p className="text-xs text-slate-600 dark:text-slate-300">
                          Team Leader:{' '}
                          <span className="font-semibold">{pay.leaderName || pay.leaderUid}</span>
                          {pay.payerName ? ` • Payer: ${pay.payerName}` : ''}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          UTR / Transaction ID:{' '}
                          <span className="font-mono font-semibold text-slate-900 dark:text-white">
                            {txId}
                          </span>{' '}
                          • Submitted:{' '}
                          {pay.submittedAt ? formatKolkataDateTime(pay.submittedAt as never) : '—'}
                        </p>
                        {pay.rejectionReason && (
                          <p className="text-xs text-red-500">Note: {pay.rejectionReason}</p>
                        )}
                      </div>

                      <div className="flex flex-wrap gap-2">
                        <PrimaryButton
                          size="sm"
                          variant="secondary"
                          onClick={() => handleOpenTeamPaymentScreenshot(pay)}
                          leftIcon={<Eye className="h-3.5 w-3.5" />}
                        >
                          View Screenshot
                        </PrimaryButton>
                        {!isPaymentApproved(pay.status) && (
                          <>
                            {pay.status === 'submitted' && (
                              <PrimaryButton
                                size="sm"
                                variant="ghost"
                                loading={busy}
                                onClick={() => handleReviewTeamPayment(pay, 'under_review')}
                              >
                                Mark Under Review
                              </PrimaryButton>
                            )}
                            <PrimaryButton
                              size="sm"
                              loading={busy}
                              onClick={() => handleReviewTeamPayment(pay, 'approved')}
                              leftIcon={<Check className="h-3.5 w-3.5" />}
                            >
                              Approve Payment
                            </PrimaryButton>
                            <PrimaryButton
                              size="sm"
                              variant="secondary"
                              loading={busy}
                              onClick={() => {
                                setTeamPaymentReason('');
                                setTeamPaymentReasonTarget({
                                  payment: pay,
                                  decision: 'resubmission_required',
                                });
                              }}
                              leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
                            >
                              Request Resubmission
                            </PrimaryButton>
                            <PrimaryButton
                              size="sm"
                              variant="danger"
                              loading={busy}
                              onClick={() => {
                                setTeamPaymentReason('');
                                setTeamPaymentReasonTarget({
                                  payment: pay,
                                  decision: 'rejected',
                                });
                              }}
                              leftIcon={<X className="h-3.5 w-3.5" />}
                            >
                              Reject Payment
                            </PrimaryButton>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </GlassCard>
        )}

        {/* Tab 3: Private Aadhaar Verification (Verification Admins Only) */}
        {tab === 'aadhaar' && isAadhaarVerifier && <AadhaarReviewPanel />}

        {/* Tab 4: Site Content (Welcome, About, T&C) */}
        {tab === 'content' && (
          <GlassCard className="p-6" glow="blue">
            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
              Edit Public Home Page Content
            </h2>
            <form onSubmit={handleSaveContent} className="mt-4 space-y-4">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                  Website Name
                </label>
                <input
                  type="text"
                  required
                  value={websiteName}
                  onChange={(e) => setWebsiteName(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm dark:border-white/10 dark:bg-white/5"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                  Welcome Message
                </label>
                <textarea
                  rows={2}
                  required
                  value={welcomeMessage}
                  onChange={(e) => setWelcomeMessage(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm dark:border-white/10 dark:bg-white/5"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                  About Section
                </label>
                <textarea
                  rows={3}
                  value={aboutText}
                  onChange={(e) => setAboutText(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm dark:border-white/10 dark:bg-white/5"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                  Terms and Conditions
                </label>
                <textarea
                  rows={4}
                  value={termsText}
                  onChange={(e) => setTermsText(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm dark:border-white/10 dark:bg-white/5"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                  Team Creation Fee (INR)
                </label>
                <input
                  type="number"
                  min={0}
                  required
                  value={teamCreationFeeInr}
                  onChange={(e) => setTeamCreationFeeInr(Math.max(0, Number(e.target.value) || 0))}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm dark:border-white/10 dark:bg-white/5"
                />
              </div>

              <div className="space-y-3 rounded-2xl border border-emerald-400/25 bg-emerald-500/[0.04] p-4 dark:border-emerald-400/20">
                <div>
                  <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
                    <QrCode className="h-4 w-4 text-emerald-500" />
                    <span>Team Creation Manual UPI QR Settings</span>
                  </h3>
                  <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                    Upload the official UPI QR code shown to Team Leaders when paying the team creation fee.
                  </p>
                </div>

                <div className="grid gap-4 sm:grid-cols-[170px_1fr] sm:items-start">
                  <div className="space-y-2">
                    <input
                      ref={adminQrInputRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={handleAdminQrUpload}
                      className="hidden"
                    />
                    <div className="flex h-36 w-36 items-center justify-center overflow-hidden rounded-2xl border border-dashed border-emerald-400/40 bg-white dark:bg-slate-950/60">
                      {teamCreationQrUrl ? (
                        <img
                          src={teamCreationQrUrl}
                          alt="Team Creation UPI QR"
                          className="h-full w-full object-contain p-2"
                        />
                      ) : (
                        <span className="px-2 text-center text-[11px] text-slate-400">
                          No QR configured
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <PrimaryButton
                        type="button"
                        size="sm"
                        variant="secondary"
                        loading={uploadingAdminQr}
                        onClick={() => adminQrInputRef.current?.click()}
                        leftIcon={<QrCode className="h-3.5 w-3.5" />}
                      >
                        {teamCreationQrUrl ? 'Replace QR' : 'Upload QR'}
                      </PrimaryButton>
                      {teamCreationQrUrl && (
                        <PrimaryButton
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() => setTeamCreationQrUrl(null)}
                        >
                          Remove
                        </PrimaryButton>
                      )}
                    </div>
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                      Team Creation UPI Instructions
                    </label>
                    <textarea
                      rows={4}
                      value={teamCreationPaymentInstructions}
                      onChange={(e) => setTeamCreationPaymentInstructions(e.target.value)}
                      placeholder="e.g., Pay exact team creation fee via UPI to this QR code, then submit your 12-digit UTR and screenshot for Admin verification."
                      className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs dark:border-white/10 dark:bg-white/5"
                    />
                  </div>
                </div>
              </div>
              <PrimaryButton type="submit" loading={actionId === 'save-content'}>
                Publish Content &amp; Fee Settings
              </PrimaryButton>
            </form>
          </GlassCard>
        )}
      </div>

      {/* Edit Player Modal */}
      {editingPlayer && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            onClick={() => setEditingPlayer(null)}
            className="fixed inset-0 bg-black/70 backdrop-blur-sm"
          />
          <form
            onSubmit={handleSaveEditPlayer}
            className="relative z-10 w-full max-w-md space-y-4 rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-white/15 dark:bg-[#07101f]"
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-white/10">
              <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                Edit Player ({editingPlayer.playerId})
              </h3>
              <button
                type="button"
                onClick={() => setEditingPlayer(null)}
                className="rounded-lg p-1 text-slate-400 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                Display Name
              </label>
              <input
                type="text"
                required
                value={editPlayerName}
                onChange={(e) => setEditPlayerName(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm dark:border-white/10 dark:bg-white/5"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                Hometown
              </label>
              <input
                type="text"
                value={editPlayerTown}
                onChange={(e) => setEditPlayerTown(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm dark:border-white/10 dark:bg-white/5"
              />
            </div>
            <div className="flex justify-end gap-2">
              <PrimaryButton
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => setEditingPlayer(null)}
              >
                Cancel
              </PrimaryButton>
              <PrimaryButton type="submit" size="sm" loading={actionId === 'edit-player'}>
                Save Changes
              </PrimaryButton>
            </div>
          </form>
        </div>
      )}

      {/* Reject / Resubmission Reason Modal */}
      {reasonTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            onClick={() => setReasonTarget(null)}
            className="fixed inset-0 bg-black/70 backdrop-blur-sm"
          />
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleVerifyPlayer(reasonTarget.playerId, reasonTarget.status, reviewReason);
            }}
            className="relative z-10 w-full max-w-md space-y-4 rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-white/15 dark:bg-[#07101f]"
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-white/10">
              <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                {reasonTarget.status === 'rejected'
                  ? `Reject ${reasonTarget.displayName}`
                  : `Request Resubmission — ${reasonTarget.displayName}`}
              </h3>
              <button
                type="button"
                onClick={() => setReasonTarget(null)}
                className="rounded-lg p-1 text-slate-400 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                Reason / Required Information
              </label>
              <textarea
                rows={3}
                required
                value={reviewReason}
                onChange={(e) => setReviewReason(e.target.value)}
                placeholder="Explain what needs to be corrected or updated..."
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm dark:border-white/10 dark:bg-white/5"
              />
            </div>
            <div className="flex justify-end gap-2">
              <PrimaryButton
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => setReasonTarget(null)}
              >
                Cancel
              </PrimaryButton>
              <PrimaryButton
                type="submit"
                size="sm"
                variant={reasonTarget.status === 'rejected' ? 'danger' : 'primary'}
                loading={actionId === reasonTarget.playerId}
              >
                {reasonTarget.status === 'rejected' ? 'Confirm Reject' : 'Request Resubmission'}
              </PrimaryButton>
            </div>
          </form>
        </div>
      )}

      {/* Team Reject / Resubmission Reason Modal */}
      {teamReasonTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            onClick={() => setTeamReasonTarget(null)}
            className="fixed inset-0 bg-black/70 backdrop-blur-sm"
          />
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleVerifyTeam(teamReasonTarget.teamId, teamReasonTarget.status, reviewReason);
            }}
            className="relative z-10 w-full max-w-md space-y-4 rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-white/15 dark:bg-[#07101f]"
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-white/10">
              <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                {teamReasonTarget.status === 'rejected'
                  ? `Reject Team — ${teamReasonTarget.teamName}`
                  : `Request Resubmission — ${teamReasonTarget.teamName}`}
              </h3>
              <button
                type="button"
                onClick={() => setTeamReasonTarget(null)}
                className="rounded-lg p-1 text-slate-400 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <textarea
              rows={3}
              required
              value={reviewReason}
              onChange={(e) => setReviewReason(e.target.value)}
              placeholder="Explain what needs to be corrected before team approval..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm dark:border-white/10 dark:bg-white/5"
            />
            <div className="flex justify-end gap-2">
              <PrimaryButton
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => setTeamReasonTarget(null)}
              >
                Cancel
              </PrimaryButton>
              <PrimaryButton
                type="submit"
                size="sm"
                variant={teamReasonTarget.status === 'rejected' ? 'danger' : 'primary'}
                loading={actionId === teamReasonTarget.teamId}
              >
                {teamReasonTarget.status === 'rejected' ? 'Confirm Reject' : 'Request Resubmission'}
              </PrimaryButton>
            </div>
          </form>
        </div>
      )}

      <PrivateUserInspectorModal targetUid={inspectUid} onClose={() => setInspectUid(null)} />

      {/* Team Payment Screenshot Modal */}
      {inspectingTeamPayment && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            onClick={() => setInspectingTeamPayment(null)}
            className="fixed inset-0 bg-black/75 backdrop-blur-sm"
          />
          <div className="relative z-10 w-full max-w-xl space-y-4 rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-white/15 dark:bg-[#07101f]">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-white/10">
              <div>
                <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                  Team Payment Screenshot — {inspectingTeamPayment.teamName}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  UTR:{' '}
                  <span className="font-mono font-semibold">
                    {inspectingTeamPayment.transactionId ?? inspectingTeamPayment.paymentId}
                  </span>{' '}
                  • ₹{inspectingTeamPayment.amount ?? teamCreationFeeInr}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setInspectingTeamPayment(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex min-h-[240px] items-center justify-center overflow-hidden rounded-2xl border border-slate-200 bg-slate-100 dark:border-white/10 dark:bg-slate-950">
              {loadingPaymentScreenshot ? (
                <p className="text-xs text-slate-500">Loading private payment screenshot...</p>
              ) : inspectingPaymentScreenshotUrl ? (
                <img
                  src={inspectingPaymentScreenshotUrl}
                  alt="Team creation payment screenshot"
                  className="max-h-[420px] w-auto object-contain"
                />
              ) : (
                <p className="text-xs text-red-500">
                  Payment screenshot is unavailable or failed to load.
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Team Payment Reject / Resubmission Reason Modal */}
      {teamPaymentReasonTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            onClick={() => setTeamPaymentReasonTarget(null)}
            className="fixed inset-0 bg-black/70 backdrop-blur-sm"
          />
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleReviewTeamPayment(
                teamPaymentReasonTarget.payment,
                teamPaymentReasonTarget.decision,
                teamPaymentReason
              );
            }}
            className="relative z-10 w-full max-w-md space-y-4 rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-white/15 dark:bg-[#07101f]"
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-white/10">
              <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                {teamPaymentReasonTarget.decision === 'rejected'
                  ? `Reject Payment — ${teamPaymentReasonTarget.payment.teamName}`
                  : `Request Resubmission — ${teamPaymentReasonTarget.payment.teamName}`}
              </h3>
              <button
                type="button"
                onClick={() => setTeamPaymentReasonTarget(null)}
                className="rounded-lg p-1 text-slate-400 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <textarea
              rows={3}
              required
              value={teamPaymentReason}
              onChange={(e) => setTeamPaymentReason(e.target.value)}
              placeholder="Explain why the payment is rejected or needs a clearer screenshot / UTR..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm dark:border-white/10 dark:bg-white/5"
            />
            <div className="flex justify-end gap-2">
              <PrimaryButton
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => setTeamPaymentReasonTarget(null)}
              >
                Cancel
              </PrimaryButton>
              <PrimaryButton
                type="submit"
                size="sm"
                variant={teamPaymentReasonTarget.decision === 'rejected' ? 'danger' : 'primary'}
                loading={actionId === teamPaymentReasonTarget.payment.paymentId}
              >
                {teamPaymentReasonTarget.decision === 'rejected'
                  ? 'Confirm Reject'
                  : 'Request Resubmission'}
              </PrimaryButton>
            </div>
          </form>
        </div>
      )}
    </DashboardLayout>
  );
}
