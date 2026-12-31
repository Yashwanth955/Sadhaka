/**
 * Secure, conflict-safe Profile Synchronization Service (Requirement #11).
 *
 * Authoritative Source Matrix:
 *   - Backend / Firebase Auth AUTHORITATIVE (never writable by client sync):
 *       id/uid, email, role, status, isGovVerified, createdAt
 *   - Editable athlete profile (client -> backend via allowlist PATCH /api/v1/auth/me,
 *     with server updated_at optimistic stale-write protection):
 *       fullName, gender, age, dob, phone, location, primarySport,
 *       sportsInterests, height, weight
 *   - Local-only UI convenience (SQLite / Firestore mirror, not required by backend):
 *       state, bio, photoURL
 *
 * Guarantees:
 *   - Mutex lock prevents concurrent sync loops.
 *   - Account-scoped dirty flag (@sadhaka_profile_dirty:<uid>) prevents cross-account leakage.
 *   - Guest accounts ('guest:*') never call backend profile sync.
 *   - Stale offline edits cannot overwrite newer server records (client_updated_at check).
 */

import AsyncStorage from '@react-native-async-storage/async-storage';
import { doc, setDoc } from 'firebase/firestore';
import { auth, db as firestoreDb } from '../config/firebase.js';
import { getBackendBaseUrl } from '../config/apiConfig.js';
import { getUserProfileFromDb, upsertUserProfile } from '../models/UserModel.js';

export const SERVER_AUTHORITATIVE_FIELDS = Object.freeze([
  'id',
  'uid',
  'email',
  'role',
  'status',
  'isGovVerified',
  'createdAt',
]);

export const EDITABLE_SYNC_FIELDS = Object.freeze([
  'fullName',
  'gender',
  'age',
  'dob',
  'phone',
  'location',
  'primarySport',
  'sportsInterests',
  'height',
  'weight',
]);

const DIRTY_KEY_PREFIX = '@sadhaka_profile_dirty:';
const FIRESTORE_DIRTY_KEY_PREFIX = '@sadhaka_firestore_profile_dirty:';
let isProfileSyncing = false;

export function buildFirestoreEditablePayload(localProfile = {}) {
  const allowed = {};
  for (const field of EDITABLE_SYNC_FIELDS) {
    if (localProfile[field] !== undefined && localProfile[field] !== null) {
      allowed[field] = localProfile[field];
    }
  }
  return allowed;
}

export function buildBackendProfilePayload(localProfile = {}, clientUpdatedAtIso = null) {
  const payload = {};
  if (localProfile.fullName || localProfile.name) {
    payload.full_name = String(localProfile.fullName || localProfile.name).trim().slice(0, 120);
  }
  if (localProfile.gender) payload.gender = String(localProfile.gender).slice(0, 32);
  if (localProfile.age !== undefined && localProfile.age !== null && localProfile.age !== '') {
    const numAge = Number(localProfile.age);
    if (Number.isFinite(numAge) && numAge >= 5 && numAge <= 120) payload.age = Math.round(numAge);
  }
  if (localProfile.dob) payload.dob = String(localProfile.dob).slice(0, 32);
  if (localProfile.phone) payload.phone = String(localProfile.phone).slice(0, 32);
  if (localProfile.location) payload.location = String(localProfile.location).slice(0, 120);
  if (localProfile.primarySport) payload.primary_sport = String(localProfile.primarySport).slice(0, 80);
  if (localProfile.sportsInterests) payload.sports_interests = String(localProfile.sportsInterests).slice(0, 500);
  if (localProfile.height !== undefined && localProfile.height !== null && localProfile.height !== '') {
    const h = Number(localProfile.height);
    if (Number.isFinite(h) && h >= 50 && h <= 280) payload.height_cm = h;
  }
  if (localProfile.weight !== undefined && localProfile.weight !== null && localProfile.weight !== '') {
    const w = Number(localProfile.weight);
    if (Number.isFinite(w) && w >= 15 && w <= 300) payload.weight_kg = w;
  }
  if (clientUpdatedAtIso) {
    payload.client_updated_at = clientUpdatedAtIso;
  }
  return payload;
}

export function mapServerProfileToLocal(serverProfile = {}) {
  return {
    id: serverProfile.id,
    email: serverProfile.email || '',
    role: serverProfile.role || 'athlete',
    status: serverProfile.status || 'active',
    fullName: serverProfile.full_name || 'Athlete',
    name: serverProfile.full_name || 'Athlete',
    gender: serverProfile.gender || 'male',
    age: serverProfile.age ?? null,
    dob: serverProfile.dob || null,
    phone: serverProfile.phone || null,
    location: serverProfile.location || null,
    primarySport: serverProfile.primary_sport || 'Cricket',
    sportsInterests: serverProfile.sports_interests || null,
    height: serverProfile.height_cm ?? null,
    weight: serverProfile.weight_kg ?? null,
    updatedAt: serverProfile.updated_at || null,
  };
}

