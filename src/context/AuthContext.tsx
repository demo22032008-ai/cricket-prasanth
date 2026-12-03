import {
  createContext,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  createUserWithEmailAndPassword,
  deleteUser,
  EmailAuthProvider,
  onIdTokenChanged,
  reauthenticateWithCredential,
  reauthenticateWithPopup,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type User as FirebaseUser,
} from 'firebase/auth';
import {
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { auth, db, googleProvider, isFirebaseConfigured } from '@/config/firebase';
import { calculateAge, generatePlayerId } from '@/utils/player';
import type {
  AuthContextValue,
  EditableProfileFields,
  PublicPlayerProfile,
  UserProfile,
  UserRole,
} from '@/types';

export const AuthContext = createContext<AuthContextValue | undefined>(undefined);

interface AuthProviderProps {
  children: ReactNode;
}

function toPublicPlayerPayload(profile: UserProfile): PublicPlayerProfile {
  return {
    uid: profile.uid,
    playerId: profile.playerId,
    username: profile.username ?? '',
    gameName: profile.gameName ?? 'Cricket',
    displayName: profile.displayName,
    photoURL: profile.photoURL ?? null,
    age: calculateAge(profile.dateOfBirth),
    hometown: profile.hometown ?? '',
    cricketRoles: profile.cricketRoles ?? [],
    battingStyle: profile.battingStyle ?? '',
    bowlingStyle: profile.bowlingStyle ?? '',
    matchesPlayed: profile.matchesPlayed ?? 0,
    totalRuns: profile.totalRuns ?? 0,
    totalWickets: profile.totalWickets ?? 0,
    verificationStatus: profile.verificationStatus,
    isActive: profile.isActive ?? true,
    updatedAt: serverTimestamp(),
  };
}

export function AuthProvider({ children }: AuthProviderProps) {
  const [user, setUser] = useState<FirebaseUser | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [claimRole, setClaimRole] = useState<UserRole>('user');
  const [isProAdmin, setIsProAdmin] = useState<boolean>(false);
  const [isAdmin, setIsAdmin] = useState<boolean>(false);
  const [isAadhaarVerifier, setIsAadhaarVerifier] = useState<boolean>(false);
  const [isTeamLeader, setIsTeamLeader] = useState<boolean>(false);
  const [claimPermissions, setClaimPermissions] = useState<string[]>([]);
  const [loading, setLoading] = useState<boolean>(isFirebaseConfigured);
  const refreshedUidRef = useRef<string | null>(null);

  const loadTokenClaims = useCallback(async (firebaseUser: FirebaseUser, forceRefresh = false) => {
    try {
      const tokenResult = await firebaseUser.getIdTokenResult(forceRefresh);
      const rawRole = String(tokenResult.claims.role ?? 'user');
      const rawPerms = Array.isArray(tokenResult.claims.permissions)
        ? (tokenResult.claims.permissions as string[])
        : [];

      const proAdminCheck =
        rawRole === 'pro_admin' || tokenResult.claims.isProAdmin === true;
      const adminCheck =
        rawRole === 'admin' ||
        rawRole === 'verification_admin' ||
        rawRole === 'tournament_admin' ||
        proAdminCheck;
      const aadhaarVerifierCheck =
        rawRole === 'admin' ||
        tokenResult.claims.canVerifyAadhaar === true ||
        rawPerms.includes('aadhaar.verify');
      const leaderCheck =
        rawRole === 'team_leader' || tokenResult.claims.isTeamLeader === true;

      setIsProAdmin(proAdminCheck);
      setIsAdmin(adminCheck);
      setIsAadhaarVerifier(aadhaarVerifierCheck);
      setIsTeamLeader(leaderCheck);
      setClaimPermissions(rawPerms);
      setClaimRole(
        proAdminCheck ? 'pro_admin' : adminCheck ? 'admin' : leaderCheck ? 'team_leader' : 'user'
      );
    } catch {
      setIsProAdmin(false);
      setIsAdmin(false);
      setIsAadhaarVerifier(false);
      setIsTeamLeader(false);
      setClaimPermissions([]);
      setClaimRole('user');
    }
  }, []);

  const refreshClaims = useCallback(async () => {
    if (!auth?.currentUser) return;
    await loadTokenClaims(auth.currentUser, true);
  }, [loadTokenClaims]);

  const syncPublicPlayerProfile = useCallback(async (userProfile: UserProfile) => {
    if (!db || !userProfile.playerId) return;
    try {
      const publicRef = doc(db, 'publicPlayers', userProfile.playerId);
      await setDoc(publicRef, toPublicPlayerPayload(userProfile), { merge: true });
    } catch (err) {
      console.warn('[Firestore] Could not sync publicPlayers document:', err);
    }
  }, []);

  const ensureUserDocument = useCallback(
    async (firebaseUser: FirebaseUser): Promise<UserProfile | null> => {
      if (!db) {
        return {
          uid: firebaseUser.uid,
          playerId: generatePlayerId(),
          displayName: firebaseUser.displayName ?? 'Cricket Player',
          email: firebaseUser.email ?? '',
          photoURL: firebaseUser.photoURL ?? null,
          role: 'user',
          verificationStatus: 'not_verified',
        };
      }

      const userRef = doc(db, 'users', firebaseUser.uid);
      const snapshot = await getDoc(userRef);

      if (snapshot.exists()) {
        const existing = snapshot.data() as UserProfile;
        if (existing.playerId) {
          const pubSnap = await getDoc(doc(db, 'publicPlayers', existing.playerId)).catch(() => null);
          if (pubSnap && !pubSnap.exists()) {
            await syncPublicPlayerProfile(existing);
          }
        }
        return existing;
      }

      const newProfile: UserProfile = {
        uid: firebaseUser.uid,
        playerId: generatePlayerId(),
        displayName: firebaseUser.displayName ?? 'Cricket Player',
        email: firebaseUser.email ?? '',
        photoURL: firebaseUser.photoURL ?? null,
        role: 'user',
        isActive: true,
        verificationStatus: 'not_verified',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };

      await setDoc(userRef, newProfile);
      await syncPublicPlayerProfile(newProfile);
      return newProfile;
    },
    [syncPublicPlayerProfile]
  );

  useEffect(() => {
    if (!auth) {
      setLoading(false);
      return;
    }

    const unsubscribe = onIdTokenChanged(auth, async (firebaseUser) => {
      setUser(firebaseUser);
      if (firebaseUser) {
        const shouldForceRefresh = refreshedUidRef.current !== firebaseUser.uid;
        refreshedUidRef.current = firebaseUser.uid;
        try {
          const [loadedProfile] = await Promise.all([
            ensureUserDocument(firebaseUser),
            loadTokenClaims(firebaseUser, shouldForceRefresh),
          ]);
          setProfile(loadedProfile);
        } catch (err) {
          console.error('[Auth] Failed to load or create user profile:', err);
          setProfile(null);
        }
      } else {
        refreshedUidRef.current = null;
        setProfile(null);
        setClaimRole('user');
        setIsProAdmin(false);
        setIsAdmin(false);
        setIsTeamLeader(false);
        setClaimPermissions([]);
      }
      setLoading(false);
    });

    return () => unsubscribe();
  }, [ensureUserDocument, loadTokenClaims]);

  useEffect(() => {
    if (!db || !user?.uid) return;
    const unsubProfile = onSnapshot(
      doc(db, 'users', user.uid),
      (snap) => {
        if (snap.exists()) {
          setProfile(snap.data() as UserProfile);
        }
      },
      (err) => {
        console.warn('[AuthContext] User profile listener error:', err);
      }
    );
    return () => unsubProfile();
  }, [user?.uid]);

  const login = useCallback(async (email: string, password: string) => {
    if (!auth) {
      throw new Error('Firebase is not configured. Please check your environment variables.');
    }
    await signInWithEmailAndPassword(auth, email, password);
  }, []);

  const loginWithGoogle = useCallback(async () => {
    if (!auth || !googleProvider) {
      throw new Error('Firebase Google Authentication is not configured.');
    }
    const credential = await signInWithPopup(auth, googleProvider);
    const [userProfile] = await Promise.all([
      ensureUserDocument(credential.user),
      loadTokenClaims(credential.user),
    ]);
    setProfile(userProfile);
  }, [ensureUserDocument, loadTokenClaims]);

  const register = useCallback(
    async ({
      displayName,
      email,
      password,
    }: {
      displayName: string;
      email: string;
      password: string;
    }) => {
      if (!auth) {
        throw new Error('Firebase is not configured. Please check your environment variables.');
      }

      const credential = await createUserWithEmailAndPassword(auth, email, password);
      await updateProfile(credential.user, { displayName });

      const newProfile: UserProfile = {
        uid: credential.user.uid,
        playerId: generatePlayerId(),
        displayName,
        email,
        photoURL: credential.user.photoURL ?? null,
        role: 'user',
        isActive: true,
        verificationStatus: 'not_verified',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };

      if (db) {
        await setDoc(doc(db, 'users', credential.user.uid), newProfile);
        await syncPublicPlayerProfile(newProfile);
      }

      setProfile(newProfile);
    },
    [syncPublicPlayerProfile]
  );

  const logout = useCallback(async () => {
    if (!auth) return;
    await signOut(auth);
    setProfile(null);
    setClaimRole('user');
    setIsProAdmin(false);
    setIsAdmin(false);
    setIsTeamLeader(false);
    setClaimPermissions([]);
  }, []);

  const updateUserProfile = useCallback(
    async (updates: EditableProfileFields) => {
      if (!user) {
        throw new Error('You must be signed in to update your profile.');
      }
      if (profile?.verificationStatus === 'verified') {
        throw new Error(
          'Your profile is verified and locked. Please submit a correction request to an Admin.'
        );
      }

      const sanitizedUpdates: EditableProfileFields & { updatedAt: unknown } = {
        updatedAt: serverTimestamp(),
      };

      if (typeof updates.displayName === 'string') {
        sanitizedUpdates.displayName = updates.displayName.trim();
      }
      if (typeof updates.username === 'string') {
        sanitizedUpdates.username = updates.username.trim();
      }
      if (typeof updates.gameName === 'string') {
        sanitizedUpdates.gameName = updates.gameName.trim();
      }
      if (updates.photoURL !== undefined) {
        sanitizedUpdates.photoURL = updates.photoURL;
      }
      if (updates.photoPublicId !== undefined) {
        sanitizedUpdates.photoPublicId = updates.photoPublicId;
      }
      if (typeof updates.dateOfBirth === 'string') {
        sanitizedUpdates.dateOfBirth = updates.dateOfBirth;
      }
      if (typeof updates.phoneNumber === 'string') {
        sanitizedUpdates.phoneNumber = updates.phoneNumber.trim();
      }
      if (typeof updates.hometown === 'string') {
        sanitizedUpdates.hometown = updates.hometown.trim();
      }
      if (typeof updates.nationality === 'string') {
        sanitizedUpdates.nationality = updates.nationality.trim();
      }
      if (Array.isArray(updates.cricketRoles)) {
        sanitizedUpdates.cricketRoles = updates.cricketRoles;
      }
      if (typeof updates.battingStyle === 'string') {
        sanitizedUpdates.battingStyle = updates.battingStyle;
      }
      if (typeof updates.bowlingStyle === 'string') {
        sanitizedUpdates.bowlingStyle = updates.bowlingStyle;
      }

      if (auth?.currentUser && (sanitizedUpdates.displayName || sanitizedUpdates.photoURL)) {
        await updateProfile(auth.currentUser, {
          ...(sanitizedUpdates.displayName ? { displayName: sanitizedUpdates.displayName } : {}),
          ...(sanitizedUpdates.photoURL ? { photoURL: sanitizedUpdates.photoURL } : {}),
        });
      }

      if (db) {
        const userRef = doc(db, 'users', user.uid);
        await updateDoc(userRef, { ...sanitizedUpdates });
      }

      const nextProfile: UserProfile | null = profile
        ? { ...profile, ...sanitizedUpdates }
        : null;

      if (nextProfile) {
        setProfile(nextProfile);
        await syncPublicPlayerProfile(nextProfile);
      }
    },
    [profile, syncPublicPlayerProfile, user]
  );

  const deleteAccount = useCallback(
    async (password?: string) => {
      if (!auth?.currentUser) {
        throw new Error('You must be signed in to delete your account.');
      }
      const currentUser = auth.currentUser;
      const usesPassword = currentUser.providerData.some((p) => p.providerId === 'password');

      if (usesPassword) {
        if (!password || !currentUser.email) {
          throw new Error('Please enter your password to confirm account deletion.');
        }
        const cred = EmailAuthProvider.credential(currentUser.email, password);
        await reauthenticateWithCredential(currentUser, cred);
      } else if (googleProvider) {
        await reauthenticateWithPopup(currentUser, googleProvider);
      }

      if (db) {
        await deleteDoc(doc(db, 'privateAadhaarVerifications', currentUser.uid)).catch(() => {});

        await updateDoc(doc(db, 'users', currentUser.uid), {
          displayName: 'Deleted User',
          username: '',
          email: '',
          phoneNumber: '',
          photoURL: null,
          photoPublicId: null,
          dateOfBirth: '',
          hometown: '',
          nationality: '',
          isActive: false,
          deletedAt: new Date().toISOString(),
          updatedAt: serverTimestamp(),
        }).catch(() => {});

        if (profile?.playerId) {
          await updateDoc(doc(db, 'publicPlayers', profile.playerId), {
            displayName: 'Deleted User',
            photoURL: null,
            isActive: false,
            updatedAt: serverTimestamp(),
          }).catch(() => {});
        }
      }

      await deleteUser(currentUser);
      setProfile(null);
      setUser(null);
    },
    [profile]
  );

  const effectiveProAdmin = isProAdmin || profile?.role === 'pro_admin';
  const effectiveAdmin =
    isAdmin || effectiveProAdmin || profile?.role === 'admin';
  const effectiveAadhaarVerifier =
    isAadhaarVerifier || effectiveAdmin || Boolean(profile?.canVerifyAadhaar);
  const effectiveTeamLeader =
    isTeamLeader || profile?.role === 'team_leader' || Boolean(profile?.isTeamLeader);
  const effectiveRole: UserRole = effectiveProAdmin
    ? 'pro_admin'
    : effectiveAdmin
      ? 'admin'
      : effectiveTeamLeader
        ? 'team_leader'
        : claimRole;

  const hasPermission = useCallback(
    (permission: string) => effectiveProAdmin || effectiveAdmin || claimPermissions.includes(permission),
    [effectiveProAdmin, effectiveAdmin, claimPermissions]
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      profile,
      loading,
      isFirebaseConfigured,
      claimRole: effectiveRole,
      isProAdmin: effectiveProAdmin,
      isAdmin: effectiveAdmin,
      isAadhaarVerifier: effectiveAadhaarVerifier,
      isTeamLeader: effectiveTeamLeader,
      hasPermission,
      refreshClaims,
      login,
      loginWithGoogle,
      register,
      logout,
      updateUserProfile,
      deleteAccount,
    }),
    [
      user,
      profile,
      loading,
      effectiveRole,
      effectiveProAdmin,
      effectiveAdmin,
      effectiveAadhaarVerifier,
      effectiveTeamLeader,
      hasPermission,
      refreshClaims,
      login,
      loginWithGoogle,
      register,
      logout,
      updateUserProfile,
      deleteAccount,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
