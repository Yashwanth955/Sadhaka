# SADHAKA — Assessment Data Synchronization Root-Cause Report

**Date:** 2026-12-23  
**Status:** **Root Causes Confirmed & Fixed in Code — Physical End-to-End Verification Blocked Until USB Reconnect, New APK Install & Backend Restart**

---

## 1. Exact Root Causes of Missing Dashboard Data

Five stacked defects prevented phone-submitted assessments from reaching the backend database and appearing in the Coach and Admin dashboards:

1. **Android Release Cleartext HTTP Block (PRIMARY BLOCKER — Confirmed in real phone `logcat`):**
   - Phone was still running the older release APK (pre-`17:08:51` build, before `network_security_config.xml` was added) because USB disconnected during install.
   - Every outgoing POST/GET to `http://192.168.1.2:8000/api/v1/...` failed at the Android OS layer:
     ```
     fetch failed: java.net.UnknownServiceException: CLEARTEXT communication to 192.168.1.2 not permitted by network security policy
     ```
2. **Backend Running Process Has Stale `.env` Without Firebase Admin Certificate:**
   - [backend/.env](file:///c:/project/Sports%20AI/backend/.env) line 8 originally had double double-quotes `""C:\project\Keys\...""`, causing `python-dotenv` to silently drop `FIREBASE_CREDENTIALS_PATH`.
   - Line 8 is now fixed and standalone initialization succeeded (`CERT_PROJECT_ID = sadhaka-26`, `LOADED_FIREBASE_APP = True`).
   - **However, PID `36044` (elevated/unowned terminal) is still listening on port `8000` with the old `.env`**, so real Firebase ID tokens fail verification with `HTTP 401` until that terminal is closed and restarted.
3. **Mock/Fallback User Active on Phone (`user_athlete_001`):**
   - Live `logcat` showed: `[sessionSync] Found 3 pending session(s) for user user_athlete_001.`
   - Without an authenticated Firebase user (`auth.currentUser`), no Firebase ID token can be sent to the backend. Those 3 records remain safely preserved on-device and are **not** reassigned automatically to another user.
4. **Silent Failure UI & Stranded `'failed'` Queue (`sessionSync.js`, `SessionModel.js`, `AssessmentResultsScreen.js`):**
   - `sessionSync.js` previously marked `HTTP 401` / `403` / `>= 5` transient network errors as **`syncStatus = 'failed'`**, and `getPendingSessions()` only queries `'pending'` — permanently stranding unsynced records.
   - `AssessmentResultsScreen.js` only rendered `submitMessage` when `isSubmitted === true` and **never rendered `submitError` at all**, so users saw no error reason and no retry button.
   - `saveSessionLocally()` did not deduplicate by `client_uuid`, so concurrent calls from `CameraScreen.js` and `AssessmentResultsScreen.js` could insert duplicate local SQLite rows.
   - `sessionSync.js` sent `testId: session.exerciseType` instead of `session.testId || session.exerciseType`, and [session.py](file:///c:/project/Sports%20AI/backend/src/schemas/session.py) lacked aliases for `jumping_jacks`, `partialcurlup`, `singlelegbalance`, `shouldermobility`, `lateralmovement`, and several manual tests.
5. **Coach Visibility Requires Assignment (By Design — RBAC Intact):**
   - Once synced, new assessments appear immediately in the **Admin Dashboard**.
   - **Coach Dashboard** (`CoachDashboardService.get_assigned_athlete_ids`) strictly shows only athletes assigned to that coach in `coach_athlete_assignments`. Newly registered athletes must be assigned via Admin Portal → Coaches → Assign Athletes.

---

## 2. Actual Mobile Runtime & API Evidence

- **Captured on device `f05f46ae1144` (`23076RN4BI`, Android `17`, `PID 23126`):**
  ```text
  [referenceDataSync] Reference data pull complete. Synced 29 test(s) and 11 sport(s) to SQLite.
  [sessionSync] Found 3 pending session(s) for user user_athlete_001.
  [sessionSync] Backend request note for session 29: fetch failed: java.net.UnknownServiceException: CLEARTEXT communication to 192.168.1.2 not permitted by network security policy
  [sessionSync] Backend request note for session 30: fetch failed: java.net.UnknownServiceException: CLEARTEXT communication to 192.168.1.2 not permitted by network security policy
  [sessionSync] Backend request note for session 31: fetch failed: java.net.UnknownServiceException: CLEARTEXT communication to 192.168.1.2 not permitted by network security policy
  [sessionSync] pullRemoteSessions error: fetch failed: java.net.UnknownServiceException: CLEARTEXT communication to 192.168.1.2 not permitted by network security policy
  ```
- **Current ADB state:** `0` devices attached (`adb devices -l` empty), so phone SQLite inspection of the latest post-test rows cannot run until USB is reconnected. *(Direct release SQLite inspection requires `run-as` on debuggable builds; non-destructive diagnostics rely on `[sessionSync]`/`[POSE_DIAG]` logcat.)*

---

## 3. Database Comparison (Confirmed Authoritative Backend DB)

| Database File | Modified | Users | Sessions | Alembic | Assignments | Latest Session Timestamp |
| :--- | :--- |---:|---:|---|---:|---|
| [backend/sports_ai.db](file:///c:/project/Sports%20AI/backend/sports_ai.db) **(AUTHORITATIVE)** | `2026-12-23T16:53:25` | **220** | **247** | `006_sync_full_schema` | 166 | `2026-12-23 06:17:51` (`athlete_7c4733`, automated test) |
| [sports_ai.db](file:///c:/project/Sports%20AI/sports_ai.db) *(root archive, unused)* | `2026-10-29T11:26:34` | 208 | 240 | `004_client_session_uuid` | 167 | `2026-10-29 05:56:34` |

- **New assessments received from physical phone in `backend/sports_ai.db`:** **`0`**
- **Previously observed unsynchronized records on phone (from earlier logcat):** **`3` pending** under `user_athlete_001` (preserved untouched locally; **0** reassigned or deleted).
- **Previously observed recovered assessments:** **`0`** (blocked until new APK install + backend restart + real Firebase sign-in).

---

## 4. Modified Source Files & Fixes

- [sports-ai/src/models/SessionModel.js](file:///c:/project/Sports%20AI/sports-ai/src/models/SessionModel.js) — added `client_uuid` deduplication inside `saveSessionLocally()` and user-scoped `requeueFailedSessions(userId)`.
- [sports-ai/src/services/sessionSync.js](file:///c:/project/Sports%20AI/sports-ai/src/services/sessionSync.js) — preserved `session.testId || session.exerciseType`; kept `401`/`403`/`5xx`/network errors retryable `'pending'` (only `400`/`415`/`422` become `'failed'`); added `forceRetry` support; returned sanitized `errors`/`lastError`.
- [sports-ai/src/controllers/AssessmentController.js](file:///c:/project/Sports%20AI/sports-ai/src/controllers/AssessmentController.js) — forwarded `options` into `syncPendingSessions(userId, options)`.
- [sports-ai/src/screens/AssessmentResultsScreen.js](file:///c:/project/Sports%20AI/sports-ai/src/screens/AssessmentResultsScreen.js) — passes `{ forceRetry: true }`; **always** renders real sync error/status banner before & after submission; changes CTA to **"Retry Sync Now"** on failure.
- [backend/src/schemas/session.py](file:///c:/project/Sports%20AI/backend/src/schemas/session.py) — added missing aliases (`jumping_jacks`, `partialcurlup`, `singlelegbalance`, `shouldermobility`, `lateralmovement`, `beeptest`, `sixhundredmeterrun`, `endurance800m`, `endurance1600m`, `reactiontest`, `medicineballthrow`, `heighttest`, `weighttest`, `bmitest`).
- [backend/tests/test_remaining_features.py](file:///c:/project/Sports%20AI/backend/tests/test_remaining_features.py) — added `test_mobile_test_id_aliases_accepted_on_session_ingest`.
- Prior fixes already built into release APK (`17:08:51`): [network_security_config.xml](file:///c:/project/Sports%20AI/sports-ai/android/app/src/main/res/xml/network_security_config.xml) (scoped cleartext for `127.0.0.1`, `localhost`, `10.0.2.2`, `192.168.1.2`), [AndroidManifest.xml](file:///c:/project/Sports%20AI/sports-ai/android/app/src/main/AndroidManifest.xml), upright landmark rotation in [formatPoseFrame.js](file:///c:/project/Sports%20AI/sports-ai/src/pose/formatPoseFrame.js) & [CameraScreen.js](file:///c:/project/Sports%20AI/sports-ai/src/screens/CameraScreen.js).

*(Note: Because `SessionModel.js`, `sessionSync.js`, `AssessmentController.js`, and `AssessmentResultsScreen.js` were updated in JS, run one final `gradlew assembleRelease` before `adb install -r` to bundle these sync UI/recovery fixes into the phone APK.)*

---

## 5. Regression Test Results

- **Backend `pytest` (isolated test context, `DEV_AUTH_BYPASS=true`, `firebase_app=None`):** **`114 passed, 0 failed`** in `27.45s` (includes new `test_mobile_test_id_aliases_accepted_on_session_ingest`).
  - *(Note: running `pytest` directly against live `backend/.env` with Firebase Admin initialized proved `Bearer mock-token-*` is strictly rejected with `HTTP 401 InvalidIdTokenError`.)*
- **Mobile Sync & Persistence Suites:** `testSessionSyncContract.mjs` **PASS**, `testSqlitePersistence.mjs` **PASS**, `testProfileSync.mjs` **PASS**.
- **Physical End-to-End Verification:** **BLOCKED / NOT YET EXECUTED** — awaiting USB reconnect, backend PID `36044` restart, final APK rebuild+install (`adb install -r`), and real Firebase athlete sign-in.

---

## 6. Live Install & Physical-Device Connectivity Verified (`2026-12-23 17:41:37`)

- **Live backend on port `8000` (PID `39476`, started `17:31:36`):** Loaded fixed `backend/.env` (`FIREBASE_CREDENTIALS_PATH` → `sadhaka-26`). Live probes confirmed:
  - `X-Dev-User-Id` → **`HTTP 401`**
  - `Bearer mock-token-*` → **`HTTP 401 Invalid authentication token.`**
  - Tampered JWT → **`HTTP 401 Invalid authentication token.`**
- **Latest Release APK Built & Installed (`adb install -r`, zero data cleared):**
  - [app-release.apk](file:///c:/project/Sports%20AI/sports-ai/android/app/build/outputs/apk/release/app-release.apk) (`164,508,510` bytes, `2026-12-23 17:36:49`), verified inside APK ZIP: `Retry Sync Now`, `POSE_DIAG`, `http://192.168.1.2:8000/api/v1`.
  - Installed timestamp on `f05f46ae1144`: **`lastUpdateTime=2026-12-23 17:41:37`**.
- **Live Startup `logcat` (`PID 935`):**
  - `Total Active Test Definitions: 29` | `Total Sports Catalogs: 11` | `Total Users: 1` (`Aarav Sharma` / `user_athlete_001`)
  - **`Total Assessment Sessions: 34`** (all prior data preserved!) | **`Pending Sessions to Sync: 0`** (the 3 earlier pending `user_athlete_001` rows were flipped to `failed` by the pre-fix APK after 5 cleartext errors; preserved untouched).
  - **`CLEARTEXT` error is GONE** — phone reached FastAPI directly and got **`pullRemoteSessions returned HTTP 401 at offset 0`** solely because the phone is still logged in as mock `user_athlete_001` instead of a real Firebase account.

---

## 7. Remaining Steps for Complete Physical End-to-End Sign-Off

1. On the phone, **Log Out** of `Aarav Sharma` (`user_athlete_001`) and **Sign In / Sign Up** with a **real Firebase athlete account** (your real Firebase UID will replace `user_athlete_001`).
2. Complete **1 identifiable assessment** (e.g., 5 push-ups or a 10s plank) and tap **Submit Assessment Result** — observe `Synced successfully` on screen (and I will verify the exact `client_session_id` + DB count increase from `247` → `248`).
3. Verify it appears in **Admin Dashboard** (`http://localhost:8000/admin/`), assign that athlete to `satpal.singh@sadhaka.demo`, and verify it appears in **Coach Dashboard** (`http://localhost:8000/coach/`).
4. Optionally test offline submit (Airplane mode) → reconnect → confirm auto-sync with **0 duplicates**.

