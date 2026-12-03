import * as admin from 'firebase-admin';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { onSchedule } from 'firebase-functions/v2/scheduler';

admin.initializeApp();

const db = admin.firestore();
const auth = admin.auth();

type Role = 'pro_admin' | 'admin' | 'team_leader' | 'user';
type VerificationStatus = 'not_verified' | 'pending' | 'verified' | 'rejected';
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
  | 'Under Review'
  | 'Approved'
  | 'Rejected'
  | 'Withdrawn'
  | 'Disqualified';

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

  if (!playerId || (status !== 'verified' && status !== 'rejected' && status !== 'not_verified')) {
    throw new HttpsError('invalid-argument', 'Valid playerId and status are required.');
  }

  const publicRef = db.collection('publicPlayers').doc(playerId);
  const publicSnap = await publicRef.get();
  if (!publicSnap.exists) throw new HttpsError('not-found', 'Player not found.');

  const pData = publicSnap.data()!;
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

  if (!teamId || (status !== 'verified' && status !== 'rejected' && status !== 'not_verified')) {
    throw new HttpsError('invalid-argument', 'Valid teamId and status are required.');
  }

  await db.collection('teams').doc(teamId).update({
    verificationStatus: status,
    verificationNote: typeof reason === 'string' ? reason.trim() : '',
    verifiedBy: actorUid,
    updatedAt: admin.firestore.FieldValue.serverTimestamp(),
  });

  await writeAuditLog({
    actorUid,
    actorEmail: request.auth?.token.email,
    action: `ADMIN_TEAM_${status.toUpperCase()}`,
    targetId: teamId,
    details: { reason: reason ?? '' },
  });

  return { success: true, status };
});

