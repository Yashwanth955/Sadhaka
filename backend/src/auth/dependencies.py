import logging
from typing import Optional
from fastapi import Depends, HTTPException, Request, status
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from src.auth.audit import get_client_ip, log_security_event
from src.auth.security import verify_access_token
from src.config import settings
from src.database import get_db
from src.models.security import RevokedToken
from src.models.user import User

logger = logging.getLogger(__name__)

# Firebase Admin SDK initialization
firebase_app = None
try:
    import firebase_admin
    from firebase_admin import auth as fb_auth, credentials

    if settings.FIREBASE_CREDENTIALS_PATH:
        cred = credentials.Certificate(settings.FIREBASE_CREDENTIALS_PATH)
        firebase_app = firebase_admin.initialize_app(cred)
        logger.info("Firebase Admin SDK initialized with certificate.")
    elif settings.FIREBASE_PROJECT_ID and not settings.DEV_AUTH_BYPASS:
        firebase_app = firebase_admin.initialize_app(options={"projectId": settings.FIREBASE_PROJECT_ID})
        logger.info("Firebase Admin SDK initialized with project ID: %s", settings.FIREBASE_PROJECT_ID)
except Exception as e:
    logger.warning("Firebase Admin SDK could not be initialized: %s", type(e).__name__)
    firebase_app = None


