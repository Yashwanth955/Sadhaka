# START SADHAKA — Verified Windows Startup & Acceptance Launch Guide

**Verified Environment (2026-12-23):**
- Node.js: `v22.19.0` | npm: `10.9.3`
- Backend Python venv: `c:\project\Sports AI\backend\.venv\Scripts\python.exe` (`Python 3.13.15`)
- ADB: `C:\Users\yashwanth\AppData\Local\Android\Sdk\platform-tools\adb.exe` *(no devices currently attached)*
- Host Wi-Fi IPv4: `192.168.1.2`
- Docker CLI: **NOT installed** on this host
- `backend/.env`: **configured** (CSPRNG `AUTH_SECRET_KEY`, `DEV_AUTH_BYPASS=false`, `ENABLE_DEMO_SEEDING=false`; `FIREBASE_CREDENTIALS_PATH` commented out until service-account JSON is supplied)
- `sports-ai/.env`: **configured** (8 Firebase client keys + `EXPO_PUBLIC_BACKEND_API_URL=http://192.168.1.2:8000/api/v1`)
- Live `backend/sports_ai.db`: **ACTIVATED** from validated `reconciled_sports_ai_v2.db` (`220` users, `247` sessions, `27` test defs [`26` active + `1` inactive historical `pullUp`], `5` video refs, `0` FK violations, `integrity_check=ok`, `alembic=006_sync_full_schema`)

---

## 1. Start the FastAPI Backend (Port `8000`)

```powershell
Set-Location "c:\project\Sports AI\backend"
# Optional first time: copy .env.example to .env and configure AUTH_SECRET_KEY / CORS_ORIGINS
# Copy-Item ".env.example" ".env"

.\.venv\Scripts\uvicorn.exe src.main:app --reload --host 0.0.0.0 --port 8000
```

Verify running:
- Health check: `http://127.0.0.1:8000/api/v1/health`
- Interactive OpenAPI Docs: `http://127.0.0.1:8000/docs`
- API root status: `http://127.0.0.1:8000/`

*(Uses `backend/sports_ai.db` by default per `backend/src/config.py:21`.)*

---

## 2. Configure Backend API URL for Mobile (`sports-ai/.env`)

Per `sports-ai/src/config/apiConfig.js`, set `EXPO_PUBLIC_BACKEND_API_URL` in `c:\project\Sports AI\sports-ai\.env`:

- **Physical Android phone on same Wi-Fi (current host IP `192.168.1.2`):**
  ```env
  EXPO_PUBLIC_BACKEND_API_URL=http://192.168.1.2:8000/api/v1
  ```
- **Android Emulator:**
  ```env
  EXPO_PUBLIC_BACKEND_API_URL=http://10.0.2.2:8000/api/v1
  ```
- **Production / Staging:** Use `https://` only.

*(Default without this variable is `http://10.0.2.2:8000/api/v1` on Android and `http://localhost:8000/api/v1` on iOS/web.)*

---

## 3. Connect an Android Phone via ADB

1. Enable **Developer Options → USB Debugging** on the Android phone and plug in via USB.
2. Confirm connection:
   ```powershell
   adb devices
   ```
3. Optional USB port reverse (lets phone reach `localhost:8000` over USB without Wi-Fi firewall rules):
   ```powershell
   adb reverse tcp:8000 tcp:8000
   ```
   *(If using `adb reverse`, set `EXPO_PUBLIC_BACKEND_API_URL=http://127.0.0.1:8000/api/v1`.)*

---

## 4. Start the Expo Mobile Application

```powershell
Set-Location "c:\project\Sports AI\sports-ai"
npm start
```

Verified scripts from `sports-ai/package.json`:
- Dev client bundler: `npm start` (`expo start --dev-client`)
- Run Android debug build: `npm run android` (`expo run:android`)
- Build & install Android release build (required after native plugin changes like `expo-splash-screen`): `npm run android:release` (`expo run:android --variant release`)
- Build release APK only: `npm run build:apk` (`cd android && gradlew assembleRelease`)
- Web preview (no native camera): `npm run web` (`expo start --web`)

---

## 5. Open Coach Dashboard

With backend running on port `8000`:
- URL: `http://localhost:8000/coach/`
- Sign in via the **Coach Login overlay** (`POST /api/v1/auth/login`) using a provisioned coach or admin account.
- *(Dev-only demo seed accounts exist only if you explicitly seed a dev database with `ENABLE_DEMO_SEEDING=true`.)*

