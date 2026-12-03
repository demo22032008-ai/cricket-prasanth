# Cricket Community Website (`CricPulse`)

A full-stack **React 19, TypeScript, Tailwind CSS v4, and Firebase** platform for cricket community management—featuring a mobile-first dark sports UI, verified player identities, restricted Aadhaar verification, Team Leader squad workflows, **Manual UPI QR code payments with Admin verification**, and Pro Admin tournament management.

---

## Tech Stack

- **Frontend:** React 19, TypeScript (`~5.7.2`), Vite 6, Tailwind CSS v4, React Router v7, Framer Motion, Lucide Icons, `qrcode.react`
- **Backend / Database:** Firebase Authentication (Google + Email/Password), Cloud Firestore (`experimentalForceLongPolling`), Firebase Storage, Firebase Cloud Functions v2 (with Firestore rule-backed Spark-plan fallbacks where permitted)
- **Media Uploads:** Cloudinary unsigned uploads (`src/config/cloudinary.ts`) for profile photos, team logos, tournament banners, and Admin/Tournament UPI QR codes
- **Private Proofs:** Firebase Storage (`privateAadhaar/`, `privatePayments/`) with compressed private Firestore fallbacks

---

## Design System & Navigation Architecture

- **Visual Theme:** Dark navy canvas (`#020B16`), glassmorphism cards (`#071526` / `#0B1B30`), glowing emerald (`#00E6A0` / `#00FFC3`) primary accents, light/dark toggle (`ThemeContext`), and custom stadium hero banners in `public/images/`.
- **Single Primary Navigation (`DashboardLayout`):**
  - **Desktop (`lg:`+):** Persistent sticky left `Sidebar` with active-route highlights and role-based links (`Admin Panel`, `Pro Admin Panel`, `Team Leader Panel`).
  - **Sticky Top Header (`Navbar`):** Hamburger drawer toggle (mobile), glowing trophy icon + two-line `Cricket / Community` brand, `ThemeToggle`, `NotificationBell` (with unread count), and user avatar dropdown menu (`My Profile`, Admin/Pro Admin shortcuts, `Sign Out`). No duplicate horizontal page link bar.
  - **Mobile (`< lg`):** Slide-out `Sidebar` drawer + fixed 4-item bottom navigation bar (`Home`, `Search`, `Tournaments`, `Profile`) with safe-area padding (`pb-safe`).

---

## Application Routes (`src/App.tsx`)

| Route | Component | Access | Purpose |
| :--- | :--- | :--- | :--- |
| `/` | `HomePage` | Public | Hero carousel, live Firestore stats, Featured Teams strip, Upcoming Tournaments cards, Join Community CTA, About & Terms summary |
| `/login` | `LoginPage` | Public | Email/Password & Google Sign-In |
| `/register` | `RegisterPage` | Public | Account creation & auto player profile bootstrap |
| `/players` | `PlayersPage` | Public | Search Players by Name, Username, Player ID, or Game ID; filter by Game, Team & Verified status |
| `/player/:playerId` | `PublicPlayerPage` | Public | View-only sanitized player profile, stats, tournament history & `DigitalPlayerCard` QR |
| `/teams` | `TeamManagementPage` | Public / Leader | Community teams directory + Team Leader squad creation, Manual UPI QR fee payment, invitations & verification submission |
| `/team/:teamId` | `PublicTeamPage` | Public | Public team profile, verified squad roster & approved tournament history |
| `/tournaments` | `TournamentsPage` | Public | Published tournaments directory |
| `/tournaments/:tournamentId` | `TournamentDetailPage` | Public / Leader | Tournament schedule/deadlines, per-tournament Manual UPI QR registration payment & squad application |
| `/about` | `AboutPage` | Public | Community About information (`siteConfig/public`) |
| `/terms` | `TermsPage` | Public | Community Terms and Conditions (`siteConfig/public`) |
| `/mobile-card` | `MobileProfileCardPage` | Public | Compact dark glassmorphism mobile player card preview |
| `/profile` | `ProfilePage` | Protected | Clean 3-tab Player Profile Dashboard (`Profile`, `Teams`, `Stats`), verification details, private Aadhaar submission, correction requests & Delete Account |
| `/admin` | `AdminDashboardPage` | Admin | Player verifications, Team Leader requests, Teams, Membership requests, Team Payment verification, Private Aadhaar queue, Verification History & Global QR/Site Settings |
| `/pro-admin` | `ProAdminDashboardPage` | Pro Admin | Tournament create/edit/publish/lock, per-tournament UPI QR configuration, Tournament Payment Verification, Application Roster review & One-Click Role Switcher |

---

## User Roles & Permissions

