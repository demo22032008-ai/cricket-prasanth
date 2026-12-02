import * as admin from 'firebase-admin';
import { HttpsError, onCall } from 'firebase-functions/v2/https';

admin.initializeApp();

const db = admin.firestore();
const auth = admin.auth();

type AdminRole = 'user' | 'verification_admin' | 'tournament_admin' | 'pro_admin';

type Permission =
  | 'player.verify'
  | 'tournament.create'
  | 'tournament.manage'
  | 'team.verify'
  | 'match.manage'
  | 'users.manage'
  | 'admins.manage'
  | 'system.monitor';

const ROLE_PERMISSIONS: Record<AdminRole, Permission[]> = {
  user: [],
  verification_admin: ['player.verify'],
  tournament_admin: [
    'tournament.create',
    'tournament.manage',
    'team.verify',
    'match.manage',
  ],
  pro_admin: [
    'player.verify',
    'tournament.create',
    'tournament.manage',
    'team.verify',
    'match.manage',
    'users.manage',
    'admins.manage',
    'system.monitor',
  ],
};

function getCallerPermissions(token: admin.auth.DecodedIdToken): Permission[] {
  const perms = token.permissions;
  return Array.isArray(perms) ? (perms as Permission[]) : [];
}

function assertProAdmin(authContext: { uid: string; token: admin.auth.DecodedIdToken } | undefined) {
  if (!authContext) {
    throw new HttpsError('unauthenticated', 'Authentication is required.');
  }
  const perms = getCallerPermissions(authContext.token);
  if (authContext.token.role !== 'pro_admin' && !perms.includes('admins.manage')) {
    throw new HttpsError(
      'permission-denied',
      'Only a Pro Admin with admins.manage permission can perform this action.'
    );
  }
  return authContext.uid;
}

async function writeAuditLog(params: {
  actorUid: string;
  actorEmail?: string;
  action: string;
  targetUid: string;
  details: Record<string, unknown>;
}) {
  await db.collection('auditLogs').add({
    actorUid: params.actorUid,
    actorEmail: params.actorEmail ?? '',
    action: params.action,
    targetUid: params.targetUid,
    details: params.details,
    createdAt: admin.firestore.FieldValue.serverTimestamp(),
  });
}

async function createUserNotification(params: {
  uid: string;
  title: string;
  message: string;
  accent: 'emerald' | 'teal' | 'blue';
}) {
  await db.collection('notifications').add({
    uid: params.uid,
    title: params.title,
    message: params.message,
    accent: params.accent,
    read: false,
    createdAt: admin.firestore.FieldValue.serverTimestamp(),
  });
}

/**
 * Pro Admin approves a pending admin request, sets Firebase Custom Claims,
 * updates the user document, notifies the user, and writes an audit log.
 */
export const approveAdminRequest = onCall(async (request) => {
  const actorUid = assertProAdmin(request.auth);
  const { requestId } = request.data as { requestId?: string };

  if (!requestId || typeof requestId !== 'string') {
    throw new HttpsError('invalid-argument', 'A valid requestId is required.');
  }

  const reqRef = db.collection('adminRequests').doc(requestId);
  const reqSnap = await reqRef.get();

  if (!reqSnap.exists) {
    throw new HttpsError('not-found', 'Admin request not found.');
  }

  const reqData = reqSnap.data()!;
  if (reqData.status !== 'pending') {
    throw new HttpsError('failed-precondition', 'This request has already been reviewed.');
  }

  const targetUid = reqData.uid as string;
  if (targetUid === actorUid) {
    throw new HttpsError('failed-precondition', 'You cannot approve your own admin request.');
  }

  const requestedRole = reqData.requestedRole as AdminRole;
  if (requestedRole !== 'verification_admin' && requestedRole !== 'tournament_admin') {
    throw new HttpsError('invalid-argument', 'Unsupported requested role.');
  }

  const assignedPermissions = ROLE_PERMISSIONS[requestedRole];

  await auth.setCustomUserClaims(targetUid, {
    role: requestedRole,
    permissions: assignedPermissions,
  });

  await db.collection('users').doc(targetUid).set(
    {
      role: requestedRole,
      permissions: assignedPermissions,
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    },
    { merge: true }
  );

  await reqRef.update({
    status: 'approved',
    reviewedBy: actorUid,
    reviewedAt: admin.firestore.FieldValue.serverTimestamp(),
  });

  await createUserNotification({
    uid: targetUid,
    title: 'Admin Request Approved',
    message: `Your request for ${requestedRole.replace('_', ' ')} access has been approved. Sign out and back in to refresh permissions.`,
    accent: 'emerald',
  });

  await writeAuditLog({
    actorUid,
    actorEmail: request.auth?.token.email,
    action: 'ADMIN_REQUEST_APPROVED',
    targetUid,
    details: { requestId, requestedRole, assignedPermissions },
  });

  return { success: true, role: requestedRole, permissions: assignedPermissions };
});

/**
 * Pro Admin rejects a pending admin request, notifies the user, and logs the action.
 */
export const rejectAdminRequest = onCall(async (request) => {
  const actorUid = assertProAdmin(request.auth);
  const { requestId, reason } = request.data as { requestId?: string; reason?: string };

  if (!requestId || typeof requestId !== 'string') {
    throw new HttpsError('invalid-argument', 'A valid requestId is required.');
  }

  const reqRef = db.collection('adminRequests').doc(requestId);
  const reqSnap = await reqRef.get();

  if (!reqSnap.exists) {
    throw new HttpsError('not-found', 'Admin request not found.');
  }

  const reqData = reqSnap.data()!;
  if (reqData.status !== 'pending') {
    throw new HttpsError('failed-precondition', 'This request has already been reviewed.');
  }

  const targetUid = reqData.uid as string;
  if (targetUid === actorUid) {
    throw new HttpsError('failed-precondition', 'You cannot reject your own admin request.');
  }

  await reqRef.update({
    status: 'rejected',
    reviewNote: typeof reason === 'string' ? reason.trim() : '',
    reviewedBy: actorUid,
    reviewedAt: admin.firestore.FieldValue.serverTimestamp(),
  });

  await createUserNotification({
    uid: targetUid,
    title: 'Admin Request Declined',
    message:
      typeof reason === 'string' && reason.trim()
        ? `Your admin access request was declined: ${reason.trim()}`
        : 'Your admin access request was declined by a Pro Admin.',
    accent: 'blue',
  });

  await writeAuditLog({
    actorUid,
    actorEmail: request.auth?.token.email,
    action: 'ADMIN_REQUEST_REJECTED',
    targetUid,
    details: { requestId, reason: reason ?? '' },
  });

  return { success: true };
});

/**
 * Pro Admin revokes admin permissions from an existing admin user.
 */
export const revokeAdminAccess = onCall(async (request) => {
  const actorUid = assertProAdmin(request.auth);
  const { targetUid } = request.data as { targetUid?: string };

  if (!targetUid || typeof targetUid !== 'string') {
    throw new HttpsError('invalid-argument', 'A valid targetUid is required.');
  }

  if (targetUid === actorUid) {
    throw new HttpsError('failed-precondition', 'You cannot revoke your own permissions.');
  }

  await auth.setCustomUserClaims(targetUid, {
    role: 'user',
    permissions: [],
  });

  await db.collection('users').doc(targetUid).set(
    {
      role: 'user',
      permissions: [],
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    },
    { merge: true }
  );

  await createUserNotification({
    uid: targetUid,
    title: 'Admin Permissions Revoked',
    message: 'Your admin permissions have been revoked by a Pro Admin.',
    accent: 'blue',
  });

  await writeAuditLog({
    actorUid,
    actorEmail: request.auth?.token.email,
    action: 'ADMIN_ACCESS_REVOKED',
    targetUid,
    details: { newRole: 'user', permissions: [] },
  });

  return { success: true };
});

/**
 * Returns permission-scoped admin dashboard statistics and recent audit logs.
 */
