import type { User as FirebaseUser } from 'firebase/auth';

export type UserRole = 'user' | 'team_leader' | 'admin' | 'pro_admin';

export type VerificationStatus =
  | 'not_verified'
  | 'not_requested'
  | 'pending'
  | 'verified'
  | 'rejected'
  | 'resubmission_required';

export type AadhaarVerificationStatus =
  | 'not_submitted'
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
  username?: string;
  gameName?: string;
  displayName: string;
  email: string;
  photoURL?: string | null;
  photoPublicId?: string | null;
  role: UserRole;
  canVerifyAadhaar?: boolean;
  isTeamLeader?: boolean;
  isActive?: boolean;
  verificationStatus: VerificationStatus;
  verificationNote?: string;
  verificationSubmittedAt?: string;
  verificationConsentAccepted?: boolean;
  aadhaarStatus?: AadhaarVerificationStatus;
  aadhaarLast4?: string;
  aadhaarPrivateNote?: string;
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
  username?: string;
  gameName?: string;
  displayName: string;
  photoURL?: string | null;
  age?: number | null;
  hometown?: string;
  cricketRoles?: CricketRole[];
  battingStyle?: string;
  bowlingStyle?: string;
  teamId?: string | null;
  teamName?: string | null;
  matchesPlayed?: number;
  totalRuns?: number;
  totalWickets?: number;
  isAdminCreated?: boolean;
  isActive?: boolean;
  verificationStatus: VerificationStatus;
  updatedAt?: unknown;
}

export interface EditableProfileFields {
  displayName?: string;
  username?: string;
  gameName?: string;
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

export interface TeamLeaderRequest {
  uid: string;
  playerId: string;
  displayName: string;
  email: string;
  proposedTeamName: string;
  town: string;
  reason: string;
  status: 'pending' | 'approved' | 'rejected';
  reviewerNote?: string;
  submittedAt: string;
  reviewedAt?: string;
}

export interface TeamRosterMember {
  uid: string;
  playerId: string;
  displayName: string;
  photoURL?: string | null;
  hometown?: string;
  cricketRoles?: CricketRole[];
  isAdminCreated?: boolean;
  verificationStatus?: VerificationStatus;
  joinedAt: string;
}

export interface CricketTeam {
  id: string;
  name: string;
  town: string;
  description?: string;
  logoURL?: string | null;
  leaderUid: string;
  leaderPlayerId: string;
  leaderName: string;
  roster: TeamRosterMember[];
  rosterUids: string[];
  verificationStatus: VerificationStatus;
  verificationNote?: string;
  aadhaarStatus?: AadhaarVerificationStatus;
  aadhaarLast4?: string;
  aadhaarPrivateNote?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type TournamentFormat = 'Knockout' | 'League' | 'Friendly';

export type TournamentStatus =
  | 'Draft'
  | 'Upcoming'
  | 'Registration Open'
  | 'Registration Closed'
  | 'Under Review'
  | 'Teams Confirmed'
  | 'Completed'
  | 'Cancelled';

export interface Tournament {
  tournamentId: string;
  tournamentName: string;
  description: string;
  bannerUrl?: string | null;
  location: string;
  format: TournamentFormat;
  maxTeams: number;
  minPlayers: number;
  maxPlayers: number;
  registrationOpenAt: string;
  registrationCloseAt: string;
  teamVerificationDeadline: string;
  finalRosterDeadline: string;
  rosterLockAt: string;
  tournamentStartDate: string;
  tournamentEndDate: string;
  requireVerifiedTeam: boolean;
  requireVerifiedPlayers: boolean;
  eligibilityNotes?: string;
  status: TournamentStatus;
  isPublished: boolean;
  registeredTeamsCount: number;
  registeredPlayerUids?: string[];
  registrationLocked: boolean;
  rosterLocked: boolean;
  createdBy: string;
  createdAt?: unknown;
}

export type ApplicationStatus =
  | 'Draft'
  | 'Submitted'
  | 'Under Review'
  | 'Approved'
  | 'Rejected'
  | 'Withdrawn'
  | 'Disqualified';

export interface TournamentApplication {
  applicationId: string;
  tournamentId: string;
  tournamentName: string;
  teamId: string;
  teamName: string;
  teamTown: string;
  teamLogoURL?: string | null;
  teamVerificationStatus: VerificationStatus;
  leaderUid: string;
  leaderName: string;
  roster: TeamRosterMember[];
  rosterUids: string[];
  eligibilityPassed: boolean;
  status: ApplicationStatus;
  rejectionReason?: string;
  submittedAt?: unknown;
}

export interface SiteConfig {
  websiteName: string;
  welcomeMessage: string;
  aboutText: string;
  termsText: string;
}

export interface AuthContextValue {
  user: FirebaseUser | null;
  profile: UserProfile | null;
  loading: boolean;
  isFirebaseConfigured: boolean;
  claimRole: UserRole;
  isProAdmin: boolean;
  isAdmin: boolean;
  isAadhaarVerifier: boolean;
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
  deleteAccount: (password?: string) => Promise<void>;
}

export interface NotificationItem {
  id: string;
  title: string;
  message: string;
  time: string;
  read: boolean;
  accent?: 'emerald' | 'teal' | 'blue';
}