| Role | Capabilities & Restrictions |
| :--- | :--- |
| **User / Player (`user`)** | Complete profile, submit profile verification & optional private Aadhaar verification, search players/teams, respond to team invitations, apply to **Become a Team Leader** once verified, submit verified-profile **Request Correction**, or permanently **Delete Account** (re-auth + anonymize). |
| **Team Leader (`team_leader`)** | All Player permissions + create team draft, submit **Manual UPI QR Team Creation Fee**, invite **Verified players only** (enforcing one active team per player), submit team for Admin verification, pay **per-tournament registration QR fee**, and submit tournament rosters. Cannot view other users' private contact details, DOB, or Aadhaar documents. |
| **Normal Admin (`admin`)** | Status-driven player review (**Verify**, **Request Resubmission**, **Reject**, **Edit**, **Deactivate/Reactivate**), inspect full user details (`PrivateUserInspectorModal`), review private Aadhaar submissions when `canVerifyAadhaar` is enabled (`AadhaarReviewPanel`), approve/reject **Team Leader Requests**, approve/reject **Team Creation Payments** and **Teams**, resolve player removal/transfer requests, audit `auditLogs`, and configure global `siteConfig/public` (including **Team Creation Fee & Official Admin UPI QR**). |
| **Pro Admin (`pro_admin`)** | Full Tournament Organizer & highest administrative control: create/edit/publish/lock tournaments (Asia/Kolkata IST deadlines), configure **per-tournament registration fee & UPI QR**, review/approve/reject/request resubmission for **Tournament Registration Payments**, inspect full player & Aadhaar details for tournament eligibility, approve/reject/disqualify applications, manage player verification actions, and switch user roles with one click (**User**, **Team Leader**, **Admin**, **Admin + Aadhaar**, **Pro Admin**). |

---

## End-to-End Workflows

```mermaid
flowchart TD
  A["1. Sign In / Register (/login, /register)"] --> B["2. Complete Profile & Stats (/profile)"]
  B --> C["3. Submit Identity Verification & Optional Private Aadhaar"]
  C --> D["4. Normal Admin Review (/admin)"]
  D -->|Approved| E["Verified Player (Profile Locked; Correction Request / Delete Available)"]
  E --> F["5. Apply to Become Team Leader (TeamLeaderRequestCard)"]
  F --> G["6. Normal Admin Approves Team Leader (/admin)"]
  G --> H["7. Create Team Draft & Scan Global Admin UPI QR (/teams)"]
  H --> I["Submit UTR + Private Payment Screenshot -> Status: submitted"]
  I --> J["8. Normal Admin Verifies Screenshot & Approves Payment (/admin)"]
  J --> K["Team Activated -> Invite Verified Players & Submit Team for Verification"]
  K --> L["9. Team Admin-Verified (/admin)"]
  L --> M["10. Pro Admin Creates Tournament & Uploads Tournament UPI QR (/pro-admin)"]
  L --> N["11. Team Leader Scans Tournament QR & Submits UTR + Screenshot (/tournaments/:id)"]
  N --> O["12. Pro Admin Approves Payment & Squad Application (/pro-admin)"]
  O --> P["Team Confirmed in Tournament"]
```

### Detailed Feature Breakdown

1. **Profile Verification, Locking & Privacy (`/profile`, `/player/:playerId`)**
   - Unverified players can edit details and upload a profile photo to Cloudinary.
   - `PlayerVerificationCard` displays a collapsible **Verification Details** section (collapsed by default once verified).
   - `AadhaarVerificationCard` lets players optionally submit Masked (last 4 digits) or Full 12-digit Aadhaar with private Front/Back images; once verified, it shows `"Aadhaar verification completed."` with a single `Verified` badge and exposes zero Aadhaar numbers, URLs, or images.
   - Once `verificationStatus === 'verified'`:
     - All edit/photo upload controls are hidden on `ProfilePage` and blocked in `AuthContext` + `firestore.rules`.
     - Players see one compact lock notice and can submit `profileCorrectionRequests` or trigger **Delete Account** (re-authentication + anonymization while preserving historical tournament records).
   - `AdminDashboardPage` and `ProAdminDashboardPage` share `PlayerActionButtons` so available actions (`Verify`, `Reject`, `Resubmit`, `Edit`, `Deactivate/Reactivate`, `View Details`) match the player's exact status.

