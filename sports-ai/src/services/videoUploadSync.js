import { auth } from '../config/firebase.js';
import { getBackendBaseUrl } from '../config/apiConfig.js';
import { 
  getPendingVideoSessions, 
  getSessionHistory,
  updateSessionVideoUploadStatus 
} from '../models/SessionModel.js';

let isVideoSyncing = false;

/**
 * Native-safe multipart upload using XMLHttpRequest.
 * Expo SDK 57 / Winter fetch throws "Unsupported FormDataPart implementation" for
 * React Native { uri, name, type } file parts, while XMLHttpRequest delegates
 * directly to OkHttp MultipartBody on Android (and works identically on iOS/Web).
 */
function uploadMultipartWithXHR(url, headers, formData, timeoutMs = 60000) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', url);
    xhr.timeout = timeoutMs;
    if (headers) {
      Object.entries(headers).forEach(([key, value]) => {
        if (value != null && key.toLowerCase() !== 'content-type') {
          xhr.setRequestHeader(key, String(value));
        }
      });
    }
    xhr.onload = () => {
      resolve({
        status: xhr.status,
        text: () => Promise.resolve(xhr.responseText || ''),
        json: () => {
          try {
            return Promise.resolve(JSON.parse(xhr.responseText || '{}'));
          } catch (e) {
            return Promise.reject(new Error(`Invalid JSON response: ${(xhr.responseText || '').slice(0, 120)}`));
          }
        },
      });
    };
    xhr.onerror = () => reject(new Error(`Network error during multipart upload (status=${xhr.status})`));
    xhr.ontimeout = () => reject(new Error(`Video upload timed out after ${Math.round(timeoutMs / 1000)}s`));
    xhr.onabort = () => reject(new Error('Video upload aborted'));
    xhr.send(formData);
  });
}

/**
 * PUSH SYNC — Assessment Trial Videos (Device → Persistent Backend Storage)
 *
 * Requirements & Guarantees:
 *  1. Decoupled from assessment JSON sync: metric data syncs first, heavy video syncs asynchronously.
 *  2. Links video directly to backend assessment session UUID.
 *  3. Idempotent & deduplicated: SHA-256 validation prevents redundant storage on backend.
 *  4. Separate tracking: tracks videoUploadStatus ('pending', 'uploading', 'uploaded', 'failed')
 *     without altering session syncStatus.
 *  5. Local retention: Never deletes local video before upload is confirmed; preserves local copy
 *     for on-device playback.
 *  6. Offline retry queue: Automatically retries on network recovery up to 5 attempts before terminal fail.
 */
