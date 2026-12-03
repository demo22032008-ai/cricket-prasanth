# Cricket Community Website — Player Verification, Teams & Tournament Registration

A React, TypeScript, and Firebase web application for managing cricket community player profiles, Admin identity verification (including restricted Aadhaar verification), Team Leader squad creation, and Pro Admin tournament registration.

---

## Tech Stack

- **Frontend:** React 19, TypeScript, Vite 6, Tailwind CSS v4, React Router v7, Framer Motion, Lucide Icons, `qrcode.react`
- **Backend / Database:** Firebase Authentication (Google + Email/Password), Cloud Firestore, Firebase Storage, Firebase Cloud Functions v2 (with Firestore rule-backed Spark-plan fallbacks)
- **Media Uploads:** Cloudinary (profile photos, team logos, tournament banners)

---

## User Roles & Permissions

| Role | Access & Capabilities |
| :--- | :--- |
| **User / Player (`user`)** | Sign in with Google/Email, complete profile, submit profile verification & optional private Aadhaar documents, search players, view public profiles, apply for **Become a Team Leader** once verified, request corrections when verified, or delete account. |
| **Team Leader (`team_leader`)** | All Player permissions + create/manage their team (`TeamManagementPage`), upload logo, add **only Verified players** to their squad, and apply to published tournaments. Cannot view other users' private email/phone/DOB/Aadhaar details. |
| **Normal Admin (`admin`)** | Review player verifications (**Verify**, **Request Resubmission**, **Reject**), inspect full user & private Aadhaar submissions (`AadhaarReviewPanel`, `PrivateUserInspectorModal`), review **Team Leader Requests**, manage players/teams, view **Verification History**, and edit public site content (`Home`, `About`, `Terms`). |
| **Pro Admin (`pro_admin`)** | Tournament Organizer & highest role. Create/edit/publish/lock tournaments (`ProAdminDashboardPage`), review team applications & rosters, inspect full player & verified Aadhaar details for tournament eligibility, and switch any user's role in one click (**User**, **Team Leader**, **Admin**, **Admin + Aadhaar**, **Pro Admin**). |

---

## End-to-End Project Flow

```mermaid
flowchart TD
  A["1. Google Login / Register (/login, /register)"] --> B["2. Complete User Profile (/profile)"]
  B --> C["3. Submit Identity Verification & Optional Private Aadhaar"]
  C --> D["4. Normal Admin Review (/admin)"]
  D -->|More Info Needed| E["Status: Resubmission Required"]
  D -->|Not Approved| F["Status: Rejected (with Reason)"]
  D -->|Approved| G["Status: Verified (Profile Permanently Locked)"]
  G --> H["Public Player Card & Search (/players, /player/:playerId)"]
  G --> I["Delete Account Option (Re-Auth + Anonymize)"]
  G --> J["5. Verified Player Selects 'Become a Team Leader'"]
  J --> K["6. Normal Admin Approves Team Leader Request (/admin)"]
  K --> L["7. Team Leader Creates Team & Adds Verified Players Only (/teams)"]
  L --> M["8. Pro Admin Creates Tournament (/pro-admin)"]
  L --> N["9. Team Applies for Tournament (/tournaments/:tournamentId)"]
  N --> O["10. Pro Admin Reviews Roster & Full Player/Aadhaar Details (/pro-admin)"]
  O -->|Approved| P["Team Confirmed in Tournament"]
```

### Step-by-Step Workflow

1. **Authentication (`/login`, `/register`)**
   - Users sign in with Google or Email/Password (`AuthContext.tsx`).
   - New accounts automatically receive a `users/{uid}` document (`role: 'user'`, unique `playerId` e.g. `CP-2026-XXXXXX`) and a sanitized `publicPlayers/{playerId}` document.

2. **Profile Setup & Verification (`/profile`)**
   - Users fill in **Full Name**, **Username**, **Profile Photo**, **Phone Number**, **Date of Birth**, **Location**, **Nationality**, **Game Name**, and cricket roles/styles.
   - Users submit **Identity Verification** (`PlayerVerificationCard.tsx`) with consent confirmation, and optionally submit **Private Aadhaar Verification** (`AadhaarVerificationCard.tsx` using Masked Last 4 Digits or Full 12-Digit + Front/Back images).
   - Once Aadhaar is submitted, the Aadhaar upload form disables/locks and both **User Profile** and **Aadhaar ID** statuses update together in real time.

3. **Normal Admin Review (`/admin`)**
   - Normal Admins filter players by **Pending**, **Verified**, **Rejected**, **Resubmission**, or **Incomplete** and search by name/Player ID/hometown.
   - Admins can **Verify**, **Resubmit** (with reason), **Reject** (with reason), inspect **Full Details** (`PrivateUserInspectorModal`), review private Aadhaar queues (`AadhaarReviewPanel`), approve/reject **Team Leader Requests**, and audit **Verification History** (`auditLogs`).

