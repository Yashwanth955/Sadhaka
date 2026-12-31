# SADHAKA — Athlete Mobile App (`sports-ai/`)

Cross-platform **React Native (`0.86`) / Expo SDK `57`** mobile application for athletes to complete AI-assisted sports talent assessments, store results offline in SQLite, upload trial videos, and view fitness insights and sports recommendations.

---

## Tech Stack
- **UI & Navigation:** React Native 0.86, Expo SDK 57, React Navigation 7, Reanimated 4
- **Camera & Pose:** `react-native-vision-camera` v4, `react-native-mediapipe-posedetection` (`pose_landmarker_lite.task`)
- **On-Device Analysis:** Biomechanical FSM engines + Pure JS advisory TCN runner (`models/json/tcn_weights.json`)
- **Auth:** Firebase Authentication + native `@react-native-google-signin/google-signin`
- **Offline Storage & Sync:** `expo-sqlite`, `AsyncStorage`, `NetInfo`, `XMLHttpRequest` multipart video upload

---

## Folder Structure

```text
sports-ai/
├── assets/models/      # MediaPipe pose_landmarker_lite.task (bundled in APK)
├── models/json/        # On-device TCN weights & normalization stats
├── scripts/            # Sync, TCN, broad-jump, plank, and parity test suites
└── src/
    ├── assessment/     # FSM tracker, geometry, postureEvaluator, tcnPureJsRunner
    ├── components/     # Shared UI components & video preview
    ├── config/         # apiConfig.js & firebase.js
    ├── contexts/       # AuthContext (native Google Sign-In & Firebase session)
    ├── controllers/    # Assessment orchestration
    ├── data/           # Assessment catalog & sports definitions
    ├── hooks/          # useNetworkSync & tracking hooks
    ├── models/         # SQLite models (DatabaseModel, SessionModel, RecommendationModel)
    ├── pose/           # Frame conversion & orientation correction
    ├── screens/        # Home, Camera, Results, History, Progress, Profile, Auth
    ├── services/       # Exercise engines, sessionSync, profileSync, videoUploadSync
    └── utils/          # SAI norm evaluators & helpers
```

---

## Environment Setup

Create `sports-ai/.env` (never commit `.env`):

```env
# Choose the URL matching how your phone reaches the backend:
#   Physical phone on same Wi-Fi: http://<PC_LAN_IP>:8000/api/v1
#   USB cable (adb reverse tcp:8000 tcp:8000): http://127.0.0.1:8000/api/v1
#   Android Emulator: http://10.0.2.2:8000/api/v1
EXPO_PUBLIC_BACKEND_API_URL=http://10.0.2.2:8000/api/v1

# Firebase web client keys for your project
EXPO_PUBLIC_FIREBASE_API_KEY=...
EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN=...
EXPO_PUBLIC_FIREBASE_PROJECT_ID=...
EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET=...
EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID=...
EXPO_PUBLIC_FIREBASE_APP_ID=...
```

Place your Firebase Android config at `sports-ai/android/app/google-services.json` (git-ignored).

---

## Run Commands

```powershell
npm install            # Install dependencies
npm start              # Start Expo dev-client bundler
npm run android        # Build & install debug app on Android
npm run build:apk      # Build standalone release APK (android/gradlew assembleRelease)
npm run android:release # Build & install release variant
```

*(A release APK runs standalone without Expo/Metro running, and saves assessments offline even when the backend is stopped.)*

---

## Verification Tests

```powershell
node scripts/testSessionSyncContract.mjs   # Offline queue, mutex, idempotency (10/10)
node scripts/testTcnPipeline.mjs           # TCN + FSM pipeline tests
node scripts/runBroadJumpTests.mjs         # Standing broad jump tests
node scripts/verifyParity.mjs              # JS vs Python recommendation parity
```

---

## Runtime AI Note
- **MediaPipe BlazePose** runs live on-device for 33-landmark pose estimation.
- **`tcnPureJsRunner.js`** runs real neural forward passes on `pushups`, `situps`, and `lunges` strictly as an **advisory signal** — deterministic biomechanical rules retain 100% authority over final verdicts.
- `squats`, `jumping_jacks`, `plank`, `verticalJump`, `standingLongJump`, and `runningGait` use dedicated deterministic FSM/physics engines.
