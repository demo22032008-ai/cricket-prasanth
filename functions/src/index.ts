import * as admin from 'firebase-admin';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { onSchedule } from 'firebase-functions/v2/scheduler';

admin.initializeApp();

const db = admin.firestore();
const auth = admin.auth();

type Role = 'pro_admin' | 'admin' | 'team_leader' | 'user';
type VerificationStatus = 'not_verified' | 'pending' | 'verified' | 'rejected' | 'resubmission_required';
type ManualPaymentStatus =
  | 'not_paid'
  | 'submitted'
  | 'under_review'
  | 'approved'
  | 'rejected'
  | 'resubmission_required';

function isPaymentApproved(status: unknown): boolean {
  return status === 'approved' || status === 'paid';
}

function normalizeTransactionId(raw: string): string {
  return raw.trim().replace(/\s+/g, '').toUpperCase();
}
type TournamentFormat = 'Knockout' | 'League' | 'Friendly';
type TournamentStatus =
  | 'Draft'
  | 'Upcoming'
  | 'Registration Open'
  | 'Registration Closed'
  | 'Under Review'
  | 'Teams Confirmed'
  | 'Completed'
  | 'Cancelled';
type ApplicationStatus =
  | 'Draft'
  | 'Submitted'
  | 'Payment Pending'
  | 'Payment Under Review'
  | 'Payment Verified'
  | 'Roster Under Review'
  | 'Under Review'
  | 'Approved'
  | 'Rejected'
  | 'Resubmission Required'
  | 'Withdrawn'
  | 'Disqualified';

const ACTIVE_APP_STATUSES = new Set([
  'Submitted',
  'Payment Pending',
  'Payment Under Review',
  'Payment Verified',
  'Roster Under Review',
  'Under Review',
  'Approved',
]);

function generateRegistrationReferenceId(tournamentId: string, teamId: string): string {
  const tPart = tournamentId.replace(/[^A-Z0-9]/gi, '').slice(-5).toUpperCase() || 'TOUR';
  const teamPart = teamId.replace(/[^A-Z0-9]/gi, '').slice(-4).toUpperCase() || 'TEAM';
  const suffix = Math.random().toString(36).substring(2, 6).toUpperCase();
  return `REG-${tPart}-${teamPart}-${suffix}`;
}

function isCallerProAdmin(token: admin.auth.DecodedIdToken): boolean {
  return token.role === 'pro_admin' || token.isProAdmin === true;
}

function isCallerAdmin(token: admin.auth.DecodedIdToken): boolean {
  return token.role === 'admin' || isCallerProAdmin(token);
}

function assertProAdmin(
  authContext: { uid: string; token: admin.auth.DecodedIdToken } | undefined
): string {
  if (!authContext) throw new HttpsError('unauthenticated', 'Authentication is required.');
  if (!isCallerProAdmin(authContext.token)) {
    throw new HttpsError('permission-denied', 'Pro Admin access is required.');
  }
  return authContext.uid;
}

function assertAdmin(
  authContext: { uid: string; token: admin.auth.DecodedIdToken } | undefined
): string {
  if (!authContext) throw new HttpsError('unauthenticated', 'Authentication is required.');
  if (!isCallerAdmin(authContext.token)) {
    throw new HttpsError('permission-denied', 'Admin access is required.');
  }
  return authContext.uid;
}

function assertTeamLeader(
  authContext: { uid: string; token: admin.auth.DecodedIdToken } | undefined
): string {
  if (!authContext) throw new HttpsError('unauthenticated', 'Authentication is required.');
  if (
    authContext.token.role !== 'team_leader' &&
    authContext.token.isTeamLeader !== true &&
    !isCallerAdmin(authContext.token)
  ) {
    throw new HttpsError('permission-denied', 'Team Leader access is required.');
  }
  return authContext.uid;
}

function generateId(prefix: string): string {
  const year = new Date().getFullYear();
  const rand = Math.random().toString(36).substring(2, 8).toUpperCase();
  return `${prefix}-${year}-${rand}`;
}

async function writeAuditLog(params: {
  actorUid: string;
  actorEmail?: string;
  action: string;
  targetId: string;
  details: Record<string, unknown>;
}) {
  await db.collection('auditLogs').add({
    actorUid: params.actorUid,
    actorEmail: params.actorEmail ?? '',
    action: params.action,
    targetId: params.targetId,
    details: params.details,
    createdAt: admin.firestore.FieldValue.serverTimestamp(),
  });
}

// ============================================================================
// COMMUNITY ADMIN FUNCTIONS (Users, Admin-Created Players, Teams, Verification)
// ============================================================================

export const adminCreatePlayerProfile = onCall(async (request) => {
  const actorUid = assertAdmin(request.auth);
  const data = (request.data ?? {}) as {
    displayName?: string;
    photoURL?: string | null;
    hometown?: string;
    cricketRoles?: string[];
    battingStyle?: string;
    bowlingStyle?: string;
    teamId?: string;
  };

  const displayName = typeof data.displayName === 'string' ? data.displayName.trim() : '';
  if (displayName.length < 2) {
    throw new HttpsError('invalid-argument', 'Player name must be at least 2 characters.');
  }

  const playerId = generateId('CP');
  const docId = `manual_${playerId}`;
  const now = admin.firestore.FieldValue.serverTimestamp();

  let teamName = '';
  if (data.teamId) {
    const teamSnap = await db.collection('teams').doc(data.teamId).get();
    if (!teamSnap.exists) throw new HttpsError('not-found', 'Selected team not found.');
    teamName = teamSnap.data()!.name as string;
  }

  const publicPayload = {
    uid: docId,
    playerId,
    displayName,
    photoURL: data.photoURL ?? null,
    hometown: typeof data.hometown === 'string' ? data.hometown.trim() : '',
    cricketRoles: Array.isArray(data.cricketRoles) ? data.cricketRoles : [],
    battingStyle: typeof data.battingStyle === 'string' ? data.battingStyle : '',
    bowlingStyle: typeof data.bowlingStyle === 'string' ? data.bowlingStyle : '',
    teamId: data.teamId ?? null,
    teamName: teamName || null,
    isAdminCreated: true,
    isActive: true,
    verificationStatus: 'not_verified' as VerificationStatus,
    createdBy: actorUid,
    createdAt: now,
    updatedAt: now,
  };

  await db.collection('publicPlayers').doc(playerId).set(publicPayload);

  if (data.teamId) {
    const teamRef = db.collection('teams').doc(data.teamId);
    const teamSnap = await teamRef.get();
    const tData = teamSnap.data()!;
    const roster = Array.isArray(tData.roster) ? [...tData.roster] : [];
    const rosterUids = Array.isArray(tData.rosterUids) ? [...tData.rosterUids] : [];
    if (!rosterUids.includes(docId)) {
      roster.push({
        uid: docId,
        playerId,
        displayName,
        photoURL: data.photoURL ?? null,
        hometown: publicPayload.hometown,
        cricketRoles: publicPayload.cricketRoles,
        isAdminCreated: true,
        verificationStatus: 'not_verified',
        joinedAt: new Date().toISOString(),
      });
      rosterUids.push(docId);
      await teamRef.update({ roster, rosterUids, updatedAt: now });
    }
  }

  await writeAuditLog({
    actorUid,
    actorEmail: request.auth?.token.email,
    action: 'ADMIN_CREATED_PLAYER_PROFILE',
    targetId: playerId,
    details: { displayName, teamId: data.teamId ?? null },
  });

  return { success: true, playerId, uid: docId };
});

export const adminUpdatePlayerProfile = onCall(async (request) => {
  const actorUid = assertAdmin(request.auth);
  const data = (request.data ?? {}) as {
    playerId?: string;
    uid?: string;
    displayName?: string;
    hometown?: string;
    battingStyle?: string;
    bowlingStyle?: string;
    cricketRoles?: string[];
    isActive?: boolean;
  };

  if (!data.playerId) throw new HttpsError('invalid-argument', 'playerId is required.');

  const publicRef = db.collection('publicPlayers').doc(data.playerId);
  const publicSnap = await publicRef.get();
  if (!publicSnap.exists) throw new HttpsError('not-found', 'Player profile not found.');

  const existingData = publicSnap.data()!;
  const isEditingProfileFields =
    typeof data.displayName === 'string' ||
    typeof data.hometown === 'string' ||
    typeof data.battingStyle === 'string' ||
    typeof data.bowlingStyle === 'string' ||
    Array.isArray(data.cricketRoles);

  if (existingData.verificationStatus === 'verified' && isEditingProfileFields) {
    throw new HttpsError(
      'failed-precondition',
      'Verified player profiles are locked and cannot be edited directly. Use the correction workflow.'
    );
  }

  const updates: Record<string, unknown> = {
    updatedAt: admin.firestore.FieldValue.serverTimestamp(),
  };
  if (typeof data.displayName === 'string' && data.displayName.trim().length >= 2) {
    updates.displayName = data.displayName.trim();
  }
  if (typeof data.hometown === 'string') updates.hometown = data.hometown.trim();
  if (typeof data.battingStyle === 'string') updates.battingStyle = data.battingStyle;
  if (typeof data.bowlingStyle === 'string') updates.bowlingStyle = data.bowlingStyle;
  if (Array.isArray(data.cricketRoles)) updates.cricketRoles = data.cricketRoles;
  if (typeof data.isActive === 'boolean') updates.isActive = data.isActive;

  await publicRef.update(updates);

  const targetUid = data.uid ?? (publicSnap.data()!.uid as string);
  if (targetUid && !targetUid.startsWith('manual_')) {
    const userRef = db.collection('users').doc(targetUid);
    if ((await userRef.get()).exists) {
      await userRef.update(updates);
    }
  }

  await writeAuditLog({
    actorUid,
    actorEmail: request.auth?.token.email,
    action: 'ADMIN_UPDATED_PLAYER_PROFILE',
    targetId: data.playerId,
    details: { isActive: data.isActive ?? true },
  });

  return { success: true };
});

export const adminVerifyPlayer = onCall(async (request) => {
  const actorUid = assertAdmin(request.auth);
  const { playerId, status, reason } = (request.data ?? {}) as {
    playerId?: string;
    status?: VerificationStatus;
    reason?: string;
  };

  if (
    !playerId ||
    (status !== 'verified' &&
      status !== 'rejected' &&
      status !== 'resubmission_required' &&
      status !== 'not_verified')
  ) {
    throw new HttpsError('invalid-argument', 'Valid playerId and status are required.');
  }

  const publicRef = db.collection('publicPlayers').doc(playerId);
  const publicSnap = await publicRef.get();
  if (!publicSnap.exists) throw new HttpsError('not-found', 'Player not found.');

  const pData = publicSnap.data()!;
  if (pData.isActive === false) {
    throw new HttpsError(
      'failed-precondition',
      'Deactivated players must be reactivated before verification actions.'
    );
  }
  if (pData.verificationStatus === 'verified') {
    throw new HttpsError(
      'failed-precondition',
      'Player is already verified and locked. Verification actions cannot be repeated.'
    );
  }
  if (pData.verificationStatus === 'rejected' && status !== 'resubmission_required' && status !== 'not_verified') {
    throw new HttpsError(
      'failed-precondition',
      'Rejected player must be reopened or resubmitted before approving or rejecting again.'
    );
  }
  if (
    pData.verificationStatus === 'resubmission_required' &&
    (status === 'verified' || status === 'resubmission_required')
  ) {
    throw new HttpsError(
      'failed-precondition',
      'Player must resubmit updated information before verification can be approved.'
    );
  }

  const now = admin.firestore.FieldValue.serverTimestamp();

  await publicRef.update({
    verificationStatus: status,
    verificationNote: typeof reason === 'string' ? reason.trim() : '',
    verifiedBy: actorUid,
    updatedAt: now,
  });

  const targetUid = pData.uid as string;
  if (targetUid && !targetUid.startsWith('manual_')) {
    await db.collection('users').doc(targetUid).set(
      {
        verificationStatus: status,
        verificationNote: typeof reason === 'string' ? reason.trim() : '',
        updatedAt: now,
      },
      { merge: true }
    );
  }

  // Sync status inside assigned team roster if present
  if (pData.teamId) {
    const teamRef = db.collection('teams').doc(pData.teamId as string);
    const teamSnap = await teamRef.get();
    if (teamSnap.exists) {
      const roster = Array.isArray(teamSnap.data()!.roster)
        ? teamSnap.data()!.roster.map((m: Record<string, unknown>) =>
            m.playerId === playerId ? { ...m, verificationStatus: status } : m
          )
        : [];
      await teamRef.update({ roster, updatedAt: now });
    }
  }

  await writeAuditLog({
    actorUid,
    actorEmail: request.auth?.token.email,
    action: `ADMIN_PLAYER_${status.toUpperCase()}`,
    targetId: playerId,
    details: { reason: reason ?? '' },
  });

  return { success: true, status };
});

