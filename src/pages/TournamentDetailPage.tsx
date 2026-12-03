import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { httpsCallable } from 'firebase/functions';
import {
  addDoc,
  collection,
  doc,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  BadgeCheck,
  Calendar,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  CreditCard,
  FileText,
  Lock,
  MapPin,
  QrCode,
  Send,
  Shield,
  Upload,
  Users,
} from 'lucide-react';
import { db, functions } from '@/config/firebase';
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { GlassCard } from '@/components/ui/GlassCard';
import { PrimaryButton } from '@/components/ui/PrimaryButton';
import { UserAvatar } from '@/components/ui/UserAvatar';
import { LoadingSpinner } from '@/components/ui/LoadingSpinner';
import { VerificationStatusBadge } from '@/components/ui/VerificationStatusBadge';
import { useAuth } from '@/hooks/useAuth';
import { formatKolkataDateTime } from '@/utils/player';
import {
  ALLOWED_SCREENSHOT_TYPES,
  MAX_SCREENSHOT_BYTES,
  canResubmitApplication,
  getApplicationStatusDisplay,
  getPaymentStatusDisplay,
  isApplicationApproved,
  isPaymentApproved,
  normalizeTransactionId,
  uploadRestrictedPaymentScreenshot,
} from '@/utils/payment';
import type {
  CricketTeam,
  Tournament,
  TournamentApplication,
  TournamentPaymentRecord,
} from '@/types';

const CONDITION_ITEMS = [
  { key: 'rules', label: 'I agree to the official tournament format and competition rules.' },
  {
    key: 'eligibility',
    label: 'I confirm all selected players meet tournament eligibility and one-team rules.',
  },
  {
    key: 'participation',
    label: 'I confirm all selected players have consented to participate in this tournament.',
  },
  {
    key: 'paymentPolicy',
    label: 'I understand the tournament registration fee and refund policy.',
  },
  {
    key: 'rosterLock',
    label: 'I accept that the squad locks after Pro Admin approval or roster-lock deadline.',
  },
  {
    key: 'organizerDecision',
    label: 'I accept the Tournament Organizer (Pro Admin) final review decisions.',
  },
] as const;

type ConditionKey = (typeof CONDITION_ITEMS)[number]['key'];

