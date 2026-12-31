# SADHAKA — National Admin Dashboard (`admin/`)

Web-based administration portal served by FastAPI at **`http://localhost:8000/admin/`**.

---

## Features
- **Platform Overview:** KPIs for athletes, coaches, assessments, and Chart.js analytics visualizations.
- **Athlete & Coach Management:** Search, filter, create accounts, update details, and activate/deactivate/suspend accounts (immediately revoking backend sessions).
- **Coach-Athlete Assignments:** Manage active supervision mappings governing Coach Dashboard access.
- **Sports & Assessment Catalog:** Create, edit, and soft-toggle sports disciplines, test definitions, and validated benchmarks.
- **Verification Audits & Security Logs:** Review assessment verification decisions and inspect redacted `security_audit_logs` (`/api/admin/security/audit-logs`).
- **Server-Side PDF & CSV Exports:** Branded ReportLab PDFs for Registrations, Assessments, and MAUT Recommendations, plus formula-injection-safe CSV exports.

---

## Files

| File | Purpose |
| :--- | :--- |
| `index.html` | Admin Portal layout, modals, and views |
| `app.js` | Authenticated API integration, tables, charts, PDF downloads, and server-side logout |
| `tailwind-config.js` | Externalized Tailwind config (keeps CSP `script-src` free of `'unsafe-inline'`) |
| `styles.css` | Shared dashboard styling |
| `logo.png` / `favicon.png` | Branding assets |

---

## Access & Security
- Every `/api/admin/*` call requires a signed HS256 JWT belonging to an active `admin` user (`401`/`403` otherwise).
- Sign-out calls **`POST /api/v1/auth/logout`** to revoke the token's `jti` server-side before clearing `sessionStorage`.
- Served under strict HTTP security headers (`Content-Security-Policy`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`).
- Do **not** deploy with default/demo passwords; rotate credentials and host over HTTPS via `deploy/`.