export const getAdminDashboardStats = onCall(async (request) => {
  if (!request.auth) {
    throw new HttpsError('unauthenticated', 'Authentication is required.');
  }

  const perms = getCallerPermissions(request.auth.token);
  const isPro = request.auth.token.role === 'pro_admin' || perms.includes('admins.manage');

  if (!isPro && perms.length === 0) {
    throw new HttpsError('permission-denied', 'Admin permissions are required.');
  }

  const [
    usersCountSnap,
    verifiedCountSnap,
    pendingVerifySnap,
    tournamentsCountSnap,
    teamsCountSnap,
    pendingTeamsSnap,
    pendingAdminReqSnap,
  ] = await Promise.all([
    db.collection('users').count().get(),
    db.collection('users').where('verificationStatus', '==', 'verified').count().get(),
    db.collection('users').where('verificationStatus', '==', 'pending').count().get(),
    db.collection('tournaments').count().get(),
    db.collection('teams').count().get(),
    db.collection('teams').where('status', '==', 'pending').count().get(),
    db.collection('adminRequests').where('status', '==', 'pending').count().get(),
  ]);

  let recentActivity: Array<Record<string, unknown>> = [];
  if (isPro || perms.includes('system.monitor')) {
    const logsSnap = await db
      .collection('auditLogs')
      .orderBy('createdAt', 'desc')
      .limit(12)
      .get();

    recentActivity = logsSnap.docs.map((docSnap) => {
      const data = docSnap.data();
      return {
        id: docSnap.id,
        action: data.action,
        actorEmail: data.actorEmail ?? '',
        targetUid: data.targetUid ?? '',
        details: data.details ?? {},
        createdAt: data.createdAt?.toDate?.()?.toISOString?.() ?? null,
      };
    });
  }

  return {
    totalUsers: usersCountSnap.data().count,
    verifiedPlayers: verifiedCountSnap.data().count,
    pendingVerifications: pendingVerifySnap.data().count,
    totalTournaments: tournamentsCountSnap.data().count,
    totalTeams: teamsCountSnap.data().count,
    pendingTeamRequests: pendingTeamsSnap.data().count,
    pendingAdminRequests: pendingAdminReqSnap.data().count,
    recentActivity,
  };
});


type VerificationDecision = 'verified' | 'rejected' | 'resubmission_required';

function assertPlayerVerifier(
  authContext: { uid: string; token: admin.auth.DecodedIdToken } | undefined
) {
  if (!authContext) {
    throw new HttpsError('unauthenticated', 'Authentication is required.');
  }
  const perms = getCallerPermissions(authContext.token);
  const isPro = authContext.token.role === 'pro_admin' || perms.includes('admins.manage');
  if (!isPro && !perms.includes('player.verify')) {
    throw new HttpsError(
      'permission-denied',
      'You need player.verify permission to review player verifications.'
    );
  }
  return authContext.uid;
}

/**
 * Authenticated player submits (or resubmits) a verification request.
 * Validates profile completeness on the server and sets status to "pending".
 */
export const submitVerificationRequest = onCall(async (request) => {
  if (!request.auth) {
    throw new HttpsError('unauthenticated', 'Authentication is required.');
  }

  const uid = request.auth.uid;
  const { notes } = (request.data ?? {}) as { notes?: string };

  const userRef = db.collection('users').doc(uid);
  const userSnap = await userRef.get();

  if (!userSnap.exists) {
    throw new HttpsError('not-found', 'User profile not found.');
  }

  const userData = userSnap.data()!;
  const currentStatus = userData.verificationStatus as string | undefined;

  if (
    currentStatus === 'verified' ||
    currentStatus === 'pending' ||
    currentStatus === 'under_review'
  ) {
    throw new HttpsError(
      'failed-precondition',
      `Cannot submit a new request while status is "${currentStatus}".`
    );
  }

  // Require complete profile before submission
  const missingFields: string[] = [];
  if (!userData.displayName || String(userData.displayName).trim().length < 2) {
    missingFields.push('Full Name');
  }
  if (!userData.photoURL) missingFields.push('Profile Photo');
  if (!userData.dateOfBirth) missingFields.push('Date of Birth');
  if (!userData.phoneNumber) missingFields.push('Phone Number');
  if (!userData.hometown) missingFields.push('Hometown');
  if (!Array.isArray(userData.cricketRoles) || userData.cricketRoles.length === 0) {
    missingFields.push('Cricket Roles');
  }
  if (!userData.battingStyle) missingFields.push('Batting Style');
  if (!userData.bowlingStyle) missingFields.push('Bowling Style');

  if (missingFields.length > 0) {
    throw new HttpsError(
      'failed-precondition',
      `Please complete your profile before requesting verification. Missing: ${missingFields.join(', ')}.`
    );
  }

  const nowIso = new Date().toISOString();
  const reqDocRef = await db.collection('verificationRequests').add({
    uid,
    playerId: userData.playerId,
    displayName: userData.displayName,
    email: userData.email ?? '',
    phoneNumber: userData.phoneNumber,
    dateOfBirth: userData.dateOfBirth,
    photoURL: userData.photoURL,
    hometown: userData.hometown,
    cricketRoles: userData.cricketRoles,
    battingStyle: userData.battingStyle,
    bowlingStyle: userData.bowlingStyle,
    notes: typeof notes === 'string' ? notes.trim() : '',
    status: 'pending',
    submittedAt: admin.firestore.FieldValue.serverTimestamp(),
    updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    history: [
      {
        status: 'pending',
        actorUid: uid,
        actorEmail: userData.email ?? '',
        note: typeof notes === 'string' ? notes.trim() : 'Submitted for verification',
        timestamp: nowIso,
      },
    ],
  });

  await userRef.update({
    verificationStatus: 'pending',
    updatedAt: admin.firestore.FieldValue.serverTimestamp(),
  });

  if (userData.playerId) {
    await db.collection('publicPlayers').doc(userData.playerId).set(
      {
        verificationStatus: 'pending',
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      },
      { merge: true }
    );
  }

  await writeAuditLog({
    actorUid: uid,
    actorEmail: request.auth.token.email,
    action: 'PLAYER_VERIFICATION_SUBMITTED',
    targetUid: uid,
    details: { requestId: reqDocRef.id, playerId: userData.playerId },
  });

  return { success: true, requestId: reqDocRef.id, status: 'pending' };
});

/**
 * Verification Admin marks a pending request as "under_review".
 */
export const markVerificationUnderReview = onCall(async (request) => {
  const actorUid = assertPlayerVerifier(request.auth);
  const { requestId } = request.data as { requestId?: string };

  if (!requestId || typeof requestId !== 'string') {
    throw new HttpsError('invalid-argument', 'A valid requestId is required.');
  }

  const reqRef = db.collection('verificationRequests').doc(requestId);
  const reqSnap = await reqRef.get();

  if (!reqSnap.exists) {
    throw new HttpsError('not-found', 'Verification request not found.');
  }

  const reqData = reqSnap.data()!;
  if (reqData.uid === actorUid) {
    throw new HttpsError('failed-precondition', 'You cannot review your own request.');
  }
  if (reqData.status !== 'pending') {
    throw new HttpsError(
      'failed-precondition',
      'Only pending requests can be marked as under review.'
    );
  }

  const nowIso = new Date().toISOString();
  const history = Array.isArray(reqData.history) ? [...reqData.history] : [];
  history.push({
    status: 'under_review',
    actorUid,
    actorEmail: request.auth?.token.email ?? '',
    note: 'Marked as under review by Verification Admin',
    timestamp: nowIso,
  });

  await reqRef.update({
    status: 'under_review',
    reviewedBy: actorUid,
    reviewerEmail: request.auth?.token.email ?? '',
    updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    history,
  });

  await db.collection('users').doc(reqData.uid).update({
    verificationStatus: 'under_review',
    updatedAt: admin.firestore.FieldValue.serverTimestamp(),
  });

  if (reqData.playerId) {
    await db.collection('publicPlayers').doc(reqData.playerId).set(
      {
        verificationStatus: 'under_review',
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      },
      { merge: true }
    );
  }

  await writeAuditLog({
    actorUid,
    actorEmail: request.auth?.token.email,
    action: 'PLAYER_VERIFICATION_UNDER_REVIEW',
    targetUid: reqData.uid,
    details: { requestId, playerId: reqData.playerId },
  });

  return { success: true, status: 'under_review' };
});

/**
 * Verification Admin approves, rejects, or requests resubmission for a player.
 */
