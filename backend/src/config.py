import secrets
from typing import List, Optional
from pydantic import model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


_EPHEMERAL_DEV_SECRET = secrets.token_urlsafe(48)


class Settings(BaseSettings):
    """
    Application settings for the Sports AI Backend.
    Reads environment variables from .env or system environment.
    Secure-by-default: DEV_AUTH_BYPASS and ENABLE_DEMO_SEEDING default to False.
    """
    ENVIRONMENT: str = "development"
    PROJECT_NAME: str = "Sports AI Backend"
    VERSION: str = "1.0.0"
    API_V1_STR: str = "/api/v1"

    # Database
    DATABASE_URL: str = "sqlite:///./sports_ai.db"

    # Signing secret for backend-issued HS256 JWT session tokens.
    # In production/staging, set AUTH_SECRET_KEY to a CSPRNG secret (>= 32 chars).
    AUTH_SECRET_KEY: Optional[str] = None
    JWT_EXPIRE_MINUTES: int = 120
    JWT_ISSUER: str = "sadhaka-sports-ai"

    # Password hashing work factor (OWASP PBKDF2-HMAC-SHA256 recommendation)
    PBKDF2_ITERATIONS: int = 600_000

    # Firebase Authentication & Admin SDK
    FIREBASE_PROJECT_ID: Optional[str] = "sadhaka-26"
    FIREBASE_CREDENTIALS_PATH: Optional[str] = None

    # Security: STRICTLY FALSE by default. Even if missing .env, bypass is OFF.
    # Only automated isolated tests or explicit dev opt-in may enable it in development.
    DEV_AUTH_BYPASS: bool = False

    # Safety: Demo database seeding only executes when explicitly opted in during development.
    ENABLE_DEMO_SEEDING: bool = False

    # API Docs exposure (disabled in staging/production unless explicitly enabled)
    ENABLE_DOCS_IN_PROD: bool = False

    # Media & Video Storage (matches Admin settings default max_video_upload_mb = 250)
    MEDIA_DIR: str = "./media"
    MAX_VIDEO_SIZE_BYTES: int = 250 * 1024 * 1024  # 250 MB
    ALLOWED_VIDEO_MIME_TYPES: List[str] = [
        "video/mp4",
        "video/quicktime",
        "video/webm",
        "video/x-m4v",
    ]
    ALLOWED_VIDEO_EXTENSIONS: List[str] = [
        ".mp4",
        ".mov",
        ".webm",
        ".m4v",
    ]

    # CORS
    CORS_ORIGINS: List[str] = [
        "http://localhost:8000",
        "http://127.0.0.1:8000",
        "http://localhost:8081",
        "http://localhost:3000",
        "http://localhost:19006",
    ]

    # Reverse proxy trust: only trust X-Forwarded-For from these client IPs
    TRUSTED_PROXIES: List[str] = ["127.0.0.1", "::1"]

    # Trusted Host headers (enforced strictly in staging/production)
    TRUSTED_HOSTS: List[str] = ["localhost", "127.0.0.1"]

    # Login rate limiting (persistent DB-backed throttling; no permanent lockout)
    LOGIN_RATE_LIMIT_MAX_ATTEMPTS: int = 10           # per (IP, account)
    LOGIN_RATE_LIMIT_ACCOUNT_MAX_ATTEMPTS: int = 15   # per account across IPs
    LOGIN_RATE_LIMIT_IP_MAX_ATTEMPTS: int = 30        # per IP across accounts (anti-spray)
    LOGIN_RATE_LIMIT_WINDOW_SECONDS: int = 300
    LOGIN_LOCKOUT_SECONDS: int = 300

    # Enforce HSTS only when serving over HTTPS (e.g. behind TLS proxy in production)
    ENABLE_HSTS: bool = False

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore"
    )

    @property
    def jwt_signing_key(self) -> str:
        if self.AUTH_SECRET_KEY and len(self.AUTH_SECRET_KEY) >= 32:
            return self.AUTH_SECRET_KEY
        return _EPHEMERAL_DEV_SECRET

    @property
    def is_production_like(self) -> bool:
        return self.ENVIRONMENT.lower() in ("production", "staging", "prod")

    @property
    def docs_enabled(self) -> bool:
        if self.is_production_like:
            return bool(self.ENABLE_DOCS_IN_PROD)
        return True

    @model_validator(mode="after")
    def validate_production_security(self) -> "Settings":
        if self.is_production_like:
            if self.DATABASE_URL.startswith("sqlite"):
                raise ValueError(
                    f"CRITICAL DATABASE CONFIGURATION ERROR: SQLite database is prohibited in {self.ENVIRONMENT}! "
                    "Configure a valid PostgreSQL DATABASE_URL (e.g. postgresql://user:pass@host:5432/dbname)."
                )
            if self.DEV_AUTH_BYPASS:
                raise ValueError(
                    "CRITICAL SECURITY CONFIGURATION ERROR: DEV_AUTH_BYPASS must be False in production/staging! "
                    "Set DEV_AUTH_BYPASS=False and provide FIREBASE_CREDENTIALS_PATH."
                )
            if "*" in self.CORS_ORIGINS:
                raise ValueError(
                    "CRITICAL SECURITY CONFIGURATION ERROR: Wildcard CORS_ORIGINS ['*'] is prohibited in production/staging when allow_credentials=True! "
                    "Specify explicit allowed origins."
                )
            if "*" in self.TRUSTED_HOSTS:
                raise ValueError(
                    "CRITICAL SECURITY CONFIGURATION ERROR: Wildcard TRUSTED_HOSTS ['*'] is prohibited in production/staging! "
                    "Specify explicit hostnames."
                )
            if self.ENABLE_DEMO_SEEDING:
                raise ValueError(
                    "CRITICAL SECURITY CONFIGURATION ERROR: ENABLE_DEMO_SEEDING must be False in production/staging!"
                )
            if (
                not self.AUTH_SECRET_KEY
                or len(self.AUTH_SECRET_KEY) < 32
                or "change_me" in self.AUTH_SECRET_KEY.lower()
                or "secret" == self.AUTH_SECRET_KEY.lower()
            ):
                raise ValueError(
                    "CRITICAL SECURITY CONFIGURATION ERROR: AUTH_SECRET_KEY must be set to at least 32 random characters in production/staging!"
                )
            if self.PBKDF2_ITERATIONS < 310_000:
                raise ValueError(
                    "CRITICAL SECURITY CONFIGURATION ERROR: PBKDF2_ITERATIONS must be at least 310000 in production/staging!"
                )
        return self


settings = Settings()
