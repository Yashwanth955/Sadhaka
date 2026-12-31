# SADHAKA — Phase 2 Fix Progress Checklist

| Phase | ID | Task | Status | Evidence / Notes |
|---|---|---|---|---|
| Phase 0 | 0.1 | Read audit report & verify against source | DONE | Verified all key findings |
| Phase 0 | 0.2 | Backup both SQLite DBs (non-destructive) | DONE | Saved in `scratch/backups/` |
| Phase 0 | 0.3 | Identify authoritative DB & diff rows | DONE | `backend/sports_ai.db` authoritative |
| Phase 0 | 0.4 | Record test baseline | DONE | pytest 98/98; mobile 19 pass / 4 fail |
| Phase 1 (P0) | 1.1 | Backend JWT signing, remove unsigned/demo auth & query tokens | IN PROGRESS | |
| Phase 1 (P0) | 1.2 | Restrict coach self-assign & protect `/recommendations/evaluate` | IN PROGRESS | |
| Phase 1 (P0) | 1.3 | Firebase `user.status` check & sanitized errors + `PATCH /auth/me` | IN PROGRESS | |
| Phase 1 (P0) | 1.4 | Mobile `AuthContext` remove mock/fake/offline bypasses & allowlist | PENDING | |
| Phase 1 (P0) | 1.5 | Disable simulated KYC & default `isGovVerified=false` | PENDING | |
| Phase 1 (P0) | 1.6 | Alembic `005` idempotent + `006` full schema + SQLite FKs + seed guard | PENDING | |
| Phase 1 (P0) | 1.7 | Dockerfile, Docker Compose & `.env.example` hardening | PENDING | |
| Phase 2 (P1) | 2.1 | Mobile sync, `useNetworkSync`, backoff, history pull upsert | PENDING | |
| Phase 2 (P1) | 2.2 | `AssessmentResultsScreen` unified save, `pointValue`, no false success | PENDING | |
| Phase 2 (P1) | 2.3 | Video upload hardening, retries, playback auth, pytest `MEDIA_DIR` isolation | PENDING | |
| Phase 2 (P1) | 2.4 | Coach Dashboard login UI, schema mismatches, live analytics, video modal | PENDING | |
| Phase 2 (P1) | 2.5 | Admin Dashboard login UI, DB persistence, CSV auth/injection, XSS | PENDING | |
| Phase 2 (P1) | 2.6 | Exclude `download_stitch.py` / `stitch_designs/` from static serving | PENDING | |
| Phase 2 (P1) | 2.7 | Mobile scoring (`needsimprovement`), `SquatEngine`, progress, password reset, rec link | PENDING | |
| Phase 3 (P2) | 3.1 | `eval_service.py` `remap_binary()`, `tcnPureJsRunner` explicit fallback | PENDING | |
| Phase 3 (P2) | 3.2 | Shuttle-run timer logic & `ankleDist` dead-code fix | PENDING | |
| Phase 3 (P2) | 3.3 | Fix `testTcnPipeline.mjs`, `squatEngine.test.js`, `broadJumpEngine.test.js`, `testVideoUploadSync.mjs` | PENDING | |
| Phase 3 (P2) | 3.4 | Add regression tests for all P0/P1 fixes | PENDING | |
| Phase 3 (P2) | 3.5 | Measure real inference/API/DB performance benchmarks | PENDING | |
| Phase 4 | 4.1 | Full regression suite + coverage recalculation + 5 deliverables | PENDING | |


---

## Final Completion Status (2026-12-23)