export const adminManageTeam = onCall(async (request) => {
  const actorUid = assertAdmin(request.auth);
  const data = (request.data ?? {}) as {
    action: 'create' | 'update' | 'delete';
    teamId?: string;
    name?: string;
    town?: string;
    description?: string;
    logoURL?: string | null;
    leaderUid?: string;
  };

  const now = admin.firestore.FieldValue.serverTimestamp();

  if (data.action === 'delete') {
    if (!data.teamId) throw new HttpsError('invalid-argument', 'teamId is required.');
    await db.collection('teams').doc(data.teamId).delete();
    await writeAuditLog({
      actorUid,
      actorEmail: request.auth?.token.email,
      action: 'ADMIN_TEAM_DELETED',
      targetId: data.teamId,
      details: {},
    });
    return { success: true };
  }

  const cleanName = typeof data.name === 'string' ? data.name.trim() : '';
  const cleanTown = typeof data.town === 'string' ? data.town.trim() : '';
  if (cleanName.length < 2 || cleanTown.length < 2) {
    throw new HttpsError('invalid-argument', 'Team name and town are required.');
  }

  let leaderName = '';
  let leaderPlayerId = '';
  if (data.leaderUid) {
    const leaderUserSnap = await db.collection('users').doc(data.leaderUid).get();
    if (!leaderUserSnap.exists) throw new HttpsError('not-found', 'Selected Team Leader not found.');
    const lData = leaderUserSnap.data()!;
    leaderName = lData.displayName as string;
    leaderPlayerId = (lData.playerId as string) ?? '';

    const currentRole = (lData.role as Role) ?? 'user';
    if (currentRole === 'user') {
      const targetUser = await auth.getUser(data.leaderUid);
      const existingClaims = targetUser.customClaims ?? {};
      await auth.setCustomUserClaims(data.leaderUid, {
        ...existingClaims,
        role: 'team_leader',
        isTeamLeader: true,
      });
      await db.collection('users').doc(data.leaderUid).update({
        role: 'team_leader',
        isTeamLeader: true,
        updatedAt: now,
      });
    }
  }

  if (data.action === 'create') {
    const ref = await db.collection('teams').add({
      name: cleanName,
      town: cleanTown,
      description: typeof data.description === 'string' ? data.description.trim() : '',
      logoURL: data.logoURL ?? null,
      leaderUid: data.leaderUid ?? '',
      leaderPlayerId,
      leaderName,
      roster: [],
      rosterUids: [],
      verificationStatus: 'not_verified' as VerificationStatus,
      createdAt: now,
      updatedAt: now,
    });
    return { success: true, teamId: ref.id };
  }

  if (!data.teamId) throw new HttpsError('invalid-argument', 'teamId is required.');
  const updates: Record<string, unknown> = {
    name: cleanName,
    town: cleanTown,
    description: typeof data.description === 'string' ? data.description.trim() : '',
    ...(data.logoURL !== undefined ? { logoURL: data.logoURL } : {}),
    updatedAt: now,
  };
  if (data.leaderUid) {
    updates.leaderUid = data.leaderUid;
    updates.leaderName = leaderName;
    updates.leaderPlayerId = leaderPlayerId;
  }

  await db.collection('teams').doc(data.teamId).update(updates);
  return { success: true, teamId: data.teamId };
});

export const adminVerifyTeam = onCall(async (request) => {
  const actorUid = assertAdmin(request.auth);
  const { teamId, status, reason } = (request.data ?? {}) as {
    teamId?: string;
    status?: VerificationStatus;
    reason?: string;
  };

  if (
    !teamId ||
    (status !== 'verified' &&
      status !== 'rejected' &&
      status !== 'resubmission_required' &&
      status !== 'not_verified')
  ) {
    throw new HttpsError('invalid-argument', 'Valid teamId and status are required.');
  }

  const teamRef = db.collection('teams').doc(teamId);
  const teamSnap = await teamRef.get();
  if (!teamSnap.exists) throw new HttpsError('not-found', 'Team not found.');
  const teamData = teamSnap.data()!;

  const nextTeamStatus =
    status === 'verified'
      ? 'Verified'
      : status === 'rejected'
        ? 'Rejected'
        : isPaymentApproved(teamData.paymentStatus)
          ? 'Active'
          : 'Payment Pending';

  await teamRef.update({
    verificationStatus: status,
    teamStatus: nextTeamStatus,
    verificationNote: typeof reason === 'string' ? reason.trim() : '',
    verifiedBy: actorUid,
    updatedAt: admin.firestore.FieldValue.serverTimestamp(),
  });

  if (teamData.leaderUid) {
    await db.collection('notifications').add({
      uid: teamData.leaderUid,
      title: `Team Verification: ${status.replace('_', ' ')}`,
      message:
        status === 'verified'
          ? `Team ${teamData.name} is now Verified and eligible for tournament registration.`
          : `Team ${teamData.name} status updated to ${status.replace('_', ' ')}${reason ? `: ${reason}` : '.'}`,
      accent: status === 'verified' ? 'emerald' : 'blue',
      read: false,
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
    });
  }

  await writeAuditLog({
    actorUid,
    actorEmail: request.auth?.token.email,
    action: `ADMIN_TEAM_${status.toUpperCase()}`,
    targetId: teamId,
    details: { reason: reason ?? '', teamName: teamData.name ?? '' },
  });

  return { success: true, status, teamStatus: nextTeamStatus };
});

export const manageTeamRoster = onCall(async (request) => {
  const actorUid = assertAdmin(request.auth);
  const { teamId, playerId, action } = (request.data ?? {}) as {
    teamId?: string;
    playerId?: string;
    action?: 'add' | 'remove';
  };

  if (!teamId || !playerId || (action !== 'add' && action !== 'remove')) {
    throw new HttpsError('invalid-argument', 'teamId, playerId, and action are required.');
  }

  const teamRef = db.collection('teams').doc(teamId);
  const playerRef = db.collection('publicPlayers').doc(playerId);

  await db.runTransaction(async (tx) => {
    const [teamSnap, playerSnap] = await Promise.all([tx.get(teamRef), tx.get(playerRef)]);
    if (!teamSnap.exists) throw new HttpsError('not-found', 'Team not found.');
    if (!playerSnap.exists) throw new HttpsError('not-found', 'Player profile not found.');

    const teamData = teamSnap.data()!;
    const pData = playerSnap.data()!;
    const roster = Array.isArray(teamData.roster) ? [...teamData.roster] : [];
    const rosterUids = Array.isArray(teamData.rosterUids) ? [...teamData.rosterUids] : [];
    const now = admin.firestore.FieldValue.serverTimestamp();

    if (action === 'add') {
      if (pData.verificationStatus !== 'verified') {
        throw new HttpsError('failed-precondition', 'Player verification is required before joining a team.');
      }
      if (pData.teamId && pData.teamId !== teamId) {
        throw new HttpsError(
          'already-exists',
          `${pData.displayName} is already assigned to another active team (${pData.teamName ?? pData.teamId}).`
        );
      }
      if (!rosterUids.includes(pData.uid)) {
        roster.push({
          uid: pData.uid,
          playerId: pData.playerId,
          displayName: pData.displayName,
          photoURL: pData.photoURL ?? null,
          hometown: pData.hometown ?? '',
          cricketRoles: pData.cricketRoles ?? [],
          isAdminCreated: Boolean(pData.isAdminCreated),
          verificationStatus: pData.verificationStatus ?? 'not_verified',
          joinedAt: new Date().toISOString(),
        });
        rosterUids.push(pData.uid);
      }
      tx.update(playerRef, { teamId, teamName: teamData.name, updatedAt: now });
      tx.update(teamRef, { roster, rosterUids, updatedAt: now });
    } else {
      const nextRoster = roster.filter((m: { playerId: string }) => m.playerId !== playerId);
      const nextUids = rosterUids.filter((id: string) => id !== pData.uid);
      tx.update(teamRef, { roster: nextRoster, rosterUids: nextUids, updatedAt: now });
      tx.update(playerRef, { teamId: null, teamName: null, updatedAt: now });
    }
  });

  await writeAuditLog({
    actorUid,
    actorEmail: request.auth?.token.email,
    action: `ADMIN_ROSTER_${action.toUpperCase()}`,
    targetId: `${teamId}:${playerId}`,
    details: { teamId, playerId },
  });

  return { success: true };
});

export const leaderUpdateTeam = onCall(async (request) => {
  const actorUid = assertTeamLeader(request.auth);
  const callerIsAdmin = isCallerAdmin(request.auth!.token);
  const { teamId, name, town, gameCategory, description, logoURL, submitForVerification } =
    (request.data ?? {}) as {
      teamId?: string;
      name?: string;
      town?: string;
      gameCategory?: string;
      description?: string;
      logoURL?: string | null;
      submitForVerification?: boolean;
    };

  if (!teamId) throw new HttpsError('invalid-argument', 'teamId is required.');
  const teamRef = db.collection('teams').doc(teamId);
  const teamSnap = await teamRef.get();
  if (!teamSnap.exists) throw new HttpsError('not-found', 'Team not found.');

  const tData = teamSnap.data()!;
  if (!callerIsAdmin && tData.leaderUid !== actorUid) {
    throw new HttpsError('permission-denied', 'You can only edit your assigned team.');
  }

  const nextName = typeof name === 'string' && name.trim().length >= 2 ? name.trim() : tData.name;
  const nextTown = typeof town === 'string' && town.trim().length >= 2 ? town.trim() : tData.town;
  const nextGame =
    typeof gameCategory === 'string' && gameCategory.trim().length >= 2
      ? gameCategory.trim()
      : tData.gameCategory || 'Cricket';
  const nextDesc = typeof description === 'string' ? description.trim() : tData.description || '';
  const nextLogo = logoURL !== undefined ? logoURL : tData.logoURL;

  const coreChanged =
    nextName !== tData.name || nextTown !== tData.town || nextGame !== (tData.gameCategory || 'Cricket');

  const updates: Record<string, unknown> = {
    name: nextName,
    town: nextTown,
    gameCategory: nextGame,
    description: nextDesc,
    logoURL: nextLogo ?? null,
    updatedAt: admin.firestore.FieldValue.serverTimestamp(),
  };

  if (submitForVerification) {
    if (!isPaymentApproved(tData.paymentStatus)) {
      throw new HttpsError(
        'failed-precondition',
        'Team creation fee payment must be verified before submitting for team verification.'
      );
    }
    if (!nextName || !nextTown || !nextLogo) {
      throw new HttpsError(
        'failed-precondition',
        'Complete team name, city/location, and team logo are required before verification.'
      );
    }
    const roster = Array.isArray(tData.roster) ? tData.roster : [];
    if (roster.length < 2) {
      throw new HttpsError(
        'failed-precondition',
        'At least 2 verified players (including accepted invitations) are required before verification.'
      );
    }
    const unverified = roster.find(
      (m: { verificationStatus?: string }) => m.verificationStatus !== 'verified'
    );
    if (unverified) {
      throw new HttpsError(
        'failed-precondition',
        `All roster members must be verified players before team verification (${unverified.displayName ?? ''}).`
      );
    }
    updates.verificationStatus = 'pending';
    updates.teamStatus = 'Verification Pending';
  } else if (coreChanged && tData.verificationStatus === 'verified') {
    updates.verificationStatus = 'not_verified';
    updates.teamStatus = isPaymentApproved(tData.paymentStatus) ? 'Active' : 'Payment Pending';
    updates.verificationNote = 'Core team details changed; re-verification required.';
  }

  await teamRef.update(updates);
  return { success: true };
});

export const submitPlayerVerification = onCall(async (request) => {
  if (!request.auth) throw new HttpsError('unauthenticated', 'Authentication is required.');
  const uid = request.auth.uid;

  const userRef = db.collection('users').doc(uid);
  const userSnap = await userRef.get();
  if (!userSnap.exists) throw new HttpsError('not-found', 'User profile not found.');

  const uData = userSnap.data()!;
  if (uData.verificationStatus === 'verified') {
    throw new HttpsError('failed-precondition', 'Your profile is already verified.');
  }

  const now = admin.firestore.FieldValue.serverTimestamp();
  await userRef.update({ verificationStatus: 'pending', updatedAt: now });
  if (uData.playerId) {
    await db.collection('publicPlayers').doc(uData.playerId).set(
      { verificationStatus: 'pending', updatedAt: now },
      { merge: true }
    );
  }

  return { success: true, status: 'pending' };
});

// ============================================================================
// PRO ADMIN TOURNAMENT MANAGEMENT & REGISTRATION FUNCTIONS
// ============================================================================