2. **Manual UPI QR Payment System (Zero Third-Party Gateways)**
   - **Team Creation Fee (Global Admin QR):** Configured in `AdminDashboardPage` (`Settings / Content` tab -> `siteConfig/public`). Team Leaders scan the Admin QR on `/teams`, upload a private screenshot (`privatePayments/teams/{uid}/...`), enter UTR/Transaction ID, and submit (`teamPayments` status `submitted`). Admin verifies the screenshot in `Team Payments` before activating the team (`teamStatus: 'Active'`, `paymentStatus: 'approved'`).
   - **Tournament Registration Fee (Per-Tournament QR):** Configured per tournament in `ProAdminDashboardPage` (`Tournament Payment Details`). If a paid tournament has no `paymentQrUrl`, payment submission is blocked with a clear notice. Team Leaders scan that tournament's QR on `/tournaments/:tournamentId`, upload a private screenshot (`privatePayments/tournaments/{uid}/...`), and submit (`tournamentPayments`). Pro Admins review and approve/reject/request resubmission in `Tournament Payment Verification` before tournament roster confirmation.
   - **Duplicate UTR Protection:** Both Cloud Functions and client transactions atomically reserve `usedTransactionIds/{normalizedUtr}` so the same UTR / Transaction ID cannot be reused across payments.
   - **Payment Statuses:** `not_paid | submitted | under_review | approved | rejected | resubmission_required`.

---

## Firestore Collections, Storage & Security Rules

### Firestore Collections (`firestore.rules`)
- `siteConfig/{docId}` — Public site text (`websiteName`, `welcomeMessage`, `aboutText`, `termsText`) and global team creation fee/QR settings (`teamCreationFeeInr`, `teamCreationQrUrl`, `teamCreationPaymentInstructions`).
- `users/{userId}` — Private user profile, role flags (`role`, `canVerifyAadhaar`), verification status, and statistics (readable only by owner, Admin, or Pro Admin).
- `publicPlayers/{playerId}` — Public sanitized player fields + computed `age` (never exposes email, phone, DOB, or Aadhaar).
- `profileCorrectionRequests/{requestId}` — Correction requests from verified players to Admin.
- `teams/{teamId}` — Team metadata, roster array (`rosterUids`), lifecycle status (`teamStatus`), `paymentStatus`, and `verificationStatus`.
- `teamPayments/{paymentId}` — Team Creation Fee manual UPI submissions and review metadata.
- `tournamentPayments/{paymentId}` — Per-tournament registration manual UPI submissions and review metadata.
- `usedTransactionIds/{txKey}` — Normalized UTR registry preventing duplicate Transaction IDs.
- `teamInvitations/{invitationId}` — Squad invitations from Team Leaders to Verified players.
- `teamMembershipRequests/{requestId}` — Player removal and one-active-team transfer requests for Admin review.
- `teamLeaderRequests/{requestId}` — Verified player requests to become Team Leaders.
- `tournaments/{tournamentId}` — Tournament metadata, IST deadlines, fee, QR URL, instructions, and state flags.
- `tournamentApplications/{applicationId}` — Team roster applications, `paymentStatus`, and review decisions.
- `notifications/{notificationId}` — User notifications consumed by `NotificationBell`.
- `auditLogs/{logId}` — Immutable admin/verifier action audit trail (including private Aadhaar view logging).
- `privateAadhaarVerifications/{userId}` — Strictly restricted Aadhaar records (owner create/read while not verified; authorized Verification Admin / Pro Admin review).

### Firebase Storage (`storage.rules`)
- `privateAadhaar/{userId}/{fileName}` — Readable by owner or authorized Verifier/Pro Admin (`image/*`, `<= 5 MB`).
- `privatePayments/{scope}/{ownerUid}/{fileName}` — Restricted payment screenshots readable by `ownerUid`, `admin`, `pro_admin`, or `tournament_admin` (`image/*`, `<= 5 MB`).

---

## Cloud Functions v2 Reference (`functions/src/index.ts`)

| Category | Exported Functions |
| :--- | :--- |
| **Players & Verification** | `submitPlayerVerification`, `adminCreatePlayerProfile`, `adminUpdatePlayerProfile`, `adminVerifyPlayer` |
| **Teams & Membership** | `adminManageTeam`, `adminVerifyTeam`, `leaderUpdateTeam`, `manageTeamRoster`, `reviewTeamLeaderRequest`, `sendTeamInvitation`, `cancelTeamInvitation`, `respondTeamInvitation`, `submitTeamMembershipChangeRequest`, `adminReviewMembershipRequest` |
| **Manual UPI QR Payments** | `submitTeamCreationPayment`, `adminReviewTeamPayment`, `submitTournamentPayment`, `proAdminReviewTournamentPayment` |
| **Tournaments & Applications** | `proAdminUpsertTournament`, `proAdminSetTournamentState`, `applyTeamToTournament`, `withdrawTournamentApplication`, `proAdminReviewApplication` |
| **Private Aadhaar & Retention** | `submitAadhaarVerification`, `listAadhaarVerifications`, `getAadhaarVerificationDetail`, `reviewAadhaarVerification`, `deleteMyAadhaarDocuments`, `purgeExpiredAadhaarDocuments` (`onSchedule('every 24 hours')`) |
| **Role Management** | `proAdminSetUserRole` |

