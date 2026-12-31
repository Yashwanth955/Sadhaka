# SADHAKA — Windows Deployment & External Dependency Setup Guide

**OS:** Windows 10/11 (PowerShell 5.1)  
**Note:** No secrets, real credentials, or private keys are stored in this guide.

---

## 1. Docker Desktop & PostgreSQL 16 Verification

`docker` CLI is not currently installed on this host.

1. Download and install **Docker Desktop for Windows** from https://www.docker.com/products/docker-desktop/ (enable WSL 2 backend during setup) and reboot.
2. Verify installation:
   ```powershell
   docker --version
   docker compose version
   ```
3. Prepare environment secrets in `c:\project\Sports AI\backend\.env` (never commit `.env`):
   ```powershell
   Copy-Item "c:\project\Sports AI\backend\.env.example" "c:\project\Sports AI\backend\.env"
   # Generate a CSPRNG AUTH_SECRET_KEY (>= 32 chars):
   python -c "import secrets; print(secrets.token_urlsafe(48))"
   ```
   Set `POSTGRES_PASSWORD`, `AUTH_SECRET_KEY`, `CORS_ORIGINS`, and `FIREBASE_SERVICE_ACCOUNT_HOST_PATH` in `backend\.env`.
4. Build and start stack:
   ```powershell
   Set-Location "c:\project\Sports AI\backend"
   docker compose up -d --build
   docker compose ps
   docker compose logs api --tail 50
   ```
5. Verify PostgreSQL Alembic migration & persistence across container recreation:
   ```powershell
   docker compose exec api alembic current
   docker compose exec api alembic upgrade head
   # Confirm health:
   Invoke-WebRequest http://127.0.0.1:8000/api/v1/health -UseBasicParsing
   # Test container recreation WITHOUT deleting volumes (DO NOT pass -v):
   docker compose up -d --force-recreate api
   ```

---

## 2. Firebase Admin SDK Credential Configuration

1. Open **Firebase Console → Project Settings → Service accounts** for your project (`sadhaka-26`).
2. Click **Generate new private key** and save the JSON **outside** the git repository (e.g., `C:\secrets\sadhaka-firebase-admin.json`).
3. Restrict file permissions so only your user can read it.
4. Configure in `backend\.env`:
   - **Local venv:** `FIREBASE_CREDENTIALS_PATH=C:\secrets\sadhaka-firebase-admin.json`
   - **Docker Compose:** `FIREBASE_SERVICE_ACCOUNT_HOST_PATH=C:\secrets\sadhaka-firebase-admin.json` (mounted read-only at `/app/secrets/firebase-admin.json`).
5. Never commit service-account JSON files to Git.

---

## 3. Android Device / Emulator Connection & Build

1. Install **Android Studio** (Android SDK Platform-Tools + Emulator) and ensure `adb` is on `PATH`.
2. Connect an Android phone (USB Debugging ON) or start an emulator:
   ```powershell
   adb devices
   ```
3. Set backend URL in `c:\project\Sports AI\sports-ai\.env`:
   - **Emulator:** `EXPO_PUBLIC_BACKEND_API_URL=http://10.0.2.2:8000/api/v1`
   - **Physical Phone (same Wi-Fi):** `EXPO_PUBLIC_BACKEND_API_URL=http://<YOUR-PC-LAN-IP>:8000/api/v1`
   - **Production / Staging:** Use `https://` only.
4. Start backend and install release/dev build:
   ```powershell
   # Terminal 1 (Backend):
   Set-Location "c:\project\Sports AI\backend"
   .\.venv\Scripts\uvicorn.exe src.main:app --host 0.0.0.0 --port 8000

   # Terminal 2 (Mobile):
   Set-Location "c:\project\Sports AI\sports-ai"
   npm run android:release
   ```

---

## 4. Database Consolidation Procedure (Run Only After Approval)

1. Stop all running `uvicorn` processes.
2. Confirm backups exist (created during this audit in scratch storage, or make fresh timestamped copies):
   ```powershell
   Copy-Item "c:\project\Sports AI\backend\sports_ai.db" "c:\project\Sports AI\backend\sports_ai.db.pre_reconcile.bak"
   Copy-Item "c:\project\Sports AI\sports_ai.db" "c:\project\Sports AI\sports_ai.db.root.bak"
   ```
3. Use the validated reconciliation script (which merges unique records from root into backend copy, backfills 49 `NULL` `client_session_id`s, and upgrades Alembic to `006_sync_full_schema (head)`), then map the 30 legacy `test_id` alias rows (e.g. `pushUps` → `pushups`) to valid `test_definitions.id` values before swapping in.
4. Never delete original `.bak` files until production smoke tests succeed.
