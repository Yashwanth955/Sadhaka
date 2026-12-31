# SADHAKA — Phase 2 Implementation Plan

**Created:** 2026-12-23  
**Primary Sources:** `SPORTS AI Project Phase 2 Report.pdf`, `SADHAKA_PHASE_2_COMPLIANCE_AUDIT.md`, `MODEL_INVENTORY.md`  
**Rule Compliance:** Read-only backups created before edits; zero destructive DB operations; preserve existing UI branding, working algorithms, and user data.

---

## Phase 0 — Preparation Baseline (Completed)

- **DB Backups Saved:**
  - `scratch/backups/root_sports_ai.db.bak` (696,320 B)
  - `scratch/backups/backend_sports_ai.db.bak` (704,512 B)
- **Authoritative Database Identified:** `backend/sports_ai.db` (241 sessions, 208 users, 27 recommendations, 166 assignments, 10 feedbacks, 118 audits, 26 test definitions). Root `sports_ai.db` has 240 sessions (older test leftovers) — **neither file will be deleted**.
- **Git Status:** Only `sports-ai/` is a Git repo (branch `main`, existing uncommitted user changes preserved). `backend/`, `coach/`, `admin/`, and workspace root are not Git repos.
- **Test Baseline:**
  - Backend `pytest`: **98 passed, 0 failed** (1 Starlette warning).
  - Mobile Node.js: **19 passed, 4 failed** (`testTcnPipeline.mjs` 17/22, `squatEngine.test.js` 6/7, `broadJumpEngine.test.js` Jest syntax, `testVideoUploadSync.mjs` 3/12 with backend stopped).
- **External Blockers:**
  - Docker CLI is **not installed** on this host (container build/recreation tests will be marked `BLOCKED`).
  - No physical Android/iOS camera device or emulator attached (live camera & 2-device sync tests will be marked `BLOCKED`).
  - No Firebase Admin service account JSON present in workspace (staging Firebase verification requires external credentials).

---

## Phase 1 — P0 Critical Security & Deployment Fixes

1. **Backend Auth & RBAC:**
   - `backend/src/config.py`: Add `AUTH_SECRET_KEY`, `JWT_EXPIRE_MINUTES`, validate non-default secrets & Firebase creds config in prod/staging.
   - `backend/src/auth/security.py`: Add stdlib HMAC-SHA256 signed JWT creation/verification (`iss`, `sub`, `role`, `iat`, `exp`, `jti`) + upgrade PBKDF2-SHA256 notes.
   - `backend/src/auth/dependencies.py`: Verify signed JWTs; remove `sadhaka-demo-*` bypass; remove query-string token acceptance; check `user.status` in Firebase mode; handle email uniqueness collisions safely; sanitize error strings; support `DEV_AUTH_BYPASS` strictly in `development`.
   - `backend/src/api/v1/auth.py`: Issue signed JWTs; remove hardcoded `Demo*@2026` fallback passwords; unify 401 message (prevent user enumeration); add simple in-memory login rate limiting; add `PATCH /api/v1/auth/me` with protected-field allowlist.
   - `backend/src/api/v1/coach.py`: Restrict `POST /api/v1/coach/assignments` to `require_admin` only; verify athlete exists & `role == 'athlete'`.
   - `backend/src/api/v1/recommendations.py`: Require `get_current_user` on `POST /api/v1/recommendations/evaluate` and enforce owner/coach/admin access when `athlete_id` is supplied; fix fallback hash bug.
2. **Mobile Auth & KYC Safety:**
   - `sports-ai/src/contexts/AuthContext.js`: Remove hardcoded mock-email password bypass, fake native Google Sign-In fallback, passwordless offline login UID swap, and API-key mock signup; enforce protected-field allowlist in `updateUserProfile`; clean logout & `AsyncStorage` scoping.
   - `sports-ai/src/screens/GovIdentityVerificationScreen.js` & `AthleteProfileScreen.js`: Default `isGovVerified` to `false`; disable simulated verification in production builds; never persist raw Aadhaar numbers; clearly label prototype mode.