export async function markProfileDirty(userId, updatedAtIso = new Date().toISOString()) {
  if (!userId || userId.startsWith('guest:') || userId === 'athlete-current') return;
  try {
    await AsyncStorage.setItem(`${DIRTY_KEY_PREFIX}${userId}`, updatedAtIso);
  } catch (e) {
    console.warn('[profileSync] Unable to persist dirty flag:', e?.message || e);
  }
}

export async function clearProfileDirty(userId) {
  if (!userId) return;
  try {
    await AsyncStorage.removeItem(`${DIRTY_KEY_PREFIX}${userId}`);
  } catch (e) {}
}

export async function markFirestoreProfileDirty(userId, updatedAtIso = new Date().toISOString()) {
  if (!userId || userId.startsWith('guest:') || userId === 'athlete-current') return;
  try {
    await AsyncStorage.setItem(`${FIRESTORE_DIRTY_KEY_PREFIX}${userId}`, updatedAtIso);
  } catch (e) {
    console.warn('[profileSync] Unable to persist Firestore dirty flag:', e?.message || e);
  }
}

export async function clearFirestoreProfileDirty(userId) {
  if (!userId) return;
  try {
    await AsyncStorage.removeItem(`${FIRESTORE_DIRTY_KEY_PREFIX}${userId}`);
  } catch (e) {}
}

export async function syncUserProfile(targetUserId = null) {
  const activeUserId = targetUserId || auth?.currentUser?.uid;
  if (!activeUserId || activeUserId.startsWith('guest:') || activeUserId === 'athlete-current' || activeUserId === 'user_athlete_001') {
    return { status: 'skipped', reason: 'no_authenticated_user' };
  }
  if (isProfileSyncing) {
    return { status: 'in_progress' };
  }

  isProfileSyncing = true;
  try {
    const headers = { 'Content-Type': 'application/json', Accept: 'application/json' };
    if (auth?.currentUser && auth.currentUser.uid === activeUserId) {
      try {
        const idToken = await auth.currentUser.getIdToken();
        if (idToken) headers.Authorization = `Bearer ${idToken}`;
      } catch (e) {
        console.warn('[profileSync] ID token refresh note:', e?.message || e);
      }
    }
    if (!headers.Authorization && typeof __DEV__ !== 'undefined' && __DEV__) {
      headers['X-Dev-User-Id'] = activeUserId;
    }
    if (!headers.Authorization && !headers['X-Dev-User-Id']) {
      return { status: 'skipped', reason: 'no_credentials' };
    }

    const baseUrl = getBackendBaseUrl();
    const dirtyAt = await AsyncStorage.getItem(`${DIRTY_KEY_PREFIX}${activeUserId}`).catch(() => null);

    // 1. Account-switch guard before writing
    if (auth?.currentUser && auth.currentUser.uid !== activeUserId) {
      return { status: 'aborted', reason: 'account_switched' };
    }

    let serverProfile = null;
    if (dirtyAt) {
      const local = (await getUserProfileFromDb(activeUserId)) || {};
      const payload = buildBackendProfilePayload(local, dirtyAt);
      const patchRes = await fetch(`${baseUrl}/auth/me`, {
        method: 'PATCH',
        headers,
        body: JSON.stringify(payload),
      });
      if (!patchRes.ok) {
        return { status: 'retry_later', httpStatus: patchRes.status };
      }
      serverProfile = await patchRes.json();
      await clearProfileDirty(activeUserId);
    } else {
      const getRes = await fetch(`${baseUrl}/auth/me`, { method: 'GET', headers });
      if (!getRes.ok) {
        return { status: 'retry_later', httpStatus: getRes.status };
      }
      serverProfile = await getRes.json();
    }

    // 2. Account-switch guard before local SQLite update
    if (auth?.currentUser && auth.currentUser.uid !== activeUserId) {
      return { status: 'aborted', reason: 'account_switched' };
    }

    const mapped = mapServerProfileToLocal(serverProfile);
    await upsertUserProfile(activeUserId, mapped);

    // Retry pending Firestore profile update using allowlisted editable fields only (never role/status/email)
    const fsDirtyAt = await AsyncStorage.getItem(`${FIRESTORE_DIRTY_KEY_PREFIX}${activeUserId}`).catch(() => null);
    let firestoreSynced = false;
    if (fsDirtyAt && firestoreDb && (!auth?.currentUser || auth.currentUser.uid === activeUserId)) {
      try {
        const localForFs = (await getUserProfileFromDb(activeUserId)) || mapped;
        const fsPayload = buildFirestoreEditablePayload(localForFs);
        if (Object.keys(fsPayload).length > 0) {
          await setDoc(doc(firestoreDb, 'users', activeUserId), fsPayload, { merge: true });
        }
        await clearFirestoreProfileDirty(activeUserId);
        firestoreSynced = true;
      } catch (fsErr) {
        console.warn('[profileSync] Firestore retry deferred (flag preserved):', fsErr?.message || fsErr);
      }
    }

    return { status: 'synced', profile: mapped, firestoreSynced };
  } catch (err) {
    console.warn('[profileSync] Sync error (dirty flag preserved for retry):', err?.message || err);
    return { status: 'error', error: err?.message };
  } finally {
    isProfileSyncing = false;
  }
}
