from datetime import datetime, timezone
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Request, status
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from src.auth.audit import cleanup_expired_security_records, get_client_ip, log_security_event
from src.auth.dependencies import get_current_user
from src.auth.rate_limit import check_login_rate_limit, clear_failed_logins, record_failed_login
from src.auth.security import (
    create_access_token,
    hash_password,
    password_needs_rehash,
    validate_password_strength,
    verify_password,
)
from src.config import settings
from src.database import get_db
from src.models.security import RevokedToken
from src.models.user import User

router = APIRouter(prefix="/auth", tags=["Authentication"])


class LoginRequest(BaseModel):
    username: Optional[str] = None
    email: Optional[str] = None
    password: str = Field(..., min_length=1, max_length=256)


class LoginResponse(BaseModel):
    token: str
    token_type: str = "bearer"
    expires_in: int
    user_id: str
    email: Optional[str]
    full_name: Optional[str]
    role: str
    status: str
    primary_sport: Optional[str] = None
    specialization: Optional[str] = None
    location: Optional[str] = None


class ChangePasswordRequest(BaseModel):
    current_password: str = Field(..., min_length=1, max_length=256)
    new_password: str = Field(..., min_length=10, max_length=256)


class SelfProfileUpdateRequest(BaseModel):
    """Strict allowlist for self-service profile updates (never permits role/status/email/id)."""
    full_name: Optional[str] = Field(default=None, min_length=1, max_length=120)
    gender: Optional[str] = Field(default=None, max_length=32)
    age: Optional[int] = Field(default=None, ge=5, le=120)
    dob: Optional[str] = Field(default=None, max_length=32)
    phone: Optional[str] = Field(default=None, max_length=32)
    location: Optional[str] = Field(default=None, max_length=120)
    primary_sport: Optional[str] = Field(default=None, max_length=80)
    sports_interests: Optional[str] = Field(default=None, max_length=500)
    height_cm: Optional[float] = Field(default=None, ge=50.0, le=280.0)
    weight_kg: Optional[float] = Field(default=None, ge=15.0, le=300.0)
    client_updated_at: Optional[datetime] = None


class UserProfileResponse(BaseModel):
    id: str
    email: Optional[str]
    full_name: Optional[str]
    role: str
    status: str
    gender: Optional[str]
    age: Optional[int]
    dob: Optional[str]
    phone: Optional[str]
    location: Optional[str]
    primary_sport: Optional[str]
    specialization: Optional[str]
    experience_years: Optional[int]
    sports_interests: Optional[str]
    height_cm: Optional[float]
    weight_kg: Optional[float]
    is_demo: bool
    updated_at: Optional[datetime] = None


def _revoke_current_jti(db: Session, request: Request, user_id: str, reason: str) -> bool:
    claims = getattr(request.state, "jwt_claims", None)
    if not claims or not claims.get("jti"):
        return False
    jti = str(claims["jti"])
    if db.query(RevokedToken.jti).filter(RevokedToken.jti == jti).first():
        return True
    exp = claims.get("exp")
    expires_at = (
        datetime.fromtimestamp(float(exp), tz=timezone.utc)
        if isinstance(exp, (int, float))
        else datetime.now(timezone.utc)
    )
    db.add(RevokedToken(jti=jti, user_id=user_id, expires_at=expires_at, reason=reason))
    db.commit()
    return True


@router.post("/login", response_model=LoginResponse, summary="Authenticate user account")
def login(payload: LoginRequest, request: Request, db: Session = Depends(get_db)):
    """
    Authenticates a user with a verified PBKDF2 password hash and returns a signed,
    expiring HS256 JWT containing jti and token_version (tv).
    Automatically upgrades legacy/lower-iteration password hashes after successful verification.
    """
    identifier = (payload.email or payload.username or "").strip().lower()
    if not identifier:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Email or username is required.",
        )

    client_ip = get_client_ip(request)
    try:
        check_login_rate_limit(db, client_ip, identifier)
    except HTTPException:
        log_security_event(
            db,
            "login_rate_limited",
            client_ip=client_ip,
            outcome="blocked",
            details={"identifier": identifier[:64]},
        )
        raise

    user = db.query(User).filter(
        (User.email.ilike(identifier)) | (User.id == identifier)
    ).first()

    # Unified error response prevents user enumeration
    if not user or not user.hashed_password or not verify_password(user.hashed_password, payload.password):
        record_failed_login(db, client_ip, identifier)
        log_security_event(
            db,
            "login_failure",
            actor_id=(user.id if user else None),
            client_ip=client_ip,
            outcome="failure",
            details={"identifier": identifier[:64]},
        )
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email/username or password.",
        )

    if user.status and user.status.lower() in ("inactive", "suspended"):
        log_security_event(
            db,
            "login_blocked_disabled",
            actor_id=user.id,
            target_id=user.id,
            client_ip=client_ip,
            outcome="blocked",
            details={"status": user.status},
        )
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Account is disabled. Please contact platform administration.",
        )

    clear_failed_logins(db, client_ip, identifier)

    # Transparently upgrade legacy (100k) or older (210k) PBKDF2 hashes to current work factor
    rehashed = False
    if password_needs_rehash(user.hashed_password):
        user.hashed_password = hash_password(payload.password)
        user.updated_at = datetime.now(timezone.utc)
        db.commit()
        rehashed = True

    token = create_access_token(
        subject=user.id,
        role=user.role,
        secret_key=settings.jwt_signing_key,
        issuer=settings.JWT_ISSUER,
        expires_minutes=settings.JWT_EXPIRE_MINUTES,
        token_version=int(user.token_version or 0),
    )

    log_security_event(
        db,
        "login_success",
        actor_id=user.id,
        target_id=user.id,
        client_ip=client_ip,
        outcome="success",
        details={"role": user.role, "password_rehashed": rehashed},
    )

    return LoginResponse(
        token=token,
        token_type="bearer",
        expires_in=settings.JWT_EXPIRE_MINUTES * 60,
        user_id=user.id,
        email=user.email,
        full_name=user.full_name,
        role=user.role,
        status=user.status or "active",
        primary_sport=user.primary_sport,
        specialization=user.specialization,
        location=user.location,
    )


