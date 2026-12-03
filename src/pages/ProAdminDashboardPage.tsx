import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { httpsCallable } from 'firebase/functions';
import {
  addDoc,
  arrayUnion,
  collection,
  doc,
  increment,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import {
  AlertCircle,
  BadgeCheck,
  Camera,
  Check,
  CheckCircle2,
  Edit3,
  Eye,
  IndianRupee,
  Lock,
  Plus,
  QrCode,
  RefreshCw,
  Shield,
  Trophy,
  Unlock,
  UserCog,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { db, functions } from '@/config/firebase';
import { uploadProfileImageToCloudinary } from '@/config/cloudinary';
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { GlassCard } from '@/components/ui/GlassCard';
import { PrimaryButton } from '@/components/ui/PrimaryButton';
import { UserAvatar } from '@/components/ui/UserAvatar';
import { VerificationStatusBadge } from '@/components/ui/VerificationStatusBadge';
import { PrivateUserInspectorModal } from '@/components/admin/PrivateUserInspectorModal';
import {
  PlayerActionButtons,
  getAvailablePlayerActions,
} from '@/components/admin/PlayerActionButtons';
import {
  formatKolkataDateTime,
  fromKolkataInputValue,
  toKolkataInputValue,
} from '@/utils/player';
import {
  generateRegistrationReferenceId,
  getApplicationStatusDisplay,
  getPaymentStatusDisplay,
  isApplicationApproved,
  isPaymentApproved,
  resolvePaymentScreenshotUrl,
} from '@/utils/payment';
import type {
  PublicPlayerProfile,
  Tournament,
  TournamentApplication,
  TournamentFormat,
  TournamentPaymentRecord,
  TournamentStatus,
  UserProfile,
  UserRole,
} from '@/types';

const formats: TournamentFormat[] = ['Knockout', 'League', 'Friendly'];
const statuses: TournamentStatus[] = [
  'Draft',
  'Upcoming',
  'Registration Open',
  'Registration Closed',
  'Under Review',
  'Teams Confirmed',
  'Completed',
  'Cancelled',
];

export function ProAdminDashboardPage() {
  const { user } = useAuth();
  const bannerInputRef = useRef<HTMLInputElement>(null);
  const qrInputRef = useRef<HTMLInputElement>(null);

  const [tournaments, setTournaments] = useState<Tournament[]>([]);
  const [applications, setApplications] = useState<TournamentApplication[]>([]);
  const [tournamentPayments, setTournamentPayments] = useState<TournamentPaymentRecord[]>([]);
  const [usersList, setUsersList] = useState<UserProfile[]>([]);
  const [publicPlayersList, setPublicPlayersList] = useState<PublicPlayerProfile[]>([]);
  const [userSearch, setUserSearch] = useState('');
  const [playerStatusFilter, setPlayerStatusFilter] = useState('all');
  const [roleUpdatingUid, setRoleUpdatingUid] = useState<string | null>(null);
  const [inspectUid, setInspectUid] = useState<string | null>(null);
  const [editingPlayer, setEditingPlayer] = useState<PublicPlayerProfile | null>(null);
  const [editPlayerName, setEditPlayerName] = useState('');
  const [editPlayerTown, setEditPlayerTown] = useState('');
  const [playerReasonTarget, setPlayerReasonTarget] = useState<{
    playerId: string;
    displayName: string;
    status: 'rejected' | 'resubmission_required';
  } | null>(null);
  const [playerReviewReason, setPlayerReviewReason] = useState('');
  const [selectedTournamentId, setSelectedTournamentId] = useState<string>('');
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | undefined>(undefined);

  // Form state (Asia/Kolkata inputs)
  const [tournamentName, setTournamentName] = useState('');
  const [description, setDescription] = useState('');
  const [bannerUrl, setBannerUrl] = useState<string | null>(null);
  const [location, setLocation] = useState('');
  const [gameCategory, setGameCategory] = useState('Cricket');
  const [format, setFormat] = useState<TournamentFormat>('Knockout');
  const [maxTeams, setMaxTeams] = useState(16);
  const [minPlayers, setMinPlayers] = useState(11);
  const [maxPlayers, setMaxPlayers] = useState(15);
  const [regOpenIst, setRegOpenIst] = useState('');
  const [regCloseIst, setRegCloseIst] = useState('');
  const [teamVerIst, setTeamVerIst] = useState('');
  const [finalRosterIst, setFinalRosterIst] = useState('');
  const [rosterLockIst, setRosterLockIst] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [requireVerifiedTeam, setRequireVerifiedTeam] = useState(true);
  const [requireVerifiedPlayers, setRequireVerifiedPlayers] = useState(true);
  const [eligibilityNotes, setEligibilityNotes] = useState('');
  const [termsText, setTermsText] = useState('');
  const [termsVersion, setTermsVersion] = useState('v1.0');
  const [registrationFeeInr, setRegistrationFeeInr] = useState<number>(0);
  const [paymentQrUrl, setPaymentQrUrl] = useState<string | null>(null);
  const [paymentInstructions, setPaymentInstructions] = useState('');
  const [paymentDeadlineIst, setPaymentDeadlineIst] = useState('');
  const [status, setStatus] = useState<TournamentStatus>('Registration Open');
  const [isPublished, setIsPublished] = useState(true);

  const [uploadingBanner, setUploadingBanner] = useState(false);
  const [uploadingQr, setUploadingQr] = useState(false);
  const [saving, setSaving] = useState(false);
  const [actionLoadingId, setActionLoadingId] = useState<string | null>(null);
  const [reviewingApp, setReviewingApp] = useState<TournamentApplication | null>(null);
  const [decisionReason, setDecisionReason] = useState('');
  const [exceptionReason, setExceptionReason] = useState('');
  const [inspectingPayment, setInspectingPayment] = useState<TournamentPaymentRecord | null>(null);
  const [inspectingScreenshotUrl, setInspectingScreenshotUrl] = useState<string | null>(null);
  const [loadingScreenshot, setLoadingScreenshot] = useState(false);
  const [paymentReasonTarget, setPaymentReasonTarget] = useState<{
    payment: TournamentPaymentRecord;
    decision: 'rejected' | 'resubmission_required';
  } | null>(null);
  const [paymentReviewReason, setPaymentReviewReason] = useState('');
  const [banner, setBanner] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!db) return;

    const unsubT = onSnapshot(
      query(collection(db, 'tournaments'), orderBy('createdAt', 'desc')),
      (snap) => {
        const list = snap.docs.map((d) => d.data() as Tournament);
        setTournaments(list);
        if (list.length > 0) {
          setSelectedTournamentId((prev) => prev || list[0].tournamentId);
        }
      },
      (err) => {
        setError(err.message || 'Failed to load tournaments.');
      }
    );

    const unsubA = onSnapshot(
      query(collection(db, 'tournamentApplications'), orderBy('submittedAt', 'desc')),
      (snap) => {
        setApplications(snap.docs.map((d) => d.data() as TournamentApplication));
      },
      (err) => {
        setError(err.message || 'Failed to load tournament applications.');
      }
    );

    const unsubU = onSnapshot(
      collection(db, 'users'),
      (snap) => {
        setUsersList(snap.docs.map((d) => d.data() as UserProfile));
      },
      (err) => {
        setError(err.message || 'Failed to load users.');
      }
    );

    const unsubP = onSnapshot(
      collection(db, 'publicPlayers'),
      (snap) => {
        setPublicPlayersList(snap.docs.map((d) => d.data() as PublicPlayerProfile));
      },
      (err) => {
        setError(err.message || 'Failed to load players.');
      }
    );

    const unsubPay = onSnapshot(
      query(collection(db, 'tournamentPayments'), orderBy('submittedAt', 'desc')),
      (snap) => {
        setTournamentPayments(snap.docs.map((d) => d.data() as TournamentPaymentRecord));
      },
      (err) => {
        setError(err.message || 'Failed to load tournament payments.');
      }
    );

    return () => {
      unsubT();
      unsubA();
      unsubU();
      unsubP();
      unsubPay();
    };
  }, []);

  const stats = useMemo(() => {
    const totalSlots = tournaments.reduce((acc, t) => acc + (t.maxTeams ?? 0), 0);
    const takenSlots = tournaments.reduce((acc, t) => acc + (t.registeredTeamsCount ?? 0), 0);
    return {
      totalTournaments: tournaments.length,
      upcoming: tournaments.filter((t) => t.status === 'Upcoming').length,
      openRegistrations: tournaments.filter(
        (t) => t.status === 'Registration Open' && !t.registrationLocked
      ).length,
      totalApplications: applications.length,
      pendingReviews: applications.filter(
        (a) => a.status === 'Submitted' || a.status === 'Under Review'
      ).length,
      approvedTeams: applications.filter((a) => a.status === 'Approved').length,
      rejectedTeams: applications.filter(
        (a) => a.status === 'Rejected' || a.status === 'Disqualified'
      ).length,
      availableSlots: Math.max(0, totalSlots - takenSlots),
    };
  }, [tournaments, applications]);

  const filteredApps = useMemo(
    () =>
      selectedTournamentId
        ? applications.filter((a) => a.tournamentId === selectedTournamentId)
        : applications,
    [applications, selectedTournamentId]
  );

  const filteredPayments = useMemo(
    () =>
      selectedTournamentId
        ? tournamentPayments.filter((p) => p.tournamentId === selectedTournamentId)
        : tournamentPayments,
    [tournamentPayments, selectedTournamentId]
  );

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    if (!q) return usersList;
    return usersList.filter(
      (u) =>
        u.displayName?.toLowerCase().includes(q) ||
        u.email?.toLowerCase().includes(q) ||
        u.playerId?.toLowerCase().includes(q) ||
        u.role?.toLowerCase().includes(q)
    );
  }, [usersList, userSearch]);

  const mergedPlayers = useMemo(() => {
    const map = new Map<string, PublicPlayerProfile>();
    publicPlayersList.forEach((p) => map.set(p.playerId, p));
    usersList.forEach((u) => {
      if (u.playerId && !map.has(u.playerId)) {
        map.set(u.playerId, {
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
    return Array.from(map.values());
  }, [publicPlayersList, usersList]);

  const filteredManagedPlayers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    return mergedPlayers.filter((p) => {
      const matchSearch =
        !q ||
        p.displayName.toLowerCase().includes(q) ||
        p.playerId.toLowerCase().includes(q) ||
        (p.hometown ?? '').toLowerCase().includes(q);
      const matchStatus =
        playerStatusFilter === 'all' ||
        (playerStatusFilter === 'deactivated'
          ? p.isActive === false
          : p.verificationStatus === playerStatusFilter && p.isActive !== false);
      return matchSearch && matchStatus;
    });
  }, [mergedPlayers, userSearch, playerStatusFilter]);

  const handleVerifyPlayer = async (
    playerId: string,
    nextStatus: 'verified' | 'rejected' | 'resubmission_required' | 'not_verified',
    reason = ''
  ) => {
    const targetPlayer = mergedPlayers.find((p) => p.playerId === playerId);
    if (targetPlayer) {
      const allowed = getAvailablePlayerActions(targetPlayer);
      if (nextStatus === 'verified' && !allowed.showVerify) {
        setError('This player cannot be verified in their current status.');
        return;
      }
      if (nextStatus === 'rejected' && !allowed.showReject) {
        setError('This player cannot be rejected in their current status.');
        return;
      }
      if (nextStatus === 'resubmission_required' && !allowed.showResubmit) {
        setError('Resubmission cannot be requested in the player’s current status.');
        return;
      }
    }

    setActionLoadingId(playerId);
    setError(null);
    setBanner(null);
    try {
      if (functions) {
        try {
          const fn = httpsCallable(functions, 'adminVerifyPlayer');
          await fn({ playerId, status: nextStatus, reason });
          setPlayerReasonTarget(null);
          setPlayerReviewReason('');
          setBanner(`Player ${playerId} marked as ${nextStatus.replace('_', ' ')}.`);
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
        doc(db, 'publicPlayers', playerId),
        {
          ...(targetPlayer ?? { uid: '', playerId, displayName: 'Player' }),
          verificationStatus: nextStatus,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
      if (targetPlayer?.uid && !targetPlayer.uid.startsWith('manual_')) {
        await updateDoc(doc(db, 'users', targetPlayer.uid), {
          verificationStatus: nextStatus,
          verificationNote: reason.trim(),
          updatedAt: serverTimestamp(),
        }).catch(() => {});
      }
      await addDoc(collection(db, 'auditLogs'), {
        actorUid: user?.uid ?? 'pro_admin',
        actorEmail: user?.email ?? '',
        action: `PRO_ADMIN_PLAYER_${nextStatus.toUpperCase()}`,
        targetId: playerId,
        details: { reason: reason.trim() },
        createdAt: serverTimestamp(),
      });
      setPlayerReasonTarget(null);
      setPlayerReviewReason('');
      setBanner(`Player ${playerId} marked as ${nextStatus.replace('_', ' ')}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update player verification.');
    } finally {
      setActionLoadingId(null);
    }
  };

  const handleTogglePlayerActive = async (player: PublicPlayerProfile) => {
    const nextActive = player.isActive === false;
    setActionLoadingId(player.playerId);
    setError(null);
    setBanner(null);
    try {
      if (functions) {
        try {
          const fn = httpsCallable(functions, 'adminUpdatePlayerProfile');
          await fn({ playerId: player.playerId, uid: player.uid, isActive: nextActive });
          setBanner(
            nextActive ? `Reactivated ${player.displayName}.` : `Deactivated ${player.displayName}.`
          );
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
        { ...player, isActive: nextActive, updatedAt: serverTimestamp() },
        { merge: true }
      );
      if (player.uid && !player.uid.startsWith('manual_')) {
        await updateDoc(doc(db, 'users', player.uid), {
          isActive: nextActive,
          updatedAt: serverTimestamp(),
        }).catch(() => {});
      }
      setBanner(
        nextActive ? `Reactivated ${player.displayName}.` : `Deactivated ${player.displayName}.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update player active state.');
    } finally {
      setActionLoadingId(null);
    }
  };

  const handleSaveEditPlayer = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingPlayer) return;
    if (editingPlayer.verificationStatus === 'verified') {
      setError('Verified player details are locked and cannot be edited directly.');
      return;
    }
    setActionLoadingId('edit-player');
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
      setActionLoadingId(null);
    }
  };

  const handleSetUserRole = async (
    targetUid: string,
    role: UserRole,
    canVerifyAadhaar?: boolean
  ) => {
    if (!functions) return;
    setRoleUpdatingUid(targetUid);
    setError(null);
    setBanner(null);
    try {
      if (functions) {
        try {
          const fn = httpsCallable(functions, 'proAdminSetUserRole');
          await fn({ targetUid, role, canVerifyAadhaar });
          setBanner(
            `Updated role to ${role}${canVerifyAadhaar ? ' (with Aadhaar verification access)' : ''}.`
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
      await updateDoc(doc(db, 'users', targetUid), {
        role,
        canVerifyAadhaar: Boolean(canVerifyAadhaar),
        isTeamLeader: role === 'team_leader',
        updatedAt: serverTimestamp(),
      });
      setBanner(
        `Updated role to ${role}${canVerifyAadhaar ? ' (with Aadhaar verification access)' : ''}.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update user role.');
    } finally {
      setRoleUpdatingUid(null);
    }
  };

  const resetForm = () => {
    setEditingId(undefined);
    setTournamentName('');
    setDescription('');
    setBannerUrl(null);
    setLocation('');
    setGameCategory('Cricket');
    setFormat('Knockout');
    setMaxTeams(16);
    setMinPlayers(11);
    setMaxPlayers(15);
    setRegOpenIst('');
    setRegCloseIst('');
    setTeamVerIst('');
    setFinalRosterIst('');
    setRosterLockIst('');
    setStartDate('');
    setEndDate('');
    setRequireVerifiedTeam(true);
    setRequireVerifiedPlayers(true);
    setEligibilityNotes('');
    setTermsText('');
    setTermsVersion('v1.0');
    setRegistrationFeeInr(0);
    setPaymentQrUrl(null);
    setPaymentInstructions('');
    setPaymentDeadlineIst('');
    setStatus('Registration Open');
    setIsPublished(true);
  };

  const openEdit = (t: Tournament) => {
    setEditingId(t.tournamentId);
    setTournamentName(t.tournamentName);
    setDescription(t.description);
    setBannerUrl(t.bannerUrl ?? null);
    setLocation(t.location);
    setGameCategory(t.gameCategory || 'Cricket');
    setFormat(t.format);
    setMaxTeams(t.maxTeams);
    setMinPlayers(t.minPlayers);
    setMaxPlayers(t.maxPlayers);
    setRegOpenIst(toKolkataInputValue(t.registrationOpenAt));
    setRegCloseIst(toKolkataInputValue(t.registrationCloseAt));
    setTeamVerIst(toKolkataInputValue(t.teamVerificationDeadline));
    setFinalRosterIst(toKolkataInputValue(t.finalRosterDeadline));
    setRosterLockIst(toKolkataInputValue(t.rosterLockAt));
    setStartDate(t.tournamentStartDate.slice(0, 10));
    setEndDate(t.tournamentEndDate.slice(0, 10));
    setRequireVerifiedTeam(t.requireVerifiedTeam);
    setRequireVerifiedPlayers(t.requireVerifiedPlayers);
    setEligibilityNotes(t.eligibilityNotes ?? '');
    setTermsText(t.termsText ?? '');
    setTermsVersion(t.termsVersion ?? 'v1.0');
    setRegistrationFeeInr(t.registrationFeeInr ?? 0);
    setPaymentQrUrl(t.paymentQrUrl ?? null);
    setPaymentInstructions(t.paymentInstructions ?? '');
    setPaymentDeadlineIst(t.paymentDeadlineAt ? toKolkataInputValue(t.paymentDeadlineAt) : '');
    setStatus(t.status);
    setIsPublished(t.isPublished);
    setShowForm(true);
  };

  const handleBannerUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingBanner(true);
    setError(null);
    try {
      const res = await uploadProfileImageToCloudinary(file, 'cricpulse/tournaments');
      setBannerUrl(res.secureUrl);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Banner upload failed.');
    } finally {
      setUploadingBanner(false);
      if (bannerInputRef.current) bannerInputRef.current.value = '';
    }
  };

  const handleQrUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingQr(true);
    setError(null);
    try {
      const res = await uploadProfileImageToCloudinary(file, 'cricpulse/tournament-qrs');
      setPaymentQrUrl(res.secureUrl);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'QR image upload failed.');
    } finally {
      setUploadingQr(false);
      if (qrInputRef.current) qrInputRef.current.value = '';
    }
  };

  const handleSaveTournament = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setBanner(null);

    const registrationOpenAt = fromKolkataInputValue(regOpenIst);
    const registrationCloseAt = fromKolkataInputValue(regCloseIst);
    const teamVerificationDeadline = fromKolkataInputValue(teamVerIst);
    const finalRosterDeadline = fromKolkataInputValue(finalRosterIst);
    const rosterLockAt = fromKolkataInputValue(rosterLockIst);
    const paymentDeadlineAt = paymentDeadlineIst ? fromKolkataInputValue(paymentDeadlineIst) : '';
    const tournamentStartDate = `${startDate}T09:00:00+05:30`;
    const tournamentEndDate = `${endDate}T18:00:00+05:30`;

    if (new Date(registrationCloseAt) <= new Date(registrationOpenAt)) {
      setError('Registration Close (IST) must be after Registration Open (IST).');
      setSaving(false);
      return;
    }

    const payload = {
      tournamentId: editingId,
      tournamentName,
      description,
      bannerUrl,
      location,
      gameCategory,
      format,
      maxTeams,
      minPlayers,
      maxPlayers,
      registrationOpenAt,
      registrationCloseAt,
      teamVerificationDeadline,
      finalRosterDeadline,
      rosterLockAt,
      tournamentStartDate,
      tournamentEndDate,
      requireVerifiedTeam,
      requireVerifiedPlayers,
      eligibilityNotes,
      termsText: termsText.trim(),
      termsVersion: termsVersion.trim() || 'v1.0',
      registrationFeeInr: Math.max(0, Number(registrationFeeInr) || 0),
      paymentQrUrl,
      paymentInstructions: paymentInstructions.trim(),
      paymentDeadlineAt: paymentDeadlineAt || null,
      status,
      isPublished,
    };

    try {
      if (functions) {
        try {
          const fn = httpsCallable(functions, 'proAdminUpsertTournament');
          await fn(payload);
          setShowForm(false);
          resetForm();
          setBanner(editingId ? 'Tournament updated.' : 'Tournament created.');
          return;
        } catch (fnErr) {
          const code = (fnErr as { code?: string })?.code ?? '';
          const msg = fnErr instanceof Error ? fnErr.message : '';
          const isUnavailable =
            code.includes('internal') ||
            code.includes('not-found') ||
            code.includes('unavailable') ||
            msg === 'internal';
          if (!isUnavailable) throw fnErr;
        }
      }

      if (!db) throw new Error('Firebase Firestore is not configured.');

      const tournamentId =
        editingId ||
        `TOUR-${new Date().getFullYear()}-${Math.random().toString(36).substring(2, 8).toUpperCase()}`;

      await setDoc(
        doc(db, 'tournaments', tournamentId),
        {
          ...payload,
          tournamentId,
          registrationLocked: false,
          ...(!editingId ? { registeredTeamsCount: 0, createdBy: user?.uid ?? '', createdAt: serverTimestamp() } : {}),
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
      setShowForm(false);
      resetForm();
      setBanner(editingId ? 'Tournament updated.' : 'Tournament created.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save tournament.');
    } finally {
      setSaving(false);
    }
  };

  const handleStateToggle = async (
    t: Tournament,
    updates: { isPublished?: boolean; registrationLocked?: boolean; status?: TournamentStatus }
  ) => {
    setActionLoadingId(t.tournamentId);
    setError(null);
    setBanner(null);
    try {
      if (functions) {
        try {
          const fn = httpsCallable(functions, 'proAdminSetTournamentState');
          await fn({ tournamentId: t.tournamentId, ...updates });
          setBanner(`Updated ${t.tournamentName}.`);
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
      await updateDoc(doc(db, 'tournaments', t.tournamentId), {
        ...updates,
        updatedAt: serverTimestamp(),
      });
      setBanner(`Updated ${t.tournamentName}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update tournament state.');
    } finally {
      setActionLoadingId(null);
    }
  };

  const handleReviewApp = async (
    applicationId: string,
    decision:
      | 'Under Review'
      | 'Roster Under Review'
      | 'Approved'
      | 'Rejected'
      | 'Resubmission Required'
      | 'Disqualified',
    reason = ''
  ) => {
    setActionLoadingId(applicationId);
    setError(null);
    setBanner(null);
    const trimmedReason = reason.trim();
    if (
      (decision === 'Rejected' ||
        decision === 'Disqualified' ||
        decision === 'Resubmission Required') &&
      !trimmedReason
    ) {
      setError(`Please enter a clear reason before marking ${decision}.`);
      setActionLoadingId(null);
      return;
    }

    try {
      if (functions) {
        try {
          const fn = httpsCallable(functions, 'proAdminReviewApplication');
          await fn({
            applicationId,
            decision,
            reason: trimmedReason,
            ...(exceptionReason.trim() ? { exceptionReason: exceptionReason.trim() } : {}),
          });
          setReviewingApp(null);
          setDecisionReason('');
          setExceptionReason('');
          setBanner(`Application marked as ${decision}.`);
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
      const firestore = db;
      let txResult: {
        tournamentId: string;
        tournamentName: string;
        teamName: string;
        leaderUid: string;
        rosterUids: string[];
        registrationReferenceId?: string;
      } | null = null;

      await runTransaction(firestore, async (tx) => {
        const appRef = doc(firestore, 'tournamentApplications', applicationId);
        const appSnap = await tx.get(appRef);
        if (!appSnap.exists()) {
          throw new Error('Application document not found.');
        }
        const appData = appSnap.data() as TournamentApplication;
        const tourneyRef = doc(firestore, 'tournaments', appData.tournamentId);
        const tourneySnap = await tx.get(tourneyRef);
        const tourneyData = tourneySnap.exists()
          ? (tourneySnap.data() as Tournament)
          : undefined;

        const wasApproved = isApplicationApproved(appData.status);
        let regRef = appData.registrationReferenceId;

        if (decision === 'Approved') {
          const fee = Number(tourneyData?.registrationFeeInr ?? 0);
          if (fee > 0 && !isPaymentApproved(appData.paymentStatus)) {
            throw new Error(
              'Payment must be verified & approved before final application approval.'
            );
          }
          if (
            !wasApproved &&
            tourneyData &&
            (tourneyData.registeredTeamsCount ?? 0) >= (tourneyData.maxTeams ?? 999)
          ) {
            throw new Error('Tournament has already reached maximum team capacity.');
          }
          if (!regRef) {
            regRef = generateRegistrationReferenceId(
              appData.tournamentId,
              appData.teamId
            );
          }
          tx.update(appRef, {
            status: 'Approved',
            reviewNote: trimmedReason,
            exceptionReason: exceptionReason.trim(),
            registrationReferenceId: regRef,
            rosterLocked: true,
            reviewedBy: user?.uid ?? 'pro_admin',
            reviewedAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          if (tourneySnap.exists() && !wasApproved) {
            const rosterUids = Array.isArray(appData.rosterUids)
              ? appData.rosterUids.filter((id) => !id.startsWith('manual_'))
              : [];
            tx.update(tourneyRef, {
              registeredTeamsCount: increment(1),
              ...(rosterUids.length > 0
                ? { registeredPlayerUids: arrayUnion(...rosterUids) }
                : {}),
              updatedAt: serverTimestamp(),
            });
          }
        } else {
          tx.update(appRef, {
            status: decision,
            reviewNote: trimmedReason,
            ...(decision === 'Rejected' ||
            decision === 'Disqualified' ||
            decision === 'Resubmission Required'
              ? { rosterLocked: false }
              : {}),
            reviewedBy: user?.uid ?? 'pro_admin',
            reviewedAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          if (
            tourneySnap.exists() &&
            wasApproved &&
            (decision === 'Rejected' || decision === 'Disqualified')
          ) {
            tx.update(tourneyRef, {
              registeredTeamsCount: Math.max(
                0,
                Number(tourneyData?.registeredTeamsCount ?? 1) - 1
              ),
              updatedAt: serverTimestamp(),
            });
          }
        }

        txResult = {
          tournamentId: appData.tournamentId,
          tournamentName: appData.tournamentName,
          teamName: appData.teamName,
          leaderUid: appData.leaderUid,
          rosterUids: Array.isArray(appData.rosterUids) ? appData.rosterUids : [],
          registrationReferenceId: regRef,
        };
      });

      const resolved = txResult as {
        tournamentId: string;
        tournamentName: string;
        teamName: string;
        leaderUid: string;
        rosterUids: string[];
        registrationReferenceId?: string;
      } | null;

      if (resolved) {
        const recipients = new Set<string>([resolved.leaderUid]);
        if (decision === 'Approved') {
          resolved.rosterUids
            .filter((uid) => uid && !uid.startsWith('manual_'))
            .forEach((uid) => recipients.add(uid));
        }

        await Promise.all(
          Array.from(recipients).map((recipientUid) =>
            addDoc(collection(firestore, 'notifications'), {
              uid: recipientUid,
              title:
                decision === 'Approved'
                  ? 'Tournament Registration Confirmed'
                  : `Tournament Application: ${decision}`,
              message:
                decision === 'Approved'
                  ? `${resolved.teamName} is officially registered for ${resolved.tournamentName}. Ref: ${resolved.registrationReferenceId}.`
                  : trimmedReason ||
                    `${resolved.teamName}'s application for ${resolved.tournamentName} is now ${decision}.`,
              accent: decision === 'Approved' ? 'emerald' : 'blue',
              read: false,
              link: `/tournaments/${resolved.tournamentId}`,
              createdAt: serverTimestamp(),
            }).catch(() => {})
          )
        );

        await addDoc(collection(firestore, 'auditLogs'), {
          actorUid: user?.uid ?? 'pro_admin',
          actorEmail: user?.email ?? '',
          action: `PRO_ADMIN_APPLICATION_${decision.toUpperCase().replace(/\s+/g, '_')}`,
          targetId: applicationId,
          details: {
            tournamentId: resolved.tournamentId,
            teamName: resolved.teamName,
            decision,
            reason: trimmedReason,
            registrationReferenceId: resolved.registrationReferenceId ?? null,
          },
          createdAt: serverTimestamp(),
        }).catch(() => {});
      }

      setReviewingApp(null);
      setDecisionReason('');
      setExceptionReason('');
      setBanner(`Application marked as ${decision}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to review application.');
    } finally {
      setActionLoadingId(null);
    }
  };

  const handleOpenPaymentScreenshot = async (payment: TournamentPaymentRecord) => {
    setInspectingPayment(payment);
    setInspectingScreenshotUrl(null);
    setLoadingScreenshot(true);
    try {
      const resolved = await resolvePaymentScreenshotUrl(
        payment.screenshotStoragePath,
        payment.screenshotDataUrl
      );
      setInspectingScreenshotUrl(resolved);
    } catch {
      setInspectingScreenshotUrl(null);
    } finally {
      setLoadingScreenshot(false);
    }
  };

  const handleReviewTournamentPayment = async (
    payment: TournamentPaymentRecord,
    decision: 'under_review' | 'approved' | 'rejected' | 'resubmission_required',
    reason = ''
  ) => {
    setActionLoadingId(payment.paymentId);
    setError(null);
    setBanner(null);
    try {
      if (functions) {
        try {
          const fn = httpsCallable(functions, 'proAdminReviewTournamentPayment');
          await fn({ paymentId: payment.paymentId, decision, reason });
          setPaymentReasonTarget(null);
          setPaymentReviewReason('');
          setBanner(
            `Tournament payment for ${payment.teamName} marked as ${decision.replace('_', ' ')}.`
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
      await updateDoc(doc(db, 'tournamentPayments', payment.paymentId), {
        status: decision,
        rejectionReason:
          decision === 'rejected' || decision === 'resubmission_required' ? trimmedReason : '',
        reviewedBy: user?.uid ?? 'pro_admin',
        reviewedByName: user?.displayName ?? 'Pro Admin',
        reviewedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      const appId = `${payment.tournamentId}_${payment.teamId}`;
      const existingApp = applications.find((a) => a.applicationId === appId);
      if (existingApp) {
        const nextAppStatus = isApplicationApproved(existingApp.status)
          ? existingApp.status
          : decision === 'approved'
            ? 'Payment Verified'
            : decision === 'under_review'
              ? 'Payment Under Review'
              : decision === 'resubmission_required'
                ? 'Resubmission Required'
                : 'Payment Pending';
        await updateDoc(doc(db, 'tournamentApplications', appId), {
          paymentStatus: decision,
          paymentId: payment.paymentId,
          status: nextAppStatus,
          ...(trimmedReason &&
          (decision === 'rejected' || decision === 'resubmission_required')
            ? { reviewNote: trimmedReason }
            : {}),
          updatedAt: serverTimestamp(),
        });
      }

      await addDoc(collection(db, 'notifications'), {
        uid: payment.leaderUid,
        title:
          decision === 'approved'
            ? 'Tournament Payment Approved'
            : decision === 'resubmission_required'
              ? 'Tournament Payment Resubmission Required'
              : decision === 'rejected'
                ? 'Tournament Payment Rejected'
                : 'Tournament Payment Under Review',
        message:
          decision === 'approved'
            ? `Your ₹${payment.amount} payment (UTR: ${payment.transactionId}) for ${payment.tournamentName} has been approved.`
            : trimmedReason ||
              `Payment status for ${payment.tournamentName} updated to ${decision.replace('_', ' ')}.`,
        accent: decision === 'approved' ? 'emerald' : 'blue',
        read: false,
        link: `/tournaments/${payment.tournamentId}`,
        createdAt: serverTimestamp(),
      }).catch(() => {});

      await addDoc(collection(db, 'auditLogs'), {
        actorUid: user?.uid ?? 'pro_admin',
        actorEmail: user?.email ?? '',
        action: `PRO_ADMIN_TOURNAMENT_PAYMENT_${decision.toUpperCase()}`,
        targetId: payment.paymentId,
        details: {
          tournamentId: payment.tournamentId,
          teamId: payment.teamId,
          transactionId: payment.transactionId,
          reason: trimmedReason,
        },
        createdAt: serverTimestamp(),
      });

      setPaymentReasonTarget(null);
      setPaymentReviewReason('');
      setBanner(
        `Tournament payment for ${payment.teamName} marked as ${decision.replace('_', ' ')}.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to review tournament payment.');
    } finally {
      setActionLoadingId(null);
    }
  };

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <GlassCard className="p-6" glow="emerald">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
            <div>
              <div className="inline-flex items-center gap-2 rounded-full border border-emerald-400/30 bg-emerald-500/15 px-3 py-1 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                <Shield className="h-3.5 w-3.5" />
                <span>Pro Admin Tournament Panel</span>
              </div>
              <h1 className="mt-3 font-display text-2xl font-bold text-slate-900 dark:text-white sm:text-3xl">
                Tournament Creation &amp; Registration Control
              </h1>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                All deadlines use Asia/Kolkata (IST) and are enforced on the server.
              </p>
            </div>

            <PrimaryButton
              onClick={() => {
                if (showForm) {
                  setShowForm(false);
                  resetForm();
                } else {
                  resetForm();
                  setShowForm(true);
                }
              }}
              leftIcon={showForm ? <X className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
            >
              {showForm ? 'Close Form' : 'Create Tournament'}
            </PrimaryButton>
          </div>
        </GlassCard>

        {/* 8 Pro Admin KPIs */}
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {[
            { label: 'Total Tournaments', value: stats.totalTournaments },
            { label: 'Upcoming Tournaments', value: stats.upcoming },
            { label: 'Open Registrations', value: stats.openRegistrations },
            { label: 'Total Applications', value: stats.totalApplications },
            { label: 'Pending Team Reviews', value: stats.pendingReviews },
            { label: 'Approved Teams', value: stats.approvedTeams },
            { label: 'Rejected / Disqualified', value: stats.rejectedTeams },
            { label: 'Available Team Slots', value: stats.availableSlots },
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

        {/* Create / Edit Tournament Form */}
        {showForm && (
          <GlassCard className="p-6" glow="emerald">
            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
              {editingId ? `Edit Tournament (${editingId})` : 'Create New Tournament'}
            </h2>

            <form onSubmit={handleSaveTournament} className="mt-4 space-y-4">
              <div className="flex items-center gap-4">
                <UserAvatar name={tournamentName || 'TRN'} src={bannerUrl} size="lg" />
                <input
                  ref={bannerInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handleBannerUpload}
                  className="hidden"
                />
                <PrimaryButton
                  type="button"
                  size="sm"
                  variant="secondary"
                  loading={uploadingBanner}
                  onClick={() => bannerInputRef.current?.click()}
                  leftIcon={<Camera className="h-3.5 w-3.5" />}
                >
                  Upload Logo / Banner
                </PrimaryButton>
              </div>

              <div className="grid gap-3 sm:grid-cols-4">
                <input
                  type="text"
                  required
                  value={tournamentName}
                  onChange={(e) => setTournamentName(e.target.value)}
                  placeholder="Tournament Name"
                  className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm text-slate-900 dark:border-white/10 dark:bg-white/5 dark:text-white"
                />
                <input
                  type="text"
                  required
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  placeholder="Location / Venue"
                  className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm text-slate-900 dark:border-white/10 dark:bg-white/5 dark:text-white"
                />
                <select
                  value={gameCategory}
                  onChange={(e) => setGameCategory(e.target.value)}
                  aria-label="Tournament game category"
                  className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 dark:border-white/10 dark:bg-slate-900 dark:text-white"
                >
                  {['Cricket', 'Leather Ball Cricket', 'Tennis Ball Cricket', 'Box Cricket'].map(
                    (cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    )
                  )}
                </select>
                <select
                  value={format}
                  onChange={(e) => setFormat(e.target.value as TournamentFormat)}
                  className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 dark:border-white/10 dark:bg-slate-900 dark:text-white"
                >
                  {formats.map((f) => (
                    <option key={f} value={f}>
                      Format: {f}
                    </option>
                  ))}
                </select>
              </div>

              <textarea
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Tournament description..."
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm text-slate-900 dark:border-white/10 dark:bg-white/5 dark:text-white"
              />

              <div className="grid gap-3 sm:grid-cols-5">
                <div>
                  <label className="mb-1 block text-[11px] text-slate-500">Max Teams</label>
                  <input
                    type="number"
                    min={2}
                    required
                    value={maxTeams}
                    onChange={(e) => setMaxTeams(Number(e.target.value))}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm dark:border-white/10 dark:bg-white/5"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] text-slate-500">Min Players</label>
                  <input
                    type="number"
                    min={5}
                    required
                    value={minPlayers}
                    onChange={(e) => setMinPlayers(Number(e.target.value))}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm dark:border-white/10 dark:bg-white/5"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] text-slate-500">Max Players</label>
                  <input
                    type="number"
                    min={minPlayers}
                    required
                    value={maxPlayers}
                    onChange={(e) => setMaxPlayers(Number(e.target.value))}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm dark:border-white/10 dark:bg-white/5"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] text-slate-500">Start Date</label>
                  <input
                    type="date"
                    required
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-white/10 dark:bg-white/5"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] text-slate-500">End Date</label>
                  <input
                    type="date"
                    required
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-white/10 dark:bg-white/5"
                  />
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                {[
                  { label: 'Reg. Open (IST)', val: regOpenIst, set: setRegOpenIst },
                  { label: 'Reg. Close (IST)', val: regCloseIst, set: setRegCloseIst },
                  { label: 'Team Verify Deadline', val: teamVerIst, set: setTeamVerIst },
                  { label: 'Final Roster Deadline', val: finalRosterIst, set: setFinalRosterIst },
                  { label: 'Roster Lock (IST)', val: rosterLockIst, set: setRosterLockIst },
                ].map((d) => (
                  <div key={d.label}>
                    <label className="mb-1 block text-[11px] text-slate-500">{d.label}</label>
                    <input
                      type="datetime-local"
                      required
                      value={d.val}
                      onChange={(e) => d.set(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs dark:border-white/10 dark:bg-white/5"
                    />
                  </div>
                ))}
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value as TournamentStatus)}
                  className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-white/10 dark:bg-slate-900"
                >
                  {statuses.map((s) => (
                    <option key={s} value={s}>
                      Status: {s}
                    </option>
                  ))}
                </select>
                <label className="flex items-center gap-2 text-xs">
                  <input
                    type="checkbox"
                    checked={requireVerifiedTeam}
                    onChange={(e) => setRequireVerifiedTeam(e.target.checked)}
                  />
                  Require Verified Team
                </label>
                <label className="flex items-center gap-2 text-xs">
                  <input
                    type="checkbox"
                    checked={requireVerifiedPlayers}
                    onChange={(e) => setRequireVerifiedPlayers(e.target.checked)}
                  />
                  Require Verified Players
                </label>
              </div>

              <div className="grid gap-3 sm:grid-cols-4">
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                    Terms Version
                  </label>
                  <input
                    type="text"
                    value={termsVersion}
                    onChange={(e) => setTermsVersion(e.target.value)}
                    placeholder="v1.0"
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-white/10 dark:bg-white/5"
                  />
                </div>
                <div className="sm:col-span-3">
                  <label className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                    Tournament Rules &amp; Terms (shown in Step 3 of registration)
                  </label>
                  <textarea
                    rows={2}
                    value={termsText}
                    onChange={(e) => setTermsText(e.target.value)}
                    placeholder="Optional tournament-specific rules, match timings, equipment rules, or organizer terms..."
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-white/10 dark:bg-white/5"
                  />
                </div>
              </div>

              {/* Tournament Payment Details */}
              <div className="space-y-4 rounded-2xl border border-emerald-400/25 bg-emerald-500/[0.04] p-4 dark:border-emerald-400/20">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
                      <QrCode className="h-4 w-4 text-emerald-500" />
                      <span>Tournament Payment Details (Manual UPI QR)</span>
                    </h3>
                    <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                      Set fee &gt; 0 and upload this tournament&apos;s specific UPI QR code. Teams cannot submit payments if QR is missing.
                    </p>
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-[11px] text-slate-500">
                      Tournament Registration Fee (INR)
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={registrationFeeInr}
                      onChange={(e) => setRegistrationFeeInr(Math.max(0, Number(e.target.value) || 0))}
                      placeholder="0 for free"
                      className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs dark:border-white/10 dark:bg-white/5"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] text-slate-500">
                      Payment Deadline (IST, optional)
                    </label>
                    <input
                      type="datetime-local"
                      value={paymentDeadlineIst}
                      onChange={(e) => setPaymentDeadlineIst(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs dark:border-white/10 dark:bg-white/5"
                    />
                  </div>
                </div>

                <div className="grid gap-4 sm:grid-cols-[180px_1fr] sm:items-start">
                  <div className="space-y-2">
                    <input
                      ref={qrInputRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={handleQrUpload}
                      className="hidden"
                    />
                    <div className="flex h-40 w-40 items-center justify-center overflow-hidden rounded-2xl border border-dashed border-emerald-400/40 bg-white dark:bg-slate-950/60">
                      {paymentQrUrl ? (
                        <img
                          src={paymentQrUrl}
                          alt="Tournament UPI QR"
                          className="h-full w-full object-contain p-2"
                        />
                      ) : (
                        <div className="px-3 text-center text-[11px] text-slate-400">
                          No QR uploaded
                        </div>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <PrimaryButton
                        type="button"
                        size="sm"
                        variant="secondary"
                        loading={uploadingQr}
                        onClick={() => qrInputRef.current?.click()}
                        leftIcon={<QrCode className="h-3.5 w-3.5" />}
                      >
                        {paymentQrUrl ? 'Replace QR' : 'Upload QR'}
                      </PrimaryButton>
                      {paymentQrUrl && (
                        <PrimaryButton
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() => setPaymentQrUrl(null)}
                        >
                          Remove
                        </PrimaryButton>
                      )}
                    </div>
                  </div>

                  <div>
                    <label className="mb-1 block text-[11px] text-slate-500">
                      UPI Payment Instructions
                    </label>
                    <textarea
                      rows={4}
                      value={paymentInstructions}
                      onChange={(e) => setPaymentInstructions(e.target.value)}
                      placeholder="e.g., Pay exact registration fee via GPay/PhonePe/Paytm UPI to the QR code. Enter the 12-digit UTR number and upload your payment confirmation screenshot."
                      className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs dark:border-white/10 dark:bg-white/5"
                    />
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <label className="flex items-center gap-2 text-xs font-medium">
                  <input
                    type="checkbox"
                    checked={isPublished}
                    onChange={(e) => setIsPublished(e.target.checked)}
                  />
                  Publish to Public Website
                </label>
                <PrimaryButton type="submit" loading={saving}>
                  {editingId ? 'Save Tournament' : 'Create Tournament'}
                </PrimaryButton>
              </div>
            </form>
          </GlassCard>
        )}

        {/* Tournament Management Table */}
        <GlassCard className="p-6 overflow-x-auto" glow="teal">
          <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
            Tournament Management Table
          </h2>
          <table className="mt-4 w-full min-w-[700px] text-left text-xs">
            <thead className="border-b border-slate-200 text-slate-500 dark:border-white/10 dark:text-slate-400">
              <tr>
                <th className="py-2.5 pr-4">Tournament</th>
                <th className="py-2.5 pr-4">Status</th>
                <th className="py-2.5 pr-4">Teams</th>
                <th className="py-2.5 pr-4">Reg. Deadline (IST)</th>
                <th className="py-2.5">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/70 dark:divide-white/10">
              {tournaments.map((t) => (
                <tr key={t.tournamentId}>
                  <td className="py-3 pr-4 font-semibold text-slate-900 dark:text-white">
                    {t.tournamentName}
                    <span className="ml-2 font-mono text-[10px] text-emerald-500">
                      {t.tournamentId}
                    </span>
                  </td>
                  <td className="py-3 pr-4">
                    <span className="rounded-full border border-emerald-400/30 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                      {t.status} {!t.isPublished && '(Unpublished)'}
                    </span>
                  </td>
                  <td className="py-3 pr-4">
                    {t.registeredTeamsCount} / {t.maxTeams}
                  </td>
                  <td className="py-3 pr-4 text-slate-500 dark:text-slate-400">
                    {formatKolkataDateTime(t.registrationCloseAt)}
                  </td>
                  <td className="py-3 flex flex-wrap gap-1.5">
                    <Link to={`/tournaments/${t.tournamentId}`}>
                      <PrimaryButton size="sm" variant="ghost" leftIcon={<Eye className="h-3 w-3" />}>
                        View
                      </PrimaryButton>
                    </Link>
                    <PrimaryButton
                      size="sm"
                      variant="secondary"
                      onClick={() => openEdit(t)}
                      leftIcon={<Edit3 className="h-3 w-3" />}
                    >
                      Edit
                    </PrimaryButton>
                    <PrimaryButton
                      size="sm"
                      variant="secondary"
                      onClick={() => setSelectedTournamentId(t.tournamentId)}
                    >
                      Applications
                    </PrimaryButton>
                    <PrimaryButton
                      size="sm"
                      variant="secondary"
                      loading={actionLoadingId === t.tournamentId}
                      onClick={() => handleStateToggle(t, { isPublished: !t.isPublished })}
                    >
                      {t.isPublished ? 'Unpublish' : 'Publish'}
                    </PrimaryButton>
                    <PrimaryButton
                      size="sm"
                      variant={t.registrationLocked ? 'secondary' : 'danger'}
                      loading={actionLoadingId === t.tournamentId}
                      onClick={() =>
                        handleStateToggle(t, {
                          registrationLocked: !t.registrationLocked,
                          status: t.registrationLocked ? 'Registration Open' : 'Registration Closed',
                        })
                      }
                      leftIcon={
                        t.registrationLocked ? (
                          <Unlock className="h-3 w-3" />
                        ) : (
                          <Lock className="h-3 w-3" />
                        )
                      }
                    >
                      {t.registrationLocked ? 'Reopen' : 'Close Reg'}
                    </PrimaryButton>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </GlassCard>

        {/* Application Review Panel */}
        <GlassCard className="p-6" glow="blue">
          <div className="flex flex-col justify-between gap-3 border-b border-slate-200/80 pb-4 dark:border-white/10 sm:flex-row sm:items-center">
            <div className="flex items-center gap-2">
              <Trophy className="h-5 w-5 text-emerald-500" />
              <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                Tournament Applications ({filteredApps.length})
              </h2>
            </div>

            <select
              value={selectedTournamentId}
              onChange={(e) => setSelectedTournamentId(e.target.value)}
              className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-white/10 dark:bg-slate-900"
            >
              <option value="">All Tournaments</option>
              {tournaments.map((t) => (
                <option key={t.tournamentId} value={t.tournamentId}>
                  {t.tournamentName}
                </option>
              ))}
            </select>
          </div>

          {filteredApps.length === 0 ? (
            <p className="py-8 text-center text-sm text-slate-500 dark:text-slate-400">
              No team applications found for this selection.
            </p>
          ) : (
            <div className="mt-4 space-y-3">
              {filteredApps.map((app) => {
                const linkedPayment = tournamentPayments.find(
                  (p) =>
                    p.paymentId === app.paymentId ||
                    (p.tournamentId === app.tournamentId && p.teamId === app.teamId)
                );
                const appTourney = tournaments.find(
                  (t) => t.tournamentId === app.tournamentId
                );
                const feeInr = Number(appTourney?.registrationFeeInr ?? app.amount ?? 0);
                const paymentApproved =
                  feeInr <= 0 || isPaymentApproved(app.paymentStatus);
                const appBadge = getApplicationStatusDisplay(app.status);

                return (
                <div
                  key={app.applicationId}
                  className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200/80 bg-slate-50/80 p-4 dark:border-white/10 dark:bg-white/[0.03] sm:flex-row sm:items-center"
                >
                  <div className="flex items-start gap-3">
                    <UserAvatar name={app.teamName} src={app.teamLogoURL} size="md" />
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-sm font-bold text-slate-900 dark:text-white">
                          {app.teamName}
                        </p>
                        <VerificationStatusBadge status={app.teamVerificationStatus} />
                        <span
                          className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${appBadge.badgeClass}`}
                        >
                          {appBadge.label}
                        </span>
                        {app.paymentStatus && (
                          <span
                            className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${getPaymentStatusDisplay(app.paymentStatus).badgeClass}`}
                          >
                            Payment: {getPaymentStatusDisplay(app.paymentStatus).label}
                          </span>
                        )}
                        {app.registrationReferenceId && (
                          <span className="rounded-full border border-emerald-400/30 bg-emerald-500/10 px-2.5 py-0.5 font-mono text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                            Ref: {app.registrationReferenceId}
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                        {app.tournamentName} • Leader: {app.leaderName} • {app.roster.length} players
                        {app.captainName ? ` • C: ${app.captainName}` : ''}
                      </p>
                      {(app.transactionId || linkedPayment?.transactionId) && (
                        <p className="mt-0.5 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                          UTR: {app.transactionId ?? linkedPayment?.transactionId}
                          {feeInr > 0 ? ` • ₹${feeInr}` : ''}
                          {typeof app.submittedAt === 'string' && app.submittedAt
                            ? ` • Submitted ${formatKolkataDateTime(app.submittedAt)}`
                            : ''}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {linkedPayment && (
                      <PrimaryButton
                        size="sm"
                        variant="secondary"
                        onClick={() => handleOpenPaymentScreenshot(linkedPayment)}
                        leftIcon={<Eye className="h-3.5 w-3.5" />}
                      >
                        Screenshot
                      </PrimaryButton>
                    )}
                    <PrimaryButton
                      size="sm"
                      variant="secondary"
                      onClick={() => {
                        setDecisionReason('');
                        setReviewingApp(app);
                      }}
                    >
                      Review Roster
                    </PrimaryButton>
                    {app.status !== 'Approved' && (
                      <PrimaryButton
                        size="sm"
                        disabled={!paymentApproved}
                        loading={actionLoadingId === app.applicationId}
                        onClick={() => handleReviewApp(app.applicationId, 'Approved')}
                        leftIcon={<Check className="h-3.5 w-3.5" />}
                      >
                        Approve
                      </PrimaryButton>
                    )}
                  </div>
                </div>
                );
              })}
            </div>
          )}
        </GlassCard>

        {/* Tournament Payment Verification */}
        <GlassCard className="p-6" glow="blue">
          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
            <div>
              <h2 className="flex items-center gap-2 font-display text-lg font-bold text-slate-900 dark:text-white">
                <IndianRupee className="h-5 w-5 text-blue-500" />
                <span>Tournament Payment Verification</span>
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Verify UPI Transaction IDs / UTRs and private payment screenshots submitted by Team Leaders.
              </p>
            </div>
            <span className="rounded-full border border-amber-400/30 bg-amber-500/10 px-3 py-1 text-xs font-semibold text-amber-700 dark:text-amber-300">
              Pending Review:{' '}
              {
                filteredPayments.filter(
                  (p) => p.status === 'submitted' || p.status === 'under_review'
                ).length
              }
            </span>
          </div>

          {filteredPayments.length === 0 ? (
            <p className="mt-4 text-sm text-slate-500 dark:text-slate-400">
              No tournament payment submissions yet for this filter.
            </p>
          ) : (
            <div className="mt-4 space-y-3">
              {filteredPayments.map((pay) => {
                const badge = getPaymentStatusDisplay(pay.status);
                const busy = actionLoadingId === pay.paymentId;
                return (
                  <div
                    key={pay.paymentId}
                    className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200/80 bg-slate-50/80 p-4 dark:border-white/10 dark:bg-white/[0.03] lg:flex-row lg:items-center"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-sm font-bold text-slate-900 dark:text-white">
                          {pay.teamName}
                        </p>
                        <span className="rounded-full border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-700 dark:border-white/10 dark:bg-white/10 dark:text-slate-200">
                          ₹{pay.amount} {pay.currency || 'INR'}
                        </span>
                        <span
                          className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${badge.badgeClass}`}
                        >
                          {badge.label}
                        </span>
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-300">
                        Tournament: <span className="font-semibold">{pay.tournamentName}</span> • Leader:{' '}
                        <span className="font-semibold">{pay.leaderName}</span>
                        {pay.payerName ? ` • Payer: ${pay.payerName}` : ''}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        UTR / Transaction ID:{' '}
                        <span className="font-mono font-semibold text-slate-900 dark:text-white">
                          {pay.transactionId}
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
                        onClick={() => handleOpenPaymentScreenshot(pay)}
                        leftIcon={<Eye className="h-3.5 w-3.5" />}
                      >
                        View Screenshot
                      </PrimaryButton>
                      {pay.status !== 'approved' && (
                        <>
                          {pay.status === 'submitted' && (
                            <PrimaryButton
                              size="sm"
                              variant="ghost"
                              loading={busy}
                              onClick={() => handleReviewTournamentPayment(pay, 'under_review')}
                            >
                              Mark Under Review
                            </PrimaryButton>
                          )}
                          <PrimaryButton
                            size="sm"
                            loading={busy}
                            onClick={() => handleReviewTournamentPayment(pay, 'approved')}
                            leftIcon={<Check className="h-3.5 w-3.5" />}
                          >
                            Approve Payment
                          </PrimaryButton>
                          <PrimaryButton
                            size="sm"
                            variant="secondary"
                            loading={busy}
                            onClick={() => {
                              setPaymentReviewReason('');
                              setPaymentReasonTarget({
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
                              setPaymentReviewReason('');
                              setPaymentReasonTarget({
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

        {/* One-Click User Role & Admin Switcher */}
        <GlassCard className="p-6" glow="emerald">
          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
            <div>
              <h2 className="flex items-center gap-2 font-display text-lg font-bold text-slate-900 dark:text-white">
                <UserCog className="h-5 w-5 text-emerald-500" />
                <span>One-Click Role &amp; Admin Switcher</span>
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Assign or switch any user between User, Team Leader, Admin, and Pro Admin with one click.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Users className="h-4 w-4 text-slate-400" />
              <input
                type="text"
                value={userSearch}
                onChange={(e) => setUserSearch(e.target.value)}
                placeholder="Search name, email, Player ID..."
                className="w-64 rounded-xl border border-slate-200 bg-white/80 px-3 py-1.5 text-xs text-slate-900 outline-none focus:border-emerald-400 dark:border-white/15 dark:bg-white/5 dark:text-white"
              />
            </div>
          </div>

          <div className="mt-4 space-y-2.5">
            {filteredUsers.slice(0, 30).map((u) => {
              const isSelf = u.uid === user?.uid;
              const isUpdating = roleUpdatingUid === u.uid;
              return (
                <div
                  key={u.uid}
                  className="flex flex-col justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white/60 p-3.5 dark:border-white/10 dark:bg-white/[0.03] lg:flex-row lg:items-center"
                >
                  <div className="flex items-center gap-3">
                    <UserAvatar name={u.displayName} src={u.photoURL} size="sm" />
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-slate-900 dark:text-white">
                          {u.displayName || 'Unnamed User'}
                        </span>
                        <span className="rounded-full bg-slate-200/80 px-2 py-0.5 text-[11px] font-semibold uppercase text-slate-700 dark:bg-white/10 dark:text-slate-200">
                          {u.role}
                        </span>
                        {u.canVerifyAadhaar && (
                          <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                            Aadhaar Reviewer
                          </span>
                        )}
                        {isSelf && (
                          <span className="rounded-full bg-teal-500/15 px-2 py-0.5 text-[11px] font-semibold text-teal-700 dark:text-teal-300">
                            You
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {u.email} • {u.playerId}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    <PrimaryButton
                      size="sm"
                      variant={u.role === 'user' ? 'primary' : 'secondary'}
                      disabled={isSelf || isUpdating || u.role === 'user'}
                      loading={isUpdating}
                      onClick={() => handleSetUserRole(u.uid, 'user', false)}
                    >
                      User
                    </PrimaryButton>
                    <PrimaryButton
                      size="sm"
                      variant={u.role === 'team_leader' ? 'primary' : 'secondary'}
                      disabled={isSelf || isUpdating || u.role === 'team_leader'}
                      loading={isUpdating}
                      onClick={() => handleSetUserRole(u.uid, 'team_leader', false)}
                    >
                      Team Leader
                    </PrimaryButton>
                    <PrimaryButton
                      size="sm"
                      variant={u.role === 'admin' && !u.canVerifyAadhaar ? 'primary' : 'secondary'}
                      disabled={isSelf || isUpdating || (u.role === 'admin' && !u.canVerifyAadhaar)}
                      loading={isUpdating}
                      onClick={() => handleSetUserRole(u.uid, 'admin', false)}
                    >
                      Make Admin
                    </PrimaryButton>
                    <PrimaryButton
                      size="sm"
                      variant={u.role === 'admin' && u.canVerifyAadhaar ? 'primary' : 'secondary'}
                      disabled={isSelf || isUpdating || (u.role === 'admin' && Boolean(u.canVerifyAadhaar))}
                      loading={isUpdating}
                      onClick={() => handleSetUserRole(u.uid, 'admin', true)}
                    >
                      Admin + Aadhaar
                    </PrimaryButton>
                    <PrimaryButton
                      size="sm"
                      variant={u.role === 'pro_admin' ? 'primary' : 'secondary'}
                      disabled={isUpdating || u.role === 'pro_admin'}
                      loading={isUpdating}
                      onClick={() => handleSetUserRole(u.uid, 'pro_admin', false)}
                    >
                      Pro Admin
                    </PrimaryButton>
                    <PrimaryButton
                      size="sm"
                      variant="secondary"
                      onClick={() => setInspectUid(u.uid)}
                    >
                      View Details &amp; Aadhaar
                    </PrimaryButton>
                  </div>
                </div>
              );
            })}
            {filteredUsers.length === 0 && (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                No users match your search.
              </p>
            )}
          </div>
        </GlassCard>

        {/* Status-Driven Player Verification & Account Management */}
        <GlassCard className="p-6" glow="teal">
          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
            <div>
              <h2 className="flex items-center gap-2 font-display text-lg font-bold text-slate-900 dark:text-white">
                <Users className="h-5 w-5 text-teal-500" />
                <span>Player Verification &amp; Status Management</span>
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Action buttons reflect each player’s current verification and active status.
              </p>
            </div>
            <select
              value={playerStatusFilter}
              onChange={(e) => setPlayerStatusFilter(e.target.value)}
              aria-label="Filter players by status"
              className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs dark:border-white/10 dark:bg-slate-900"
            >
              <option value="all">All Statuses</option>
              <option value="pending">Pending</option>
              <option value="verified">Verified</option>
              <option value="resubmission_required">Resubmission Required</option>
              <option value="rejected">Rejected</option>
              <option value="not_verified">Incomplete</option>
              <option value="deactivated">Deactivated</option>
            </select>
          </div>

          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[680px] text-left text-xs">
              <thead className="border-b border-slate-200 text-slate-500 dark:border-white/10">
                <tr>
                  <th className="py-2 pr-3">Player</th>
                  <th className="py-2 pr-3">Team</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/70 dark:divide-white/10">
                {filteredManagedPlayers.map((p) => (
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
                        actionLoadingId={actionLoadingId}
                        onVerify={(pid) => handleVerifyPlayer(pid, 'verified')}
                        onRequestResubmission={(target) => {
                          setPlayerReviewReason('');
                          setPlayerReasonTarget({
                            playerId: target.playerId,
                            displayName: target.displayName,
                            status: 'resubmission_required',
                          });
                        }}
                        onReject={(target) => {
                          setPlayerReviewReason('');
                          setPlayerReasonTarget({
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
                        onToggleActive={handleTogglePlayerActive}
                        onViewDetails={(targetUid) => setInspectUid(targetUid)}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {filteredManagedPlayers.length === 0 && (
              <p className="py-6 text-center text-xs text-slate-500">
                No players match this filter.
              </p>
            )}
          </div>
        </GlassCard>
      </div>

      {/* Full Roster & Decision Modal */}
      {reviewingApp && (() => {
        const modalPayment = tournamentPayments.find(
          (p) =>
            p.paymentId === reviewingApp.paymentId ||
            (p.tournamentId === reviewingApp.tournamentId &&
              p.teamId === reviewingApp.teamId)
        );
        const modalTourney = tournaments.find(
          (t) => t.tournamentId === reviewingApp.tournamentId
        );
        const modalFee = Number(
          modalTourney?.registrationFeeInr ?? reviewingApp.amount ?? 0
        );
        const modalPaymentApproved =
          modalFee <= 0 || isPaymentApproved(reviewingApp.paymentStatus);

        return (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            onClick={() => setReviewingApp(null)}
            className="fixed inset-0 bg-black/70 backdrop-blur-sm"
          />
          <div className="relative z-10 max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-white/15 dark:bg-[#07101f]">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-white/10">
              <div>
                <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                  {reviewingApp.teamName} — Registration Review
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {reviewingApp.tournamentName} • Leader: {reviewingApp.leaderName}
                  {reviewingApp.leaderPlayerId ? ` (${reviewingApp.leaderPlayerId})` : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setReviewingApp(null)}
                className="rounded-lg p-1 text-slate-400 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-3 grid gap-2 rounded-2xl border border-slate-200 bg-slate-50/70 p-3 text-xs dark:border-white/10 dark:bg-white/[0.03] sm:grid-cols-2">
              <div>
                <span className="text-slate-500 dark:text-slate-400">App Status: </span>
                <span className="font-semibold text-slate-900 dark:text-white">
                  {reviewingApp.status}
                </span>
              </div>
              <div>
                <span className="text-slate-500 dark:text-slate-400">Payment: </span>
                <span className="font-semibold text-slate-900 dark:text-white">
                  {getPaymentStatusDisplay(reviewingApp.paymentStatus).label}
                  {modalFee > 0 ? ` (₹${modalFee})` : ' (Free)'}
                </span>
              </div>
              {(reviewingApp.transactionId || modalPayment?.transactionId) && (
                <div>
                  <span className="text-slate-500 dark:text-slate-400">UTR / Ref: </span>
                  <span className="font-mono font-semibold text-slate-900 dark:text-white">
                    {reviewingApp.transactionId ?? modalPayment?.transactionId}
                  </span>
                </div>
              )}
              {reviewingApp.captainName && (
                <div>
                  <span className="text-slate-500 dark:text-slate-400">Captain / VC: </span>
                  <span className="font-semibold text-slate-900 dark:text-white">
                    {reviewingApp.captainName}
                    {reviewingApp.viceCaptainName ? ` / ${reviewingApp.viceCaptainName}` : ''}
                  </span>
                </div>
              )}
              {reviewingApp.acceptedTerms && (
                <div>
                  <span className="text-slate-500 dark:text-slate-400">Terms: </span>
                  <span className="font-semibold text-emerald-600 dark:text-emerald-300">
                    Accepted ({reviewingApp.acceptedTermsVersion ?? 'v1.0'})
                  </span>
                </div>
              )}
              {modalPayment && (
                <div>
                  <PrimaryButton
                    size="sm"
                    variant="secondary"
                    onClick={() => handleOpenPaymentScreenshot(modalPayment)}
                    leftIcon={<Eye className="h-3.5 w-3.5" />}
                  >
                    View Payment Proof
                  </PrimaryButton>
                </div>
              )}
            </div>

            {!modalPaymentApproved && (
              <div className="mt-3 rounded-xl border border-amber-400/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-700 dark:text-amber-300">
                Payment must be verified &amp; approved in Tournament Payment Verification before approving this application.
              </div>
            )}

            <div className="mt-4 space-y-2">
              {reviewingApp.roster.map((m) => (
                <div
                  key={m.playerId}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-white/10 dark:bg-white/[0.03]"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <UserAvatar name={m.displayName} src={m.photoURL} size="sm" />
                    <span className="font-semibold text-slate-900 dark:text-white">
                      {m.displayName}
                    </span>
                    <span className="font-mono text-[10px] text-slate-400">{m.playerId}</span>
                    {reviewingApp.captainPlayerId === m.playerId && (
                      <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-bold text-amber-600 dark:text-amber-300">
                        C
                      </span>
                    )}
                    {reviewingApp.viceCaptainPlayerId === m.playerId && (
                      <span className="rounded bg-blue-500/15 px-1.5 py-0.5 text-[10px] font-bold text-blue-600 dark:text-blue-300">
                        VC
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <VerificationStatusBadge
                      status={m.verificationStatus ?? 'not_verified'}
                    />
                    {!m.uid.startsWith('manual_') && (
                      <PrimaryButton
                        size="sm"
                        variant="secondary"
                        onClick={() => setInspectUid(m.uid)}
                      >
                        Full Details &amp; Aadhaar
                      </PrimaryButton>
                    )}
                  </div>
                </div>
              ))}
            </div>

            <textarea
              rows={2}
              value={decisionReason}
              onChange={(e) => setDecisionReason(e.target.value)}
              placeholder="Reason (required for Resubmission, Rejection, or Disqualification)..."
              className="mt-4 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs dark:border-white/10 dark:bg-white/5"
            />
            <input
              type="text"
              value={exceptionReason}
              onChange={(e) => setExceptionReason(e.target.value)}
              placeholder="Optional exception reason (if overriding verification deadline)..."
              className="mt-2 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs dark:border-white/10 dark:bg-white/5"
            />

            <div className="mt-4 flex flex-wrap justify-end gap-2">
              <PrimaryButton
                size="sm"
                variant="secondary"
                loading={actionLoadingId === reviewingApp.applicationId}
                onClick={() =>
                  handleReviewApp(reviewingApp.applicationId, 'Roster Under Review')
                }
              >
                Roster Under Review
              </PrimaryButton>
              <PrimaryButton
                size="sm"
                variant="secondary"
                loading={actionLoadingId === reviewingApp.applicationId}
                onClick={() =>
                  handleReviewApp(
                    reviewingApp.applicationId,
                    'Resubmission Required',
                    decisionReason
                  )
                }
              >
                Request Resubmission
              </PrimaryButton>
              <PrimaryButton
                size="sm"
                variant="danger"
                loading={actionLoadingId === reviewingApp.applicationId}
                onClick={() =>
                  handleReviewApp(
                    reviewingApp.applicationId,
                    reviewingApp.status === 'Approved' ? 'Disqualified' : 'Rejected',
                    decisionReason
                  )
                }
              >
                {reviewingApp.status === 'Approved' ? 'Disqualify Team' : 'Reject Team'}
              </PrimaryButton>
              <PrimaryButton
                size="sm"
                disabled={!modalPaymentApproved}
                loading={actionLoadingId === reviewingApp.applicationId}
                onClick={() => handleReviewApp(reviewingApp.applicationId, 'Approved')}
                leftIcon={<BadgeCheck className="h-3.5 w-3.5" />}
              >
                Approve &amp; Lock Squad
              </PrimaryButton>
            </div>
          </div>
        </div>
        );
      })()}

      {/* Pre-Verification Edit Player Modal */}
      {editingPlayer && editingPlayer.verificationStatus !== 'verified' && (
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
            <input
              type="text"
              required
              value={editPlayerName}
              onChange={(e) => setEditPlayerName(e.target.value)}
              placeholder="Display Name"
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm dark:border-white/10 dark:bg-white/5"
            />
            <input
              type="text"
              value={editPlayerTown}
              onChange={(e) => setEditPlayerTown(e.target.value)}
              placeholder="Hometown"
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm dark:border-white/10 dark:bg-white/5"
            />
            <div className="flex justify-end gap-2">
              <PrimaryButton
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => setEditingPlayer(null)}
              >
                Cancel
              </PrimaryButton>
              <PrimaryButton type="submit" size="sm" loading={actionLoadingId === 'edit-player'}>
                Save Changes
              </PrimaryButton>
            </div>
          </form>
        </div>
      )}

      {/* Player Reject / Resubmission Reason Modal */}
      {playerReasonTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            onClick={() => setPlayerReasonTarget(null)}
            className="fixed inset-0 bg-black/70 backdrop-blur-sm"
          />
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleVerifyPlayer(
                playerReasonTarget.playerId,
                playerReasonTarget.status,
                playerReviewReason
              );
            }}
            className="relative z-10 w-full max-w-md space-y-4 rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-white/15 dark:bg-[#07101f]"
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-white/10">
              <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                {playerReasonTarget.status === 'rejected'
                  ? `Reject ${playerReasonTarget.displayName}`
                  : `Request Resubmission — ${playerReasonTarget.displayName}`}
              </h3>
              <button
                type="button"
                onClick={() => setPlayerReasonTarget(null)}
                className="rounded-lg p-1 text-slate-400 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <textarea
              rows={3}
              required
              value={playerReviewReason}
              onChange={(e) => setPlayerReviewReason(e.target.value)}
              placeholder="Explain the verification decision or required information..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm dark:border-white/10 dark:bg-white/5"
            />
            <div className="flex justify-end gap-2">
              <PrimaryButton
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => setPlayerReasonTarget(null)}
              >
                Cancel
              </PrimaryButton>
              <PrimaryButton
                type="submit"
                size="sm"
                variant={playerReasonTarget.status === 'rejected' ? 'danger' : 'primary'}
                loading={actionLoadingId === playerReasonTarget.playerId}
              >
                {playerReasonTarget.status === 'rejected' ? 'Confirm Reject' : 'Request Resubmission'}
              </PrimaryButton>
            </div>
          </form>
        </div>
      )}

      <PrivateUserInspectorModal targetUid={inspectUid} onClose={() => setInspectUid(null)} />

      {/* Tournament Payment Screenshot Preview Modal */}
      {inspectingPayment && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            onClick={() => setInspectingPayment(null)}
            className="fixed inset-0 bg-black/75 backdrop-blur-sm"
          />
          <div className="relative z-10 w-full max-w-xl space-y-4 rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-white/15 dark:bg-[#07101f]">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-white/10">
              <div>
                <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                  Payment Screenshot — {inspectingPayment.teamName}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  UTR: <span className="font-mono font-semibold">{inspectingPayment.transactionId}</span> • ₹{inspectingPayment.amount}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setInspectingPayment(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex min-h-[240px] items-center justify-center overflow-hidden rounded-2xl border border-slate-200 bg-slate-100 dark:border-white/10 dark:bg-slate-950">
              {loadingScreenshot ? (
                <p className="text-xs text-slate-500">Loading private payment screenshot...</p>
              ) : inspectingScreenshotUrl ? (
                <img
                  src={inspectingScreenshotUrl}
                  alt="Tournament payment screenshot"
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

      {/* Tournament Payment Reject / Resubmission Modal */}
      {paymentReasonTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            onClick={() => setPaymentReasonTarget(null)}
            className="fixed inset-0 bg-black/70 backdrop-blur-sm"
          />
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleReviewTournamentPayment(
                paymentReasonTarget.payment,
                paymentReasonTarget.decision,
                paymentReviewReason
              );
            }}
            className="relative z-10 w-full max-w-md space-y-4 rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-white/15 dark:bg-[#07101f]"
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-white/10">
              <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                {paymentReasonTarget.decision === 'rejected'
                  ? `Reject Payment — ${paymentReasonTarget.payment.teamName}`
                  : `Request Payment Resubmission — ${paymentReasonTarget.payment.teamName}`}
              </h3>
              <button
                type="button"
                onClick={() => setPaymentReasonTarget(null)}
                className="rounded-lg p-1 text-slate-400 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <textarea
              rows={3}
              required
              value={paymentReviewReason}
              onChange={(e) => setPaymentReviewReason(e.target.value)}
              placeholder="Explain why the payment was rejected or needs resubmission (e.g., unclear screenshot, mismatched UTR/amount)..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm dark:border-white/10 dark:bg-white/5"
            />
            <div className="flex justify-end gap-2">
              <PrimaryButton
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => setPaymentReasonTarget(null)}
              >
                Cancel
              </PrimaryButton>
              <PrimaryButton
                type="submit"
                size="sm"
                variant={paymentReasonTarget.decision === 'rejected' ? 'danger' : 'primary'}
                loading={actionLoadingId === paymentReasonTarget.payment.paymentId}
              >
                {paymentReasonTarget.decision === 'rejected'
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