---

## 6. Open Admin Dashboard

With backend running on port `8000`:
- URL: `http://localhost:8000/admin/`
- Sign in via the **Admin Login overlay** (`POST /api/v1/auth/login`) using an administrator account.

---

## 7. Configure Firebase Authentication

- **Mobile client (`sports-ai/.env`):** Already populated with `EXPO_PUBLIC_FIREBASE_*` keys (`apiKey`, `authDomain`, `projectId`, `storageBucket`, `messagingSenderId`, `appId`, `measurementId`, `databaseURL`). Never commit `.env`.
- **Backend Firebase Admin SDK (`backend/.env`):**
  1. Download your service account JSON from Firebase Console (`sadhaka-26` → Project Settings → Service accounts).
  2. Save **outside** the repo (e.g., `C:\secrets\sadhaka-firebase-admin.json`).
  3. Set in `backend/.env`:
     ```env
     FIREBASE_CREDENTIALS_PATH=C:\secrets\sadhaka-firebase-admin.json
     ```
  4. When using Docker Compose, set `FIREBASE_SERVICE_ACCOUNT_HOST_PATH=C:\secrets\sadhaka-firebase-admin.json`.

---

## 8. Run Database Migrations (Alembic)

**Always back up before migrating a live database!**

```powershell
Set-Location "c:\project\Sports AI\backend"
.\.venv\Scripts\alembic.exe current
.\.venv\Scripts\alembic.exe upgrade head
```

Expected head revision: **`006_sync_full_schema (head)`**.

---

## 9. Start Docker & PostgreSQL 16 (Once Docker Desktop Is Installed)

```powershell
docker --version
docker compose version
Set-Location "c:\project\Sports AI\backend"
# Ensure backend\.env defines POSTGRES_PASSWORD, AUTH_SECRET_KEY (>=32 chars), CORS_ORIGINS, FIREBASE_SERVICE_ACCOUNT_HOST_PATH
docker compose up -d --build
docker compose ps
docker compose exec api alembic current
```

To test container recreation **without** deleting persistent DB/media volumes:
```powershell
docker compose up -d --force-recreate api
```
*(Do NOT pass `-v` unless intentionally wiping volumes.)*

---

## 10. Run All Regression Tests

```powershell
# Backend (113 tests, isolated in-memory SQLite + tmp_path MEDIA_DIR; pass DEV_AUTH_BYPASS=true since backend/.env sets false)
Set-Location "c:\project\Sports AI\backend"
$env:DEV_AUTH_BYPASS="true"; .\.venv\Scripts\pytest.exe -q

# Mobile Profile Sync Contract
Set-Location "c:\project\Sports AI\sports-ai"
node scripts/testProfileSync.mjs

# Mobile TCN Pipeline (22 tests)
node scripts/testTcnPipeline.mjs

# Mobile Broad Jump Engine (6 tests)
node scripts/runBroadJumpTests.mjs

# Mobile Squat, Push-up, Plank, Parity
node src/services/squatEngine.test.js
node src/services/pushupEngine.test.js
node src/services/pushupAndPlankVerification.test.js
node scripts/testPlankHoldTracker.mjs
node scripts/verifyParity.mjs
```
*(Also verified in this workspace: `scripts/testVideoUploadSync.mjs` and `scripts/testMultiDeviceSyncIntegration.mjs` against isolated ephemeral uvicorn instances.)*

---

## 11. Database Replacement & Rollback Commands (WAIT FOR EXPLICIT APPROVAL)

Live backend database (`backend/sports_ai.db`) **has been replaced** with `reconciled_sports_ai_v2.db` (SHA-256 verified, `0` FK violations, `integrity_check=ok`, `alembic=006_sync_full_schema`). Rollback backups are preserved at:
- `c:\project\Sports AI\backend\sports_ai.db.pre_swap.bak`
- `C:\Users\yashwanth\.gemini\antigravity\brain\3528e456-a430-4496-8259-7a9b8c88500e\scratch\backups\backend_sports_ai_20261223_130708.db.bak`
- `C:\Users\yashwanth\.gemini\antigravity\brain\3528e456-a430-4496-8259-7a9b8c88500e\scratch\backups\root_sports_ai_20261223_130708.db.bak`

```powershell
# ROLLBACK (stop uvicorn first, only if ever needed):
Copy-Item "c:\project\Sports AI\backend\sports_ai.db.pre_swap.bak" "c:\project\Sports AI\backend\sports_ai.db" -Force
```
