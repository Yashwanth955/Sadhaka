# SADHAKA — Complete Project Understanding & Technical Reference

**Purpose:** Final-year project presentation, live demonstration, viva, and technical discussion guide.  
**Basis:** Verified directly against the current repository implementation and live physical Android device tests (`2026-12-23`).  
**Honesty Rule:** Every formula, threshold, hyperparameter, count, and capability listed here reflects what is **actually built and tested**. Upstream training notes, app-generated benchmarks, advisory AI behavior, and unverified/prototype features are clearly labeled so you can defend every single question accurately during your viva.

---

## 1. Complete Project Introduction

### In Simple English
**SADHAKA** is an AI-assisted mobile sports talent assessment platform designed to help athletes—especially students and grassroots players who lack expensive labs, force plates, or certified coaches nearby—complete standardized fitness tests using an ordinary Android smartphone. An athlete records exercises like push-ups, squats, planks, and jumps using their phone camera. The app detects their body joints in real time, counts valid repetitions or hold time, checks posture, records video proof, calculates a fitness readiness score, and suggests suitable sports based on their strengths. Coaches view only their assigned athletes, watch uploaded trial videos, and leave coaching feedback. Administrators oversee all athletes, coaches, assignments, assessments, sports categories, benchmarks, and reports.

### In Technical Language
SADHAKA is a multi-tier offline-first platform combining:
- A **React Native (Expo SDK 57) mobile client** running on-device **MediaPipe 33-landmark pose estimation** via **VisionCamera frame processors**, deterministic **Finite State Machine (FSM)** repetition/phase trackers, a pure-JavaScript **Temporal Convolutional Network (TCN)** advisory classifier, **SQLite** local persistence, **Firebase Authentication** (Email/Password + native Google Sign-In), **Cloud Firestore** profile/reference sync, and **XMLHttpRequest** multipart video upload.
- A **Python FastAPI backend** exposing REST APIs with **SQLAlchemy ORM**, **Alembic** schema migrations, **Pydantic** validation, dual authentication (**Firebase Admin SDK** ID token verification for mobile athletes + **HS256 JWT** for Coach and Admin dashboards), **SQLite** (local/dev) or **PostgreSQL 16** (staging/production), and persistent range-streamable media storage (`HTTP 206 Partial Content`).
- Two **browser-based management portals** (**Coach Dashboard** and **Admin Dashboard**) built with HTML, CSS (Tailwind CDN), vanilla JavaScript, and **Chart.js**.
- A deterministic **Multi-Attribute Utility Theory (MAUT)** recommendation engine implemented with parity on both mobile and backend (`rulesVersion: v1.0.0`).

### Problem Solved & Why Needed
Traditional talent scouting relies heavily on physical academies, manual stopwatch counting, subjective coach judgment, and urban infrastructure. Rural and grassroots athletes rarely receive objective feedback or structured multi-sport guidance. SADHAKA lowers the barrier to entry by turning a smartphone into an accessible preliminary screening tool while keeping human coaches in the decision loop.

### What Makes It Different
- Works **offline-first** (assessments are saved locally in SQLite and synchronized automatically once connected).
- Uses **on-device pose estimation** rather than sending raw camera streams to a cloud GPU during exercise.
- Combines **physical kinematic rules + FSM tracking** with an **advisory TCN temporal model** and transparent **decision-support MAUT recommendations** (never claiming to replace coaches or certify Olympic talent).
- Provides **video-backed accountability** (recorded `.mov` clips upload securely and play back with RBAC inside the Coach Dashboard).
- Enforces **strict backend ownership and coach-assignment RBAC** rather than merely hiding frontend buttons.

### How AI Is Actually Used (Honest Distinction)
SADHAKA uses **two distinct layers of AI** plus **two deterministic layers**:
1. **Deep Learning (Vision):** **MediaPipe Pose Landmarker** detects 33 3D-normalized body landmarks in real time on every camera frame.
2. **Deep Learning (Temporal Sequence — Advisory Only):** **Temporal Convolutional Network (TCN)** runs on 30-frame feature sequences for **5 exercises** (`squats`, `pushups`, `situps`, `lunges`, `jumping_jacks`). **Important viva fact:** Deterministic biomechanical rules retain 100% final verdict authority (`TCN_AFFECTS_VERDICT = false`). The TCN outputs probability and confidence strictly as an advisory/diagnostic signal.
3. **Deterministic Kinematics & FSM:** Joint-angle math, Exponential Moving Average (EMA) smoothing, hysteresis, and state machines count repetitions and validate posture.
4. **Mathematical Decision Support (NOT Machine Learning):** **MAUT** weights normalized fitness scores to rank 11 sports.

### Roles & Current Status Snapshot
- **Athletes:** Register/sign in, complete profiles, run live-camera/manual assessments, view results, readiness score, history, and sports recommendations.
- **Coaches:** Log in to `/coach/`, monitor **only assigned athletes**, inspect assessment history and telemetry, stream uploaded videos, give feedback, and endorse recommendations.
- **Administrators:** Log in to `/admin/`, manage athletes/coaches/assignments, sports, tests, benchmarks, account status, RBAC, settings, and CSV exports.

| Capability | Current Status |
|---|---|
| Google Sign-Up / Sign-In + Firebase UID + Profile Sync | **Fully functional & verified on physical Android device** |
| Push-Up & Squat live camera tracking + rep counting + video upload | **Fully functional & verified live** (`6` & `7` push-ups, `7` squats, 28–80 MB `.mov` uploaded + HTTP `206` streamed) |
| Backend REST API, Auth, RBAC, SQLite persistence, Alembic `006` | **Fully functional & verified** (`114` backend tests + live security checks) |
| Coach Dashboard (login, assigned athletes, history, video review, feedback) | **Fully functional & verified in live browser** |
| Admin Dashboard (overview, athletes, assignments, exports, CRUD APIs) | **Functional** (minor UI/verification items remain) |
| Plank, Vertical Jump, Broad Jump | **Implemented & unit-tested; physical phone acceptance still pending** |
| Shuttle runs (5-10-5, 4×10m), Beep test, Runs, Med Ball, Reaction, Height/Weight/BMI | **Manual entry / stopwatch protocol** (no automated CV turn-line timer) |
| TCN posture classification | **Implemented & running on-device, but advisory-only** (no validated hybrid voting weights yet) |
| Exercise demo videos | **Unavailable** (honestly disabled `"Protocol Only"` banner) |
| Government KYC (Aadhaar / DigiLocker / APAAR) | **Prototype UI only** (no external gateway connected; never stores Aadhaar numbers) |
| PostgreSQL 16 + Docker Compose | **Configured & validated statically; live Docker execution pending Docker Desktop** |
| Native `expo-splash-screen` | **Configured in `app.json` & installed (`~57.0.12`)** (verify visual transition on next cold start) |

---

## 2. Complete Technologies and Tools Used

### Mobile Application
- **React Native (`0.86.3`):** Cross-platform mobile UI framework compiling JavaScript logic into native Android/iOS views. Chosen so one codebase can power Android now and iOS later. Connects to native camera, SQLite, and Google Sign-In modules. Without it, we would have to write separate Kotlin and Swift apps. Limitation: native bridges can introduce version/build complexity (e.g., SDK 57 `fetch` multipart quirk solved with `XMLHttpRequest`).
- **Expo (`^57.0.26` + `expo-dev-client`):** Tooling, config plugins, fonts, splash screen, SQLite, and video modules layered on React Native. Simplifies native configuration (`app.json`) and bundling. Note: because VisionCamera + MediaPipe + Google Sign-In require custom native code, SADHAKA uses a **custom dev/release Android build**, not standard Expo Go.
- **JavaScript & TypeScript:** Application logic, exercise engines, state machines, sync services, and UI screens are written predominantly in JavaScript (ES modules), with native/plugin dependencies shipping TypeScript definitions.
- **Android SDK (`compileSdk 36`, `targetSdk 36`, `minSdk 24`, `NDK 27.1.12297006`) & Kotlin (`2.1.20`):** Compiles the native Android app, camera pipeline, MediaPipe wrapper, and custom `TFLiteAssessmentPackage.kt` native wrapper (packaged for TFLite experiments, though runtime TCN currently executes in pure JS).
- **Hermes:** React Native's ahead-of-time bytecode JS engine on Android. Gives faster app startup, lower memory usage, and predictable performance for real-time angle math and pure-JS TCN inference.
- **React Navigation (`@react-navigation/native`, `native-stack`, `bottom-tabs`):** Manages screen transitions (Auth stack, Home tabs, Assessment flow, Profile/History/Recommendations).
- **VisionCamera (`react-native-vision-camera ^4.7.3`):** High-performance native camera capturing preview frames, feeding live frames into frame processors, and recording trial videos (`.mov` on Android). Chosen because standard Expo Camera cannot run synchronous frame processors with MediaPipe.
- **MediaPipe Pose Detection (`react-native-mediapipe-posedetection ^0.2.0`):** On-device Google pose estimation returning 33 normalized body landmarks per frame in `LIVE_STREAM` mode. Chosen for speed, zero cloud latency, and privacy during live movement tracking.
- **Reanimated (`4.5.1`) & Worklets Core (`^1.6.3`):** Runs frame-processing glue off the main JS thread cleanly and powers smooth UI animations.
- **AsyncStorage (`^2.0.0`):** Lightweight key-value storage holding the active session cache (`@sadhaka_user_session`) and profile-dirty sync flags. Not used for large assessment tables or sensitive identity documents.
- **SQLite (`expo-sqlite ~57.0.3`):** Embedded relational database on the phone storing `users`, `sessions` (with `client_uuid`, `videoUri`, `videoUploadStatus`, telemetry), `test_definitions`, `sports`, and offline `recommendations`. Guarantees offline functionality and instant history loading.
- **Google Sign-In (`@react-native-google-signin/google-signin ^17.0.0`):** Native Android Google account picker returning a genuine Google ID token that is exchanged for a Firebase session via `signInWithCredential`. Replaced web-only `signInWithPopup` which does not work on Android.
- **NetInfo (`@react-native-community/netinfo 12.0.1`):** Detects offline-to-online transitions to trigger automatic synchronization.
- **Expo Video (`57.0.5`), Expo Font (`~57.0.4`), Expo Splash Screen (`~57.0.12`), React Native SVG (`15.15.4`):** Supports local trial video preview, bundled typography (`Inter`, `Manrope`, `Montserrat`, `Sora`), native splash screen, and crisp skeleton/chart overlays.

