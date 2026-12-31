import { Platform } from 'react-native';
import { initDb, webStore } from './DatabaseModel.js';
import { MOCK_USER_ID } from './UserModel.js';

const NOW = Date.now();
const ONE_DAY = 24 * 60 * 60 * 1000;

export const MOCK_SESSIONS = [
  // Day 0 (Today)
  {
    exerciseType: '30mSprintTest',
    repCount: 1,
    score: 4.12,
    feedback: 'Exceptional explosive start and acceleration. New Personal Best!',
    duration: 4.12,
    createdAt: new Date(NOW - 2 * 3600 * 1000).toISOString()
  },
  {
    exerciseType: 'verticalJumpTest',
    repCount: 1,
    score: 65.0,
    feedback: 'Explosive hip extension with 65cm vertical leap. Top 10% National tier.',
    duration: 3.5,
    createdAt: new Date(NOW - 4 * 3600 * 1000).toISOString()
  },
  {
    exerciseType: 'pushUpsTest',
    repCount: 48,
    score: 48.0,
    feedback: 'Full range of motion maintained for 48 reps in 60 seconds.',
    duration: 60.0,
    createdAt: new Date(NOW - 6 * 3600 * 1000).toISOString()
  },
  {
    exerciseType: 'plankTest',
    repCount: 1,
    score: 95.0,
    feedback: 'Strong core endurance with neutral spine and zero hip sag.',
    duration: 95.0,
    createdAt: new Date(NOW - 8 * 3600 * 1000).toISOString()
  },

  // Day 1 (Yesterday)
  {
    exerciseType: 'pushUpsTest',
    repCount: 46,
    score: 46.0,
    feedback: 'Consistent cadence with full chest lockout on all reps.',
    duration: 60.0,
    createdAt: new Date(NOW - ONE_DAY - 2 * 3600 * 1000).toISOString()
  },
  {
    exerciseType: 'shuttleRunTest',
    repCount: 1,
    score: 4.55,
    feedback: 'Sharp deceleration and low center of gravity on cone turns.',
    duration: 4.55,
    createdAt: new Date(NOW - ONE_DAY - 4 * 3600 * 1000).toISOString()
  },
  {
    exerciseType: 'squatsTest',
    repCount: 25,
    score: 25.0,
    feedback: 'Deep parallel knee bend with strong drive on ascent.',
    duration: 30.0,
    createdAt: new Date(NOW - ONE_DAY - 6 * 3600 * 1000).toISOString()
  },
  {
    exerciseType: 'standingBroadJumpTest',
    repCount: 1,
    score: 2.45,
    feedback: 'Solid two-foot takeoff and steady forward stick on landing.',
    duration: 2.5,
    createdAt: new Date(NOW - ONE_DAY - 8 * 3600 * 1000).toISOString()
  },

  // Day 2 (2 Days Ago)
  {
    exerciseType: 'squatsTest',
    repCount: 24,
    score: 24.0,
    feedback: 'Thighs reached parallel on all reps with consistent cadence.',
    duration: 30.0,
    createdAt: new Date(NOW - 2 * ONE_DAY - 2 * 3600 * 1000).toISOString()
  },
  {
    exerciseType: 'standingBroadJumpTest',
    repCount: 1,
    score: 2.40,
    feedback: 'Clean arm swing and balanced stick on landing pad.',
    duration: 2.5,
    createdAt: new Date(NOW - 2 * ONE_DAY - 4 * 3600 * 1000).toISOString()
  },
  {
    exerciseType: 'partialCurlUpTest',
    repCount: 30,
    score: 30.0,
    feedback: 'Smooth controlled abdominal flexions with zero neck strain.',
    duration: 30.0,
    createdAt: new Date(NOW - 2 * ONE_DAY - 6 * 3600 * 1000).toISOString()
  },
  {
    exerciseType: 'sitAndReachTest',
    repCount: 1,
    score: 33.5,
    feedback: 'Good posterior chain mobility and lower back flexibility.',
    duration: 5.0,
    createdAt: new Date(NOW - 2 * ONE_DAY - 8 * 3600 * 1000).toISOString()
  },

  // Day 3 (3 Days Ago)
  {
    exerciseType: 'sitAndReachTest',
    repCount: 1,
    score: 34.0,
    feedback: 'Excellent hamstring flexibility and spine mobility.',
    duration: 5.0,
    createdAt: new Date(NOW - 3 * ONE_DAY - 2 * 3600 * 1000).toISOString()
  },
  {
    exerciseType: '30mSprintTest',
    repCount: 1,
    score: 4.22,
    feedback: 'Consistent drive phase with good knee drive.',
    duration: 4.22,
    createdAt: new Date(NOW - 3 * ONE_DAY - 4 * 3600 * 1000).toISOString()
  },
  {
    exerciseType: 'pushUpsTest',
    repCount: 45,
    score: 45.0,
    feedback: 'Full repetition depth recorded across entire set.',
    duration: 60.0,
    createdAt: new Date(NOW - 3 * ONE_DAY - 6 * 3600 * 1000).toISOString()
  },
  {
    exerciseType: 'verticalJumpTest',
    repCount: 1,
    score: 63.5,
    feedback: 'Powerful countermovement jump with swift arm swing.',
    duration: 3.5,
    createdAt: new Date(NOW - 3 * ONE_DAY - 8 * 3600 * 1000).toISOString()
  },

  // Day 4 (4 Days Ago)
  {
    exerciseType: 'plankTest',
    repCount: 1,
    score: 95.0,
    feedback: 'Strong core endurance with neutral spine and zero hip sag.',
    duration: 95.0,
    createdAt: new Date(NOW - 4 * ONE_DAY - 2 * 3600 * 1000).toISOString()
  },
  {
    exerciseType: 'verticalJumpTest',
    repCount: 1,
    score: 63.0,
    feedback: 'High countermovement jump with strong ankle plantarflexion.',
    duration: 3.5,
    createdAt: new Date(NOW - 4 * ONE_DAY - 4 * 3600 * 1000).toISOString()
  },
  {
    exerciseType: 'shuttleRunTest',
    repCount: 1,
    score: 4.58,
    feedback: 'Quick deceleration and lateral change of direction.',
    duration: 4.58,
    createdAt: new Date(NOW - 4 * ONE_DAY - 6 * 3600 * 1000).toISOString()
  },
  {
    exerciseType: 'squatsTest',
    repCount: 24,
    score: 24.0,
    feedback: 'Solid squat volume with steady tempo throughout 30s.',
    duration: 30.0,
    createdAt: new Date(NOW - 4 * ONE_DAY - 8 * 3600 * 1000).toISOString()
  },

  // Day 5 (5 Days Ago)
  {
    exerciseType: 'partialCurlUpTest',
    repCount: 28,
    score: 28.0,
    feedback: 'Smooth controlled abdominal flexions with zero neck strain.',
    duration: 30.0,
    createdAt: new Date(NOW - 5 * ONE_DAY - 2 * 3600 * 1000).toISOString()
  },
  {
    exerciseType: 'pushUpsTest',
    repCount: 44,
    score: 44.0,
    feedback: 'Controlled upper body cadence through fatigue barrier.',
    duration: 60.0,
    createdAt: new Date(NOW - 5 * ONE_DAY - 4 * 3600 * 1000).toISOString()
  },
  {
    exerciseType: '30mSprintTest',
    repCount: 1,
    score: 4.20,
    feedback: 'Strong acceleration and posture out of starting blocks.',
    duration: 4.20,
    createdAt: new Date(NOW - 5 * ONE_DAY - 6 * 3600 * 1000).toISOString()
  },
  {
    exerciseType: 'standingBroadJumpTest',
    repCount: 1,
    score: 2.38,
    feedback: 'Explosive hip extension and two-foot landing.',
    duration: 2.5,
    createdAt: new Date(NOW - 5 * ONE_DAY - 8 * 3600 * 1000).toISOString()
  },

  // Day 6 (6 Days Ago)
  {
    exerciseType: 'shuttleRunTest',
    repCount: 1,
    score: 4.62,
    feedback: 'Good foot placement and center of gravity control on pivot lines.',
    duration: 4.62,
    createdAt: new Date(NOW - 6 * ONE_DAY - 2 * 3600 * 1000).toISOString()
  },
  {
    exerciseType: 'squatsTest',
    repCount: 22,
    score: 22.0,
    feedback: 'Steady tempo and balance throughout test block.',
    duration: 30.0,
    createdAt: new Date(NOW - 6 * ONE_DAY - 4 * 3600 * 1000).toISOString()
  },
  {
    exerciseType: 'sitAndReachTest',
    repCount: 1,
    score: 32.5,
    feedback: 'Controlled reach with knees flat on ground.',
    duration: 5.0,
    createdAt: new Date(NOW - 6 * ONE_DAY - 6 * 3600 * 1000).toISOString()
  },
  {
    exerciseType: 'plankTest',
    repCount: 1,
    score: 90.0,
    feedback: 'Consistent core tension held for full 90 seconds.',
    duration: 90.0,
    createdAt: new Date(NOW - 6 * ONE_DAY - 8 * 3600 * 1000).toISOString()
  }
];