export const reviewVerificationRequest = onCall(async (request) => {
  const actorUid = assertPlayerVerifier(request.auth);
  const { requestId, decision, reason } = request.data as {
    requestId?: string;
    decision?: VerificationDecision;
    reason?: string;
  };

  if (!requestId || typeof requestId !== 'string') {
    throw new HttpsError('invalid-argument', 'A valid requestId is required.');
  }

  if (
    decision !== 'verified' &&
    decision !== 'rejected' &&
    decision !== 'resubmission_required'
  ) {
    throw new HttpsError('invalid-argument', 'Invalid verification decision.');
  }

  const cleanReason = typeof reason === 'string' ? reason.trim() : '';
  if (
    (decision === 'rejected' || decision === 'resubmission_required') &&
    cleanReason.length < 5
  ) {
    throw new HttpsError(
      'invalid-argument',
      'A reason (at least 5 characters) is required when rejecting or requesting resubmission.'
    );
  }

  const reqRef = db.collection('verificationRequests').doc(requestId);
  const reqSnap = await reqRef.get();

  if (!reqSnap.exists) {
    throw new HttpsError('not-found', 'Verification request not found.');
  }

  const reqData = reqSnap.data()!;
  if (reqData.uid === actorUid) {
    throw new HttpsError('failed-precondition', 'You cannot review your own request.');
  }

  if (reqData.status !== 'pending' && reqData.status !== 'under_review') {
    throw new HttpsError(
      'failed-precondition',
      'This verification request has already been finalized.'
    );
  }

  const nowIso = new Date().toISOString();
  const history = Array.isArray(reqData.history) ? [...reqData.history] : [];
  history.push({
    status: decision,
    actorUid,
    actorEmail: request.auth?.token.email ?? '',
    note: cleanReason || 'Player verified by admin',
    timestamp: nowIso,
  });

  await reqRef.update({
    status: decision,
    decision,
    rejectionReason: cleanReason,
    reviewedBy: actorUid,
    reviewerEmail: request.auth?.token.email ?? '',
    reviewedAt: admin.firestore.FieldValue.serverTimestamp(),
    updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    history,
  });

  const isVerified = decision === 'verified';

  await db.collection('users').doc(reqData.uid).update({
    verificationStatus: decision,
    eligibleForTeamRegistration: isVerified,
    updatedAt: admin.firestore.FieldValue.serverTimestamp(),
  });

  if (reqData.playerId) {
    await db.collection('publicPlayers').doc(reqData.playerId).set(
      {
        verificationStatus: decision,
        eligibleForTeamRegistration: isVerified,
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      },
      { merge: true }
    );

    if (isVerified) {
      // Official verified players list (public-safe fields only)
      await db.collection('verifiedPlayers').doc(reqData.playerId).set({
        uid: reqData.uid,
        playerId: reqData.playerId,
        displayName: reqData.displayName,
        photoURL: reqData.photoURL ?? null,
        hometown: reqData.hometown ?? '',
        cricketRoles: reqData.cricketRoles ?? [],
        battingStyle: reqData.battingStyle ?? '',
        bowlingStyle: reqData.bowlingStyle ?? '',
        eligibleForTeamRegistration: true,
        verifiedBy: actorUid,
        verifiedAt: admin.firestore.FieldValue.serverTimestamp(),
      });
    }
  }

  const notificationTitle =
    decision === 'verified'
      ? 'Player Verification Approved'
      : decision === 'resubmission_required'
        ? 'Verification Resubmission Required'
        : 'Player Verification Rejected';

  const notificationMessage =
    decision === 'verified'
      ? 'Congratulations! Your CricPulse Player ID is now verified and eligible for tournament team registration.'
      : cleanReason;

  await createUserNotification({
    uid: reqData.uid,
    title: notificationTitle,
    message: notificationMessage,
    accent: decision === 'verified' ? 'emerald' : 'blue',
  });

  await writeAuditLog({
    actorUid,
    actorEmail: request.auth?.token.email,
    action: `PLAYER_VERIFICATION_${decision.toUpperCase()}`,
    targetUid: reqData.uid,
    details: { requestId, playerId: reqData.playerId, reason: cleanReason },
  });

  return { success: true, status: decision };
});

function assertTournamentOrTeamAdmin(
  authContext: { uid: string; token: admin.auth.DecodedIdToken } | undefined
) {
  if (!authContext) {
    throw new HttpsError('unauthenticated', 'Authentication is required.');
  }
  const perms = getCallerPermissions(authContext.token);
  const isPro = authContext.token.role === 'pro_admin' || perms.includes('admins.manage');
  if (!isPro && !perms.includes('team.verify') && !perms.includes('tournament.manage')) {
    throw new HttpsError(
      'permission-denied',
      'You need team.verify or tournament.manage permission to review leader requests.'
    );
  }
  return authContext.uid;
}

function assertTeamLeader(
  authContext: { uid: string; token: admin.auth.DecodedIdToken } | undefined
) {
  if (!authContext) {
    throw new HttpsError('unauthenticated', 'Authentication is required.');
  }
  if (authContext.token.isTeamLeader !== true) {
    throw new HttpsError(
      'permission-denied',
      'Only approved Team Leaders can create or manage teams.'
    );
  }
  return authContext.uid;
}

/**
 * Verified player submits a request to become a Town / Team Leader.
 */
export const submitTeamLeaderRequest = onCall(async (request) => {
  if (!request.auth) {
    throw new HttpsError('unauthenticated', 'Authentication is required.');
  }

  const uid = request.auth.uid;
  const { town, reason } = (request.data ?? {}) as { town?: string; reason?: string };

  const cleanTown = typeof town === 'string' ? town.trim() : '';
  const cleanReason = typeof reason === 'string' ? reason.trim() : '';

  if (cleanTown.length < 2) {
    throw new HttpsError('invalid-argument', 'Please enter your town or village name.');
  }
  if (cleanReason.length < 10) {
    throw new HttpsError(
      'invalid-argument',
      'Please provide a reason (at least 10 characters).'
    );
  }

  const userSnap = await db.collection('users').doc(uid).get();
  if (!userSnap.exists) {
    throw new HttpsError('not-found', 'User profile not found.');
  }

  const userData = userSnap.data()!;
  if (userData.verificationStatus !== 'verified') {
    throw new HttpsError(
      'failed-precondition',
      'Only verified players can request Team Leader access.'
    );
  }

  if (request.auth.token.isTeamLeader === true || userData.isTeamLeader === true) {
    throw new HttpsError('failed-precondition', 'You are already an approved Team Leader.');
  }

  const existingPending = await db
    .collection('teamLeaderRequests')
    .where('uid', '==', uid)
    .where('status', '==', 'pending')
    .limit(1)
    .get();

  if (!existingPending.empty) {
    throw new HttpsError(
      'failed-precondition',
      'You already have a pending Team Leader request.'
    );
  }

  const reqRef = await db.collection('teamLeaderRequests').add({
    uid,
    playerId: userData.playerId,
    displayName: userData.displayName,
    email: userData.email ?? '',
    town: cleanTown,
    reason: cleanReason,
    status: 'pending',
    createdAt: admin.firestore.FieldValue.serverTimestamp(),
  });

  await writeAuditLog({
    actorUid: uid,
    actorEmail: request.auth.token.email,
    action: 'TEAM_LEADER_REQUEST_SUBMITTED',
    targetUid: uid,
    details: { requestId: reqRef.id, town: cleanTown },
  });

  return { success: true, requestId: reqRef.id };
});

/**
 * Tournament Admin / Pro Admin approves or rejects a Team Leader request.
 */
export const reviewTeamLeaderRequest = onCall(async (request) => {
  const actorUid = assertTournamentOrTeamAdmin(request.auth);
  const { requestId, decision, reason } = request.data as {
    requestId?: string;
    decision?: 'approved' | 'rejected';
    reason?: string;
  };

  if (!requestId || (decision !== 'approved' && decision !== 'rejected')) {
    throw new HttpsError('invalid-argument', 'Valid requestId and decision are required.');
  }

  const reqRef = db.collection('teamLeaderRequests').doc(requestId);
  const reqSnap = await reqRef.get();

  if (!reqSnap.exists) {
    throw new HttpsError('not-found', 'Team leader request not found.');
  }

  const reqData = reqSnap.data()!;
  if (reqData.status !== 'pending') {
    throw new HttpsError('failed-precondition', 'This request has already been reviewed.');
  }

  const targetUid = reqData.uid as string;
  if (targetUid === actorUid) {
    throw new HttpsError('failed-precondition', 'You cannot review your own request.');
  }

  if (decision === 'approved') {
    const targetUserRecord = await auth.getUser(targetUid);
    const existingClaims = targetUserRecord.customClaims ?? {};

    await auth.setCustomUserClaims(targetUid, {
      ...existingClaims,
      isTeamLeader: true,
    });

    await db.collection('users').doc(targetUid).set(
      {
        isTeamLeader: true,
        leaderTown: reqData.town,
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      },
      { merge: true }
    );
  }

  await reqRef.update({
    status: decision,
    reviewNote: typeof reason === 'string' ? reason.trim() : '',
    reviewedBy: actorUid,
    reviewedAt: admin.firestore.FieldValue.serverTimestamp(),
  });

  await createUserNotification({
    uid: targetUid,
    title:
      decision === 'approved'
        ? 'Team Leader Access Approved'
        : 'Team Leader Request Declined',
    message:
      decision === 'approved'
        ? `You are now an approved Team Leader for ${reqData.town}. Refresh your session to create and manage your team.`
        : typeof reason === 'string' && reason.trim()
          ? `Your Team Leader request was declined: ${reason.trim()}`
          : 'Your Team Leader request was declined by a Tournament Admin.',
    accent: decision === 'approved' ? 'emerald' : 'blue',
  });

  await writeAuditLog({
    actorUid,
    actorEmail: request.auth?.token.email,
    action: `TEAM_LEADER_REQUEST_${decision.toUpperCase()}`,
    targetUid,
    details: { requestId, town: reqData.town },
  });

  return { success: true, status: decision };
});

/**
 * Approved Team Leader creates or updates their own team.
 */
