import { doc, setDoc, serverTimestamp } from 'firebase/firestore';
import { db, auth } from '../config/firebase';
import { 
  getPendingSessions, 
  requeueFailedSessions,
  updateSessionSyncStatus, 
  getPendingRecommendations, 
  updateRecommendationSyncStatus 
} from './localDb';
import { requeueFailedVideoUploads } from '../models/SessionModel.js';
import { initDb } from '../models/DatabaseModel.js';
import { getBackendBaseUrl } from '../config/apiConfig';
import { syncPendingVideoUploads } from './videoUploadSync.js';

// Execution lock and exponential backoff tracker (in-memory per session key)
let isPushSyncing = false;
let activePushSyncPromise = null;
const nextRetryAtMap = new Map();

function isPermanentHttpError(httpStatus) {
  // Only malformed/unsupported payloads are permanent; auth (401/403) and server/network
  // errors stay retryable so records recover once credentials or connectivity return.
  return [400, 415, 422].includes(httpStatus);
}

function scheduleBackoff(key, attempts) {
  // Exponential backoff capped at 5 minutes: 2s, 4s, 8s, 16s, ...
  const delayMs = Math.min(300000, 2000 * Math.pow(2, Math.max(0, attempts - 1)));
  nextRetryAtMap.set(key, Date.now() + delayMs);
}

/**
 * PUSH SYNC — Sessions (Device → Backend & Cloud Mirror)
 *
 * Synchronizes user-generated assessment sessions from local SQLite to:
 *  1. Primary: FastAPI Backend Service (/api/v1/assessments/sessions)
 *  2. Secondary Mirror: Google Firestore (users/{userId}/sessions/{firestoreAutoId})
 *
 * Guarantees:
 *  - User-isolated: strictly syncs records belonging to active authenticated user.
 *  - Quarantines unowned or mismatched records without leaking them.
 *  - Offline-first: SQLite remains the authoritative local store.
 *  - Idempotent: client_session_id (UUID) prevents duplicate inserts on retries.
 *  - Safe retry: Local sessions are NEVER deleted on failure.
 *  - Auth-aware: Uses Firebase ID token if authenticated, with dev bypass strictly in __DEV__.
 */
