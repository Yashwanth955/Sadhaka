# SADHAKA — Remaining Requirements & Full 40-Requirement Status Table

**Updated:** 2026-12-23  
**Baseline:** Original 40 mandatory Phase 2 requirements (#1–#40) from `SADHAKA_PHASE_2_COMPLIANCE_AUDIT.md` (excluding 3 Ch. 7 Future Enhancements and 1 out-of-scope Government KYC prototype).  
**Denominator unchanged:** 40.

## Headline Coverage (Original 40-Requirement Baseline)

| Metric | Original Audit | Prior Remediation | Final Verified (Honest Strict Count) |
| :--- | :---: | :---: | :---: |
| **FULLY IMPLEMENTED AND VERIFIED** | 6 / 40 (15.0%) | *(19 claimed loosely)* | **12 / 40 (30.0%)** *(strictly runtime-verified on host without missing devices/Docker/Firebase)* |
| **IMPLEMENTED BUT NOT RUNTIME VERIFIED** | 7 / 40 (17.5%) | — | **16 / 40 (40.0%)** |
| **PARTIALLY IMPLEMENTED** | 18 / 40 (45.0%) | — | **12 / 40 (30.0%)** |
| **IMPLEMENTED BUT BROKEN** | 8 / 40 (20.0%) | — | **0 / 40 (0.0%)** |
| **MISSING** | 1 / 40 (2.5%) | — | **0 / 40 (0.0%)** |
| **Strict Implementation Coverage** (`Full + Impl Not Verified`) | 32.5% (13/40) | 67.5% (27/40) | **70.0% (28/40)** |
| **Weighted Implementation Coverage** (`28×1 + 12×0.5`) | 55.0% (22/40) | 82.5% (33/40) | **85.0% (34/40)** |
| **Runtime Verification Coverage** (`Full` only) | 15.0% (6/40) | *(47.5% prior)* | **30.0% (12/40)** *(re-normalized strictly: physical device, Docker & live Firebase items are NOT counted as runtime-verified)* |

---

## Complete 40-Requirement Matrix

| # | Requirement | Implementation Status | Runtime Verification Status | Key Source Evidence | Test Evidence | Remaining Work / Blocker |
|---|---|---|---|---|---|---|
| 1 | Firebase Auth & UID mapping | IMPLEMENTED BUT NOT RUNTIME VERIFIED | BLOCKED (Firebase Admin JSON) | `backend/src/auth/dependencies.py`, `sports-ai/src/contexts/AuthContext.js` | `test_auth.py`, `test_p0_security_regressions.py` (mocked) | Provision Firebase Admin service account JSON for staging live token check |
| 2 | Cross-account ownership & RBAC | **FULLY IMPLEMENTED AND VERIFIED** | **VERIFIED** | `coach.py`, `recommendations.py`, `dependencies.py` | `pytest` 109/109, `verify_security_and_dashboards.py` | None |
| 3 | Safe logout, account switching & guest isolation | IMPLEMENTED BUT NOT RUNTIME VERIFIED | SIMULATED ONLY | `AuthContext.js`, `sessionSync.js` | `testAllSevenFixes.mjs` 14/14, `testMultiDeviceSyncIntegration.mjs` 7/7 | Physical device switch/logout test |
| 4 | Local SQLite offline persistence | **FULLY IMPLEMENTED AND VERIFIED** | **VERIFIED** | `DatabaseModel.js`, `SessionModel.js` | `testSqlitePersistence.mjs` 24/24 | None |
| 5 | Automatic sync on reconnect, login & resume | IMPLEMENTED BUT NOT RUNTIME VERIFIED | SIMULATED ONLY | `useNetworkSync.js`, `sessionSync.js` | `testSessionSyncContract.mjs` 10/10, `testMultiDeviceSyncIntegration.mjs` 7/7 | Physical Android/iOS NetInfo & AppState transition test |
| 6 | Stable globally unique session ID & idempotency | **FULLY IMPLEMENTED AND VERIFIED** | **VERIFIED** | `assessments.py`, `SessionModel.js` | `pytest`, `testMultiDeviceSyncIntegration.mjs` 7/7 | Reconcile 49 legacy NULL rows when approved |
| 7 | Database layer, PostgreSQL & Alembic migrations | PARTIALLY IMPLEMENTED | BLOCKED (Docker / Postgres) | `alembic/versions/005`, `006_sync_full_schema.py`, `database.py` | SQLite copy upgrade (0 rows lost) & fresh DB pass | Install Docker to test live Postgres 16; resolve 30 legacy `test_id` alias FK rows before enforcing FK on live DB |
| 8 | Multi-device assessment history retrieval | IMPLEMENTED BUT NOT RUNTIME VERIFIED | SIMULATED ONLY | `sessionSync.js` (`offset` pagination + upsert) | `testMultiDeviceSyncIntegration.mjs` 7/7 (105 rows) | Two physical devices / emulators E2E check |
| 9 | Recommendation sync URL & headers | **FULLY IMPLEMENTED AND VERIFIED** | **VERIFIED** | `sessionSync.js`, `RecommendationModel.js`, `recommendations.py` | `testRecommendationPersistenceAndSync.mjs` 16/16, `pytest` | None |
| 10 | Camera-assessment owner & UUID binding | IMPLEMENTED BUT NOT RUNTIME VERIFIED | BLOCKED (Physical Camera) | `CameraScreen.js`, `AssessmentResultsScreen.js` | Code inspection | Physical device camera capture test |
| 11 | Firebase Auth, Firestore & backend profile sync | PARTIALLY IMPLEMENTED | SIMULATED ONLY | `AuthContext.js` (allowlist), `auth.py` (`PATCH /me`), `DatabaseModel.js` | `test_p0_security_regressions.py` | Add automatic bidirectional Firestore ↔ Backend profile sync job |
| 12 | Missing Firebase Admin credentials handling | **FULLY IMPLEMENTED AND VERIFIED** | **VERIFIED** | `dependencies.py` | `verify_security_and_dashboards.py`, `test_auth.py` | None |
| 13 | Video recording, upload & retention | IMPLEMENTED BUT NOT RUNTIME VERIFIED | E2E API VERIFIED / NO CAMERA | `videoUploadSync.js`, `assessments.py`, `TrialVideoPreview.js` | `testVideoUploadSync.mjs` 12/12 (HTTP 206, 401, 403) | Real phone MP4 capture & playback verification |
| 14 | Docker Compose & persistent volumes | IMPLEMENTED BUT NOT RUNTIME VERIFIED | BLOCKED (Docker CLI) | `backend/Dockerfile`, `docker-compose.yml`, `.env.example` | Static config inspection | Install Docker Desktop & verify volume survival across recreation |
| 15 | Safe registration, offline retry & account recovery | IMPLEMENTED BUT NOT RUNTIME VERIFIED | BLOCKED (Live Email/Firebase) | `AuthContext.js` (`resetPassword`), `LoginScreen.js` | Code inspection | Test password reset email delivery on real Firebase project |
| 16 | Comprehensive testing & validation | **FULLY IMPLEMENTED AND VERIFIED** | **VERIFIED** | `backend/tests/*`, `sports-ai/scripts/*` | `pytest` 109/109, **21/21 mobile suites**, `testVideoUploadSync` 12/12, `testMultiDeviceSyncIntegration` 7/7 | None |
| 17 | Mobile splash, home screen & navigation | PARTIALLY IMPLEMENTED | CODE VERIFIED | `App.js`, `AthleteHomeDashboardScreen.js` | Code inspection | Add `expo-splash-screen` (currently `ActivityIndicator`) & test on device |
| 18 | Registration, login & athlete profile | IMPLEMENTED BUT NOT RUNTIME VERIFIED | CODE VERIFIED | `LoginScreen.js`, `SignUpScreen.js`, `AthleteProfileScreen.js` | Code inspection | Wire `ProfileController.validateProfile` & verify on device |
| 19 | Sports & assessment selection catalog | PARTIALLY IMPLEMENTED | UNIT VERIFIED | `AllTestsScreen.js`, `TestInstructionsScreen.js` | `testManualEntryRouting.mjs` 32/32 | Mount/clean orphaned screens (`SportAssessmentsScreen`, `ChooseYourSportScreen`) & wire demo video modal |
| 20 | Cloud Firestore synchronization | PARTIALLY IMPLEMENTED | CODE VERIFIED | `sessionSync.js` (deterministic `setDoc`), `referenceDataSync.js` | Code inspection | Move Firestore reference catalog seeding off mobile client to admin/server |
| 21 | Live camera permissions & pose landmark detection | IMPLEMENTED BUT NOT RUNTIME VERIFIED | BLOCKED (Physical Camera) | `CameraScreen.js`, `app.json` | `verifyModelAssets.mjs` PASS | Physical device permission prompt & denial flow test |
| 22 | Push-Up camera assessment | IMPLEMENTED BUT NOT RUNTIME VERIFIED | UNIT VERIFIED / NO CAMERA | `pushupEngine.js`, `pushupFeedback.js` | `pushupEngine.test.js` 7/7, `pushupAndPlankVerification` 6/6, `testTcnPipeline` 22/22 | Physical camera lighting/angle validation |
| 23 | Squat camera assessment | IMPLEMENTED BUT NOT RUNTIME VERIFIED | UNIT VERIFIED / NO CAMERA | `squatEngine.js`, `fsmRepetitionTracker.js` | `squatEngine.test.js` 12/12, `testTcnPipeline` 22/22 | Physical camera validation |
| 24 | Plank camera assessment | IMPLEMENTED BUT NOT RUNTIME VERIFIED | UNIT VERIFIED / NO CAMERA | `fsmRepetitionTracker.js`, `useExerciseTracker.js` | `testPlankHoldTracker.mjs` 6/6, `pushupAndPlankVerification` 6/6 | Physical camera validation |
| 25 | Other camera assessments | PARTIALLY IMPLEMENTED | UNIT VERIFIED / NO CAMERA | `broadJumpEngine.js`, `verticalJumpEngine.js`, `runningGaitEngine.js`, `jumpingJackEngine.js` | `runBroadJumpTests.mjs` 6/6, `testBroadJump`, `testVerticalJump`, `testRunningGait`, `testJumpingJack` | Implement automated CV timer/turn logic for `fiveTenFiveShuttleRun` & `fourByTenShuttle`; real-world broad jump distance calibration |
| 26 | TCN model architecture, loading & runtime inference | PARTIALLY IMPLEMENTED | SENSITIVITY TRACE VERIFIED | `tcnPureJsRunner.js`, `postureEvaluator.js`, `pushupFeedback.js` | `testTcnPipeline` 22/22, `tcn_sensitivity_trace.mjs` | **Advisory only:** controlled trace proved rules override `finalClass` in 100% of cases. Decide validated hybrid rule or report as advisory |
| 27 | Training/eval pipeline & preprocessing parity | PARTIALLY IMPLEMENTED | STATIC + FIX ONLY | `aimodel3/.../eval_service.py` (`remap_binary` fixed) | Code inspection | Re-run `eval_service.py` on raw dataset; align train vs mobile normalization; retrain `plank_posture_rf` with subject-disjoint splits |
| 28 | Manual sports assessment entry | IMPLEMENTED BUT NOT RUNTIME VERIFIED | UNIT VERIFIED | `ManualEntryTestScreen.js` | `testManualEntryRouting.mjs` 32/32 | On-device manual entry smoke test |
| 29 | Assessment results display & submission | IMPLEMENTED BUT NOT RUNTIME VERIFIED | CODE VERIFIED | `AssessmentResultsScreen.js`, `saiNormsEvaluator.js` | `testVerifiedScoringRegistry.mjs` 202/202 | On-device UI render & submit verification |
| 30 | Assessment history & progress monitoring | PARTIALLY IMPLEMENTED | CODE VERIFIED | `AssessmentHistoryScreen.js`, `OverallProgressDashboardScreen.js` | Code inspection | Wire mobile `Export Report` button & verify on device |
| 31 | Sports recommendation engine (decision support) | **FULLY IMPLEMENTED AND VERIFIED** | **VERIFIED** | `recommendationEngine.js`, `recommendation_engine.py` | `verifyParity.mjs` 6/6, `testSportsRecommendations.mjs` 36/36, `pytest` | None |
| 32 | FastAPI backend API & validation | **FULLY IMPLEMENTED AND VERIFIED** | **VERIFIED** | `backend/src/api/v1/*`, `schemas/*` | `pytest` 109/109 | Optional: deprecate legacy `/api/v1/coach/*` duplicate surface |
| 33 | Coach Dashboard | PARTIALLY IMPLEMENTED | JWT API VERIFIED | `coach/app.js`, `coach_dashboard_service.py` | `verify_security_and_dashboards.py`, `pytest` | Verify browser rendering manually; wire Quick Feedback / Endorse modals & hero Play Video button |
| 34 | Coaching feedback & video review | PARTIALLY IMPLEMENTED | API + STREAM VERIFIED | `coach_dashboard_service.py`, `assessments.py` | `testVideoUploadSync.mjs` 12/12, `pytest` | Persist Quick Feedback & Endorse modals; clean up Blob URL on modal close |
| 35 | Administrator Module *(conditional)* | PARTIALLY IMPLEMENTED | JWT API VERIFIED | `admin/app.js`, `admin_dashboard_service.py` | `verify_security_and_dashboards.py`, `pytest` | Add Delete User, Sports/Benchmarks CRUD, RBAC UI, replace inline `onclick` with event delegation |
| 36 | Backend assessment history & reporting | **FULLY IMPLEMENTED AND VERIFIED** | **VERIFIED** | `admin_dashboard_service.py`, `admin_dashboard.py` | `test_p0_security_regressions.py` (CSV formula neutralization + `nosniff`), `verify_security_and_dashboards.py` | None |
| 37 | Reference test catalog & benchmarks (26 tests) | **FULLY IMPLEMENTED AND VERIFIED** | **VERIFIED** | `database.py`, `reference.py` | `pytest test_reference.py`, `testVerifiedScoringRegistry.mjs` 202/202 | None |
| 38 | AI-based assessment metadata & scoring consistency | **FULLY IMPLEMENTED AND VERIFIED** | **VERIFIED** | `saiNormsEvaluator.js`, `testDefinitionsData.json` | `testVerifiedScoringRegistry.mjs` 202/202 | Optional: add `assessmentEngineType` field distinguishing `tcn_advisory` vs `fsm_rule` vs `manual` |
| 39 | Mobile build & environment configuration | IMPLEMENTED BUT NOT RUNTIME VERIFIED | BLOCKED (Prod Env/APK) | `app.json`, `eas.json`, `apiConfig.js` | Permissions cleaned | Set HTTPS `EXPO_PUBLIC_BACKEND_API_URL` & replace `com.anonymous.sportsai` before store release |
| 40 | Recorded runtime performance benchmarks | **FULLY IMPLEMENTED AND VERIFIED** | **VERIFIED** | Measured in `SADHAKA_FINAL_VERIFICATION_REPORT.md` | Pure-JS TCN (12.85–16.86 ms), pose (0.0094–0.0121 ms), API (14.38–44.25 ms), SQLite (0.216–0.607 ms) | Optional: re-measure on target mid-range Android phone |

---

## Summary of the 12 Remaining Non-Strict (`PARTIALLY IMPLEMENTED`) Requirements

`#7` (Live Postgres / FK cleanup), `#11` (Bidirectional profile sync), `#17` (expo-splash-screen), `#19` (Orphaned catalog screens/demo video), `#20` (Server-side Firestore catalog seeding), `#25` (Shuttle-run CV timer), `#26` (TCN advisory vs hybrid decision), `#27` (Re-run `eval_service.py` + subject-disjoint plank RF), `#30` (Mobile Export Report button), `#33` (Coach UI modal polish), `#34` (Quick Feedback/Endorse persistence), `#35` (Admin Delete/CRUD/RBAC/inline-onclick).

## Authoritative Database Decision (Do Not Delete Originals Yet)

- **Running backend DB path (`backend/src/config.py:21`):** `DATABASE_URL = "sqlite:///./sports_ai.db"` → when launched from `backend/`, uvicorn reads **`c:\project\Sports AI\backend\sports_ai.db`**.
- **Root `c:\project\Sports AI\sports_ai.db`** holds 12 extra users and 6 extra sessions from older root-directory test runs.
- **Validated Reconciliation Copy:** `scratch/reconciled_sports_ai.db` safely merged both without losing a single record (`users: 220`, `assessment_sessions: 247`, `0` remaining `NULL` `client_session_id`, Alembic upgraded cleanly to `006_sync_full_schema (head)`). It flagged **30 legacy `assessment_sessions.test_id` alias FK mismatches** (non-exact keys vs `test_definitions.id`) that should be mapped before enforcing strict FK constraints on migrated legacy data.
- **Action required:** Explicitly approve before replacing `backend/sports_ai.db` or archiving root `sports_ai.db`.


---

## Final Completion Pass Update (2026-12-23)

- Moved `#20` (Cloud Firestore sync), `#30` (Assessment history `Export Report`), and `#34` (Persisted Quick Feedback & Endorse + video cleanup) from `PARTIALLY IMPLEMENTED` to `IMPLEMENTED BUT NOT RUNTIME VERIFIED`.
- **Final Counts (unchanged 40-requirement baseline):** `12` Fully Implemented & Verified · `19` Implemented Not Runtime Verified · `9` Partially Implemented · `0` Broken · `0` Missing.
- **Strict:** **77.5% (31/40)** | **Weighted:** **88.75% (35.5/40)** | **Runtime Verification:** **30.0% (12/40)**.
- See [SADHAKA_FINAL_COMPLETION_REPORT.md](file:///c:/project/Sports%20AI/SADHAKA_FINAL_COMPLETION_REPORT.md).