export const createOrUpdateTeam = onCall(async (request) => {
  const actorUid = assertTeamLeader(request.auth);
  const { teamId, name, town, logoURL, logoPublicId } = request.data as {
    teamId?: string;
    name?: string;
    town?: string;
    logoURL?: string | null;
    logoPublicId?: string | null;
  };

  const cleanName = typeof name === 'string' ? name.trim() : '';
  const cleanTown = typeof town === 'string' ? town.trim() : '';

  if (cleanName.length < 2) {
    throw new HttpsError('invalid-argument', 'Team name must be at least 2 characters.');
  }
  if (cleanTown.length < 2) {
    throw new HttpsError('invalid-argument', 'Town or village name is required.');
  }

  const userSnap = await db.collection('users').doc(actorUid).get();
  if (!userSnap.exists) {
    throw new HttpsError('not-found', 'Leader profile not found.');
  }
  const userData = userSnap.data()!;

  if (teamId) {
    const teamRef = db.collection('teams').doc(teamId);
    const teamSnap = await teamRef.get();
    if (!teamSnap.exists) {
      throw new HttpsError('not-found', 'Team not found.');
    }
    if (teamSnap.data()!.leaderUid !== actorUid) {
      throw new HttpsError('permission-denied', 'You can only edit your own team.');
    }

    await teamRef.update({
      name: cleanName,
      town: cleanTown,
      ...(logoURL !== undefined ? { logoURL } : {}),
      ...(logoPublicId !== undefined ? { logoPublicId } : {}),
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    });

    await writeAuditLog({
      actorUid,
      actorEmail: request.auth?.token.email,
      action: 'TEAM_UPDATED',
      targetUid: actorUid,
      details: { teamId, name: cleanName, town: cleanTown },
    });

    return { success: true, teamId };
  }

  // Create new team with leader included in roster
  const existingTeam = await db
    .collection('teams')
    .where('leaderUid', '==', actorUid)
    .limit(1)
    .get();

  if (!existingTeam.empty) {
    throw new HttpsError(
      'failed-precondition',
      'You already manage a team. Edit your existing team instead.'
    );
  }

  const newTeamRef = await db.collection('teams').add({
    name: cleanName,
    town: cleanTown,
    logoURL: logoURL ?? null,
    logoPublicId: logoPublicId ?? null,
    leaderUid: actorUid,
    leaderPlayerId: userData.playerId,
    leaderName: userData.displayName,
    roster: [
      {
        uid: actorUid,
        playerId: userData.playerId,
        displayName: userData.displayName,
        photoURL: userData.photoURL ?? null,
        hometown: userData.hometown ?? cleanTown,
        cricketRoles: userData.cricketRoles ?? [],
        joinedAt: new Date().toISOString(),
      },
    ],
    rosterUids: [actorUid],
    registrationStatus: 'draft',
    createdAt: admin.firestore.FieldValue.serverTimestamp(),
    updatedAt: admin.firestore.FieldValue.serverTimestamp(),
  });

  await writeAuditLog({
    actorUid,
    actorEmail: request.auth?.token.email,
    action: 'TEAM_CREATED',
    targetUid: actorUid,
    details: { teamId: newTeamRef.id, name: cleanName, town: cleanTown },
  });

  return { success: true, teamId: newTeamRef.id };
});

/**
 * Approved Team Leader sends an invitation to a verified player.
 */
export const sendTeamInvitation = onCall(async (request) => {
  const actorUid = assertTeamLeader(request.auth);
  const { teamId, targetPlayerId } = request.data as {
    teamId?: string;
    targetPlayerId?: string;
  };

  if (!teamId || !targetPlayerId) {
    throw new HttpsError('invalid-argument', 'teamId and targetPlayerId are required.');
  }

  const teamSnap = await db.collection('teams').doc(teamId).get();
  if (!teamSnap.exists) {
    throw new HttpsError('not-found', 'Team not found.');
  }
  const teamData = teamSnap.data()!;
  if (teamData.leaderUid !== actorUid) {
    throw new HttpsError('permission-denied', 'You can only invite players to your own team.');
  }

  // Only verified players can receive official team invitations
  const verifiedSnap = await db.collection('verifiedPlayers').doc(targetPlayerId).get();
  if (!verifiedSnap.exists) {
    throw new HttpsError(
      'failed-precondition',
      'Only verified players can receive official team invitations.'
    );
  }
  const verifiedPlayer = verifiedSnap.data()!;
  const targetUid = verifiedPlayer.uid as string;

  const rosterUids = Array.isArray(teamData.rosterUids) ? (teamData.rosterUids as string[]) : [];
  if (rosterUids.includes(targetUid)) {
    throw new HttpsError('already-exists', 'This player is already on your team roster.');
  }

  // Prevent duplicate pending invitations
  const duplicateInvite = await db
    .collection('teamInvitations')
    .where('teamId', '==', teamId)
    .where('targetUid', '==', targetUid)
    .where('status', '==', 'pending')
    .limit(1)
    .get();

  if (!duplicateInvite.empty) {
    throw new HttpsError(
      'already-exists',
      'A pending invitation has already been sent to this player.'
    );
  }

  const inviteRef = await db.collection('teamInvitations').add({
    teamId,
    teamName: teamData.name,
    teamTown: teamData.town,
    teamLogoURL: teamData.logoURL ?? null,
    leaderUid: actorUid,
    leaderName: teamData.leaderName,
    targetUid,
    targetPlayerId,
    targetName: verifiedPlayer.displayName,
    targetPhotoURL: verifiedPlayer.photoURL ?? null,
    status: 'pending',
    createdAt: admin.firestore.FieldValue.serverTimestamp(),
  });

  await createUserNotification({
    uid: targetUid,
    title: 'New Team Invitation',
    message: `${teamData.name} (${teamData.town}) invited you to join their squad.`,
    accent: 'teal',
  });

  await writeAuditLog({
    actorUid,
    actorEmail: request.auth?.token.email,
    action: 'TEAM_INVITATION_SENT',
    targetUid,
    details: { teamId, invitationId: inviteRef.id, targetPlayerId },
  });

  return { success: true, invitationId: inviteRef.id };
});

/**
 * Invited verified player accepts or declines a team invitation.
 */
export const respondToTeamInvitation = onCall(async (request) => {
  if (!request.auth) {
    throw new HttpsError('unauthenticated', 'Authentication is required.');
  }

  const uid = request.auth.uid;
  const { invitationId, decision } = request.data as {
    invitationId?: string;
    decision?: 'accepted' | 'declined';
  };

  if (!invitationId || (decision !== 'accepted' && decision !== 'declined')) {
    throw new HttpsError('invalid-argument', 'Valid invitationId and decision are required.');
  }

  const inviteRef = db.collection('teamInvitations').doc(invitationId);
  const teamRef = await db.runTransaction(async (tx) => {
    const inviteSnap = await tx.get(inviteRef);
    if (!inviteSnap.exists) {
      throw new HttpsError('not-found', 'Invitation not found.');
    }

    const inviteData = inviteSnap.data()!;
    if (inviteData.targetUid !== uid) {
      throw new HttpsError('permission-denied', 'You can only respond to your own invitations.');
    }
    if (inviteData.status !== 'pending') {
      throw new HttpsError('failed-precondition', 'This invitation has already been answered.');
    }

    const tRef = db.collection('teams').doc(inviteData.teamId);

    if (decision === 'accepted') {
      const teamSnap = await tx.get(tRef);
      if (!teamSnap.exists) {
        throw new HttpsError('not-found', 'Team no longer exists.');
      }
      const teamData = teamSnap.data()!;
      const rosterUids = Array.isArray(teamData.rosterUids)
        ? (teamData.rosterUids as string[])
        : [];
      if (rosterUids.includes(uid)) {
        throw new HttpsError('already-exists', 'You are already a member of this team.');
      }

      const verifiedSnap = await tx.get(
        db.collection('verifiedPlayers').doc(inviteData.targetPlayerId)
      );
      if (!verifiedSnap.exists) {
        throw new HttpsError(
          'failed-precondition',
          'Only verified players can join an official team roster.'
        );
      }
      const verifiedData = verifiedSnap.data()!;

      const nextRoster = Array.isArray(teamData.roster) ? [...teamData.roster] : [];
      nextRoster.push({
        uid,
        playerId: inviteData.targetPlayerId,
        displayName: verifiedData.displayName,
        photoURL: verifiedData.photoURL ?? null,
        hometown: verifiedData.hometown ?? '',
        cricketRoles: verifiedData.cricketRoles ?? [],
        joinedAt: new Date().toISOString(),
      });

      tx.update(tRef, {
        roster: nextRoster,
        rosterUids: [...rosterUids, uid],
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      });
    }

    tx.update(inviteRef, {
      status: decision,
      respondedAt: admin.firestore.FieldValue.serverTimestamp(),
    });

    return { inviteData };
  });

  await createUserNotification({
    uid: teamRef.inviteData.leaderUid,
    title: decision === 'accepted' ? 'Player Joined Your Team' : 'Invitation Declined',
    message: `${teamRef.inviteData.targetName} ${decision} your invitation to join ${teamRef.inviteData.teamName}.`,
    accent: decision === 'accepted' ? 'emerald' : 'blue',
  });

  await writeAuditLog({
    actorUid: uid,
    actorEmail: request.auth.token.email,
    action: `TEAM_INVITATION_${decision.toUpperCase()}`,
    targetUid: teamRef.inviteData.leaderUid,
    details: { invitationId, teamId: teamRef.inviteData.teamId },
  });

  return { success: true, status: decision };
});