export const proAdminUpsertTournament = onCall(async (request) => {
  const actorUid = assertProAdmin(request.auth);
  const data = (request.data ?? {}) as {
    tournamentId?: string;
    tournamentName?: string;
    description?: string;
    bannerUrl?: string | null;
    location?: string;
    gameCategory?: string;
    format?: TournamentFormat;
    registrationFeeInr?: number;
    paymentQrUrl?: string | null;
    paymentInstructions?: string;
    paymentDeadlineAt?: string;
    maxTeams?: number;
    minPlayers?: number;
    maxPlayers?: number;
    registrationOpenAt?: string;
    registrationCloseAt?: string;
    teamVerificationDeadline?: string;
    finalRosterDeadline?: string;
    rosterLockAt?: string;
    tournamentStartDate?: string;
    tournamentEndDate?: string;
    requireVerifiedTeam?: boolean;
    requireVerifiedPlayers?: boolean;
    eligibilityNotes?: string;
    termsText?: string;
    termsVersion?: string;
    status?: TournamentStatus;
    isPublished?: boolean;
  };

  const name = typeof data.tournamentName === 'string' ? data.tournamentName.trim() : '';
  const location = typeof data.location === 'string' ? data.location.trim() : '';
  if (name.length < 3 || location.length < 2) {
    throw new HttpsError('invalid-argument', 'Tournament name and location are required.');
  }

  const format: TournamentFormat =
    data.format === 'League' || data.format === 'Friendly' ? data.format : 'Knockout';

  const maxTeams = Number(data.maxTeams ?? 16);
  const minPlayers = Number(data.minPlayers ?? 11);
  const maxPlayers = Number(data.maxPlayers ?? 15);
  if (maxTeams < 2 || minPlayers < 5 || maxPlayers < minPlayers) {
    throw new HttpsError('invalid-argument', 'Invalid team or player squad limits.');
  }

  const regOpenMs = Date.parse(data.registrationOpenAt ?? '');
  const regCloseMs = Date.parse(data.registrationCloseAt ?? '');
  const teamVerMs = Date.parse(data.teamVerificationDeadline ?? '');
  const finalRosterMs = Date.parse(data.finalRosterDeadline ?? '');
  const rosterLockMs = Date.parse(data.rosterLockAt ?? '');
  const startMs = Date.parse(data.tournamentStartDate ?? '');
  const endMs = Date.parse(data.tournamentEndDate ?? '');

  if (
    [regOpenMs, regCloseMs, teamVerMs, finalRosterMs, rosterLockMs, startMs, endMs].some(
      Number.isNaN
    )
  ) {
    throw new HttpsError('invalid-argument', 'All tournament dates and deadlines are required.');
  }

  if (regOpenMs >= regCloseMs || startMs > endMs) {
    throw new HttpsError(
      'invalid-argument',
      'Registration closing must be after opening, and end date after start date.'
    );
  }

  const now = admin.firestore.FieldValue.serverTimestamp();
  const payload = {
    tournamentName: name,
    description: typeof data.description === 'string' ? data.description.trim() : '',
    bannerUrl: data.bannerUrl ?? null,
    location,
    gameCategory:
      typeof data.gameCategory === 'string' && data.gameCategory.trim()
        ? data.gameCategory.trim()
        : 'Cricket',
    format,
    registrationFeeInr: Math.max(0, Number(data.registrationFeeInr ?? 0)),
    paymentQrUrl: data.paymentQrUrl ?? null,
    paymentInstructions:
      typeof data.paymentInstructions === 'string' ? data.paymentInstructions.trim() : '',
    paymentDeadlineAt:
      typeof data.paymentDeadlineAt === 'string' ? data.paymentDeadlineAt : '',
    maxTeams,
    minPlayers,
    maxPlayers,
    registrationOpenAt: new Date(regOpenMs).toISOString(),
    registrationCloseAt: new Date(regCloseMs).toISOString(),
    teamVerificationDeadline: new Date(teamVerMs).toISOString(),
    finalRosterDeadline: new Date(finalRosterMs).toISOString(),
    rosterLockAt: new Date(rosterLockMs).toISOString(),
    tournamentStartDate: new Date(startMs).toISOString(),
    tournamentEndDate: new Date(endMs).toISOString(),
    requireVerifiedTeam: Boolean(data.requireVerifiedTeam),
    requireVerifiedPlayers: Boolean(data.requireVerifiedPlayers),
    eligibilityNotes:
      typeof data.eligibilityNotes === 'string' ? data.eligibilityNotes.trim() : '',
    termsText: typeof data.termsText === 'string' ? data.termsText.trim() : '',
    termsVersion:
      typeof data.termsVersion === 'string' && data.termsVersion.trim()
        ? data.termsVersion.trim()
        : 'v1',
    status: (data.status ?? 'Draft') as TournamentStatus,
    isPublished: Boolean(data.isPublished),
    updatedAt: now,
  };

  if (data.tournamentId) {
    const ref = db.collection('tournaments').doc(data.tournamentId);
    if (!(await ref.get()).exists) {
      throw new HttpsError('not-found', 'Tournament not found.');
    }
    await ref.update(payload);
    await writeAuditLog({
      actorUid,
      actorEmail: request.auth?.token.email,
      action: 'PRO_ADMIN_UPDATED_TOURNAMENT',
      targetId: data.tournamentId,
      details: { tournamentName: name, status: payload.status },
    });
    return { success: true, tournamentId: data.tournamentId };
  }

  const tournamentId = generateId('TRN');
  await db.collection('tournaments').doc(tournamentId).set({
    tournamentId,
    ...payload,
    registeredTeamsCount: 0,
    registeredPlayerUids: [],
    registrationLocked: false,
    rosterLocked: false,
    createdBy: actorUid,
    createdAt: now,
  });

  await writeAuditLog({
    actorUid,
    actorEmail: request.auth?.token.email,
    action: 'PRO_ADMIN_CREATED_TOURNAMENT',
    targetId: tournamentId,
    details: { tournamentName: name, format },
  });

  return { success: true, tournamentId };
});

export const proAdminSetTournamentState = onCall(async (request) => {
  const actorUid = assertProAdmin(request.auth);
  const {
    tournamentId,
    status,
    isPublished,
    registrationLocked,
    rosterLocked,
    newCloseAt,
    exceptionReason,
  } = (request.data ?? {}) as {
    tournamentId?: string;
    status?: TournamentStatus;
    isPublished?: boolean;
    registrationLocked?: boolean;
    rosterLocked?: boolean;
    newCloseAt?: string;
    exceptionReason?: string;
  };

  if (!tournamentId) throw new HttpsError('invalid-argument', 'tournamentId is required.');
  const ref = db.collection('tournaments').doc(tournamentId);
  const tSnap = await ref.get();
  if (!tSnap.exists) throw new HttpsError('not-found', 'Tournament not found.');
  const tData = tSnap.data()!;

  const updates: Record<string, unknown> = {
    updatedAt: admin.firestore.FieldValue.serverTimestamp(),
  };
  if (status !== undefined) updates.status = status;
  if (typeof isPublished === 'boolean') updates.isPublished = isPublished;
  if (typeof registrationLocked === 'boolean') updates.registrationLocked = registrationLocked;
  if (typeof rosterLocked === 'boolean') updates.rosterLocked = rosterLocked;
  if (newCloseAt) {
    const ms = Date.parse(newCloseAt);
    if (Number.isNaN(ms) || ms <= Date.now()) {
      throw new HttpsError('invalid-argument', 'New registration deadline must be in the future.');
    }
    updates.registrationCloseAt = new Date(ms).toISOString();
  }

  await ref.update(updates);

  if (status === 'Cancelled' || isPublished === false) {
    const appsSnap = await db
      .collection('tournamentApplications')
      .where('tournamentId', '==', tournamentId)
      .where('status', 'in', [
        'Submitted',
        'Payment Pending',
        'Payment Under Review',
        'Payment Verified',
        'Roster Under Review',
        'Under Review',
        'Approved',
      ])
      .get();
    await Promise.allSettled(
      appsSnap.docs.map((appDoc) =>
        db.collection('notifications').add({
          uid: appDoc.data().leaderUid,
          title:
            status === 'Cancelled' ? 'Tournament Cancelled' : 'Tournament Unpublished',
          message:
            status === 'Cancelled'
              ? `${tData.tournamentName} has been cancelled by Pro Admin.`
              : `${tData.tournamentName} has been unpublished by Pro Admin.`,
          accent: 'blue',
          link: `/tournaments/${tournamentId}`,
          read: false,
          createdAt: admin.firestore.FieldValue.serverTimestamp(),
        })
      )
    );
  }
  await writeAuditLog({
    actorUid,
    actorEmail: request.auth?.token.email,
    action: 'PRO_ADMIN_TOURNAMENT_STATE_CHANGED',
    targetId: tournamentId,
    details: { ...updates, exceptionReason: exceptionReason ?? null },
  });

  return { success: true };
});

/**
 * Team Leader applies their assigned team to a tournament.
 * Enforces server-side deadlines, eligibility, one-player-one-team-per-tournament,
 * and prevents duplicate active applications inside a Firestore transaction.
 */
