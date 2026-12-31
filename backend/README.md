# Sports AI — Backend Service (Phase 1)

FastAPI & SQLite backend service for the Sports AI Talent Assessment platform.

## Features
- **Health Check & Database Probe**: `GET /api/v1/health`
- **Official SAI Reference Catalog**: `GET /api/v1/reference/tests` (26 assessment test definitions auto-seeded from `testDefinitionsData.json`)
- **Safe, Idempotent Session Ingestion**: `POST /api/v1/assessments/sessions` (preserves `client_session_id`, prevents duplicates on offline queue retry, isolates raw measurements, enforces user identity)
- **Session History**: `GET /api/v1/assessments/sessions`
- **Security & Dev Bypass**: Firebase Admin token verification with safe `DEV_AUTH_BYPASS` mode for local offline development.

---

## Quickstart (Windows PowerShell)

### 1. Environment & Dependencies
```powershell
cd "c:\project\Sports AI\backend"
# Virtual environment already initialized at .\venv
.\venv\Scripts\activate
```

### 2. Run Database Initialization & Server
```powershell
uvicorn src.main:app --reload --port 8000
```
Interactive API documentation: **http://localhost:8000/docs**

---

## Running Automated Tests

```powershell
cd "c:\project\Sports AI\backend"
.\venv\Scripts\pytest -v
```
All 19 test suites test health endpoints, database schema/seeding, idempotent ingestion, validation, and security ownership isolation.