### Artificial Intelligence and Algorithms
- **MediaPipe Pose Estimation (Active):** Real-time 33-keypoint body tracker on device.
- **Temporal Convolutional Network — TCN (Active, Advisory Only):** Pure-JS forward pass (`tcnPureJsRunner.js`) executing bundled PyTorch-exported weights (`tcn_weights.json`) across 5 exercises (`squats`, `pushups`, `situps`, `lunges`, `jumping_jacks`).
- **Finite State Machine — FSM (Active):** Tracks movement phases (`READY`, `DESCENDING`, `BOTTOM`, `ASCENDING`, etc.) and decides valid vs. rejected repetitions.
- **Exponential Moving Average — EMA (Active):** Smooths noisy joint angles/coordinates frame to frame (`alpha = 0.50` push-ups, `0.40` squats).
- **2D Joint-Angle & Vector Geometry (Active):** Scale-invariant dot-product angles and body-slope/trunk-lean angles.
- **Rule-Based Movement Evaluation (Active, Final Authority):** Biomechanical depth, spine, and alignment rules with safety veto authority over TCN.
- **Polynomial Regression (Active in Broad Jump):** Quadratic curve mapping trailing-heel pixel/normalized distance to centimetres (requires real-world physical tape calibration verification).
- **Multi-Attribute Utility Theory — MAUT (Active):** Mathematical weighted-utility decision model ranking 11 sports.
- **LSTM / Random Forest / TFLite / ONNX (Research / Unused at Runtime):** Training folders (`aimodel`, `aimodel2`, `aimodel3`) contain earlier Keras/PyTorch LSTM scripts, a `plank_posture_rf` experiment (noted with a frame-level split warning in audits), and exported `.tflite`/`.onnx`/`.pth` TCN artifacts. **None of LSTM, Random Forest, ONNX, or native TFLite TCN execute during live mobile assessments**—the live mobile app uses **MediaPipe** + **FSM/rules** + **pure-JS TCN JSON weights**.

### Backend and Database
- **Python & FastAPI (`>=0.115.0`):** High-performance async REST API framework with automatic OpenAPI docs (`/openapi.json`), dependency injection, and strict validation.
- **Uvicorn (`>=0.32.0`):** ASGI server hosting FastAPI on `0.0.0.0:8000` (local dev/Wi-Fi testing).
- **Pydantic (`>=2.9.2`) & pydantic-settings (`>=2.6.0`):** Validates incoming/outgoing JSON payloads and enforces startup security guardrails (blocking SQLite, `DEV_AUTH_BYPASS`, wildcard CORS, and weak secrets in `staging`/`production`).
- **SQLAlchemy (`>=2.0.36`):** ORM mapping Python models to SQLite or PostgreSQL tables with transactions and parameterized queries (SQL-injection protection).
- **Alembic (`>=1.13.0`):** Versioned database schema migrations (current head: `006_sync_full_schema`).
- **SQLite (Active Locally):** Authoritative local/development database at `backend/sports_ai.db` (`221` users, `251` assessment sessions, `27` test definitions).
- **PostgreSQL 16 (`psycopg2-binary`, Configured for Staging/Prod):** Configured in `backend/docker-compose.yml` for concurrent multi-user production deployments; **not currently running locally** (Docker Desktop not installed).
- **REST APIs & HS256 JWT:** Mobile and dashboards communicate over JSON REST endpoints; backend issues 120-minute HS256 JWTs for Coach/Admin dashboards.

### Firebase and Cloud Services
- **Firebase Authentication (Active):** Manages athlete accounts (Email/Password, Google Sign-In, Password Reset email) under project `sadhaka-26`.
- **Firebase Admin SDK (`firebase-admin >=6.5.0`, Active):** Runs inside FastAPI with the service account certificate to cryptographically verify mobile Firebase ID tokens (`DEV_AUTH_BYPASS=false`).
- **Google OAuth (Active):** Web OAuth Client ID + Android SHA-1/SHA-256 fingerprint link Android Google Sign-In directly to Firebase Auth.
- **Cloud Firestore (Active):** Stores athlete profile mirrors, assessment reference catalogs (29/26 tests, 11 sports), and mirrored session documents keyed deterministically by `client_uuid`. FastAPI + backend SQLite remain the authoritative source for reporting, RBAC, and dashboards.
- **Cloud Storage / Firebase Storage (Not Actively Used for Videos):** Assessment videos are stored on the **FastAPI backend filesystem** (`backend/media/`), not in Firebase Storage.

### Coach and Admin Dashboards
- **HTML, CSS (Tailwind CSS CDN), Vanilla JavaScript:** Lightweight zero-build web portals served directly by FastAPI at `/coach/` and `/admin/`.
- **Chart.js (`4.4.1`):** Renders performance trends, progress distribution, battery bar charts, and 6-trait athlete capability radar charts.
- **Browser APIs (`fetch`, `Blob`, `URL.createObjectURL`, `sessionStorage`, `localStorage`):** Handles authenticated JWT API calls, authenticated `<video>` playback (so tokens never appear in URL query parameters), and authenticated CSV downloads.

### Development and Deployment
- **Node.js & npm:** Runs Expo bundler, dependency management, and 21+ mobile verification scripts.
- **Gradle (`9.3.1`), JDK (`22`), & ADB:** Compiles Android release APKs, processes `google-services.json`, installs via `adb install -r` (preserving data), tunnels `adb reverse tcp:8000 tcp:8000`, and streams live `logcat`.
- **Docker & Docker Compose (Configured, Pending Host):** Defines PostgreSQL 16 + FastAPI staging containers with persistent volumes (`sports_ai_staging_pgdata`, `sports_ai_staging_media`) and read-only Firebase secret mounts.
- **Pytest (`>=8.3.3`) & httpx (`>=0.27.2`):** Backend automated test suite (**114 passed** in isolated test mode).
- **Playwright:** Used to verify live browser interactions on Coach and Admin dashboards.

---

## 3. Athlete Mobile Application — Start to Finish

1. **Native Splash Screen & App Initialization:** Android shows the configured SADHAKA splash screen (`#0A0F1D`, `expo-splash-screen`), then `App.js` initializes SQLite (`DatabaseModel.js`), runs safe column migrations (`PRAGMA table_info`), restores cached user session if legitimate (**never** restoring the legacy mock user `user_athlete_001`), and triggers background Firestore reference sync.
2. **Registration, Google Sign-Up / Sign-In & Login:**
   - **Email/Password:** Uses Firebase `createUserWithEmailAndPassword` / `signInWithEmailAndPassword`. Public signup always assigns `role: "athlete"`.
   - **Google Sign-Up / Sign-In:** Opens the native Android Google account picker → retrieves Google ID token → exchanges via `GoogleAuthProvider.credential(idToken)` and `signInWithCredential`. `isNewUser` routes first-time users to **Basic Details** and returning users to **Home**.
   - **Forgot Password:** Calls Firebase `sendPasswordResetEmail`.
   - **Guest Mode:** Optional local-only UID (`guest:local_*`); records stay strictly on device and never sync to cloud.
3. **Session Restoration & Account Switching:** On relaunch, `onAuthStateChanged` verifies the active Firebase user and hydrates profile fields from Firestore and local SQLite. Logging out clears `@sadhaka_user_session`, signs out of both Firebase and native Google Sign-In (so the next athlete can pick a different Google account cleanly), and never deletes or transfers local assessments between accounts.
4. **Basic Details & Profile Management:** Athlete enters name, age, gender, height (cm), weight (kg), and primary sport. Updates pass through an explicit client allowlist (`ALLOWED_SELF_PROFILE_FIELDS`—blocking self-modification of `role`, `isGovVerified`, etc.), save to local SQLite, push to Firestore, and sync to FastAPI (`PATCH /api/v1/auth/me`).
5. **Government KYC Screen (Prototype Only):** Shows Aadhaar / APAAR / State ID fields for future design demonstration, but **explicitly alerts `"Integration Pending (Prototype)"`**, never sends or stores raw Aadhaar numbers, and reads `isGovVerified` strictly from server-synced profile state (always `false` until an authorized UIDAI/DigiLocker backend gateway exists).
6. **Athlete Home Screen, Sports Categories & Assessment Catalogue:** Displays athlete overview, readiness score, recent sessions, quick start, and all active assessments filtered by category/sport. Selecting a test opens **Test Instructions** (written setup protocol; Demo Video banner is honestly disabled as `"Protocol Only"`).
7. **Camera Permission & Live Assessment:** Requests `android.permission.CAMERA`, initializes VisionCamera + MediaPipe `LIVE_STREAM`, starts optional video recording, shows live skeleton overlay + rep/timer HUD + corrective coaching cues + throttled 4 Hz `[POSE_DIAG]` diagnostic overlay (for debugging).
8. **Completion & Result Calculation:** Stopping/finishing the test stops recording, extracts session summary (`validReps`, `invalidReps`, `duration`, `repHistory`, TCN advisory metadata), evaluates `saiNormsEvaluator.js` (`points`, `compositeScore`, `feedback`), and navigates to **Assessment Results**.
9. **Submission & Offline Sync:** `AssessmentResultsScreen` persists the session once to local SQLite (deduplicated by `client_uuid`), then runs `syncPendingSessions(userId, { forceRetry: true })`. JSON uploads immediately to FastAPI (`POST /api/v1/assessments/sessions`), mirrors to Firestore, and triggers **non-blocking background video upload** via `XMLHttpRequest` so the screen turns green (`✓ Assessment Result Submitted`) without waiting 10–15s on large `.mov` files.
10. **Performance Insights, Readiness Score & Sports Recommendations:** Aggregates personal-best test scores into fitness domain scores (`Speed`, `Power`, `Strength & Endurance`, `Mobility`), computes `readinessScore`, and runs MAUT (`recommendationEngine.js`) when at least **2 distinct domains and 2 tests** are completed.
11. **Assessment History:** Displays user-scoped history (merging local pending records and remote synced history without duplicates) plus text-based report export via Android's native `Share.share()` sheet (not PDF generation).

---

## 4. Complete Camera and AI Working

Step-by-step path from photon to result:

1. **Frame Capture (VisionCamera):** Android camera sensor emits continuous frames (often physically oriented as `landscape-left`, i.e., `-90°` relative to portrait display).
2. **Native Pose Inference (MediaPipe):** `react-native-mediapipe-posedetection` processes each frame on device in `LIVE_STREAM` mode using MediaPipe's 33-landmark BlazePose-family model and returns `results[0].landmarks[0]` (33 points).
3. **What Each Landmark Contains:**
   - `x`, `y`: Normalized image coordinates in `[0, 1]` (`(0, 0)` top-left, `y` increases **downward**).
   - `z`: Relative depth centered near the hips (negative = closer to camera).
   - `visibility` / `presence`: Confidence score in `[0, 1]` indicating how clearly the joint is visible (checked via `landmarkConfidence()`).
4. **Rotation & Mirroring Correction (Critical Real-Device Fix):** Before our fix, `BaseViewCoordinator.convertPoint()` only rotated the skeleton overlay, leaving raw landmarks **90° sideways** in the exercise engines (so push-ups, planks, and vertical jumps failed to detect upright/horizontal posture!). Now `resolveLandmarkRotationDeg()` reads the ViewCoordinator orientation and `transformLandmarksToUpright()` rotates every landmark into upright portrait space:
   - `90°`: `(x, y) → (y, 1 - x)`
   - `180°`: `(x, y) → (1 - x, 1 - y)`
   - `270°`: `(x, y) → (1 - y, x)`
   - Front camera mirror: `x → 1 - x`
5. **Smoothing (EMA):** To stop frame-to-frame jitter without heavy lag, joint angles are filtered with Exponential Moving Average:
   $$s_t = \alpha \cdot x_t + (1 - \alpha) \cdot s_{t-1}$$
   - **Numerical example (Push-up, $\alpha = 0.50$):** If previous smoothed elbow angle is $s_{t-1} = 110^\circ$ and noisy new frame measures $x_t = 98^\circ$:
     $$s_t = 0.50 \times 98^\circ + 0.50 \times 110^\circ = 104^\circ$$
   - Lower $\alpha$ (Squats uses `0.40`) produces smoother curves with slightly more lag.
6. **2D Joint Angle Formula (Scale-Invariant):** Given three landmarks $A, B, C$ with vertex at $B$ (e.g., Shoulder–Elbow–Wrist or Hip–Knee–Ankle):
   $$\theta = \arccos\!\left(\operatorname{clamp}\!\left(\frac{(A-B)\cdot(C-B)}{\|A-B\|\,\|C-B\| + 10^{-8}}, -1, 1\right)\right) \times \frac{180}{\pi}$$
   - **Numerical example:** Shoulder $A=(0.30, 0.40)$, Elbow $B=(0.30, 0.60)$, Wrist $C=(0.50, 0.60)$. Vectors $\vec{BA}=(0, -0.20)$, $\vec{BC}=(0.20, 0)$. Dot product $= 0 \implies \arccos(0) = 90^\circ$. Notice multiplying all coordinates by any camera zoom factor cancels out—making it **scale-invariant**.
7. **Posture Orientation Detection:** Horizontal exercises (Push-up, Plank) compare shoulder-to-ankle slope against vertical; upright exercises (Squat, Vertical Jump) verify `headY < hipY < footY` in upright coordinates.
8. **Side-Profile Occlusion Safeguard (Push-ups):** `sanitizeBufferForActiveSide()` detects which arm is clearly visible from the side view and mirrors it onto the occluded far arm before TCN and rule scoring, preventing false asymmetry errors.
9. **Feature Extraction & Buffering:** Each exercise extracts a compact geometric vector (`F = 6–8` values) per frame and stores a sliding/rep sequence buffered to `T = 30` frames.
10. **FSM Phase Tracking:** Monitors the primary signal (elbow angle, knee angle, trunk flexion, or hip/ankle vertical displacement) with **hysteresis** and **timing gates** to prevent double-counting.
11. **TCN Inference (Advisory) + Rule Evaluation (Authoritative):** Once a rep completes on the 5 TCN-supported exercises, pure-JS TCN computes `[P(NEEDS_IMPROVEMENT), P(GOOD)]`. Then deterministic rules compute `ruleScore` and apply critical vetoes (depth, hip sag, hip pike, torso lean).
12. **Live UI & Result Output:** Counters, timers, and corrective cues update immediately on screen; full per-rep telemetry (`repHistory`) is serialized into SQLite and synced to FastAPI.

---

## 5. Complete TCN Model Explanation

### What TCN Is & Why It Was Chosen
A **Temporal Convolutional Network (TCN)** applies 1D convolutions across **time** (frames of a movement) rather than space (pixels of an image).
- **Why not plain 2D CNN?** Image CNNs are sensitive to lighting, background, clothing, and camera distance, and don't naturally see movement progression across frames.
- **Why TCN over LSTM?** LSTMs process frames sequentially step-by-step (harder to parallelize, prone to vanishing gradients over long sequences). TCNs process the whole 30-frame window in parallel with **dilated causal convolutions**, giving a clean, controllable receptive field and deterministic export to lightweight JSON weights that run identically in Node.js and Hermes with zero native dependencies.