export const applyTeamToTournament = onCall(async (request) => {
  const actorUid = assertTeamLeader(request.auth);
  const {
    tournamentId,
    teamId,
    rosterPlayerIds,
    captainPlayerId,
    viceCaptainPlayerId,
    acceptedTerms,
    acceptedTermsVersion,
    transactionId,
    payerName,
    screenshotStoragePath,
    screenshotDataUrl,
    paymentConfirmed,
  } = (request.data ?? {}) as {
    tournamentId?: string;
    teamId?: string;
    rosterPlayerIds?: string[];
    captainPlayerId?: string;
    viceCaptainPlayerId?: string;
    acceptedTerms?: boolean;
    acceptedTermsVersion?: string;
    transactionId?: string;
    payerName?: string;
    screenshotStoragePath?: string | null;
    screenshotDataUrl?: string | null;
    paymentConfirmed?: boolean;
  };

  if (!tournamentId || !teamId) {
    throw new HttpsError('invalid-argument', 'tournamentId and teamId are required.');
  }
  if (!acceptedTerms) {
    throw new HttpsError(
      'invalid-argument',
      'You must accept all tournament terms and conditions before submitting.'
    );
  }

  const appDocId = `${tournamentId}_${teamId}`;
  const tournamentRef = db.collection('tournaments').doc(tournamentId);
  const teamRef = db.collection('teams').doc(teamId);
  const actorUserRef = db.collection('users').doc(actorUid);
  const appRef = db.collection('tournamentApplications').doc(appDocId);
  const payRef = db.collection('tournamentPayments').doc(appDocId);
  const cleanTxId = typeof transactionId === 'string' ? normalizeTransactionId(transactionId) : '';
  const usedTxRef = cleanTxId ? db.collection('usedTransactionIds').doc(cleanTxId) : null;

  const result = await db.runTransaction(async (tx) => {
    const reads: Promise<FirebaseFirestore.DocumentSnapshot>[] = [
      tx.get(tournamentRef),
      tx.get(teamRef),
      tx.get(actorUserRef),
      tx.get(appRef),
      tx.get(payRef),
    ];
    if (usedTxRef) reads.push(tx.get(usedTxRef));

    const [tSnap, teamSnap, actorSnap, existingAppSnap, existingPaySnap, usedTxSnap] =
      await Promise.all(reads);

    const activeAppsSnap = await tx.get(
      db.collection('tournamentApplications').where('tournamentId', '==', tournamentId)
    );

    if (!tSnap.exists) throw new HttpsError('not-found', 'Tournament not found.');
    if (!teamSnap.exists) throw new HttpsError('not-found', 'Team not found.');

    const t = tSnap.data()!;
    const team = teamSnap.data()!;
    const actorData = actorSnap.exists ? actorSnap.data()! : null;

    if (
      actorData &&
      actorData.role !== 'team_leader' &&
      actorData.role !== 'pro_admin' &&
      actorData.role !== 'admin' &&
      !isCallerAdmin(request.auth!.token)
    ) {
      throw new HttpsError(
        'permission-denied',
        'Only approved Team Leaders can submit tournament applications.'
      );
    }

    if (team.leaderUid !== actorUid && !isCallerAdmin(request.auth!.token)) {
      throw new HttpsError('permission-denied', 'You can only apply with your owned team.');
    }

    if (existingAppSnap.exists && ACTIVE_APP_STATUSES.has(String(existingAppSnap.data()!.status))) {
      throw new HttpsError(
        'already-exists',
        'Your team already has an active application for this tournament.'
      );
    }

    const nowMs = Date.now();
    const openMs = Date.parse(t.registrationOpenAt);
    const closeMs = Date.parse(t.registrationCloseAt);
    const lockMs = Date.parse(t.rosterLockAt);

    if (
      !t.isPublished ||
      t.status === 'Draft' ||
      t.status === 'Cancelled' ||
      t.status === 'Completed'
    ) {
      throw new HttpsError('failed-precondition', 'This tournament is not open for applications.');
    }
    if (nowMs < openMs) {
      throw new HttpsError('failed-precondition', 'Registration has not opened yet.');
    }
    if (nowMs > closeMs || t.registrationLocked === true || t.status === 'Registration Closed') {
      if (!t.registrationLocked) {
        tx.update(tournamentRef, {
          registrationLocked: true,
          status: 'Registration Closed',
          updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        });
      }
      throw new HttpsError('failed-precondition', 'Tournament registration deadline has passed.');
    }
    if (nowMs > lockMs || t.rosterLocked === true) {
      throw new HttpsError('failed-precondition', 'Tournament roster deadline is locked.');
    }
    if (t.registeredTeamsCount >= t.maxTeams) {
      throw new HttpsError('failed-precondition', 'Maximum team capacity has been reached.');
    }
    if (team.teamStatus === 'Suspended' || (team.teamStatus !== 'Active' && team.teamStatus !== 'Verified')) {
      throw new HttpsError(
        'failed-precondition',
        'Your team must be Active/Verified before applying to tournaments.'
      );
    }
    if (!isPaymentApproved(team.paymentStatus)) {
      throw new HttpsError(
        'failed-precondition',
        'Team creation payment must be approved by Admin before applying for a tournament.'
      );
    }
    if (
      t.gameCategory &&
      team.gameCategory &&
      String(t.gameCategory).toLowerCase() !== String(team.gameCategory).toLowerCase()
    ) {
      throw new HttpsError(
        'failed-precondition',
        `Team category (${team.gameCategory}) does not match tournament category (${t.gameCategory}).`
      );
    }
    if (t.requireVerifiedTeam && team.verificationStatus !== 'verified') {
      throw new HttpsError(
        'failed-precondition',
        'This tournament requires your team to be Community Verified first.'
      );
    }

    const fullRoster = Array.isArray(team.roster) ? team.roster : [];
    const requestedIds = Array.isArray(rosterPlayerIds) ? rosterPlayerIds : [];
    const uniqueRequestedIds = Array.from(new Set(requestedIds.filter(Boolean)));
    if (uniqueRequestedIds.length !== requestedIds.length) {
      throw new HttpsError('invalid-argument', 'Duplicate player IDs are not allowed in squad selection.');
    }

    const selectedRoster =
      uniqueRequestedIds.length > 0
        ? fullRoster.filter((m: { playerId: string }) => uniqueRequestedIds.includes(m.playerId))
        : fullRoster;

    if (selectedRoster.length !== uniqueRequestedIds.length && uniqueRequestedIds.length > 0) {
      throw new HttpsError(
        'invalid-argument',
        'All selected players must belong to this team’s verified roster.'
      );
    }

    if (selectedRoster.length < t.minPlayers) {
      throw new HttpsError(
        'failed-precondition',
        `Selected roster has ${selectedRoster.length} players; minimum required is ${t.minPlayers}.`
      );
    }
    if (selectedRoster.length > t.maxPlayers) {
      throw new HttpsError(
        'failed-precondition',
        `Selected roster has ${selectedRoster.length} players; maximum allowed is ${t.maxPlayers}.`
      );
    }

    if (t.requireVerifiedPlayers) {
      const unverified = selectedRoster.find(
        (m: { verificationStatus?: string }) => m.verificationStatus !== 'verified'
      );
      if (unverified) {
        throw new HttpsError(
          'failed-precondition',
          `All selected players must be verified. Unverified player: ${unverified.displayName}.`
        );
      }
    }

    const selectedUids = selectedRoster.map((m: { uid: string }) => m.uid);
    if (new Set(selectedUids).size !== selectedUids.length) {
      throw new HttpsError('invalid-argument', 'Duplicate player accounts detected in squad.');
    }

    const captainMember = captainPlayerId
      ? selectedRoster.find((m: { playerId: string }) => m.playerId === captainPlayerId)
      : selectedRoster.find((m: { uid: string }) => m.uid === team.leaderUid) ?? selectedRoster[0];
    if (!captainMember) {
      throw new HttpsError('invalid-argument', 'Selected Captain must be part of the squad.');
    }
    const viceCaptainMember = viceCaptainPlayerId
      ? selectedRoster.find((m: { playerId: string }) => m.playerId === viceCaptainPlayerId)
      : null;
    if (viceCaptainPlayerId && !viceCaptainMember) {
      throw new HttpsError('invalid-argument', 'Selected Vice-Captain must be part of the squad.');
    }
    if (viceCaptainMember && viceCaptainMember.playerId === captainMember.playerId) {
      throw new HttpsError('invalid-argument', 'Captain and Vice-Captain must be different players.');
    }

    const conflictNames: string[] = [];
    for (const otherAppDoc of activeAppsSnap.docs) {
      const otherData = otherAppDoc.data();
      if (!ACTIVE_APP_STATUSES.has(String(otherData.status))) continue;
      if (otherData.teamId === teamId) {
        throw new HttpsError(
          'already-exists',
          'Your team already has an active application for this tournament.'
        );
      }
      const otherUids = Array.isArray(otherData.rosterUids)
        ? (otherData.rosterUids as string[])
        : [];
      for (const m of selectedRoster as Array<{ uid: string; displayName: string }>) {
        if (otherUids.includes(m.uid) && !conflictNames.includes(m.displayName)) {
          conflictNames.push(m.displayName);
        }
      }
    }

    if (conflictNames.length > 0) {
      throw new HttpsError(
        'already-exists',
        `One player — one team per tournament violation. Already registered with another team: ${conflictNames.join(', ')}.`
      );
    }

    const feeInr = Math.max(0, Number(t.registrationFeeInr ?? 0));
    const existingPay = existingPaySnap.exists ? existingPaySnap.data()! : null;
    let tourPaymentStatus: ManualPaymentStatus = feeInr > 0 ? 'not_paid' : 'approved';
    let tourPaymentId = feeInr > 0 ? appDocId : '';
    let finalTxId = existingPay?.transactionId ?? '';
    let finalPayerName = existingPay?.payerName ?? '';
    let appStatus: ApplicationStatus = 'Submitted';

    const nowServer = admin.firestore.FieldValue.serverTimestamp();
    const submittedIso = new Date().toISOString();

    if (feeInr > 0) {
      if (existingPay && isPaymentApproved(existingPay.status)) {
        tourPaymentStatus = 'approved';
        appStatus = 'Payment Verified';
      } else if (cleanTxId && (screenshotStoragePath || screenshotDataUrl) && paymentConfirmed) {
        if (!t.paymentQrUrl) {
          throw new HttpsError(
            'failed-precondition',
            'Tournament organizer has not uploaded a payment QR code yet.'
          );
        }
        if (t.paymentDeadlineAt && nowMs > Date.parse(String(t.paymentDeadlineAt))) {
          throw new HttpsError('failed-precondition', 'Tournament payment deadline has passed.');
        }
        if (cleanTxId.length < 6) {
          throw new HttpsError(
            'invalid-argument',
            'A valid UPI Transaction ID / UTR (min 6 chars) is required.'
          );
        }
        if (usedTxSnap && usedTxSnap.exists) {
          const usedData = usedTxSnap.data()!;
          if (usedData.paymentId && usedData.paymentId !== appDocId) {
            throw new HttpsError(
              'already-exists',
              'This UPI Transaction ID / UTR has already been submitted.'
            );
          }
        }
        tx.set(usedTxRef!, {
          transactionId: cleanTxId,
          scope: 'tournament',
          paymentId: appDocId,
          tournamentId,
          teamId,
          submittedByUid: actorUid,
          createdAt: nowServer,
        });
        tx.set(
          payRef,
          {
            paymentId: appDocId,
            tournamentId,
            tournamentName: t.tournamentName ?? '',
            teamId,
            teamName: team.name ?? '',
            leaderUid: actorUid,
            leaderName: team.leaderName ?? '',
            amount: feeInr,
            currency: 'INR',
            transactionId: cleanTxId,
            payerName: typeof payerName === 'string' ? payerName.trim() : '',
            screenshotStoragePath: screenshotStoragePath ?? null,
            screenshotDataUrl: screenshotDataUrl ?? null,
            status: 'submitted' as ManualPaymentStatus,
            rejectionReason: '',
            submittedAt: submittedIso,
            updatedAt: nowServer,
          },
          { merge: true }
        );
        tourPaymentStatus = 'submitted';
        finalTxId = cleanTxId;
        finalPayerName = typeof payerName === 'string' ? payerName.trim() : '';
        appStatus = 'Payment Under Review';
      } else if (
        existingPay &&
        (existingPay.status === 'submitted' || existingPay.status === 'under_review')
      ) {
        tourPaymentStatus = existingPay.status;
        appStatus = 'Payment Under Review';
      } else {
        throw new HttpsError(
          'failed-precondition',
          'Please scan the tournament UPI QR code, enter your UTR number, and upload your payment screenshot.'
        );
      }
    }

    const acceptedTermsAt = new Date().toISOString();
    tx.set(appRef, {
      applicationId: appDocId,
      tournamentId,
      tournamentName: t.tournamentName,
      teamId,
      teamName: team.name,
      teamTown: team.town,
      teamLogoURL: team.logoURL ?? null,
      teamVerificationStatus: team.verificationStatus ?? 'not_verified',
      leaderUid: actorUid,
      leaderName: team.leaderName ?? '',
      leaderPlayerId: team.leaderPlayerId ?? '',
      roster: selectedRoster,
      rosterUids: selectedUids,
      captainPlayerId: captainMember.playerId,
      captainName: captainMember.displayName,
      ...(viceCaptainMember
        ? {
            viceCaptainPlayerId: viceCaptainMember.playerId,
            viceCaptainName: viceCaptainMember.displayName,
          }
        : {}),
      acceptedTerms: true,
      acceptedTermsVersion: acceptedTermsVersion || t.termsVersion || 'v1',
      acceptedTermsAt,
      eligibilityPassed: true,
      paymentStatus: tourPaymentStatus,
      ...(tourPaymentId ? { paymentId: tourPaymentId } : {}),
      ...(finalTxId ? { transactionId: finalTxId } : {}),
      ...(feeInr > 0 ? { amount: feeInr } : { amount: 0 }),
      ...(finalPayerName ? { payerName: finalPayerName } : {}),
      rosterLocked: false,
      status: appStatus,
      rejectionReason: '',
      submittedAt: nowServer,
      updatedAt: nowServer,
    });

    return { applicationId: appDocId, tournamentName: String(t.tournamentName), teamName: String(team.name), appStatus };
  });

  await db.collection('notifications').add({
    uid: actorUid,
    title: 'Tournament Application Submitted',
    message: `${result.teamName}'s application for ${result.tournamentName} has been submitted (${result.appStatus}).`,
    accent: 'emerald',
    link: `/tournaments/${tournamentId}`,
    read: false,
    createdAt: admin.firestore.FieldValue.serverTimestamp(),
  });

  await writeAuditLog({
    actorUid,
    actorEmail: request.auth?.token.email,
    action: 'TOURNAMENT_APPLICATION_SUBMITTED',
    targetId: result.applicationId,
    details: { tournamentId, teamId, status: result.appStatus },
  });

  return { success: true, applicationId: result.applicationId, status: result.appStatus };
});

/**
 * Pro Admin reviews, approves, rejects, or disqualifies a tournament application.
 */
export const proAdminReviewApplication = onCall(async (request) => {
  const actorUid = assertProAdmin(request.auth);
  const { applicationId, decision, reason, exceptionReason } = (request.data ?? {}) as {
    applicationId?: string;
    decision?:
      | 'Under Review'
      | 'Roster Under Review'
      | 'Approved'
      | 'Rejected'
      | 'Resubmission Required'
      | 'Disqualified';
    reason?: string;
    exceptionReason?: string;
  };

  if (
    !applicationId ||
    (decision !== 'Under Review' &&
      decision !== 'Roster Under Review' &&
      decision !== 'Approved' &&
      decision !== 'Rejected' &&
      decision !== 'Resubmission Required' &&
      decision !== 'Disqualified')
  ) {
    throw new HttpsError('invalid-argument', 'Valid applicationId and decision are required.');
  }

  const cleanReason = typeof reason === 'string' ? reason.trim() : '';
  if (
    (decision === 'Rejected' ||
      decision === 'Resubmission Required' ||
      decision === 'Disqualified') &&
    cleanReason.length < 5
  ) {
    throw new HttpsError(
      'invalid-argument',
      'A reason (at least 5 characters) is required when rejecting, requesting resubmission, or disqualifying.'
    );
  }

  const appRef = db.collection('tournamentApplications').doc(applicationId);

  const info = await db.runTransaction(async (tx) => {
    const appSnap = await tx.get(appRef);
    if (!appSnap.exists) throw new HttpsError('not-found', 'Application not found.');
    const appData = appSnap.data()!;
    const prevStatus = appData.status as ApplicationStatus;

    const tRef = db.collection('tournaments').doc(appData.tournamentId);
    const payRef = db
      .collection('tournamentPayments')
      .doc(String(appData.paymentId || `${appData.tournamentId}_${appData.teamId}`));
    const [tSnap, paySnap] = await Promise.all([tx.get(tRef), tx.get(payRef)]);
    if (!tSnap.exists) throw new HttpsError('not-found', 'Tournament not found.');
    const tData = tSnap.data()!;

    const existingPlayerUids = Array.isArray(tData.registeredPlayerUids)
      ? (tData.registeredPlayerUids as string[])
      : [];
    const appUids = Array.isArray(appData.rosterUids) ? (appData.rosterUids as string[]) : [];

    let registrationReferenceId = appData.registrationReferenceId as string | undefined;

    if (decision === 'Approved' && prevStatus !== 'Approved') {
      const feeInr = Math.max(0, Number(tData.registrationFeeInr ?? 0));
      const paymentApproved =
        feeInr === 0 ||
        isPaymentApproved(appData.paymentStatus) ||
        (paySnap.exists && isPaymentApproved(paySnap.data()!.status));

      if (!paymentApproved) {
        throw new HttpsError(
          'failed-precondition',
          'Tournament registration payment must be verified and approved before approving this application.'
        );
      }

      if (Date.now() > Date.parse(tData.teamVerificationDeadline) && !exceptionReason?.trim()) {
        throw new HttpsError(
          'failed-precondition',
          'Team verification deadline has passed. Provide an exception reason to override.'
        );
      }
      if (tData.registeredTeamsCount >= tData.maxTeams) {
        throw new HttpsError('failed-precondition', 'Tournament has reached maximum teams.');
      }
      const dupUid = appUids.find((u) => existingPlayerUids.includes(u));
      if (dupUid) {
        throw new HttpsError(
          'already-exists',
          'A player in this roster is already approved for another team in this tournament.'
        );
      }

      registrationReferenceId =
        registrationReferenceId ||
        generateRegistrationReferenceId(appData.tournamentId, appData.teamId);

      tx.update(tRef, {
        registeredTeamsCount: admin.firestore.FieldValue.increment(1),
        registeredPlayerUids: [...existingPlayerUids, ...appUids],
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      });
    } else if (
      (decision === 'Rejected' ||
        decision === 'Disqualified' ||
        decision === 'Resubmission Required') &&
      prevStatus === 'Approved'
    ) {
      const nextUids = existingPlayerUids.filter((u) => !appUids.includes(u));
      tx.update(tRef, {
        registeredTeamsCount: admin.firestore.FieldValue.increment(-1),
        registeredPlayerUids: nextUids,
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      });
    }

    tx.update(appRef, {
      status: decision,
      rosterLocked: decision === 'Approved',
      ...(registrationReferenceId ? { registrationReferenceId } : {}),
      rejectionReason: cleanReason,
      reviewedBy: actorUid,
      reviewedAt: admin.firestore.FieldValue.serverTimestamp(),
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    });

    return { appData, prevStatus, registrationReferenceId };
  });

  const tournamentLink = `/tournaments/${info.appData.tournamentId}`;
  const notifyWrites: Promise<unknown>[] = [];

  if (info.appData.leaderUid) {
    const title =
      decision === 'Approved'
        ? 'Tournament Registration Confirmed'
        : decision === 'Resubmission Required'
          ? 'Tournament Application Resubmission Required'
          : decision === 'Rejected' || decision === 'Disqualified'
            ? `Tournament Application ${decision}`
            : 'Tournament Squad Review Update';
    const message =
      decision === 'Approved'
        ? `${info.appData.teamName} is confirmed for ${info.appData.tournamentName}! Ref: ${info.registrationReferenceId}.`
        : decision === 'Roster Under Review' || decision === 'Under Review'
          ? `Squad review for ${info.appData.teamName} in ${info.appData.tournamentName} is ${decision}.`
          : `${info.appData.teamName} application for ${info.appData.tournamentName}: ${decision}${cleanReason ? ` (${cleanReason})` : ''}.`;

    notifyWrites.push(
      db.collection('notifications').add({
        uid: info.appData.leaderUid,
        title,
        message,
        accent: decision === 'Approved' ? 'emerald' : 'blue',
        link: tournamentLink,
        read: false,
        createdAt: admin.firestore.FieldValue.serverTimestamp(),
      })
    );
  }

  if (decision === 'Approved' && Array.isArray(info.appData.rosterUids)) {
    for (const playerUid of info.appData.rosterUids as string[]) {
      if (!playerUid || playerUid === info.appData.leaderUid) continue;
      notifyWrites.push(
        db.collection('notifications').add({
          uid: playerUid,
          title: 'Squad Confirmed for Tournament',
          message: `You are confirmed on ${info.appData.teamName}'s squad for ${info.appData.tournamentName} (${info.registrationReferenceId}).`,
          accent: 'emerald',
          link: tournamentLink,
          read: false,
          createdAt: admin.firestore.FieldValue.serverTimestamp(),
        })
      );
    }
  }

  await Promise.allSettled(notifyWrites);

  await writeAuditLog({
    actorUid,
    actorEmail: request.auth?.token.email,
    action: `PRO_ADMIN_APPLICATION_${decision.toUpperCase().replace(/\s+/g, '_')}`,
    targetId: applicationId,
    details: {
      tournamentId: info.appData.tournamentId,
      teamId: info.appData.teamId,
      previousStatus: info.prevStatus,
      registrationReferenceId: info.registrationReferenceId ?? null,
      reason: cleanReason,
      exceptionReason: exceptionReason ?? null,
    },
  });

  return {
    success: true,
    status: decision,
    registrationReferenceId: info.registrationReferenceId ?? null,
  };
});

