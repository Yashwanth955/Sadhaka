import logging
from datetime import datetime, timezone
from typing import Any, Dict, Optional
from fastapi import Request
from sqlalchemy.orm import Session

from src.config import settings
from src.models.security import LoginRateLimit, RevokedToken, SecurityAuditLog

logger = logging.getLogger("sadhaka.security.audit")

_SENSITIVE_KEY_FRAGMENTS = (
    "password", "token", "secret", "authorization", "credential", "private_key", "api_key", "cookie",
)


def _sanitize_details(details: Optional[Dict[str, Any]]) -> Optional[Dict[str, Any]]:
    if not details:
        return None
    clean: Dict[str, Any] = {}
    for k, v in details.items():
        kl = str(k).lower()
        if any(frag in kl for frag in _SENSITIVE_KEY_FRAGMENTS):
            clean[str(k)] = "[REDACTED]"
        elif isinstance(v, (str, int, float, bool)) or v is None:
            clean[str(k)] = v[:200] if isinstance(v, str) else v
        elif isinstance(v, (list, tuple)):
            clean[str(k)] = [str(item)[:80] for item in v[:20]]
        else:
            clean[str(k)] = str(v)[:200]
    return clean


def get_client_ip(request: Optional[Request]) -> str:
    """
    Returns client IP safely. Honors X-Forwarded-For ONLY when the direct TCP peer
    is listed in settings.TRUSTED_PROXIES.
    """
    if request is None:
        return "unknown"
    peer_ip = request.client.host if request.client else "unknown"
    if peer_ip in settings.TRUSTED_PROXIES:
        xff = request.headers.get("X-Forwarded-For") or request.headers.get("x-forwarded-for")
        if xff:
            parts = [p.strip() for p in xff.split(",") if p.strip()]
            # Walk from rightmost (closest to proxy) and pick the first untrusted hop
            for hop in reversed(parts):
                if hop not in settings.TRUSTED_PROXIES:
                    return hop[:64]
            if parts:
                return parts[0][:64]
    return (peer_ip or "unknown")[:64]


def log_security_event(
    db: Optional[Session],
    event_type: str,
    *,
    actor_id: Optional[str] = None,
    target_id: Optional[str] = None,
    client_ip: Optional[str] = None,
    outcome: str = "success",
    details: Optional[Dict[str, Any]] = None,
) -> None:
    """
    Persists a non-sensitive security event to security_audit_logs and emits a structured log.
    Never throws so transient logging issues cannot break authentication flows.
    """
    safe_details = _sanitize_details(details)
    logger.info(
        "SECURITY_EVENT type=%s outcome=%s actor=%s target=%s ip=%s details=%s",
        event_type,
        outcome,
        actor_id or "-",
        target_id or "-",
        client_ip or "-",
        safe_details or {},
    )
    if db is None:
        return
    try:
        entry = SecurityAuditLog(
            event_type=str(event_type)[:64],
            actor_id=(str(actor_id)[:128] if actor_id else None),
            target_id=(str(target_id)[:128] if target_id else None),
            client_ip=(str(client_ip)[:64] if client_ip else None),
            outcome=str(outcome)[:32],
            details=safe_details,
            created_at=datetime.now(timezone.utc),
        )
        db.add(entry)
        db.commit()
    except Exception as exc:
        try:
            db.rollback()
        except Exception:
            pass
        logger.warning("Failed to persist security audit log (%s): %s", event_type, type(exc).__name__)


def cleanup_expired_security_records(db: Session) -> Dict[str, int]:
    """
    Removes expired revoked JWT entries and stale login rate-limit buckets.
    """
    now = datetime.now(timezone.utc)
    removed_tokens = (
        db.query(RevokedToken)
        .filter(RevokedToken.expires_at <= now)
        .delete(synchronize_session=False)
    )
    removed_limits = (
        db.query(LoginRateLimit)
        .filter(LoginRateLimit.updated_at <= datetime.fromtimestamp(now.timestamp() - 86400, tz=timezone.utc))
        .delete(synchronize_session=False)
    )
    db.commit()
    return {"revoked_tokens_deleted": int(removed_tokens), "rate_limits_deleted": int(removed_limits)}
