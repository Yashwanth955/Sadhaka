import React, { createContext, useState, useEffect, useContext } from 'react';
import { 
  onAuthStateChanged, 
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  sendPasswordResetEmail,
  signOut,
  updateProfile,
  signInWithPopup,
  signInWithCredential,
  GoogleAuthProvider
} from 'firebase/auth';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { doc, setDoc, getDoc } from 'firebase/firestore';
import { auth, db } from '../config/firebase';
import { Platform } from 'react-native';
import { upsertUserProfile, getUserProfileFromDb, DEFAULT_ATHLETE_AVATAR, MOCK_USER_ID } from '../models';
import { markProfileDirty, markFirestoreProfileDirty, clearFirestoreProfileDirty, syncUserProfile } from '../services/profileSync';
// Lazily load native Google Sign-In SDK only on iOS/Android so web bundles & Node tests stay clean
let NativeGoogleSignin = null;
let nativeStatusCodes = null;
if (Platform.OS !== 'web') {
  try {
    const gsMod = require('@react-native-google-signin/google-signin');
    NativeGoogleSignin = gsMod.GoogleSignin;
    nativeStatusCodes = gsMod.statusCodes;
  } catch (e) {
    console.warn('[AuthContext] Native Google Sign-In module unavailable:', e?.message || e);
  }
}

const GOOGLE_WEB_CLIENT_ID = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID || '';
let googleConfigured = false;

function ensureGoogleConfigured() {
  if (Platform.OS === 'web' || !NativeGoogleSignin || googleConfigured) return;
  if (!GOOGLE_WEB_CLIENT_ID) {
    const cfgErr = new Error('Google Sign-In Web OAuth Client ID is missing in app configuration.');
    cfgErr.code = 'auth/google-native-not-configured';
    throw cfgErr;
  }
  NativeGoogleSignin.configure({
    webClientId: GOOGLE_WEB_CLIENT_ID,
    offlineAccess: false,
  });
  googleConfigured = true;
}

const SESSION_STORAGE_KEY = '@sadhaka_user_session';

// Fields that must NEVER be mutated via client self-service profile updates
const ALLOWED_SELF_PROFILE_FIELDS = new Set([
  'fullName',
  'name',
  'gender',
  'age',
  'dob',
  'phone',
  'location',
  'state',
  'bio',
  'primarySport',
  'sportsInterests',
  'height',
  'weight',
  'photoURL',
]);

function filterAllowedProfileUpdates(data = {}) {
  const clean = {};
  for (const [key, value] of Object.entries(data)) {
    if (ALLOWED_SELF_PROFILE_FIELDS.has(key) && value !== undefined) {
      clean[key] = value;
    }
  }
  return clean;
}

const AuthContext = createContext();

export function useAuth() {
  return useContext(AuthContext);
}