### Provenance & Training Details (Honest Attribution)
The TCN weights (`sports-ai/models/json/tcn_weights.json`, `10.1 MB` total) and normalization stats (`norm_stats.json`) come from the upstream posture-analysis project inside `aimodel3/home-training-feedback-test/`:
- **Dataset:** **MM-Fit Dataset** (Strömbäck et al., IMWUT 2020) — 21 subjects (`w00`–`w20`), 2D poses (`wXX_pose_2d.npy`), 312 sets after quality filtering, 5 bodyweight exercises. *(Important viva point: upstream training extracted 2D poses with RTMPose; SADHAKA's mobile app extracts 2D poses with MediaPipe—a known domain-shift limitation documented honestly.)*
- **Labels (Pseudo-labels):** MM-Fit lacks expert form-quality labels, so reps were scored via exercise-specific rules: `rule_score >= 0.70 → good (1)`, `0.40–0.70 → normal`, `< 0.40 → bad` (merged into `needs_impr (0)`).
- **Upstream Training Hyperparameters (`aimodel3/home-training-feedback-test/README.md`):**
  - Window size: `T = 30` frames | Stride (temporal voting): `10` frames
  - Hidden channels: `64` | Kernel size: `K = 3` | Temporal blocks: `4` | Dilations: `1, 2, 4, 8`
  - Dropout: `0.2` (training only) | Optimizer: **Adam** (`lr = 1e-3`) with `ReduceLROnPlateau(patience=5)`
  - Batch size: `512` | Max epochs: `100` (early stopping `patience = 10`) | Label smoothing: `0.1`
- **Upstream Reported Offline Metrics (LOSO 21-fold TCN-only in upstream README — NOT re-evaluated inside SADHAKA on this host because raw MM-Fit NPZ & PyTorch are absent):**
  - Squats: `needs_impr` recall `0.856`, accuracy `79.00%`
  - Push-ups: `needs_impr` recall `0.819`, accuracy `85.00%`
  - Lunges: `needs_impr` recall `0.835`, accuracy `85.90%`
  - Sit-ups: `needs_impr` recall `0.729`, accuracy `63.90%`
  - Jumping Jacks: `needs_impr` recall `0.797`, accuracy `72.00%`
  *(Never present these as SADHAKA's live MediaPipe mobile accuracy—always clarify they are the upstream MM-Fit TCN-only LOSO figures.)*

### Exact Runtime Architecture (`tcnPureJsRunner.js`)
Input tensor: `[T = 30, F]` transposed to `[F, 30]`, where exact verified tensor shapes in `tcn_weights.json` are:
- **Squats:** `F = 8` → `block0_conv = (64, 8, 3)`
- **Push-ups:** `F = 8` → `block0_conv = (64, 8, 3)`
- **Lunges:** `F = 7` → `block0_conv = (64, 7, 3)`
- **Sit-ups:** `F = 6` → `block0_conv = (64, 6, 3)`
- **Jumping Jacks:** `F = 8` → `block0_conv = (64, 8, 3)` *(9th feature, wrist height, is rule-only)*

Each of the **4 Temporal Blocks** (`b = 0, 1, 2, 3`, dilation $d = 2^b \in \{1, 2, 4, 8\}$) executes:
1. **Causal left-padded 1D Conv** (`K = 3`, dilation $d$): reads indices $t - (K - 1 - k)\cdot d$ (zero-padded when $< 0$, so future frames never leak into the past).
2. **GroupNorm(1, 64)** (`eps = 1e-5`) across the 64 channels at each time step (equivalent to LayerNorm across channels).
3. **ReLU:** $\max(0, z)$.
4. **Second Causal Conv1d + GroupNorm(1, 64)**.
5. **Residual Skip Connection:** $1\times 1$ conv in Block 0 (mapping $F \to 64$), identity in Blocks 1–3, added element-wise, followed by **ReLU**.

After Block 3:
- **Global Average Pooling:** averages each of the 64 channels over all `T = 30` frames → `[64]`.
- **Linear Layer (`fc: 64 → 2`):** outputs `[logit_0, logit_1]`.
- **Softmax (numerically stable):**
  $$P(c) = \frac{e^{z_c - \max(z)}}{\sum_{j=0}^{1} e^{z_j - \max(z)}}$$
  Class `0` = `NEEDS_IMPROVEMENT`, Class `1` = `GOOD`, `predictedClass = P(1) >= 0.5 ? 1 : 0`, `confidence = probs[predictedClass]`.
- **Missing-weights safeguard:** returns `{ isFallback: true, status: 'weights_unavailable', confidence: 0.0 }` (never spoofs high confidence).

### Feature Normalization (Z-Score)
Before entering the TCN, every feature $f$ at every frame is standardized using `norm_stats.json`:
$$\hat{x}_f = \frac{x_f - \mu_f}{\sigma_f}$$
Example from real `norm_stats.json` for Push-ups: `mean[0] = 124.46°`, `std[0] = 35.14°` (right elbow angle). If a frame has right elbow angle `70°`, then $\hat{x}_0 = (70 - 124.46) / 35.14 = -1.55$.

### Real Numerical Trace from Yashwanth V's Live Phone Push-Up Test (`b24eff3c-...`, Rep 1)
- **Measured kinematics:** `minElbowAngle = 67°`, `minSpineAngle = 166°`, `maxSpineAngle = 180°`, `durationMs = 1598 ms`, `trunkDeviation = 2.63°`, `hipStability = 5.19`.
- **Rule quality score:** `ruleScore = 1.0` (all 4 sub-scores hit `2/2` = `8/8`).
- **TCN Softmax output:** `[P(NEEDS_IMPROVEMENT) = 0.398, P(GOOD) = 0.602]` → `predictedClass = 1`, `confidence = 0.602`.
- **Decision:** `rescoreReason = "confirmed_good"`, `valid = true`, `correct = true`, `tier = "FULL DEPTH"`.

### Why TCN Is Currently Advisory (`TCN_AFFECTS_VERDICT = false`)
Controlled sensitivity testing proved that even when `modelRes.predictedClass` is forced to `0` (`NEEDS_IMPROVEMENT`), both `postureEvaluator.js` (`judgeRepetition`) and `pushupFeedback.js` (`evaluatePushupFeedback`) determine the final verdict solely from biomechanical rules and safety vetoes. This is intentional until a labelled MediaPipe validation dataset exists to rigorously calibrate hybrid rule+TCN weights. **Never claim the TCN alone accepts or rejects reps.**

---

## 6. Complete Explanation of Every Active Assessment (All 26 + 1 Inactive)

*Registry provenance note:* Official SAI/Khelo India sources define the **procedures** (`PROCEDURE_VERIFIED_ONLY`, except `jumpingJacks` = `APP_GENERATED`, and `heightTest`/`weightTest` = non-graded `OFFICIALLY_VERIFIED`). All **3-point** (and Nelson **7-point**) conversions and **0–100** composite scores are **`app_generated` (`is_certified: false`)**.

### Camera-Based Repetition & Hold Assessments

#### 1. Push-Ups (`pushUps`) — Strength (`reps`, higher is better)
- **Procedure:** Side-view phone ~2–3 m away showing shoulder, elbow, wrist, hip, knee, ankle. 1-minute or open-ended set; full lockout high plank down to bent-elbow bottom and back up.
- **Algorithm:** MediaPipe + EMA (`0.50`) + FSM + **advisory TCN** (`F = 8`) + `pushupFeedback.js` rules.
- **Thresholds:** `LOCKOUT = 138°`, `DESCENT_TRIGGER = 132°` (6° hysteresis), `TURN = 125°`, `WAIT_PLANK = 300 ms`, `MIN_REP = 300 ms`, `MAX_REP = 9000 ms`, `MIN_REP_ROM = 18°`, `MAX_BODY_SLOPE = 65°`, `SPINE ∈ [145°, 195°]`, normalized hip sag `> 0.11` / pike `< -0.11`.
- **Depth tiers:** `≤ 95°` FULL DEPTH | `95–112°` GOOD | `112–125°` MODERATE | `> 125°` SHALLOW (invalid).
- **Rule score:** `(s(elbowDepth,95,125) + s(elbowDiff,20,35) + s(trunkDev,5,12) + s(hipStd,14,24)) / 8` where `s(v,g,a) = 2` if `v ≤ g`, `1` if `v ≤ a`, else `0`. Pass iff `ruleScore ≥ 0.4` and no veto.
- **Norms (M / F):** Exc `25 / 20`, Good `20 / 15`, Avg `15 / 10`.
- **Worked example:** Male athlete completes `22` valid reps (`pushUps`). Between `Good (20)` and `Exc (25)` → **2 pts**. Individual composite: `round(80 + (22 - 20) / (25 - 20) × 10) = 84`. *(Yashwanth's live test: `6` valid reps → `< 15` → **0 pts**, composite `max(round(6/15 × 60), 35) = 35`.)*

#### 2. Bodyweight Squats (`squats`) — Strength (`reps`, higher is better)
- **Procedure:** Front/45° or side view showing hips, knees, ankles. 30-second test; lower hips and return to tall standing.
- **Algorithm:** MediaPipe + EMA (`0.40`, `MIN_VISIBILITY = 0.50`) + FSM + **advisory TCN** (`F = 8`) + rule checks.
- **Thresholds:** `START = 158°`, `DESCENT_DELTA = 10°` (`< 148°` triggers descent), `TURN = 122°`, `WAIT_START = 500 ms`, `MIN_REP = 500 ms`, `MAX_REP = 8000 ms`, `MIN_PHASE = 180 ms`.
- **Depth tiers (`minKneeAngle`):** `≤ 95°` Full depth (CORRECT) | `95–108°` Good depth (CORRECT) | `108–122°` Partial squat (INCORRECT) | `> 122°` Incomplete (discarded).
- **Hard fails vs. tips:** Torso lean `> 62°` for `6` frames (`> 60°` in `postureEvaluator.js`) vetoes the rep. Heel lift / knee-over-toe produce coaching tips only.
- **Norms (M / F):** Exc `25 / 20`, Good `20 / 15`, Avg `15 / 10`.
- **Worked example:** Male completes `7` valid reps (like Yashwanth's live test `c6005dc6-...`): **0 pts**, composite `max(round(7/15 × 60), 35) = 35`. At `25` reps: **3 pts**, composite `90`.

#### 3. Prone Forearm Plank (`plank`) — Core (`s`, higher is better)
- **Procedure:** Side view showing shoulders, hips, knees/ankles. Open-ended timed hold keeping body straight.
- **Algorithm:** MediaPipe + aspect-corrected `spineAngle` + `evaluatePlankPosture` (NO TCN).
- **Valid-hold gate:** `isHorizPlank && spineAngle ≥ 140° && !isPike && !isSag`, where `isPike = dyDeviation < -0.10 || (spineAngle < 140° && dyDeviation < -0.04)` and `isSag = dyDeviation > 0.10 || (spineAngle < 140° && dyDeviation >= 0.04)`.
- **Timer:** Accumulates `properHoldMs += min(max(0, dt), 500)` **only while valid**; pauses during `ALIGN_BODY`, `SAG`, `PIKE`, or `ADJUST`. Result = `floor(properHoldMs / 1000)` seconds.
- **Norms (M / F):** Exc `120 / 90 s`, Good `60 / 45 s`, Avg `30 / 25 s`.
- **Worked example:** Male holds valid form `75 s` → between `60` and `120` → **2 pts**, composite `round(80 + (75 - 60)/(120 - 60) × 10) = 83`.

#### 4. Forward Lunges (`lunges`) — Strength (`reps`, higher is better)
- **Procedure:** Side/45° view, 30 s. Step forward lowering rear knee, return to standing.
- **Algorithm:** MediaPipe + FSM tracking visible lead leg (`min(rKnee, lKnee)` if both visibility `≥ 0.4`) + **advisory TCN** (`F = 7`) + rule veto (`minKnee > 115°` → `SHALLOW LUNGE`).
- **States:** `READY → DESCENDING (< 145°) → BOTTOM (≤ 118°) → ASCENDING (≥ 125°) → READY (≥ 145°, ≥ 3 frames)`. Shallow reversal (`> 120°`) is rejected.
- **Norms (M / F):** Exc `22 / 20`, Good `18 / 16`, Avg `14 / 12`.
- **Worked example:** Female performs `20` valid reps → **3 pts**, composite `90`.

#### 5. Sit-Ups (`sitUps`) — Core (`reps`, higher is better)
- **Procedure:** Side view on mat, bent knees, 30/45 s. Curl torso upright and lower back down.
- **Algorithm:** MediaPipe + FSM (`trunkFlexion`) + **advisory TCN** (`F = 6`) + rule veto (`maxTrunkFlexion < 55°` → `INCOMPLETE ASCENT`).
- **States:** `START (≤ 25°) → ASCENDING (> 28°) → TOP_VERTICAL (≥ 55°) → DESCENDING (< 48°) → START`. Aborted ascent returning `≤ 22°` after `> 6` frames = invalid rep.
- **Norms (M / F):** Exc `25 / 15`, Good `20 / 10`, Avg `15 / 8`.
- **Worked example:** Male performs `18` reps → between `15` and `20` → **1 pt**, composite `round(65 + (18 - 15)/(20 - 15) × 15) = 74`.

#### 6. Partial Curl-Up (`partialCurlUp`) — Core (`reps`, higher is better)
- **Procedure:** Side view, controlled abdominal curl (30 s).
- **Algorithm:** MediaPipe + FSM (`trunkFlexion`, NO TCN).
- **States:** `START (≤ 15°) → CURLING (> 18°) → HOLD_TOP (≥ 28°) → LOWERING (< 24°) → START`. Aborted curl (`≤ 12°` after `> 6` frames) = invalid rep. Veto: `maxTrunkFlexion < 18°`.
- **Norms (M / F):** Exc `25 / 22`, Good `20 / 16`, Avg `14 / 10`.
- **Worked example:** Female performs `16` reps → **2 pts**, composite `80`.

#### 7. Jumping Jacks (`jumpingJacks`) — Agility (`reps`, higher is better)
- **Procedure:** Front view, full body visible, 30 s. Arms overhead + feet wide, then return together.
- **Algorithm:** MediaPipe + `jumpingJackEngine.js` / FSM + **advisory TCN** (`F = 8`; 9th wrist-height feature rule-only) + veto (`maxArmAngle < 120°`).
- **Thresholds:** `ARM_CLOSED ≤ 40°`, `ARM_OVERHEAD ≥ 140°` (`132°` sidewise), `ARM_SHALLOW < 120°`, `STANCE_TOGETHER ≤ 1.05`, `STANCE_WIDE ≥ 1.35`, `MIN_REP = 380 ms`. (FSM alt tracker: `> 55°` / `≥ 138°` / `≤ 50°`.)
- **Norms (`APP_GENERATED`, M / F):** Exc `35 / 32`, Good `28 / 25`, Avg `20 / 18`.
- **Worked example:** Male performs `30` reps → **2 pts**, composite `round(80 + (30 - 28)/(35 - 28) × 10) = 83`.

#### 8. Standing Vertical Jump (`verticalJump`) — Power (`cm`, higher is better)
- **Procedure:** Full body visible in portrait view; stand still for baseline calibration (`350 ms`), perform countermovement jump (dip → takeoff → land).
- **Algorithm:** MediaPipe + `verticalJumpEngine.js` flight-time physics (NO TCN).
- **Phases & Constants:** `WAIT_START → STANDING → ECCENTRIC (dip Δy = 0.030, knee 152°) → AMORTIZATION → CONCENTRIC → AIRBORNE (foot lift 0.015, hip lift 0.020) → LANDED (touch 0.035)`. Valid flight `120–1200 ms`, height clamped `[5.0, 110.0] cm`.
- **Formulas:** $h_{\text{flight}} = \frac{9.81 \cdot t^2}{8}$ (m); Sayers power $P = 60.7\,h_{\text{cm}} + 45.3\,\text{mass}_{\text{kg}} - 2055$ (W).
- **Norms (M / F):** Exc `61.0 / 45.7 cm`, Good `45.7 / 38.1 cm`, Avg `30.5 / 30.5 cm`.
- **Worked example:** Flight time `t = 0.60 s` → $h = 9.81 \times 0.36 / 8 = 0.441\,\text{m} = 44.1\,\text{cm}$. For a 70 kg male: $P = 60.7(44.1) + 45.3(70) - 2055 = 3793\,\text{W}$. Score vs Male norms: between `30.5` and `45.7` → **1 pt**, composite `round(65 + (44.1-30.5)/(45.7-30.5)×15) = 78`.

#### 9. Standing Broad Jump (`standingLongJump`) — Power (`m`, higher is better)
- **Procedure:** Side view showing takeoff line and landing area; stand still (`400 ms`), crouch and leap forward, hold stable landing (`4` frames).
- **Algorithm:** MediaPipe + `broadJumpEngine.js` + quadratic polynomial regression (NO TCN).
- **Thresholds:** `CROUCH_KNEE = 142°`, `TAKEOFF_HEEL_LIFT = 0.035`, `LANDING_HEEL_TOUCH = 0.025`, `MIN_FLIGHT = 150 ms`, `MAX_FLIGHT = 1800 ms`, `MIN_DISTANCE = 0.35 m`.
- **Formula:** $d_{\text{cm}} = -0.000361764x^2 + 1.07447857x + 8.18126511$ (requires physical tape validation for true cm accuracy).
- **Norms (M / F):** Exc `1.83 / 1.52 m`, Good `1.52 / 1.22 m`, Avg `1.22 / 0.91 m`.
- **Worked example:** `1.65 m` male → **2 pts**, composite `round(80 + (1.65-1.52)/(1.83-1.52)×10) = 84`.

#### 10. Single-Leg Balance — Flamingo (`singleLegBalance`) — Balance (`s`, higher is better)
- **Algorithm:** MediaPipe timer (`|rAnk.y - lAnk.y| > 0.08` normalized). No TCN.
- **Norms (M / F):** Exc `50 s`, Good `35 s`, Avg `20 s`.
- **Worked example:** `40 s` → **2 pts**, composite `round(80 + 5/15 × 10) = 83`.

#### 11. Sit & Reach Flexibility (`flexibilityTest`) — Mobility (`cm`, higher is better)
- **Algorithm:** Camera estimator (`reachCm = round((rWri.x - rAnk.x) × 100)`, score `max(0, reachCm + 15)`) or manual entry. No TCN.
- **Norms (M / F):** Exc `15.2 / 14.0 cm`, Good `10.1 / 10.1 cm`, Avg `5.0 / 5.0 cm`.
- **Worked example:** `12.0 cm` male → **2 pts**, composite `round(80 + 1.9/5.1 × 10) = 84`.

#### 12. Shoulder Mobility — Back Scratch (`shoulderMobility`) — Mobility (`cm`, **lower** gap is better)
- **Algorithm:** Camera wrist-gap estimator (`gapCm = round(distPx(rWri, lWri, 640) × 0.15)`) or manual entry. No TCN.
- **Norms (M / F):** Exc `0.0 cm`, Good `5.0 cm`, Avg `10.0 cm`.
- **Worked example:** `4.0 cm` gap → `clamp(round(70 + (10 - 4)/(10 - 0) × 20), 45, 98) = 82`, **2 pts**.

#### 13. Lateral Movement — Side-Step (`lateralMovement`) — Agility (`cycles`, higher is better)
- **Algorithm:** MediaPipe hip-midpoint crossings across `midX < 0.40` (`LEFT`) and `midX > 0.60` (`RIGHT`). No TCN.
- **Norms (M / F):** Exc `46 / 50`, Good `42 / 46`, Avg `38 / 42`.
- **Worked example:** `44` male → **2 pts**, composite `round(80 + 2/4 × 10) = 85`.

*(Note: `runningGaitEngine.js` also provides auxiliary sprint-gait coaching feedback: optimal cadence `160–185 SPM`, sprint ground contact `< 150 ms`, min step interval `180 ms`, optimal torso lean `4°–13°`.)*

### Manual Entry / Stopwatch / Protocol Assessments (NO AI / NO TCN)
*All saved via `ManualEntryTestScreen.js` or protocol timers, synced identically through SQLite → FastAPI → Dashboards. Automated CV turn-line detection for shuttle runs is not yet implemented.*

| # | Test (`testId`) | Ability | Unit / Dir | Male (Exc / Good / Avg) | Female (Exc / Good / Avg) | Worked Example |
|---:|---|---|---|---|---|---|
| 14 | **30m Sprint** (`thirtyMeterSprint`) | Speed | `s` ↓ | `4.30 / 4.80 / 5.50` | `4.80 / 5.40 / 6.00` | M `4.60s` → **2 pts**, `85` |
| 15 | **50m Sprint** (`fiftyMeterSprint`) | Speed | `s` ↓ | `6.80 / 7.50 / 8.50` | `7.80 / 8.80 / 9.80` | M `7.20s` → **2 pts**, `85` |
| 16 | **5-10-5 Shuttle** (`fiveTenFiveShuttleRun`) | Agility | `s` ↓ | `4.50 / 5.00 / 5.70` | `5.00 / 5.70 / 6.50` | M `4.40s` → **3 pts**, `95` |
| 17 | **4×10m Shuttle** (`fourByTenShuttle`) | Agility | `s` ↓ | `10.00 / 11.20 / 12.80` | `10.80 / 12.00 / 13.50` | M `11.50s` → **1 pt**, `79` |
| 18 | **Medicine Ball Throw** (`medicineBallThrow`) | Power | `m` ↑ | `7.00 / 5.50 / 4.00` | `6.00 / 4.50 / 3.50` | M `6.20m` → **2 pts**, `85` |
| 19 | **Reaction Test — Nelson** (`reactionTest`) | Reaction | `s` ↓ (7-pt) | `0.124 / 0.180 / 0.204` | `0.124 / 0.180 / 0.204` | `0.160s` → **5 pts**, `71` |
| 20 | **20m Beep Test** (`beepTest`) | Endurance | `shuttles` ↑ | `85 / 60 / 40` | `70 / 50 / 30` | M `65` → **2 pts**, `82` |
| 21 | **1.6 km Run** (`endurance1600m`) | Endurance | `s` ↓ | `360 / 450 / 570` | `450 / 540 / 690` | M `420s` → **2 pts**, `84` |
| 22 | **800m Run** (`endurance800m`) | Endurance | `s` ↓ | `145 / 170 / 210` | `170 / 200 / 245` | F `190s` → **2 pts**, `81` |
| 23 | **600m Run/Walk** (`sixHundredMeterRun`) | Endurance | `s` ↓ | `150 / 180 / 225` | `180 / 210 / 255` | M `175s` → **2 pts**, `83` |
| 24 | **Standing Height** (`heightTest`) | Anthro | `cm` | Non-graded | Non-graded | `170 cm` → `null` pts, `80` |
| 25 | **Body Mass** (`weightTest`) | Anthro | `kg` | Non-graded | Non-graded | `65 kg` → `null` pts, `80` |
| 26 | **BMI** (`bmiTest`) | Health | `kg/m²` | `18.5–24.9` healthy | `18.5–24.9` healthy | `22.4` → **3 pts**, `95` |

*(Historical Inactive Record #27: **`pullUp`** (`is_active = 0`, `benchmark_rules = NULL`) — preserved solely so legacy session `WRE-8821-SES-01` maintains foreign-key integrity. Excluded from live testing and recommendation scoring.)*

---

## 7. How Repetitions Are Counted (FSM Deep Dive)

A **Finite State Machine (FSM)** prevents noisy angles near a single threshold from falsely counting 2 or 3 reps. Three mechanisms protect accuracy:
- **Hysteresis:** Different thresholds to enter descent vs. confirm lockout (e.g., Push-up lockout `138°`, descent trigger `132°` — a **6° dead zone** stops jitter at `135°` from rapidly oscillating).
- **Minimum duration & ROM:** Ignores micro-twitches (`< 300 ms` or `< 18°` ROM on push-ups; `< 500 ms` on squats; `< 380 ms` on jumping jacks).
- **Return-to-start validation:** A rep only increments after passing **both** minimum depth **and** returning to lockout.

### Push-Up State Sequence (Numerical Example)
1. `WAIT_PLANK`: Athlete enters horizontal plank (`body slope ≤ 65°`, `elbow ≥ 138°`) for `300 ms` → `READY`.
2. `DESCENDING`: Elbow bends `135°` (ignored by hysteresis) → `129°` (`< 132°`) → phase becomes `DESCENDING`.
3. `BOTTOM`: Reaches `73°` (`≤ 125°` turn threshold; `≤ 95°` = FULL DEPTH).
4. `ASCENDING`: Presses back up past `125°` → `130°`.
5. `LOCKOUT (COUNT +1)`: Returns to `142°` (`≥ 138°`) with duration `1598 ms` (`≥ 300 ms`) and ROM `69°` (`≥ 18°`). Spine stayed `166–180°` (inside `[145°, 195°]`). **Valid count +1.**
   - **Shallow rejection example:** Drops only to `129°` and returns to `140°` → never hits `TURN = 125°`, rejected/not counted.
   - **Hip-sag example:** Drops to `85°` but spine sags to `136°` (`< 145°`) → vetoed as `HIP SAG` (invalid rep).

### Squat State Sequence
`READY (≥ 158°)` → `DESCENDING (< 148°)` → `BOTTOM (≤ 122°; ≤ 95° Full, 95–108° Good, 108–122° Partial)` → `ASCENDING` → `LOCKOUT (≥ 158°, ≥ 500 ms)`. Torso lean `> 62°` for 6 frames fails the rep.

### Sit-Up / Partial Curl-Up / Lunge / Jumping Jack
Each uses the exact same pattern: neutral start → onset crossing → required peak/depth → return past completion threshold. Missing/low-confidence landmarks freeze state transitions instead of inventing counts.

---

## 8. How Plank and Other Duration Tests Work

Plank measures **cumulative valid hold time**, not wall-clock stopwatch time:
- Every frame computes aspect-corrected `spineAngle` and vertical hip deviation (`dyDeviation`).
- If valid (`isHorizPlank && spineAngle ≥ 140° && !isPike && !isSag`), `properHoldMs += min(max(0, dt), 500)` (capping `dt` at `500 ms` prevents a frozen phone frame from adding fake seconds!).
- If the athlete sags or pikes, the state switches to `SAG`/`PIKE`, the timer **pauses** (it does **not** reset to 0), and live feedback says *"Raise your hips"* or *"Lower your hips"*.
- **Worked example:** Athlete holds valid plank for `0–20s` (+20s), hips sag `20–26s` (+0s, paused), corrects posture `26–45s` (+19s), frames freeze for 2s (`+500 ms` cap), holds 2 more seconds (+2s). Final `properHoldMs ≈ 41,500 ms` → `floor(41.5) = 41 s`. For a male (`Avg 30s`, `Good 60s`) → **1 pt**, composite `round(65 + (41-30)/(60-30)×15) = 71`.

---

## 9. How Jump and Distance Measurements Work

- **Vertical Jump (CMJ):** Measures **flight time** $t$ from takeoff (`footLift = 0.015`, `hipLift = 0.020`) to landing (`footTouch = 0.035`) after a `350 ms` standing baseline and countermovement dip. Using standard ballistic physics:
  $$h = \frac{g \cdot t^2}{8} \quad (g = 9.81\,\text{m/s}^2)$$
  For $t = 0.50\,\text{s}$: $h = 9.81 \times 0.25 / 8 = 0.3066\,\text{m} = 30.7\,\text{cm}$.
  **Sayers Peak Power** estimates explosive power (Watts, **not** jump height):
  $$P_{\text{peak}} = 60.7 \cdot h_{\text{cm}} + 45.3 \cdot m_{\text{kg}} - 2055$$
  **Accuracy limitations:** Camera frame rate (30 FPS = `33 ms` quantization error ≈ ±3–5 cm jump error!), tucked knees mid-air inflating flight time, clothing/occlusion, and uneven floors. Treat output as a **physics-based estimate**, not a force-plate lab value.
- **Standing Broad Jump:** Uses `broadJumpEngine.js` tracking trailing heel distance $x$ into a fitted quadratic regression:
  $$d_{\text{cm}} = -0.000361764\,x^2 + 1.07447857\,x + 8.18126511$$
  Example ($x = 140$): $-0.000361764(19600) + 1.07447857(140) + 8.181 = 151.5\,\text{cm} \approx 1.52\,\text{m}$.
  **Limitation:** Requires physical tape-measure calibration verification for the exact camera distance and angle—do not claim centimetre-exact lab accuracy without on-site calibration.

---

## 10. How Individual Assessment Scores Are Calculated

`evaluateSaiTestPerformance()` (`saiNormsEvaluator.js`) converts a raw score into:
- **App Benchmark Points (`0–3` standard, `0–7` Nelson Reaction, `null` Height/Weight)**
- **Composite Score (`0–100`):** linear interpolation between `Average`, `Good`, and `Excellent`:
  - Higher-is-better: `≥ E → min(round(90 + (v-E)/max(1,E)×10), 99)`, `G..E → round(80 + (v-G)/max(1,E-G)×10)`, `A..G → round(65 + (v-A)/max(1,G-A)×15)`, `< A → max(round(v/max(1,A)×60), 35)`.
  - Lower-is-better: `≤ E → 95`, `> E → clamp(round(70 + (A-v)/(A-E)×20), 45, 98)`, invalid `≤ 0 → 30`.
  - BMI: `18.5–24.9 → 3 pts (95)`, `< 18.5 → 1 pt (65)`, `25–29.9 → 1 pt (60)`, `> 29.9 → 0 pts (40)`.
- **Key rule:** `modelConfidence` (TCN probability) is **never** used as an athlete's performance score. Repeated tests use the **personal best** for domain and recommendation scoring.
- **Note on observed Coach API display defect:** During live testing, `coach_dashboard_service.py` displayed `"Elite Tier"` on 6–7 push-up reps—a known minor placeholder/default tier defect left flagged for cleanup.

---

## 11. How APP Index / Readiness Score Is Calculated

**Important Viva Clarification:** SADHAKA does **not** have a separate `APP Index` formula in the codebase. Its actual overall composite metric is **`readinessScore`**.

- **Domains (personal-best `compositeScore` averaged, `null` if untested):**
  - **Speed:** 30m, 50m, 5-10-5, 4×10m, lateral movement, reaction, jumping jacks
  - **Power:** vertical jump, standing broad jump, medicine ball throw
  - **Strength & Endurance:** squats, push-ups, sit-ups, plank, partial curl-up, lunges, 600m, 800m, 1.6km, beep test
  - **Mobility:** sit & reach, shoulder mobility, single-leg balance
- **Sufficiency Gate:** Needs **`≥ 2` distinct domains AND `≥ 2` completed tests**; otherwise returns `insufficient_data`.
- **Formula:** `readinessScore = Math.round(mean(non-null domain scores))` (0–100).
- **Grades:** `≥ 90` National Elite Tier 1 | `≥ 80` State Academy Tier 2 | `≥ 70` District Development Tier 3 | `< 70` Grassroots Talent Pool.
- **3 Worked Examples:**
  1. **1 Assessment Only (`pushUps = 35`):** Strength & Endurance = `35`; other 3 domains = `null`. Sufficiency gate **not met** → `insufficient_data`, no sport recommendations yet.
  2. **3 Assessments (`30m = 85`, `verticalJump = 84`, `pushUps = 84`):** Speed = `85`, Power = `84`, Strength & Endurance = `84`, Mobility = `null`. `readinessScore = round((85 + 84 + 84) / 3) = 84` (**State Academy Tier 2**).
  3. **All 4 Domains (`Speed = 88`, `Power = 90`, `Strength & Endurance = 82`, `Mobility = 76`):** `readinessScore = round((88 + 90 + 82 + 76) / 4) = 84` (**State Academy Tier 2**).

It represents **average fitness performance across tested domains**, while completeness separately scales sports recommendation scores.

---

## 12. Complete Sports Recommendation Algorithm (MAUT)

**Multi-Attribute Utility Theory (MAUT)** is a transparent **mathematical decision-making model** (not machine learning). It matches an athlete's normalized test utilities (`[30, 99]`) against each sport's weighted attribute matrix (`sportsRecommendationRules.json`, `v1.0.0`) with identical logic in JS and Python:

1. **Weighted Raw Utility:**
   $$U_{\text{raw}} = \frac{\sum_{t \in \text{tested}} w_t \cdot u_t}{\sum_{t \in \text{tested}} w_t}$$
2. **Completeness & Essential-Test Ratios:**
   $$C = \frac{\sum_{t \in \text{tested}} w_t}{\sum_{t \in \text{all}} w_t}, \qquad E_{\text{ratio}} = \frac{|\text{essential} \cap \text{tested}|}{|\text{essential}|}$$
3. **Final Provisional Fit Score (`[35, 98]`):**
   $$\text{Fit} = \operatorname{clamp}\!\left(\operatorname{round}\!\left(U_{\text{raw}} \cdot (0.80 + 0.20\,C) \cdot (0.85 + 0.15\,E_{\text{ratio}})\right), 35, 98\right)$$
4. **Match Tiers:** `≥ 88` High Potential Match | `≥ 78` Moderate Potential Match | `≥ 65` Developing Candidate | `< 65` General Fitness Baseline. Ties break by higher completeness `C`.

### All 11 Configured Sports & Weights
- **Cricket** (ess: 30m, VJ): 30m `0.25`, VJ `0.15`, MedBall `0.15`, Reaction `0.15`, 5-10-5 `0.15`, ShoulderMob `0.10`, Balance `0.05`
- **Football** (ess: 30m, 5-10-5): 30m `0.25`, 5-10-5 `0.25`, Beep `0.20`, VJ `0.15`, 4×10 `0.15`
- **Hockey** (ess: Lateral, 5-10-5): Lateral `0.25`, 5-10-5 `0.20`, 30m `0.20`, Beep `0.20`, Plank `0.15`
- **Badminton** (ess: Lateral, Reaction): Lateral `0.25`, Reaction `0.25`, 5-10-5 `0.20`, VJ `0.15`, ShoulderMob `0.15`
- **Basketball** (ess: VJ, 5-10-5): VJ `0.30`, 5-10-5 `0.25`, 30m `0.20`, BroadJump `0.15`, Beep `0.10`
- **Volleyball** (ess: VJ, ShoulderMob): VJ `0.35`, BroadJump `0.20`, ShoulderMob `0.20`, Lateral `0.15`, Reaction `0.10`
- **Wrestling** (ess: PushUps, Squats): PushUps `0.25`, Squats `0.25`, Plank `0.20`, BroadJump `0.15`, SitUps `0.15`
- **Boxing** (ess: MedBall, Reaction): MedBall `0.30`, Reaction `0.25`, PushUps `0.20`, Plank `0.15`, 5-10-5 `0.10`
- **Kabaddi** (ess: BroadJump, Plank): BroadJump `0.25`, Plank `0.25`, Squats `0.20`, 5-10-5 `0.15`, PushUps `0.15`
- **Kho-Kho** (ess: 30m, Lateral): 30m `0.30`, Lateral `0.25`, 5-10-5 `0.20`, BroadJump `0.15`, Reaction `0.10`
- **Athletics** (ess: 30m, BroadJump): 30m `0.25`, BroadJump `0.25`, VJ `0.20`, 1.6km `0.15`, MedBall `0.15`

### Worked Comparison (3 Sports, Same Athlete)
Suppose an athlete has utilities: `pushUps = 85`, `squats = 88`, `plank = 80`, `verticalJump = 60` (all other tests untested):
- **Wrestling:** Tested weight `0.25 + 0.25 + 0.20 = 0.70` (`C = 0.70`), essential `2/2` (`E_ratio = 1.0`).
  $U_{\text{raw}} = (0.25\cdot85 + 0.25\cdot88 + 0.20\cdot80)/0.70 = 84.64$.
  $\text{Fit} = \operatorname{round}(84.64 \times 0.94 \times 1.00) = \mathbf{80}$ (**Moderate Potential Match**).
- **Kabaddi:** Tested weight `0.25 + 0.20 + 0.15 = 0.60` (`C = 0.60`), essential `1/2` (`E_ratio = 0.5`).
  $U_{\text{raw}} = (0.25\cdot80 + 0.20\cdot88 + 0.15\cdot85)/0.60 = 83.92$.
  $\text{Fit} = \operatorname{round}(83.92 \times 0.92 \times 0.925) = \mathbf{71}$ (**Developing Candidate**).
- **Basketball:** Tested weight `0.30` (`VJ` only, `C = 0.30`), essential `1/2` (`E_ratio = 0.5`).
  $U_{\text{raw}} = 60.0$.
  $\text{Fit} = \operatorname{round}(60.0 \times 0.86 \times 0.925) = \mathbf{48}$ (**General Fitness Baseline**).
→ **Selected #1:** **Wrestling (`80`)**. *(Decision support only—not scientifically validated talent prediction.)*

---

## 13. Firebase Authentication and User Management

- **Google Sign-In Flow on Android:**
  1. `google-services.json` links package `com.anonymous.sportsai` to Firebase project `sadhaka-26`.
  2. Registered **SHA-1 / SHA-256** signing fingerprints tell Google Play Services the APK is genuine (avoiding `DEVELOPER_ERROR / Code 10`).
  3. **Web OAuth Client ID** (`EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID`) tells Google Sign-In to issue an ID token acceptable by Firebase.
  4. `GoogleSignin.signIn()` returns Google `idToken` → `GoogleAuthProvider.credential(idToken)` → `signInWithCredential(auth, credential)` creates/loads the real Firebase user with unique **Firebase UID** (e.g., `iPuMRPrEd0ZMShj6oVEl2PBMcMi1`).
- **Token Verification on Backend:** Mobile sends `Authorization: Bearer <Firebase ID Token>`. FastAPI verifies signature, issuer, audience, and expiration using **Firebase Admin SDK** (`DEV_AUTH_BYPASS=false`). Spoofed headers (`X-Dev-User-Id`) and `mock-token-*` return **`HTTP 401`**.
- **Dashboard Auth (Coach & Admin):** Logs in via `POST /api/v1/auth/login` with email + password; receives a backend-signed **HS256 JWT** (120-min expiry, `LOGIN_RATE_LIMIT_MAX_ATTEMPTS = 10` per `300s`).
- **Role Isolation:** Public self-signup always creates `role = "athlete"`. Legacy mock account `user_athlete_001` is quarantined from cloud sync and never restored on startup.

---

## 14. Database and Storage Working

| Layer | Purpose | Authoritative For |
|---|---|---|
| **Mobile SQLite** | Offline persistence, instant UI, sync queue (`client_uuid`, `videoUploadStatus`) | Offline unsynced records on that device |
| **Backend SQLite** (`backend/sports_ai.db`) | Central local/dev relational DB (`221` users, `251` sessions, `27` tests, `167` assignments, `10` feedbacks, `27` recommendations, `118` audits) | **Authoritative source** for Dashboards, RBAC, scoring & reporting |
| **PostgreSQL 16** | Staging/production target via Docker Compose | Production deployment (enforced by `config.py` validator) |
| **Cloud Firestore** | Profile sync mirror, reference catalog pull (tests/sports), deterministic session mirror | Cloud backup & reference distribution (not RBAC authority) |
| **Media Storage** (`backend/media/`) | Uploaded trial videos (`.mov`/`.mp4`/`.webm`/`.m4v`, SHA-256 deduplicated, max `250 MB`) | Persistent video playback files |

Cross-account isolation is enforced by scoping every local query by `userId` and every backend endpoint by verified `current_user.id`, role, and `coach_athlete_assignments`.

---

## 15. Complete Backend Working

FastAPI mounts 3 router groups:
- **`/api/v1/...` (Mobile & Shared):** `GET /health`, `POST /auth/login`, `GET/PATCH /auth/me`, `POST /assessments/sessions`, `GET /assessments/sessions?limit=100&offset=0`, `POST/GET /assessments/sessions/{id}/video`, `POST /recommendations/sync`.
- **`/api/coach/...` (Coach Portal):** `GET /dashboard?days=30`, `GET /athletes`, `GET /athletes/{id}`, `GET /athletes/{id}/performance`, `GET /athletes/{id}/assessments`, `GET /assessments?limit=100`, `GET /assessments/catalog`, `GET /sports`, `GET /recommendations`, `POST/GET /feedback`.
- **`/api/admin/...` (Admin Portal):** `GET /overview`, `GET /athletes`, `POST /coaches/{coach_id}/assign`, `GET /assessments`, `GET /users`, status/role updates, sports/catalog CRUD, `GET /reports/export` (authenticated CSV Blob with formula-injection protection).

Every request passes through: HTTP routing → Auth dependency (`401`/`403`) → Pydantic schema validation (`422`) → SQLAlchemy transactional query → JSON response (`200`/`201`) or structured error.

---

## 16. Assessment Submission and Synchronization

1. Assessment finishes → local SQLite row inserted with globally unique **`client_uuid`** (`syncStatus = 'pending'`, `videoUploadStatus = 'pending'`).
2. `syncPendingSessions(userId, { forceRetry: true })` checks mutex `isPushSyncing` (concurrent callers **`await activePushSyncPromise`** so they get the real result instead of a fake `'in_progress'` error).
3. Sends `POST /api/v1/assessments/sessions` with Firebase Bearer token.
4. Backend checks token → validates test alias → enforces idempotency via unique `client_session_id` (returning `200` duplicate or `201` created) → commits SQLite transaction.
5. Local row marks `syncStatus = 'synced'` + saves backend UUID `firebaseId` **immediately**.
6. `AssessmentResultsScreen` turns green (**`✓ Assessment Result Submitted`**) without waiting for heavy video bytes!
7. `syncPendingVideoUploads()` runs **asynchronously in the background** with its own mutex.
8. `pullRemoteSessions()` merges remote history on new devices **without overwriting** local `'pending'`/`'uploading'`/`'failed'` video upload states.
9. **Offline & Retry:** `400`/`415`/`422` become permanent `'failed'`; `401`/`403`/`5xx`/network stay `'pending'` with exponential backoff (`2s` up to `5 min`). Manual retry calls both `requeueFailedSessions` and `requeueFailedVideoUploads` (including `'rejected_oversized'`).

---

## 17. Complete Video Recording and Upload Working

1. **Record:** VisionCamera records `.mov` into the app's cache folder (`file:///data/user/0/com.anonymous.sportsai/cache/mrousavy*.mov`).
2. **Upload (`videoUploadSync.js`):** Derives exact MIME type from extension (`.mov → video/quicktime`, `.webm → video/webm`, `.m4v → video/x-m4v`, else `video/mp4`). Uses **`uploadMultipartWithXHR()`** (`XMLHttpRequest` backed by Android `OkHttp`), **NOT Expo SDK 57 `fetch()`**, which threw **`Error: Unsupported FormDataPart implementation`** on `{ uri, name, type }` objects.
3. **Backend Validation (`assessments.py`):** Verifies athlete ownership (`403` otherwise), allowlisted extension **and** MIME type (`415`), streaming size `≤ 250 MB` (`413`, matching Admin settings), non-empty file (`400`), and SHA-256 deduplication. Saves file in `backend/media/{session_id}_{hash8}.{ext}` and sets `video_upload_status = "uploaded"`.
4. **Playback:** Coach Dashboard fetches `/api/v1/assessments/sessions/{id}/video` using `Authorization: Bearer <JWT>`, receives **`HTTP 206 Partial Content`** range-streamed video bytes as a Blob URL, and plays it in `<video controls>`. Unauthenticated playback returns **`401`**.
5. **Known limitation:** Videos currently record into Android's `/cache/` directory before upload (Android could evict cache files under extreme storage pressure). Also, 1080p `.mov` files average ~1.5–2 MB/s (`30–84 MB` per set), which is why the `250 MB` cap matters.

---

## 18. Complete Coach Dashboard Working (`/coach/`)

- **Login & Sync:** Authenticates via `POST /api/v1/auth/login`. Fixed during live testing to set `APP_STATE.backendOnline = true` and call all sync functions (`dashboard`, `athletes`, `assessments`, `recommendations`, `feedback`, `directories`) immediately after login.
- **Assigned-Only RBAC:** Every `/api/coach/*` endpoint filters by `coach_athlete_assignments` (`is_active = 1`). Before assignment, **Yashwanth V** was hidden from `GET /api/coach/athletes` and returned **`403 Forbidden`** on `/assessments`. After Admin assigned him to **Satpal Singh Gill** (`22` active athletes), all 3 sessions and all 3 videos appeared immediately.
- **Features:** KPI Overview, My Athletes table & detail dossier (radar + progression + Assessment Sessions Log), master Assessment History (live sport filter dynamically includes `Kabaddi`), Sports Recommendations (+ endorsement persistence), Sports/Assessment Directories, Quick Feedback persistence, and `<video>` modal playback with Blob URL cleanup.
- **Minor UI bugs noticed (non-blocking):** naive UTC timestamps display without `+05:30` IST offset; `"Elite Tier"` label appears on `6–7` push-up reps; non-blocking `renderSportsDirectory` console warning on line 2153.

---

## 19. Complete Admin Dashboard Working (`/admin/`)

- **Login & Security:** Uses JWT auth, zero inline `onclick=` handlers (event delegation via `data-action`), confirmation dialogs for status changes, soft-deactivation instead of destructive cascading deletes, and authenticated CSV Blob exports with formula-injection protection (CWE-1236).
- **Features:** System Overview KPIs (`total_athletes`, `total_coaches`, `total_assessments: 251`), Athletes Overview & global search, Coach Management & paginated **Assign Athletes** pool (`POST /api/admin/coaches/{coach_id}/assign` replaces active assignments with the submitted list—so the UI/caller sends the full active list), Sports & Categories CRUD, Assessment Catalog & Benchmark management, Assessment Results (`has_video` fixed to require `video_upload_status == "uploaded"`), Recommendations view, User Role/Status management, and System Settings.
- **Impact:** Activating/deactivating tests, editing benchmarks, or reassigning coaches persists in `backend/sports_ai.db` and immediately updates Coach Dashboard and mobile sync APIs.

---

## 20. Complete End-to-End Practical Example (Verified Live!)

1. **Yashwanth V** opens SADHAKA on a physical Android phone (`f05f46ae1144`).
2. Taps **Continue with Google** → native picker → Google ID token → Firebase `signInWithCredential` → real UID `iPuMRPrEd0ZMShj6oVEl2PBMcMi1`.
3. Completes profile (`Kabaddi`, `age 21`, `male`, `158 cm`, `70 kg`) → saved in SQLite, Firestore, and `PATCH /api/v1/auth/me` (`200 OK`, `users: 220 → 221`).
4. Selects **Push-Ups**, reads protocol, starts camera (`CAMERA` permission granted).
5. MediaPipe detects 33 landmarks per frame; `transformLandmarksToUpright()` rotates raw sensor coordinates upright; EMA (`α = 0.50`) smooths angles.
6. Performs **6 valid push-ups** (Rep 1 trace: `minElbowAngle = 67°`, `minSpineAngle = 166°`, `maxSpineAngle = 180°`, `duration = 1598 ms`).
7. TCN advisory model outputs `[0.398, 0.602]` (`GOOD`, confidence `0.602`). Rules verify `ruleScore = 1.0`, zero vetoes → `confirmed_good`.
8. VisionCamera saves `mrousavy8416541006789693000.mov` (`30.1 MB`).
9. App writes SQLite row (`client_uuid = camera_1798032552024_qc6r9uny`), sends `POST /api/v1/assessments/sessions` (`201 Created`, backend UUID `b24eff3c-d523-4d32-bbce-cad38bc549a4`), mirrors to Firestore, and shows submitted immediately.
10. Background `XMLHttpRequest` uploads the `30.1 MB` `.mov` (`POST .../video → 200 OK`), stored in `backend/media/`.
11. Admin logs into `/admin/`, sees `Yashwanth V` and `6 reps`, and assigns him to **Satpal Singh Gill** (`coach_satpal`).
12. Coach logs into `/coach/`, opens **Yashwanth V** / **Assessment History**, sees **`6 reps`**, **`7 reps`**, and **`7 squats`** (`80.4 MB`), clicks **Review**, and streams the actual video via **HTTP `206 Partial Content`**.

---

## 21. Security, Accuracy and Limitations

- **Strengths:** Real Firebase Admin SDK verification (`DEV_AUTH_BYPASS=false`), HS256 JWTs for dashboards, rate-limited logins (`10/300s`), backend-enforced RBAC & ownership (`401`/`403`), zero query-string tokens, strict profile allowlist, CSP/XSS-safe DOM escaping + zero inline `onclick=`, CSV formula-injection neutralization, SHA-256 video deduplication & extension/MIME allowlist, fail-closed production validators in `config.py`.
- **Honest Limitations:**
  - Local testing uses HTTP on Wi-Fi LAN (`network_security_config.xml` restricts cleartext strictly to local dev IPs); production **must** use HTTPS.
  - Android release APK currently uses the development debug keystore; Play Store release requires a dedicated production keystore.
  - **Camera accuracy** depends on lighting, framing, side-angle visibility, clothing, occlusion, and 30 FPS timing resolution.
  - **Broad jump polynomial** requires real-world physical tape calibration.
  - **TCN** is trained on upstream MM-Fit RTMPose data with rule pseudo-labels (not expert-graded MediaPipe data) and remains **advisory-only**.
  - **MAUT** recommendations are decision-support heuristics, not scientifically validated talent predictions.
  - **Government KYC** is a non-functional prototype until an authorized UIDAI/DigiLocker gateway is integrated.
  - **Demo videos** and **PDF export** are not implemented (text share sheet is used instead).

---

## 22. Testing and Current Project Readiness

| Verification Type | Scope & Result |
|---|---|
| **Backend `pytest`** | **114 passed, 0 failed** (isolated test mode, incl. auth, RBAC, migrations, test aliases, video APIs, recommendations) |
| **Mobile Node.js Suites (21+ scripts)** | `testTcnPipeline` **22/22**, `runBroadJumpTests` **6/6**, `pushupEngine` **7/7**, `squatEngine` **12/12**, `testPlankHoldTracker` **6/6**, `verifyParity` **6/6**, `testSessionSyncContract` **10/10**, `testProfileSync` **5/5**, `testLandmarkRotation` **3/3**, `testFirebaseAuth` **PASS** |
| **Security & Dashboard JWT (`verify_security_and_dashboards.py`)** | **9/9 PASS** |
| **Live Browser (Playwright)** | Verified Coach login, Assessment History (`Kabaddi` filter), Athlete Dossier, and video `Review` buttons |
| **Physical Android Device (`f05f46ae1144`)** | **PASS:** Native Google Sign-In, Profile Sync, **Push-Ups (6 & 7 reps)**, **Squats (7 reps)**, all 3 `.mov` uploads (**28.7 MB, 37.6 MB, 80.4 MB**), HTTP `206` streaming, Admin & Coach visibility |
| **Still Pending Physical / External Verification** | **Plank**, **Vertical Jump**, **Broad Jump** on physical phone; 2-device sync test; offline-then-reconnect test; live Docker + PostgreSQL 16 test; real production keystore & HTTPS staging deploy |

*Do not claim 100% completion—academic/local full-stack demo is **READY**, while production staging awaits the pending external checks above.*

---

## 23. Important Viva Questions and Answers

1. **Why React Native instead of native Android (Kotlin)?** One JS codebase supports Android today and iOS later while still bridging to native high-speed camera, MediaPipe, SQLite, and Google Sign-In modules.
2. **Why FastAPI instead of Django or Flask?** Async performance, automatic OpenAPI docs, Pydantic request/response validation, clean dependency injection for auth/RBAC, and native compatibility with Python AI/data tooling.
3. **Why MediaPipe on device instead of server-side pose estimation?** On-device inference eliminates video-upload latency during live exercise, works completely offline, keeps raw camera frames private, and needs no cloud GPU cost.
4. **Why TCN instead of LSTM?** TCN processes the 30-frame window in parallel with dilated causal convolutions (`1, 2, 4, 8`), avoids recurrent gradient bottlenecks, gives a predictable receptive field, and exports cleanly to pure-JS JSON weights.
5. **Why keep FSM if TCN already exists?** TCN classifies *movement quality* over a 30-frame window—it does not reliably segment start/bottom/lockout boundaries or prevent double-counting. FSM handles exact phase transitions, hysteresis, timing gates, and rep counting.
6. **Is your TCN making the final pass/fail decision?** No. Controlled sensitivity testing proved `TCN_AFFECTS_VERDICT = false`. Currently TCN is an **advisory/diagnostic signal** while deterministic biomechanical rules retain veto authority until a labelled MediaPipe validation dataset is available.
7. **What real bug did physical testing catch in the camera pipeline?** MediaPipe ran in sensor portrait mode while Android's camera emitted `landscape-left` (`-90°`). Only the skeleton overlay was rotated—raw landmarks were sideways! Fixing this with `transformLandmarksToUpright()` immediately restored live push-up and squat detection.
8. **How are repetitions prevented from double-counting?** Combination of EMA smoothing, hysteresis (separate descent vs. lockout thresholds), minimum rep duration (`300–500 ms`), minimum ROM, and full return-to-lockout validation.
9. **How is vertical jump height measured without a force plate?** Flight-time physics: $h = g t^2 / 8$ with $g = 9.81\,\text{m/s}^2$, plus Sayers peak power estimation in Watts. Limitations include 30 FPS quantization error and mid-air knee tuck.
10. **How is the "APP Index" calculated?** Clarify immediately: the codebase has **no** separate `APP Index`—it uses **`readinessScore`**, the rounded mean of personal-best domain scores (`Speed`, `Power`, `Strength & Endurance`, `Mobility`), requiring at least 2 domains and 2 tests.
11. **Why MAUT for sports recommendations instead of ML?** We lack a large longitudinal dataset of athletes' career outcomes. MAUT is transparent, explainable, deterministic, auditable by coaches, and handles incomplete test batteries via completeness and essential-test multipliers.
12. **Why SQLite, PostgreSQL, and Firestore together?** Mobile SQLite enables offline-first storage on the phone; backend SQLite serves local dev while PostgreSQL 16 handles concurrent staging/production; Firestore mirrors profiles and distributes sports/test reference catalogs.
13. **How does offline sync avoid duplicates?** Every assessment receives a unique `client_uuid` on device before upload. FastAPI enforces idempotency on `client_session_id`, returning `200 OK` (duplicate) instead of inserting a second row.
14. **How did you fix video uploads failing on Expo SDK 57?** Global `fetch()` in Expo SDK 57 / RN 0.86 threw `Unsupported FormDataPart implementation` for `{ uri, name, type }` files. Replacing it with `XMLHttpRequest` (`OkHttp` multipart) fixed live uploads; raising `MAX_VIDEO_SIZE_BYTES` from `50 MB` to `250 MB` fixed HTTP `413` on long squat `.mov` recordings.
15. **How is user data protected from unauthorized coaches?** Backend enforces RBAC on every `/api/coach/*` route via `coach_athlete_assignments` (`is_active = 1`). Unassigned coaches receive `HTTP 403 Forbidden`, even for video streaming.
16. **How do Coach and Admin logins differ from Athlete login?** Athletes use Firebase Auth (Email/Password or native Google Sign-In) verified by Firebase Admin SDK. Coaches and Admins log in via FastAPI `/api/v1/auth/login` and receive backend-signed HS256 JWTs.
17. **What are your honest top 3 limitations?** (1) TCN is advisory-only with upstream RTMPose/pseudo-label domain shift; (2) Government KYC and exercise demo videos are not connected/bundled yet; (3) Monocular 2D phone cameras have lighting, angle, occlusion, and 30 FPS accuracy limits (broad jump needs physical tape calibration).
18. **What future improvements would you prioritize?** Collect expert-labeled MediaPipe validation data to calibrate hybrid TCN+rule weights; move recorded videos out of `/cache/` with on-device H.264 compression; implement automated CV turn-line detection for shuttle runs; integrate authorized DigiLocker/UIDAI KYC; deploy PostgreSQL 16 behind HTTPS with a production signing keystore.
