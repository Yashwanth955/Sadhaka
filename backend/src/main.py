import logging
from contextlib import asynccontextmanager
from pathlib import Path
from fastapi import FastAPI, Request, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.trustedhost import TrustedHostMiddleware
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles

from src.api.v1 import api_v1_router
from src.config import settings
from src.database import init_db

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)
logger = logging.getLogger("sports_ai_backend")

_BLOCKED_STATIC_EXTENSIONS = (".py", ".db", ".sqlite", ".bak", ".env", ".pem", ".key", ".log", ".sh")

_DASHBOARD_CSP = (
    "default-src 'self'; "
    "script-src 'self' https://cdn.tailwindcss.com https://cdn.jsdelivr.net; "
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; "
    "font-src 'self' https://fonts.gstatic.com data:; "
    "img-src 'self' data: blob:; "
    "media-src 'self' blob:; "
    "connect-src 'self' https://cdn.jsdelivr.net; "
    "frame-ancestors 'none'; "
    "base-uri 'self'; "
    "form-action 'self'; "
    "object-src 'none'"
)


@asynccontextmanager
async def lifespan(app: FastAPI):
    """
    Application startup and shutdown lifecycle management.
    Initializes database tables and seeds reference catalogs on startup.
    """
    logger.info("Initializing Sports AI Backend (Environment: %s)...", settings.ENVIRONMENT)
    try:
        init_db()
        logger.info("Database initialized successfully.")
    except Exception as e:
        logger.error("Failed to initialize database: %s", e)
    yield
    logger.info("Sports AI Backend shutting down.")


app = FastAPI(
    title=settings.PROJECT_NAME,
    version=settings.VERSION,
    description="Backend persistence, scoring validation, and assessment API for the Sports AI Talent Assessment platform.",
    lifespan=lifespan,
    docs_url="/docs" if settings.docs_enabled else None,
    redoc_url="/redoc" if settings.docs_enabled else None,
    openapi_url="/openapi.json" if settings.docs_enabled else None,
)

# Strict Host header validation in staging/production
if settings.is_production_like:
    app.add_middleware(TrustedHostMiddleware, allowed_hosts=settings.TRUSTED_HOSTS)

# CORS configuration for mobile and web clients
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type", "Accept", "X-Requested-With", "X-CSRF-Token"],
)


@app.middleware("http")
async def security_headers_and_static_guard(request: Request, call_next):
    path_lower = request.url.path.lower()
    # Block public access to internal design exports, scripts, backups, or secrets
    if (
        path_lower.startswith("/coach/stitch_designs")
        or path_lower.startswith("/admin/stitch_designs")
        or "/." in path_lower
        or path_lower.endswith(_BLOCKED_STATIC_EXTENSIONS)
    ):
        return JSONResponse(status_code=status.HTTP_404_NOT_FOUND, content={"detail": "Not found"})

    response = await call_next(request)

    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    response.headers.setdefault("X-Frame-Options", "DENY")
    response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
    response.headers.setdefault("Permissions-Policy", "camera=(), microphone=(), geolocation=()")

    # Apply dashboard CSP on HTML/static dashboard paths; keep API responses safe too
    if path_lower.startswith("/admin") or path_lower.startswith("/coach"):
        response.headers.setdefault("Content-Security-Policy", _DASHBOARD_CSP)
    elif path_lower.startswith("/api/"):
        response.headers.setdefault("Cache-Control", "no-store")
        response.headers.setdefault("Pragma", "no-cache")

    if settings.ENABLE_HSTS or settings.is_production_like:
        response.headers.setdefault("Strict-Transport-Security", "max-age=31536000; includeSubDomains")

    return response


# Mount API v1 router
app.include_router(api_v1_router, prefix=settings.API_V1_STR)

# Mount Coach Dashboard Backend API
from src.api.v1.coach_dashboard import router as coach_dashboard_router
app.include_router(coach_dashboard_router, prefix="/api/coach")

# Mount Admin Dashboard Backend API
from src.api.v1.admin_dashboard import router as admin_dashboard_router
app.include_router(admin_dashboard_router, prefix="/api/admin")

# Mount Modern Coach Dashboard web app
coach_dir = Path(__file__).resolve().parent.parent.parent / "coach"
if coach_dir.exists():
    app.mount("/coach", StaticFiles(directory=str(coach_dir), html=True), name="coach")

# Mount SADHAKA Admin Dashboard web app
admin_dir = Path(__file__).resolve().parent.parent.parent / "admin"
if admin_dir.exists():
    app.mount("/admin", StaticFiles(directory=str(admin_dir), html=True), name="admin")


@app.get("/", tags=["Health"])
def root():
    """Root health and status endpoint."""
    payload = {
        "name": settings.PROJECT_NAME,
        "version": settings.VERSION,
        "status": "online",
    }
    if settings.docs_enabled:
        payload["docs"] = "/docs"
    return payload


@app.exception_handler(Exception)
async def global_exception_handler(request: Request, exc: Exception):
    logger.error("Unhandled exception processing %s %s: %s", request.method, request.url.path, type(exc).__name__)
    return JSONResponse(
        status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
        content={"detail": "An internal server error occurred. Please try again later."},
    )