export const manageTeamRoster = onCall(async (request) => {
  const actorUid = assertTeamLeader(request.auth);
  const callerIsAdmin = isCallerAdmin(request.auth!.token);
  const { teamId, playerId, action } = (request.data ?? {}) as {
    teamId?: string;
    playerId?: string;
    action?: 'add' | 'remove';
  };

  if (!teamId || !playerId || (action !== 'add' && action !== 'remove')) {
    throw new HttpsError('invalid-argument', 'teamId, playerId, and action are required.');
  }

  const teamRef = db.collection('teams').doc(teamId);
  const teamSnap = await teamRef.get();
  if (!teamSnap.exists) throw new HttpsError('not-found', 'Team not found.');

  const teamData = teamSnap.data()!;
  if (!callerIsAdmin && teamData.leaderUid !== actorUid) {
    throw new HttpsError('permission-denied', 'You can only manage your assigned team.');
  }

  const playerSnap = await db.collection('publicPlayers').doc(playerId).get();
  if (!playerSnap.exists) throw new HttpsError('not-found', 'Player profile not found.');
  const pData = playerSnap.data()!;

  const roster = Array.isArray(teamData.roster) ? [...teamData.roster] : [];
  const rosterUids = Array.isArray(teamData.rosterUids) ? [...teamData.rosterUids] : [];
  const now = admin.firestore.FieldValue.serverTimestamp();

  if (action === 'add') {
    if (pData.teamId && pData.teamId !== teamId) {
      throw new HttpsError(
        'already-exists',
        `${pData.displayName} is already assigned to another community team (${pData.teamName ?? pData.teamId}).`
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
    await db.collection('publicPlayers').doc(playerId).update({
      teamId,
      teamName: teamData.name,
      updatedAt: now,
    });
  } else {
    if (!callerIsAdmin) {
      const approvedApps = await db
        .collection('tournamentApplications')
        .where('teamId', '==', teamId)
        .where('status', '==', 'Approved')
        .limit(1)
        .get();
      if (!approvedApps.empty) {
        throw new HttpsError(
          'failed-precondition',
          'Cannot remove players while your team has an approved tournament roster. Contact Pro Admin for an exception.'
        );
      }
    }
    const nextRoster = roster.filter((m: { playerId: string }) => m.playerId !== playerId);
    const nextUids = rosterUids.filter((id: string) => id !== pData.uid);
    await teamRef.update({ roster: nextRoster, rosterUids: nextUids, updatedAt: now });
    await db.collection('publicPlayers').doc(playerId).update({
      teamId: null,
      teamName: null,
      updatedAt: now,
    });
    return { success: true };
  }

  await teamRef.update({ roster, rosterUids, updatedAt: now });
  return { success: true };
});

export const leaderUpdateTeam = onCall(async (request) => {
  const actorUid = assertTeamLeader(request.auth);
  const callerIsAdmin = isCallerAdmin(request.auth!.token);
  const { teamId, name, town, description, logoURL, submitForVerification } =
    (request.data ?? {}) as {
      teamId?: string;
      name?: string;
      town?: string;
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

  const updates: Record<string, unknown> = {
    updatedAt: admin.firestore.FieldValue.serverTimestamp(),
  };
  if (typeof name === 'string' && name.trim().length >= 2) updates.name = name.trim();
  if (typeof town === 'string' && town.trim().length >= 2) updates.town = town.trim();
  if (typeof description === 'string') updates.description = description.trim();
  if (logoURL !== undefined) updates.logoURL = logoURL;
  if (submitForVerification) updates.verificationStatus = 'pending';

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
    format?: TournamentFormat;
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
    format,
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
      .where('status', 'in', ['Submitted', 'Under Review', 'Approved'])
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
  const { tournamentId, teamId, rosterPlayerIds } = (request.data ?? {}) as {
    tournamentId?: string;
    teamId?: string;
    rosterPlayerIds?: string[];
  };

  if (!tournamentId || !teamId) {
    throw new HttpsError('invalid-argument', 'tournamentId and teamId are required.');
  }

  const tournamentRef = db.collection('tournaments').doc(tournamentId);
  const teamRef = db.collection('teams').doc(teamId);

  const result = await db.runTransaction(async (tx) => {
    const [tSnap, teamSnap] = await Promise.all([tx.get(tournamentRef), tx.get(teamRef)]);
    if (!tSnap.exists) throw new HttpsError('not-found', 'Tournament not found.');
    if (!teamSnap.exists) throw new HttpsError('not-found', 'Team not found.');

    const t = tSnap.data()!;
    const team = teamSnap.data()!;

    if (team.leaderUid !== actorUid && !isCallerAdmin(request.auth!.token)) {
      throw new HttpsError('permission-denied', 'You can only apply with your assigned team.');
    }

    const nowMs = Date.now();
    const openMs = Date.parse(t.registrationOpenAt);
    const closeMs = Date.parse(t.registrationCloseAt);
    const lockMs = Date.parse(t.rosterLockAt);

    if (!t.isPublished || t.status === 'Draft' || t.status === 'Cancelled') {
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
      throw new HttpsError('failed-precondition', 'Maximum team slots have been filled.');
    }
    if (t.requireVerifiedTeam && team.verificationStatus !== 'verified') {
      throw new HttpsError(
        'failed-precondition',
        'This tournament requires your team to be Community Verified first.'
      );
    }

    const fullRoster = Array.isArray(team.roster) ? team.roster : [];
    const selectedRoster =
      Array.isArray(rosterPlayerIds) && rosterPlayerIds.length > 0
        ? fullRoster.filter((m: { playerId: string }) => rosterPlayerIds.includes(m.playerId))
        : fullRoster;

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

    const activeAppsSnap = await tx.get(
      db
        .collection('tournamentApplications')
        .where('tournamentId', '==', tournamentId)
        .where('status', 'in', ['Submitted', 'Under Review', 'Approved'])
    );

    const selectedUids = selectedRoster.map((m: { uid: string }) => m.uid);
    const conflictNames: string[] = [];

    for (const appDoc of activeAppsSnap.docs) {
      const appData = appDoc.data();
      if (appData.teamId === teamId) {
        throw new HttpsError(
          'already-exists',
          'Your team already has an active application for this tournament.'
        );
      }
      const otherUids = Array.isArray(appData.rosterUids) ? (appData.rosterUids as string[]) : [];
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

    const appRef = db.collection('tournamentApplications').doc();
    tx.set(appRef, {
      applicationId: appRef.id,
      tournamentId,
      tournamentName: t.tournamentName,
      teamId,
      teamName: team.name,
      teamTown: team.town,
      teamLogoURL: team.logoURL ?? null,
      teamVerificationStatus: team.verificationStatus ?? 'not_verified',
      leaderUid: actorUid,
      leaderName: team.leaderName ?? '',
      roster: selectedRoster,
      rosterUids: selectedUids,
      eligibilityPassed: true,
      status: 'Submitted' as ApplicationStatus,
      rejectionReason: '',
      submittedAt: admin.firestore.FieldValue.serverTimestamp(),
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    });

    return { applicationId: appRef.id };
  });

  await writeAuditLog({
    actorUid,
    actorEmail: request.auth?.token.email,
    action: 'TOURNAMENT_APPLICATION_SUBMITTED',
    targetId: result.applicationId,
    details: { tournamentId, teamId },
  });

  return { success: true, applicationId: result.applicationId };
});

/**
 * Pro Admin reviews, approves, rejects, or disqualifies a tournament application.
 */
export const proAdminReviewApplication = onCall(async (request) => {
  const actorUid = assertProAdmin(request.auth);
  const { applicationId, decision, reason, exceptionReason } = (request.data ?? {}) as {
    applicationId?: string;
    decision?: 'Under Review' | 'Approved' | 'Rejected' | 'Disqualified';
    reason?: string;
    exceptionReason?: string;
  };

  if (
    !applicationId ||
    (decision !== 'Under Review' &&
      decision !== 'Approved' &&
      decision !== 'Rejected' &&
      decision !== 'Disqualified')
  ) {
    throw new HttpsError('invalid-argument', 'Valid applicationId and decision are required.');
  }

  const cleanReason = typeof reason === 'string' ? reason.trim() : '';
  if ((decision === 'Rejected' || decision === 'Disqualified') && cleanReason.length < 5) {
    throw new HttpsError(
      'invalid-argument',
      'A reason (at least 5 characters) is required when rejecting or disqualifying.'
    );
  }

  const appRef = db.collection('tournamentApplications').doc(applicationId);

  const info = await db.runTransaction(async (tx) => {
    const appSnap = await tx.get(appRef);
    if (!appSnap.exists) throw new HttpsError('not-found', 'Application not found.');
    const appData = appSnap.data()!;
    const prevStatus = appData.status as ApplicationStatus;

    const tRef = db.collection('tournaments').doc(appData.tournamentId);
    const tSnap = await tx.get(tRef);
    if (!tSnap.exists) throw new HttpsError('not-found', 'Tournament not found.');
    const tData = tSnap.data()!;

    const existingPlayerUids = Array.isArray(tData.registeredPlayerUids)
      ? (tData.registeredPlayerUids as string[])
      : [];
    const appUids = Array.isArray(appData.rosterUids) ? (appData.rosterUids as string[]) : [];

    if (decision === 'Approved' && prevStatus !== 'Approved') {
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

      tx.update(tRef, {
        registeredTeamsCount: admin.firestore.FieldValue.increment(1),
        registeredPlayerUids: [...existingPlayerUids, ...appUids],
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      });
    } else if (
      (decision === 'Rejected' || decision === 'Disqualified') &&
      prevStatus === 'Approved'
    ) {
      // Remove team & its players from approved tournament participant list
      const nextUids = existingPlayerUids.filter((u) => !appUids.includes(u));
      tx.update(tRef, {
        registeredTeamsCount: admin.firestore.FieldValue.increment(-1),
        registeredPlayerUids: nextUids,
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      });
    }

    tx.update(appRef, {
      status: decision,
      rejectionReason: cleanReason,
      reviewedBy: actorUid,
      reviewedAt: admin.firestore.FieldValue.serverTimestamp(),
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    });

    return { appData, prevStatus };
  });

  await writeAuditLog({
    actorUid,
    actorEmail: request.auth?.token.email,
    action: `PRO_ADMIN_APPLICATION_${decision.toUpperCase().replace(' ', '_')}`,
    targetId: applicationId,
    details: {
      tournamentId: info.appData.tournamentId,
      teamId: info.appData.teamId,
      previousStatus: info.prevStatus,
      reason: cleanReason,
      exceptionReason: exceptionReason ?? null,
    },
  });

  return { success: true, status: decision };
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

  if (appData.status !== 'Submitted' && appData.status !== 'Under Review') {
    throw new HttpsError(
      'failed-precondition',
      'Only Submitted or Under Review applications can be withdrawn.'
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