// ============================================================================
// PRIVATE AADHAAR PLAYER VERIFICATION (Data-Minimized, Audit-Logged)
// ============================================================================

type AadhaarStatus =
  | 'not_submitted'
  | 'pending'
  | 'under_review'
  | 'verified'
  | 'rejected'
  | 'resubmission_required';

function assertAadhaarVerifier(
  authContext: { uid: string; token: admin.auth.DecodedIdToken } | undefined
): string {
  if (!authContext) {
    throw new HttpsError('unauthenticated', 'Authentication is required.');
  }
  const perms = Array.isArray(authContext.token.permissions)
    ? (authContext.token.permissions as string[])
    : [];
  const canVerify =
    authContext.token.role === 'admin' ||
    authContext.token.canVerifyAadhaar === true ||
    perms.includes('aadhaar.verify');

  // Pro Admin does NOT automatically get Aadhaar access unless explicitly granted
  if (!canVerify) {
    throw new HttpsError(
      'permission-denied',
      'Only authorized Aadhaar Verification Admins can access these documents.'
    );
  }
  return authContext.uid;
}

async function deletePrivateAadhaarFiles(uid: string, frontPath?: string, backPath?: string) {
  const bucket = admin.storage().bucket();
  const paths = [frontPath, backPath].filter(
    (p): p is string => typeof p === 'string' && p.startsWith(`privateAadhaar/${uid}/`)
  );
  await Promise.allSettled(paths.map((p) => bucket.file(p).delete({ ignoreNotFound: true })));
}

export const submitAadhaarVerification = onCall(async (request) => {
  if (!request.auth) {
    throw new HttpsError('unauthenticated', 'Authentication is required.');
  }

  const uid = request.auth.uid;
  const data = (request.data ?? {}) as {
    aadhaarDigits?: string;
    verificationMode?: 'masked_last4' | 'full';
    frontStoragePath?: string;
    backStoragePath?: string;
    consentAccepted?: boolean;
  };

  if (data.consentAccepted !== true) {
    throw new HttpsError(
      'invalid-argument',
      'You must accept the privacy consent notice before submitting.'
    );
  }

  const mode = data.verificationMode === 'full' ? 'full' : 'masked_last4';
  const digits = String(data.aadhaarDigits ?? '').replace(/\D/g, '');

  if (mode === 'full' && digits.length !== 12) {
    throw new HttpsError('invalid-argument', 'Full Aadhaar requires 12 digits.');
  }
  if (mode === 'masked_last4' && digits.length !== 4 && digits.length !== 12) {
    throw new HttpsError('invalid-argument', 'Provide at least the last 4 digits.');
  }

  const frontPath = typeof data.frontStoragePath === 'string' ? data.frontStoragePath : '';
  const backPath = typeof data.backStoragePath === 'string' ? data.backStoragePath : '';

  if (
    !frontPath.startsWith(`privateAadhaar/${uid}/`) ||
    !backPath.startsWith(`privateAadhaar/${uid}/`)
  ) {
    throw new HttpsError('invalid-argument', 'Invalid private document storage paths.');
  }

  const userSnap = await db.collection('users').doc(uid).get();
  if (!userSnap.exists) {
    throw new HttpsError('not-found', 'User profile not found.');
  }
  const uData = userSnap.data()!;
  const last4 = digits.slice(-4);
  const maskedAadhaar = `XXXX-XXXX-${last4}`;
  const retentionExpiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();

  await db
    .collection('privateAadhaarVerifications')
    .doc(uid)
    .set({
      uid,
      playerId: uData.playerId ?? '',
      displayName: uData.displayName ?? 'Cricket Player',
      verificationMode: mode,
      aadhaarLast4: last4,
      maskedAadhaar,
      // Data minimization: store full digits only when full mode is explicitly used
      aadhaarFull: mode === 'full' ? digits : null,
      frontStoragePath: frontPath,
      backStoragePath: backPath,
      consentAccepted: true,
      consentTimestamp: admin.firestore.FieldValue.serverTimestamp(),
      retentionExpiresAt,
      status: 'pending' as AadhaarStatus,
      privateRejectionReason: '',
      submittedAt: admin.firestore.FieldValue.serverTimestamp(),
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    });

  await db.collection('users').doc(uid).update({
    aadhaarStatus: 'pending' as AadhaarStatus,
    aadhaarLast4: last4,
    aadhaarPrivateNote: '',
    updatedAt: admin.firestore.FieldValue.serverTimestamp(),
  });

  await writeAuditLog({
    actorUid: uid,
    actorEmail: request.auth.token.email,
    action: 'AADHAAR_VERIFICATION_SUBMITTED',
    targetId: uid,
    details: { mode, aadhaarLast4: last4 },
  });

  return { success: true, status: 'pending', aadhaarLast4: last4 };
});

export const listAadhaarVerifications = onCall(async (request) => {
  assertAadhaarVerifier(request.auth);

  const snap = await db
    .collection('privateAadhaarVerifications')
    .orderBy('submittedAt', 'desc')
    .limit(100)
    .get();

  // Never include full Aadhaar numbers or image URLs in the list response
  const items = snap.docs.map((d) => {
    const data = d.data();
    return {
      uid: data.uid,
      playerId: data.playerId,
      displayName: data.displayName,
      maskedAadhaar: data.maskedAadhaar,
      aadhaarLast4: data.aadhaarLast4,
      verificationMode: data.verificationMode,
      status: data.status,
      privateRejectionReason: data.privateRejectionReason ?? '',
      submittedAt: data.submittedAt?.toDate?.()?.toISOString?.() ?? null,
    };
  });

  return { items };
});

export const getAadhaarVerificationDetail = onCall(async (request) => {
  const actorUid = assertAadhaarVerifier(request.auth);
  const { targetUid } = (request.data ?? {}) as { targetUid?: string };

  if (!targetUid) {
    throw new HttpsError('invalid-argument', 'targetUid is required.');
  }

  const snap = await db.collection('privateAadhaarVerifications').doc(targetUid).get();
  if (!snap.exists) {
    throw new HttpsError('not-found', 'Aadhaar submission not found.');
  }

  const data = snap.data()!;
  const bucket = admin.storage().bucket();
  const expires = Date.now() + 5 * 60 * 1000; // 5-minute short-lived signed URL

  let frontSignedUrl: string | null = null;
  let backSignedUrl: string | null = null;

  if (data.frontStoragePath) {
    const [exists] = await bucket.file(data.frontStoragePath).exists();
    if (exists) {
      const [url] = await bucket
        .file(data.frontStoragePath)
        .getSignedUrl({ action: 'read', expires });
      frontSignedUrl = url;
    }
  }

  if (data.backStoragePath) {
    const [exists] = await bucket.file(data.backStoragePath).exists();
    if (exists) {
      const [url] = await bucket
        .file(data.backStoragePath)
        .getSignedUrl({ action: 'read', expires });
      backSignedUrl = url;
    }
  }

  // Audit log every document access
  await writeAuditLog({
    actorUid,
    actorEmail: request.auth?.token.email,
    action: 'AADHAAR_DOCUMENT_ACCESSED',
    targetId: targetUid,
    details: { playerId: data.playerId ?? '' },
  });

  return {
    uid: data.uid,
    playerId: data.playerId,
    displayName: data.displayName,
    verificationMode: data.verificationMode,
    maskedAadhaar: data.maskedAadhaar,
    aadhaarNumber: data.aadhaarFull ?? data.maskedAadhaar,
    status: data.status,
    privateRejectionReason: data.privateRejectionReason ?? '',
    frontSignedUrl,
    backSignedUrl,
  };
});

export const reviewAadhaarVerification = onCall(async (request) => {
  const actorUid = assertAadhaarVerifier(request.auth);
  const { targetUid, decision, privateReason } = (request.data ?? {}) as {
    targetUid?: string;
    decision?: 'under_review' | 'verified' | 'rejected' | 'resubmission_required';
    privateReason?: string;
  };

  if (
    !targetUid ||
    (decision !== 'under_review' &&
      decision !== 'verified' &&
      decision !== 'rejected' &&
      decision !== 'resubmission_required')
  ) {
    throw new HttpsError('invalid-argument', 'Valid targetUid and decision are required.');
  }

  if (targetUid === actorUid) {
    throw new HttpsError('failed-precondition', 'You cannot verify your own Aadhaar.');
  }

  const cleanReason = typeof privateReason === 'string' ? privateReason.trim() : '';
  if ((decision === 'rejected' || decision === 'resubmission_required') && cleanReason.length < 5) {
    throw new HttpsError(
      'invalid-argument',
      'A private rejection/resubmission reason (min 5 characters) is required.'
    );
  }

  const docRef = db.collection('privateAadhaarVerifications').doc(targetUid);
  const snap = await docRef.get();
  if (!snap.exists) {
    throw new HttpsError('not-found', 'Aadhaar verification record not found.');
  }
  const record = snap.data()!;

  const updates: Record<string, unknown> = {
    status: decision,
    privateRejectionReason: cleanReason,
    reviewedBy: actorUid,
    reviewedAt: admin.firestore.FieldValue.serverTimestamp(),
    updatedAt: admin.firestore.FieldValue.serverTimestamp(),
  };

  // Retention policy: purge raw images & full number once verified
  if (decision === 'verified') {
    await deletePrivateAadhaarFiles(
      targetUid,
      record.frontStoragePath,
      record.backStoragePath
    );
    updates.aadhaarFull = null;
    updates.frontStoragePath = null;
    updates.backStoragePath = null;
    updates.documentsPurgedAt = admin.firestore.FieldValue.serverTimestamp();
  }

  await docRef.update(updates);

  await db.collection('users').doc(targetUid).update({
    aadhaarStatus: decision,
    aadhaarPrivateNote: cleanReason,
    updatedAt: admin.firestore.FieldValue.serverTimestamp(),
  });

  if (record.playerId) {
    // Public player profile receives boolean only — never Aadhaar number or images
    await db.collection('publicPlayers').doc(record.playerId).set(
      {
        aadhaarVerified: decision === 'verified',
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      },
      { merge: true }
    );
  }

  await writeAuditLog({
    actorUid,
    actorEmail: request.auth?.token.email,
    action: `AADHAAR_VERIFICATION_${decision.toUpperCase()}`,
    targetId: targetUid,
    details: { aadhaarLast4: record.aadhaarLast4 ?? '' },
  });

  return { success: true, status: decision };
});

export const deleteMyAadhaarDocuments = onCall(async (request) => {
  if (!request.auth) {
    throw new HttpsError('unauthenticated', 'Authentication is required.');
  }
  const uid = request.auth.uid;
  const docRef = db.collection('privateAadhaarVerifications').doc(uid);
  const snap = await docRef.get();

  if (snap.exists) {
    const data = snap.data()!;
    await deletePrivateAadhaarFiles(uid, data.frontStoragePath, data.backStoragePath);
    await docRef.update({
      aadhaarFull: null,
      frontStoragePath: null,
      backStoragePath: null,
      status: data.status === 'verified' ? 'verified' : 'not_submitted',
      documentsPurgedAt: admin.firestore.FieldValue.serverTimestamp(),
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    });
  }

  await db.collection('users').doc(uid).update({
    aadhaarStatus: snap.exists && snap.data()!.status === 'verified' ? 'verified' : 'not_submitted',
    aadhaarPrivateNote: '',
    updatedAt: admin.firestore.FieldValue.serverTimestamp(),
  });

  await writeAuditLog({
    actorUid: uid,
    actorEmail: request.auth.token.email,
    action: 'AADHAAR_DOCUMENTS_DELETED_BY_USER',
    targetId: uid,
    details: {},
  });

  return { success: true };
});

