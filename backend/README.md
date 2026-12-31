# SADHAKA — FastAPI Backend (`backend/`)

REST API powering athlete synchronization, Firebase token verification, hardened Coach/Admin authentication & RBAC, private video upload & streaming, rule-based MAUT sports recommendations, and branded server-side PDF reports.

---

## Tech Stack
- **Framework:** FastAPI + Uvicorn (Python 3.13)
- **Database & Migrations:** SQLAlchemy 2 + Alembic (`001` → `007_security_hardening`), SQLite (local dev) / PostgreSQL (production)
- **Auth & Security:** PBKDF2-HMAC-SHA256 (**600,000 iterations** + auto-rehash), HS256 JWT with `jti` revocation & `token_version`, DB-backed rate limiting, Firebase Admin SDK, security audit logs, CSP/HSTS headers
- **Reports & Media:** ReportLab (server-side PDFs), authenticated `HTTP 206` video streaming (up to 250 MB)

---

## Folder Structure

```text
backend/
├── alembic/            # Database migrations (head: 007_security_hardening)
├── scripts/            # DB inspection, smoke tests, and demo seeders
├── src/
│   ├── api/v1/         # REST routers: auth, assessments, recommendations, coach, admin
│   ├── auth/           # security.py, dependencies.py, rate_limit.py, audit.py
│   ├── ml/             # Planned outcome ML pipeline (currently untrained: datasetSize=0)
│   ├── models/         # SQLAlchemy ORM models
│   ├── schemas/        # Pydantic request/response schemas
│   ├── services/       # Admin, Coach, MAUT recommendations, ReportLab PDF generator
│   ├── config.py       # Pydantic settings (secure defaults & prod fail-closed checks)
│   ├── database.py     # Engine, SQLite FK enforcement, session lifecycle
│   └── main.py         # FastAPI app, CSP/security headers, static mounts
├── tests/              # Isolated pytest suite (127 tests incl. security regressions)
├── Dockerfile
├── docker-compose.yml
└── requirements.txt
```

---

## Key API Surfaces

| Prefix | Auth Requirement | Purpose |
| :--- | :--- | :--- |
| `/api/v1/health` | Public | Health & database connectivity check |
| `/api/v1/reference/*` | Public | Assessment catalog & norms |
| `/api/v1/auth/*` | Public / Bearer | `login`, `logout`, `logout-all`, `change-password`, `me` |
| `/api/v1/assessments/*` | Bearer (Athlete/Coach/Admin) | Session sync, history, multipart video upload & streaming |
| `/api/v1/recommendations/*` | Bearer (Owner/Coach/Admin) | Deterministic MAUT sports recommendation evaluation |
| `/api/coach/*` | `coach` or `admin` | Assigned roster, feedback, endorsements, PDF roster/dossier |
| `/api/admin/*` | `admin` only | Platform CRUD, assignments, verification, audit logs, PDF/CSV reports |

---

## Setup & Startup (Windows PowerShell)

```powershell
cd backend
Copy-Item .env.example .env

# Install packages with uv into .venv
uv pip install --python ".\.venv\Scripts\python.exe" -r requirements.txt

# Run migrations (expected head: 007_security_hardening)
.\.venv\Scripts\alembic.exe upgrade head

# Start server (LAN + localhost)
.\.venv\Scripts\python.exe -m uvicorn src.main:app --host 0.0.0.0 --port 8000
```

- Health: `http://127.0.0.1:8000/api/v1/health`
- Swagger Docs (dev only): `http://127.0.0.1:8000/docs`
- Dashboards served automatically at `/admin/` and `/coach/`.

> **Secrets Warning:** Never commit `.env`, Firebase service-account JSONs, `*.db` databases, `backups/`, or `media/` videos.

---

## Security Highlights
- `DEV_AUTH_BYPASS` and `ENABLE_DEMO_SEEDING` default to **`False`** even when `.env` is missing.
- Production/staging refuses to start with SQLite, wildcard `CORS_ORIGINS` or `TRUSTED_HOSTS`, weak/missing `AUTH_SECRET_KEY`, or `PBKDF2_ITERATIONS < 310000`.
- Suspending a user, changing their role, changing their password, or calling `/logout-all` immediately invalidates existing backend JWTs via `token_version`.
- `/docs`, `/redoc`, and `/openapi.json` are automatically disabled in staging/production.

---

## Testing

```powershell
.\.venv\Scripts\pytest.exe -q
```

All **127 tests** run against an isolated in-memory SQLite database and temporary media directory (never touching live data or Firebase).