export async function syncPendingSessions(targetUserId = null, options = {}) {
  const { forceRetry = false } = options || {};
  const activeUserId = targetUserId || auth?.currentUser?.uid;
  if (!activeUserId) {
    console.log('[sessionSync] No active authenticated user. Skipping session sync.');
    return { status: 'idle', syncedCount: 0, failedCount: 0, errors: [] };
  }

  // Quarantine / isolate guest & legacy mock users — never push mock data to cloud
  if (activeUserId.startsWith('guest:') || activeUserId === 'athlete-current' || activeUserId === 'user_athlete_001') {
    console.log('[sessionSync] Guest or anonymous user active. Records preserved locally; skipping cloud sync.');
    return { status: 'idle', syncedCount: 0, failedCount: 0, errors: [] };
  }

  if (isPushSyncing) {
    console.log('[sessionSync] Push sync already in progress. Awaiting active sync run...');
    if (activePushSyncPromise) {
      try {
        return await activePushSyncPromise;
      } catch (e) {
        return { status: 'in_progress', syncedCount: 0, failedCount: 0, errors: [] };
      }
    }
    return { status: 'in_progress', syncedCount: 0, failedCount: 0, errors: [] };
  }

  isPushSyncing = true;
  let resolveSyncPromise = null;
  let rejectSyncPromise = null;
  activePushSyncPromise = new Promise((res, rej) => {
    resolveSyncPromise = res;
    rejectSyncPromise = rej;
  });
  activePushSyncPromise.catch(() => {});

  try {
    if (forceRetry) {
      nextRetryAtMap.clear();
      const requeued = await requeueFailedSessions(activeUserId);
      if (requeued > 0) {
        console.log(`[sessionSync] Re-queued ${requeued} previously failed session(s) for user ${activeUserId}.`);
      }
      const requeuedVideos = await requeueFailedVideoUploads(activeUserId).catch(() => 0);
      if (requeuedVideos > 0) {
        console.log(`[sessionSync] Re-queued ${requeuedVideos} failed/un-uploaded video(s) for user ${activeUserId}.`);
      }
    }

    const pendingSessions = await getPendingSessions(activeUserId);

    if (!pendingSessions || pendingSessions.length === 0) {
      console.log(`[sessionSync] No pending sessions to sync for user ${activeUserId}.`);
      // Still trigger recommendation and video uploads if any exist
      await syncPendingRecommendations(activeUserId).catch((err) =>
        console.warn('[sessionSync] Recommendation sync error:', err?.message || err)
      );
      // Kick off heavy video uploads in the background so session JSON sync never blocks UI
      syncPendingVideoUploads(activeUserId).catch((err) =>
        console.warn('[sessionSync] Video sync error:', err?.message || err)
      );
      const idleResult = { status: 'idle', syncedCount: 0, failedCount: 0, errors: [] };
      if (resolveSyncPromise) resolveSyncPromise(idleResult);
      return idleResult;
    }

    console.log(`[sessionSync] Found ${pendingSessions.length} pending session(s) for user ${activeUserId}.`);

    let syncedCount = 0;
    let failedCount = 0;
    const errors = [];
    const backendUrl = getBackendBaseUrl();

    for (const session of pendingSessions) {
      try {
        // Enforce ownership: record must belong to active user
        if (!session.userId || session.userId !== activeUserId) {
          console.warn(`[sessionSync] Session ${session.id} owner '${session.userId}' does not match active user '${activeUserId}'. Quarantining.`);
          continue;
        }

        // Respect exponential backoff window after transient failures
        const retryKey = `sess:${session.id}`;
        const retryAt = nextRetryAtMap.get(retryKey) || 0;
        if (retryAt > Date.now()) {
          continue;
        }

        // Check if user switched accounts or logged out during iteration
        const currentAuthId = auth?.currentUser?.uid;
        if (currentAuthId && currentAuthId !== activeUserId) {
          console.warn(`[sessionSync] Account switched from ${activeUserId} to ${currentAuthId} during sync loop. Aborting.`);
          break;
        }

        // 1. Build standardized mobile session payload with stable client_uuid
        const sessionPayload = {
          testId: session.testId || session.exerciseType,
          exerciseType: session.exerciseType,
          score: Number(session.score) || 0.0,
          repCount: Number(session.repCount) || 0,
          validReps: Number(session.valid_reps ?? session.validReps ?? 0) || 0,
          invalidReps: Number(session.invalid_reps ?? session.invalidReps ?? 0) || 0,
          duration: Number(session.duration) || 0.0,
          feedback: session.feedback || '',
          createdAt: session.createdAt,
          clientSessionId: session.client_uuid || String(session.id),
          localId: session.id,
          videoUri: session.videoUri || null,
          client_metadata: session.client_metadata
            ? (typeof session.client_metadata === 'string' ? JSON.parse(session.client_metadata) : session.client_metadata)
            : null,
          telemetry_history: session.telemetry_history
            ? (typeof session.telemetry_history === 'string' ? JSON.parse(session.telemetry_history) : session.telemetry_history)
            : null,
        };

        // 2. Resolve authentication credentials
        const headers = {
          'Content-Type': 'application/json',
          'Accept': 'application/json',
        };

        if (auth?.currentUser) {
          try {
            const idToken = await auth.currentUser.getIdToken();
            if (idToken) {
              headers['Authorization'] = `Bearer ${idToken}`;
            }
          } catch (tokenErr) {
            console.warn('[sessionSync] Could not refresh Firebase ID token:', tokenErr?.message || tokenErr);
          }
        }

        // In local development (__DEV__), if no real Firebase token is active, use dev headers
        if (!headers['Authorization'] && typeof __DEV__ !== 'undefined' && __DEV__) {
          headers['Authorization'] = `Bearer mock-token-${session.userId}`;
          headers['X-Dev-User-Id'] = session.userId;
        }

        let ingestedSessionId = null;
        let backendSuccess = false;
        let permanentFailure = false;

        // 3. Attempt ingestion to FastAPI Backend
        try {
          const controller = new AbortController();
          const timeoutId = setTimeout(() => controller.abort(), 10000);

          const backendRes = await fetch(`${backendUrl}/assessments/sessions`, {
            method: 'POST',
            headers,
            body: JSON.stringify(sessionPayload),
            signal: controller.signal,
          });
          clearTimeout(timeoutId);

          if (backendRes.status === 201 || backendRes.status === 200) {
            const resData = await backendRes.json();
            ingestedSessionId = resData.id;
            backendSuccess = true;
            nextRetryAtMap.delete(retryKey);
            console.log(
              `[sessionSync] Backend successfully ingested session ${session.id} (Status: ${backendRes.status}, Backend ID: ${ingestedSessionId}, Duplicate: ${Boolean(resData.is_duplicate)})`
            );
          } else {
            permanentFailure = isPermanentHttpError(backendRes.status);
            let errDetail = `HTTP ${backendRes.status}`;
            try {
              const errJson = await backendRes.json();
              if (errJson?.detail) errDetail = `HTTP ${backendRes.status}: ${String(errJson.detail).slice(0, 140)}`;
            } catch (_) {}
            errors.push({ sessionId: session.id, error: errDetail, permanent: permanentFailure });
            console.warn(`[sessionSync] Backend rejected session ${session.id} (${errDetail}, permanent: ${permanentFailure})`);
          }
        } catch (backendErr) {
          const msg = backendErr?.message || String(backendErr);
          errors.push({ sessionId: session.id, error: msg.slice(0, 160), permanent: false });
          console.warn(`[sessionSync] Backend request note for session ${session.id}:`, msg);
        }

        // 4. Secondary Mirror to Firestore using deterministic doc ID (idempotent on retries)
        if (backendSuccess && db) {
          try {
            const mirrorDocId = String(session.client_uuid || ingestedSessionId);
            const docRef = doc(db, 'users', session.userId, 'sessions', mirrorDocId);
            const firestorePayload = {
              ...sessionPayload,
              backendId: ingestedSessionId,
              syncedAt: serverTimestamp(),
            };
            await setDoc(docRef, firestorePayload, { merge: true });
          } catch (firestoreErr) {
            console.warn(`[sessionSync] Firestore mirror note for session ${session.id}:`, firestoreErr?.message || firestoreErr);
          }
        }

        // 5. Update local SQLite record status (FastAPI Backend is authoritative)
        if (backendSuccess && ingestedSessionId) {
          await updateSessionSyncStatus(session.id, ingestedSessionId, 'synced', session.syncAttempts || 0);
          syncedCount++;
        } else {
          const currentAttempts = (session.syncAttempts || 0) + 1;
          // Only permanent malformed-payload errors (400/415/422) transition to 'failed';
          // auth/network/5xx errors remain 'pending' with backoff so they auto-recover.
          const newStatus = permanentFailure ? 'failed' : 'pending';
          if (newStatus === 'pending') {
            scheduleBackoff(retryKey, currentAttempts);
          }
          await updateSessionSyncStatus(session.id, null, newStatus, currentAttempts);
          failedCount++;
        }
      } catch (sessionErr) {
        console.error(`[sessionSync] Error processing session ${session.id}:`, sessionErr);
        const currentAttempts = (session.syncAttempts || 0) + 1;
        const newStatus = currentAttempts >= 5 ? 'failed' : 'pending';
        await updateSessionSyncStatus(session.id, null, newStatus, currentAttempts);
        failedCount++;
      }
    }

    // Trigger recommendation sync alongside sessions
    try {
      await syncPendingRecommendations(activeUserId);
    } catch (recSyncErr) {
      console.warn('[sessionSync] Notice during recommendation synchronization:', recSyncErr?.message || recSyncErr);
    }

    // Kick off heavy video uploads asynchronously (videoUploadSync has its own mutex)
    // so the assessment result screen resolves to "Submitted" immediately after JSON persistence.
    syncPendingVideoUploads(activeUserId).catch((vidSyncErr) =>
      console.warn('[sessionSync] Notice during video synchronization:', vidSyncErr?.message || vidSyncErr)
    );

    const completeResult = {
      status: 'complete',
      syncedCount,
      failedCount,
      totalProcessed: pendingSessions.length,
      errors,
      lastError: errors.length > 0 ? errors[errors.length - 1].error : null,
    };
    if (resolveSyncPromise) resolveSyncPromise(completeResult);
    return completeResult;
  } catch (error) {
    console.error('[sessionSync] Critical error in syncPendingSessions:', error);
    if (rejectSyncPromise) rejectSyncPromise(error);
    throw error;
  } finally {
    isPushSyncing = false;
    activePushSyncPromise = null;
  }
}