/**
 * Team Leader withdraws a pending/under-review tournament application.
 */
export const withdrawTournamentApplication = onCall(async (request) => {
  const actorUid = assertTeamLeader(request.auth);
  const { applicationId } = (request.data ?? {}) as { applicationId?: string };

  if (!applicationId) {
    throw new HttpsError('invalid-argument', 'applicationId is required.');
  }

  const appRef = db.collection('tournamentApplications').doc(applicationId);
  const appSnap = await appRef.get();
  if (!appSnap.exists) throw new HttpsError('not-found', 'Application not found.');

  const appData = appSnap.data()!;
  if (appData.leaderUid !== actorUid && !isCallerAdmin(request.auth!.token)) {
    throw new HttpsError('permission-denied', 'You can only withdraw your own application.');
  }

  if (
    appData.status !== 'Submitted' &&
    appData.status !== 'Payment Pending' &&
    appData.status !== 'Payment Under Review' &&
    appData.status !== 'Payment Verified' &&
    appData.status !== 'Roster Under Review' &&
    appData.status !== 'Under Review' &&
    appData.status !== 'Resubmission Required'
  ) {
    throw new HttpsError(
      'failed-precondition',
      'Confirmed/Approved or closed applications cannot be withdrawn.'
    );
  }

  await appRef.update({
    status: 'Withdrawn',
    updatedAt: admin.firestore.FieldValue.serverTimestamp(),
  });

  await writeAuditLog({
    actorUid,
    actorEmail: request.auth?.token.email,
    action: 'TOURNAMENT_APPLICATION_WITHDRAWN',
    targetId: applicationId,
    details: { tournamentId: appData.tournamentId, teamId: appData.teamId },
  });

  return { success: true, status: 'Withdrawn' };
});

/**
 * Scheduled 24h retention job: purges expired Aadhaar images & full digits after 30 days.
 */
export const purgeExpiredAadhaarDocuments = onSchedule('every 24 hours', async () => {
  const nowIso = new Date().toISOString();
  const expiredSnap = await db
    .collection('privateAadhaarVerifications')
    .where('retentionExpiresAt', '<=', nowIso)
    .get();

  for (const docSnap of expiredSnap.docs) {
    const data = docSnap.data();
    if (data.frontStoragePath || data.backStoragePath || data.aadhaarFull) {
      await deletePrivateAadhaarFiles(
        data.uid,
        data.frontStoragePath,
        data.backStoragePath
      );
      await docSnap.ref.update({
        aadhaarFull: null,
        frontStoragePath: null,
        backStoragePath: null,
        documentsPurgedAt: admin.firestore.FieldValue.serverTimestamp(),
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      });
      await writeAuditLog({
        actorUid: 'SYSTEM_RETENTION',
        actorEmail: 'system',
        action: 'AADHAAR_RETENTION_PURGED',
        targetId: data.uid,
        details: {},
      });
    }
  }
});

/**
 * Pro Admin assigns or switches any user's role (user, team_leader, admin, pro_admin)
 * and optional Aadhaar verification permission with one click.
 */
export const proAdminSetUserRole = onCall(async (request) => {
  const actorUid = assertProAdmin(request.auth);
  const { targetUid, role, canVerifyAadhaar } = (request.data ?? {}) as {
    targetUid?: string;
    role?: Role;
    canVerifyAadhaar?: boolean;
  };

  if (
    !targetUid ||
    (role !== 'user' && role !== 'team_leader' && role !== 'admin' && role !== 'pro_admin')
  ) {
    throw new HttpsError('invalid-argument', 'Valid targetUid and role are required.');
  }

  if (targetUid === actorUid && role !== 'pro_admin') {
    throw new HttpsError(
      'failed-precondition',
      'You cannot remove your own Pro Admin role.'
    );
  }

  const userRef = db.collection('users').doc(targetUid);
  const userSnap = await userRef.get();
  if (!userSnap.exists) {
    throw new HttpsError('not-found', 'User profile not found.');
  }

  const aadhaarAccess =
    typeof canVerifyAadhaar === 'boolean' ? canVerifyAadhaar : role === 'admin';

  const claims = {
    role,
    isProAdmin: role === 'pro_admin',
    isTeamLeader: role === 'team_leader',
    canVerifyAadhaar: aadhaarAccess,
    permissions: aadhaarAccess ? ['aadhaar.verify'] : [],
  };

  await auth.setCustomUserClaims(targetUid, claims);
  await userRef.update({
    role,
    isTeamLeader: role === 'team_leader',
    canVerifyAadhaar: aadhaarAccess,
    updatedAt: admin.firestore.FieldValue.serverTimestamp(),
  });

  await db.collection('notifications').add({
    uid: targetUid,
    title: 'Account Role Updated',
    message: `Your role was updated to ${role.replace('_', ' ')} by Pro Admin. Sign out and back in to refresh permissions.`,
    accent: 'emerald',
    read: false,
    createdAt: admin.firestore.FieldValue.serverTimestamp(),
  });

  await writeAuditLog({
    actorUid,
    actorEmail: request.auth?.token.email,
    action: 'PRO_ADMIN_CHANGED_USER_ROLE',
    targetId: targetUid,
    details: { newRole: role, canVerifyAadhaar: aadhaarAccess },
  });

  return { success: true, role, canVerifyAadhaar: aadhaarAccess };
});

// ============================================================================
// Team Leader Requests, Payments, Invitations & Membership Governance
// ============================================================================

export const reviewTeamLeaderRequest = onCall(async (request) => {
  const actorUid = assertAdmin(request.auth);
  const { targetUid, decision, note } = (request.data ?? {}) as {
    targetUid?: string;
    decision?: 'approved' | 'rejected' | 'resubmission_required';
    note?: string;
  };

  if (
    !targetUid ||
    (decision !== 'approved' && decision !== 'rejected' && decision !== 'resubmission_required')
  ) {
    throw new HttpsError('invalid-argument', 'Valid targetUid and decision are required.');
  }

  const reqRef = db.collection('teamLeaderRequests').doc(targetUid);
  const reqSnap = await reqRef.get();
  if (!reqSnap.exists) throw new HttpsError('not-found', 'Team Leader request not found.');
  const reqData = reqSnap.data()!;

  const userRef = db.collection('users').doc(targetUid);
  const userSnap = await userRef.get();
  if (!userSnap.exists) throw new HttpsError('not-found', 'User not found.');
  const uData = userSnap.data()!;

  if (decision === 'approved' && uData.verificationStatus !== 'verified') {
    throw new HttpsError('failed-precondition', 'Player must be Verified before becoming a Team Leader.');
  }

  const trimmedNote = typeof note === 'string' ? note.trim() : '';
  if ((decision === 'rejected' || decision === 'resubmission_required') && trimmedNote.length < 3) {
    throw new HttpsError('invalid-argument', 'A reviewer note is required for rejection or resubmission.');
  }

  await reqRef.update({
    status: decision,
    reviewerNote: trimmedNote,
    reviewedBy: actorUid,
    reviewedAt: new Date().toISOString(),
    updatedAt: admin.firestore.FieldValue.serverTimestamp(),
  });

  if (decision === 'approved') {
    const existingRecord = await auth.getUser(targetUid);
    const currentClaims = existingRecord.customClaims ?? {};
    const nextRole = uData.role === 'admin' || uData.role === 'pro_admin' ? uData.role : 'team_leader';

    await auth.setCustomUserClaims(targetUid, {
      ...currentClaims,
      role: nextRole,
      isTeamLeader: true,
    });
    await userRef.update({
      role: nextRole,
      isTeamLeader: true,
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    });
  }

  await db.collection('notifications').add({
    uid: targetUid,
    title: `Team Leader Request: ${decision.replace('_', ' ')}`,
    message:
      decision === 'approved'
        ? `Your Team Leader request for ${reqData.proposedTeamName ?? 'your team'} was approved.`
        : `Your Team Leader request status: ${decision.replace('_', ' ')}${trimmedNote ? ` (${trimmedNote})` : ''}`,
    accent: decision === 'approved' ? 'emerald' : 'blue',
    read: false,
    createdAt: admin.firestore.FieldValue.serverTimestamp(),
  });

  await writeAuditLog({
    actorUid,
    actorEmail: request.auth?.token.email,
    action: `ADMIN_TEAM_LEADER_REQUEST_${decision.toUpperCase()}`,
    targetId: targetUid,
    details: { proposedTeamName: reqData.proposedTeamName ?? '', note: trimmedNote },
  });

  return { success: true, decision };
});

// ============================================================================
// Manual UPI QR Payments & Admin Verification (No Razorpay / External Gateway)
// ============================================================================

export const submitTeamCreationPayment = onCall(async (request) => {
  const actorUid = assertTeamLeader(request.auth);
  const {
    teamId,
    transactionId,
    payerName,
    screenshotStoragePath,
    screenshotDataUrl,
    confirmed,
  } = (request.data ?? {}) as {
    teamId?: string;
    transactionId?: string;
    payerName?: string;
    screenshotStoragePath?: string | null;
    screenshotDataUrl?: string | null;
    confirmed?: boolean;
  };

  if (!teamId || !confirmed) {
    throw new HttpsError('invalid-argument', 'teamId and payment confirmation are required.');
  }
  const cleanTxId = typeof transactionId === 'string' ? normalizeTransactionId(transactionId) : '';
  if (cleanTxId.length < 6) {
    throw new HttpsError('invalid-argument', 'A valid UPI Transaction ID / UTR (min 6 chars) is required.');
  }
  if (!screenshotStoragePath && !screenshotDataUrl) {
    throw new HttpsError('invalid-argument', 'Payment screenshot upload is required.');
  }

  const teamRef = db.collection('teams').doc(teamId);
  const cfgRef = db.collection('siteConfig').doc('public');
  const usedTxRef = db.collection('usedTransactionIds').doc(cleanTxId);

  const paymentId = await db.runTransaction(async (tx) => {
    const [teamSnap, cfgSnap, usedTxSnap] = await Promise.all([
      tx.get(teamRef),
      tx.get(cfgRef),
      tx.get(usedTxRef),
    ]);

    if (!teamSnap.exists) throw new HttpsError('not-found', 'Team not found.');
    const teamData = teamSnap.data()!;

    if (teamData.leaderUid !== actorUid && !isCallerAdmin(request.auth!.token)) {
      throw new HttpsError('permission-denied', 'Only the Team Leader can submit team payment.');
    }
    if (isPaymentApproved(teamData.paymentStatus)) {
      throw new HttpsError('already-exists', 'Team creation payment has already been approved.');
    }
    if (teamData.paymentStatus === 'submitted' || teamData.paymentStatus === 'under_review') {
      throw new HttpsError('already-exists', 'A payment submission is already waiting for Admin review.');
    }

    const cfgData = cfgSnap.exists ? cfgSnap.data()! : {};
    if (!cfgData.teamCreationQrUrl) {
      throw new HttpsError(
        'failed-precondition',
        'Team creation payment QR code is not configured by Admin yet.'
      );
    }

    if (usedTxSnap.exists) {
      throw new HttpsError(
        'already-exists',
        'This UPI Transaction ID / UTR has already been used for a payment submission.'
      );
    }

    const feeAmount =
      typeof cfgData.teamCreationFeeInr === 'number'
        ? Math.max(1, Number(cfgData.teamCreationFeeInr))
        : 499;
    const submittedAt = new Date().toISOString();
    const nowServer = admin.firestore.FieldValue.serverTimestamp();

    const payRef = teamData.paymentId
      ? db.collection('teamPayments').doc(String(teamData.paymentId))
      : db.collection('teamPayments').doc();

    tx.set(usedTxRef, {
      transactionId: cleanTxId,
      scope: 'team_creation',
      paymentId: payRef.id,
      teamId,
      submittedByUid: actorUid,
      createdAt: nowServer,
    });

    tx.set(
      payRef,
      {
        paymentId: payRef.id,
        teamId,
        teamName: teamData.name ?? '',
        leaderUid: actorUid,
        leaderName: teamData.leaderName ?? '',
        amount: feeAmount,
        currency: 'INR',
        transactionId: cleanTxId,
        payerName: typeof payerName === 'string' ? payerName.trim() : '',
        screenshotStoragePath: screenshotStoragePath ?? null,
        screenshotDataUrl: screenshotDataUrl ?? null,
        status: 'submitted' as ManualPaymentStatus,
        rejectionReason: '',
        submittedAt,
        updatedAt: nowServer,
      },
      { merge: true }
    );

    tx.update(teamRef, {
      paymentStatus: 'submitted',
      paymentAmount: feeAmount,
      paymentCurrency: 'INR',
      paymentId: payRef.id,
      paymentReference: cleanTxId,
      updatedAt: nowServer,
    });

    return payRef.id;
  });

  await writeAuditLog({
    actorUid,
    actorEmail: request.auth?.token.email,
    action: 'TEAM_PAYMENT_SUBMITTED',
    targetId: paymentId,
    details: { teamId, transactionId: cleanTxId },
  });

  return { success: true, paymentId, status: 'submitted' };
});