export function TournamentDetailPage() {
  const { tournamentId } = useParams<{ tournamentId: string }>();
  const { user, profile, isTeamLeader } = useAuth();
  const navigate = useNavigate();
  const screenshotInputRef = useRef<HTMLInputElement>(null);

  const [tournament, setTournament] = useState<Tournament | null>(null);
  const [approvedApps, setApprovedApps] = useState<TournamentApplication[]>([]);
  const [myTeams, setMyTeams] = useState<CricketTeam[]>([]);
  const [selectedTeamId, setSelectedTeamId] = useState<string>('');
  const [myApp, setMyApp] = useState<TournamentApplication | null>(null);
  const [myTournamentPayment, setMyTournamentPayment] = useState<TournamentPaymentRecord | null>(
    null
  );

  // Registration wizard & UI state
  const [showWizard, setShowWizard] = useState(false);
  const [showNonLeaderNotice, setShowNonLeaderNotice] = useState(false);
  const [wizardStep, setWizardStep] = useState<1 | 2 | 3 | 4 | 5>(1);
  const [selectedPlayerIds, setSelectedPlayerIds] = useState<string[]>([]);
  const [captainPlayerId, setCaptainPlayerId] = useState<string>('');
  const [viceCaptainPlayerId, setViceCaptainPlayerId] = useState<string>('');
  const [acceptedConditions, setAcceptedConditions] = useState<Record<ConditionKey, boolean>>({
    rules: false,
    eligibility: false,
    participation: false,
    paymentPolicy: false,
    rosterLock: false,
    organizerDecision: false,
  });

  // Payment input state
  const [txIdInput, setTxIdInput] = useState('');
  const [payerNameInput, setPayerNameInput] = useState('');
  const [screenshotFile, setScreenshotFile] = useState<File | null>(null);
  const [screenshotPreview, setScreenshotPreview] = useState<string | null>(null);
  const [paymentConfirmed, setPaymentConfirmed] = useState(false);

  const [submittingPayment, setSubmittingPayment] = useState(false);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [banner, setBanner] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!db || !tournamentId) {
      setLoading(false);
      return;
    }

    const unsubT = onSnapshot(
      doc(db, 'tournaments', tournamentId),
      (snap) => {
        setTournament(snap.exists() ? (snap.data() as Tournament) : null);
        setLoading(false);
      },
      (err) => {
        setError(err.message || 'Failed to load tournament.');
        setLoading(false);
      }
    );

    // Public Participating Teams: ONLY Approved applications
    const approvedQ = query(
      collection(db, 'tournamentApplications'),
      where('tournamentId', '==', tournamentId),
      where('status', '==', 'Approved')
    );
    const unsubApproved = onSnapshot(
      approvedQ,
      (snap) => {
        setApprovedApps(snap.docs.map((d) => d.data() as TournamentApplication));
      },
      () => {}
    );

    return () => {
      unsubT();
      unsubApproved();
    };
  }, [tournamentId]);

  const userUid = user?.uid ?? null;

  useEffect(() => {
    if (!db || !userUid || !isTeamLeader) {
      setMyTeams([]);
      return;
    }

    const teamQ = query(collection(db, 'teams'), where('leaderUid', '==', userUid));
    const unsubTeams = onSnapshot(
      teamQ,
      (snap) => {
        const list = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<CricketTeam, 'id'>),
        }));
        setMyTeams(list);
        if (list.length > 0) {
          setSelectedTeamId((prev) => (prev && list.some((t) => t.id === prev) ? prev : list[0].id));
        } else {
          setSelectedTeamId('');
        }
      },
      () => {}
    );

    return () => unsubTeams();
  }, [userUid, isTeamLeader]);

  const myTeam = useMemo(
    () => myTeams.find((t) => t.id === selectedTeamId) ?? myTeams[0] ?? null,
    [myTeams, selectedTeamId]
  );
  const myTeamId = myTeam?.id ?? null;

  useEffect(() => {
    if (!myTeam) {
      setSelectedPlayerIds([]);
      setCaptainPlayerId('');
      setViceCaptainPlayerId('');
      return;
    }
    const verifiedRoster = (myTeam.roster ?? []).filter((m) =>
      tournament?.requireVerifiedPlayers ? m.verificationStatus === 'verified' : true
    );
    const defaultIds = verifiedRoster.map((m) => m.playerId);
    setSelectedPlayerIds((prev) => {
      const validPrev = prev.filter((id) => defaultIds.includes(id));
      return validPrev.length > 0 ? validPrev : defaultIds;
    });
    const leaderMember =
      verifiedRoster.find((m) => m.uid === myTeam.leaderUid) ?? verifiedRoster[0];
    setCaptainPlayerId((prev) => (prev && defaultIds.includes(prev) ? prev : leaderMember?.playerId ?? ''));
  }, [myTeam, tournament?.requireVerifiedPlayers]);

  useEffect(() => {
    if (!db || !tournamentId || !myTeamId) {
      setMyApp(null);
      setMyTournamentPayment(null);
      return;
    }

    const myAppQ = query(
      collection(db, 'tournamentApplications'),
      where('tournamentId', '==', tournamentId),
      where('teamId', '==', myTeamId)
    );
    const unsubMyApp = onSnapshot(
      myAppQ,
      (snap) => {
        const list = snap.docs.map((d) => d.data() as TournamentApplication);
        list.sort((a, b) => String(b.submittedAt ?? '').localeCompare(String(a.submittedAt ?? '')));
        setMyApp(list[0] ?? null);
      },
      () => {}
    );

    const payDocId = `${tournamentId}_${myTeamId}`;
    const unsubPay = onSnapshot(
      doc(db, 'tournamentPayments', payDocId),
      (snap) => {
        setMyTournamentPayment(snap.exists() ? (snap.data() as TournamentPaymentRecord) : null);
      },
      () => {}
    );

    return () => {
      unsubMyApp();
      unsubPay();
    };
  }, [tournamentId, myTeamId]);

  const getTeamIneligibilityReasons = (team: CricketTeam): string[] => {
    if (!tournament) return ['Tournament details unavailable.'];
    const reasons: string[] = [];
    if (team.teamStatus === 'Suspended') {
      reasons.push('Team is currently Suspended.');
    } else if (team.teamStatus !== 'Active' && team.teamStatus !== 'Verified') {
      reasons.push('Team must be Active/Verified first.');
    }
    if (!isPaymentApproved(team.paymentStatus)) {
      reasons.push('Team creation fee must be approved by Admin.');
    }
    if (tournament.requireVerifiedTeam && team.verificationStatus !== 'verified') {
      reasons.push('Team verification is required.');
    }
    if (
      tournament.gameCategory &&
      team.gameCategory &&
      tournament.gameCategory.toLowerCase() !== team.gameCategory.toLowerCase()
    ) {
      reasons.push(
        `Category mismatch (${team.gameCategory} vs required ${tournament.gameCategory}).`
      );
    }
    const eligiblePlayersCount = (team.roster ?? []).filter((m) =>
      tournament.requireVerifiedPlayers ? m.verificationStatus === 'verified' : true
    ).length;
    if (eligiblePlayersCount < tournament.minPlayers) {
      reasons.push(
        `Requires at least ${tournament.minPlayers} ${
          tournament.requireVerifiedPlayers ? 'verified ' : ''
        }players (currently ${eligiblePlayersCount}).`
      );
    }
    return reasons;
  };

  const eligibleTeams = useMemo(
    () => myTeams.filter((t) => getTeamIneligibilityReasons(t).length === 0),
    [myTeams, tournament]
  );

  const selectedTeamReasons = useMemo(
    () => (myTeam ? getTeamIneligibilityReasons(myTeam) : []),
    [myTeam, tournament]
  );

  const togglePlayer = (playerId: string) => {
    setSelectedPlayerIds((prev) => {
      const next = prev.includes(playerId)
        ? prev.filter((id) => id !== playerId)
        : [...prev, playerId];
      if (!next.includes(captainPlayerId)) {
        setCaptainPlayerId(next[0] ?? '');
      }
      if (!next.includes(viceCaptainPlayerId)) {
        setViceCaptainPlayerId('');
      }
      return next;
    });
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
    setScreenshotPreview(URL.createObjectURL(file));
  };

  const handleStandalonePaymentResubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!tournament || !myTeam || !user) return;
    const feeInr = tournament.registrationFeeInr ?? 0;
    if (feeInr <= 0 || !tournament.paymentQrUrl) {
      setError('Tournament payment QR is not available yet.');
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

    setSubmittingPayment(true);
    setError(null);
    setBanner(null);

    try {
      const uploaded = await uploadRestrictedPaymentScreenshot(
        screenshotFile,
        `privatePayments/tournaments/${user.uid}/${tournament.tournamentId}_${myTeam.id}_${Date.now()}`
      );
      if (!uploaded.screenshotStoragePath && !uploaded.screenshotDataUrl) {
        throw new Error('Unable to process payment screenshot. Please choose a smaller image.');
      }

      if (functions) {
        try {
          const fn = httpsCallable(functions, 'submitTournamentPayment');
          await fn({
            tournamentId: tournament.tournamentId,
            teamId: myTeam.id,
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
      const paymentId = `${tournament.tournamentId}_${myTeam.id}`;
      const txRef = doc(db, 'usedTransactionIds', cleanTxId);
      const payRef = doc(db, 'tournamentPayments', paymentId);
      const appRef = doc(db, 'tournamentApplications', paymentId);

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
        const appSnap = await tx.get(appRef);
        tx.set(txRef, {
          transactionId: cleanTxId,
          scope: 'tournament',
          paymentId,
          tournamentId: tournament.tournamentId,
          teamId: myTeam.id,
          submittedByUid: user.uid,
          createdAt: serverTimestamp(),
        });
        tx.set(payRef, {
          paymentId,
          tournamentId: tournament.tournamentId,
          tournamentName: tournament.tournamentName,
          teamId: myTeam.id,
          teamName: myTeam.name,
          leaderUid: myTeam.leaderUid,
          leaderName: myTeam.leaderName,
          payerName: payerNameInput.trim(),
          amount: feeInr,
          currency: 'INR',
          transactionId: cleanTxId,
          screenshotStoragePath: uploaded.screenshotStoragePath,
          screenshotDataUrl: uploaded.screenshotDataUrl,
          status: 'submitted',
          rejectionReason: '',
          submittedAt: new Date().toISOString(),
          updatedAt: serverTimestamp(),
        });
        if (appSnap.exists() && appSnap.data().status !== 'Approved') {
          tx.update(appRef, {
            paymentStatus: 'submitted',
            transactionId: cleanTxId,
            status: 'Payment Under Review',
            rejectionReason: '',
            updatedAt: serverTimestamp(),
          });
        }
      });

      setTxIdInput('');
      setPayerNameInput('');
      setScreenshotFile(null);
      setScreenshotPreview(null);
      setPaymentConfirmed(false);
      if (screenshotInputRef.current) screenshotInputRef.current.value = '';
      setBanner('Payment submitted successfully. Your payment is waiting for Admin verification.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit tournament payment.');
    } finally {
      setSubmittingPayment(false);
    }
  };

  const allConditionsAccepted = CONDITION_ITEMS.every((item) => acceptedConditions[item.key]);

  const validateWizardStep = (step: number): string | null => {
    if (!tournament || !myTeam) return 'Select an eligible team first.';
    if (step === 1) {
      if (selectedTeamReasons.length > 0) return selectedTeamReasons[0];
      return null;
    }
    if (step === 2) {
      if (selectedPlayerIds.length < tournament.minPlayers) {
        return `Select at least ${tournament.minPlayers} players.`;
      }
      if (selectedPlayerIds.length > tournament.maxPlayers) {
        return `Maximum ${tournament.maxPlayers} players allowed.`;
      }
      if (!captainPlayerId || !selectedPlayerIds.includes(captainPlayerId)) {
        return 'Select a Team Captain from your selected squad.';
      }
      if (viceCaptainPlayerId && viceCaptainPlayerId === captainPlayerId) {
        return 'Captain and Vice-Captain cannot be the same player.';
      }
      return null;
    }
    if (step === 3) {
      if (!allConditionsAccepted) {
        return 'Accept all tournament conditions to continue.';
      }
      return null;
    }
    if (step === 4) {
      const feeInr = tournament.registrationFeeInr ?? 0;
      if (feeInr <= 0) return null;
      if (
        isPaymentApproved(myTournamentPayment?.status) ||
        myTournamentPayment?.status === 'submitted' ||
        myTournamentPayment?.status === 'under_review'
      ) {
        return null;
      }
      if (!tournament.paymentQrUrl) {
        return 'Payment is not available yet — tournament organizer has not uploaded a payment QR code.';
      }
      const cleanTxId = normalizeTransactionId(txIdInput);
      if (cleanTxId.length < 6) {
        return 'Enter a valid UPI Transaction ID / UTR number (minimum 6 characters).';
      }
      if (!screenshotFile) {
        return 'Upload your UPI payment screenshot.';
      }
      if (!paymentConfirmed) {
        return 'Confirm that the submitted payment details and screenshot are correct.';
      }
      return null;
    }
    return null;
  };

  const handleNextStep = () => {
    const validationErr = validateWizardStep(wizardStep);
    if (validationErr) {
      setError(validationErr);
      return;
    }
    setError(null);
    setWizardStep((prev) => (prev < 5 ? ((prev + 1) as 1 | 2 | 3 | 4 | 5) : prev));
  };

  const handleSubmitFinalApplication = async () => {
    if (!tournament || !myTeam || !user) return;
    for (const s of [1, 2, 3, 4]) {
      const errMsg = validateWizardStep(s);
      if (errMsg) {
        setError(errMsg);
        setWizardStep(s as 1 | 2 | 3 | 4);
        return;
      }
    }

    setSubmitting(true);
    setError(null);
    setBanner(null);

    try {
      const feeInr = tournament.registrationFeeInr ?? 0;
      const existingPayActive =
        isPaymentApproved(myTournamentPayment?.status) ||
        myTournamentPayment?.status === 'submitted' ||
        myTournamentPayment?.status === 'under_review';
      const needsNewPayment = feeInr > 0 && !existingPayActive;

      let uploaded: { screenshotStoragePath: string | null; screenshotDataUrl: string | null } = {
        screenshotStoragePath: null,
        screenshotDataUrl: null,
      };
      const cleanTxId = needsNewPayment
        ? normalizeTransactionId(txIdInput)
        : myTournamentPayment?.transactionId ?? '';

      if (needsNewPayment && screenshotFile) {
        uploaded = await uploadRestrictedPaymentScreenshot(
          screenshotFile,
          `privatePayments/tournaments/${user.uid}/${tournament.tournamentId}_${myTeam.id}_${Date.now()}`
        );
        if (!uploaded.screenshotStoragePath && !uploaded.screenshotDataUrl) {
          throw new Error('Unable to process payment screenshot. Please choose a smaller image.');
        }
      }

      const termsVersion = tournament.termsVersion || 'v1';

      if (functions) {
        try {
          const fn = httpsCallable(functions, 'applyTeamToTournament');
          await fn({
            tournamentId: tournament.tournamentId,
            teamId: myTeam.id,
            rosterPlayerIds: selectedPlayerIds,
            captainPlayerId,
            viceCaptainPlayerId: viceCaptainPlayerId || undefined,
            acceptedTerms: true,
            acceptedTermsVersion: termsVersion,
            ...(needsNewPayment
              ? {
                  transactionId: cleanTxId,
                  payerName: payerNameInput.trim(),
                  screenshotStoragePath: uploaded.screenshotStoragePath,
                  screenshotDataUrl: uploaded.screenshotDataUrl,
                  paymentConfirmed: true,
                }
              : {}),
          });
          setShowWizard(false);
          setTxIdInput('');
          setPayerNameInput('');
          setScreenshotFile(null);
          setScreenshotPreview(null);
          setPaymentConfirmed(false);
          setBanner(
            needsNewPayment
              ? 'Tournament application and manual UPI payment submitted for Pro Admin verification!'
              : 'Tournament application submitted for Pro Admin review!'
          );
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

      const fullRoster = myTeam.roster ?? [];
      const selectedRoster = fullRoster.filter((m) => selectedPlayerIds.includes(m.playerId));
      const captain = selectedRoster.find((m) => m.playerId === captainPlayerId) ?? selectedRoster[0];
      const viceCaptain = viceCaptainPlayerId
        ? selectedRoster.find((m) => m.playerId === viceCaptainPlayerId)
        : undefined;
      const appId = `${tournament.tournamentId}_${myTeam.id}`;

      const appRef = doc(db, 'tournamentApplications', appId);
      const payRef = doc(db, 'tournamentPayments', appId);
      const txRef = cleanTxId ? doc(db, 'usedTransactionIds', cleanTxId) : null;

      await runTransaction(db, async (tx) => {
        const existingAppSnap = await tx.get(appRef);
        if (existingAppSnap.exists() && !canResubmitApplication(existingAppSnap.data().status)) {
          throw new Error('Your team already has an active application for this tournament.');
        }

        if (needsNewPayment && txRef) {
          const usedSnap = await tx.get(txRef);
          if (usedSnap.exists()) {
            const usedData = usedSnap.data() as { paymentId?: string };
            if (usedData.paymentId && usedData.paymentId !== appId) {
              throw new Error(
                'This UPI Transaction ID / UTR has already been submitted for another payment.'
              );
            }
          }
          tx.set(txRef, {
            transactionId: cleanTxId,
            scope: 'tournament',
            paymentId: appId,
            tournamentId: tournament.tournamentId,
            teamId: myTeam.id,
            submittedByUid: user.uid,
            createdAt: serverTimestamp(),
          });
          tx.set(payRef, {
            paymentId: appId,
            tournamentId: tournament.tournamentId,
            tournamentName: tournament.tournamentName,
            teamId: myTeam.id,
            teamName: myTeam.name,
            leaderUid: myTeam.leaderUid,
            leaderName: myTeam.leaderName,
            payerName: payerNameInput.trim(),
            amount: feeInr,
            currency: 'INR',
            transactionId: cleanTxId,
            screenshotStoragePath: uploaded.screenshotStoragePath,
            screenshotDataUrl: uploaded.screenshotDataUrl,
            status: 'submitted',
            rejectionReason: '',
            submittedAt: new Date().toISOString(),
            updatedAt: serverTimestamp(),
          });
        }

        const payStatus =
          feeInr <= 0 || isPaymentApproved(myTournamentPayment?.status)
            ? 'approved'
            : 'submitted';
        const appStatus =
          feeInr <= 0
            ? 'Submitted'
            : isPaymentApproved(myTournamentPayment?.status)
              ? 'Payment Verified'
              : 'Payment Under Review';

        tx.set(appRef, {
          applicationId: appId,
          tournamentId: tournament.tournamentId,
          tournamentName: tournament.tournamentName,
          teamId: myTeam.id,
          teamName: myTeam.name,
          teamTown: myTeam.town,
          teamLogoURL: myTeam.logoURL ?? null,
          teamVerificationStatus: myTeam.verificationStatus,
          leaderUid: myTeam.leaderUid,
          leaderName: myTeam.leaderName,
          leaderPlayerId: myTeam.leaderPlayerId || profile?.playerId || '',
          roster: selectedRoster,
          rosterUids: selectedRoster.map((m) => m.uid),
          captainPlayerId: captain.playerId,
          captainName: captain.displayName,
          ...(viceCaptain
            ? {
                viceCaptainPlayerId: viceCaptain.playerId,
                viceCaptainName: viceCaptain.displayName,
              }
            : {}),
          acceptedTerms: true,
          acceptedTermsVersion: termsVersion,
          acceptedTermsAt: new Date().toISOString(),
          eligibilityPassed: true,
          paymentStatus: payStatus,
          ...(feeInr > 0 ? { paymentId: appId, transactionId: cleanTxId, amount: feeInr } : { amount: 0 }),
          ...(payerNameInput.trim() ? { payerName: payerNameInput.trim() } : {}),
          rosterLocked: false,
          status: appStatus,
          rejectionReason: '',
          submittedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      });

      await addDoc(collection(db, 'notifications'), {
        uid: user.uid,
        title: 'Tournament Application Submitted',
        message: `${myTeam.name}'s application for ${tournament.tournamentName} has been submitted.`,
        accent: 'emerald',
        link: `/tournaments/${tournament.tournamentId}`,
        read: false,
        createdAt: serverTimestamp(),
      }).catch(() => {});

      setShowWizard(false);
      setTxIdInput('');
      setPayerNameInput('');
      setScreenshotFile(null);
      setScreenshotPreview(null);
      setPaymentConfirmed(false);
      setBanner(
        needsNewPayment
          ? 'Tournament application and manual UPI payment submitted for Pro Admin verification!'
          : 'Tournament application submitted for Pro Admin review!'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Application failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleWithdraw = async () => {
    if (!myApp) return;
    setSubmitting(true);
    setError(null);
    setBanner(null);
    try {
      if (functions) {
        try {
          const fn = httpsCallable(functions, 'withdrawTournamentApplication');
          await fn({ applicationId: myApp.applicationId });
          setBanner('Application withdrawn.');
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
      await updateDoc(doc(db, 'tournamentApplications', myApp.applicationId), {
        status: 'Withdrawn',
        updatedAt: serverTimestamp(),
      });
      setBanner('Application withdrawn.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to withdraw application.');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <DashboardLayout>
        <GlassCard className="p-12">
          <LoadingSpinner label="Loading tournament details..." />
        </GlassCard>
      </DashboardLayout>
    );
  }

  if (!tournament) {
    return (
      <DashboardLayout>
        <GlassCard className="p-10 text-center">
          <AlertCircle className="mx-auto h-10 w-10 text-amber-500" />
          <h1 className="mt-3 font-display text-lg font-bold text-slate-900 dark:text-white">
            Tournament Not Found
          </h1>
          <Link to="/tournaments" className="mt-4 inline-block">
            <PrimaryButton size="sm" variant="secondary">
              Back to Tournaments
            </PrimaryButton>
          </Link>
        </GlassCard>
      </DashboardLayout>
    );
  }

  const slotsLeft = Math.max(0, tournament.maxTeams - tournament.registeredTeamsCount);
  const feeInr = tournament.registrationFeeInr ?? 0;
  const tournamentFeeApproved = feeInr <= 0 || isPaymentApproved(myTournamentPayment?.status);
  const regCloseMs = Date.parse(tournament.registrationCloseAt);
  const isRegistrationClosed =
    !tournament.isPublished ||
    tournament.registrationLocked ||
    tournament.status === 'Registration Closed' ||
    tournament.status === 'Completed' ||
    tournament.status === 'Cancelled' ||
    (!Number.isNaN(regCloseMs) && Date.now() > regCloseMs);

  const selectedRoster = (myTeam?.roster ?? []).filter((m) =>
    selectedPlayerIds.includes(m.playerId)
  );
  const captainMember = selectedRoster.find((m) => m.playerId === captainPlayerId);
  const viceCaptainMember = selectedRoster.find((m) => m.playerId === viceCaptainPlayerId);

  const handleRegisterButtonClick = () => {
    setError(null);
    if (!user) {
      navigate('/login', { state: { from: `/tournaments/${tournament.tournamentId}` } });
      return;
    }
    if (!isTeamLeader) {
      setShowNonLeaderNotice(true);
      return;
    }
    setShowNonLeaderNotice(false);
    setWizardStep(1);
    setShowWizard(true);
  };

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <Link
          to="/tournaments"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-emerald-500"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Tournaments
        </Link>

        {/* Tournament Header */}
        <GlassCard className="p-6" glow="emerald">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
            <div className="flex items-start gap-4">
              <UserAvatar name={tournament.tournamentName} src={tournament.bannerUrl} size="xl" />
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-full border border-emerald-400/30 bg-emerald-500/15 px-3 py-0.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                    {isRegistrationClosed ? 'Registration Closed' : tournament.status}
                  </span>
                  <span className="rounded-full border border-teal-400/30 bg-teal-500/10 px-3 py-0.5 text-xs font-semibold text-teal-700 dark:text-teal-300">
                    {tournament.format}
                  </span>
                  <span className="rounded-full border border-blue-400/30 bg-blue-500/10 px-3 py-0.5 text-xs font-semibold text-blue-700 dark:text-blue-300">
                    {feeInr > 0 ? `Fee: ₹${feeInr}` : 'Free Entry'}
                  </span>
                </div>
                <h1 className="mt-2 font-display text-2xl font-bold text-slate-900 dark:text-white sm:text-3xl">
                  {tournament.tournamentName}
                </h1>
                <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
                  {tournament.description}
                </p>
                <div className="mt-3 flex flex-wrap gap-4 text-xs text-slate-500 dark:text-slate-400">
                  <span className="flex items-center gap-1">
                    <MapPin className="h-3.5 w-3.5 text-teal-500" />
                    {tournament.location}
                  </span>
                  <span className="flex items-center gap-1">
                    <Calendar className="h-3.5 w-3.5 text-blue-500" />
                    {new Date(tournament.tournamentStartDate).toLocaleDateString()} –{' '}
                    {new Date(tournament.tournamentEndDate).toLocaleDateString()}
                  </span>
                  <span className="flex items-center gap-1">
                    <Users className="h-3.5 w-3.5 text-emerald-500" />
                    {tournament.registeredTeamsCount} / {tournament.maxTeams} Teams ({slotsLeft}{' '}
                    slots left)
                  </span>
                </div>
              </div>
            </div>

            <div className="shrink-0 space-y-1.5 text-right">
              <PrimaryButton
                type="button"
                size="md"
                disabled={isRegistrationClosed || slotsLeft <= 0}
                onClick={handleRegisterButtonClick}
                rightIcon={<ArrowRight className="h-4 w-4" />}
              >
                {isRegistrationClosed
                  ? 'Registration Closed'
                  : slotsLeft <= 0
                    ? 'Tournament Full'
                    : 'Register Your Team'}
              </PrimaryButton>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Deadline: {formatKolkataDateTime(tournament.registrationCloseAt)} IST
              </p>
            </div>
          </div>

          <div className="mt-5 grid gap-3 border-t border-slate-200/80 pt-4 text-xs dark:border-white/10 sm:grid-cols-3">
            <div>
              <span className="text-slate-500">Registration Opens (IST):</span>
              <p className="font-semibold text-slate-900 dark:text-white">
                {formatKolkataDateTime(tournament.registrationOpenAt)}
              </p>
            </div>
            <div>
              <span className="text-slate-500">Registration Closes (IST):</span>
              <p className="font-semibold text-slate-900 dark:text-white">
                {formatKolkataDateTime(tournament.registrationCloseAt)}
              </p>
            </div>
            <div>
              <span className="text-slate-500">Eligibility:</span>
              <p className="font-semibold text-slate-900 dark:text-white">
                {tournament.minPlayers}–{tournament.maxPlayers} players •{' '}
                {tournament.requireVerifiedTeam ? 'Verified Team' : 'Any Team'} •{' '}
                {tournament.requireVerifiedPlayers ? 'Verified Players' : 'Open Players'}
              </p>
            </div>
          </div>
        </GlassCard>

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

        {/* Non-Team-Leader Notice (when verified or regular player clicks Register Your Team) */}
        {user && !isTeamLeader && showNonLeaderNotice && (
          <GlassCard className="border-amber-400/35 bg-amber-500/10 p-5" glow="none">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="space-y-1">
                <h2 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                  Approved Team Leader Role Required
                </h2>
                <p className="text-xs text-slate-600 dark:text-slate-300">
                  Only approved Team Leaders can register teams for tournaments. You can apply to
                  become a Team Leader from your Profile page once your player identity is verified.
                </p>
              </div>
              <Link to="/profile">
                <PrimaryButton size="sm" variant="secondary">
                  Go to Profile
                </PrimaryButton>
              </Link>
            </div>
          </GlassCard>
        )}

        {/* Team Leader Application Tracker & 5-Step Registration Wizard */}
        {isTeamLeader && (
          <GlassCard className="p-5 sm:p-6 space-y-5" glow="teal">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/80 pb-4 dark:border-white/10">
              <div className="flex items-center gap-2">
                <Shield className="h-5 w-5 text-emerald-500" />
                <div>
                  <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                    Team Registration &amp; Application
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Submit your verified squad, accept rules, and upload manual tournament fee proof.
                  </p>
                </div>
              </div>

              {myTeams.length > 1 && (
                <select
                  value={selectedTeamId}
                  onChange={(e) => setSelectedTeamId(e.target.value)}
                  className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-white/10 dark:bg-slate-900"
                >
                  {myTeams.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name} ({t.id})
                    </option>
                  ))}
                </select>
              )}
            </div>

            {!myTeam ? (
              <div className="rounded-2xl border border-amber-400/35 bg-amber-500/10 p-4 space-y-3">
                <p className="text-xs text-amber-800 dark:text-amber-200">
                  You do not have an assigned team yet. Create, activate, and verify a team on the
                  Teams page before registering for tournaments.
                </p>
                <Link to="/teams">
                  <PrimaryButton size="sm" variant="secondary">
                    Go to Teams Page
                  </PrimaryButton>
                </Link>
              </div>
            ) : (
              <div className="space-y-5">
                {/* Latest Application Status Card & Receipt */}
                {myApp && (
                  <div className="rounded-2xl border border-slate-200 bg-slate-50/90 p-4 text-xs dark:border-white/10 dark:bg-white/[0.03] space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="text-sm font-bold text-slate-900 dark:text-white">
                          Application for {myApp.teamName}
                        </span>
                        {myApp.registrationReferenceId && (
                          <p className="mt-0.5 font-mono text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                            Receipt ID: {myApp.registrationReferenceId}
                          </p>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`rounded-full border px-2.5 py-0.5 font-semibold ${getApplicationStatusDisplay(myApp.status).badgeClass}`}
                        >
                          App: {getApplicationStatusDisplay(myApp.status).label}
                        </span>
                        {feeInr > 0 && (
                          <span
                            className={`rounded-full border px-2.5 py-0.5 font-semibold ${getPaymentStatusDisplay(myTournamentPayment?.status ?? myApp.paymentStatus).badgeClass}`}
                          >
                            Payment:{' '}
                            {
                              getPaymentStatusDisplay(
                                myTournamentPayment?.status ?? myApp.paymentStatus
                              ).label
                            }
                          </span>
                        )}
                        {!isApplicationApproved(myApp.status) &&
                          myApp.status !== 'Withdrawn' &&
                          myApp.status !== 'Rejected' &&
                          myApp.status !== 'Disqualified' && (
                            <PrimaryButton
                              size="sm"
                              variant="danger"
                              loading={submitting}
                              onClick={handleWithdraw}
                            >
                              Withdraw
                            </PrimaryButton>
                          )}
                      </div>
                    </div>

                    {myApp.rejectionReason && (
                      <p className="rounded-xl border border-rose-400/35 bg-rose-500/10 p-2.5 text-rose-700 dark:text-rose-200">
                        Organizer Note: {myApp.rejectionReason}
                      </p>
                    )}

                    {isApplicationApproved(myApp.status) && (
                      <div className="rounded-xl border border-emerald-400/35 bg-emerald-500/10 p-3 space-y-2">
                        <div className="flex items-center gap-1.5 font-semibold text-emerald-700 dark:text-emerald-300">
                          <Lock className="h-3.5 w-3.5" />
                          <span>Squad Confirmed &amp; Locked ({myApp.roster.length} Players)</span>
                        </div>
                        {myApp.captainName && (
                          <p className="text-[11px] text-slate-600 dark:text-slate-300">
                            Captain: <strong>{myApp.captainName}</strong>
                            {myApp.viceCaptainName ? ` • Vice-Captain: ${myApp.viceCaptainName}` : ''}
                          </p>
                        )}
                        <div className="flex flex-wrap gap-1.5">
                          {myApp.roster.map((m) => (
                            <span
                              key={m.playerId}
                              className="rounded-lg border border-emerald-400/25 bg-white/80 px-2 py-0.5 text-[11px] font-medium text-slate-800 dark:bg-slate-950/60 dark:text-slate-200"
                            >
                              {m.displayName} ({m.playerId})
                            </span>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Standalone Payment Resubmission when only payment was rejected/needs resubmission */}
                    {feeInr > 0 &&
                      !isApplicationApproved(myApp.status) &&
                      (myTournamentPayment?.status === 'rejected' ||
                        myTournamentPayment?.status === 'resubmission_required') && (
                        <form
                          onSubmit={handleStandalonePaymentResubmit}
                          className="mt-3 space-y-3 rounded-xl border border-amber-400/35 bg-amber-500/10 p-4"
                        >
                          <p className="font-semibold text-amber-800 dark:text-amber-200">
                            Payment Resubmission Required — Upload corrected UPI Transaction ID &amp;
                            Screenshot:
                          </p>
                          <div className="grid gap-3 sm:grid-cols-2">
                            <input
                              type="text"
                              required
                              value={txIdInput}
                              onChange={(e) => setTxIdInput(e.target.value)}
                              placeholder="New UPI Transaction ID / UTR *"
                              className="rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-xs dark:border-white/10 dark:bg-white/5"
                            />
                            <input
                              type="text"
                              value={payerNameInput}
                              onChange={(e) => setPayerNameInput(e.target.value)}
                              placeholder="Payer Name (optional)"
                              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs dark:border-white/10 dark:bg-white/5"
                            />
                          </div>
                          <div className="flex flex-wrap items-center gap-3">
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
                              onClick={() => screenshotInputRef.current?.click()}
                              leftIcon={<Upload className="h-3.5 w-3.5" />}
                            >
                              {screenshotFile ? 'Change Screenshot' : 'Upload Payment Screenshot'}
                            </PrimaryButton>
                            {screenshotFile && (
                              <span className="text-[11px]">{screenshotFile.name}</span>
                            )}
                          </div>
                          <label className="flex items-center gap-2 text-xs cursor-pointer">
                            <input
                              type="checkbox"
                              checked={paymentConfirmed}
                              onChange={(e) => setPaymentConfirmed(e.target.checked)}
                            />
                            <span>I confirm these updated payment details are accurate.</span>
                          </label>
                          <PrimaryButton type="submit" size="sm" loading={submittingPayment}>
                            Resubmit Payment Proof
                          </PrimaryButton>
                        </form>
                      )}
                  </div>
                )}

                {/* Team Eligibility Check */}
                {selectedTeamReasons.length > 0 && (!myApp || canResubmitApplication(myApp.status)) && (
                  <div className="rounded-2xl border border-amber-400/40 bg-amber-500/10 p-4 space-y-2.5">
                    <p className="text-xs font-bold text-amber-800 dark:text-amber-200">
                      {myTeam.name} is not currently eligible to register:
                    </p>
                    <ul className="list-disc pl-5 text-xs text-amber-800 dark:text-amber-200 space-y-1">
                      {selectedTeamReasons.map((r) => (
                        <li key={r}>{r}</li>
                      ))}
                    </ul>
                    <div className="pt-1">
                      <Link to="/teams">
                        <PrimaryButton size="sm" variant="secondary">
                          Manage Team on Teams Page
                        </PrimaryButton>
                      </Link>
                    </div>
                  </div>
                )}

                {/* Launch Wizard Button if Eligible & Not Currently Active */}
                {selectedTeamReasons.length === 0 &&
                  (!myApp || canResubmitApplication(myApp.status)) &&
                  !showWizard && (
                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-400/25 bg-emerald-500/[0.06] p-4">
                      <div className="space-y-0.5">
                        <p className="text-sm font-bold text-slate-900 dark:text-white">
                          {myTeam.name} is Eligible ({eligibleTeams.length} eligible team
                          {eligibleTeams.length === 1 ? '' : 's'})
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          Complete the 5-step registration wizard to select your squad, accept rules,
                          and submit payment proof.
                        </p>
                      </div>
                      <PrimaryButton
                        type="button"
                        size="sm"
                        disabled={isRegistrationClosed || slotsLeft <= 0}
                        onClick={handleRegisterButtonClick}
                        rightIcon={<ArrowRight className="h-3.5 w-3.5" />}
                      >
                        {myApp ? 'Resubmit Registration' : 'Register Your Team'}
                      </PrimaryButton>
                    </div>
                  )}

                {/* 5-Step Tournament Registration Wizard */}
                {showWizard &&
                  selectedTeamReasons.length === 0 &&
                  (!myApp || canResubmitApplication(myApp.status)) && (
                    <div className="space-y-5 rounded-2xl border border-emerald-400/30 bg-slate-50/70 p-4 dark:bg-[#071526]/80 sm:p-5">
                      {/* Stepper Indicator */}
                      <div className="grid grid-cols-5 gap-1.5">
                        {[
                          { step: 1, label: 'Team' },
                          { step: 2, label: 'Squad' },
                          { step: 3, label: 'Rules' },
                          { step: 4, label: 'Payment' },
                          { step: 5, label: 'Review' },
                        ].map((s) => {
                          const active = wizardStep === s.step;
                          const done = wizardStep > s.step;
                          return (
                            <button
                              key={s.step}
                              type="button"
                              onClick={() => {
                                if (s.step <= wizardStep) {
                                  setError(null);
                                  setWizardStep(s.step as 1 | 2 | 3 | 4 | 5);
                                }
                              }}
                              className={`flex items-center justify-center gap-1 rounded-xl border py-2 text-[11px] font-semibold transition cursor-pointer ${
                                active
                                  ? 'border-emerald-400 bg-emerald-500 text-slate-950'
                                  : done
                                    ? 'border-emerald-400/40 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                    : 'border-slate-200 bg-white/70 text-slate-500 dark:border-white/10 dark:bg-white/5 dark:text-slate-400'
                              }`}
                            >
                              {done ? <Check className="h-3 w-3" /> : <span>{s.step}.</span>}
                              <span className="hidden sm:inline">{s.label}</span>
                            </button>
                          );
                        })}
                      </div>

                      {/* Step 1: Team Details */}
                      {wizardStep === 1 && (
                        <div className="space-y-4">
                          <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                            Step 1: Confirm Tournament &amp; Team Details
                          </h3>
                          <dl className="grid gap-3 text-xs sm:grid-cols-2">
                            <div className="rounded-xl border border-slate-200 bg-white p-3 dark:border-white/10 dark:bg-white/[0.03]">
                              <dt className="text-slate-500">Tournament</dt>
                              <dd className="mt-0.5 font-semibold text-slate-900 dark:text-white">
                                {tournament.tournamentName} ({tournament.location})
                              </dd>
                            </div>
                            <div className="rounded-xl border border-slate-200 bg-white p-3 dark:border-white/10 dark:bg-white/[0.03]">
                              <dt className="text-slate-500">Registration Deadline (IST)</dt>
                              <dd className="mt-0.5 font-semibold text-slate-900 dark:text-white">
                                {formatKolkataDateTime(tournament.registrationCloseAt)}
                              </dd>
                            </div>
                            <div className="rounded-xl border border-slate-200 bg-white p-3 dark:border-white/10 dark:bg-white/[0.03]">
                              <dt className="text-slate-500">Registration Fee</dt>
                              <dd className="mt-0.5 font-semibold text-emerald-600 dark:text-emerald-400">
                                {feeInr > 0 ? `₹${feeInr} INR (Manual UPI QR)` : 'Free Entry'}
                              </dd>
                            </div>
                            <div className="rounded-xl border border-slate-200 bg-white p-3 dark:border-white/10 dark:bg-white/[0.03]">
                              <dt className="text-slate-500">Selected Team &amp; Team ID</dt>
                              <dd className="mt-0.5 font-semibold text-slate-900 dark:text-white">
                                {myTeam.name}{' '}
                                <span className="font-mono text-[11px] text-slate-500">
                                  ({myTeam.id})
                                </span>
                              </dd>
                            </div>
                            <div className="rounded-xl border border-slate-200 bg-white p-3 dark:border-white/10 dark:bg-white/[0.03] sm:col-span-2">
                              <dt className="text-slate-500">Team Leader &amp; Player ID</dt>
                              <dd className="mt-0.5 font-semibold text-slate-900 dark:text-white">
                                {myTeam.leaderName} •{' '}
                                <span className="font-mono text-emerald-600 dark:text-emerald-400">
                                  {myTeam.leaderPlayerId || profile?.playerId || 'Verified Leader'}
                                </span>
                              </dd>
                            </div>
                          </dl>
                        </div>
                      )}

                      {/* Step 2: Squad Selection + Captain / Vice-Captain */}
                      {wizardStep === 2 && (
                        <div className="space-y-4">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                              Step 2: Select Tournament Squad ({selectedPlayerIds.length} /{' '}
                              {tournament.minPlayers}–{tournament.maxPlayers} players)
                            </h3>
                          </div>

                          <div className="grid gap-2.5 sm:grid-cols-2">
                            {(myTeam.roster ?? []).map((m) => {
                              const eligibleMember = tournament.requireVerifiedPlayers
                                ? m.verificationStatus === 'verified'
                                : true;
                              const checked = selectedPlayerIds.includes(m.playerId);
                              return (
                                <label
                                  key={m.playerId}
                                  className={`flex items-center justify-between gap-3 rounded-xl border p-3 text-xs transition ${
                                    eligibleMember
                                      ? checked
                                        ? 'border-emerald-400/60 bg-emerald-500/10 cursor-pointer'
                                        : 'border-slate-200 bg-white dark:border-white/10 dark:bg-white/[0.03] cursor-pointer'
                                      : 'border-slate-200/60 bg-slate-100/70 opacity-60 cursor-not-allowed dark:border-white/5 dark:bg-white/[0.01]'
                                  }`}
                                >
                                  <div className="flex min-w-0 items-center gap-2.5">
                                    <input
                                      type="checkbox"
                                      disabled={!eligibleMember}
                                      checked={checked}
                                      onChange={() => eligibleMember && togglePlayer(m.playerId)}
                                    />
                                    <UserAvatar name={m.displayName} src={m.photoURL} size="sm" />
                                    <div className="min-w-0">
                                      <p className="truncate font-bold text-slate-900 dark:text-white">
                                        {m.displayName}
                                      </p>
                                      <p className="truncate font-mono text-[10px] text-slate-500">
                                        {m.playerId}
                                        {m.cricketRoles?.length
                                          ? ` • ${m.cricketRoles.join(', ')}`
                                          : ''}
                                      </p>
                                    </div>
                                  </div>
                                  <VerificationStatusBadge
                                    status={m.verificationStatus ?? 'not_verified'}
                                  />
                                </label>
                              );
                            })}
                          </div>

                          <div className="grid gap-3 sm:grid-cols-2">
                            <div>
                              <label className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                                Squad Captain *
                              </label>
                              <select
                                value={captainPlayerId}
                                onChange={(e) => setCaptainPlayerId(e.target.value)}
                                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs dark:border-white/10 dark:bg-slate-900"
                              >
                                <option value="">Select Captain</option>
                                {selectedRoster.map((m) => (
                                  <option key={m.playerId} value={m.playerId}>
                                    {m.displayName} ({m.playerId})
                                  </option>
                                ))}
                              </select>
                            </div>
                            <div>
                              <label className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                                Vice-Captain (optional)
                              </label>
                              <select
                                value={viceCaptainPlayerId}
                                onChange={(e) => setViceCaptainPlayerId(e.target.value)}
                                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs dark:border-white/10 dark:bg-slate-900"
                              >
                                <option value="">Select Vice-Captain (optional)</option>
                                {selectedRoster
                                  .filter((m) => m.playerId !== captainPlayerId)
                                  .map((m) => (
                                    <option key={m.playerId} value={m.playerId}>
                                      {m.displayName} ({m.playerId})
                                    </option>
                                  ))}
                              </select>
                            </div>
                          </div>
                        </div>
                      )}

                      {/* Step 3: Tournament Conditions & Terms */}
                      {wizardStep === 3 && (
                        <div className="space-y-4">
                          <h3 className="flex items-center gap-2 font-display text-sm font-bold text-slate-900 dark:text-white">
                            <FileText className="h-4 w-4 text-emerald-500" />
                            <span>Step 3: Tournament Conditions &amp; Rules</span>
                          </h3>

                          {(tournament.termsText || tournament.eligibilityNotes) && (
                            <div className="rounded-xl border border-slate-200 bg-white p-3.5 text-xs leading-relaxed text-slate-600 dark:border-white/10 dark:bg-white/[0.03] dark:text-slate-300 space-y-2">
                              {tournament.termsText && <p>{tournament.termsText}</p>}
                              {tournament.eligibilityNotes && (
                                <p className="text-slate-500">Notes: {tournament.eligibilityNotes}</p>
                              )}
                            </div>
                          )}

                          <div className="space-y-2">
                            {CONDITION_ITEMS.map((item) => (
                              <label
                                key={item.key}
                                className="flex items-start gap-2.5 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs text-slate-700 dark:border-white/10 dark:bg-white/[0.03] dark:text-slate-200 cursor-pointer"
                              >
                                <input
                                  type="checkbox"
                                  checked={acceptedConditions[item.key]}
                                  onChange={(e) =>
                                    setAcceptedConditions((prev) => ({
                                      ...prev,
                                      [item.key]: e.target.checked,
                                    }))
                                  }
                                  className="mt-0.5"
                                />
                                <span>{item.label}</span>
                              </label>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* Step 4: Tournament-Specific Manual UPI QR Payment */}
                      {wizardStep === 4 && (
                        <div className="space-y-4">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <h3 className="flex items-center gap-2 font-display text-sm font-bold text-slate-900 dark:text-white">
                              <CreditCard className="h-4 w-4 text-emerald-500" />
                              <span>
                                Step 4: Tournament Payment ({feeInr > 0 ? `₹${feeInr} INR` : 'Free'})
                              </span>
                            </h3>
                            {feeInr > 0 && (
                              <span
                                className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${getPaymentStatusDisplay(myTournamentPayment?.status ?? 'not_paid').badgeClass}`}
                              >
                                {
                                  getPaymentStatusDisplay(
                                    myTournamentPayment?.status ?? 'not_paid'
                                  ).label
                                }
                              </span>
                            )}
                          </div>

                          {feeInr <= 0 ? (
                            <div className="rounded-xl border border-emerald-400/35 bg-emerald-500/10 p-4 text-xs text-emerald-800 dark:text-emerald-200">
                              No tournament registration fee is required for this event. Click Next to
                              review and submit your application.
                            </div>
                          ) : tournamentFeeApproved ? (
                            <div className="rounded-xl border border-emerald-400/35 bg-emerald-500/10 p-4 text-xs text-emerald-800 dark:text-emerald-200">
                              Your tournament registration payment is already approved (UTR:{' '}
                              <span className="font-mono font-semibold">
                                {myTournamentPayment?.transactionId}
                              </span>
                              ). Proceed to Final Review!
                            </div>
                          ) : myTournamentPayment?.status === 'submitted' ||
                            myTournamentPayment?.status === 'under_review' ? (
                            <div className="rounded-xl border border-blue-400/35 bg-blue-500/10 p-4 text-xs text-blue-800 dark:text-blue-200">
                              Payment proof already submitted (UTR:{' '}
                              <span className="font-mono font-semibold">
                                {myTournamentPayment.transactionId}
                              </span>
                              ) and waiting for Pro Admin verification. Proceed to Final Review to
                              attach it to your application.
                            </div>
                          ) : !tournament.paymentQrUrl ? (
                            <div className="rounded-xl border border-amber-400/40 bg-amber-500/10 p-4 text-xs text-amber-800 dark:text-amber-200">
                              Payment is not available yet — the tournament organizer has not uploaded
                              a UPI QR code for this tournament.
                            </div>
                          ) : (
                            <div className="grid gap-4 md:grid-cols-[200px_1fr]">
                              <div className="space-y-2 rounded-2xl border border-slate-200 bg-white p-3 text-center dark:border-white/10 dark:bg-slate-950/60">
                                <div className="flex items-center justify-center gap-1.5 text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                                  <QrCode className="h-3.5 w-3.5 text-emerald-500" />
                                  <span>Scan Tournament QR</span>
                                </div>
                                <img
                                  src={tournament.paymentQrUrl}
                                  alt={`${tournament.tournamentName} UPI QR`}
                                  className="mx-auto h-40 w-40 rounded-xl object-contain"
                                />
                                <p className="text-xs font-bold text-emerald-600 dark:text-emerald-400">
                                  Pay exact ₹{feeInr} INR
                                </p>
                              </div>

                              <div className="space-y-3">
                                {tournament.paymentInstructions && (
                                  <p className="rounded-xl border border-slate-200 bg-white p-2.5 text-xs text-slate-600 dark:border-white/10 dark:bg-white/[0.03] dark:text-slate-300">
                                    {tournament.paymentInstructions}
                                  </p>
                                )}
                                {tournament.paymentDeadlineAt && (
                                  <p className="text-[11px] text-slate-500">
                                    Payment Deadline: {formatKolkataDateTime(tournament.paymentDeadlineAt)} IST
                                  </p>
                                )}

                                <div className="grid gap-3 sm:grid-cols-2">
                                  <div>
                                    <label className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                                      UPI Transaction ID / UTR *
                                    </label>
                                    <input
                                      type="text"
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
                                      Configured Tournament Fee
                                    </label>
                                    <input
                                      type="text"
                                      readOnly
                                      value={`₹${feeInr} INR`}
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
                                      <p>Stored privately for Pro Admin verification only.</p>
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
                                    I confirm that the submitted tournament fee payment details and
                                    screenshot are correct.
                                  </span>
                                </label>
                              </div>
                            </div>
                          )}
                        </div>
                      )}

                      {/* Step 5: Final Review */}
                      {wizardStep === 5 && (
                        <div className="space-y-4">
                          <h3 className="flex items-center gap-2 font-display text-sm font-bold text-slate-900 dark:text-white">
                            <ClipboardCheck className="h-4 w-4 text-emerald-500" />
                            <span>Step 5: Final Application Review</span>
                          </h3>

                          <div className="grid gap-3 text-xs sm:grid-cols-2">
                            <div className="rounded-xl border border-slate-200 bg-white p-3 dark:border-white/10 dark:bg-white/[0.03]">
                              <p className="text-slate-500">Tournament</p>
                              <p className="font-semibold text-slate-900 dark:text-white">
                                {tournament.tournamentName} ({tournament.location})
                              </p>
                            </div>
                            <div className="rounded-xl border border-slate-200 bg-white p-3 dark:border-white/10 dark:bg-white/[0.03]">
                              <p className="text-slate-500">Team &amp; Leader</p>
                              <p className="font-semibold text-slate-900 dark:text-white">
                                {myTeam.name} • {myTeam.leaderName}
                              </p>
                            </div>
                            <div className="rounded-xl border border-slate-200 bg-white p-3 dark:border-white/10 dark:bg-white/[0.03]">
                              <p className="text-slate-500">Captain &amp; Vice-Captain</p>
                              <p className="font-semibold text-slate-900 dark:text-white">
                                C: {captainMember?.displayName ?? '—'}
                                {viceCaptainMember ? ` • VC: ${viceCaptainMember.displayName}` : ''}
                              </p>
                            </div>
                            <div className="rounded-xl border border-slate-200 bg-white p-3 dark:border-white/10 dark:bg-white/[0.03]">
                              <p className="text-slate-500">Payment &amp; UTR</p>
                              <p className="font-semibold text-slate-900 dark:text-white">
                                {feeInr > 0
                                  ? `₹${feeInr} INR • UTR: ${
                                      myTournamentPayment?.transactionId ||
                                      normalizeTransactionId(txIdInput) ||
                                      '—'
                                    }`
                                  : 'Free Entry (₹0)'}
                              </p>
                            </div>
                          </div>

                          <div className="rounded-xl border border-slate-200 bg-white p-3 text-xs dark:border-white/10 dark:bg-white/[0.03]">
                            <p className="mb-2 font-semibold text-slate-700 dark:text-slate-200">
                              Selected Squad ({selectedRoster.length} players) • Conditions Accepted (
                              {tournament.termsVersion || 'v1'})
                            </p>
                            <div className="flex flex-wrap gap-1.5">
                              {selectedRoster.map((m) => (
                                <span
                                  key={m.playerId}
                                  className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] dark:border-white/10 dark:bg-white/5"
                                >
                                  {m.displayName} ({m.playerId})
                                </span>
                              ))}
                            </div>
                          </div>
                        </div>
                      )}

                      {/* Wizard Controls */}
                      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/80 pt-3 dark:border-white/10">
                        <div className="flex gap-2">
                          <PrimaryButton
                            type="button"
                            size="sm"
                            variant="ghost"
                            onClick={() => setShowWizard(false)}
                          >
                            Cancel
                          </PrimaryButton>
                          {wizardStep > 1 && (
                            <PrimaryButton
                              type="button"
                              size="sm"
                              variant="secondary"
                              onClick={() => {
                                setError(null);
                                setWizardStep((prev) => (prev - 1) as 1 | 2 | 3 | 4 | 5);
                              }}
                              leftIcon={<ArrowLeft className="h-3.5 w-3.5" />}
                            >
                              Back
                            </PrimaryButton>
                          )}
                        </div>

                        {wizardStep < 5 ? (
                          <PrimaryButton
                            type="button"
                            size="sm"
                            onClick={handleNextStep}
                            rightIcon={<ArrowRight className="h-3.5 w-3.5" />}
                          >
                            Next Step
                          </PrimaryButton>
                        ) : (
                          <PrimaryButton
                            type="button"
                            size="sm"
                            loading={submitting}
                            onClick={handleSubmitFinalApplication}
                            leftIcon={<Send className="h-3.5 w-3.5" />}
                          >
                            Submit Tournament Application
                          </PrimaryButton>
                        )}
                      </div>
                    </div>
                  )}
              </div>
            )}
          </GlassCard>
        )}

        {/* Public Participating Teams (ONLY Approved teams — never exposes private payment/Aadhaar/contact info) */}
        <GlassCard className="p-6" glow="emerald">
          <div className="flex items-center justify-between border-b border-slate-200/80 pb-4 dark:border-white/10">
            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
              Participating Teams ({approvedApps.length})
            </h2>
            <span className="flex items-center gap-1 text-xs text-emerald-600 dark:text-emerald-400">
              <BadgeCheck className="h-4 w-4" />
              Approved Squads Only
            </span>
          </div>

          {approvedApps.length === 0 ? (
            <p className="py-8 text-center text-sm text-slate-500 dark:text-slate-400">
              No approved participating teams yet.
            </p>
          ) : (
            <div className="mt-4 grid gap-4 md:grid-cols-2">
              {approvedApps.map((app) => (
                <div
                  key={app.applicationId}
                  className="rounded-2xl border border-slate-200/80 bg-slate-50/80 p-4 dark:border-white/10 dark:bg-white/[0.03]"
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <UserAvatar name={app.teamName} src={app.teamLogoURL} size="md" />
                      <div>
                        <p className="text-sm font-bold text-slate-900 dark:text-white">
                          {app.teamName}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          Leader: {app.leaderName} • {app.roster.length} players
                        </p>
                      </div>
                    </div>
                    <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/35 bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                      <Clock className="h-3 w-3" />
                      Approved
                    </span>
                  </div>

                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {app.roster.map((m) => (
                      <span
                        key={m.playerId}
                        className="rounded-lg border border-slate-200 bg-white px-2 py-0.5 text-[11px] text-slate-700 dark:border-white/10 dark:bg-white/5 dark:text-slate-200"
                      >
                        {m.displayName}
                      </span>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </GlassCard>
      </div>
    </DashboardLayout>
  );
}
