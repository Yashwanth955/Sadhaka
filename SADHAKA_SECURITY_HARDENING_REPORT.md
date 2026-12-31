# SADHAKA — Admin & Coach Security Hardening Report

**Date:** 2026-12-24  
**Scope:** Admin Dashboard, Coach Dashboard, FastAPI Authentication/Authorization, Database Migration `007_security_hardening`, Security Regression Tests, and Production HTTPS Deployment Templates.  
**Preserved:** All genuine athlete data (`Yashwanth V`, `SAD-ATH-0001`), `293` users, `3,506` assessment sessions, `5` uploaded `.mov` videos, Firebase/Google athlete authentication, AI models, and existing dashboard UI design.

---

## 1. Original Security Findings Addressed

| # | Finding | Original Risk | Status |
|---|---|---|---|
| 1 | `DEV_AUTH_BYPASS` defaulted to `True` in `config.py` | Missing `.env` in dev silently enabled bypass headers/mock tokens | **FIXED** (defaults to `False`) |
| 2 | PBKDF2 work factor below current OWASP guidance (210k / legacy 100k) | Faster offline brute-force if DB leaked | **FIXED** (`600,000` + auto-rehash on login) |
| 3 | No server-side JWT revocation / logout / `token_version` | Copied JWT remained valid up to 120 min after logout, password/role change | **FIXED** (`jti` denylist + `token_version`) |
| 4 | Missing HTTP security headers & inline `tailwind-config` script | No `CSP`, `X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`, or `HSTS` | **FIXED** (externalized config + strict `script-src` CSP) |
| 5 | In-memory, per-`(ip, identifier)`-only login rate limiter | Lost on restart, not worker-safe, bypassed by password spraying | **FIXED** (DB-backed 3-bucket limiter) |
| 6 | No structured security audit log table or admin viewer | Hard to detect brute-force, replays, RBAC blocks, or admin changes | **FIXED** (`security_audit_logs` + `/api/admin/security/audit-logs`) |
| 7 | `/docs`, `/redoc`, `/openapi.json` always exposed | API surface enumeration in production | **FIXED** (disabled in staging/production) |
| 8 | Missing production HTTPS reverse-proxy configuration | Plaintext HTTP risk on public hosting | **TEMPLATES READY** (Nginx + Caddy; live TLS pending deployment) |
| 9 | `sessionStorage` JWT storage in dashboards | Token readable by JS if XSS occurs | **DOCUMENTED** (safe cookie migration plan below) |
| 10 | No MFA/2FA for privileged accounts | Password-only login for admins/coaches | **DESIGNED** (future TOTP rollout plan below) |

---

## 2. Implemented Security Improvements