export const adminReviewTeamPayment = onCall(async (request) => {
  const actorUid = assertAdmin(request.auth);
  const { paymentId, decision, reason } = (request.data ?? {}) as {
    paymentId?: string;
    decision?: 'under_review' | 'approved' | 'rejected' | 'resubmission_required';
    reason?: string;
  };

  if (
    !paymentId ||
    (decision !== 'under_review' &&
      decision !== 'approved' &&
      decision !== 'rejected' &&
      decision !== 'resubmission_required')
  ) {
    throw new HttpsError('invalid-argument', 'Valid paymentId and decision are required.');
  }

  const trimmedReason = typeof reason === 'string' ? reason.trim() : '';
  if ((decision === 'rejected' || decision === 'resubmission_required') && trimmedReason.length < 3) {
    throw new HttpsError('invalid-argument', 'A reason (min 3 characters) is required.');
  }

  const paymentRef = db.collection('teamPayments').doc(paymentId);
  let pDataCopy: FirebaseFirestore.DocumentData | null = null;

  await db.runTransaction(async (tx) => {
    const pSnap = await tx.get(paymentRef);
    if (!pSnap.exists) throw new HttpsError('not-found', 'Team payment record not found.');
    const pData = pSnap.data()!;
    pDataCopy = pData;

    if (isPaymentApproved(pData.status)) {
      throw new HttpsError('already-exists', 'Team payment has already been approved.');
    }

    const teamRef = db.collection('teams').doc(String(pData.teamId));
    const reviewedAt = new Date().toISOString();
    const nowServer = admin.firestore.FieldValue.serverTimestamp();

    tx.update(paymentRef, {
      status: decision,
      rejectionReason: trimmedReason,
      reviewedBy: actorUid,
      reviewedAt,
      updatedAt: nowServer,
    });

    if (decision === 'approved') {
      tx.update(teamRef, {
        paymentStatus: 'approved',
        paymentReference: pData.transactionId ?? '',
        paidAt: reviewedAt,
        teamStatus: 'Active',
        updatedAt: nowServer,
      });
    } else {
      tx.update(teamRef, {
        paymentStatus: decision,
        teamStatus: 'Payment Pending',
        updatedAt: nowServer,
      });
    }
  });

  if (pDataCopy) {
    const info = pDataCopy as Record<string, unknown>;
    if (info.leaderUid) {
      await db.collection('notifications').add({
        uid: info.leaderUid,
        title: `Team Payment ${decision.replace('_', ' ')}`,
        message:
          decision === 'approved'
            ? `Your team creation payment for ${info.teamName} is approved! Your team is now Active.`
            : `Team payment update for ${info.teamName}: ${decision.replace('_', ' ')}${trimmedReason ? ` (${trimmedReason})` : ''}`,
        accent: decision === 'approved' ? 'emerald' : 'blue',
        read: false,
        createdAt: admin.firestore.FieldValue.serverTimestamp(),
      });
    }
    await writeAuditLog({
      actorUid,
      actorEmail: request.auth?.token.email,
      action: `ADMIN_TEAM_PAYMENT_${decision.toUpperCase()}`,
      targetId: paymentId,
      details: { teamId: info.teamId, reason: trimmedReason },
    });
  }

  return { success: true, decision };
});

export const submitTournamentPayment = onCall(async (request) => {
  const actorUid = assertTeamLeader(request.auth);
  const {
    tournamentId,
    teamId,
    transactionId,
    payerName,
    screenshotStoragePath,
    screenshotDataUrl,
    confirmed,
  } = (request.data ?? {}) as {
    tournamentId?: string;
    teamId?: string;
    transactionId?: string;
    payerName?: string;
    screenshotStoragePath?: string | null;
    screenshotDataUrl?: string | null;
    confirmed?: boolean;
  };

  if (!tournamentId || !teamId || !confirmed) {
    throw new HttpsError(
      'invalid-argument',
      'tournamentId, teamId, and confirmation are required.'
    );
  }
  const cleanTxId = typeof transactionId === 'string' ? normalizeTransactionId(transactionId) : '';
  if (cleanTxId.length < 6) {
    throw new HttpsError(
      'invalid-argument',
      'A valid UPI Transaction ID / UTR (min 6 chars) is required.'
    );
  }
  if (!screenshotStoragePath && !screenshotDataUrl) {
    throw new HttpsError('invalid-argument', 'Payment screenshot upload is required.');
  }

  const tournamentRef = db.collection('tournaments').doc(tournamentId);
  const teamRef = db.collection('teams').doc(teamId);
  const payDocId = `${tournamentId}_${teamId}`;
  const payRef = db.collection('tournamentPayments').doc(payDocId);
  const usedTxRef = db.collection('usedTransactionIds').doc(cleanTxId);

  await db.runTransaction(async (tx) => {
    const [tSnap, teamSnap, existingPaySnap, usedTxSnap] = await Promise.all([
      tx.get(tournamentRef),
      tx.get(teamRef),
      tx.get(payRef),
      tx.get(usedTxRef),
    ]);

    if (!tSnap.exists) throw new HttpsError('not-found', 'Tournament not found.');
    if (!teamSnap.exists) throw new HttpsError('not-found', 'Team not found.');

    const t = tSnap.data()!;
    const team = teamSnap.data()!;

    if (team.leaderUid !== actorUid && !isCallerAdmin(request.auth!.token)) {
      throw new HttpsError('permission-denied', 'Only the Team Leader can pay for this team.');
    }
    if (!isPaymentApproved(team.paymentStatus)) {
      throw new HttpsError(
        'failed-precondition',
        'Complete and verify team creation payment before paying for a tournament.'
      );
    }
    if (team.verificationStatus !== 'verified') {
      throw new HttpsError(
        'failed-precondition',
        'Only Admin-Verified teams can submit tournament payments.'
      );
    }
    if (!t.paymentQrUrl) {
      throw new HttpsError(
        'failed-precondition',
        'Payment is not available yet — tournament organizer has not uploaded a payment QR code.'
      );
    }
    if (t.paymentDeadlineAt && Date.now() > Date.parse(String(t.paymentDeadlineAt))) {
      throw new HttpsError('failed-precondition', 'Tournament payment deadline has passed.');
    }

    if (existingPaySnap.exists) {
      const existingStatus = existingPaySnap.data()!.status as ManualPaymentStatus;
      if (isPaymentApproved(existingStatus)) {
        throw new HttpsError('already-exists', 'Tournament payment has already been approved.');
      }
      if (existingStatus === 'submitted' || existingStatus === 'under_review') {
        throw new HttpsError(
          'already-exists',
          'Payment has already been submitted and is waiting for Pro Admin verification.'
        );
      }
    }

    if (usedTxSnap.exists) {
      throw new HttpsError(
        'already-exists',
        'This UPI Transaction ID / UTR has already been submitted.'
      );
    }

    const amount = Math.max(0, Number(t.registrationFeeInr ?? 0));
    const submittedAt = new Date().toISOString();
    const nowServer = admin.firestore.FieldValue.serverTimestamp();

    tx.set(usedTxRef, {
      transactionId: cleanTxId,
      scope: 'tournament',
      paymentId: payDocId,
      tournamentId,
      teamId,
      submittedByUid: actorUid,
      createdAt: nowServer,
    });

    tx.set(
      payRef,
      {
        paymentId: payDocId,
        tournamentId,
        tournamentName: t.tournamentName ?? '',
        teamId,
        teamName: team.name ?? '',
        leaderUid: actorUid,
        leaderName: team.leaderName ?? '',
        amount,
        currency: 'INR',
        transactionId: cleanTxId,
        payerName: typeof payerName === 'string' ? payerName.trim() : '',
        screenshotStoragePath: screenshotStoragePath ?? null,
        screenshotDataUrl: screenshotDataUrl ?? null,
        status: 'submitted' as ManualPaymentStatus,
        rejectionReason: '',
        submittedAt,
        updatedAt: nowServer,
      },
      { merge: true }
    );
  });

  await writeAuditLog({
    actorUid,
    actorEmail: request.auth?.token.email,
    action: 'TOURNAMENT_PAYMENT_SUBMITTED',
    targetId: payDocId,
    details: { tournamentId, teamId, transactionId: cleanTxId },
  });

  return { success: true, paymentId: payDocId, status: 'submitted' };
});

export const proAdminReviewTournamentPayment = onCall(async (request) => {
  const actorUid = assertProAdmin(request.auth);
  const { paymentId, decision, reason } = (request.data ?? {}) as {
    paymentId?: string;
    decision?: 'under_review' | 'approved' | 'rejected' | 'resubmission_required';
    reason?: string;
  };

  if (
    !paymentId ||
    (decision !== 'under_review' &&
      decision !== 'approved' &&
      decision !== 'rejected' &&
      decision !== 'resubmission_required')
  ) {
    throw new HttpsError('invalid-argument', 'Valid paymentId and decision are required.');
  }

  const trimmedReason = typeof reason === 'string' ? reason.trim() : '';
  if ((decision === 'rejected' || decision === 'resubmission_required') && trimmedReason.length < 3) {
    throw new HttpsError('invalid-argument', 'A reason (min 3 characters) is required.');
  }

  const payRef = db.collection('tournamentPayments').doc(paymentId);
  let pDataCopy: FirebaseFirestore.DocumentData | null = null;

  await db.runTransaction(async (tx) => {
    const pSnap = await tx.get(payRef);
    if (!pSnap.exists) throw new HttpsError('not-found', 'Tournament payment record not found.');
    const pData = pSnap.data()!;
    pDataCopy = pData;

    if (isPaymentApproved(pData.status)) {
      throw new HttpsError('already-exists', 'Tournament payment is already approved.');
    }

    const appsSnap = await tx.get(
      db
        .collection('tournamentApplications')
        .where('tournamentId', '==', pData.tournamentId)
        .where('teamId', '==', pData.teamId)
        .limit(5)
    );

    const reviewedAt = new Date().toISOString();
    const nowServer = admin.firestore.FieldValue.serverTimestamp();

    tx.update(payRef, {
      status: decision,
      rejectionReason: trimmedReason,
      reviewedBy: actorUid,
      reviewedAt,
      updatedAt: nowServer,
    });

    for (const appDoc of appsSnap.docs) {
      const currentAppStatus = String(appDoc.data().status ?? '');
      let nextAppStatus = currentAppStatus;
      if (currentAppStatus !== 'Approved') {
        if (decision === 'approved') {
          nextAppStatus =
            currentAppStatus === 'Roster Under Review' ? 'Roster Under Review' : 'Payment Verified';
        } else if (decision === 'under_review') {
          nextAppStatus = 'Payment Under Review';
        } else if (decision === 'resubmission_required') {
          nextAppStatus = 'Resubmission Required';
        } else if (decision === 'rejected') {
          nextAppStatus = 'Payment Pending';
        }
      }
      tx.update(appDoc.ref, {
        paymentStatus: decision,
        paymentId,
        status: nextAppStatus,
        ...(decision === 'rejected' || decision === 'resubmission_required'
          ? { rejectionReason: trimmedReason }
          : {}),
        updatedAt: nowServer,
      });
    }
  });

  if (pDataCopy) {
    const info = pDataCopy as Record<string, unknown>;
    if (info.leaderUid) {
      await db.collection('notifications').add({
        uid: info.leaderUid,
        title:
          decision === 'approved'
            ? 'Tournament Payment Verified'
            : decision === 'resubmission_required'
              ? 'Payment Resubmission Requested'
              : decision === 'rejected'
                ? 'Tournament Payment Rejected'
                : 'Tournament Payment Under Review',
        message:
          decision === 'approved'
            ? `Your registration payment for ${info.tournamentName} (${info.teamName}) is verified. Your application is awaiting Pro Admin roster approval.`
            : `Tournament payment update for ${info.tournamentName}: ${decision.replace('_', ' ')}${trimmedReason ? ` (${trimmedReason})` : ''}`,
        accent: decision === 'approved' ? 'emerald' : 'blue',
        link: `/tournaments/${info.tournamentId}`,
        read: false,
        createdAt: admin.firestore.FieldValue.serverTimestamp(),
      });
    }
    await writeAuditLog({
      actorUid,
      actorEmail: request.auth?.token.email,
      action: `PRO_ADMIN_TOURNAMENT_PAYMENT_${decision.toUpperCase()}`,
      targetId: paymentId,
      details: {
        tournamentId: info.tournamentId,
        teamId: info.teamId,
        reason: trimmedReason,
      },
    });
  }

  return { success: true, decision };
});

export const sendTeamInvitation = onCall(async (request) => {
  const actorUid = assertTeamLeader(request.auth);
  const { teamId, playerId } = (request.data ?? {}) as { teamId?: string; playerId?: string };
  if (!teamId || !playerId) throw new HttpsError('invalid-argument', 'teamId and playerId required.');

  const teamSnap = await db.collection('teams').doc(teamId).get();
  if (!teamSnap.exists) throw new HttpsError('not-found', 'Team not found.');
  const team = teamSnap.data()!;

  if (team.leaderUid !== actorUid && !isCallerAdmin(request.auth!.token)) {
    throw new HttpsError('permission-denied', 'Only this Team Leader can invite players.');
  }
  if (!isPaymentApproved(team.paymentStatus) && team.teamStatus !== 'Active' && team.teamStatus !== 'Verified') {
    throw new HttpsError('failed-precondition', 'Complete team payment and activation before inviting players.');
  }

  const pSnap = await db.collection('publicPlayers').doc(playerId).get();
  if (!pSnap.exists) throw new HttpsError('not-found', 'Player not found.');
  const p = pSnap.data()!;

  if (p.uid === team.leaderUid) {
    throw new HttpsError('invalid-argument', 'Team Leader is already part of the team.');
  }
  if (p.verificationStatus !== 'verified') {
    throw new HttpsError('failed-precondition', 'Player verification is required before joining a team.');
  }
  if (p.teamId) {
    throw new HttpsError('already-exists', `Player already belongs to an active team (${p.teamName ?? p.teamId}).`);
  }

  const existingInvites = await db
    .collection('teamInvitations')
    .where('teamId', '==', teamId)
    .where('playerId', '==', playerId)
    .where('status', '==', 'Pending')
    .limit(1)
    .get();
  if (!existingInvites.empty) {
    throw new HttpsError('already-exists', 'A pending invitation has already been sent to this player.');
  }

  const invRef = db.collection('teamInvitations').doc();
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
  await invRef.set({
    invitationId: invRef.id,
    teamId,
    teamName: team.name ?? '',
    teamLogoURL: team.logoURL ?? null,
    gameCategory: team.gameCategory ?? 'Cricket',
    leaderUid: team.leaderUid,
    leaderName: team.leaderName ?? '',
    playerUid: p.uid,
    playerId: p.playerId,
    playerName: p.displayName ?? '',
    playerUsername: p.username ?? '',
    status: 'Pending',
    expiresAt,
    createdAt: admin.firestore.FieldValue.serverTimestamp(),
  });

  if (p.uid && !String(p.uid).startsWith('manual_')) {
    await db.collection('notifications').add({
      uid: p.uid,
      title: 'Team Invitation Received',
      message: `${team.leaderName} invited you to join ${team.name}.`,
      accent: 'emerald',
      read: false,
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
    });
  }

  return { success: true, invitationId: invRef.id };
});