@router.post("/logout", summary="Revoke current backend JWT session")
def logout(
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """
    Revokes the current JWT's jti server-side to prevent token replay after logout.
    Does not affect Firebase athlete sessions.
    """
    revoked = _revoke_current_jti(db, request, current_user.id, reason="logout")
    try:
        cleanup_expired_security_records(db)
    except Exception:
        pass
    log_security_event(
        db,
        "logout",
        actor_id=current_user.id,
        target_id=current_user.id,
        client_ip=get_client_ip(request),
        outcome="success",
        details={"jti_revoked": revoked},
    )
    return {"success": True, "revoked": revoked, "message": "Signed out and session revoked."}


@router.post("/logout-all", summary="Invalidate all active backend JWT sessions for current user")
def logout_all_sessions(
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """
    Increments token_version so every previously issued backend JWT for this user
    is immediately invalidated across all browsers and devices.
    """
    current_user.token_version = int(current_user.token_version or 0) + 1
    current_user.updated_at = datetime.now(timezone.utc)
    db.commit()
    _revoke_current_jti(db, request, current_user.id, reason="logout_all")
    log_security_event(
        db,
        "logout_all",
        actor_id=current_user.id,
        target_id=current_user.id,
        client_ip=get_client_ip(request),
        outcome="success",
        details={"new_token_version": int(current_user.token_version)},
    )
    return {"success": True, "message": "All active sessions invalidated. Please sign in again."}


@router.post("/change-password", summary="Change password and invalidate all existing sessions")
def change_password(
    payload: ChangePasswordRequest,
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """
    Verifies current password, enforces strength rules (blocking known demo/weak passwords),
    hashes with current OWASP PBKDF2 work factor, bumps token_version, and revokes current jti.
    """
    client_ip = get_client_ip(request)
    if not current_user.hashed_password or not verify_password(current_user.hashed_password, payload.current_password):
        log_security_event(
            db,
            "password_change_failed",
            actor_id=current_user.id,
            target_id=current_user.id,
            client_ip=client_ip,
            outcome="failure",
        )
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Current password is incorrect.",
        )

    if payload.new_password == payload.current_password:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="New password must be different from the current password.",
        )

    try:
        validate_password_strength(payload.new_password)
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e))

    now = datetime.now(timezone.utc)
    current_user.hashed_password = hash_password(payload.new_password)
    current_user.password_changed_at = now
    current_user.token_version = int(current_user.token_version or 0) + 1
    current_user.updated_at = now
    db.commit()
    _revoke_current_jti(db, request, current_user.id, reason="password_change")

    log_security_event(
        db,
        "password_changed",
        actor_id=current_user.id,
        target_id=current_user.id,
        client_ip=client_ip,
        outcome="success",
    )
    return {"success": True, "message": "Password updated. All existing sessions have been signed out."}


@router.get("/me", response_model=UserProfileResponse, summary="Get authenticated user profile")
def get_me(current_user: User = Depends(get_current_user)):
    """Returns the authenticated user's current profile."""
    return UserProfileResponse(
        id=current_user.id,
        email=current_user.email,
        full_name=current_user.full_name,
        role=current_user.role,
        status=current_user.status or "active",
        gender=current_user.gender,
        age=current_user.age,
        dob=current_user.dob,
        phone=current_user.phone,
        location=current_user.location,
        primary_sport=current_user.primary_sport,
        specialization=current_user.specialization,
        experience_years=current_user.experience_years,
        sports_interests=current_user.sports_interests,
        height_cm=current_user.height_cm,
        weight_kg=current_user.weight_kg,
        is_demo=bool(current_user.is_demo),
        updated_at=current_user.updated_at,
    )


@router.patch("/me", response_model=UserProfileResponse, summary="Update authenticated user profile (allowlisted fields only)")
def update_me(
    payload: SelfProfileUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """
    Updates strictly allowlisted profile fields; identity, role, email, and status are immutable.
    Enforces optimistic stale-write protection when client_updated_at is provided.
    """
    updates = payload.model_dump(exclude_unset=True)
    client_ts = updates.pop("client_updated_at", None)

    if client_ts is not None and current_user.updated_at is not None:
        c_dt = client_ts if client_ts.tzinfo else client_ts.replace(tzinfo=timezone.utc)
        s_dt = current_user.updated_at if current_user.updated_at.tzinfo else current_user.updated_at.replace(tzinfo=timezone.utc)
        if c_dt < s_dt:
            return get_me(current_user)

    changed = False
    for field, value in updates.items():
        if hasattr(current_user, field):
            setattr(current_user, field, value)
            changed = True
    if changed:
        current_user.updated_at = datetime.now(timezone.utc)
        db.commit()
        db.refresh(current_user)
    return get_me(current_user)