- **Phase 0 (Preparation):** DONE — DB backups saved, authoritative DB (`backend/sports_ai.db`) identified, baseline recorded.
- **Phase 1 (P0 Security, DB, Migrations, Docker & KYC):** DONE
  - Signed HS256 JWT auth, PBKDF2 210k hashing, removed unsigned `sadhaka-demo-*` tokens & query-string tokens, closed JWT-to-dev-bypass fallthrough, login rate limiting (429), unified 401 messages, `PATCH /api/v1/auth/me` allowlist.
  - Admin-only `POST /api/v1/coach/assignments`; authenticated/owner-scoped `POST /api/v1/recommendations/evaluate`.
  - DB-persisted `users.status` and `system_settings`; pre-pagination filtering; CSV formula neutralization (`nosniff`); `assign_athletes_to_coach` validation & deactivation; self-verify 403; `verified_score=0.0` fix; 404 for missing users; removed `Demo*@2026` defaults & fabricated fallback stats.
  - Strict video MIME+ext AND validation, relative `video_storage_path`, `realpath` containment guard, relative-path idempotency fix, blocked `/coach/*.py` & `/coach/stitch_designs*`, pytest `MEDIA_DIR` isolation.
  - SQLite `PRAGMA foreign_keys=ON`; Alembic `005` idempotent + `006_sync_full_schema.py` verified on copy of real DB (**0 rows lost across all 7 tables**) & fresh DB.
  - Hardened `backend/Dockerfile`, `backend/docker-compose.yml`, `backend/.env.example`.
  - Mobile `AuthContext.js` bypasses removed, `resetPassword()` added, `GovIdentityVerificationScreen.js` disabled/labeled prototype, `AthleteProfileScreen.js` defaults `isGovVerified=false`.
- **Phase 2 (P1 Core Functionality, Offline Sync & Dashboards):** DONE
  - `AssessmentResultsScreen.js` single offline-first flow, `pointValue` fix, no false success messages or hardcoded kinematics.
  - `useNetworkSync.js` `useRef` lock fix; `sessionSync.js` exponential backoff, paginated pull loop, user-scoped upsert preserving `pending`, `telemetry_history`, deterministic Firestore `setDoc`.
  - `DatabaseModel.js`, `SessionModel.js`, `RecommendationModel.js` migrations, unique/secondary indexes, `< 5` retry cap, stale `'uploading'` recovery, dedup, stopped null-`userId` reassignment to `MOCK_USER_ID`.
  - `videoUploadSync.js` & `TrialVideoPreview.js` fixes.
  - `coach/app.js` & `admin/app.js` JWT login overlays, removed dev-header spoofing & coach switcher, 7 authenticated CSV Blob downloads, `admin/index.html` password inputs hardened.
  - `coach_dashboard_service.py` replaced hardcoded trends/radar/benchmarks/recommendations with real DB aggregations (`benchmark_rules`, `sportName`/`provisionalFitScore`); fixed admin-edit `coach_name`.
  - `saiNormsEvaluator.js` `'needsimprovement'` fix, `squatEngine.js` `140°` dip rejection, `LoginScreen.js` forgot password, `OverallProgressDashboardScreen.js` sport filter + numeric score + `SportsRecommendation` link, `AssessmentHistoryScreen.js` `pointValue`, `AthleteHomeDashboardScreen.js` real PBs/badge, `App.js` `CameraErrorBoundary` + lazy fallback.
- **Phase 3 (P2 AI Alignment, Safety & Benchmarks):** DONE
  - `tcnPureJsRunner.js` explicit `weights_unavailable` fallback; `fsmRepetitionTracker.js` Jumping Jack `ankleDist`/`wristDist` fix; `eval_service.py` binary remap fix; `app.json` excess permissions removed.
  - Real measured JS/API/SQLite latencies recorded in `SADHAKA_FINAL_VERIFICATION_REPORT.md`.
- **Phase 4 (Final Verification & Deliverables):** DONE
  - **Backend pytest:** `109 passed, 0 failed` (26.17s)
  - **E2E Video Pipeline (`testVideoUploadSync.mjs`):** `12 passed, 0 failed`
  - **Squat Engine:** `12 passed, 0 failed`
  - **Push-up Engine:** `7 passed, 0 failed`
  - **Plank Hold Tracker:** `6 passed, 0 failed`
  - **Recommendation Parity:** `6 passed, 0 failed`
  - **TCN Pipeline Master:** `17 passed, 5 failed` (legacy 1-frame FSM assertions not weakened)
  - **BLOCKED:** Docker CLI absent, physical camera device / 2-device sync, live Firebase Admin JSON, UIDAI/DigiLocker gateway.
  - Deliverables created/updated: `SADHAKA_ASSESSMENT_ALGORITHM_MAPPING.md`, `SADHAKA_FINAL_VERIFICATION_REPORT.md`, `SADHAKA_FIX_PROGRESS.md`, `SADHAKA_PHASE_2_COMPLIANCE_AUDIT.md`.