4. **Verified Profile Lock & Public Search (`/players`, `/player/:playerId`)**
   - Once `verificationStatus === 'verified'`:
     - All profile edit buttons (**Edit Profile**, **Change Photo**) are removed from `ProfilePage.tsx`.
     - Backend enforcement in `AuthContext.tsx` and `firestore.rules` blocks direct edits to verified profile fields.
     - Verified users can submit a **Request Correction** to an Admin or use **Delete Account** (with re-authentication, personal data anonymization, and tournament history retention).
   - Anyone can search players on `/players` (**Search Players**) by Name, Username, Player ID, or Game ID and filter by **Game**, **Team**, and **Verified Status**.
   - Clicking **View Profile** opens the view-only **Public Player Profile** (`/player/:playerId`) displaying public match stats, approved tournament participation, QR Player Identity Card, and computed **Age** (never exposing DOB, email, phone, or Aadhaar).

5. **Team Leader Approval & Team Management (`/teams`)**
   - Verified players submit a **Become a Team Leader** request (`TeamLeaderRequestCard.tsx`).
   - After Admin approval, the Team Leader creates a team on `/teams`, uploads a logo, and searches players to add.
   - Unverified players have their **Add** button disabled with `"Player verification is required before joining a team."`.

6. **Pro Admin Tournament Management (`/pro-admin`, `/tournaments`)**
   - Pro Admins create/edit/publish/lock tournaments (with Asia/Kolkata IST deadlines), inspect applying team rosters including full player & verified Aadhaar records, approve/reject/disqualify applications, and assign user roles with one click.

---

## Project Structure

```text
├── firestore.rules                         # Security rules (verified lock, Aadhaar restriction, roles)
├── firestore.indexes.json                  # Firestore composite indexes
├── storage.rules                           # Private Aadhaar storage rules
├── firebase.json                           # Firebase Hosting, Firestore, Storage, Functions config
├── functions/
│   ├── src/index.ts                        # Cloud Functions v2 (Admin, Pro Admin, Aadhaar, Roles)
│   └── scripts/set-user-role.mjs           # CLI bootstrap script for initial Pro Admin/Admin claims
└── src/
    ├── App.tsx                             # Application routes & lazy-loaded pages
    ├── types/index.ts                      # Shared TypeScript interfaces & status types
    ├── context/AuthContext.tsx             # Auth state, live profile snapshot, lock & Delete Account
    ├── components/
    │   ├── auth/                           # ProtectedRoute, AdminRoute, ProAdminRoute
    │   ├── layout/                         # Navbar, Sidebar, DashboardLayout, Footer
    │   ├── profile/                        # PlayerVerificationCard, AadhaarVerificationCard, TeamLeaderRequestCard, DigitalPlayerCard
    │   ├── admin/                          # AadhaarReviewPanel, PrivateUserInspectorModal
    │   └── ui/                             # GlassCard, PrimaryButton, VerificationStatusBadge, UserAvatar
    └── pages/
        ├── HomePage.tsx                    # Public landing page
        ├── PlayersPage.tsx                 # Search Players & Player Identity Card grid
        ├── PublicPlayerPage.tsx            # View-only Public Player Profile
        ├── MobileProfileCardPage.tsx       # Standalone dark glassmorphism mobile card (/mobile-card)
        ├── ProfilePage.tsx                 # User Profile, Verification, Lock & Delete Account (/profile)
        ├── TeamManagementPage.tsx          # Community Teams & Team Leader Squad Builder (/teams)
        ├── TournamentsPage.tsx             # Published Tournaments listing (/tournaments)
        ├── TournamentDetailPage.tsx        # Tournament details & Team Leader application (/tournaments/:id)
        ├── AdminDashboardPage.tsx          # Normal Admin Dashboard (/admin)
        └── ProAdminDashboardPage.tsx       # Pro Admin Tournament & Role Switcher Panel (/pro-admin)
```

---

## Privacy & Security Rules

- **Verified Profile Lock:** `firestore.rules` rejects updates to `users/{userId}` and `publicPlayers/{playerId}` once `verificationStatus == 'verified'` (except account deletion anonymization or `Optional Aadhaar` submission status).
- **Restricted Full Details & Aadhaar:** `privateAadhaarVerifications/{userId}` and `users/{userId}` private fields (`email`, `phoneNumber`, `dateOfBirth`, `aadhaarNumber`) are readable **only** by the account owner, `Admin`, and `Pro Admin` (Tournament Organizer). Team Leaders and public users cannot read them.
- **Public Profile Sanitization:** `publicPlayers/{playerId}` stores only public identity fields and computed `age` — never full DOB, email, phone, or Aadhaar data.

---

## Setup & Deployment

### 1. Install Dependencies
```powershell
npm install
npm --prefix functions install
```

### 2. Local Development & Production Build
```powershell
npm run dev
npm run build
```

### 3. Deploy Firebase Rules (Works on Free Spark & Blaze Plans)
```powershell
firebase deploy --only firestore:rules
firebase deploy --only storage
```

### 4. Bootstrap First Pro Admin
Set `"role": "pro_admin"` in **Firestore Console → `users/{UID}`**, or use the Admin SDK script with a downloaded Firebase Service Account JSON:
```powershell
$env:GOOGLE_APPLICATION_CREDENTIALS="C:\path\to\serviceAccountKey.json"
node functions/scripts/set-user-role.mjs <USER_UID> pro_admin
```
Once signed in as Pro Admin, open `/pro-admin` to manage tournaments and switch any user's role with one click.

### 5. Deploy Hosting & Optional Cloud Functions
```powershell
firebase deploy --only hosting
# Optional (requires Firebase Blaze plan):
firebase deploy --only functions
```