export const cancelTeamInvitation = onCall(async (request) => {
  const actorUid = assertTeamLeader(request.auth);
  const { invitationId } = (request.data ?? {}) as { invitationId?: string };
  if (!invitationId) throw new HttpsError('invalid-argument', 'invitationId is required.');

  const invRef = db.collection('teamInvitations').doc(invitationId);
  const snap = await invRef.get();
  if (!snap.exists) throw new HttpsError('not-found', 'Invitation not found.');
  const data = snap.data()!;
  if (data.leaderUid !== actorUid && !isCallerAdmin(request.auth!.token)) {
    throw new HttpsError('permission-denied', 'Unauthorized.');
  }
  if (data.status !== 'Pending') {
    throw new HttpsError('failed-precondition', 'Only pending invitations can be cancelled.');
  }

  await invRef.update({
    status: 'Cancelled',
    respondedAt: new Date().toISOString(),
  });
  return { success: true };
});

export const respondTeamInvitation = onCall(async (request) => {
  if (!request.auth) throw new HttpsError('unauthenticated', 'Authentication required.');
  const actorUid = request.auth.uid;
  const { invitationId, accept } = (request.data ?? {}) as {
    invitationId?: string;
    accept?: boolean;
  };
  if (!invitationId || typeof accept !== 'boolean') {
    throw new HttpsError('invalid-argument', 'invitationId and accept boolean are required.');
  }

  const invRef = db.collection('teamInvitations').doc(invitationId);

  await db.runTransaction(async (tx) => {
    const invSnap = await tx.get(invRef);
    if (!invSnap.exists) throw new HttpsError('not-found', 'Invitation not found.');
    const inv = invSnap.data()!;

    if (inv.playerUid !== actorUid) {
      throw new HttpsError('permission-denied', 'Only the invited player can respond.');
    }
    if (inv.status !== 'Pending') {
      throw new HttpsError('failed-precondition', `Invitation is already ${inv.status}.`);
    }
    if (inv.expiresAt && Date.parse(inv.expiresAt) < Date.now()) {
      tx.update(invRef, { status: 'Expired', respondedAt: new Date().toISOString() });
      throw new HttpsError('failed-precondition', 'This invitation has expired.');
    }

    if (!accept) {
      tx.update(invRef, { status: 'Declined', respondedAt: new Date().toISOString() });
      return;
    }

    const teamRef = db.collection('teams').doc(inv.teamId as string);
    const playerRef = db.collection('publicPlayers').doc(inv.playerId as string);
    const userRef = db.collection('users').doc(actorUid);
    const [teamSnap, playerSnap] = await Promise.all([tx.get(teamRef), tx.get(playerRef)]);

    if (!teamSnap.exists) throw new HttpsError('not-found', 'Team no longer exists.');
    if (!playerSnap.exists) throw new HttpsError('not-found', 'Player profile not found.');

    const team = teamSnap.data()!;
    const pData = playerSnap.data()!;

    if (pData.verificationStatus !== 'verified') {
      throw new HttpsError('failed-precondition', 'Your profile must be Verified to join a team.');
    }
    if (team.teamStatus === 'Suspended' || (!isPaymentApproved(team.paymentStatus) && team.teamStatus !== 'Active' && team.teamStatus !== 'Verified')) {
      throw new HttpsError('failed-precondition', 'This team is not currently active to accept members.');
    }
    if (pData.teamId && pData.teamId !== team.id) {
      throw new HttpsError('already-exists', `You already belong to an active team (${pData.teamName ?? pData.teamId}).`);
    }

    const roster = Array.isArray(team.roster) ? [...team.roster] : [];
    const rosterUids = Array.isArray(team.rosterUids) ? [...team.rosterUids] : [];
    if (roster.length >= 15 && !rosterUids.includes(actorUid)) {
      throw new HttpsError('failed-precondition', 'This team has reached its maximum squad size (15).');
    }

    if (!rosterUids.includes(actorUid)) {
      roster.push({
        uid: actorUid,
        playerId: pData.playerId,
        displayName: pData.displayName,
        photoURL: pData.photoURL ?? null,
        hometown: pData.hometown ?? '',
        cricketRoles: pData.cricketRoles ?? [],
        verificationStatus: pData.verificationStatus,
        joinedAt: new Date().toISOString(),
      });
      rosterUids.push(actorUid);
    }

    const now = admin.firestore.FieldValue.serverTimestamp();
    tx.update(teamRef, { roster, rosterUids, updatedAt: now });
    tx.update(playerRef, { teamId: team.id, teamName: team.name, updatedAt: now });
    tx.update(userRef, { teamId: team.id, teamName: team.name, updatedAt: now });
    tx.update(invRef, { status: 'Accepted', respondedAt: new Date().toISOString() });
  });

  await writeAuditLog({
    actorUid,
    actorEmail: request.auth.token.email,
    action: accept ? 'TEAM_INVITATION_ACCEPTED' : 'TEAM_INVITATION_DECLINED',
    targetId: invitationId,
    details: {},
  });

  return { success: true };
});

export const submitTeamMembershipChangeRequest = onCall(async (request) => {
  if (!request.auth) throw new HttpsError('unauthenticated', 'Authentication required.');
  const actorUid = request.auth.uid;
  const { type, teamId, playerId, targetTeamId, reason } = (request.data ?? {}) as {
    type?: 'removal' | 'transfer';
    teamId?: string;
    playerId?: string;
    targetTeamId?: string;
    reason?: string;
  };

  if ((type !== 'removal' && type !== 'transfer') || !teamId || !playerId || !reason?.trim()) {
    throw new HttpsError('invalid-argument', 'Valid type, teamId, playerId, and reason are required.');
  }

  const [teamSnap, playerSnap] = await Promise.all([
    db.collection('teams').doc(teamId).get(),
    db.collection('publicPlayers').doc(playerId).get(),
  ]);
  if (!teamSnap.exists || !playerSnap.exists) {
    throw new HttpsError('not-found', 'Team or player not found.');
  }
  const team = teamSnap.data()!;
  const player = playerSnap.data()!;

  const isLeader = team.leaderUid === actorUid;
  const isSelf = player.uid === actorUid;
  if (!isLeader && !isSelf && !isCallerAdmin(request.auth.token)) {
    throw new HttpsError('permission-denied', 'You cannot request membership changes for this player.');
  }

  let targetTeamName: string | null = null;
  if (type === 'transfer') {
    if (!targetTeamId || targetTeamId === teamId) {
      throw new HttpsError('invalid-argument', 'Select a different valid target team for transfer.');
    }
    const targetSnap = await db.collection('teams').doc(targetTeamId).get();
    if (!targetSnap.exists) throw new HttpsError('not-found', 'Target team not found.');
    targetTeamName = targetSnap.data()!.name ?? targetTeamId;
  }

  const dupSnap = await db
    .collection('teamMembershipRequests')
    .where('playerId', '==', playerId)
    .where('status', '==', 'pending')
    .limit(1)
    .get();
  if (!dupSnap.empty) {
    throw new HttpsError('already-exists', 'A membership change request is already pending Admin review.');
  }

  const reqRef = db.collection('teamMembershipRequests').doc();
  await reqRef.set({
    requestId: reqRef.id,
    type,
    teamId,
    teamName: team.name ?? '',
    targetTeamId: type === 'transfer' ? targetTeamId ?? null : null,
    targetTeamName,
    playerUid: player.uid,
    playerId,
    playerName: player.displayName ?? '',
    requestedByUid: actorUid,
    requestedByRole: isLeader ? 'team_leader' : 'player',
    reason: reason.trim(),
    status: 'pending',
    createdAt: admin.firestore.FieldValue.serverTimestamp(),
  });

  return { success: true, requestId: reqRef.id };
});

export const adminReviewMembershipRequest = onCall(async (request) => {
  const actorUid = assertAdmin(request.auth);
  const { requestId, decision, note } = (request.data ?? {}) as {
    requestId?: string;
    decision?: 'approved' | 'rejected';
    note?: string;
  };
  if (!requestId || (decision !== 'approved' && decision !== 'rejected')) {
    throw new HttpsError('invalid-argument', 'requestId and decision are required.');
  }

  const reqRef = db.collection('teamMembershipRequests').doc(requestId);
  let reqDataCopy: FirebaseFirestore.DocumentData | null = null;

  await db.runTransaction(async (tx) => {
    const reqSnap = await tx.get(reqRef);
    if (!reqSnap.exists) throw new HttpsError('not-found', 'Request not found.');
    const reqData = reqSnap.data()!;
    reqDataCopy = reqData;

    if (reqData.status !== 'pending') {
      throw new HttpsError('failed-precondition', 'Request has already been reviewed.');
    }

    if (decision === 'rejected') {
      tx.update(reqRef, {
        status: 'rejected',
        reviewerNote: typeof note === 'string' ? note.trim() : '',
        reviewedAt: new Date().toISOString(),
      });
      return;
    }

    const oldTeamRef = db.collection('teams').doc(reqData.teamId as string);
    const playerRef = db.collection('publicPlayers').doc(reqData.playerId as string);
    const userRef = db.collection('users').doc(reqData.playerUid as string);
    const [oldTeamSnap, playerSnap] = await Promise.all([tx.get(oldTeamRef), tx.get(playerRef)]);
    if (!oldTeamSnap.exists || !playerSnap.exists) {
      throw new HttpsError('not-found', 'Team or player no longer exists.');
    }

    const oldTeam = oldTeamSnap.data()!;
    const pData = playerSnap.data()!;
    const now = admin.firestore.FieldValue.serverTimestamp();

    let targetTeamSnap: FirebaseFirestore.DocumentSnapshot | null = null;
    if (reqData.type === 'transfer' && reqData.targetTeamId) {
      const targetTeamRef = db.collection('teams').doc(reqData.targetTeamId as string);
      targetTeamSnap = await tx.get(targetTeamRef);
      if (!targetTeamSnap.exists) throw new HttpsError('not-found', 'Target team not found.');
      const tData = targetTeamSnap.data()!;
      if (tData.teamStatus === 'Suspended') {
        throw new HttpsError('failed-precondition', 'Target team is suspended.');
      }
    }

    const oldRoster = Array.isArray(oldTeam.roster)
      ? oldTeam.roster.filter((m: { playerId: string }) => m.playerId !== reqData.playerId)
      : [];
    const oldUids = Array.isArray(oldTeam.rosterUids)
      ? oldTeam.rosterUids.filter((u: string) => u !== reqData.playerUid)
      : [];
    tx.update(oldTeamRef, { roster: oldRoster, rosterUids: oldUids, updatedAt: now });

    if (reqData.type === 'transfer' && targetTeamSnap?.exists) {
      const tData = targetTeamSnap.data()!;
      const nextRoster = Array.isArray(tData.roster) ? [...tData.roster] : [];
      const nextUids = Array.isArray(tData.rosterUids) ? [...tData.rosterUids] : [];
      if (!nextUids.includes(reqData.playerUid)) {
        nextRoster.push({
          uid: reqData.playerUid,
          playerId: pData.playerId,
          displayName: pData.displayName,
          photoURL: pData.photoURL ?? null,
          hometown: pData.hometown ?? '',
          cricketRoles: pData.cricketRoles ?? [],
          verificationStatus: pData.verificationStatus ?? 'not_verified',
          joinedAt: new Date().toISOString(),
        });
        nextUids.push(reqData.playerUid);
      }
      tx.update(targetTeamSnap.ref, { roster: nextRoster, rosterUids: nextUids, updatedAt: now });
      tx.update(playerRef, { teamId: targetTeamSnap.id, teamName: tData.name, updatedAt: now });
      tx.update(userRef, { teamId: targetTeamSnap.id, teamName: tData.name, updatedAt: now });
    } else {
      tx.update(playerRef, { teamId: null, teamName: null, updatedAt: now });
      tx.update(userRef, { teamId: null, teamName: null, updatedAt: now });
    }

    tx.update(reqRef, {
      status: 'approved',
      reviewerNote: typeof note === 'string' ? note.trim() : '',
      reviewedAt: new Date().toISOString(),
    });
  });

  if (reqDataCopy) {
    const info = reqDataCopy as Record<string, unknown>;
    await writeAuditLog({
      actorUid,
      actorEmail: request.auth?.token.email,
      action: `ADMIN_MEMBERSHIP_${String(info.type ?? 'change').toUpperCase()}_${decision.toUpperCase()}`,
      targetId: String(info.playerId ?? ''),
      details: { teamId: info.teamId, targetTeamId: info.targetTeamId ?? null, note: note ?? '' },
    });
  }

  return { success: true, decision };
});
