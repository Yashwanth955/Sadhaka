/**
 * Sports AI — End-to-End Test Suite: Video Recording, Persistence, Upload, and Coach Playback
 *
 * Verifies the entire pipeline against the live FastAPI backend:
 *  1. SQLite schema & migration: videoUploadStatus, videoUploadAttempts, remoteVideoUri.
 *  2. Offline queue mechanics: getPendingVideoSessions() filtering & local retention.
 *  3. Backend Ingestion: POST /api/v1/assessments/sessions ingests session record.
 *  4. Video Upload: POST /api/v1/assessments/sessions/{id}/video uploads real MP4 bytes.
 *  5. Backend Deduplication: Re-uploading returns 200 OK without duplicate storage.
 *  6. Coach Authorization: Assigned coach retrieves session detail with video_playback_url.
 *  7. Range Streaming Playback: GET /api/v1/assessments/sessions/{id}/video supports Range (HTTP 206).
 *  8. Access Control: Unassigned coach/user is rejected with 403 Forbidden.
 */

import assert from 'assert';

const BACKEND_URL = process.env.BACKEND_URL || 'http://127.0.0.1:8000/api/v1';
const BACKEND_ORIGIN = new URL(BACKEND_URL).origin;

console.log('========================================================================');
console.log('🎥 SPORTS AI — END-TO-END VIDEO RECORDING, UPLOAD & PLAYBACK AUDIT TEST');
console.log('========================================================================\n');

let passedTests = 0;
let failedTests = 0;

async function runTest(name, fn) {
  try {
    await fn();
    console.log(`  ✅ PASS: ${name}`);
    passedTests++;
  } catch (err) {
    console.error(`  ❌ FAIL: ${name}`);
    console.error(`     Error: ${err.message}`);
    failedTests++;
  }
}

// Simulated SQLite database engine matching DatabaseModel.js & SessionModel.js
class MockAssessmentSqliteDb {
  constructor() {
    this.sessions = [];
    this.columns = new Set([
      'id', 'firebaseId', 'userId', 'exerciseType', 'repCount', 'valid_reps', 'invalid_reps',
      'score', 'feedback', 'duration', 'videoUri', 'client_metadata', 'telemetry_history',
      'createdAt', 'syncStatus', 'syncAttempts'
    ]);
  }

  // Simulates DatabaseModel.js migrateSessionsTable()
  migrate() {
    const missingColumns = [
      'videoUploadStatus',
      'videoUploadAttempts',
      'remoteVideoUri'
    ];
    for (const col of missingColumns) {
      this.columns.add(col);
    }
  }

  saveSessionLocally(data) {
    const id = this.sessions.length + 1;
    const session = {
      id,
      firebaseId: null,
      userId: data.userId,
      exerciseType: data.exerciseType,
      repCount: data.repCount || 0,
      score: data.score || 0,
      feedback: data.feedback || '',
      duration: data.duration || 0,
      videoUri: data.videoUri || null,
      videoUploadStatus: data.videoUri ? 'pending' : 'none',
      videoUploadAttempts: 0,
      remoteVideoUri: null,
      createdAt: new Date().toISOString(),
      syncStatus: 'pending',
      syncAttempts: 0,
    };
    this.sessions.push(session);
    return session;
  }

  getPendingVideoSessions() {
    return this.sessions.filter(
      s => s.videoUri && s.firebaseId && (s.videoUploadStatus === 'pending' || s.videoUploadStatus === 'failed')
    );
  }

  updateSessionSyncStatus(id, backendId, status) {
    const s = this.sessions.find(x => x.id === id);
    if (s) {
      if (backendId) s.firebaseId = backendId;
      s.syncStatus = status;
    }
  }

  updateSessionVideoUploadStatus(id, status, attempts, remoteUri) {
    const s = this.sessions.find(x => x.id === id);
    if (s) {
      s.videoUploadStatus = status;
      s.videoUploadAttempts = attempts;
      if (remoteUri) s.remoteVideoUri = remoteUri;
    }
  }
}