export async function syncPendingVideoUploads(targetUserId = null, onlyLocalSessionId = null) {
  const activeUserId = targetUserId || auth?.currentUser?.uid;
  if (!activeUserId || activeUserId.startsWith('guest:') || activeUserId === 'athlete-current') {
    return { status: 'idle', uploadedCount: 0, failedCount: 0 };
  }

  if (isVideoSyncing) {
    console.log('[videoUploadSync] Video upload sync already in progress. Skipping redundant invocation.');
    return { status: 'in_progress', uploadedCount: 0, failedCount: 0 };
  }

  isVideoSyncing = true;

  try {
    const allPending = await getPendingVideoSessions(activeUserId);
    const pendingVideos = onlyLocalSessionId != null
      ? (allPending || []).filter(s => s.id === onlyLocalSessionId || s.client_uuid === onlyLocalSessionId)
      : allPending;

    if (!pendingVideos || pendingVideos.length === 0) {
      const userRows = await getSessionHistory(activeUserId).catch(() => []);
      const summary = (userRows || []).slice(0, 5).map(r => (
        `id=${r.id} fb=${r.firebaseId ? 'Y' : 'N'} vid=${r.videoUri ? 'Y' : 'N'} st=${r.videoUploadStatus} att=${r.videoUploadAttempts} rem=${r.remoteVideoUri ? String(r.remoteVideoUri).slice(0, 20) : 'null'}`
      )).join(' | ');
      console.log(`[videoUploadSync] 0 pending videos for ${activeUserId} (total user rows=${(userRows || []).length}). ${summary}`);
      return { status: 'idle', uploadedCount: 0, failedCount: 0 };
    }

    console.log(`[videoUploadSync] Found ${pendingVideos.length} pending video(s) for user ${activeUserId}.`);

    let uploadedCount = 0;
    let failedCount = 0;
    const backendUrl = getBackendBaseUrl();

    for (const session of pendingVideos) {
      try {
        if (!session.userId || session.userId !== activeUserId) {
          console.warn(`[videoUploadSync] Skipping session ${session.id}: owner '${session.userId}' != active '${activeUserId}'.`);
          continue;
        }

        // Abort if user logged out or switched during sync
        const currentAuthId = auth?.currentUser?.uid;
        if (currentAuthId && currentAuthId !== activeUserId) {
          console.warn(`[videoUploadSync] Account switched during upload loop. Aborting.`);
          break;
        }
        const backendSessionId = session.firebaseId;
        if (!backendSessionId) {
          console.log(`[videoUploadSync] Session ${session.id} not yet ingested to backend. Skipping video upload until session sync.`);
          continue;
        }

        if (!session.videoUri) {
          await updateSessionVideoUploadStatus(session.id, 'none', session.videoUploadAttempts || 0);
          continue;
        }

        const rawUri = String(session.videoUri);
        const filename = rawUri.split('/').pop() || `trial_${session.id}.mp4`;
        const ext = (filename.split('.').pop() || 'mp4').toLowerCase();
        const mimeMap = {
          mp4: 'video/mp4',
          mov: 'video/quicktime',
          webm: 'video/webm',
          m4v: 'video/x-m4v',
        };
        const mimeType = mimeMap[ext] || 'video/mp4';
        const fileUri = (rawUri.startsWith('file://') || rawUri.startsWith('content://') || rawUri.startsWith('http://') || rawUri.startsWith('https://'))
          ? rawUri
          : `file://${rawUri}`;

        // Construct multipart form data
        const formData = new FormData();
        formData.append('file', {
          uri: fileUri,
          name: filename,
          type: mimeType,
        });

        // Resolve authorization headers
        const headers = {
          'Accept': 'application/json',
        };

        if (auth?.currentUser) {
          try {
            const idToken = await auth.currentUser.getIdToken();
            if (idToken) headers['Authorization'] = `Bearer ${idToken}`;
          } catch (tokenErr) {
            console.warn('[videoUploadSync] Could not refresh Firebase ID token:', tokenErr?.message || tokenErr);
          }
        }

        if (!headers['Authorization'] && typeof __DEV__ !== 'undefined' && __DEV__) {
          headers['Authorization'] = `Bearer mock-token-${session.userId || 'athlete'}`;
          headers['X-Dev-User-Id'] = session.userId || 'athlete';
        }

        // Mark local state as uploading
        await updateSessionVideoUploadStatus(
          session.id,
          'uploading',
          session.videoUploadAttempts || 0,
          session.remoteVideoUri
        );

        console.log(`[videoUploadSync] Uploading session ${session.id} -> ${backendSessionId} (${filename}, ${mimeType})`);
        const uploadRes = await uploadMultipartWithXHR(
          `${backendUrl}/assessments/sessions/${backendSessionId}/video`,
          headers,
          formData,
          60000
        );

        if (uploadRes.status === 200 || uploadRes.status === 201) {
          const resData = await uploadRes.json();
          const remoteUri = resData.video_uri || `/api/v1/assessments/sessions/${backendSessionId}/video`;

          await updateSessionVideoUploadStatus(
            session.id,
            'uploaded',
            (session.videoUploadAttempts || 0) + 1,
            remoteUri
          );
          console.log(`[videoUploadSync] Video for session ${session.id} successfully uploaded (Backend URI: ${remoteUri}).`);
          uploadedCount++;
        } else if (uploadRes.status === 413) {
          console.warn(`[videoUploadSync] Video file for session ${session.id} exceeds size limit (413).`);
          await updateSessionVideoUploadStatus(session.id, 'rejected_oversized', (session.videoUploadAttempts || 0) + 1);
          failedCount++;
        } else if (uploadRes.status === 415) {
          console.warn(`[videoUploadSync] Video format for session ${session.id} rejected (415).`);
          await updateSessionVideoUploadStatus(session.id, 'rejected_format', (session.videoUploadAttempts || 0) + 1);
          failedCount++;
        } else {
          const currentAttempts = (session.videoUploadAttempts || 0) + 1;
          const nextStatus = currentAttempts >= 5 ? 'failed' : 'pending';
          const errText = await uploadRes.text().catch(() => '');
          console.warn(`[videoUploadSync] Backend returned HTTP ${uploadRes.status} for session ${session.id}: ${errText.slice(0, 200)}. Setting status to ${nextStatus}.`);
          await updateSessionVideoUploadStatus(session.id, nextStatus, currentAttempts);
          failedCount++;
        }
      } catch (err) {
        console.warn(`[videoUploadSync] Error uploading video for session ${session.id} (${session.videoUri}): ${err?.name || 'Error'}: ${err?.message || err}`);
        const currentAttempts = (session.videoUploadAttempts || 0) + 1;
        const nextStatus = currentAttempts >= 5 ? 'failed' : 'pending';
        await updateSessionVideoUploadStatus(session.id, nextStatus, currentAttempts);
        failedCount++;
      }
    }

    return {
      status: 'complete',
      uploadedCount,
      failedCount,
      totalProcessed: pendingVideos.length,
    };
  } finally {
    isVideoSyncing = false;
  }
}

/**
 * Triggers video upload for a single specific session.
 */
export async function uploadSingleSessionVideo(localSessionId, targetUserId = null) {
  try {
    return await syncPendingVideoUploads(targetUserId, localSessionId);
  } catch (err) {
    console.warn(`[videoUploadSync] uploadSingleSessionVideo error:`, err);
    return null;
  }
}