/**
 * Team Leader removes a player from their own team's roster.
 */
export const removeTeamPlayer = onCall(async (request) => {
  const actorUid = assertTeamLeader(request.auth);
  const { teamId, targetUid } = request.data as { teamId?: string; targetUid?: string };

  if (!teamId || !targetUid) {
    throw new HttpsError('invalid-argument', 'teamId and targetUid are required.');
  }
  if (targetUid === actorUid) {
    throw new HttpsError(
      'failed-precondition',
      'Team leader cannot remove themselves from the roster.'
    );
  }

  const teamRef = db.collection('teams').doc(teamId);
  const teamSnap = await teamRef.get();
  if (!teamSnap.exists) {
    throw new HttpsError('not-found', 'Team not found.');
  }

  const teamData = teamSnap.data()!;
  if (teamData.leaderUid !== actorUid) {
    throw new HttpsError('permission-denied', 'You can only manage your own team.');
  }

  const roster = Array.isArray(teamData.roster)
    ? teamData.roster.filter((p: { uid: string }) => p.uid !== targetUid)
    : [];
  const rosterUids = Array.isArray(teamData.rosterUids)
    ? teamData.rosterUids.filter((id: string) => id !== targetUid)
    : [];

  await teamRef.update({
    roster,
    rosterUids,
    updatedAt: admin.firestore.FieldValue.serverTimestamp(),
  });

  await createUserNotification({
    uid: targetUid,
    title: 'Removed from Team Roster',
    message: `You were removed from ${teamData.name} by the team leader.`,
    accent: 'blue',
  });

  await writeAuditLog({
    actorUid,
    actorEmail: request.auth?.token.email,
    action: 'TEAM_PLAYER_REMOVED',
    targetUid,
    details: { teamId, teamName: teamData.name },
  });

  return { success: true };
});

/**
 * Team Leader submits their team for tournament registration readiness.
 */
export const submitTeamForRegistration = onCall(async (request) => {
  const actorUid = assertTeamLeader(request.auth);
  const { teamId } = request.data as { teamId?: string };

  if (!teamId) {
    throw new HttpsError('invalid-argument', 'teamId is required.');
  }

  const teamRef = db.collection('teams').doc(teamId);
  const teamSnap = await teamRef.get();
  if (!teamSnap.exists) {
    throw new HttpsError('not-found', 'Team not found.');
  }

  const teamData = teamSnap.data()!;
  if (teamData.leaderUid !== actorUid) {
    throw new HttpsError('permission-denied', 'You can only submit your own team.');
  }

  await teamRef.update({
    registrationStatus: 'pending_review',
    updatedAt: admin.firestore.FieldValue.serverTimestamp(),
  });

  await writeAuditLog({
    actorUid,
    actorEmail: request.auth?.token.email,
    action: 'TEAM_SUBMITTED_FOR_REGISTRATION',
    targetUid: actorUid,
    details: { teamId, teamName: teamData.name },
  });

  return { success: true, registrationStatus: 'pending_review' };
});

type MatchFormat = 'Knockout' | 'League' | 'Group Stage';

function assertTournamentCreator(
  authContext: { uid: string; token: admin.auth.DecodedIdToken } | undefined
) {
  if (!authContext) {
    throw new HttpsError('unauthenticated', 'Authentication is required.');
  }
  const perms = getCallerPermissions(authContext.token);
  const isPro = authContext.token.role === 'pro_admin' || perms.includes('admins.manage');
  if (!isPro && !perms.includes('tournament.create')) {
    throw new HttpsError(
      'permission-denied',
      'You need tournament.create permission to create tournaments.'
    );
  }
  return authContext.uid;
}

function assertTournamentManager(
  authContext: { uid: string; token: admin.auth.DecodedIdToken } | undefined
) {
  if (!authContext) {
    throw new HttpsError('unauthenticated', 'Authentication is required.');
  }
  const perms = getCallerPermissions(authContext.token);
  const isPro = authContext.token.role === 'pro_admin' || perms.includes('admins.manage');
  if (!isPro && !perms.includes('tournament.manage') && !perms.includes('team.verify')) {
    throw new HttpsError(
      'permission-denied',
      'You need tournament.manage permission to manage tournaments.'
    );
  }
  return authContext.uid;
}

function generateTournamentId(): string {
  const year = new Date().getFullYear();
  const rand = Math.random().toString(36).substring(2, 8).toUpperCase();
  return `TRN-${year}-${rand}`;
}

/**
 * Authorized admin (tournament.create) creates a new cricket tournament.
 */
export const createTournament = onCall(async (request) => {
  const actorUid = assertTournamentCreator(request.auth);
  const data = (request.data ?? {}) as {
    tournamentName?: string;
    logoUrl?: string | null;
    description?: string;
    venue?: string;
    town?: string;
    matchFormat?: MatchFormat;
    overs?: number;
    maximumTeams?: number;
    minimumPlayers?: number;
    maximumPlayers?: number;
    registrationStart?: string;
    registrationDeadline?: string;
    tournamentStart?: string;
    tournamentEnd?: string;
  };

  const name = typeof data.tournamentName === 'string' ? data.tournamentName.trim() : '';
  const description = typeof data.description === 'string' ? data.description.trim() : '';
  const venue = typeof data.venue === 'string' ? data.venue.trim() : '';
  const town = typeof data.town === 'string' ? data.town.trim() : '';
  const matchFormat = data.matchFormat;

  if (name.length < 3 || venue.length < 2 || town.length < 2) {
    throw new HttpsError(
      'invalid-argument',
      'Tournament name, venue, and town are required.'
    );
  }
  if (
    matchFormat !== 'Knockout' &&
    matchFormat !== 'League' &&
    matchFormat !== 'Group Stage'
  ) {
    throw new HttpsError('invalid-argument', 'Invalid match format.');
  }

  const overs = Number(data.overs);
  const maximumTeams = Number(data.maximumTeams);
  const minimumPlayers = Number(data.minimumPlayers);
  const maximumPlayers = Number(data.maximumPlayers);

  if (
    !Number.isFinite(overs) ||
    overs < 1 ||
    !Number.isFinite(maximumTeams) ||
    maximumTeams < 2 ||
    !Number.isFinite(minimumPlayers) ||
    minimumPlayers < 5 ||
    !Number.isFinite(maximumPlayers) ||
    maximumPlayers < minimumPlayers
  ) {
    throw new HttpsError(
      'invalid-argument',
      'Invalid overs, team limit, or player squad limits.'
    );
  }

  const regStartMs = Date.parse(data.registrationStart ?? '');
  const regDeadlineMs = Date.parse(data.registrationDeadline ?? '');
  const startMs = Date.parse(data.tournamentStart ?? '');
  const endMs = Date.parse(data.tournamentEnd ?? '');

  if (
    Number.isNaN(regStartMs) ||
    Number.isNaN(regDeadlineMs) ||
    Number.isNaN(startMs) ||
    Number.isNaN(endMs)
  ) {
    throw new HttpsError('invalid-argument', 'All tournament dates must be valid.');
  }

  if (regStartMs >= regDeadlineMs || startMs > endMs) {
    throw new HttpsError(
      'invalid-argument',
      'Registration deadline must be after registration start, and tournament end after start.'
    );
  }

  const nowMs = Date.now();
  const initialStatus =
    nowMs > regDeadlineMs
      ? 'registration_closed'
      : nowMs >= regStartMs
        ? 'registration_open'
        : 'upcoming';

  const tournamentId = generateTournamentId();
  await db.collection('tournaments').doc(tournamentId).set({
    tournamentId,
    tournamentName: name,
    logoUrl: data.logoUrl ?? null,
    description,
    venue,
    town,
    matchFormat,
    overs,
    maximumTeams,
    minimumPlayers,
    maximumPlayers,
    registrationStart: new Date(regStartMs).toISOString(),
    registrationDeadline: new Date(regDeadlineMs).toISOString(),
    tournamentStart: new Date(startMs).toISOString(),
    tournamentEnd: new Date(endMs).toISOString(),
    status: initialStatus,
    registrationLocked: nowMs > regDeadlineMs,
    registeredTeamsCount: 0,
    registeredPlayerUids: [],
    createdBy: actorUid,
    createdAt: admin.firestore.FieldValue.serverTimestamp(),
    updatedAt: admin.firestore.FieldValue.serverTimestamp(),
  });

  await writeAuditLog({
    actorUid,
    actorEmail: request.auth?.token.email,
    action: 'TOURNAMENT_CREATED',
    targetUid: actorUid,
    details: { tournamentId, tournamentName: name, matchFormat },
  });

  return { success: true, tournamentId, status: initialStatus };
});

