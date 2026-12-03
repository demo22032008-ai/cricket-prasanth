/**
 * Securely assign one of the four roles (pro_admin, admin, team_leader, user)
 * and optional Aadhaar verification permission.
 *
 * Usage:
 *   $env:GOOGLE_APPLICATION_CREDENTIALS="C:\path\to\serviceAccountKey.json"
 *   node functions/scripts/set-user-role.mjs <UID> <pro_admin|admin|team_leader|user> [--aadhaar]
 */
import admin from 'firebase-admin';

const [, , uid, role, flag] = process.argv;
const validRoles = ['pro_admin', 'admin', 'team_leader', 'user'];

if (!uid || !validRoles.includes(role)) {
  console.error(
    'Usage: node functions/scripts/set-user-role.mjs <UID> <pro_admin|admin|team_leader|user> [--aadhaar]'
  );
  process.exit(1);
}

admin.initializeApp({
  credential: admin.credential.applicationDefault(),
});

const canVerifyAadhaar = flag === '--aadhaar' || role === 'admin';

const claims = {
  role,
  isProAdmin: role === 'pro_admin',
  isTeamLeader: role === 'team_leader',
  canVerifyAadhaar,
  permissions: canVerifyAadhaar ? ['aadhaar.verify'] : [],
};

async function run() {
  await admin.auth().setCustomUserClaims(uid, claims);
  await admin.firestore().collection('users').doc(uid).set(
    {
      role,
      isTeamLeader: role === 'team_leader',
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    },
    { merge: true }
  );
  console.log(`Updated ${uid} -> role=${role}, canVerifyAadhaar=${canVerifyAadhaar}`);
  process.exit(0);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});