3. **Database Integrity & Migrations:**
   - `backend/src/database.py`: Enable `PRAGMA foreign_keys=ON` for SQLite; guard startup seeding strictly to `ENVIRONMENT == "development"` (and explicit opt-in flag); keep safe SQLite schema compat.
   - `backend/alembic/versions/005_coach_feedback.py`: Make idempotent.
   - `backend/alembic/versions/006_sync_full_schema.py`: Create `athlete_recommendations`, add 9 missing `users` columns, `assessment_sessions.is_demo`, and missing indexes — safe & idempotent for both SQLite and PostgreSQL.
4. **Docker & Deployment:**
   - `backend/Dockerfile`: Copy `coach/`, `admin/`, and `scripts/` cleanly (excluding `coach/download_stitch.py` and `coach/stitch_designs/`).
   - `backend/docker-compose.yml`: Require `POSTGRES_PASSWORD` (no insecure hardcoded default), add `FIREBASE_CREDENTIALS_PATH`, `AUTH_SECRET_KEY`, `CORS_ORIGINS`, keep persistent `postgres_data` & `media_data` volumes.
   - `backend/.env.example`: Document all required variables without secrets.

---

## Phase 2 — P1 Core Functionality & Data Integrity

1. **Mobile Sync, Submission & Multi-Device History:**
   - `sports-ai/src/screens/AssessmentResultsScreen.js`: Remove duplicate `recordSession` & direct snake_case POST; use single offline-first save + sync trigger; fix `pointsNumber` → `pointValue`; remove unconditional `X-Dev-User-Id`; prevent false `isSubmitted=true`; remove hardcoded kinematic fallbacks.
   - `sports-ai/src/hooks/useNetworkSync.js`: Fix `isSyncing` with `useRef` to eliminate listener churn & infinite sync loop; deduplicate `syncReferenceData`.
   - `sports-ai/src/services/sessionSync.js`: Add exponential backoff + transient vs permanent error classification; fix `pullRemoteSessions` pagination loop, `userId`-scoped upsert, `telemetry_history` preservation, account-switch check, and deterministic Firestore doc IDs (`client_uuid`).
   - `sports-ai/src/models/DatabaseModel.js`, `SessionModel.js`, `RecommendationModel.js`, `ProgressModel.js`, `UserModel.js`: Add SQLite secondary indexes + `UNIQUE` index on `client_uuid`; deduplicate local recommendations by `(userId, inputDataHash, rulesVersion)`; add missing `users` profile columns; fix `getPendingVideoSessions` `videoUploadAttempts < 5` + stale `'uploading'` recovery; stop leaking `MOCK_SESSIONS` for empty/non-mock UIDs.
2. **Video Pipeline & Backend Hardening:**
   - `backend/src/api/v1/assessments.py`: Enforce `AND` ext/MIME validation + safe allowlisted extension + relative `MEDIA_DIR` storage + `os.path.realpath` containment + `X-Content-Type-Options: nosniff`; enforce `test_obj.is_active`; check `isfinite` on scores; sanitize raw error messages (`health.py`, `assessments.py`, `dependencies.py`).
   - `backend/tests/conftest.py`: Isolate `settings.MEDIA_DIR` to `tmp_path` so pytest stops polluting `backend/media/`.
   - `sports-ai/src/services/videoUploadSync.js` & `TrialVideoPreview.js`: Fix `uploadSingleSessionVideo(id)` parameter handling, recover stale `'uploading'`, add backoff, resolve relative backend video URLs & attach auth headers for playback.
3. **Coach Dashboard (`coach/`) & Backend (`coach_dashboard_service.py`):**
   - Add real Login overlay calling `POST /api/v1/auth/login` with JWT storage; remove `X-Dev-User-Id` / `X-Dev-Role` & Coach Switcher from default workflow; wire logout properly.
   - Fix all 6+ API response-key mismatches (`athletes_improving`, `athletes_needing_attention`, `raw_score`, `verification_status`, `cohort_mean`, `offset`, `summary.*`, `improvements`, `radar_traits`, `sport_id`, `sport_name`, `test_ids`, `short_description`, `benchmark_unit`, `benchmark_rules`, `session_id`, `sportName`, `provisionalFitScore`).
   - Replace hardcoded `score_trends`, `radar_traits`, and recommendation evidence in `coach_dashboard_service.py` with real DB queries.
   - Fix dropdown `.hidden` toggle, Quick Feedback & Endorse persistence, hero video button, video modal cleanup/error text, XSS escaping.
   - Stop serving `coach/download_stitch.py` & `coach/stitch_designs/` publicly in `backend/src/main.py`.