/**
 * Approved Team Leader submits their team for a tournament.
 * Enforces server-side deadline, roster limits, verified-only players,
 * no duplicate team registration, and no player in multiple teams.
 */
export const registerTeamForTournament = onCall(async (request) => {
  const actorUid = assertTeamLeader(request.auth);
  const { tournamentId, teamId } = request.data as {
    tournamentId?: string;
    teamId?: string;
  };

  if (!tournamentId || !teamId) {
    throw new HttpsError('invalid-argument', 'tournamentId and teamId are required.');
  }

  const tournamentRef = db.collection('tournaments').doc(tournamentId);
  const teamRef = db.collection('teams').doc(teamId);

  const [tournamentSnap, teamSnap] = await Promise.all([
    tournamentRef.get(),
    teamRef.get(),
  ]);

  if (!tournamentSnap.exists) {
    throw new HttpsError('not-found', 'Tournament not found.');
  }
  if (!teamSnap.exists) {
    throw new HttpsError('not-found', 'Team not found.');
  }

  const tournament = tournamentSnap.data()!;
  const team = teamSnap.data()!;

  if (team.leaderUid !== actorUid) {
    throw new HttpsError('permission-denied', 'You can only register your own team.');
  }

  // Enforce server-side registration window & automatic locking
  const nowMs = Date.now();
  const regStartMs = Date.parse(tournament.registrationStart);
  const regDeadlineMs = Date.parse(tournament.registrationDeadline);

  if (nowMs > regDeadlineMs || tournament.registrationLocked === true || tournament.status === 'registration_closed') {
    if (!tournament.registrationLocked) {
      await tournamentRef.update({
        status: 'registration_closed',
        registrationLocked: true,
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      });
      await writeAuditLog({
        actorUid: 'SYSTEM',
        actorEmail: 'system',
        action: 'TOURNAMENT_REGISTRATION_AUTO_LOCKED',
        targetUid: actorUid,
        details: { tournamentId },
      });
    }
    throw new HttpsError(
      'failed-precondition',
      'Registration deadline has passed and team rosters are locked.'
    );
  }

  if (nowMs < regStartMs) {
    throw new HttpsError(
      'failed-precondition',
      'Tournament registration has not opened yet.'
    );
  }

  if (tournament.registeredTeamsCount >= tournament.maximumTeams) {
    throw new HttpsError(
      'failed-precondition',
      'This tournament has reached its maximum team capacity.'
    );
  }

  // Validate roster count
  const roster = Array.isArray(team.roster) ? team.roster : [];
  const rosterUids = Array.isArray(team.rosterUids) ? (team.rosterUids as string[]) : [];

  if (roster.length < tournament.minimumPlayers) {
    throw new HttpsError(
      'failed-precondition',
      `Your team needs at least ${tournament.minimumPlayers} players (currently ${roster.length}).`
    );
  }
  if (roster.length > tournament.maximumPlayers) {
    throw new HttpsError(
      'failed-precondition',
      `Your team exceeds the maximum of ${tournament.maximumPlayers} players.`
    );
  }

  // Verify every player on the roster is officially verified
  const verifiedChecks = await Promise.all(
    roster.map((m: { playerId: string }) =>
      db.collection('verifiedPlayers').doc(m.playerId).get()
    )
  );
  const unverifiedMember = roster.find(
    (_m: unknown, idx: number) => !verifiedChecks[idx].exists
  );
  if (unverifiedMember) {
    throw new HttpsError(
      'failed-precondition',
      `All players must be officially verified. Unverified player: ${unverifiedMember.displayName}.`
    );
  }

  // Prevent duplicate team registration or players in multiple teams
  const existingRegsSnap = await db
    .collection('tournamentRegistrations')
    .where('tournamentId', '==', tournamentId)
    .where('status', 'in', ['pending', 'approved'])
    .get();

  for (const regDoc of existingRegsSnap.docs) {
    const regData = regDoc.data();
    if (regData.teamId === teamId) {
      throw new HttpsError(
        'already-exists',
        'This team has already submitted a registration for this tournament.'
      );
    }
    const otherUids = Array.isArray(regData.rosterUids)
      ? (regData.rosterUids as string[])
      : [];
    const overlap = rosterUids.find((uid) => otherUids.includes(uid));
    if (overlap) {
      throw new HttpsError(
        'failed-precondition',
        'One or more players in your squad are already registered with another team in this tournament.'
      );
    }
  }

  const regRef = await db.collection('tournamentRegistrations').add({
    tournamentId,
    tournamentName: tournament.tournamentName,
    teamId,
    teamName: team.name,
    teamTown: team.town,
    teamLogoURL: team.logoURL ?? null,
    leaderUid: actorUid,
    leaderName: team.leaderName,
    rosterSnapshot: roster,
    rosterUids,
    status: 'pending',
    createdAt: admin.firestore.FieldValue.serverTimestamp(),
  });

  await writeAuditLog({
    actorUid,
    actorEmail: request.auth?.token.email,
    action: 'TOURNAMENT_TEAM_REGISTRATION_SUBMITTED',
    targetUid: actorUid,
    details: { tournamentId, teamId, registrationId: regRef.id },
  });

  return { success: true, registrationId: regRef.id };
});

/**
 * Tournament Admin approves or rejects a team's tournament registration.
 */
export const reviewTournamentRegistration = onCall(async (request) => {
  const actorUid = assertTournamentManager(request.auth);
  const { registrationId, decision, reason } = request.data as {
    registrationId?: string;
    decision?: 'approved' | 'rejected';
    reason?: string;
  };

  if (!registrationId || (decision !== 'approved' && decision !== 'rejected')) {
    throw new HttpsError('invalid-argument', 'Valid registrationId and decision are required.');
  }

  const cleanReason = typeof reason === 'string' ? reason.trim() : '';
  if (decision === 'rejected' && cleanReason.length < 5) {
    throw new HttpsError(
      'invalid-argument',
      'A rejection reason (at least 5 characters) is required.'
    );
  }

  const regRef = db.collection('tournamentRegistrations').doc(registrationId);

  const regInfo = await db.runTransaction(async (tx) => {
    const regSnap = await tx.get(regRef);
    if (!regSnap.exists) {
      throw new HttpsError('not-found', 'Registration request not found.');
    }
    const regData = regSnap.data()!;
    if (regData.status !== 'pending') {
      throw new HttpsError('failed-precondition', 'This registration has already been reviewed.');
    }

    const tournamentRef = db.collection('tournaments').doc(regData.tournamentId);
    const tournamentSnap = await tx.get(tournamentRef);
    if (!tournamentSnap.exists) {
      throw new HttpsError('not-found', 'Tournament not found.');
    }
    const tData = tournamentSnap.data()!;

    if (decision === 'approved') {
      if (tData.registeredTeamsCount >= tData.maximumTeams) {
        throw new HttpsError(
          'failed-precondition',
          'Tournament has already reached maximum team capacity.'
        );
      }

      const existingPlayerUids = Array.isArray(tData.registeredPlayerUids)
        ? (tData.registeredPlayerUids as string[])
        : [];
      const incomingUids = Array.isArray(regData.rosterUids)
        ? (regData.rosterUids as string[])
        : [];

      const duplicateUid = incomingUids.find((uid) => existingPlayerUids.includes(uid));
      if (duplicateUid) {
        throw new HttpsError(
          'failed-precondition',
          'A player in this team is already approved in another team for this tournament.'
        );
      }

      tx.update(tournamentRef, {
        registeredTeamsCount: admin.firestore.FieldValue.increment(1),
        registeredPlayerUids: [...existingPlayerUids, ...incomingUids],
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      });
    }

    tx.update(regRef, {
      status: decision,
      rejectionReason: cleanReason,
      reviewedBy: actorUid,
      reviewedAt: admin.firestore.FieldValue.serverTimestamp(),
    });

    return { regData };
  });

  await createUserNotification({
    uid: regInfo.regData.leaderUid,
    title:
      decision === 'approved'
        ? 'Team Registration Approved'
        : 'Team Registration Rejected',
    message:
      decision === 'approved'
        ? `${regInfo.regData.teamName} has been approved for ${regInfo.regData.tournamentName}!`
        : `${regInfo.regData.teamName} was rejected for ${regInfo.regData.tournamentName}: ${cleanReason}`,
    accent: decision === 'approved' ? 'emerald' : 'blue',
  });

  await writeAuditLog({
    actorUid,
    actorEmail: request.auth?.token.email,
    action: `TOURNAMENT_REGISTRATION_${decision.toUpperCase()}`,
    targetUid: regInfo.regData.leaderUid,
    details: {
      registrationId,
      tournamentId: regInfo.regData.tournamentId,
      teamId: regInfo.regData.teamId,
      reason: cleanReason,
    },
  });

  return { success: true, status: decision };
});