/**
 * PUSH SYNC — Recommendations (Device -> Backend)
 * Synchronizes offline-generated recommendations to FastAPI backend without duplicating records.
 * Strictly scopes records to active authenticated user.
 */
export async function syncPendingRecommendations(targetUserId = null) {
  const activeUserId = targetUserId || auth?.currentUser?.uid;
  if (!activeUserId || activeUserId.startsWith('guest:') || activeUserId === 'athlete-current' || activeUserId === 'user_athlete_001') {
    return { status: 'idle', syncedCount: 0, failedCount: 0 };
  }

  const pending = await getPendingRecommendations(activeUserId);
  if (!pending || pending.length === 0) {
    return { status: 'idle', syncedCount: 0, failedCount: 0 };
  }

  const backendBaseUrl = getBackendBaseUrl();
  let syncedCount = 0;
  let failedCount = 0;

  // Authorization headers
  const headers = {
    'Content-Type': 'application/json',
    'Accept': 'application/json',
  };

  if (auth?.currentUser) {
    try {
      const idToken = await auth.currentUser.getIdToken();
      if (idToken) headers['Authorization'] = `Bearer ${idToken}`;
    } catch (e) {}
  }

  if (!headers['Authorization'] && typeof __DEV__ !== 'undefined' && __DEV__) {
    headers['Authorization'] = `Bearer mock-token-${activeUserId}`;
    headers['X-Dev-User-Id'] = activeUserId;
  }

  for (const rec of pending) {
    if (rec.userId !== activeUserId) continue;

    try {
      const payload = {
        athlete_id: rec.userId,
        rules_version: rec.rulesVersion,
        methodology: rec.methodology,
        input_data_hash: rec.inputDataHash,
        is_data_sufficient: Boolean(rec.isDataSufficient),
        readiness_score: rec.readinessScore,
        domain_scores: rec.domainScores,
        ranked_sports: rec.rankedSports,
        invalid_measurements: rec.invalidMeasurements,
        client_generated_at: rec.createdAt
      };

      // Correct endpoint path without duplicate /api/v1 prefix
      const res = await fetch(`${backendBaseUrl}/recommendations/sync`, {
        method: 'POST',
        headers,
        body: JSON.stringify(payload)
      });

      if (res.ok) {
        await updateRecommendationSyncStatus(rec.id, 'synced', rec.syncAttempts || 0, Date.now());
        syncedCount++;
      } else {
        const attempts = (rec.syncAttempts || 0) + 1;
        const newStatus = attempts >= 5 ? 'failed' : 'pending';
        await updateRecommendationSyncStatus(rec.id, newStatus, attempts);
        failedCount++;
      }
    } catch (e) {
      const attempts = (rec.syncAttempts || 0) + 1;
      const newStatus = attempts >= 5 ? 'failed' : 'pending';
      await updateRecommendationSyncStatus(rec.id, newStatus, attempts);
      failedCount++;
    }
  }

  return { status: 'complete', syncedCount, failedCount, totalProcessed: pending.length };
}