---

## Project Structure

```text
├── .env.example                            # Firebase & Cloudinary environment variable template
├── firebase.json                           # Hosting, Firestore, Storage & Functions config
├── firestore.rules                         # Security rules (verified lock, Aadhaar, payments, roles)
├── firestore.indexes.json                  # Composite indexes
├── storage.rules                           # Restricted Storage rules (privateAadhaar, privatePayments)
├── public/images/
│   ├── hero-cricket-1.jpg                  # Hero slide 1 (stadium + batsman)
│   ├── hero-cricket-2.jpg                  # Hero slide 2 (floodlit bowler)
│   └── hero-cricket-3.jpg                  # Hero slide 3 (stadium pitch + trophy)
├── functions/
│   ├── package.json
│   ├── scripts/set-user-role.mjs           # CLI bootstrap script for Pro Admin / Admin roles
│   └── src/index.ts                        # Cloud Functions v2 backend
└── src/
    ├── App.tsx                             # Lazy-loaded routes & role route guards
    ├── index.css                           # Tailwind v4 theme palette (#020B16 / #00E6A0) & utilities
    ├── main.tsx
    ├── config/
    │   ├── firebase.ts                     # Firebase App, Auth, Firestore (long polling), Storage, Functions
    │   └── cloudinary.ts                   # Unsigned image uploads (avatars, logos, banners, UPI QRs)
    ├── context/
    │   ├── AuthContext.tsx                 # Auth, profile snapshot, verified lock & Delete Account
    │   └── ThemeContext.tsx                # Dark/Light mode provider
    ├── hooks/
    │   ├── useAuth.ts
    │   └── useTheme.ts
    ├── types/index.ts                      # Shared TypeScript interfaces & payment/verification statuses
    ├── utils/
    │   ├── payment.ts                      # UTR normalization, restricted screenshot upload/resolution, badges
    │   └── player.ts                       # Age calculation & Asia/Kolkata IST date/time formatting
    ├── components/
    │   ├── admin/                          # AadhaarReviewPanel, PlayerActionButtons, PrivateUserInspectorModal
    │   ├── auth/                           # ProtectedRoute, AdminRoute, ProAdminRoute
    │   ├── home/                           # HeroCarousel
    │   ├── layout/                         # DashboardLayout (Sidebar + Navbar + Mobile Bottom Nav), Footer
    │   ├── profile/                        # PlayerVerificationCard, AadhaarVerificationCard, TeamLeaderRequestCard, DigitalPlayerCard
    │   ├── teams/                          # TeamInvitationsPanel
    │   └── ui/                             # GlassCard, PrimaryButton, NotificationBell, ThemeToggle, UserAvatar, VerificationStatusBadge, LoadingSpinner
    └── pages/
        ├── HomePage.tsx
        ├── LoginPage.tsx
        ├── RegisterPage.tsx
        ├── PlayersPage.tsx
        ├── PublicPlayerPage.tsx
        ├── ProfilePage.tsx
        ├── MobileProfileCardPage.tsx
        ├── TeamManagementPage.tsx
        ├── PublicTeamPage.tsx
        ├── TournamentsPage.tsx
        ├── TournamentDetailPage.tsx
        ├── AboutPage.tsx
        ├── TermsPage.tsx
        ├── AdminDashboardPage.tsx
        └── ProAdminDashboardPage.tsx
```

---

## Setup, Build & Deployment

### 1. Configure Environment Variables
Copy `.env.example` to `.env` and fill in your Firebase web app config and optional Cloudinary unsigned preset:
```powershell
Copy-Item .env.example .env
```

### 2. Install Dependencies
```powershell
npm install
npm --prefix functions install
```

### 3. Local Development & Production Builds
```powershell
# Start frontend dev server
npm run dev

# Build frontend (TypeScript + Vite)
npm run build

# Build Cloud Functions (TypeScript)
npm --prefix functions run build
```

### 4. Deploy Security Rules & Indexes
```powershell
firebase deploy --only firestore:rules,firestore:indexes,storage
```

### 5. Bootstrap First Pro Admin
Set `"role": "pro_admin"` in **Firestore Console → `users/{UID}`**, or run the Admin SDK script with a Firebase Service Account JSON:
```powershell
$env:GOOGLE_APPLICATION_CREDENTIALS="C:\path\to\serviceAccountKey.json"
node functions/scripts/set-user-role.mjs <USER_UID> pro_admin
```
Once signed in as Pro Admin, open `/pro-admin` to manage tournaments, review tournament payments, and switch user roles with one click.

### 6. Deploy Hosting & Cloud Functions
```powershell
firebase deploy --only hosting
# Optional (requires Firebase Blaze plan for Cloud Functions v2):
firebase deploy --only functions
```