/**
 * Saves a completed assessment session locally to SQLite.
 */
export async function saveSessionLocally(sessionData) {
  const {
    userId,
    exerciseType,
    repCount = 0,
    validReps,
    valid_reps,
    invalidReps,
    invalid_reps,
    score = 0,
    feedback = '',
    duration = 0,
    createdAt = new Date().toISOString(),
    videoUri = null,
    metadata,
    client_metadata = null,
    repHistory,
    telemetry_history = null,
  } = sessionData;

  const finalValidReps = Number(valid_reps !== undefined ? valid_reps : (validReps !== undefined ? validReps : 0)) || 0;
  const finalInvalidReps = Number(invalid_reps !== undefined ? invalid_reps : (invalidReps !== undefined ? invalidReps : 0)) || 0;
  const rawMeta = client_metadata ?? metadata;
  const finalMetadata = rawMeta ? (typeof rawMeta === 'string' ? rawMeta : JSON.stringify(rawMeta)) : null;
  const rawTelemetry = telemetry_history ?? repHistory;
  const finalTelemetry = rawTelemetry ? (typeof rawTelemetry === 'string' ? rawTelemetry : JSON.stringify(rawTelemetry)) : null;
  const finalVideoUri = videoUri ? String(videoUri) : null;

  const finalVideoUploadStatus = sessionData.videoUploadStatus || (finalVideoUri ? 'pending' : 'none');
  const finalVideoUploadAttempts = Number(sessionData.videoUploadAttempts || 0);
  const finalRemoteVideoUri = sessionData.remoteVideoUri || null;
  const finalClientUuid = sessionData.client_uuid || sessionData.clientSessionId || (
    typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID()
      : ('sess_' + Date.now() + '_' + Math.random().toString(36).substring(2, 9))
  );

  // Deduplicate by client_uuid so concurrent CameraScreen + ResultsScreen saves never duplicate local rows
  if (Platform.OS === 'web') {
    const existingWeb = webStore.sessions.find(s => s.client_uuid === finalClientUuid && s.userId === userId);
    if (existingWeb) return existingWeb;
    const newSession = {
      id: webStore.sessions.length + 1,
      client_uuid: finalClientUuid,
      firebaseId: null,
      userId,
      exerciseType,
      repCount,
      valid_reps: finalValidReps,
      invalid_reps: finalInvalidReps,
      score,
      feedback,
      duration,
      videoUri: finalVideoUri,
      videoUploadStatus: finalVideoUploadStatus,
      videoUploadAttempts: finalVideoUploadAttempts,
      remoteVideoUri: finalRemoteVideoUri,
      client_metadata: finalMetadata,
      telemetry_history: finalTelemetry,
      createdAt,
      syncStatus: 'pending',
      syncAttempts: 0
    };
    webStore.sessions.push(newSession);
    return newSession;
  }

  const db = await initDb();
  if (!db) {
    const newSession = {
      id: webStore.sessions.length + 1,
      client_uuid: finalClientUuid,
      firebaseId: null,
      userId,
      exerciseType,
      repCount,
      valid_reps: finalValidReps,
      invalid_reps: finalInvalidReps,
      score,
      feedback,
      duration,
      videoUri: finalVideoUri,
      videoUploadStatus: finalVideoUploadStatus,
      videoUploadAttempts: finalVideoUploadAttempts,
      remoteVideoUri: finalRemoteVideoUri,
      client_metadata: finalMetadata,
      telemetry_history: finalTelemetry,
      createdAt,
      syncStatus: 'pending',
      syncAttempts: 0
    };
    webStore.sessions.push(newSession);
    return newSession;
  }

  const existingRow = await db.getFirstAsync(
    `SELECT * FROM sessions WHERE client_uuid = ? AND userId = ? LIMIT 1;`,
    [finalClientUuid, userId]
  ).catch(() => null);
  if (existingRow) {
    return existingRow;
  }

  const result = await db.runAsync(
    `INSERT INTO sessions (
      client_uuid, firebaseId, userId, exerciseType, repCount, valid_reps, invalid_reps,
      score, feedback, duration, videoUri, videoUploadStatus, videoUploadAttempts, remoteVideoUri,
      client_metadata, telemetry_history, createdAt, syncStatus, syncAttempts
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
    [
      finalClientUuid, null, userId, exerciseType, repCount, finalValidReps, finalInvalidReps,
      score, feedback, duration, finalVideoUri, finalVideoUploadStatus, finalVideoUploadAttempts, finalRemoteVideoUri,
      finalMetadata, finalTelemetry, createdAt, 'pending', 0
    ]
  );

  return {
    id: result.lastInsertRowId,
    client_uuid: finalClientUuid,
    firebaseId: null,
    userId,
    exerciseType,
    repCount,
    valid_reps: finalValidReps,
    invalid_reps: finalInvalidReps,
    score,
    feedback,
    duration,
    videoUri: finalVideoUri,
    videoUploadStatus: finalVideoUploadStatus,
    videoUploadAttempts: finalVideoUploadAttempts,
    remoteVideoUri: finalRemoteVideoUri,
    client_metadata: finalMetadata,
    telemetry_history: finalTelemetry,
    createdAt,
    syncStatus: 'pending',
    syncAttempts: 0
  };
}

/**
 * Retrieves assessment session history for a specified user ID.
 */
export async function getSessionHistory(userId) {
  if (Platform.OS === 'web') {
    return webStore.sessions
      .filter(s => s.userId === userId)
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  }

  const db = await initDb();
  if (!db) {
    return webStore.sessions
      .filter(s => s.userId === userId)
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  }

  return await db.getAllAsync(`SELECT * FROM sessions WHERE userId = ? ORDER BY createdAt DESC;`, [userId]);
}

/**
 * Retrieves pending sessions waiting to sync to the backend, strictly scoped to authenticated user.
 */
export async function getPendingSessions(userId) {
  if (!userId) return [];

  if (Platform.OS === 'web') {
    return webStore.sessions.filter(s => s.syncStatus === 'pending' && s.userId === userId);
  }

  const db = await initDb();
  if (!db) return webStore.sessions.filter(s => s.syncStatus === 'pending' && s.userId === userId);

  return await db.getAllAsync(
    `SELECT * FROM sessions WHERE syncStatus = 'pending' AND userId = ? ORDER BY id ASC;`,
    [userId]
  );
}

/**
 * Re-queues previously failed sessions for an explicit user-triggered retry (e.g., after auth/network fix).
 * Strictly scoped to the authenticated userId so records never cross accounts.
 */
export async function requeueFailedSessions(userId) {
  if (!userId) return 0;

  if (Platform.OS === 'web') {
    let count = 0;
    for (const s of webStore.sessions) {
      if (s.userId === userId && s.syncStatus === 'failed') {
        s.syncStatus = 'pending';
        s.syncAttempts = 0;
        count++;
      }
    }
    return count;
  }

  const db = await initDb();
  if (!db) return 0;

  const res = await db.runAsync(
    `UPDATE sessions SET syncStatus = 'pending', syncAttempts = 0 WHERE userId = ? AND syncStatus = 'failed';`,
    [userId]
  );
  return res?.changes || 0;
}

/**
 * Re-queues failed or clobbered local video uploads for an explicit user-triggered retry.
 * Strictly scoped to authenticated userId and preserves already-uploaded (/api/...) videos.
 */
export async function requeueFailedVideoUploads(userId) {
  if (!userId) return 0;

  if (Platform.OS === 'web') {
    let count = 0;
    for (const s of webStore.sessions) {
      const hasLocal = s.videoUri && (s.videoUri.startsWith('file://') || s.videoUri.startsWith('content://'));
      const hasRemote = s.remoteVideoUri && String(s.remoteVideoUri).startsWith('/api/');
      if (s.userId === userId && hasLocal && !hasRemote && ['failed', 'none', 'uploading'].includes(s.videoUploadStatus)) {
        s.videoUploadStatus = 'pending';
        s.videoUploadAttempts = 0;
        count++;
      }
    }
    return count;
  }

  const db = await initDb();
  if (!db) return 0;

  const res = await db.runAsync(
    `UPDATE sessions
     SET videoUploadStatus = 'pending',
         videoUploadAttempts = 0
     WHERE userId = ?
       AND videoUri IS NOT NULL
       AND videoUri != ''
       AND (videoUri LIKE 'file://%' OR videoUri LIKE 'content://%')
       AND (remoteVideoUri IS NULL OR remoteVideoUri NOT LIKE '/api/%')
       AND videoUploadStatus IN ('failed', 'none', 'uploading', 'rejected_oversized');`,
    [userId]
  );
  return res?.changes || 0;
}

/**
 * Updates sync status of a local session record.
 */
export async function updateSessionSyncStatus(localId, firebaseId, syncStatus, syncAttempts = 0) {
  if (Platform.OS === 'web') {
    const session = webStore.sessions.find(s => s.id === localId);
    if (session) {
      if (firebaseId !== null) session.firebaseId = firebaseId;
      session.syncStatus = syncStatus;
      session.syncAttempts = syncAttempts;
    }
    return;
  }

  const db = await initDb();
  if (!db) return;

  await db.runAsync(
    `UPDATE sessions SET firebaseId = COALESCE(?, firebaseId), syncStatus = ?, syncAttempts = ? WHERE id = ?;`,
    [firebaseId, syncStatus, syncAttempts, localId]
  );
}

/**
 * Retrieves assessment sessions with recorded videos awaiting upload to the backend, strictly scoped to user.
 * Sessions must already have a valid backend/firebaseId to link the video to.
 */
export async function getPendingVideoSessions(userId) {
  if (!userId) return [];

  if (Platform.OS === 'web') {
    return webStore.sessions.filter(
      s =>
        s.videoUri &&
        s.firebaseId &&
        s.userId === userId &&
        (s.videoUploadStatus === 'pending' ||
          s.videoUploadStatus === 'uploading' ||
          (s.videoUploadStatus === 'failed' && (s.videoUploadAttempts || 0) < 5))
    );
  }

  const db = await initDb();
  if (!db) {
    return webStore.sessions.filter(
      s =>
        s.videoUri &&
        s.firebaseId &&
        s.userId === userId &&
        (s.videoUploadStatus === 'pending' ||
          s.videoUploadStatus === 'uploading' ||
          (s.videoUploadStatus === 'failed' && (s.videoUploadAttempts || 0) < 5))
    );
  }

  return await db.getAllAsync(
    `SELECT * FROM sessions 
     WHERE videoUri IS NOT NULL 
       AND videoUri != '' 
       AND firebaseId IS NOT NULL 
       AND COALESCE(videoUploadAttempts, 0) < 5
       AND (
         videoUploadStatus IN ('pending', 'uploading', 'failed')
         OR (
           videoUploadStatus = 'none'
           AND (videoUri LIKE 'file://%' OR videoUri LIKE 'content://%')
           AND (remoteVideoUri IS NULL OR remoteVideoUri NOT LIKE '/api/%')
         )
       )
       AND userId = ? 
     ORDER BY id ASC;`,
    [userId]
  );
}

/**
 * Updates video upload status, attempts, and remote playback URI for a session.
 */
export async function updateSessionVideoUploadStatus(localId, videoUploadStatus, videoUploadAttempts = 0, remoteVideoUri = null) {
  if (Platform.OS === 'web') {
    const session = webStore.sessions.find(s => s.id === localId);
    if (session) {
      session.videoUploadStatus = videoUploadStatus;
      session.videoUploadAttempts = videoUploadAttempts;
      if (remoteVideoUri) session.remoteVideoUri = remoteVideoUri;
    }
    return;
  }

  const db = await initDb();
  if (!db) return;

  await db.runAsync(
    `UPDATE sessions 
     SET videoUploadStatus = ?, 
         videoUploadAttempts = ?, 
         remoteVideoUri = COALESCE(?, remoteVideoUri) 
     WHERE id = ?;`,
    [videoUploadStatus, videoUploadAttempts, remoteVideoUri, localId]
  );
}

/**
 * Seeds default mock sessions for Aarav Sharma into SQLite or webStore.
 */
export async function seedMockSessionsIfEmpty(db) {
  if (Platform.OS === 'web') {
    if (webStore.sessions.length === 0) {
      MOCK_SESSIONS.forEach((s, idx) => {
        webStore.sessions.push({ ...s, id: idx + 1, userId: MOCK_USER_ID, syncStatus: 'synced', syncAttempts: 0 });
      });
    }
    return;
  }

  if (!db) return;

  try {
    const sessionCount = await db.getFirstAsync(`SELECT COUNT(*) as count FROM sessions WHERE userId = ?;`, [MOCK_USER_ID]);
    if (!sessionCount || sessionCount.count === 0) {
      for (const s of MOCK_SESSIONS) {
        await db.runAsync(
          `INSERT INTO sessions (firebaseId, userId, exerciseType, repCount, score, feedback, duration, createdAt, syncStatus, syncAttempts)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
          [null, MOCK_USER_ID, s.exerciseType, s.repCount, s.score, s.feedback, s.duration, s.createdAt, 'synced', 0]
        );
      }
    }

    // Note: Never reassign unowned/null userId rows to MOCK_USER_ID (prevents cross-account leaks).
  } catch (err) {
    console.warn('[SessionModel] seedMockSessions error:', err);
  }
}
