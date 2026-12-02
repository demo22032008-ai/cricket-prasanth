import {
  createContext,
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import {
  createUserWithEmailAndPassword,
  onIdTokenChanged,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type User as FirebaseUser,
} from 'firebase/auth';
import {
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { auth, db, googleProvider, isFirebaseConfigured } from '@/config/firebase';
import { generatePlayerId } from '@/utils/player';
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
    displayName: profile.displayName,
    photoURL: profile.photoURL ?? null,
    hometown: profile.hometown ?? '',
    cricketRoles: profile.cricketRoles ?? [],
    battingStyle: profile.battingStyle ?? '',
    bowlingStyle: profile.bowlingStyle ?? '',
    verificationStatus: profile.verificationStatus,
    updatedAt: serverTimestamp(),
  };
}

export function AuthProvider({ children }: AuthProviderProps) {
  const [user, setUser] = useState<FirebaseUser | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [claimRole, setClaimRole] = useState<UserRole>('user');
  const [isAdmin, setIsAdmin] = useState<boolean>(false);
  const [isTeamLeader, setIsTeamLeader] = useState<boolean>(false);
  const [claimPermissions, setClaimPermissions] = useState<string[]>([]);
  const [loading, setLoading] = useState<boolean>(isFirebaseConfigured);

  const loadTokenClaims = useCallback(async (firebaseUser: FirebaseUser, forceRefresh = false) => {
    try {
      const tokenResult = await firebaseUser.getIdTokenResult(forceRefresh);
      const rawRole = String(tokenResult.claims.role ?? 'user');
      const rawPerms = Array.isArray(tokenResult.claims.permissions)
        ? (tokenResult.claims.permissions as string[])
        : [];

      const adminCheck =
        rawRole === 'admin' ||
        rawRole === 'pro_admin' ||
        rawRole === 'verification_admin' ||
        rawRole === 'tournament_admin' ||
        rawPerms.length > 0;

      const leaderCheck =
        rawRole === 'team_leader' || tokenResult.claims.isTeamLeader === true;

      setIsAdmin(adminCheck);
      setIsTeamLeader(leaderCheck);
      setClaimPermissions(rawPerms);
      setClaimRole(adminCheck ? 'admin' : leaderCheck ? 'team_leader' : 'user');
    } catch {
      setIsAdmin(false);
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
          verificationStatus: 'not_requested',
        };
      }

      const userRef = doc(db, 'users', firebaseUser.uid);
      const snapshot = await getDoc(userRef);

      if (snapshot.exists()) {
        return snapshot.data() as UserProfile;
      }

      const newProfile: UserProfile = {
        uid: firebaseUser.uid,
        playerId: generatePlayerId(),
        displayName: firebaseUser.displayName ?? 'Cricket Player',
        email: firebaseUser.email ?? '',
        photoURL: firebaseUser.photoURL ?? null,
        role: 'user',
        verificationStatus: 'not_requested',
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
        try {
          const [loadedProfile] = await Promise.all([
            ensureUserDocument(firebaseUser),
            loadTokenClaims(firebaseUser),
          ]);
          setProfile(loadedProfile);
        } catch (err) {
          console.error('[Auth] Failed to load or create user profile:', err);
          setProfile(null);
        }
      } else {
        setProfile(null);
        setClaimRole('user');
        setIsAdmin(false);
        setIsTeamLeader(false);
        setClaimPermissions([]);
      }
      setLoading(false);
    });

    return () => unsubscribe();
  }, [ensureUserDocument, loadTokenClaims]);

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
        verificationStatus: 'not_requested',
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
    setIsAdmin(false);
    setIsTeamLeader(false);
    setClaimPermissions([]);
  }, []);

  const updateUserProfile = useCallback(
    async (updates: EditableProfileFields) => {
      if (!user) {
        throw new Error('You must be signed in to update your profile.');
      }

      const sanitizedUpdates: EditableProfileFields & { updatedAt: unknown } = {
        updatedAt: serverTimestamp(),
      };

      if (typeof updates.displayName === 'string') {
        sanitizedUpdates.displayName = updates.displayName.trim();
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

  const hasPermission = useCallback(
    (permission: string) => isAdmin || claimPermissions.includes(permission),
    [isAdmin, claimPermissions]
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      profile,
      loading,
      isFirebaseConfigured,
      claimRole,
      isAdmin,
      isTeamLeader,
      hasPermission,
      refreshClaims,
      login,
      loginWithGoogle,
      register,
      logout,
      updateUserProfile,
    }),
    [
      user,
      profile,
      loading,
      claimRole,
      isAdmin,
      isTeamLeader,
      hasPermission,
      refreshClaims,
      login,
      loginWithGoogle,
      register,
      logout,
      updateUserProfile,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
