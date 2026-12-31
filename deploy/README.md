# SADHAKA — Production HTTPS Deployment Configs (`deploy/`)

Ready-to-use reverse-proxy templates for terminating **TLS / HTTPS** in front of the FastAPI backend in staging or production.

> **Important:** These files are **deployment templates** — replace `sadhaka.example.org` with your real domain and provision valid TLS certificates before going live. Keep local development running on HTTP/LAN so physical Android devices on Wi-Fi continue working seamlessly.

---

## Included Templates

| File | Proxy | Highlights |
| :--- | :--- | :--- |
| [`nginx/sadhaka.conf`](nginx/sadhaka.conf) | Nginx | TLS 1.2/1.3, HTTP → HTTPS redirect, HSTS, login `limit_req` (10 req/min/IP), 260 MB upload limit, dotfile block, forwarded IP/proto headers |
| [`caddy/Caddyfile`](caddy/Caddyfile) | Caddy | Automatic Let's Encrypt HTTPS, HSTS & security headers, 260 MB upload limit, hidden/internal file blocking, reverse proxy headers |

---

## Deployment Checklist

1. **Bind FastAPI to loopback only** so port `8000` is never reachable directly from the public internet:
   ```bash
   uvicorn src.main:app --host 127.0.0.1 --port 8000 --workers 2
   ```
2. **Set production env vars in `backend/.env`:**
   - `ENVIRONMENT=production`
   - `DATABASE_URL=postgresql://user:pass@host:5432/sadhaka`
   - `AUTH_SECRET_KEY=<64-char CSPRNG secret>`
   - `DEV_AUTH_BYPASS=false`
   - `ENABLE_DEMO_SEEDING=false`
   - `ENABLE_HSTS=true`
   - `CORS_ORIGINS=["https://your-domain.example"]`
   - `TRUSTED_HOSTS=["your-domain.example"]`
   - `TRUSTED_PROXIES=["127.0.0.1", "::1"]`
3. **Rotate demo passwords** and verify `https://your-domain.example/api/v1/health` returns `200 OK` with `HSTS` and `CSP` headers.
4. **Confirm `/docs`, `/redoc`, and `/openapi.json` return `404`** in production.