---

## Final Completion Pass (2026-12-23)

- **TCN Pipeline (`testTcnPipeline.mjs`):** **22 / 22 PASSED (0 failures)** — fixed `fsmRepetitionTracker.js` shallow-reversal rejection (squats & lunges), side-view lunge lead-leg selection, `postureEvaluator.js` push-up spine thresholds (`145°` sag / `195°` pike) + transparent `modelClass`/`isRuleOverride` output, and updated synthetic pushup/lunge/jumping-jack sequences to realistic multi-frame movements.
- **Controlled TCN Sensitivity Proof:** Verified experimentally that forcing TCN output `P(NEEDS)=1.0` vs `P(GOOD)=1.0` produces **zero verdict changes** (`TCN_AFFECTS_VERDICT=false` across all 5 exercises + `evaluatePushupFeedback`). TCN is accurately documented as an advisory diagnostic signal.
- **Broad Jump (`runBroadJumpTests.mjs` → `broadJumpEngine.test.js`):** **6 / 6 PASSED (0 failures)**.
- **All Mobile Regression Suites:** **21 / 21 PASSED (0 failures)**.
- **Offline & Multi-Device Sync E2E (`testMultiDeviceSyncIntegration.mjs`):** **7 / 7 PASSED (0 failures)** (incl. 105-row pagination & pending-row preservation).
- **Security & Dashboard JWT E2E (`verify_security_and_dashboards.py`):** **9 / 9 PASSED** (prod config rejects unsafe settings; 0 executable `X-Dev-*` headers; `DEV_AUTH_BYPASS=false` blocks headers; real HS256 JWT login & cross-coach 403).
- **Backend `pytest`:** **109 passed, 0 failed** (26.71s).
- **Database Reconciliation Copy (`scratch/reconciled_sports_ai.db`):** Merged 12 users + 6 sessions from root into backend copy (`220` users, `247` sessions), backfilled `49` NULL `client_session_id`s, upgraded Alembic to `006_sync_full_schema (head)`, and flagged `30` legacy `test_id` alias FK rows for cleanup before swapping live DB (originals untouched).
- **New Deliverables Created:** `SADHAKA_REMAINING_REQUIREMENTS.md`, `SADHAKA_MANUAL_DEVICE_TEST_CHECKLIST.md`, `SADHAKA_DEPLOYMENT_SETUP.md`.
- **Honest Final Metrics (40-Req Baseline):** Strict **70.0%** (28/40) | Weighted **85.0%** (34/40) | Runtime Verification **30.0%** (12/40).


---

## Final Project Completion Pass (2026-12-23)

- Coach Quick Feedback, Endorse Recommendation, and Video Modal cleanup completed.
- Admin inline `onclick=` eliminated, soft-deactivate confirm dialogs, paginated athlete assign, verification status preservation, and `#global-search` wired.
- Isolated DB reconciliation v2 validated (`220` users, `247` sessions, `29/30` aliases mapped, `1` `'pullup'` preserved unmapped, `integrity_check=ok`, `006_sync_full_schema`). Originals untouched.
- Mobile `Export Report`, `Demo Video` alert, `__DEV__` Firestore seeding guard, and branded loading splash completed.
- Final metrics (40-req baseline): **Strict 77.5% (31/40)** | **Weighted 88.75% (35.5/40)** | **Runtime 30.0% (12/40)**.
- Created [SADHAKA_FINAL_COMPLETION_REPORT.md](file:///c:/project/Sports%20AI/SADHAKA_FINAL_COMPLETION_REPORT.md).
