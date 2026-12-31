from datetime import datetime, timedelta, timezone
from typing import Tuple
from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from src.config import settings
from src.models.security import LoginRateLimit


def _as_utc(dt: datetime) -> datetime:
    return dt if dt.tzinfo is not None else dt.replace(tzinfo=timezone.utc)


def _buckets(client_ip: str, identifier: str) -> Tuple[Tuple[str, int], ...]:
    ident_norm = (identifier or "").strip().lower()[:128]
    ip_norm = (client_ip or "unknown").strip()[:64]
    return (
        (f"ip_acct:{ip_norm}:{ident_norm}", int(settings.LOGIN_RATE_LIMIT_MAX_ATTEMPTS)),
        (f"acct:{ident_norm}", int(settings.LOGIN_RATE_LIMIT_ACCOUNT_MAX_ATTEMPTS)),
        (f"ip:{ip_norm}", int(settings.LOGIN_RATE_LIMIT_IP_MAX_ATTEMPTS)),
    )


def check_login_rate_limit(db: Session, client_ip: str, identifier: str) -> None:
    """
    Checks persistent DB-backed login rate-limit buckets:
      1. per-(IP, account)
      2. per-account (across IPs, temporary lockout only — never permanent)
      3. per-IP (across accounts, stops password spraying)
    Raises HTTP 429 if any bucket is temporarily throttled.
    """
    now = datetime.now(timezone.utc)
    for key, _max_attempts in _buckets(client_ip, identifier):
        row = db.query(LoginRateLimit).filter(LoginRateLimit.bucket_key == key).first()
        if not row or not row.blocked_until:
            continue
        blocked_until = _as_utc(row.blocked_until)
        if now < blocked_until:
            retry_after = max(1, int((blocked_until - now).total_seconds()))
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="Too many failed login attempts. Please try again later.",
                headers={"Retry-After": str(retry_after)},
            )


def record_failed_login(db: Session, client_ip: str, identifier: str) -> None:
    """
    Increments failure counters for all three throttling buckets using sliding windows.
    """
    now = datetime.now(timezone.utc)
    window = timedelta(seconds=int(settings.LOGIN_RATE_LIMIT_WINDOW_SECONDS))
    lockout = timedelta(seconds=int(settings.LOGIN_LOCKOUT_SECONDS))

    for key, max_attempts in _buckets(client_ip, identifier):
        row = db.query(LoginRateLimit).filter(LoginRateLimit.bucket_key == key).first()
        if not row:
            row = LoginRateLimit(
                bucket_key=key,
                attempts=1,
                window_started_at=now,
                blocked_until=None,
                updated_at=now,
            )
            db.add(row)
        else:
            ws = _as_utc(row.window_started_at)
            if now - ws > window:
                row.attempts = 1
                row.window_started_at = now
                row.blocked_until = None
            else:
                row.attempts += 1
            row.updated_at = now
            if row.attempts >= max_attempts:
                row.blocked_until = now + lockout
    db.commit()


def clear_failed_logins(db: Session, client_ip: str, identifier: str) -> None:
    """
    Clears per-(IP, account) and per-account counters after successful login.
    """
    ident_norm = (identifier or "").strip().lower()[:128]
    ip_norm = (client_ip or "unknown").strip()[:64]
    for key in (f"ip_acct:{ip_norm}:{ident_norm}", f"acct:{ident_norm}"):
        db.query(LoginRateLimit).filter(LoginRateLimit.bucket_key == key).delete(synchronize_session=False)
    db.commit()