def _ensure_user_active(user: User, db: Optional[Session] = None, client_ip: Optional[str] = None) -> None:
    if user.status and user.status.lower() in ("inactive", "suspended"):
        log_security_event(
            db,
            "auth_blocked_disabled_account",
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


def _extract_bearer_token(request: Request) -> Optional[str]:
    auth_header = request.headers.get("Authorization")
    if auth_header and auth_header.startswith("Bearer "):
        return auth_header.split("Bearer ", 1)[1].strip() or None
    return None


def get_current_user(
    request: Request,
    db: Session = Depends(get_db),
) -> User:
    """
    FastAPI dependency that extracts and validates the authenticated user.
    Strict Security Rules:
      1. User identity is NEVER trusted from request body or URL query parameters.
      2. Accepts signed backend HS256 JWTs issued by POST /api/v1/auth/login.
         Enforces signature, issuer, expiration, jti revocation denylist, and token_version.
      3. Accepts verified Firebase ID tokens when Firebase Admin is configured
         (Firebase athlete sessions are unaffected by backend JWT revocation tables).
      4. In local development ONLY (ENVIRONMENT=development AND DEV_AUTH_BYPASS=True),
         allows X-Dev-User-Id or mock-token-<uid> for isolated automated tests.
         Unsigned sadhaka-demo-* tokens are strictly rejected.
      5. Disabled/suspended accounts are rejected in ALL authentication modes.
      6. Missing or invalid credentials strictly raise 401 Unauthorized.
    """
    token = _extract_bearer_token(request)
    client_ip = get_client_ip(request)

    # Case 1: Backend-issued HS256 signed JWT
    if token and token.count(".") == 2:
        jwt_claims = verify_access_token(
            token,
            secret_key=settings.jwt_signing_key,
            issuer=settings.JWT_ISSUER,
        )
        if jwt_claims:
            uid = str(jwt_claims["sub"])
            jti = jwt_claims.get("jti")
            if jti:
                revoked = db.query(RevokedToken.jti).filter(RevokedToken.jti == str(jti)).first()
                if revoked:
                    log_security_event(
                        db,
                        "jwt_revoked_replay_attempt",
                        actor_id=uid,
                        target_id=uid,
                        client_ip=client_ip,
                        outcome="blocked",
                    )
                    raise HTTPException(
                        status_code=status.HTTP_401_UNAUTHORIZED,
                        detail="Session has been revoked. Please sign in again.",
                    )

            user = db.query(User).filter(User.id == uid).first()
            if not user:
                raise HTTPException(
                    status_code=status.HTTP_401_UNAUTHORIZED,
                    detail="Invalid authentication token.",
                )

            _ensure_user_active(user, db=db, client_ip=client_ip)

            # Token version check invalidates all previously issued JWTs after password/role/status changes
            token_tv = jwt_claims.get("tv", 0)
            current_tv = int(user.token_version or 0)
            if int(token_tv or 0) != current_tv:
                log_security_event(
                    db,
                    "jwt_stale_token_version_rejected",
                    actor_id=uid,
                    target_id=uid,
                    client_ip=client_ip,
                    outcome="blocked",
                )
                raise HTTPException(
                    status_code=status.HTTP_401_UNAUTHORIZED,
                    detail="Session invalidated due to an account security change. Please sign in again.",
                )

            # Store verified claims on request state so /logout can revoke jti cleanly
            request.state.jwt_claims = jwt_claims
            return user
        elif not firebase_app:
            log_security_event(
                db,
                "jwt_invalid_or_expired",
                client_ip=client_ip,
                outcome="failure",
                details={"path": request.url.path},
            )
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid or expired authentication token.",
            )

    # Case 2: Firebase Admin SDK token verification
    if firebase_app and token:
        try:
            decoded_token = fb_auth.verify_id_token(token)
        except Exception as err:
            err_msg = str(err).lower()
            logger.warning("Firebase token verification failed: %s", type(err).__name__)
            if "expired" in err_msg:
                raise HTTPException(
                    status_code=status.HTTP_401_UNAUTHORIZED,
                    detail="Authentication token has expired.",
                )
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid authentication token.",
            )

        uid = decoded_token.get("uid")
        email = decoded_token.get("email")

        if not uid:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid Firebase token: missing UID.",
            )

        user = db.query(User).filter(User.id == uid).first()
        token_role = decoded_token.get("role") or (
            decoded_token.get("claims", {}).get("role")
            if isinstance(decoded_token.get("claims"), dict)
            else None
        )
        verified_role = token_role if token_role in ("athlete", "coach", "admin") else "athlete"

        if not user:
            if email:
                email_owner = db.query(User).filter(User.email.ilike(email)).first()
                if email_owner and email_owner.id != uid:
                    raise HTTPException(
                        status_code=status.HTTP_409_CONFLICT,
                        detail="An account with this email is already linked to a different identity.",
                    )
            try:
                user = User(
                    id=uid,
                    email=email,
                    full_name=decoded_token.get("name") or "Athlete",
                    role=verified_role,
                    status="active",
                )
                db.add(user)
                db.commit()
                db.refresh(user)
            except IntegrityError:
                db.rollback()
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="Could not link account due to a conflicting user record.",
                )
        elif token_role and token_role in ("athlete", "coach", "admin") and user.role != verified_role:
            user.role = verified_role
            db.commit()
            db.refresh(user)

        _ensure_user_active(user, db=db, client_ip=client_ip)
        return user

    # Case 3: Development bypass mode (STRICTLY ONLY when ENVIRONMENT=development AND DEV_AUTH_BYPASS=True)
    is_dev_env = settings.ENVIRONMENT.lower() == "development"
    if settings.DEV_AUTH_BYPASS and is_dev_env:
        dev_user_header = request.headers.get("X-Dev-User-Id")
        target_uid = dev_user_header.strip() if dev_user_header else None

        if not target_uid and token:
            if token.startswith("sadhaka-demo-"):
                raise HTTPException(
                    status_code=status.HTTP_401_UNAUTHORIZED,
                    detail="Unsigned demo tokens are no longer accepted. Please sign in via POST /api/v1/auth/login.",
                )
            if token.startswith("mock-token-"):
                target_uid = token.replace("mock-token-", "", 1).strip()
            else:
                raise HTTPException(
                    status_code=status.HTTP_401_UNAUTHORIZED,
                    detail="Invalid authentication token.",
                )

        if target_uid:
            if target_uid.startswith("sadhaka-demo-"):
                raise HTTPException(
                    status_code=status.HTTP_401_UNAUTHORIZED,
                    detail="Unsigned demo tokens are no longer accepted.",
                )

            user = db.query(User).filter(User.id == target_uid).first()
            if not user:
                assigned_role = "athlete"
                dev_role_hdr = (request.headers.get("X-Dev-Role") or "").strip().lower()
                if "coach" in target_uid.lower():
                    assigned_role = "coach"
                elif "admin" in target_uid.lower():
                    assigned_role = "admin"
                elif dev_role_hdr in ("coach", "admin"):
                    assigned_role = dev_role_hdr

                user = User(
                    id=target_uid,
                    email=f"{target_uid}@sportsai.local",
                    full_name=f"Dev User ({target_uid})",
                    role=assigned_role,
                    status="active",
                )
                db.add(user)
                db.commit()
                db.refresh(user)

            _ensure_user_active(user, db=db, client_ip=client_ip)
            return user

        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication credentials were not provided. Pass 'Authorization: Bearer <token>'.",
        )

    # Case 4: Missing, unsigned, mock, or invalid credentials rejected with 401
    if token and (token.startswith("sadhaka-demo-") or token.startswith("mock-token-")):
        log_security_event(
            db,
            "auth_rejected_mock_or_demo_token",
            client_ip=client_ip,
            outcome="blocked",
            details={"path": request.url.path},
        )
    raise HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Valid Bearer token required for authentication.",
    )


def require_coach_or_admin(
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> User:
    if current_user.role not in ["coach", "admin"]:
        log_security_event(
            db,
            "rbac_forbidden",
            actor_id=current_user.id,
            client_ip=get_client_ip(request),
            outcome="blocked",
            details={"path": request.url.path, "required": "coach_or_admin", "actual_role": current_user.role},
        )
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Forbidden: Coach or administrator privileges required.",
        )
    return current_user


def require_admin(
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> User:
    if current_user.role != "admin":
        log_security_event(
            db,
            "rbac_forbidden",
            actor_id=current_user.id,
            client_ip=get_client_ip(request),
            outcome="blocked",
            details={"path": request.url.path, "required": "admin", "actual_role": current_user.role},
        )
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Forbidden: Administrator privileges required.",
        )
    return current_user
