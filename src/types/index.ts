import type { User as FirebaseUser } from 'firebase/auth';

export type UserRole = 'user' | 'team_leader' | 'admin';

export type VerificationStatus =
  | 'not_requested'
  | 'pending'
  | 'under_review'
  | 'verified'
  | 'rejected'
  | 'resubmission_required';

export type CricketRole =
  | 'Batsman'
  | 'Bowler'
  | 'All-rounder'
  | 'Wicketkeeper'
  | 'Spinner';

export interface UserProfile {
  uid: string;
  playerId: string;
  displayName: string;
  email: string;
  photoURL?: string | null;
  photoPublicId?: string | null;
  role: UserRole;
  isTeamLeader?: boolean;
  verificationStatus: VerificationStatus;
  eligibleForTeamRegistration?: boolean;
  dateOfBirth?: string;
  phoneNumber?: string;
  hometown?: string;
  nationality?: string;
  cricketRoles?: CricketRole[];
  battingStyle?: string;
  bowlingStyle?: string;
  matchesPlayed?: number;
  totalRuns?: number;
  totalWickets?: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PublicPlayerProfile {
  uid: string;
  playerId: string;
  displayName: string;
  photoURL?: string | null;
  hometown?: string;
  cricketRoles?: CricketRole[];
  battingStyle?: string;
  bowlingStyle?: string;
  verificationStatus: VerificationStatus;
  updatedAt?: unknown;
}

export interface EditableProfileFields {
  displayName?: string;
  photoURL?: string | null;
  photoPublicId?: string | null;
  dateOfBirth?: string;
  phoneNumber?: string;
  hometown?: string;
  nationality?: string;
  cricketRoles?: CricketRole[];
  battingStyle?: string;
  bowlingStyle?: string;
}

export interface VerificationHistoryEntry {
  status: VerificationStatus;
  actorUid: string;
  actorEmail?: string;
  note?: string;
  timestamp: string;
}

export interface VerificationRequest {
  id: string;
  uid: string;
  playerId: string;
  displayName: string;
  email: string;
  phoneNumber: string;
  dateOfBirth: string;
  photoURL?: string | null;
  hometown: string;
  cricketRoles: CricketRole[];
  battingStyle: string;
  bowlingStyle: string;
  notes?: string;
  status: VerificationStatus;
  rejectionReason?: string;
  reviewedBy?: string;
  reviewerEmail?: string;
  submittedAt?: unknown;
  reviewedAt?: unknown;
  history?: VerificationHistoryEntry[];
}

export interface VerifiedPlayerRecord {
  uid: string;
  playerId: string;
  displayName: string;
  photoURL?: string | null;
  hometown?: string;
  cricketRoles?: CricketRole[];
  battingStyle?: string;
  bowlingStyle?: string;
}

export interface TeamLeaderRequest {
  id: string;
  uid: string;
  playerId: string;
  displayName: string;
  email: string;
  town: string;
  reason: string;
  status: 'pending' | 'approved' | 'rejected';
  reviewNote?: string;
  createdAt?: unknown;
}

export interface TeamRosterMember {
  uid: string;
  playerId: string;
  displayName: string;
  photoURL?: string | null;
  hometown?: string;
  cricketRoles?: CricketRole[];
  joinedAt: string;
}

export type TeamRegistrationStatus = 'draft' | 'pending_review' | 'approved' | 'rejected';

export interface CricketTeam {
  id: string;
  name: string;
  town: string;
  logoURL?: string | null;
  logoPublicId?: string | null;
  leaderUid: string;
  leaderPlayerId: string;
  leaderName: string;
  roster: TeamRosterMember[];
  rosterUids: string[];
  registrationStatus: TeamRegistrationStatus;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface TeamInvitation {
  id: string;
  teamId: string;
  teamName: string;
  teamTown: string;
  teamLogoURL?: string | null;
  leaderUid: string;
  leaderName: string;
  targetUid: string;
  targetPlayerId: string;
  targetName: string;
  targetPhotoURL?: string | null;
  status: 'pending' | 'accepted' | 'declined';
  createdAt?: unknown;
}

export interface AuditLogEntry {
  id: string;
  action: string;
  actorEmail?: string;
  targetUid?: string;
  details?: Record<string, unknown>;
  createdAt?: string | null;
}

export interface AuthContextValue {
  user: FirebaseUser | null;
  profile: UserProfile | null;
  loading: boolean;
  isFirebaseConfigured: boolean;
  claimRole: UserRole;
  isAdmin: boolean;
  isTeamLeader: boolean;
  hasPermission: (permission: string) => boolean;
  refreshClaims: () => Promise<void>;
  login: (email: string, password: string) => Promise<void>;
  loginWithGoogle: () => Promise<void>;
  register: (params: {
    displayName: string;
    email: string;
    password: string;
  }) => Promise<void>;
  logout: () => Promise<void>;
  updateUserProfile: (updates: EditableProfileFields) => Promise<void>;
}

export interface NotificationItem {
  id: string;
  title: string;
  message: string;
  time: string;
  read: boolean;
  accent?: 'emerald' | 'teal' | 'blue';
}