/**
 * Authorized Tournament Admin manually locks/closes or reopens registration.
 */
export const toggleTournamentRegistrationLock = onCall(async (request) => {
  const actorUid = assertTournamentManager(request.auth);
  const { tournamentId, lock, newDeadline } = request.data as {
    tournamentId?: string;
    lock?: boolean;
    newDeadline?: string;
  };

  if (!tournamentId || typeof lock !== 'boolean') {
    throw new HttpsError('invalid-argument', 'tournamentId and lock boolean are required.');
  }

  const tournamentRef = db.collection('tournaments').doc(tournamentId);
  const snap = await tournamentRef.get();
  if (!snap.exists) {
    throw new HttpsError('not-found', 'Tournament not found.');
  }

  const updates: Record<string, unknown> = {
    registrationLocked: lock,
    status: lock ? 'registration_closed' : 'registration_open',
    updatedAt: admin.firestore.FieldValue.serverTimestamp(),
  };

  if (!lock && newDeadline) {
    const ms = Date.parse(newDeadline);
    if (Number.isNaN(ms) || ms <= Date.now()) {
      throw new HttpsError(
        'invalid-argument',
        'New registration deadline must be a valid future date.'
      );
    }
    updates.registrationDeadline = new Date(ms).toISOString();
  }

  await tournamentRef.update(updates);

  await writeAuditLog({
    actorUid,
    actorEmail: request.auth?.token.email,
    action: lock ? 'TOURNAMENT_REGISTRATION_LOCKED' : 'TOURNAMENT_REGISTRATION_REOPENED',
    targetUid: actorUid,
    details: { tournamentId, newDeadline: newDeadline ?? null },
  });

  return { success: true, registrationLocked: lock };
});

type MatchStatus = 'Scheduled' | 'Live' | 'Completed' | 'Postponed' | 'Cancelled';
type TieBreakRule = 'super_over' | 'higher_seed' | 'boundary_count' | 'manual_admin_decision';

interface TeamSummary {
  teamId: string;
  teamName: string;
  teamTown: string;
  teamLogoURL: string | null;
}

interface InningsScore {
  runs: number;
  wickets: number;
  overs: string;
}

function assertMatchManager(
  authContext: { uid: string; token: admin.auth.DecodedIdToken } | undefined
) {
  if (!authContext) {
    throw new HttpsError('unauthenticated', 'Authentication is required.');
  }
  const perms = getCallerPermissions(authContext.token);
  const isPro = authContext.token.role === 'pro_admin' || perms.includes('admins.manage');
  if (!isPro && !perms.includes('match.manage') && !perms.includes('tournament.manage')) {
    throw new HttpsError(
      'permission-denied',
      'You need match.manage or tournament.manage permission.'
    );
  }
  return authContext.uid;
}

function getRoundName(roundIndex: number, totalRounds: number): string {
  const fromEnd = totalRounds - roundIndex;
  if (fromEnd === 0) return 'Final';
  if (fromEnd === 1) return 'Semi-final';
  if (fromEnd === 2) return 'Quarter-final';
  if (fromEnd === 3) return 'Round of 16';
  return `Round ${roundIndex}`;
}

/**
 * Generates a complete knockout bracket from approved tournament teams,
 * handling odd team counts with automatic Round 1 byes.
 */
export const generateKnockoutBracket = onCall(async (request) => {
  const actorUid = assertMatchManager(request.auth);
  const { tournamentId, tieBreakRule = 'super_over' } = request.data as {
    tournamentId?: string;
    tieBreakRule?: TieBreakRule;
  };

  if (!tournamentId) {
    throw new HttpsError('invalid-argument', 'tournamentId is required.');
  }

  const validTieBreaks: TieBreakRule[] = [
    'super_over',
    'higher_seed',
    'boundary_count',
    'manual_admin_decision',
  ];
  if (!validTieBreaks.includes(tieBreakRule)) {
    throw new HttpsError('invalid-argument', 'Invalid tie-break rule.');
  }

  const tournamentRef = db.collection('tournaments').doc(tournamentId);
  const tournamentSnap = await tournamentRef.get();
  if (!tournamentSnap.exists) {
    throw new HttpsError('not-found', 'Tournament not found.');
  }

  const tData = tournamentSnap.data()!;
  if (tData.bracketGenerated === true) {
    throw new HttpsError(
      'already-exists',
      'Knockout bracket has already been generated for this tournament.'
    );
  }

  const approvedRegsSnap = await db
    .collection('tournamentRegistrations')
    .where('tournamentId', '==', tournamentId)
    .where('status', '==', 'approved')
    .get();

  if (approvedRegsSnap.size < 2) {
    throw new HttpsError(
      'failed-precondition',
      'At least 2 approved teams are required to generate a knockout bracket.'
    );
  }

  const teams: TeamSummary[] = approvedRegsSnap.docs.map((d) => {
    const r = d.data();
    return {
      teamId: r.teamId,
      teamName: r.teamName,
      teamTown: r.teamTown ?? '',
      teamLogoURL: r.teamLogoURL ?? null,
    };
  });

  // Compute next power of 2 for bracket slots
  let bracketSize = 2;
  while (bracketSize < teams.length) {
    bracketSize *= 2;
  }
  const totalRounds = Math.log2(bracketSize);
  const numByes = bracketSize - teams.length;

  // Build empty match skeleton for all rounds
  const batch = db.batch();
  const matchMap = new Map<string, Record<string, unknown>>();

  for (let r = 1; r <= totalRounds; r++) {
    const matchesInRound = bracketSize / Math.pow(2, r);
    const roundName = getRoundName(r, totalRounds);

    for (let m = 1; m <= matchesInRound; m++) {
      const matchId = `MAT-${tournamentId}-R${r}-M${m}`;
      const nextMatchId =
        r < totalRounds
          ? `MAT-${tournamentId}-R${r + 1}-M${Math.ceil(m / 2)}`
          : null;
      const nextSlot = r < totalRounds ? (m % 2 === 1 ? 'teamA' : 'teamB') : null;

      matchMap.set(matchId, {
        matchId,
        tournamentId,
        tournamentName: tData.tournamentName,
        roundIndex: r,
        roundName,
        matchNumber: m,
        totalRounds,
        nextMatchId,
        nextSlot,
        teamA: null,
        teamB: null,
        isBye: false,
        venue: tData.venue ?? '',
        scheduledAt: tData.tournamentStart
          ? `${String(tData.tournamentStart).slice(0, 10)}T09:30:00+05:30`
          : null,
        overs: Number(tData.overs ?? 20),
        status: 'Scheduled' as MatchStatus,
        inningsA: null,
        inningsB: null,
        resultSummary: '',
        isTied: false,
        tieBreakMethodUsed: null,
        winnerTeamId: null,
        winnerTeamName: null,
        resultConfirmed: false,
        updatedBy: actorUid,
        createdAt: admin.firestore.FieldValue.serverTimestamp(),
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      });
    }
  }

  // Assign Round 1 teams & handle odd team counts with Byes
  const round1Count = bracketSize / 2;
  let teamIdx = 0;

  for (let m = 1; m <= round1Count; m++) {
    const matchId = `MAT-${tournamentId}-R1-M${m}`;
    const matchObj = matchMap.get(matchId)!;

    const teamA = teams[teamIdx++] ?? null;
    // Give byes to the first `numByes` matches in Round 1
    const getsBye = m <= numByes;
    const teamB = getsBye ? null : (teams[teamIdx++] ?? null);

    matchObj.teamA = teamA;
    matchObj.teamB = teamB;

    if (getsBye && teamA) {
      matchObj.isBye = true;
      matchObj.status = 'Completed';
      matchObj.resultConfirmed = true;
      matchObj.winnerTeamId = teamA.teamId;
      matchObj.winnerTeamName = teamA.teamName;
      matchObj.resultSummary = `${teamA.teamName} advanced via Bye`;

      // Auto-advance Bye winner into Round 2 slot
      const nextId = matchObj.nextMatchId as string | null;
      const nextSlot = matchObj.nextSlot as 'teamA' | 'teamB' | null;
      if (nextId && nextSlot && matchMap.has(nextId)) {
        matchMap.get(nextId)![nextSlot] = teamA;
      }
    }
  }

  for (const [matchId, matchObj] of matchMap.entries()) {
    batch.set(db.collection('matches').doc(matchId), matchObj);
  }

  batch.update(tournamentRef, {
    bracketGenerated: true,
    tieBreakRule,
    status: 'ongoing',
    updatedAt: admin.firestore.FieldValue.serverTimestamp(),
  });

  await batch.commit();

  await writeAuditLog({
    actorUid,
    actorEmail: request.auth?.token.email,
    action: 'KNOCKOUT_BRACKET_GENERATED',
    targetUid: actorUid,
    details: {
      tournamentId,
      teamCount: teams.length,
      bracketSize,
      numByes,
      tieBreakRule,
    },
  });

  return {
    success: true,
    totalMatches: matchMap.size,
    totalRounds,
    numByes,
  };
});

