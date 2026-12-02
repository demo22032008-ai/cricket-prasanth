/**
 * One-time local bootstrap script to promote the first Pro Admin.
 * Run with:
 *   GOOGLE_APPLICATION_CREDENTIALS=/path/to/serviceAccountKey.json node functions/scripts/bootstrap-pro-admin.mjs <USER_UID>
 *
 * NEVER place serviceAccountKey.json inside src/ or commit it to git.
 */
import admin from 'firebase-admin';

const targetUid = process.argv[2];
if (!targetUid) {
  console.error('Usage: node bootstrap-pro-admin.mjs <FIREBASE_USER_UID>');
  process.exit(1);
}

admin.initializeApp({
  credential: admin.credential.applicationDefault(),
});

const PRO_ADMIN_PERMISSIONS = [
  'player.verify',
  'tournament.create',
  'tournament.manage',
  'team.verify',
  'match.manage',
  'users.manage',
  'admins.manage',
  'system.monitor',
];

async function run() {
  await admin.auth().setCustomUserClaims(targetUid, {
    role: 'pro_admin',
    permissions: PRO_ADMIN_PERMISSIONS,
  });

  await admin.firestore().collection('users').doc(targetUid).set(
    {
      role: 'pro_admin',
      permissions: PRO_ADMIN_PERMISSIONS,
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    },
    { merge: true }
  );

  console.log(`Successfully promoted ${targetUid} to pro_admin.`);
  process.exit(0);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});

