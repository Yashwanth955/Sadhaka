# SADHAKA — Coach Dashboard (`coach/`)

Web portal for coaches and scouts to monitor their **assigned athletes**, served by FastAPI at **`http://localhost:8000/coach/`**.

---

## Features
- **Assigned Roster & Overview:** View KPIs, readiness trends, and performance breakdowns strictly scoped to athletes actively assigned to the logged-in coach.
- **Assessment History & Video Review:** Browse synced athlete assessments, filter by sport/test, and play back uploaded assessment videos via authenticated streaming.
- **Quick Feedback & Endorsements:** Submit and review structured coaching feedback persisted in the backend database.
- **Sports Recommendations:** Inspect deterministic MAUT sport-suitability rankings for assigned athletes.
- **Server-Side PDF Reports:** Export branded **Assigned Athletes Roster PDF** (`/api/coach/athletes/roster.pdf`) and individual **Athlete Performance Dossier PDFs** (`/api/coach/athletes/{id}/report.pdf`).

---

## Files

| File | Purpose |
| :--- | :--- |
| `index.html` | Coach Portal layout, views, and feedback/endorsement modals |
| `app.js` | Authenticated API client, charts, video preview, PDF downloads, and server-side logout |
| `tailwind-config.js` | Externalized Tailwind config (keeps CSP `script-src` free of `'unsafe-inline'`) |
| `styles.css` | Shared dashboard styling |
| `logo.png` / `favicon.png` | Branding assets |

---

## Access & Authorization
- Requires an active `coach` or `admin` account (`POST /api/v1/auth/login`).
- Coaches attempting to view an unassigned athlete's profile, history, video, or PDF dossier receive **`403 Forbidden`**.
- Sign-out calls **`POST /api/v1/auth/logout`** to revoke the session server-side before clearing `sessionStorage`.
- Served with strict HTTP security headers (`CSP`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`).