/**
 * PULL SYNC — Sessions (Backend -> Local SQLite)
 * Restores past assessment trial history onto new devices or after reinstallation.
 * Guarantees:
 *   - Only fetches sessions belonging to authenticated user.
 *   - Idempotently merges with local SQLite without duplicating existing records.
 *   - Never overwrites or touches locally pending unsynchronized assessments.
 */
export async function pullRemoteSessions(userId) {
  if (!userId || userId.startsWith('guest:') || userId === 'athlete-current' || userId === 'user_athlete_001') {
    return { status: 'skipped', pulledCount: 0 };
  }

  const backendUrl = getBackendBaseUrl();
  const headers = {
    'Accept': 'application/json',
  };

  if (auth?.currentUser) {
    try {
      const idToken = await auth.currentUser.getIdToken();
      if (idToken) headers['Authorization'] = `Bearer ${idToken}`;
    } catch (e) {}
  }

  if (!headers['Authorization'] && typeof __DEV__ !== 'undefined' && __DEV__) {
    headers['Authorization'] = `Bearer mock-token-${userId}`;
    headers['X-Dev-User-Id'] = userId;
  }

  try {
    const db = await initDb();
    const pageSize = 100;
    const maxRecords = 2000;
    let offset = 0;
    let pulledCount = 0;
    let totalRemote = 0;

    while (offset < maxRecords) {
      const currentAuthId = auth?.currentUser?.uid;
      if (currentAuthId && currentAuthId !== userId) {
        console.warn(`[sessionSync] Account switched during pullRemoteSessions (${userId} -> ${currentAuthId}). Aborting.`);
        break;
      }

      const res = await fetch(`${backendUrl}/assessments/sessions?limit=${pageSize}&offset=${offset}`, {
        method: 'GET',
        headers,
      });

      if (!res.ok) {
        console.warn(`[sessionSync] pullRemoteSessions returned HTTP ${res.status} at offset ${offset}`);
        if (offset === 0) return { status: 'failed', pulledCount: 0 };
        break;
      }

      const remoteSessions = await res.json();
      if (!Array.isArray(remoteSessions) || remoteSessions.length === 0) {
        break;
      }
      totalRemote += remoteSessions.length;

      for (const rem of remoteSessions) {
        if (db) {
          const clientKey = rem.client_session_id ? String(rem.client_session_id) : null;
          // Strictly user-scoped lookup so records from Account A never collide with Account B
          const existing = await db.getAllAsync(
            `SELECT id, syncStatus FROM sessions
             WHERE userId = ? AND (firebaseId = ? OR (? IS NOT NULL AND client_uuid = ?));`,
            [userId, rem.id, clientKey, clientKey]
          );

          if (!existing || existing.length === 0) {
            const clientUuid = clientKey || `remote_${rem.id}`;
            await db.runAsync(
              `INSERT OR IGNORE INTO sessions (
                client_uuid, firebaseId, userId, exerciseType, repCount, valid_reps, invalid_reps,
                score, feedback, duration, videoUri, videoUploadStatus, videoUploadAttempts,
                remoteVideoUri, client_metadata, telemetry_history, createdAt, syncStatus, syncAttempts
              ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
              [
                clientUuid,
                rem.id,
                userId,
                rem.test_id,
                rem.rep_count || 0,
                rem.valid_reps || 0,
                rem.invalid_reps || 0,
                rem.raw_score || 0,
                rem.feedback || '',
                rem.duration_seconds || 0,
                null,
                rem.video_upload_status || 'none',
                0,
                rem.video_uri || null,
                rem.client_metadata ? JSON.stringify(rem.client_metadata) : null,
                rem.telemetry_history ? JSON.stringify(rem.telemetry_history) : null,
                rem.created_at || new Date().toISOString(),
                'synced',
                0
              ]
            );
            pulledCount++;
          } else if (existing[0].syncStatus !== 'pending') {
            // Preserve local pending/uploading/failed video upload state so a remote 'none'
            // snapshot never cancels an in-flight or queued device video upload.
            const remoteUploaded = rem.video_upload_status === 'uploaded';
            const remotePlayableUri = remoteUploaded ? (rem.video_uri || null) : null;
            await db.runAsync(
              `UPDATE sessions SET firebaseId = COALESCE(firebaseId, ?),
                 videoUploadStatus = CASE
                   WHEN ? = 'uploaded' THEN 'uploaded'
                   WHEN videoUploadStatus IN ('pending', 'uploading', 'failed', 'rejected_oversized', 'rejected_format') THEN videoUploadStatus
                   ELSE COALESCE(?, videoUploadStatus)
                 END,
                 remoteVideoUri = COALESCE(?, remoteVideoUri)
               WHERE id = ? AND userId = ? AND syncStatus != 'pending';`,
              [
                rem.id,
                rem.video_upload_status || null,
                rem.video_upload_status || null,
                remotePlayableUri,
                existing[0].id,
                userId,
              ]
            );
          }
        }
      }

      if (remoteSessions.length < pageSize) {
        break;
      }
      offset += remoteSessions.length;
    }

    console.log(`[sessionSync] pullRemoteSessions restored ${pulledCount} new sessions (${totalRemote} fetched) for user ${userId}.`);
    return { status: 'complete', pulledCount, totalRemote };
  } catch (err) {
    console.warn('[sessionSync] pullRemoteSessions error:', err?.message || err);
    return { status: 'error', pulledCount: 0, error: err?.message };
  }
}