export function AuthProvider({ children }) {
  const [currentUser, setCurrentUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [userProfile, setUserProfile] = useState({
    fullName: '',
    email: '',
    role: 'athlete',
    gender: 'male',
    primarySport: 'Cricket',
    photoURL: DEFAULT_ATHLETE_AVATAR,
  });

  const persistSession = async (user) => {
    try {
      if (user?.uid) {
        await AsyncStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify({
          uid: user.uid,
          email: user.email,
          displayName: user.displayName || user.fullName,
          photoURL: user.photoURL || DEFAULT_ATHLETE_AVATAR
        }));
      } else {
        await AsyncStorage.removeItem(SESSION_STORAGE_KEY);
      }
    } catch (e) {
      console.warn('[AuthContext] Session storage note:', e);
    }
  };

  // Listen for Auth State Changes & Restore Cached Session
  useEffect(() => {
    let isMounted = true;
    let unsubscribe = () => {};

    async function initAuth() {
      let restoredUser = null;
      try {
        const stored = await AsyncStorage.getItem(SESSION_STORAGE_KEY);
        if (stored && isMounted) {
          const parsed = JSON.parse(stored);
          // Never restore legacy mock user (user_athlete_001) as an authenticated session.
          // Local SQLite records remain untouched and isolated.
          if (parsed?.uid === MOCK_USER_ID || parsed?.uid === 'athlete-current') {
            console.warn('[AuthContext] Clearing stale mock session from AsyncStorage (SQLite records preserved).');
            await AsyncStorage.removeItem(SESSION_STORAGE_KEY).catch(() => {});
          } else if (parsed?.uid) {
            restoredUser = parsed;
            setCurrentUser(parsed);
            const localData = await getUserProfileFromDb(parsed.uid);
            if (localData && isMounted) {
              setUserProfile(prev => ({
                ...prev,
                ...localData,
                fullName: localData.fullName || localData.name || parsed.displayName || prev.fullName,
                photoURL: localData.photoURL || parsed.photoURL || DEFAULT_ATHLETE_AVATAR
              }));
            }
          }
        }
      } catch (e) {
        console.warn('[AuthContext] Session restore note:', e);
      }

      if (!auth) {
        if (isMounted) setLoading(false);
        return;
      }

      unsubscribe = onAuthStateChanged(auth, async user => {
        if (!isMounted) return;
        if (user?.uid) {
          const sessionUser = {
            uid: user.uid,
            email: user.email,
            displayName: user.displayName,
            photoURL: user.photoURL || DEFAULT_ATHLETE_AVATAR
          };
          setCurrentUser(sessionUser);
          persistSession(sessionUser);

          let currentData = null;
          if (db) {
            try {
              const docRef = doc(db, 'users', user.uid);
              const docSnap = await getDoc(docRef);
              if (docSnap.exists()) {
                currentData = docSnap.data();
                if (isMounted) {
                  setUserProfile(prev => ({
                    ...prev,
                    ...currentData,
                    fullName: currentData.fullName || currentData.name || user.displayName || prev.fullName,
                    name: currentData.fullName || currentData.name || user.displayName || prev.name,
                    email: currentData.email || user.email || prev.email,
                    photoURL: currentData.photoURL || user.photoURL || DEFAULT_ATHLETE_AVATAR
                  }));
                }
                await upsertUserProfile(user.uid, currentData);
              }
            } catch (e) {
              console.warn('[AuthContext] Error fetching profile from Firestore:', e);
            }
          }
          try {
            const localData = await getUserProfileFromDb(user.uid);
            if (localData && isMounted) {
              setUserProfile(prev => ({
                ...prev,
                ...localData,
                fullName: localData.fullName || localData.name || user.displayName || prev.fullName,
                name: localData.fullName || localData.name || user.displayName || prev.name,
                email: localData.email || user.email || prev.email,
                photoURL: localData.photoURL || user.photoURL || prev.photoURL || DEFAULT_ATHLETE_AVATAR
              }));
            } else if (!currentData && isMounted) {
              const cleanName = user.displayName || 'Athlete';
              const cleanEmail = user.email || '';
              const initial = {
                id: user.uid,
                fullName: cleanName,
                name: cleanName,
                email: cleanEmail,
                role: 'athlete',
                gender: 'male',
                primarySport: 'Cricket',
                height: null,
                weight: null,
                age: null,
                readinessScore: 0,
                trainingStreak: 0,
                photoURL: user.photoURL || DEFAULT_ATHLETE_AVATAR
              };
              setUserProfile(initial);
              await upsertUserProfile(user.uid, initial);
            }
          } catch (e) {}
        } else {
          // Firebase reports no user.
          // Check if session storage still has an active session (e.g. offline/demo user).
          // If no stored session (after logout or empty), clear currentUser.
          const storedSession = await AsyncStorage.getItem(SESSION_STORAGE_KEY).catch(() => null);
          if (!storedSession && isMounted) {
            setCurrentUser(null);
            setUserProfile({
              fullName: '',
              email: '',
              role: 'athlete',
              gender: 'male',
              primarySport: 'Cricket',
              photoURL: DEFAULT_ATHLETE_AVATAR,
            });
          }
        }
        if (isMounted) {
          setLoading(false);
        }
      });
    }

    initAuth();

    return () => {
      isMounted = false;
      unsubscribe();
    };
  }, []);

  async function updateUserProfile(rawData) {
    const data = filterAllowedProfileUpdates(rawData);
    if (Object.keys(data).length === 0) {
      return;
    }
    const updatedName = data.fullName || data.name;
    const updatedPhoto = data.photoURL;

    setUserProfile(prev => {
      const merged = {
        ...prev,
        ...data,
        fullName: updatedName || prev?.fullName || prev?.name || 'Athlete',
        name: updatedName || prev?.name || prev?.fullName || 'Athlete',
        photoURL: updatedPhoto || prev?.photoURL || DEFAULT_ATHLETE_AVATAR
      };
      return merged;
    });

    const targetUid = currentUser?.uid || userProfile?.id;
    if (targetUid) {
      if (updatedName || updatedPhoto) {
        setCurrentUser(prev => {
          if (!prev) return prev;
          const updated = {
            ...prev,
            displayName: updatedName || prev.displayName,
            photoURL: updatedPhoto || prev.photoURL
          };
          persistSession(updated);
          return updated;
        });
      }

      try {
        await upsertUserProfile(targetUid, {
          ...userProfile,
          ...data
        });
      } catch (err) {
        console.warn('[AuthContext] Error saving profile to localDb:', err);
      }

      if (!currentUser?.isGuest) {
        await markProfileDirty(targetUid);
        await markFirestoreProfileDirty(targetUid);
        syncUserProfile(targetUid).catch((err) =>
          console.warn('[AuthContext] Background profile sync note:', err?.message || err)
        );
      }

      if (db && !currentUser?.isGuest) {
        try {
          await setDoc(doc(db, 'users', targetUid), data, { merge: true });
          await clearFirestoreProfileDirty(targetUid);
        } catch (err) {
          console.warn('[AuthContext] Error saving profile to Firestore (dirty flag preserved for retry):', err);
        }
      }
    }
  }

  // Firebase Auth Functions
  async function signup(email, password, fullName, role = 'athlete') {
    const trimmedEmail = (email || '').trim().toLowerCase();
    const cleanName = fullName?.trim() || 'Athlete';
    // Public self-signup always creates an athlete account (elevated roles require admin provisioning)
    const assignedRole = 'athlete';

    if (!auth) {
      const cfgErr = new Error('Authentication service is unavailable. Please check app configuration and try again.');
      cfgErr.code = 'auth/service-unavailable';
      throw cfgErr;
    }

    try {
      const userCredential = await createUserWithEmailAndPassword(auth, trimmedEmail, password);
      
      // Update Auth Profile
      await updateProfile(userCredential.user, {
        displayName: cleanName,
        photoURL: DEFAULT_ATHLETE_AVATAR
      });

      const initialData = {
        id: userCredential.user.uid,
        fullName: cleanName,
        name: cleanName,
        role: assignedRole,
        email: trimmedEmail,
        photoURL: DEFAULT_ATHLETE_AVATAR,
        height: null,
        weight: null,
        age: null,
        gender: 'male',
        primarySport: 'Cricket',
        readinessScore: 0,
        trainingStreak: 0,
        isGovVerified: false,
        createdAt: new Date().toISOString()
      };

      setUserProfile(initialData);

      try {
        await upsertUserProfile(userCredential.user.uid, initialData);
      } catch (e) {}

      // Create Firestore document
      if (db) {
        try {
          await setDoc(doc(db, 'users', userCredential.user.uid), initialData, { merge: true });
        } catch (e) {
          console.warn('Firestore initial user write error:', e);
        }
      }

      // Queue initial profile sync to FastAPI backend
      await markProfileDirty(userCredential.user.uid);
      syncUserProfile(userCredential.user.uid).catch(() => {});

      return userCredential;
    } catch (err) {
      const isNetworkError = err.code === 'auth/network-request-failed' || err.message?.includes('network') || err.message?.includes('offline');
      if (isNetworkError) {
        const netErr = new Error('Cloud registration requires an active internet connection. Please connect to the internet or continue as Guest.');
        netErr.code = 'auth/offline-registration-unavailable';
        netErr.originalError = err;
        throw netErr;
      }
      throw err;
    }
  }

  async function login(email, password) {
    const normalizedEmail = (email || '').trim().toLowerCase();
    if (!normalizedEmail || !password) {
      const err = new Error('Please enter both your email address and password.');
      err.code = 'auth/missing-credentials';
      throw err;
    }

    if (!auth) {
      const cfgErr = new Error('Authentication service is unavailable. Please check app configuration and try again.');
      cfgErr.code = 'auth/service-unavailable';
      throw cfgErr;
    }

    try {
      const result = await signInWithEmailAndPassword(auth, normalizedEmail, password);
      if (result.user?.uid) {
        await persistSession({
          uid: result.user.uid,
          email: result.user.email,
          displayName: result.user.displayName,
          photoURL: result.user.photoURL
        });
        if (db) {
          try {
            const snap = await getDoc(doc(db, 'users', result.user.uid));
            if (snap.exists()) {
              setUserProfile(prev => ({ ...prev, ...snap.data(), photoURL: snap.data().photoURL || DEFAULT_ATHLETE_AVATAR }));
            }
          } catch (e) {}
        }
      }
      return result;
    } catch (err) {
      const isNetworkError = err.code === 'auth/network-request-failed' || err.message?.includes('network') || err.message?.includes('offline');
      if (isNetworkError) {
        const offlineErr = new Error('You are currently offline. An active internet connection is required to verify your credentials.');
        offlineErr.code = 'auth/offline-login-unavailable';
        throw offlineErr;
      }
      throw err;
    }
  }

  async function resetPassword(email) {
    const normalizedEmail = (email || '').trim().toLowerCase();
    if (!normalizedEmail) {
      const err = new Error('Please enter your email address to reset your password.');
      err.code = 'auth/missing-email';
      throw err;
    }
    if (!auth) {
      const err = new Error('Password recovery service is unavailable right now.');
      err.code = 'auth/service-unavailable';
      throw err;
    }
    await sendPasswordResetEmail(auth, normalizedEmail);
    return { sent: true };
  }

  function formatFirebaseAuthError(err, fallback = 'Authentication failed. Please try again.') {
    const code = String(err?.code || '');
    const msg = String(err?.message || '');
    if (nativeStatusCodes && code === nativeStatusCodes.SIGN_IN_CANCELLED) {
      return 'Google Sign-In was cancelled.';
    }
    if (nativeStatusCodes && code === nativeStatusCodes.IN_PROGRESS) {
      return 'Google Sign-In is already in progress.';
    }
    if (nativeStatusCodes && code === nativeStatusCodes.PLAY_SERVICES_NOT_AVAILABLE) {
      return 'Google Play Services is unavailable or outdated on this device.';
    }
    if (code === '10' || msg.includes('DEVELOPER_ERROR')) {
      return 'Google Sign-In configuration error (DEVELOPER_ERROR / Code 10). Check SHA-1 fingerprint and Web OAuth Client ID in Firebase Console.';
    }
    if (code === '7' || msg.toLowerCase().includes('network error')) {
      return 'Unable to connect to Google. Check your internet connection.';
    }
    switch (code) {
      case 'auth/invalid-credential':
      case 'auth/wrong-password':
      case 'auth/user-not-found':
        return 'Invalid email or password. Please check your credentials and try again.';
      case 'auth/email-already-in-use':
        return 'An account with this email already exists. Try signing in instead.';
      case 'auth/weak-password':
        return 'Password is too weak. Use at least 6 characters.';
      case 'auth/account-exists-with-different-credential':
        return 'This email is already linked to another sign-in method (e.g., Email & Password).';
      case 'auth/popup-closed-by-user':
      case 'auth/cancelled-popup-request':
      case 'auth/google-cancelled':
        return 'Google Sign-In was cancelled.';
      case 'auth/network-request-failed':
        return 'Unable to connect to Firebase. Check your internet connection.';
      case 'auth/operation-not-supported-in-this-environment':
      case 'auth/google-native-not-configured':
        return 'Google Sign-In is not configured in this build. Please check google-services.json and EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID.';
      default:
        return err?.message || fallback;
    }
  }

  async function loginWithGoogle() {
    if (!auth) {
      const err = new Error('Google Sign-In is unavailable because authentication is not configured.');
      err.code = 'auth/service-unavailable';
      throw err;
    }
    try {
      let result;
      if (Platform.OS === 'web') {
        const provider = new GoogleAuthProvider();
        result = await signInWithPopup(auth, provider);
      } else {
        if (!NativeGoogleSignin) {
          const modErr = new Error('Native Google Sign-In module is not installed in this build. Rebuild the app.');
          modErr.code = 'auth/google-native-not-configured';
          throw modErr;
        }
        ensureGoogleConfigured();
        await NativeGoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
        const gsResponse = await NativeGoogleSignin.signIn();

        // v13+/v17 returns { type: 'cancelled' | 'success', data: { idToken, user } }
        if (gsResponse?.type === 'cancelled') {
          const cancelErr = new Error('Google Sign-In was cancelled.');
          cancelErr.code = 'auth/google-cancelled';
          throw cancelErr;
        }
        const idToken = gsResponse?.data?.idToken || gsResponse?.idToken;
        if (!idToken) {
          const tokErr = new Error('Google did not return an ID token. Verify EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID matches the Web OAuth Client ID.');
          tokErr.code = 'auth/missing-google-id-token';
          throw tokErr;
        }

        const credential = GoogleAuthProvider.credential(idToken);
        result = await signInWithCredential(auth, credential);
      }

      const fbUser = result.user;
      await persistSession({
        uid: fbUser.uid,
        email: fbUser.email,
        displayName: fbUser.displayName,
        photoURL: fbUser.photoURL || DEFAULT_ATHLETE_AVATAR,
      });

      const existingSnap = db ? await getDoc(doc(db, 'users', fbUser.uid)).catch(() => null) : null;
      const isNewUser = Boolean(result?._tokenResponse?.isNewUser || !(existingSnap && existingSnap.exists()));

      const googleData = {
        id: fbUser.uid,
        fullName: fbUser.displayName || 'Google Athlete',
        name: fbUser.displayName || 'Google Athlete',
        email: fbUser.email || '',
        photoURL: fbUser.photoURL || DEFAULT_ATHLETE_AVATAR,
        lastLogin: new Date().toISOString(),
      };
      setUserProfile(prev => ({
        ...prev,
        ...googleData,
        ...(isNewUser ? { role: 'athlete' } : {}),
      }));
      try {
        await upsertUserProfile(fbUser.uid, isNewUser ? { ...googleData, role: 'athlete' } : googleData);
      } catch (e) {}

      if (db) {
        try {
          const fsWrite = isNewUser
            ? {
                ...googleData,
                role: 'athlete',
                readinessScore: 0,
                trainingStreak: 0,
                isGovVerified: false,
                createdAt: new Date().toISOString(),
              }
            : googleData;
          await setDoc(doc(db, 'users', fbUser.uid), fsWrite, { merge: true });
        } catch (fsErr) {
          console.warn('[AuthContext] Firestore Google profile write note:', fsErr?.message || fsErr);
        }
      }

      await markProfileDirty(fbUser.uid);
      syncUserProfile(fbUser.uid).catch((syncErr) =>
        console.warn('[AuthContext] Backend Google profile sync note:', syncErr?.message || syncErr)
      );

      return { ...result, isNewUser };
    } catch (err) {
      const friendly = new Error(formatFirebaseAuthError(err, 'Google Sign-In failed.'));
      friendly.code = err?.code || 'auth/google-failed';
      throw friendly;
    }
  }

  async function logout() {
    try {
      await persistSession(null);
      await AsyncStorage.removeItem('@sadhaka_gov_verified');
    } catch (e) {}

    setCurrentUser(null);
    setUserProfile({
      fullName: '',
      email: '',
      role: 'athlete',
      gender: 'male',
      primarySport: 'Cricket',
      photoURL: DEFAULT_ATHLETE_AVATAR,
    });

    if (Platform.OS !== 'web' && NativeGoogleSignin) {
      try {
        await NativeGoogleSignin.signOut();
      } catch (gsErr) {}
    }

    if (auth) {
      try {
        await signOut(auth);
      } catch (err) {
        console.warn('[AuthContext] signOut note:', err);
      }
    }
  }

  async function continueAsGuest() {
    const guestUid = `guest:local_${Date.now()}`;
    const guestUser = {
      uid: guestUid,
      displayName: 'Guest Athlete',
      email: null,
      isGuest: true,
      photoURL: DEFAULT_ATHLETE_AVATAR
    };
    setCurrentUser(guestUser);
    await persistSession(guestUser);
    const guestProfile = {
      id: guestUid,
      fullName: 'Guest Athlete',
      name: 'Guest Athlete',
      role: 'athlete',
      isGuest: true,
      photoURL: DEFAULT_ATHLETE_AVATAR,
      gender: 'male',
      primarySport: 'Cricket',
      readinessScore: 0,
      trainingStreak: 0
    };
    setUserProfile(guestProfile);
    try {
      await upsertUserProfile(guestUid, guestProfile);
    } catch (e) {}
    return { user: guestUser };
  }

  const value = {
    currentUser,
    userProfile,
    loading,
    updateUserProfile,
    DEFAULT_ATHLETE_AVATAR,
    signup,
    login,
    resetPassword,
    loginWithGoogle,
    logout,
    continueAsGuest
  };

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  );
}