1. **Secure Default Configuration ([config.py](file:///c:/project/Sports%20AI/backend/src/config.py)):**
   - `DEV_AUTH_BYPASS` and `ENABLE_DEMO_SEEDING` now default to `False`; `ENABLE_DOCS_IN_PROD` defaults to `False`.
   - Staging/production validator fails closed if SQLite is used, `DEV_AUTH_BYPASS=True`, `ENABLE_DEMO_SEEDING=True`, `AUTH_SECRET_KEY` is missing or `< 32` chars, `CORS_ORIGINS` or `TRUSTED_HOSTS` contains `"*"`, or `PBKDF2_ITERATIONS < 310_000`.
   - Live automated pytest isolation moved explicitly into [conftest.py](file:///c:/project/Sports%20AI/backend/tests/conftest.py) and [test_recommendations.py](file:///c:/project/Sports%20AI/backend/tests/test_recommendations.py) (also isolating `firebase_app = None` so mock tokens never leak into Firebase).
2. **Password Security ([security.py](file:///c:/project/Sports%20AI/backend/src/auth/security.py), [auth.py](file:///c:/project/Sports%20AI/backend/src/api/v1/auth.py)):**
   - Upgraded default PBKDF2-HMAC-SHA256 work factor to **600,000 iterations** (measured live login time: **488 ms** on dev machine).
   - Backward-compatible verification retained for legacy `<salt>$<hash>` (100k) and `pbkdf2$210000$...` hashes; **automatic transparent upgrade** occurs on successful login.
   - Verified on live DB: `admin_director` and `coach_satpal` transparently upgraded from legacy 100k to `pbkdf2$600000$...` (40 demo coaches remain `pbkdf2$210000$` until their next login).
   - Added `validate_password_strength()` (rejects `< 10` chars, weak passwords, low diversity, and known demo passwords `DemoAdmin@2026` / `DemoCoach@2026`) enforced on `POST /api/v1/auth/change-password`.
3. **JWT Revocation & Session Versioning ([dependencies.py](file:///c:/project/Sports%20AI/backend/src/auth/dependencies.py), [auth.py](file:///c:/project/Sports%20AI/backend/src/api/v1/auth.py)):**
   - JWTs now include `jti` (16-byte random hex) and `tv` (`token_version`).
   - Added `POST /api/v1/auth/logout` (revokes current `jti` in `revoked_tokens` + cleans expired records).
   - Added `POST /api/v1/auth/logout-all` (increments `token_version` to kill all sessions).
   - Added `POST /api/v1/auth/change-password` (verifies current password, enforces strength, rehashes at 600k, bumps `token_version`, revokes current `jti`).
   - Admin suspension/deactivation and role changes in [admin_dashboard_service.py](file:///c:/project/Sports%20AI/backend/src/services/admin_dashboard_service.py) now automatically increment `token_version`.
   - Firebase athlete ID tokens remain completely unaffected by backend JWT revocation tables.
   - Updated [admin/app.js](file:///c:/project/Sports%20AI/admin/app.js) and [coach/app.js](file:///c:/project/Sports%20AI/coach/app.js) logout handlers to call `POST /api/v1/auth/logout` server-side before clearing `sessionStorage`.
4. **Persistent DB-Backed Rate Limiting ([rate_limit.py](file:///c:/project/Sports%20AI/backend/src/auth/rate_limit.py)):**
   - Replaces in-memory dict with persistent `login_rate_limits` table enforcing 3 temporary sliding-window buckets: per-`(IP, account)` (10 / 300s), per-account (15 / 300s), and per-IP (30 / 300s anti-password-spray), returning HTTP `429` with `Retry-After`.
   - Never permanently locks any account; successful login clears per-account and per-`(IP, account)` counters.
   - `get_client_ip()` honors `X-Forwarded-For` **only** when the direct TCP peer is in `TRUSTED_PROXIES`.
5. **HTTP Security Headers & Static File Protection ([main.py](file:///c:/project/Sports%20AI/backend/src/main.py)):**
   - Externalized inline `tailwind-config` script to [admin/tailwind-config.js](file:///c:/project/Sports%20AI/admin/tailwind-config.js) and [coach/tailwind-config.js](file:///c:/project/Sports%20AI/coach/tailwind-config.js) (cache-busted `app.js?v=20261224s`).
   - Added `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy: camera=(), microphone=(), geolocation=()`, `Cache-Control: no-store` on `/api/`, `Strict-Transport-Security` when `ENABLE_HSTS=True` or staging/production, and a dashboard `Content-Security-Policy` with **no `'unsafe-inline'` in `script-src`**.
   - `TrustedHostMiddleware` enabled in staging/production; `/docs`, `/redoc`, and `/openapi.json` disabled when `is_production_like`.
   - Blocked static access to dotfiles, `stitch_designs`, and `.py`, `.db`, `.sqlite`, `.bak`, `.env`, `.pem`, `.key`, `.log`, `.sh` files.
6. **Security Audit Logging ([audit.py](file:///c:/project/Sports%20AI/backend/src/auth/audit.py), [admin_dashboard.py](file:///c:/project/Sports%20AI/backend/src/api/v1/admin_dashboard.py)):**
   - Persists non-sensitive security events (`login_success`, `login_failure`, `login_blocked_disabled`, `login_rate_limited`, `logout`, `logout_all`, `password_changed`, `jwt_revoked_replay_attempt`, `jwt_stale_token_version_rejected`, `rbac_forbidden`, `admin_*_status_changed`, `admin_user_role_changed`, `admin_coach_assignment_updated`).
   - Automatically redacts keys containing `password`, `token`, `secret`, `authorization`, `credential`, `private_key`, `api_key`, or `cookie`.
   - Admin-only viewer added at `GET /api/admin/security/audit-logs`.
7. **Production HTTPS Templates (Deployment Support Only — Not Yet Deployed):**
   - [deploy/nginx/sadhaka.conf](file:///c:/project/Sports%20AI/deploy/nginx/sadhaka.conf) (TLS 1.2/1.3, HTTP→HTTPS redirect, HSTS, login `limit_req`, 260 MB video upload limit, proxy headers)
   - [deploy/caddy/Caddyfile](file:///c:/project/Sports%20AI/deploy/caddy/Caddyfile) (Automatic HTTPS, security headers, dotfile blocking, 260 MB body limit)

---

## 3. Database Migration & Backup

- **Pre-migration backup (SQLite Online Backup API):**  
  `c:\project\Sports AI\backend\backups\sports_ai_pre_security_hardening_20261224_070036.db.bak` (`7,544,832` bytes)
- **Migration added:** [007_security_hardening.py](file:///c:/project/Sports%20AI/backend/alembic/versions/007_security_hardening.py) (idempotent, SQLite + PostgreSQL compatible)
  - Added columns: `users.token_version` (`INTEGER DEFAULT 0 NOT NULL`), `users.password_changed_at` (`DATETIME NULL`)
  - Added tables: `revoked_tokens`, `security_audit_logs`, `login_rate_limits`
- **Validated on isolated copy & applied to live `backend/sports_ai.db`:**
  - `alembic_version`: `007_security_hardening` (head)
  - `PRAGMA integrity_check`: `ok`
  - `PRAGMA foreign_key_check`: `[]` (0 violations)
  - Preserved counts: **`293` users**, **`3,506` assessment_sessions**

---

## 4. Modified & Created Source Files

- Created: `backend/src/models/security.py`, `backend/src/auth/audit.py`, `backend/src/auth/rate_limit.py`, `backend/alembic/versions/007_security_hardening.py`, `backend/tests/test_security_hardening.py`, `admin/tailwind-config.js`, `coach/tailwind-config.js`, `deploy/nginx/sadhaka.conf`, `deploy/caddy/Caddyfile`
- Modified: `backend/src/config.py`, `backend/src/auth/security.py`, `backend/src/auth/dependencies.py`, `backend/src/api/v1/auth.py`, `backend/src/api/v1/admin_dashboard.py`, `backend/src/services/admin_dashboard_service.py`, `backend/src/models/user.py`, `backend/src/models/__init__.py`, `backend/src/database.py`, `backend/src/main.py`, `backend/tests/conftest.py`, `backend/tests/test_recommendations.py`, `admin/index.html`, `admin/app.js`, `coach/index.html`, `coach/app.js`

---

## 5. Verification & Regression Test Results

| Verification | Result |
|---|---|
| Backend pytest suite (incl. 13 new security tests in `test_security_hardening.py`) | **127 / 127 PASSED** |
| Mobile session sync contract (`node scripts/testSessionSyncContract.mjs`) | **10 / 10 PASSED** |
| Live backend security checks (`X-Dev-User-Id` & `mock-token-*` → `401`, logout replay → `401`, PDF RBAC → `200`, audit logs → `200`, `Cache-Control: no-store`, `nosniff`, `DENY`, CSP) | **PASS** |
| Live PBKDF2 auto-rehash (`admin_director` & `coach_satpal` legacy 100k → 600k) | **PASS** (~488–597 ms/login) |
| Playwright browser test — Admin Dashboard (`/admin/`) | **PASS** (`251` athletes, `41` coaches, `1650` assessments, 4 charts, **0 CSP errors**, logout revokes JWT) |
| Playwright browser test — Coach Dashboard (`/coach/`) | **PASS** (`7` assigned athletes, 7 charts, roster PDF `200`, **0 CSP errors**, logout revokes JWT; note unrelated `favicon.ico` 404) |

---

## 6. Deferred / Production-Only Design Items

1. **HttpOnly Cookie + CSRF Migration (Documented, Not Switched On):**  
   Switching live dashboards from `sessionStorage` Bearer JWTs to `HttpOnly; Secure; SameSite=Strict` cookies is deferred to avoid breaking the current local HTTP/demo build (where `Secure` cookies require HTTPS) and mobile Bearer auth. Recommended production implementation: dual-accept header (mobile) or cookie (web), emit `sadhaka_csrf` cookie + require matching `X-CSRF-Token` header on state-changing cookie-auth requests, and validate in staging over HTTPS before removing `sessionStorage`.
2. **MFA / TOTP for Privileged Accounts (Design Ready, Not Forced):**  
   Add nullable `totp_secret_encrypted`, `mfa_enabled` (`bool`), and `mfa_recovery_codes` (PBKDF2-hashed single-use codes) table; require two-step login (`POST /auth/login` → short-lived `mfa_pending` token → `POST /auth/mfa/verify`) with enrollment QR, confirmation code, and offline recovery procedure before forcing MFA on admins/coaches.
3. **Remaining Live Production Requirements:**
   - Replace demo passwords (`DemoAdmin@2026`, `DemoCoach@2026`) before any internet-facing deployment.
   - Provision PostgreSQL, set `ENVIRONMENT=production`, `ENABLE_HSTS=true`, explicit `CORS_ORIGINS` & `TRUSTED_HOSTS`, and a rotated CSPRNG `AUTH_SECRET_KEY`.
   - Deploy behind Nginx or Caddy using real TLS certificates and bind Uvicorn to `127.0.0.1:8000` only.
   - Replace Tailwind Play CDN with a compiled CSS bundle so `style-src` can also drop `'unsafe-inline'`.
   - Encrypt off-site DB/media backups and keep `backend/media/` private (served only through authenticated FastAPI endpoints).

---

## 7. Startup & Production Deployment Commands

**Local Development (preserves Android LAN access):**
```powershell
cd "c:\project\Sports AI\backend"
.\.venv\Scripts\python.exe -m alembic upgrade head
.\.venv\Scripts\python.exe -m uvicorn src.main:app --host 0.0.0.0 --port 8000
```

**Production (behind Nginx/Caddy TLS proxy):**
```bash
# Bind strictly to loopback so port 8000 is unreachable from the public internet
uvicorn src.main:app --host 127.0.0.1 --port 8000 --workers 2
```

**Rollback (if needed):**
Stop Uvicorn and restore `backend/backups/sports_ai_pre_security_hardening_20261224_070036.db.bak` to `backend/sports_ai.db`.

---

## 8. Updated Security Status

SADHAKA's Admin and Coach authentication is **substantially hardened for local, LAN, and controlled pilot/demo operation**, with verified PBKDF2-600k hashing, `jti` + `token_version` revocation, persistent DB-backed anti-spray rate limiting, strict CSP and HTTP security headers, fail-closed production config validation, full RBAC enforcement, and audit logging. It should **not** be declared fully production-ready until deployed over live HTTPS with PostgreSQL, rotated credentials, compiled Tailwind CSS, and HttpOnly cookies/MFA verified in staging.