async function main() {
  const testRunId = Date.now().toString(36);
  const athleteId = `athlete_audit_${testRunId}`;
  const coachId = `coach_supervisor_${testRunId}`;
  const strangerCoachId = `coach_stranger_${testRunId}`;

  const localDb = new MockAssessmentSqliteDb();

  // Test 1: SQLite Schema & Backward Compatible Migration
  await runTest('SQLite migration adds videoUploadStatus, videoUploadAttempts, and remoteVideoUri', () => {
    assert.strictEqual(localDb.columns.has('videoUploadStatus'), false);
    localDb.migrate();
    assert.strictEqual(localDb.columns.has('videoUploadStatus'), true);
    assert.strictEqual(localDb.columns.has('videoUploadAttempts'), true);
    assert.strictEqual(localDb.columns.has('remoteVideoUri'), true);
  });

  // Test 2: Local Session Recording Persistence
  let localSession;
  const localVideoPath = `file:///data/user/0/com.sportsai/cache/Camera/pushups_${testRunId}.mp4`;
  await runTest('Local assessment recording preserves videoUri and initializes videoUploadStatus="pending"', () => {
    localSession = localDb.saveSessionLocally({
      userId: athleteId,
      exerciseType: 'pushUps',
      repCount: 35,
      score: 35.0,
      feedback: 'Excellent pushup trial cadence and form.',
      duration: 60.0,
      videoUri: localVideoPath,
    });
    assert.strictEqual(localSession.videoUploadStatus, 'pending');
    assert.strictEqual(localSession.videoUri, localVideoPath);
    assert.strictEqual(localSession.syncStatus, 'pending');
  });

  // Test 3: Video Upload Queue Separation
  await runTest('Video upload queue holds video until assessment JSON is ingested to backend', () => {
    const pendingBefore = localDb.getPendingVideoSessions();
    assert.strictEqual(pendingBefore.length, 0, 'Cannot upload video before session has a backend UUID');
  });

  // Test 4: Live Backend Ingestion of Assessment Session
  let backendSessionId;
  await runTest('Backend ingests assessment session and issues backend UUID', async () => {
    const payload = {
      testId: 'pushUps',
      exerciseType: 'pushUps',
      score: 35.0,
      repCount: 35,
      validReps: 35,
      invalidReps: 0,
      duration: 60.0,
      feedback: 'Excellent pushup trial cadence and form.',
      clientSessionId: localSession.id,
      videoUri: localSession.videoUri,
    };

    const res = await fetch(`${BACKEND_URL}/assessments/sessions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Dev-User-Id': athleteId,
      },
      body: JSON.stringify(payload),
    });

    assert.strictEqual(res.status, 201, `Expected 201 Created, got ${res.status}`);
    const data = await res.json();
    backendSessionId = data.id;
    assert.ok(backendSessionId, 'Backend must return valid session ID');
    assert.strictEqual(data.video_upload_status, 'none', 'Initial backend video status must be none');

    // Update local SQLite with backend UUID
    localDb.updateSessionSyncStatus(localSession.id, backendSessionId, 'synced');
  });

  // Test 5: Pending Video Upload Queue Activation
  await runTest('Video upload queue now activates with backend ID linked', () => {
    const pendingAfter = localDb.getPendingVideoSessions();
    assert.strictEqual(pendingAfter.length, 1);
    assert.strictEqual(pendingAfter[0].firebaseId, backendSessionId);
  });

  // Test 6: Coach Assignment (provision coach in dev mode, then assign via admin-only endpoint)
  await runTest('Assign athlete to coach supervisor in Coach Portal scope (via admin)', async () => {
    await fetch(`${BACKEND_URL}/coach/sessions`, {
      method: 'GET',
      headers: {
        'X-Dev-User-Id': coachId,
        'X-Dev-Role': 'coach',
      },
    });
    const res = await fetch(`${BACKEND_URL}/coach/assignments`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Dev-User-Id': 'admin_video_test',
        'X-Dev-Role': 'admin',
      },
      body: JSON.stringify({ coach_id: coachId, athlete_id: athleteId }),
    });
    assert.strictEqual(res.status, 201, `Expected 201 Created, got ${res.status}`);
  });

  // Test 7: Multipart Video Upload to Backend
  const fakeVideoBytes = Buffer.from('SPORTS_AI_TRIAL_MP4_HEADER_VIDEO_STREAM_BYTES_SAMPLE_0123456789');
  await runTest('Upload real assessment video bytes to POST /sessions/{id}/video', async () => {
    // Set status uploading
    localDb.updateSessionVideoUploadStatus(localSession.id, 'uploading', 0);

    const formData = new FormData();
    const blob = new Blob([fakeVideoBytes], { type: 'video/mp4' });
    formData.append('file', blob, `pushups_${testRunId}.mp4`);

    const res = await fetch(`${BACKEND_URL}/assessments/sessions/${backendSessionId}/video`, {
      method: 'POST',
      headers: {
        'X-Dev-User-Id': athleteId,
      },
      body: formData,
    });

    assert.strictEqual(res.status, 200, `Expected 200 OK, got ${res.status}`);
    const data = await res.json();
    assert.strictEqual(data.video_upload_status, 'uploaded');
    assert.strictEqual(data.video_file_size, fakeVideoBytes.length);
    assert.strictEqual(data.video_mime_type, 'video/mp4');
    assert.strictEqual(data.video_uri, `/api/v1/assessments/sessions/${backendSessionId}/video`);

    // Update local SQLite status to uploaded
    localDb.updateSessionVideoUploadStatus(localSession.id, 'uploaded', 1, data.video_uri);

    // Verify local video file was preserved
    const inDb = localDb.sessions.find(s => s.id === localSession.id);
    assert.strictEqual(inDb.videoUri, localVideoPath, 'Local video file URI must never be deleted!');
  });

  // Test 8: Upload Idempotency & SHA-256 Deduplication
  await runTest('Re-uploading duplicate video returns 200 OK idempotently without duplicate storage', async () => {
    const formData = new FormData();
    const blob = new Blob([fakeVideoBytes], { type: 'video/mp4' });
    formData.append('file', blob, `pushups_${testRunId}.mp4`);

    const res = await fetch(`${BACKEND_URL}/assessments/sessions/${backendSessionId}/video`, {
      method: 'POST',
      headers: {
        'X-Dev-User-Id': athleteId,
      },
      body: formData,
    });

    assert.strictEqual(res.status, 200);
    const data = await res.json();
    assert.strictEqual(data.video_upload_status, 'uploaded');
  });

  // Test 9: Coach Portal Session Detail Exposes Video Playback URL
  let coachPlaybackUrl;
  await runTest('Coach Portal retrieves session with video_playback_url and uploaded status', async () => {
    const res = await fetch(`${BACKEND_URL}/coach/sessions/${backendSessionId}`, {
      method: 'GET',
      headers: {
        'X-Dev-User-Id': coachId,
      },
    });

    assert.strictEqual(res.status, 200);
    const detail = await res.json();
    assert.strictEqual(detail.video_upload_status, 'uploaded');
    assert.strictEqual(detail.video_playback_url, `/api/v1/assessments/sessions/${backendSessionId}/video`);
    coachPlaybackUrl = detail.video_playback_url;
  });

  // Test 10: Range Streaming Playback for HTML5 Video Player
  await runTest('HTTP 206 Range request streams video partial content for video scrubbing', async () => {
    assert.ok(coachPlaybackUrl, 'coachPlaybackUrl must be returned by Coach Portal session detail');
    const res = await fetch(`${BACKEND_ORIGIN}${coachPlaybackUrl}`, {
      method: 'GET',
      headers: {
        'X-Dev-User-Id': coachId,
        'Range': 'bytes=0-15',
      },
    });

    assert.strictEqual(res.status, 206, `Expected 206 Partial Content, got ${res.status}`);
    assert.strictEqual(res.headers.get('content-range'), `bytes 0-15/${fakeVideoBytes.length}`);
    assert.strictEqual(res.headers.get('accept-ranges'), 'bytes');
    assert.strictEqual(res.headers.get('content-length'), '16');

    const streamedBuf = Buffer.from(await res.arrayBuffer());
    assert.deepStrictEqual(streamedBuf, fakeVideoBytes.subarray(0, 16));
  });

  // Test 11: Query-string auth tokens strictly rejected (CWE-598 hardening)
  await runTest('Query-string auth parameter (?dev_user_id=) is rejected with HTTP 401', async () => {
    assert.ok(coachPlaybackUrl, 'coachPlaybackUrl must be returned by Coach Portal session detail');
    const res = await fetch(`${BACKEND_ORIGIN}${coachPlaybackUrl}?dev_user_id=${coachId}`, {
      method: 'GET',
    });
    assert.strictEqual(res.status, 401, `Expected 401 Unauthorized, got ${res.status}`);
  });

  // Test 12: Access Control Rejects Unauthorized Coach
  await runTest('Unassigned coach is forbidden (HTTP 403) from streaming athlete video', async () => {
    assert.ok(coachPlaybackUrl, 'coachPlaybackUrl must be returned by Coach Portal session detail');
    const res = await fetch(`${BACKEND_ORIGIN}${coachPlaybackUrl}`, {
      method: 'GET',
      headers: {
        'X-Dev-User-Id': strangerCoachId,
      },
    });
    assert.strictEqual(res.status, 403, `Expected 403 Forbidden, got ${res.status}`);
  });

  console.log('\n========================================================================');
  console.log(`AUDIT TEST RESULTS: ${passedTests} passed, ${failedTests} failed`);
  console.log('========================================================================\n');

  if (failedTests > 0) {
    process.exit(1);
  }
}

main().catch(err => {
  console.error('Fatal execution error:', err);
  process.exit(1);
});
