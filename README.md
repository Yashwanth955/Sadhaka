<div align="center">

# SADHAKA — AI-Powered Sports Talent Assessment Platform

**Democratizing grassroots sports talent assessment through on-device computer vision, biomechanical analysis, offline-first mobile sync, and role-based Coach & Admin portals.**

[![React Native](https://img.shields.io/badge/React_Native-0.86-61DAFB?logo=react&logoColor=white)](https://reactnative.dev/)
[![Expo](https://img.shields.io/badge/Expo_SDK-57-000020?logo=expo&logoColor=white)](https://expo.dev/)
[![FastAPI](https://img.shields.io/badge/FastAPI-Python_3.13-009688?logo=fastapi&logoColor=white)](https://fastapi.tiangolo.com/)
[![MediaPipe](https://img.shields.io/badge/MediaPipe-BlazePose-4285F4?logo=google&logoColor=white)](https://developers.google.com/mediapipe)
[![SQLite / PostgreSQL](https://img.shields.io/badge/Database-SQLite_%7C_PostgreSQL-336791?logo=postgresql&logoColor=white)](https://www.postgresql.org/)
[![Firebase](https://img.shields.io/badge/Auth-Firebase_%2B_Google_OAuth-FFCA28?logo=firebase&logoColor=black)](https://firebase.google.com/)

</div>

---

## Overview

**SADHAKA** enables athletes (ages 12–25) to perform standardized fitness assessments using just a smartphone camera, even with intermittent internet connectivity. Assessments are analyzed locally on the device using **MediaPipe BlazePose**, exercise-specific **biomechanical Finite State Machines (FSMs)**, and **advisory TCN temporal models**, stored offline in SQLite, and synchronized securely to a **FastAPI** backend serving dedicated **Coach** and **Admin** web dashboards.

### Platform Modules

| Module | Directory | Responsibility |
| :--- | :--- | :--- |
| **Athlete Mobile App** | `sports-ai/` | React Native / Expo app with Google Sign-In, live VisionCamera + MediaPipe pose tracking, offline SQLite storage, video capture/upload, performance insights, and sports recommendations. |
| **Backend API** | `backend/` | FastAPI REST service, SQLAlchemy ORM, Alembic migrations, Firebase Admin token verification, hardened PBKDF2/JWT auth, media streaming (`HTTP 206`), MAUT recommendation engine, and server-side PDF report generation. |
| **Coach Dashboard** | `coach/` | Web portal for assigned athlete monitoring, assessment history, video review, quick feedback, endorsements, sports recommendations, and PDF roster/dossier exports. |
| **Admin Dashboard** | `admin/` | National admin portal for athlete/coach management, coach-athlete assignments, sports & benchmark catalog management, verification audits, security audit logs, and PDF/CSV reports. |
| **Production Proxy Configs** | `deploy/` | TLS-ready Nginx and Caddy reverse-proxy templates with HTTP-to-HTTPS redirect, HSTS, rate limiting, and 260 MB video upload support. |

---

## System Architecture

```mermaid
flowchart LR
    subgraph Mobile["Athlete Mobile App (sports-ai/)"]
        CAM["VisionCamera + MediaPipe<br/>(pose_landmarker_lite.task)"]
        ENG["Exercise Engines<br/>(FSM + Biomechanics + Advisory TCN)"]
        SQLITE["Local SQLite<br/>(Offline-First Queue)"]
        AUTH_M["Firebase Auth +<br/>Native Google Sign-In"]
    end

    subgraph Backend["FastAPI Backend (backend/)"]
        API["REST API (/api/v1, /api/coach, /api/admin)"]
        SEC["Hardened Auth & RBAC<br/>(PBKDF2-600k, HS256 JWT, Revocation)"]
        DB[("SQLite (Dev) /<br/>PostgreSQL (Prod)")]
        MEDIA["Private Media Store<br/>(Authenticated Streaming)"]
        PDF["ReportLab PDF Engine"]
    end

    subgraph Portals["Web Dashboards"]
        COACH["Coach Portal (/coach/)"]
        ADMIN["Admin Portal (/admin/)"]
    end

    CAM --> ENG --> SQLITE
    AUTH_M --> API
    SQLITE -->|"Idempotent Sync +<br/>XHR Multipart Video"| API
    API --> SEC --> DB
    API --> MEDIA
    API --> PDF
    COACH --> API
    ADMIN --> API
```

---

## Key Features

### Athlete Mobile Application
- **Native Google Sign-In & Firebase Auth** with email/password login, session persistence, and secure account isolation.
- **26 Active Sports Assessments** spanning strength, core endurance, agility, speed, flexibility, and explosive power (with live camera guidance & manual fallback where appropriate).
- **Offline-First Persistence & Sync:** Assessments are saved locally in SQLite and synced idempotently using unique `client_session_id` values once connectivity returns, with automatic retry handling.
- **Multipart Video Recording & Upload:** Streams `.mov`/`.mp4`/`.webm` assessment clips (up to 250 MB) via `XMLHttpRequest` with extension/MIME validation.
- **Rule-Based Sports Recommendations:** Deterministic multi-domain scoring engine (11 sports, `rulesVersion: v1.0.0`) with strict JS/Python parity and non-probabilistic screening disclaimers.

### Coach & Admin Web Dashboards
- **Strict Role-Based Access Control:** Every admin route requires `admin` role; coach routes enforce active `CoachAthleteAssignment` ownership (`403` for unassigned athletes).
- **Server-Side PDF Reports (`ReportLab`):** Branded, paginated Athlete Performance Dossiers, Coach Assigned Rosters, and Admin Registrations / Assessments / Recommendations PDFs (plus CSV exports with formula-injection protection).
- **Video Review:** Authenticated playback of athlete assessment videos directly in both dashboards.
- **Interactive Analytics:** Chart.js visualizations styled with Tailwind CSS, running under a strict Content Security Policy.

### Security Architecture
- **Secure-by-default config:** `DEV_AUTH_BYPASS` and `ENABLE_DEMO_SEEDING` default to `False`; staging/production fails closed without PostgreSQL, strong `AUTH_SECRET_KEY` (≥ 32 chars), and explicit `CORS_ORIGINS` / `TRUSTED_HOSTS`.
- **OWASP Password Hashing:** PBKDF2-HMAC-SHA256 at **600,000 iterations** with unique per-user salts, constant-time verification, automatic transparent rehash upgrade on login, and password-strength enforcement blocking weak/known demo passwords.
- **Server-Side JWT Revocation:** HS256 JWTs carry `jti` (revoked in `revoked_tokens` on logout) and `tv` (`token_version`, bumped on password change, logout-all, role change, and account suspension).
- **Persistent DB-Backed Rate Limiting:** Sliding-window `login_rate_limits` buckets (per-`(IP, account)`, per-account, and per-IP anti-password-spray) with trusted-proxy `X-Forwarded-For` handling.
- **HTTP Security Headers & Audit Trail:** `CSP` (no `'unsafe-inline'` in `script-src`), `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`, `Cache-Control: no-store` on `/api/`, optional `HSTS`, hidden `/docs` in production, and redacted `security_audit_logs`.

---

## AI & Assessment Engine Breakdown

| Assessment | Live Pose (BlazePose) | TCN Inference (`tcnPureJsRunner.js`) | Active Decision Authority |
| :--- | :---: | :---: | :--- |
| **Push-ups** (`pushups`) | Yes | Yes *(advisory)* | `PushupEngine` FSM + biomechanical angle rules |
| **Sit-ups** (`situps`) | Yes | Yes *(advisory)* | `FsmRepetitionTracker` + torso flexion rules |
| **Lunges** (`lunges`) | Yes | Yes *(advisory)* | `FsmRepetitionTracker` + lead knee depth rules |
| **Squats** (`squats`) | Yes | Bypassed at runtime | `SquatEngine` FSM + knee/torso rules |
| **Jumping Jacks** (`jumping_jacks`) | Yes | Bypassed at runtime | `JumpingJackEngine` FSM |
| **Plank** (`plank`) | Yes | No | Spine alignment angle + active hold timer |
| **Vertical Jump** (`verticalJump`) | Yes | No | `VerticalJumpEngine` (flight-time physics) |
| **Standing Long Jump** (`standingLongJump`) | Yes | No | `StandingBroadJumpEngine` |
| **Sprints / Running Gait** | Yes | No | `RunningGaitEngine` |
| **Shuttle / Flexibility / Throws / Endurance** | Manual / Timer | No | Manual entry + SAI norm lookup |

> **Transparency Note:** On-device TCN weights (`sports-ai/models/json/tcn_weights.json`, trained on MM-Fit pseudo-labels) execute real neural forward passes on `pushups`, `situps`, and `lunges`, **but deterministic biomechanical rules retain 100% authority over final correct/incorrect verdicts**. The backend outcome ML directory (`backend/src/ml/`) is intentionally untrained (`datasetSize: 0`) until ≥ 200 genuine coach-verified athlete outcomes are collected.

---

## Quick Start (Windows PowerShell)

### 1. Backend Setup (FastAPI — Port `8000`)

```powershell
cd backend
Copy-Item .env.example .env   # Configure AUTH_SECRET_KEY, FIREBASE_CREDENTIALS_PATH, etc.

# Install dependencies (using uv)
uv pip install --python ".\.venv\Scripts\python.exe" -r requirements.txt

# Apply database migrations (head: 007_security_hardening)
.\.venv\Scripts\alembic.exe upgrade head

# Start server (accessible on LAN + localhost)
.\.venv\Scripts\python.exe -m uvicorn src.main:app --host 0.0.0.0 --port 8000
```

- **Health Check:** `http://127.0.0.1:8000/api/v1/health`
- **Admin Dashboard:** `http://localhost:8000/admin/`
- **Coach Dashboard:** `http://localhost:8000/coach/`
- **API Docs (dev only):** `http://127.0.0.1:8000/docs`

### 2. Mobile App Setup (`sports-ai/`)

```powershell
cd sports-ai
npm install
```

Configure `sports-ai/.env` with your Firebase client keys and backend URL:
- Physical Android phone (same Wi-Fi): `EXPO_PUBLIC_BACKEND_API_URL=http://<YOUR_PC_LAN_IP>:8000/api/v1`
- USB debugging with `adb reverse tcp:8000 tcp:8000`: `EXPO_PUBLIC_BACKEND_API_URL=http://127.0.0.1:8000/api/v1`
- Android Emulator: `EXPO_PUBLIC_BACKEND_API_URL=http://10.0.2.2:8000/api/v1`

Place your Firebase Android config at `sports-ai/android/app/google-services.json`, then run:

```powershell
npm start             # Expo dev client
npm run android       # Debug build & install
npm run build:apk     # Standalone release APK
```

### 3. Production Deployment (HTTPS)

1. Provision **PostgreSQL** and configure `backend/.env` with `ENVIRONMENT=production`, `DATABASE_URL=postgresql://...`, a CSPRNG `AUTH_SECRET_KEY` (≥ 32 chars), `ENABLE_HSTS=true`, `DEV_AUTH_BYPASS=false`, `ENABLE_DEMO_SEEDING=false`, explicit `CORS_ORIGINS`, and explicit `TRUSTED_HOSTS`.
2. Bind Uvicorn strictly to loopback:
   ```bash
   uvicorn src.main:app --host 127.0.0.1 --port 8000 --workers 2
   ```
3. Terminate TLS in front of port `8000` using [deploy/nginx/sadhaka.conf](deploy/nginx/sadhaka.conf) or [deploy/caddy/Caddyfile](deploy/caddy/Caddyfile).

---

## Verification & Tests

```powershell
# Backend test suite (127 tests — isolated in-memory SQLite + temp media)
cd backend
.\.venv\Scripts\pytest.exe -q

# Mobile contract & engine tests
cd ..\sports-ai
node scripts/testSessionSyncContract.mjs
node scripts/testTcnPipeline.mjs
node scripts/runBroadJumpTests.mjs
node scripts/verifyParity.mjs
```

| Suite | Status |
| :--- | :---: |
| Backend `pytest` (incl. 13 security hardening regression tests) | **127 / 127 Passed** |
| Mobile session sync contract | **10 / 10 Passed** |
| Dashboard browser checks (Admin & Coach + PDF + logout revocation + CSP) | **Verified** |

---

## Repository Structure

```text
.
├── sports-ai/          # React Native / Expo athlete mobile application
│   ├── assets/models/  # MediaPipe pose_landmarker_lite.task
│   ├── models/json/    # On-device TCN weights & normalization stats
│   ├── scripts/        # Verification & parity test scripts
│   └── src/            # Screens, pose pipeline, engines, SQLite, sync
├── backend/            # FastAPI backend API & services
│   ├── alembic/        # Schema migrations (001 → 007_security_hardening)
│   ├── scripts/        # DB utilities & demo seeding scripts
│   ├── src/            # Auth, RBAC, models, API routes, PDF & MAUT engines
│   └── tests/          # Isolated pytest regression & security suites
├── admin/              # National Admin web dashboard
├── coach/              # Coach web dashboard
├── deploy/             # Nginx & Caddy production HTTPS proxy configs
└── README.md
```

---

## Current Limitations & Production Roadmap
- Replace local demo accounts/passwords before any public deployment.
- Deploy behind live HTTPS with PostgreSQL before switching dashboards from `sessionStorage` JWTs to `HttpOnly; Secure; SameSite=Strict` cookies + CSRF protection.
- Compile Tailwind CSS locally to drop `'unsafe-inline'` from `style-src`.
- Add optional TOTP MFA for privileged Coach/Admin accounts once recovery flows are verified.
- Recommendation scores and TCN outputs are screening decision-support indicators — not certified national selections or clinical diagnoses.

---

<div align="center">
Built with care for accessible grassroots sports talent assessment.
</div>
