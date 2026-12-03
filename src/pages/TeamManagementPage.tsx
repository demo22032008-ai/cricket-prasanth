import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { httpsCallable } from 'firebase/functions';
import {
  addDoc,
  collection,
  doc,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  AlertCircle,
  Camera,
  CheckCircle2,
  CreditCard,
  ExternalLink,
  Mail,
  MapPin,
  QrCode,
  Search,
  Send,
  Shield,
  Trophy,
  Upload,
  UserMinus,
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
import { TeamInvitationsPanel } from '@/components/teams/TeamInvitationsPanel';
import { useAuth } from '@/hooks/useAuth';
import { formatKolkataDateTime } from '@/utils/player';
import {
  ALLOWED_SCREENSHOT_TYPES,
  MAX_SCREENSHOT_BYTES,
  getApplicationStatusDisplay,
  getPaymentStatusDisplay,
  isApplicationApproved,
  isPaymentApproved,
  normalizeTransactionId,
  uploadRestrictedPaymentScreenshot,
} from '@/utils/payment';
import type {
  CricketTeam,
  PublicPlayerProfile,
  SiteConfig,
  TeamInvitation,
  TeamPaymentRecord,
  Tournament,
  TournamentApplication,
} from '@/types';

const gameCategories = ['Cricket', 'Leather Ball Cricket', 'Tennis Ball Cricket', 'Box Cricket'];

export function TeamManagementPage() {
  const { user, profile, isTeamLeader, isProAdmin } = useAuth();
  const canLeadTeam = isTeamLeader || isProAdmin;
  const logoInputRef = useRef<HTMLInputElement>(null);
  const screenshotInputRef = useRef<HTMLInputElement>(null);

  const [teams, setTeams] = useState<CricketTeam[]>([]);
  const [players, setPlayers] = useState<PublicPlayerProfile[]>([]);
  const [tournaments, setTournaments] = useState<Tournament[]>([]);
  const [sentInvites, setSentInvites] = useState<TeamInvitation[]>([]);
  const [teamPayments, setTeamPayments] = useState<TeamPaymentRecord[]>([]);
  const [myTournamentApps, setMyTournamentApps] = useState<TournamentApplication[]>([]);
  const [feeAmount, setFeeAmount] = useState(499);
  const [teamCreationQrUrl, setTeamCreationQrUrl] = useState<string | null>(null);
  const [teamCreationInstructions, setTeamCreationInstructions] = useState('');
  const [txIdInput, setTxIdInput] = useState('');
  const [payerNameInput, setPayerNameInput] = useState('');
  const [screenshotFile, setScreenshotFile] = useState<File | null>(null);
  const [screenshotPreview, setScreenshotPreview] = useState<string | null>(null);
  const [paymentConfirmed, setPaymentConfirmed] = useState(false);
  const [publicModalTeam, setPublicModalTeam] = useState<CricketTeam | null>(null);

  // Leader edit / create state
  const [name, setName] = useState('');
  const [town, setTown] = useState('');
  const [gameCategory, setGameCategory] = useState('Cricket');
  const [description, setDescription] = useState('');
  const [logoURL, setLogoURL] = useState<string | null>(null);
  const [playerSearch, setPlayerSearch] = useState('');

  // Removal / transfer modal state
  const [removalTarget, setRemovalTarget] = useState<{
    playerId: string;
    playerName: string;
  } | null>(null);
  const [removalReason, setRemovalReason] = useState('');

  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [actionId, setActionId] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!db) return;

    const unsubTeams = onSnapshot(
      collection(db, 'teams'),
      (snap) => {
        setTeams(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<CricketTeam, 'id'>) })));
      },
      (err) => setError(err.message || 'Failed to load teams.')
    );
    const unsubPlayers = onSnapshot(
      collection(db, 'publicPlayers'),
      (snap) => {
        setPlayers(snap.docs.map((d) => d.data() as PublicPlayerProfile));
      },
      (err) => setError(err.message || 'Failed to load players.')
    );
    const unsubT = onSnapshot(
      collection(db, 'tournaments'),
      (snap) => {
        setTournaments(snap.docs.map((d) => d.data() as Tournament));
      },
      (err) => setError(err.message || 'Failed to load tournaments.')
    );
    const unsubCfg = onSnapshot(
      doc(db, 'siteConfig', 'public'),
      (snap) => {
        if (snap.exists()) {
          const cfg = snap.data() as SiteConfig;
          if (typeof cfg.teamCreationFeeInr === 'number' && cfg.teamCreationFeeInr >= 0) {
            setFeeAmount(cfg.teamCreationFeeInr);
          }
          setTeamCreationQrUrl(cfg.teamCreationQrUrl ?? null);
          setTeamCreationInstructions(cfg.teamCreationPaymentInstructions ?? '');
        }
      },
      () => {}
    );

    return () => {
      unsubTeams();
      unsubPlayers();
      unsubT();
      unsubCfg();
    };
  }, []);

  const myAssignedTeam = useMemo(
    () => (user ? teams.find((t) => t.leaderUid === user.uid) ?? null : null),
    [teams, user]
  );

  const myAssignedTeamId = myAssignedTeam?.id ?? null;

  const myMemberTeam = useMemo(
    () => (user ? teams.find((t) => t.rosterUids?.includes(user.uid)) ?? null : null),
    [teams, user]
  );

  useEffect(() => {
    if (!db || !user?.uid || !myAssignedTeamId) return;
    const unsubInv = onSnapshot(
      query(collection(db, 'teamInvitations'), where('teamId', '==', myAssignedTeamId)),
      (snap) => {
        setSentInvites(snap.docs.map((d) => d.data() as TeamInvitation));
      },
      () => {}
    );
    const unsubPay = onSnapshot(
      query(collection(db, 'teamPayments'), where('teamId', '==', myAssignedTeamId)),
      (snap) => {
        const list = snap.docs.map((d) => d.data() as TeamPaymentRecord);
        list.sort((a, b) => String(b.submittedAt ?? '').localeCompare(String(a.submittedAt ?? '')));
        setTeamPayments(list);
      },
      () => {}
    );
    return () => {
      unsubInv();
      unsubPay();
    };
  }, [user?.uid, myAssignedTeamId]);

  useEffect(() => {
    if (!db || !user?.uid) {
      setMyTournamentApps([]);
      return;
    }
    const unsubApps = onSnapshot(
      query(collection(db, 'tournamentApplications'), where('leaderUid', '==', user.uid)),
      (snap) => {
        const list = snap.docs.map((d) => d.data() as TournamentApplication);
        list.sort((a, b) => String(b.updatedAt ?? '').localeCompare(String(a.updatedAt ?? '')));
        setMyTournamentApps(list);
      },
      () => {}
    );
    return () => unsubApps();
  }, [user?.uid]);

  useEffect(() => {
    if (myAssignedTeam) {
      setName(myAssignedTeam.name);
      setTown(myAssignedTeam.town);
      setGameCategory(myAssignedTeam.gameCategory || 'Cricket');
      setDescription(myAssignedTeam.description ?? '');
      setLogoURL(myAssignedTeam.logoURL ?? null);
    }
  }, [myAssignedTeam]);

  const searchablePlayers = useMemo(() => {
    const q = playerSearch.trim().toLowerCase();
    return players.filter((p) => {
      if (p.isActive === false) return false;
      if (!q) return true;
      return (
        p.displayName.toLowerCase().includes(q) ||
        (p.username ?? '').toLowerCase().includes(q) ||
        p.playerId.toLowerCase().includes(q)
      );
    });
  }, [players, playerSearch]);

  const handleLogoUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingLogo(true);
    try {
      const res = await uploadProfileImageToCloudinary(file, 'cricpulse/teams');
      setLogoURL(res.secureUrl);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Logo upload failed.');
    } finally {
      setUploadingLogo(false);
      if (logoInputRef.current) logoInputRef.current.value = '';
    }
  };

  const handleCreateTeam = async (e: FormEvent) => {
    e.preventDefault();
    if (!user || !profile || !db || !canLeadTeam) return;
    setActionId('create-team');
    setError(null);
    setBanner(null);

    try {
      const teamId = `TEAM-${new Date().getFullYear()}-${Math.random().toString(36).substring(2, 8).toUpperCase()}`;
      const leaderMember = {
        uid: user.uid,
        playerId: profile.playerId,
        displayName: profile.displayName || user.displayName || 'Team Leader',
        photoURL: profile.photoURL ?? null,
        hometown: profile.hometown ?? '',
        cricketRoles: profile.cricketRoles ?? [],
        verificationStatus: profile.verificationStatus,
        joinedAt: new Date().toISOString(),
      };

      await setDoc(doc(db, 'teams', teamId), {
        id: teamId,
        name: name.trim(),
        town: town.trim(),
        gameCategory,
        description: description.trim(),
        logoURL: logoURL ?? null,
        leaderUid: user.uid,
        leaderPlayerId: profile.playerId,
        leaderName: profile.displayName || user.displayName || 'Team Leader',
        roster: [leaderMember],
        rosterUids: [user.uid],
        teamStatus: 'Payment Pending',
        paymentStatus: 'not_paid',
        paymentAmount: feeAmount,
        paymentCurrency: 'INR',
        verificationStatus: 'not_verified',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setBanner('Team draft created! Complete Team Creation Fee verification to activate your team.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create team.');
    } finally {
      setActionId(null);
    }
  };

  const handleScreenshotSelect = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!ALLOWED_SCREENSHOT_TYPES.includes(file.type)) {
      setError('Payment screenshot must be JPG, JPEG, PNG, or WebP.');
      return;
    }
    if (file.size > MAX_SCREENSHOT_BYTES) {
      setError('Payment screenshot must be under 5 MB.');
      return;
    }
    setError(null);
    setScreenshotFile(file);
    const url = URL.createObjectURL(file);
    setScreenshotPreview(url);
  };

  const handleSubmitManualTeamPayment = async (e: FormEvent) => {
    e.preventDefault();
    if (!myAssignedTeam || !user) return;
    if (!teamCreationQrUrl) {
      setError('Team creation payment QR is not configured by Admin yet.');
      return;
    }
    const cleanTxId = normalizeTransactionId(txIdInput);
    if (cleanTxId.length < 6) {
      setError('Please enter a valid UPI Transaction ID / UTR number (at least 6 characters).');
      return;
    }
    if (!screenshotFile) {
      setError('Please upload your UPI payment screenshot.');
      return;
    }
    if (!paymentConfirmed) {
      setError('Please confirm that the submitted payment details are accurate.');
      return;
    }

    setActionId('pay-fee');
    setError(null);
    setBanner(null);

    try {
      const uploaded = await uploadRestrictedPaymentScreenshot(
        screenshotFile,
        `privatePayments/teams/${user.uid}/${myAssignedTeam.id}_${Date.now()}`
      );
      if (!uploaded.screenshotStoragePath && !uploaded.screenshotDataUrl) {
        throw new Error('Unable to process payment screenshot. Please choose a smaller image.');
      }

      if (functions) {
        try {
          const submitFn = httpsCallable(functions, 'submitTeamCreationPayment');
          await submitFn({
            teamId: myAssignedTeam.id,
            transactionId: cleanTxId,
            payerName: payerNameInput.trim(),
            screenshotStoragePath: uploaded.screenshotStoragePath,
            screenshotDataUrl: uploaded.screenshotDataUrl,
            confirmed: paymentConfirmed,
          });
          setTxIdInput('');
          setPayerNameInput('');
          setScreenshotFile(null);
          setScreenshotPreview(null);
          setPaymentConfirmed(false);
          if (screenshotInputRef.current) screenshotInputRef.current.value = '';
          setBanner('Payment submitted successfully. Your payment is waiting for Admin verification.');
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

      if (!db) throw new Error('Firestore is not configured.');
      const paymentId = `TPAY_${myAssignedTeam.id}`;
      const txRef = doc(db, 'usedTransactionIds', cleanTxId);
      const payRef = doc(db, 'teamPayments', paymentId);
      const teamRef = doc(db, 'teams', myAssignedTeam.id);

      await runTransaction(db, async (tx) => {
        const usedSnap = await tx.get(txRef);
        if (usedSnap.exists()) {
          const usedData = usedSnap.data() as { paymentId?: string };
          if (usedData.paymentId && usedData.paymentId !== paymentId) {
            throw new Error(
              'This UPI Transaction ID / UTR has already been submitted for another payment.'
            );
          }
        }
        tx.set(txRef, {
          transactionId: cleanTxId,
          scope: 'team_creation',
          paymentId,
          submittedByUid: user.uid,
          createdAt: serverTimestamp(),
        });
        tx.set(payRef, {
          paymentId,
          teamId: myAssignedTeam.id,
          teamName: myAssignedTeam.name,
          leaderUid: myAssignedTeam.leaderUid,
          leaderName: myAssignedTeam.leaderName || profile?.displayName || 'Team Leader',
          payerName: payerNameInput.trim(),
          amount: feeAmount,
          currency: 'INR',
          transactionId: cleanTxId,
          screenshotStoragePath: uploaded.screenshotStoragePath,
          screenshotDataUrl: uploaded.screenshotDataUrl,
          status: 'submitted',
          rejectionReason: '',
          submittedAt: new Date().toISOString(),
          updatedAt: serverTimestamp(),
        });
        tx.update(teamRef, {
          paymentStatus: 'submitted',
          paymentId,
          paymentReference: cleanTxId,
          paymentAmount: feeAmount,
          paymentCurrency: 'INR',
          teamStatus: 'Payment Pending',
          updatedAt: serverTimestamp(),
        });
      });

      setTxIdInput('');
      setPayerNameInput('');
      setScreenshotFile(null);
      setScreenshotPreview(null);
      setPaymentConfirmed(false);
      if (screenshotInputRef.current) screenshotInputRef.current.value = '';
      setBanner('Payment submitted successfully. Your payment is waiting for Admin verification.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit team payment.');
    } finally {
      setActionId(null);
    }
  };

  const verificationIssues = useMemo(() => {
    if (!myAssignedTeam) return ['No team created yet.'];
    const issues: string[] = [];
    if (!name.trim() || !town.trim() || !logoURL) {
      issues.push('Complete team name, city/location, and team logo.');
    }
    if (!isPaymentApproved(myAssignedTeam.paymentStatus)) {
      issues.push('Team creation fee payment must be verified and approved by Admin first.');
    }
    const roster = myAssignedTeam.roster ?? [];
    if (roster.length < 2) {
      issues.push('At least 2 verified squad members (via accepted invitations) are required.');
    }
    const unverified = roster.filter((m) => m.verificationStatus !== 'verified');
    if (unverified.length > 0) {
      issues.push(`All squad members must be Verified (${unverified.length} unverified).`);
    }
    return issues;
  }, [myAssignedTeam, name, town, logoURL]);

  const handleSaveTeam = async (e: FormEvent, submitForVerification = false) => {
    e.preventDefault();
    if (!myAssignedTeam) return;
    if (submitForVerification && verificationIssues.length > 0) {
      setError(verificationIssues[0]);
      return;
    }
    setActionId(submitForVerification ? 'submit-verify' : 'save-team');
    setError(null);
    setBanner(null);

    try {
      if (functions) {
        try {
          const fn = httpsCallable(functions, 'leaderUpdateTeam');
          await fn({
            teamId: myAssignedTeam.id,
            name: name.trim(),
            town: town.trim(),
            gameCategory,
            description: description.trim(),
            logoURL,
            submitForVerification,
          });
          setBanner(
            submitForVerification
              ? 'Team submitted for Admin verification!'
              : 'Team details updated.'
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
      const coreChanged =
        name.trim() !== myAssignedTeam.name ||
        town.trim() !== myAssignedTeam.town ||
        gameCategory !== (myAssignedTeam.gameCategory || 'Cricket');

      await updateDoc(doc(db, 'teams', myAssignedTeam.id), {
        name: name.trim(),
        town: town.trim(),
        gameCategory,
        description: description.trim(),
        logoURL: logoURL ?? null,
        ...(submitForVerification
          ? { verificationStatus: 'pending', teamStatus: 'Verification Pending' }
          : coreChanged && myAssignedTeam.verificationStatus === 'verified'
            ? {
                verificationStatus: 'not_verified',
                teamStatus: isPaymentApproved(myAssignedTeam.paymentStatus)
                  ? 'Active'
                  : 'Payment Pending',
              }
            : {}),
        updatedAt: serverTimestamp(),
      });
      setBanner(
        submitForVerification ? 'Team submitted for Admin verification!' : 'Team details updated.'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update team.');
    } finally {
      setActionId(null);
    }
  };

  const handleSendInvitation = async (p: PublicPlayerProfile) => {
    if (!myAssignedTeam) return;
    if (p.verificationStatus !== 'verified') {
      setError('Player verification is required before joining a team.');
      return;
    }
    if (p.teamId && p.teamId !== myAssignedTeam.id) {
      setError('This player already belongs to another active team.');
      return;
    }

    setActionId(p.playerId);
    setError(null);
    setBanner(null);

    try {
      if (functions) {
        try {
          const fn = httpsCallable(functions, 'sendTeamInvitation');
          await fn({ teamId: myAssignedTeam.id, playerId: p.playerId });
          setBanner(`Invitation sent to ${p.displayName}.`);
          return;
        } catch (fnErr) {
          const msg = fnErr instanceof Error ? fnErr.message : '';
          if (msg !== 'internal' && !msg.includes('unavailable') && !msg.includes('not-found')) {
            throw fnErr;
          }
        }
      }

      if (!db || !user) throw new Error('Firestore is not configured.');
      const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
      const invRef = await addDoc(collection(db, 'teamInvitations'), {
        teamId: myAssignedTeam.id,
        teamName: myAssignedTeam.name,
        teamLogoURL: myAssignedTeam.logoURL ?? null,
        gameCategory: myAssignedTeam.gameCategory ?? 'Cricket',
        leaderUid: user.uid,
        leaderName: myAssignedTeam.leaderName,
        playerUid: p.uid,
        playerId: p.playerId,
        playerName: p.displayName,
        playerUsername: p.username ?? '',
        status: 'Pending',
        expiresAt,
        createdAt: serverTimestamp(),
      });
      await updateDoc(invRef, { invitationId: invRef.id });
      setBanner(`Invitation sent to ${p.displayName}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to send invitation.');
    } finally {
      setActionId(null);
    }
  };

  const handleCancelInvitation = async (invitationId: string) => {
    setActionId(invitationId);
    setError(null);
    setBanner(null);
    try {
      if (functions) {
        try {
          const fn = httpsCallable(functions, 'cancelTeamInvitation');
          await fn({ invitationId });
          setBanner('Invitation cancelled.');
          return;
        } catch (fnErr) {
          const msg = fnErr instanceof Error ? fnErr.message : '';
          if (msg !== 'internal' && !msg.includes('unavailable') && !msg.includes('not-found')) {
            throw fnErr;
          }
        }
      }

      if (!db) throw new Error('Firestore not configured.');
      await updateDoc(doc(db, 'teamInvitations', invitationId), {
        status: 'Cancelled',
        respondedAt: new Date().toISOString(),
      });
      setBanner('Invitation cancelled.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to cancel invitation.');
    } finally {
      setActionId(null);
    }
  };

  const handleRequestMemberRemoval = async (e: FormEvent) => {
    e.preventDefault();
    if (!myAssignedTeam || !removalTarget || !removalReason.trim()) return;
    setActionId(removalTarget.playerId);
    setError(null);
    setBanner(null);

    try {
      if (functions) {
        try {
          const fn = httpsCallable(functions, 'submitTeamMembershipChangeRequest');
          await fn({
            type: 'removal',
            teamId: myAssignedTeam.id,
            playerId: removalTarget.playerId,
            reason: removalReason.trim(),
          });
          setRemovalTarget(null);
          setRemovalReason('');
          setBanner('Player removal request submitted to Admin for review.');
          return;
        } catch (fnErr) {
          const msg = fnErr instanceof Error ? fnErr.message : '';
          if (msg !== 'internal' && !msg.includes('unavailable') && !msg.includes('not-found')) {
            throw fnErr;
          }
        }
      }

      if (!db || !user) throw new Error('Firestore not configured.');
      const targetPlayer = players.find((pl) => pl.playerId === removalTarget.playerId);
      const reqRef = await addDoc(collection(db, 'teamMembershipRequests'), {
        type: 'removal',
        teamId: myAssignedTeam.id,
        teamName: myAssignedTeam.name,
        targetTeamId: null,
        targetTeamName: null,
        playerUid: targetPlayer?.uid ?? '',
        playerId: removalTarget.playerId,
        playerName: removalTarget.playerName,
        requestedByUid: user.uid,
        requestedByRole: 'team_leader',
        reason: removalReason.trim(),
        status: 'pending',
        createdAt: serverTimestamp(),
      });
      await updateDoc(reqRef, { requestId: reqRef.id });
      setRemovalTarget(null);
      setRemovalReason('');
      setBanner('Player removal request submitted to Admin for review.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to submit removal request.');
    } finally {
      setActionId(null);
    }
  };

  const isTeamActivated =
    isPaymentApproved(myAssignedTeam?.paymentStatus) ||
    myAssignedTeam?.teamStatus === 'Active' ||
    myAssignedTeam?.teamStatus === 'Verified';

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white sm:text-3xl">
            Community Teams
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Browse teams, manage your Team Leader squad, respond to invitations, and apply to
            tournaments.
          </p>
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

        {/* Incoming Team Invitations / Removal Request for Player */}
        {user && <TeamInvitationsPanel currentTeam={myMemberTeam} availableTeams={teams} />}

        {/* Team Leader Panel */}
        {canLeadTeam && (
          <GlassCard className="p-6 space-y-6" glow="emerald">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/80 pb-4 dark:border-white/10">
              <div className="flex items-center gap-2">
                <Shield className="h-5 w-5 text-emerald-500" />
                <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                  Team Leader Panel
                </h2>
              </div>
              {myAssignedTeam && (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-full border border-slate-200 bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700 dark:border-white/10 dark:bg-white/5 dark:text-slate-200">
                    Status: {myAssignedTeam.teamStatus ?? 'Payment Pending'}
                  </span>
                  <VerificationStatusBadge status={myAssignedTeam.verificationStatus} />
                </div>
              )}
            </div>

            {!myAssignedTeam ? (
              <form onSubmit={handleCreateTeam} className="space-y-4">
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Step 1: Create your team profile. After creation, verify the{' '}
                  <strong>{feeAmount} INR</strong> Team Creation Fee to activate invitations.
                </p>
                <div className="flex flex-wrap items-center gap-4">
                  <UserAvatar name={name || 'Team'} src={logoURL} size="lg" />
                  <input
                    ref={logoInputRef}
                    type="file"
                    accept="image/*"
                    onChange={handleLogoUpload}
                    className="hidden"
                  />
                  <PrimaryButton
                    type="button"
                    size="sm"
                    variant="secondary"
                    loading={uploadingLogo}
                    onClick={() => logoInputRef.current?.click()}
                    leftIcon={<Camera className="h-3.5 w-3.5" />}
                  >
                    Upload Team Logo
                  </PrimaryButton>
                </div>
                <div className="grid gap-3 sm:grid-cols-3">
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Team Name"
                    className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm dark:border-white/10 dark:bg-white/5"
                  />
                  <input
                    type="text"
                    required
                    value={town}
                    onChange={(e) => setTown(e.target.value)}
                    placeholder="City / Location"
                    className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm dark:border-white/10 dark:bg-white/5"
                  />
                  <select
                    value={gameCategory}
                    onChange={(e) => setGameCategory(e.target.value)}
                    aria-label="Game or category"
                    className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm dark:border-white/10 dark:bg-slate-900"
                  >
                    {gameCategories.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <textarea
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Team description..."
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm dark:border-white/10 dark:bg-white/5"
                />
                <PrimaryButton type="submit" size="sm" loading={actionId === 'create-team'}>
                  Create Team Draft
                </PrimaryButton>
              </form>
            ) : (
              <>
                {/* Payment Verification Panel */}
                <div className="rounded-2xl border border-emerald-400/30 bg-emerald-500/5 p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                      <CreditCard className="h-5 w-5 text-emerald-500" />
                      <div>
                        <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                          Team Creation Fee &amp; Manual UPI Verification (₹{feeAmount} INR)
                        </h3>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          Status:{' '}
                          <span
                            className={`inline-block rounded-full border px-2 py-0.5 text-[10px] font-semibold ${getPaymentStatusDisplay(myAssignedTeam.paymentStatus).badgeClass}`}
                          >
                            {getPaymentStatusDisplay(myAssignedTeam.paymentStatus).label}
                          </span>
                          {myAssignedTeam.paymentReference
                            ? ` • UTR: ${myAssignedTeam.paymentReference}`
                            : ''}
                        </p>
                      </div>
                    </div>
                  </div>

                  {isPaymentApproved(myAssignedTeam.paymentStatus) ? (
                    <div className="rounded-xl border border-emerald-400/40 bg-emerald-500/10 p-3 text-xs text-emerald-800 dark:text-emerald-200">
                      Team creation payment approved by Admin! Invitations and team verification are unlocked.
                    </div>
                  ) : myAssignedTeam.paymentStatus === 'submitted' ||
                    myAssignedTeam.paymentStatus === 'under_review' ? (
                    <div className="rounded-xl border border-blue-400/40 bg-blue-500/10 p-3 text-xs text-blue-800 dark:text-blue-200">
                      Payment submitted successfully. Your payment is waiting for Admin verification.
                      {teamPayments[0]?.submittedAt
                        ? ` (Submitted: ${formatKolkataDateTime(teamPayments[0].submittedAt as never)})`
                        : ''}
                    </div>
                  ) : (
                    <div className="space-y-4">
                      {(myAssignedTeam.paymentStatus === 'rejected' ||
                        myAssignedTeam.paymentStatus === 'resubmission_required') &&
                        teamPayments[0]?.rejectionReason && (
                          <div className="rounded-xl border border-rose-400/40 bg-rose-500/10 p-3 text-xs text-rose-700 dark:text-rose-200">
                            Admin Note: {teamPayments[0].rejectionReason}
                          </div>
                        )}

                      {!teamCreationQrUrl ? (
                        <div className="rounded-xl border border-amber-400/40 bg-amber-500/10 p-3 text-xs text-amber-800 dark:text-amber-200">
                          Team creation payment QR is not configured by Admin yet. Payment submission is currently unavailable.
                        </div>
                      ) : (
                        <form
                          onSubmit={handleSubmitManualTeamPayment}
                          className="grid gap-4 md:grid-cols-[200px_1fr]"
                        >
                          <div className="space-y-2 rounded-2xl border border-slate-200 bg-white p-3 text-center dark:border-white/10 dark:bg-slate-950/60">
                            <div className="flex items-center justify-center gap-1.5 text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                              <QrCode className="h-3.5 w-3.5 text-emerald-500" />
                              <span>Scan Official Admin QR</span>
                            </div>
                            <img
                              src={teamCreationQrUrl}
                              alt="Team Creation UPI QR Code"
                              className="mx-auto h-40 w-40 rounded-xl object-contain"
                            />
                            <p className="text-xs font-bold text-emerald-600 dark:text-emerald-400">
                              Pay exact ₹{feeAmount} INR
                            </p>
                          </div>

                          <div className="space-y-3">
                            {teamCreationInstructions && (
                              <p className="rounded-xl border border-slate-200 bg-white/80 p-2.5 text-xs text-slate-600 dark:border-white/10 dark:bg-white/[0.03] dark:text-slate-300">
                                {teamCreationInstructions}
                              </p>
                            )}

                            <div className="grid gap-3 sm:grid-cols-2">
                              <div>
                                <label className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                                  UPI Transaction ID / UTR Number *
                                </label>
                                <input
                                  type="text"
                                  required
                                  value={txIdInput}
                                  onChange={(e) => setTxIdInput(e.target.value)}
                                  placeholder="e.g. 412345678901"
                                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-xs dark:border-white/10 dark:bg-white/5"
                                />
                              </div>
                              <div>
                                <label className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                                  Payer Name (optional)
                                </label>
                                <input
                                  type="text"
                                  value={payerNameInput}
                                  onChange={(e) => setPayerNameInput(e.target.value)}
                                  placeholder="Account holder name"
                                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs dark:border-white/10 dark:bg-white/5"
                                />
                              </div>
                            </div>

                            <div className="grid gap-3 sm:grid-cols-2">
                              <div>
                                <label className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                                  Configured Fee Amount
                                </label>
                                <input
                                  type="text"
                                  readOnly
                                  value={`₹${feeAmount} INR`}
                                  className="w-full cursor-not-allowed rounded-xl border border-slate-200 bg-slate-100 px-3 py-2 text-xs font-semibold text-slate-700 dark:border-white/10 dark:bg-white/10 dark:text-slate-200"
                                />
                              </div>
                              <div>
                                <label className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                                  Payment Screenshot *
                                </label>
                                <input
                                  ref={screenshotInputRef}
                                  type="file"
                                  accept="image/png,image/jpeg,image/webp"
                                  onChange={handleScreenshotSelect}
                                  className="hidden"
                                />
                                <PrimaryButton
                                  type="button"
                                  size="sm"
                                  variant="secondary"
                                  fullWidth
                                  onClick={() => screenshotInputRef.current?.click()}
                                  leftIcon={<Upload className="h-3.5 w-3.5" />}
                                >
                                  {screenshotFile ? 'Change Screenshot' : 'Upload Screenshot'}
                                </PrimaryButton>
                              </div>
                            </div>

                            {screenshotPreview && (
                              <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-2 dark:border-white/10 dark:bg-white/[0.03]">
                                <img
                                  src={screenshotPreview}
                                  alt="Payment screenshot preview"
                                  className="h-14 w-14 rounded-lg object-cover"
                                />
                                <div className="text-[11px] text-slate-600 dark:text-slate-300">
                                  <p className="font-semibold">{screenshotFile?.name}</p>
                                  <p>Private proof — visible only to authorized Admins.</p>
                                </div>
                              </div>
                            )}

                            <label className="flex items-start gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={paymentConfirmed}
                                onChange={(e) => setPaymentConfirmed(e.target.checked)}
                                className="mt-0.5"
                              />
                              <span>
                                I confirm that the submitted UPI Transaction ID / UTR and payment screenshot are accurate.
                              </span>
                            </label>

                            <PrimaryButton
                              type="submit"
                              size="sm"
                              loading={actionId === 'pay-fee'}
                              leftIcon={<CreditCard className="h-3.5 w-3.5" />}
                            >
                              Submit Payment
                            </PrimaryButton>
                          </div>
                        </form>
                      )}
                    </div>
                  )}

                  {teamPayments.length > 0 && (
                    <div className="space-y-1.5 pt-1">
                      {teamPayments.slice(0, 3).map((pay) => {
                        const badge = getPaymentStatusDisplay(pay.status);
                        return (
                          <div
                            key={pay.paymentId}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200/70 bg-white/70 px-3 py-1.5 text-[11px] dark:border-white/10 dark:bg-white/[0.03]"
                          >
                            <span className="font-mono">
                              UTR: {pay.transactionId ?? pay.paymentId}
                            </span>
                            <span className="flex items-center gap-2">
                              <span>
                                ₹{pay.amount ?? feeAmount} {pay.currency || 'INR'}
                              </span>
                              <span
                                className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${badge.badgeClass}`}
                              >
                                {badge.label}
                              </span>
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Team Details Edit Form */}
                <form onSubmit={(e) => handleSaveTeam(e, false)} className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <div className="flex flex-wrap items-center gap-4">
                      <UserAvatar name={name || 'Team'} src={logoURL} size="lg" />
                      <input
                        ref={logoInputRef}
                        type="file"
                        accept="image/*"
                        onChange={handleLogoUpload}
                        className="hidden"
                      />
                      <PrimaryButton
                        type="button"
                        size="sm"
                        variant="secondary"
                        loading={uploadingLogo}
                        onClick={() => logoInputRef.current?.click()}
                        leftIcon={<Camera className="h-3.5 w-3.5" />}
                      >
                        Change Team Logo
                      </PrimaryButton>
                    </div>
                    <Link
                      to={`/team/${myAssignedTeam.id}`}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-600 hover:underline dark:text-emerald-400"
                    >
                      <span>View Public Team Profile</span>
                      <ExternalLink className="h-3.5 w-3.5" />
                    </Link>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-3">
                    <input
                      type="text"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Team Name"
                      className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm dark:border-white/10 dark:bg-white/5"
                    />
                    <input
                      type="text"
                      required
                      value={town}
                      onChange={(e) => setTown(e.target.value)}
                      placeholder="City / Location"
                      className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm dark:border-white/10 dark:bg-white/5"
                    />
                    <select
                      value={gameCategory}
                      onChange={(e) => setGameCategory(e.target.value)}
                      aria-label="Game or category"
                      className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm dark:border-white/10 dark:bg-slate-900"
                    >
                      {gameCategories.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>
                  <textarea
                    rows={2}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Team description..."
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm dark:border-white/10 dark:bg-white/5"
                  />

                  {verificationIssues.length > 0 && myAssignedTeam.verificationStatus !== 'verified' && (
                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600 dark:border-white/10 dark:bg-white/[0.02] dark:text-slate-300">
                      <p className="font-semibold text-slate-800 dark:text-slate-200">
                        Required before Team Verification:
                      </p>
                      <ul className="mt-1 list-disc pl-4 space-y-0.5">
                        {verificationIssues.map((iss) => (
                          <li key={iss}>{iss}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  <div className="flex flex-wrap gap-2">
                    <PrimaryButton type="submit" size="sm" loading={actionId === 'save-team'}>
                      Save Team Info
                    </PrimaryButton>
                    {myAssignedTeam.verificationStatus !== 'verified' && (
                      <PrimaryButton
                        type="button"
                        size="sm"
                        variant="secondary"
                        disabled={verificationIssues.length > 0}
                        loading={actionId === 'submit-verify'}
                        onClick={(e) => handleSaveTeam(e as unknown as FormEvent, true)}
                        leftIcon={<Send className="h-3.5 w-3.5" />}
                      >
                        Submit Team for Verification
                      </PrimaryButton>
                    )}
                  </div>
                </form>

                {/* Roster & Invitations */}
                <div className="grid gap-6 border-t border-slate-200/80 pt-5 dark:border-white/10 lg:grid-cols-2">
                  <div className="space-y-4">
                    <div>
                      <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                        Current Team Roster ({myAssignedTeam.roster?.length ?? 0})
                      </h3>
                      <p className="text-[11px] text-slate-500">
                        Team Leaders cannot directly delete members; request removal for Admin
                        review.
                      </p>
                      <div className="mt-3 space-y-2">
                        {(myAssignedTeam.roster ?? []).map((m) => (
                          <div
                            key={m.playerId}
                            className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-white/10 dark:bg-white/[0.02]"
                          >
                            <div className="flex items-center gap-2">
                              <UserAvatar name={m.displayName} src={m.photoURL} size="sm" />
                              <span className="font-semibold text-slate-900 dark:text-white">
                                {m.displayName}
                              </span>
                              <VerificationStatusBadge
                                status={m.verificationStatus ?? 'not_verified'}
                              />
                            </div>
                            {m.uid !== myAssignedTeam.leaderUid && (
                              <PrimaryButton
                                size="sm"
                                variant="secondary"
                                loading={actionId === m.playerId}
                                onClick={() =>
                                  setRemovalTarget({
                                    playerId: m.playerId,
                                    playerName: m.displayName,
                                  })
                                }
                                leftIcon={<UserMinus className="h-3 w-3" />}
                              >
                                Request Removal
                              </PrimaryButton>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Sent Invitations */}
                    <div>
                      <h3 className="flex items-center gap-1.5 font-display text-sm font-bold text-slate-900 dark:text-white">
                        <Mail className="h-4 w-4 text-teal-500" />
                        Sent Invitations ({sentInvites.length})
                      </h3>
                      <div className="mt-2 space-y-2">
                        {sentInvites.map((inv) => (
                          <div
                            key={inv.invitationId}
                            className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-white/10 dark:bg-white/[0.02]"
                          >
                            <div>
                              <span className="font-semibold text-slate-900 dark:text-white">
                                {inv.playerName}
                              </span>{' '}
                              <span className="font-mono text-[10px] text-slate-400">
                                {inv.playerId}
                              </span>
                              <p className="text-[11px] text-slate-500">Status: {inv.status}</p>
                            </div>
                            {inv.status === 'Pending' && (
                              <PrimaryButton
                                size="sm"
                                variant="danger"
                                loading={actionId === inv.invitationId}
                                onClick={() => handleCancelInvitation(inv.invitationId)}
                              >
                                Cancel
                              </PrimaryButton>
                            )}
                          </div>
                        ))}
                        {sentInvites.length === 0 && (
                          <p className="text-xs text-slate-500">No invitations sent yet.</p>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Invite Registered Verified Players */}
                  <div>
                    <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                      Invite Verified Players
                    </h3>
                    {!isTeamActivated && (
                      <p className="mt-1 text-xs text-amber-600 dark:text-amber-300">
                        Activate your team via Team Creation Fee verification before inviting
                        players.
                      </p>
                    )}
                    <div className="relative mt-2">
                      <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                      <input
                        type="text"
                        value={playerSearch}
                        onChange={(e) => setPlayerSearch(e.target.value)}
                        placeholder="Search by player name, username, or Player ID..."
                        className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-xs dark:border-white/10 dark:bg-white/5"
                      />
                    </div>
                    <div className="mt-2 max-h-72 space-y-2 overflow-y-auto">
                      {searchablePlayers.map((p) => {
                        const inThisTeam = myAssignedTeam.rosterUids?.includes(p.uid);
                        const inOtherTeam = Boolean(p.teamId && p.teamId !== myAssignedTeam.id);
                        const isLeaderSelf = p.uid === myAssignedTeam.leaderUid;
                        const isPlayerVerified = p.verificationStatus === 'verified';
                        const hasPendingInvite = sentInvites.some(
                          (i) => i.playerId === p.playerId && i.status === 'Pending'
                        );
                        const disabledReason = !isTeamActivated
                          ? 'Team payment & activation required first.'
                          : isLeaderSelf
                            ? 'Team Leader is already part of the team.'
                            : !isPlayerVerified
                              ? 'Player verification is required before joining a team.'
                              : inOtherTeam
                                ? `Already active in ${p.teamName || 'another team'}.`
                                : hasPendingInvite
                                  ? 'Pending invitation already sent.'
                                  : null;

                        return (
                          <div
                            key={p.playerId}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-white/10 dark:bg-white/[0.02]"
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <UserAvatar name={p.displayName} src={p.photoURL} size="sm" />
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5">
                                  <p className="truncate font-semibold text-slate-900 dark:text-white">
                                    {p.displayName}
                                  </p>
                                  <VerificationStatusBadge status={p.verificationStatus} />
                                </div>
                                <p className="font-mono text-[10px] text-slate-400">
                                  {p.playerId} {p.username ? `• @${p.username}` : ''}
                                </p>
                                {!inThisTeam && disabledReason && (
                                  <p className="mt-0.5 text-[11px] font-medium text-amber-600 dark:text-amber-300">
                                    {disabledReason}
                                  </p>
                                )}
                              </div>
                            </div>
                            {inThisTeam ? (
                              <span className="text-[11px] font-semibold text-emerald-500">
                                In Squad
                              </span>
                            ) : (
                              <PrimaryButton
                                size="sm"
                                variant="secondary"
                                disabled={Boolean(disabledReason) || actionId === p.playerId}
                                loading={actionId === p.playerId}
                                onClick={() => handleSendInvitation(p)}
                                leftIcon={<UserPlus className="h-3 w-3" />}
                              >
                                Invite
                              </PrimaryButton>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {/* My Tournament Registrations */}
                <div className="border-t border-slate-200/80 pt-4 dark:border-white/10">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                      My Tournament Registrations
                    </h3>
                    <span className="text-xs text-slate-500 dark:text-slate-400">
                      {myTournamentApps.length} application{myTournamentApps.length === 1 ? '' : 's'}
                    </span>
                  </div>

                  {myTournamentApps.length > 0 && (
                    <div className="mt-3 space-y-2.5">
                      {myTournamentApps.map((app) => {
                        const appBadge = getApplicationStatusDisplay(app.status);
                        const approved = isApplicationApproved(app.status);
                        return (
                          <div
                            key={app.applicationId}
                            className="flex flex-col justify-between gap-3 rounded-2xl border border-slate-200/80 bg-slate-50/70 p-3.5 text-xs dark:border-white/10 dark:bg-white/[0.02] sm:flex-row sm:items-center"
                          >
                            <div className="space-y-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="text-sm font-bold text-slate-900 dark:text-white">
                                  {app.tournamentName}
                                </span>
                                <span
                                  className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${appBadge.badgeClass}`}
                                >
                                  {appBadge.label}
                                </span>
                                {app.paymentStatus && (
                                  <span
                                    className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${getPaymentStatusDisplay(app.paymentStatus).badgeClass}`}
                                  >
                                    Payment: {getPaymentStatusDisplay(app.paymentStatus).label}
                                  </span>
                                )}
                                {approved && app.registrationReferenceId && (
                                  <span className="rounded-full border border-emerald-400/30 bg-emerald-500/10 px-2 py-0.5 font-mono text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                                    Ref: {app.registrationReferenceId}
                                  </span>
                                )}
                              </div>
                              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                {app.roster.length} players
                                {app.captainName ? ` • C: ${app.captainName}` : ''}
                                {app.viceCaptainName ? ` • VC: ${app.viceCaptainName}` : ''}
                                {app.transactionId ? ` • UTR: ${app.transactionId}` : ''}
                                {app.rosterLocked ? ' • Squad Locked' : ''}
                              </p>
                              {app.reviewNote && (
                                <p className="text-[11px] text-amber-600 dark:text-amber-300">
                                  Reviewer note: {app.reviewNote}
                                </p>
                              )}
                            </div>
                            <Link to={`/tournaments/${app.tournamentId}`}>
                              <PrimaryButton size="sm" variant="secondary">
                                {approved ? 'View Receipt' : 'Manage Registration'}
                              </PrimaryButton>
                            </Link>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  <h4 className="mt-4 font-display text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Available Published Tournaments
                  </h4>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {tournaments
                      .filter((t) => t.isPublished)
                      .map((t) => (
                        <Link key={t.tournamentId} to={`/tournaments/${t.tournamentId}`}>
                          <PrimaryButton
                            size="sm"
                            variant="secondary"
                            leftIcon={<Trophy className="h-3.5 w-3.5 text-emerald-500" />}
                          >
                            {t.tournamentName}
                          </PrimaryButton>
                        </Link>
                      ))}
                  </div>
                </div>
              </>
            )}
          </GlassCard>
        )}

        {/* Public Teams Grid */}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {teams.map((t) => (
            <GlassCard
              key={t.id}
              hoverEffect
              glow="teal"
              className="flex flex-col justify-between p-5"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-3 min-w-0">
                    <UserAvatar name={t.name} src={t.logoURL} size="md" />
                    <div className="min-w-0">
                      <h3 className="truncate font-display text-base font-bold text-slate-900 dark:text-white">
                        {t.name}
                      </h3>
                      <p className="flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400">
                        <MapPin className="h-3 w-3 text-teal-500" />
                        {t.town} • {t.gameCategory || 'Cricket'}
                      </p>
                    </div>
                  </div>
                  <VerificationStatusBadge status={t.verificationStatus} />
                </div>

                <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
                  Team Leader:{' '}
                  <strong className="text-slate-800 dark:text-slate-200">
                    {t.leaderName || 'TBD'}
                  </strong>
                </p>
                <p className="mt-1 flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400">
                  <Users className="h-3.5 w-3.5 text-emerald-500" />
                  {t.roster?.length ?? 0} verified players
                </p>
              </div>

              <div className="mt-4 grid grid-cols-2 gap-2">
                <Link to={`/team/${t.id}`}>
                  <PrimaryButton size="sm" variant="primary" fullWidth>
                    Team Profile
                  </PrimaryButton>
                </Link>
                <PrimaryButton
                  size="sm"
                  variant="secondary"
                  fullWidth
                  onClick={() => setPublicModalTeam(t)}
                >
                  Quick Roster
                </PrimaryButton>
              </div>
            </GlassCard>
          ))}
        </div>
      </div>

      {/* Removal Request Modal */}
      {removalTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            onClick={() => setRemovalTarget(null)}
            className="fixed inset-0 bg-black/70 backdrop-blur-sm"
          />
          <form
            onSubmit={handleRequestMemberRemoval}
            className="relative z-10 w-full max-w-md space-y-4 rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-white/15 dark:bg-[#07101f]"
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-white/10">
              <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                Request Removal — {removalTarget.playerName}
              </h3>
              <button
                type="button"
                onClick={() => setRemovalTarget(null)}
                className="rounded-lg p-1 text-slate-400 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <textarea
              rows={3}
              required
              value={removalReason}
              onChange={(e) => setRemovalReason(e.target.value)}
              placeholder="Explain why you are requesting removal from the squad..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm dark:border-white/10 dark:bg-white/5"
            />
            <div className="flex justify-end gap-2">
              <PrimaryButton
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => setRemovalTarget(null)}
              >
                Cancel
              </PrimaryButton>
              <PrimaryButton type="submit" size="sm" loading={actionId === removalTarget.playerId}>
                Submit to Admin
              </PrimaryButton>
            </div>
          </form>
        </div>
      )}

      {/* Public Roster Modal */}
      {publicModalTeam && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            onClick={() => setPublicModalTeam(null)}
            className="fixed inset-0 bg-black/70 backdrop-blur-sm"
          />
          <div className="relative z-10 max-h-[85vh] w-full max-w-md overflow-y-auto rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-white/15 dark:bg-[#07101f]">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-white/10">
              <div className="flex items-center gap-3">
                <UserAvatar name={publicModalTeam.name} src={publicModalTeam.logoURL} size="md" />
                <div>
                  <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                    {publicModalTeam.name}
                  </h3>
                  <p className="text-xs text-slate-500">
                    Leader: {publicModalTeam.leaderName || 'TBD'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPublicModalTeam(null)}
                className="rounded-lg p-1 text-slate-400 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-2">
              {(publicModalTeam.roster ?? []).length === 0 ? (
                <p className="py-6 text-center text-xs text-slate-500">
                  No players in this roster yet.
                </p>
              ) : (
                (publicModalTeam.roster ?? []).map((m) => (
                  <div
                    key={m.playerId}
                    className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-white/10 dark:bg-white/[0.03]"
                  >
                    <div className="flex items-center gap-2">
                      <UserAvatar name={m.displayName} src={m.photoURL} size="sm" />
                      <span className="font-semibold text-slate-900 dark:text-white">
                        {m.displayName}
                      </span>
                    </div>
                    <VerificationStatusBadge status={m.verificationStatus ?? 'not_verified'} />
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </DashboardLayout>
  );
}