/**
 * Authorized admin schedules or updates match venue, Asia/Kolkata time, overs, status, or teams.
 */
export const scheduleMatch = onCall(async (request) => {
  const actorUid = assertMatchManager(request.auth);
  const {
    matchId,
    venue,
    scheduledAt,
    overs,
    status,
    teamA,
    teamB,
  } = request.data as {
    matchId?: string;
    venue?: string;
    scheduledAt?: string;
    overs?: number;
    status?: MatchStatus;
    teamA?: TeamSummary | null;
    teamB?: TeamSummary | null;
  };

  if (!matchId) {
    throw new HttpsError('invalid-argument', 'matchId is required.');
  }

  const matchRef = db.collection('matches').doc(matchId);
  const matchSnap = await matchRef.get();
  if (!matchSnap.exists) {
    throw new HttpsError('not-found', 'Match not found.');
  }

  const existing = matchSnap.data()!;
  if (existing.resultConfirmed === true) {
    throw new HttpsError(
      'failed-precondition',
      'Cannot modify schedule or teams after a match result is confirmed.'
    );
  }

  const updates: Record<string, unknown> = {
    updatedBy: actorUid,
    updatedAt: admin.firestore.FieldValue.serverTimestamp(),
  };

  if (typeof venue === 'string') {
    updates.venue = venue.trim();
  }
  if (typeof scheduledAt === 'string' && scheduledAt.trim()) {
    const parsed = Date.parse(scheduledAt);
    if (Number.isNaN(parsed)) {
      throw new HttpsError('invalid-argument', 'Invalid scheduled date/time.');
    }
    updates.scheduledAt = new Date(parsed).toISOString();
  }
  if (overs !== undefined) {
    const numOvers = Number(overs);
    if (!Number.isFinite(numOvers) || numOvers < 1 || numOvers > 50) {
      throw new HttpsError('invalid-argument', 'Overs must be between 1 and 50.');
    }
    updates.overs = numOvers;
  }
  if (status !== undefined) {
    const validStatuses: MatchStatus[] = [
      'Scheduled',
      'Live',
      'Completed',
      'Postponed',
      'Cancelled',
    ];
    if (!validStatuses.includes(status)) {
      throw new HttpsError('invalid-argument', 'Invalid match status.');
    }
    updates.status = status;
  }

  if (teamA !== undefined || teamB !== undefined) {
    const nextA = teamA !== undefined ? teamA : (existing.teamA as TeamSummary | null);
    const nextB = teamB !== undefined ? teamB : (existing.teamB as TeamSummary | null);
    if (nextA && nextB && nextA.teamId === nextB.teamId) {
      throw new HttpsError(
        'invalid-argument',
        'Team A and Team B cannot be the same team.'
      );
    }
    updates.teamA = nextA;
    updates.teamB = nextB;
  }

  await matchRef.update(updates);

  await writeAuditLog({
    actorUid,
    actorEmail: request.auth?.token.email,
    action: 'MATCH_SCHEDULE_UPDATED',
    targetUid: actorUid,
    details: { matchId, status: updates.status ?? existing.status, venue: updates.venue ?? existing.venue },
  });

  return { success: true };
});

/**
 * Authorized admin enters innings scores, confirms result, logs previous result,
 * and securely advances the winner to the next knockout round (or sets Champion).
 */
export const confirmMatchResult = onCall(async (request) => {
  const actorUid = assertMatchManager(request.auth);
  const {
    matchId,
    inningsA,
    inningsB,
    winnerTeamId,
    isTied = false,
    tieBreakMethodUsed = null,
    resultSummary,
  } = request.data as {
    matchId?: string;
    inningsA?: InningsScore;
    inningsB?: InningsScore;
    winnerTeamId?: string;
    isTied?: boolean;
    tieBreakMethodUsed?: string | null;
    resultSummary?: string;
  };

  if (!matchId || !inningsA || !inningsB || !resultSummary?.trim()) {
    throw new HttpsError(
      'invalid-argument',
      'matchId, both innings scores, and resultSummary are required.'
    );
  }

  if (
    inningsA.runs < 0 ||
    inningsB.runs < 0 ||
    inningsA.wickets < 0 ||
    inningsA.wickets > 10 ||
    inningsB.wickets < 0 ||
    inningsB.wickets > 10
  ) {
    throw new HttpsError('invalid-argument', 'Invalid runs or wickets values.');
  }

  const matchRef = db.collection('matches').doc(matchId);

  const auditPayload = await db.runTransaction(async (tx) => {
    const matchSnap = await tx.get(matchRef);
    if (!matchSnap.exists) {
      throw new HttpsError('not-found', 'Match not found.');
    }

    const matchData = matchSnap.data()!;
    if (matchData.status === 'Cancelled') {
      throw new HttpsError(
        'failed-precondition',
        'Cannot confirm a result for a cancelled match.'
      );
    }

    const teamA = matchData.teamA as TeamSummary | null;
    const teamB = matchData.teamB as TeamSummary | null;
    if (!teamA || !teamB) {
      throw new HttpsError(
        'failed-precondition',
        'Both teams must be assigned before confirming a result.'
      );
    }

    const tournamentRef = db.collection('tournaments').doc(matchData.tournamentId);
    const tournamentSnap = await tx.get(tournamentRef);
    const tournamentRule = tournamentSnap.data()?.tieBreakRule ?? 'super_over';

    let resolvedWinner: TeamSummary | null = null;
    const tiedScores = inningsA.runs === inningsB.runs;

    if (tiedScores) {
      if (!isTied || !winnerTeamId) {
        throw new HttpsError(
          'failed-precondition',
          `Match scores are tied (${inningsA.runs}-${inningsB.runs}). Resolve using the tournament tie-break rule (${tournamentRule}) and select the tie-break winner.`
        );
      }
      if (winnerTeamId === teamA.teamId) resolvedWinner = teamA;
      else if (winnerTeamId === teamB.teamId) resolvedWinner = teamB;
      else throw new HttpsError('invalid-argument', 'Winner must be Team A or Team B.');
    } else {
      const higherTeam = inningsA.runs > inningsB.runs ? teamA : teamB;
      if (winnerTeamId && winnerTeamId !== higherTeam.teamId) {
        throw new HttpsError(
          'invalid-argument',
          'Winner must match the team with the higher innings score.'
        );
      }
      resolvedWinner = higherTeam;
    }

    const previousResult = {
      status: matchData.status,
      inningsA: matchData.inningsA ?? null,
      inningsB: matchData.inningsB ?? null,
      winnerTeamId: matchData.winnerTeamId ?? null,
      resultSummary: matchData.resultSummary ?? '',
      resultConfirmed: Boolean(matchData.resultConfirmed),
    };

    tx.update(matchRef, {
      inningsA,
      inningsB,
      isTied: tiedScores,
      tieBreakMethodUsed: tiedScores ? (tieBreakMethodUsed || tournamentRule) : null,
      winnerTeamId: resolvedWinner.teamId,
      winnerTeamName: resolvedWinner.teamName,
      resultSummary: resultSummary.trim(),
      status: 'Completed',
      resultConfirmed: true,
      updatedBy: actorUid,
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    });

    // Advance winner to next round or crown Champion if Final
    const nextMatchId = matchData.nextMatchId as string | null;
    const nextSlot = matchData.nextSlot as 'teamA' | 'teamB' | null;

    if (nextMatchId && nextSlot) {
      const nextRef = db.collection('matches').doc(nextMatchId);
      tx.update(nextRef, {
        [nextSlot]: resolvedWinner,
        updatedBy: actorUid,
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      });
    } else {
      tx.update(tournamentRef, {
        championTeamId: resolvedWinner.teamId,
        championTeamName: resolvedWinner.teamName,
        championTeamLogoURL: resolvedWinner.teamLogoURL ?? null,
        status: 'completed',
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      });
    }

    return {
      tournamentId: matchData.tournamentId,
      previousResult,
      winnerTeamId: resolvedWinner.teamId,
      winnerTeamName: resolvedWinner.teamName,
    };
  });

  await writeAuditLog({
    actorUid,
    actorEmail: request.auth?.token.email,
    action: 'MATCH_RESULT_CONFIRMED',
    targetUid: actorUid,
    details: {
      matchId,
      tournamentId: auditPayload.tournamentId,
      previousResult: auditPayload.previousResult,
      newWinnerTeamId: auditPayload.winnerTeamId,
      newWinnerTeamName: auditPayload.winnerTeamName,
      resultSummary: resultSummary.trim(),
    },
  });

  return {
    success: true,
    winnerTeamId: auditPayload.winnerTeamId,
    winnerTeamName: auditPayload.winnerTeamName,
  };
});
