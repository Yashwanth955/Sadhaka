# SADHAKA — Google Sign-Up / Sign-In & Mock Fallback Fix Report

**Date:** 2026-12-23  
**Package Name:** `com.anonymous.sportsai`  
**Firebase Project ID:** `sadhaka-26`

---

## 1. Exact Root Causes

1. **Web-only `signInWithPopup` called on Android/iOS (`AuthContext.js:409`):**
   - `loginWithGoogle()` used Firebase Web SDK's `signInWithPopup(auth, provider)`, which relies on browser popup APIs (`window.open` / `auth/operation-not-supported-in-this-environment`) and **cannot open a Google account picker on native Android release builds**.
2. **Missing Native Google Sign-In SDK & Firebase Android Config:**
   - `@react-native-google-signin/google-signin`, `expo-auth-session`, and `expo-web-browser` are **not installed** in `sports-ai/package.json`.
   - `google-services.json` is **not present** anywhere in `sports-ai/` or `sports-ai/android/`.
   - `com.google.gms.google-services` Gradle plugin is **not configured** in `android/build.gradle` or `android/app/build.gradle`.
3. **Why `user_athlete_001` (`Aarav Sharma`) persisted after reinstall:**
   - `AuthContext.js` restored a stale `@sadhaka_user_session` entry holding `user_athlete_001` from AsyncStorage (preserved across `adb install -r`).
   - `useNetworkSync.js`, `sessionSync.js`, and `profileSync.js` only excluded `guest:*` and `'athlete-current'`, **not** `'user_athlete_001'`, causing `pullRemoteSessions` to hit FastAPI without a Firebase token (`HTTP 401`).

*(Note: No ADB runtime error was logged during our check because no Google tap occurred inside the current logcat buffer; the source-code root cause is 100% deterministic — `signInWithPopup` never runs on native React Native.)*

---

## 2. Actual Release APK Signing Certificate Fingerprints

Verified directly from [app-release.apk](file:///c:/project/Sports%20AI/sports-ai/android/app/build/outputs/apk/release/app-release.apk) via `apksigner verify --print-certs` AND `keytool -list -v` on `android/app/debug.keystore` (**both match identically**, because `android/app/build.gradle` line 115 signs `release` with `signingConfigs.debug`):

| Field | Value |
| :--- | :--- |
| **Android Package Name** | `com.anonymous.sportsai` |
| **Keystore Used by Release Build** | `android/app/debug.keystore` (`alias: androiddebugkey`) |
| **SHA-1 Fingerprint** | `5E:8F:16:06:2E:A3:CD:2C:4A:0D:54:78:76:BA:A6:F3:8C:AB:F6:25` |
| **SHA-256 Fingerprint** | `FA:C6:17:45:DC:09:03:78:6F:B9:ED:E6:2A:96:2B:39:9F:73:48:F0:BB:6F:89:9B:83:32:66:75:91:03:3B:9C` |

*(For Play Store production later, generate a dedicated upload keystore and register **its** SHA-1 / SHA-256 as well.)*

---

## 3. Required Firebase Console Changes (To Enable Native Google Sign-In on Android)

1. Open **Firebase Console** → project **`sadhaka-26`** → **Authentication → Sign-in method** → enable **Google** (and confirm **Email/Password** is enabled).
2. Go to **Project Settings → General → Your apps → Add app → Android**:
   - Package name: **`com.anonymous.sportsai`**
   - SHA-1 certificate fingerprint: **`5E:8F:16:06:2E:A3:CD:2C:4A:0D:54:78:76:BA:A6:F3:8C:AB:F6:25`**
   - SHA-256 certificate fingerprint: **`FA:C6:17:45:DC:09:03:78:6F:B9:ED:E6:2A:96:2B:39:9F:73:48:F0:BB:6F:89:9B:83:32:66:75:91:03:3B:9C`**
3. Download **`google-services.json`** and place it at:
   `c:\project\Sports AI\sports-ai\android\app\google-services.json` (and copy to `sports-ai/google-services.json` if using `expo prebuild`).
4. In **Firebase Console → Authentication → Sign-in method → Google → Web SDK configuration**, copy the **Web client ID** (`*.apps.googleusercontent.com`) and add it to `sports-ai/.env` as:
   ```env
   EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID=<your-web-client-id>.apps.googleusercontent.com
   ```
5. Reply **"google-services ready"** — I will then install `@react-native-google-signin/google-signin`, add the Google Services Gradle plugin, wire native `GoogleSignin.signIn()` → `GoogleAuthProvider.credential(idToken)` → `signInWithCredential(auth, cred)`, rebuild the APK, and test live on your phone.

---

## 4. Modified Source Files & Implemented Fixes

- [sports-ai/src/contexts/AuthContext.js](file:///c:/project/Sports%20AI/sports-ai/src/contexts/AuthContext.js):
  - Clears legacy mock `user_athlete_001` (`MOCK_USER_ID`) / `'athlete-current'` from `@sadhaka_user_session` on startup so the app lands on the real Login screen (local SQLite records remain untouched & preserved).
  - Fails fast on native Android/iOS inside `loginWithGoogle()` with clear, honest guidance instead of silently calling web-only `signInWithPopup` or falling back to a mock account.
  - Added `formatFirebaseAuthError()` mapping Firebase error codes (`invalid-credential`, `email-already-in-use`, `weak-password`, `account-exists-with-different-credential`, `popup-closed-by-user`, `network-request-failed`, `google-native-not-configured`) to clear user-facing messages.
  - Preserves web `signInWithPopup` on `Platform.OS === 'web'`.
- [sports-ai/src/hooks/useNetworkSync.js](file:///c:/project/Sports%20AI/sports-ai/src/hooks/useNetworkSync.js) — skips cloud sync for `user_athlete_001` (prevents `HTTP 401` spam from mock seed data).
- [sports-ai/src/services/sessionSync.js](file:///c:/project/Sports%20AI/sports-ai/src/services/sessionSync.js) — quarantines `user_athlete_001` across push, recommendations, and pull sync.
- [sports-ai/src/services/profileSync.js](file:///c:/project/Sports%20AI/sports-ai/src/services/profileSync.js) — skips backend profile sync for `user_athlete_001`.

---

## 5. Test Results & Current Status

- `testFirebaseAuth.mjs`: **PASS**
- `testSessionSyncContract.mjs`: **PASS**
- `testProfileSync.mjs`: **PASS**
- **Native Google Sign-Up / Sign-In on Android:** **BLOCKED** pending Firebase Console `google-services.json` + SHA-1/SHA-256 registration + Web Client ID + installing `@react-native-google-signin/google-signin` + rebuild.
- **Email/Password Sign-Up & Sign-In:** **READY TO USE IMMEDIATELY** against live Firebase project `sadhaka-26` (no Google OAuth config required!).
- **Rebuild Note:** Rebuild & install (`gradlew assembleRelease` + `adb install -r`) so the mock-session cleanup and clear Google error message land on the phone (existing SQLite data preserved).