4. **Admin Dashboard (`admin/`) & Backend (`admin_dashboard_service.py`):**
   - Add real Login overlay calling `POST /api/v1/auth/login` with JWT storage; remove hardcoded `X-Dev-User-Id` / `X-Dev-Role` & pre-filled `Demo*@2026` passwords.
   - Persist `_ACCOUNT_STATUSES` in DB `users.status` and `_SYSTEM_SETTINGS` in a new DB table (`system_settings`) so changes survive restarts and agree with auth!
   - Fix Admin CSV export to use authenticated `fetch()` + Blob download; neutralize CSV formula injection (`=`, `+`, `-`, `@`); fix `ranked_sports` CSV key (`sportName`/`provisionalFitScore`).
   - Fix `assign_athletes` unassign + athlete existence validation; fix `verified_score` falsy `0.0` bug & `Literal` status validation; fix inline `onclick` XSS; fix missing user `404` status.
5. **Mobile Scoring, Squat & UX Fixes:**
   - `sports-ai/src/utils/saiNormsEvaluator.js`: Fix `'needsimprovement'` lookup returning positive `'good'` feedback.
   - `sports-ai/src/services/squatEngine.js`: Fix shallow `140°` dip counted as completed rep (`squatEngine.test.js`).
   - `sports-ai/src/screens/LoginScreen.js`: Wire `Forgot Password?` to Firebase `sendPasswordResetEmail`.
   - `sports-ai/src/screens/OverallProgressDashboardScreen.js`: Apply `selectedSport` filter and pass numeric `score` (not `scoreText`).
   - `sports-ai/src/screens/AssessmentHistoryScreen.js`: Fix `pointValue`, show sync/video badges.
   - `sports-ai/src/screens/AthleteHomeDashboardScreen.js` & `App.js`: Replace hardcoded highlight stats with real data (or honest `'--'`); fix `CameraScreen` lazy `.catch` fallback & add `ErrorBoundary`; add navigation access to `SportsRecommendationScreen`.

---

## Phase 3 — P2 AI Alignment, Tests & Performance Verification

1. Fix `aimodel3/home-training-feedback-test/scripts/eval_service.py` missing `remap_binary()` call.
2. Add shuttle-run timing support (`fiveTenFiveShuttleRun`, `fourByTenShuttle`) in `FsmRepetitionTracker`.
3. Fix `ankleDist`/`wristDist` dead-code bug in `fsmRepetitionTracker.js`.
4. Fix `tcnPureJsRunner.js` fallback so failure states are explicitly marked (`isFallback: true`, `status: 'weights_unavailable'`) instead of silently returning fake `0.85` GOOD.
5. Update `sports-ai/app.json` (remove unused `RECORD_AUDIO`/`WRITE_EXTERNAL_STORAGE`).
6. Fix failing tests: `testTcnPipeline.mjs`, `squatEngine.test.js`, `broadJumpEngine.test.js` (Node assert runner), `testVideoUploadSync.mjs` (URL formatting + isolated check).
7. Add regression tests for all P0/P1 fixes (coach self-assign 403, recommendation evaluate 401/403, JWT signing/expiry, Firebase suspended user 403, admin status DB persistence, CSV formula neutralization, video MIME/path traversal, squat shallow reject, sync backoff/upsert).
8. Measure real runtime latency (TCN forward pass ms, Pushup/Squat/Plank frame ms, FastAPI endpoint latency, SQLite query time) and record actual numbers in `SADHAKA_FINAL_VERIFICATION_REPORT.md`.

---

## Phase 4 — Final Verification & Deliverables

- Run complete backend `pytest` suite & all mobile Node.js suites.
- Recalculate strict implementation coverage, weighted implementation coverage, and runtime verification coverage on the exact 40-requirement baseline.
- Update/create all 5 deliverables:
  1. `SADHAKA_IMPLEMENTATION_PLAN.md`
  2. `SADHAKA_FIX_PROGRESS.md`
  3. `SADHAKA_PHASE_2_COMPLIANCE_AUDIT.md`
  4. `SADHAKA_FINAL_VERIFICATION_REPORT.md`
  5. `SADHAKA_ASSESSMENT_ALGORITHM_MAPPING.md`
