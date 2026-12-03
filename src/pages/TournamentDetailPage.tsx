import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { httpsCallable } from 'firebase/functions';
import {
  collection,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  AlertCircle,
  ArrowLeft,
  BadgeCheck,
  Calendar,
  CheckCircle2,
  Clock,
  CreditCard,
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
  getPaymentStatusDisplay,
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

export function TournamentDetailPage() {
  const { tournamentId } = useParams<{ tournamentId: string }>();
  const { user, isTeamLeader } = useAuth();
  const screenshotInputRef = useRef<HTMLInputElement>(null);

  const [tournament, setTournament] = useState<Tournament | null>(null);
  const [approvedApps, setApprovedApps] = useState<TournamentApplication[]>([]);
  const [myTeam, setMyTeam] = useState<CricketTeam | null>(null);
  const [myApp, setMyApp] = useState<TournamentApplication | null>(null);
  const [myTournamentPayment, setMyTournamentPayment] = useState<TournamentPaymentRecord | null>(
    null
  );
  const [selectedPlayerIds, setSelectedPlayerIds] = useState<string[]>([]);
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

    const unsubT = onSnapshot(doc(db, 'tournaments', tournamentId), (snap) => {
      setTournament(snap.exists() ? (snap.data() as Tournament) : null);
      setLoading(false);
    });

    // Public Participating Teams: ONLY Approved applications
    const approvedQ = query(
      collection(db, 'tournamentApplications'),
      where('tournamentId', '==', tournamentId),
      where('status', '==', 'Approved')
    );
    const unsubApproved = onSnapshot(approvedQ, (snap) => {
      setApprovedApps(snap.docs.map((d) => d.data() as TournamentApplication));
    });

    return () => {
      unsubT();
      unsubApproved();
    };
  }, [tournamentId]);

  useEffect(() => {
    if (!db || !user || !isTeamLeader) return;

    const teamQ = query(
      collection(db, 'teams'),
      where('leaderUid', '==', user.uid),
      limit(1)
    );
    const unsubTeam = onSnapshot(teamQ, (snap) => {
      if (snap.empty) {
        setMyTeam(null);
      } else {
        const d = snap.docs[0];
        const tData = { id: d.id, ...(d.data() as Omit<CricketTeam, 'id'>) };
        setMyTeam(tData);
        setSelectedPlayerIds((tData.roster ?? []).map((m) => m.playerId));
      }
    });

    return () => unsubTeam();
  }, [user, isTeamLeader]);

  useEffect(() => {
    if (!db || !tournamentId || !myTeam) return;

    const myAppQ = query(
      collection(db, 'tournamentApplications'),
      where('tournamentId', '==', tournamentId),
      where('teamId', '==', myTeam.id),
      orderBy('submittedAt', 'desc'),
      limit(1)
    );
    const unsubMyApp = onSnapshot(myAppQ, (snap) => {
      setMyApp(snap.empty ? null : (snap.docs[0].data() as TournamentApplication));
    });

    const payDocId = `${tournamentId}_${myTeam.id}`;
    const unsubPay = onSnapshot(doc(db, 'tournamentPayments', payDocId), (snap) => {
      setMyTournamentPayment(snap.exists() ? (snap.data() as TournamentPaymentRecord) : null);
    });

    return () => {
      unsubMyApp();
      unsubPay();
    };
  }, [tournamentId, myTeam]);

  const togglePlayer = (playerId: string) => {
    setSelectedPlayerIds((prev) =>
      prev.includes(playerId) ? prev.filter((id) => id !== playerId) : [...prev, playerId]
    );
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

  const handleSubmitTournamentPayment = async (e: FormEvent) => {
    e.preventDefault();
    if (!tournament || !myTeam || !user) return;

    const feeInr = tournament.registrationFeeInr ?? 0;
    if (feeInr <= 0) {
      setError('This tournament does not require a registration fee.');
      return;
    }
    if (!tournament.paymentQrUrl) {
      setError('Tournament payment QR is not configured by the organizer yet.');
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
          scope: 'tournament_registration',
          paymentId,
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

  const handleApply = async () => {
    if (!tournament || !myTeam) return;
    setSubmitting(true);
    setError(null);
    setBanner(null);

    try {
      if (functions) {
        try {
          const fn = httpsCallable(functions, 'applyTeamToTournament');
          await fn({
            tournamentId: tournament.tournamentId,
            teamId: myTeam.id,
            rosterPlayerIds: selectedPlayerIds,
          });
          setBanner('Tournament application submitted for Pro Admin review!');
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

      if (!db || !user) throw new Error('Firestore is not configured.');
      if (!isPaymentApproved(myTeam.paymentStatus)) {
        throw new Error('Team creation payment must be approved by Admin first.');
      }
      if (myTeam.verificationStatus !== 'verified') {
        throw new Error('Your team must be Admin-Verified before applying.');
      }
      const feeInr = tournament.registrationFeeInr ?? 0;
      if (feeInr > 0 && !isPaymentApproved(myTournamentPayment?.status)) {
        throw new Error(
          'Tournament registration fee payment must be verified and approved before applying.'
        );
      }
      if (
        selectedPlayerIds.length < tournament.minPlayers ||
        selectedPlayerIds.length > tournament.maxPlayers
      ) {
        throw new Error(
          `Select between ${tournament.minPlayers} and ${tournament.maxPlayers} players.`
        );
      }

      const roster = (myTeam.roster ?? []).filter((m) => selectedPlayerIds.includes(m.playerId));
      const appId = `${tournament.tournamentId}_${myTeam.id}`;
      await setDoc(doc(db, 'tournamentApplications', appId), {
        applicationId: appId,
        tournamentId: tournament.tournamentId,
        tournamentName: tournament.tournamentName,
        teamId: myTeam.id,
        teamName: myTeam.name,
        teamLogoURL: myTeam.logoURL ?? null,
        leaderUid: myTeam.leaderUid,
        leaderName: myTeam.leaderName,
        teamVerificationStatus: myTeam.verificationStatus,
        roster,
        status: 'Submitted',
        ...(feeInr > 0
          ? {
              paymentStatus: myTournamentPayment?.status ?? 'not_paid',
              paymentId: myTournamentPayment?.paymentId ?? appId,
            }
          : {}),
        submittedByUid: user.uid,
        submittedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setBanner('Tournament application submitted for Pro Admin review!');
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
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
            <div className="flex items-start gap-4">
              <UserAvatar name={tournament.tournamentName} src={tournament.bannerUrl} size="xl" />
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-full border border-emerald-400/30 bg-emerald-500/15 px-3 py-0.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                    {tournament.status}
                  </span>
                  <span className="rounded-full border border-teal-400/30 bg-teal-500/10 px-3 py-0.5 text-xs font-semibold text-teal-700 dark:text-teal-300">
                    {tournament.format}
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

        {/* Team Leader Application Panel */}
        {isTeamLeader && (
          <GlassCard className="p-6 space-y-4" glow="teal">
            <div className="flex items-center gap-2">
              <Shield className="h-5 w-5 text-teal-500" />
              <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                Team Leader Application
              </h2>
            </div>

            {!myTeam ? (
              <p className="text-xs text-amber-600 dark:text-amber-300">
                No team assigned yet. Create or manage your team on the Teams page first.
              </p>
            ) : (
              <div className="space-y-4">
                {myApp && (
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs dark:border-white/10 dark:bg-white/[0.03]">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-slate-900 dark:text-white">
                        Latest Application for {myApp.teamName}
                      </span>
                      <div className="flex items-center gap-2">
                        <span className="rounded-full border border-emerald-400/30 bg-emerald-500/15 px-3 py-0.5 font-semibold text-emerald-700 dark:text-emerald-300">
                          {myApp.status}
                        </span>
                        {(myApp.status === 'Submitted' || myApp.status === 'Under Review') && (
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
                      <p className="mt-2 text-rose-600 dark:text-rose-300">
                        Reason: {myApp.rejectionReason}
                      </p>
                    )}
                  </div>
                )}

                {(!myApp || myApp.status === 'Rejected' || myApp.status === 'Withdrawn') && (
                  <div className="space-y-4">
                    <p className="text-xs text-slate-600 dark:text-slate-300">
                      Team: <strong>{myTeam.name}</strong> ({myTeam.gameCategory || 'Cricket'}) —
                      Select {tournament.minPlayers}–{tournament.maxPlayers} players from your
                      roster to {myApp ? 'resubmit' : 'submit'}:
                    </p>

                    {!isPaymentApproved(myTeam.paymentStatus) && (
                      <p className="rounded-xl border border-amber-400/40 bg-amber-500/10 p-2.5 text-xs text-amber-800 dark:text-amber-200">
                        Team creation payment must be verified and approved by Admin before applying to tournaments.
                      </p>
                    )}

                    {myTeam.verificationStatus !== 'verified' && (
                      <p className="rounded-xl border border-amber-400/40 bg-amber-500/10 p-2.5 text-xs text-amber-800 dark:text-amber-200">
                        Your team must be Admin-Verified before applying to tournaments.
                      </p>
                    )}

                    {tournament.gameCategory &&
                      myTeam.gameCategory &&
                      tournament.gameCategory.toLowerCase() !==
                        myTeam.gameCategory.toLowerCase() && (
                        <p className="rounded-xl border border-rose-400/40 bg-rose-500/10 p-2.5 text-xs text-rose-700 dark:text-rose-200">
                          Game category mismatch: team is {myTeam.gameCategory}, tournament requires{' '}
                          {tournament.gameCategory}.
                        </p>
                      )}

                    {/* Tournament Registration Manual UPI QR Payment Section */}
                    {feeInr > 0 && (
                      <div className="rounded-2xl border border-emerald-400/30 bg-emerald-500/[0.04] p-4 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <CreditCard className="h-4 w-4 text-emerald-500" />
                            <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                              Tournament Registration Fee — ₹{feeInr} INR
                            </h3>
                          </div>
                          <span
                            className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${getPaymentStatusDisplay(myTournamentPayment?.status ?? 'not_paid').badgeClass}`}
                          >
                            {getPaymentStatusDisplay(myTournamentPayment?.status ?? 'not_paid').label}
                          </span>
                        </div>

                        {tournament.paymentDeadlineAt && (
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">
                            Payment Deadline: {formatKolkataDateTime(tournament.paymentDeadlineAt)} IST
                          </p>
                        )}

                        {tournamentFeeApproved ? (
                          <div className="rounded-xl border border-emerald-400/40 bg-emerald-500/10 p-3 text-xs text-emerald-800 dark:text-emerald-200">
                            Tournament registration payment approved (UTR:{' '}
                            <span className="font-mono font-semibold">
                              {myTournamentPayment?.transactionId}
                            </span>
                            ). You can submit your squad application below!
                          </div>
                        ) : myTournamentPayment?.status === 'submitted' ||
                          myTournamentPayment?.status === 'under_review' ? (
                          <div className="rounded-xl border border-blue-400/40 bg-blue-500/10 p-3 text-xs text-blue-800 dark:text-blue-200">
                            Payment submitted successfully. Your payment is waiting for Admin verification.
                            <div className="mt-1 font-mono text-[11px]">
                              UTR: {myTournamentPayment.transactionId}
                            </div>
                          </div>
                        ) : (
                          <div className="space-y-3">
                            {(myTournamentPayment?.status === 'rejected' ||
                              myTournamentPayment?.status === 'resubmission_required') &&
                              myTournamentPayment.rejectionReason && (
                                <div className="rounded-xl border border-rose-400/40 bg-rose-500/10 p-3 text-xs text-rose-700 dark:text-rose-200">
                                  Organizer Note: {myTournamentPayment.rejectionReason}
                                </div>
                              )}

                            {!tournament.paymentQrUrl ? (
                              <div className="rounded-xl border border-amber-400/40 bg-amber-500/10 p-3 text-xs text-amber-800 dark:text-amber-200">
                                Tournament payment QR code is not available yet. Please wait for the tournament organizer to configure payment details.
                              </div>
                            ) : (
                              <form
                                onSubmit={handleSubmitTournamentPayment}
                                className="grid gap-4 md:grid-cols-[190px_1fr]"
                              >
                                <div className="space-y-2 rounded-2xl border border-slate-200 bg-white p-3 text-center dark:border-white/10 dark:bg-slate-950/60">
                                  <div className="flex items-center justify-center gap-1.5 text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                                    <QrCode className="h-3.5 w-3.5 text-emerald-500" />
                                    <span>Scan Organizer QR</span>
                                  </div>
                                  <img
                                    src={tournament.paymentQrUrl}
                                    alt={`${tournament.tournamentName} UPI QR`}
                                    className="mx-auto h-36 w-36 rounded-xl object-contain"
                                  />
                                  <p className="text-xs font-bold text-emerald-600 dark:text-emerald-400">
                                    Pay ₹{feeInr} INR
                                  </p>
                                </div>

                                <div className="space-y-3">
                                  {tournament.paymentInstructions && (
                                    <p className="rounded-xl border border-slate-200 bg-white/80 p-2.5 text-xs text-slate-600 dark:border-white/10 dark:bg-white/[0.03] dark:text-slate-300">
                                      {tournament.paymentInstructions}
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
                                        Tournament Fee Amount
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
                                        alt="Tournament payment screenshot preview"
                                        className="h-14 w-14 rounded-lg object-cover"
                                      />
                                      <div className="text-[11px] text-slate-600 dark:text-slate-300">
                                        <p className="font-semibold">{screenshotFile?.name}</p>
                                        <p>Private proof — visible only to authorized organizers &amp; admins.</p>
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
                                      I confirm that the submitted tournament fee payment details and screenshot are correct.
                                    </span>
                                  </label>

                                  <PrimaryButton
                                    type="submit"
                                    size="sm"
                                    loading={submittingPayment}
                                    leftIcon={<CreditCard className="h-3.5 w-3.5" />}
                                  >
                                    Submit Payment
                                  </PrimaryButton>
                                </div>
                              </form>
                            )}
                          </div>
                        )}
                      </div>
                    )}

                    <div className="grid gap-2 sm:grid-cols-2">
                      {(myTeam.roster ?? []).map((m) => {
                        const checked = selectedPlayerIds.includes(m.playerId);
                        return (
                          <label
                            key={m.playerId}
                            className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-white/10 dark:bg-white/[0.02] cursor-pointer"
                          >
                            <div className="flex items-center gap-2">
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => togglePlayer(m.playerId)}
                              />
                              <span className="font-semibold text-slate-900 dark:text-white">
                                {m.displayName}
                              </span>
                            </div>
                            <VerificationStatusBadge
                              status={m.verificationStatus ?? 'not_verified'}
                            />
                          </label>
                        );
                      })}
                    </div>

                    <PrimaryButton
                      size="sm"
                      loading={submitting}
                      disabled={
                        tournament.registrationLocked ||
                        !isPaymentApproved(myTeam.paymentStatus) ||
                        myTeam.verificationStatus !== 'verified' ||
                        !tournamentFeeApproved ||
                        myTeam.teamStatus === 'Suspended' ||
                        Boolean(
                          tournament.gameCategory &&
                            myTeam.gameCategory &&
                            tournament.gameCategory.toLowerCase() !==
                              myTeam.gameCategory.toLowerCase()
                        )
                      }
                      onClick={handleApply}
                      leftIcon={<Send className="h-3.5 w-3.5" />}
                    >
                      {tournament.registrationLocked
                        ? 'Registration Closed'
                        : !tournamentFeeApproved
                          ? 'Verify Tournament Fee First'
                          : `${myApp ? 'Resubmit' : 'Submit'} Application (${selectedPlayerIds.length} players)`}
                    </PrimaryButton>
                  </div>
                )}
              </div>
            )}
          </GlassCard>
        )}

        {/* Public Participating Teams (ONLY Approved teams) */}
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

