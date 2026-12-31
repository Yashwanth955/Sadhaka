import uuid
from datetime import datetime, timezone
from sqlalchemy import Column, DateTime, ForeignKey, Integer, JSON, String

from src.database import Base


class RevokedToken(Base):
    """
    Server-side denylist of revoked JWT IDs (jti) for immediate logout / replay protection.
    Rows past expires_at can be purged safely by cleanup helpers.
    """
    __tablename__ = "revoked_tokens"

    jti = Column(String(64), primary_key=True, index=True)
    user_id = Column(String(128), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    expires_at = Column(DateTime(timezone=True), nullable=False, index=True)
    revoked_at = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc), nullable=False)
    reason = Column(String(64), nullable=True)


class SecurityAuditLog(Base):
    """
    Persistent audit trail for authentication, authorization, and administrative security events.
    NEVER store plaintext passwords, JWTs, API keys, or Firebase credentials in details.
    """
    __tablename__ = "security_audit_logs"

    id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    event_type = Column(String(64), nullable=False, index=True)
    actor_id = Column(String(128), nullable=True, index=True)
    target_id = Column(String(128), nullable=True, index=True)
    client_ip = Column(String(64), nullable=True)
    outcome = Column(String(32), nullable=False)  # "success", "failure", "blocked"
    details = Column(JSON, nullable=True)
    created_at = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc), nullable=False, index=True)


class LoginRateLimit(Base):
    """
    Persistent, multi-worker-safe login throttling buckets.
    Supports per-account, per-IP, and per-(IP, account) sliding windows with temporary lockouts.
    """
    __tablename__ = "login_rate_limits"

    bucket_key = Column(String(255), primary_key=True)
    attempts = Column(Integer, default=0, nullable=False)
    window_started_at = Column(DateTime(timezone=True), nullable=False)
    blocked_until = Column(DateTime(timezone=True), nullable=True)
    updated_at = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc), nullable=False)
