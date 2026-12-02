import type { User as FirebaseUser } from 'firebase/auth';

export type UserRole =
  | 'user'
  | 'verification_admin'
  | 'tournament_admin'
  | 'pro_admin';

export type Permission =
  | 'player.verify'
  | 'tournament.create'
  | 'tournament.manage'
  | 'team.verify'
  | 'match.manage'
  | 'users.manage'
  | 'admins.manage'
  | 'system.monitor';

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
  permissions?: Permission[];
  verificationStatus: VerificationStatus;
  eligibleForTeamRegistration?: boolean;
  dateOfBirth?: string;
  phoneNumber?: string;
  hometown?: string;
  cricketRoles?: CricketRole[];
  battingStyle?: string;
  bowlingStyle?: string;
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
  cricketRoles?: CricketRole[];
  battingStyle?: string;
  bowlingStyle?: string;
}

export interface AdminRequest {
  id: string;
  uid: string;
  playerId: string;
  displayName: string;
  email: string;
  requestedRole: 'verification_admin' | 'tournament_admin';
  reason: string;
  status: 'pending' | 'approved' | 'rejected';
  reviewNote?: string;
  reviewedBy?: string;
  createdAt?: unknown;
  reviewedAt?: unknown;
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

export type MatchFormat = 'Knockout' | 'League' | 'Group Stage';

export type TieBreakRule =
  | 'super_over'
  | 'higher_seed'
  | 'boundary_count'
  | 'manual_admin_decision';

export type MatchStatus =
  | 'Scheduled'
  | 'Live'
  | 'Completed'
  | 'Postponed'
  | 'Cancelled';

export interface MatchTeamSummary {
  teamId: string;
  teamName: string;
  teamTown: string;
  teamLogoURL?: string | null;
}

export interface InningsScore {
  runs: number;
  wickets: number;
  overs: string;
}

export interface CricketMatch {
  matchId: string;
  tournamentId: string;
  tournamentName: string;
  roundIndex: number;
  roundName: string;
  matchNumber: number;
  totalRounds: number;
  nextMatchId: string | null;
  nextSlot: 'teamA' | 'teamB' | null;
  teamA: MatchTeamSummary | null;
  teamB: MatchTeamSummary | null;
  isBye: boolean;
  venue: string;
  scheduledAt: string | null;
  overs: number;
  status: MatchStatus;
  inningsA: InningsScore | null;
  inningsB: InningsScore | null;
  resultSummary: string;
  isTied: boolean;
  tieBreakMethodUsed: string | null;
  winnerTeamId: string | null;
  winnerTeamName: string | null;
  resultConfirmed: boolean;
}

export type TournamentStatus =
  | 'upcoming'
  | 'registration_open'
  | 'registration_closed'
  | 'ongoing'
  | 'completed';

export interface Tournament {
  tournamentId: string;
  tournamentName: string;
  logoUrl?: string | null;
  description: string;
  venue: string;
  town: string;
  matchFormat: MatchFormat;
  overs: number;
  maximumTeams: number;
  minimumPlayers: number;
  maximumPlayers: number;
  registrationStart: string;
  registrationDeadline: string;
  tournamentStart: string;
  tournamentEnd: string;
  status: TournamentStatus;
  registrationLocked: boolean;
  registeredTeamsCount: number;
  registeredPlayerUids?: string[];
  bracketGenerated?: boolean;
  tieBreakRule?: TieBreakRule;
  championTeamId?: string | null;
  championTeamName?: string | null;
  championTeamLogoURL?: string | null;
  createdBy: string;
  createdAt?: unknown;
}

export interface TournamentRegistration {
  id: string;
  tournamentId: string;
  tournamentName: string;
  teamId: string;
  teamName: string;
  teamTown: string;
  teamLogoURL?: string | null;
  leaderUid: string;
  leaderName: string;
  rosterSnapshot: TeamRosterMember[];
  rosterUids: string[];
  status: 'pending' | 'approved' | 'rejected';
  rejectionReason?: string;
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
  permissions: Permission[];
  isAdmin: boolean;
  isProAdmin: boolean;
  isTeamLeader: boolean;
  hasPermission: (permission: Permission) => boolean;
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
