import base64
import hashlib
import hmac
import json
import secrets
import time
from typing import Any, Dict, Optional

DEFAULT_PBKDF2_ITERATIONS = 600_000
LEGACY_PBKDF2_ITERATIONS = 100_000

_COMMON_WEAK_PASSWORDS = frozenset({
    "password", "password1", "password123", "123456", "12345678", "123456789",
    "1234567890", "qwerty", "qwerty123", "admin", "admin123", "letmein",
    "welcome", "sadhaka", "sadhaka123", "coach123", "sportsai",
    "demoadmin@2026", "democoach@2026", "changeme", "changeme123",
})


def hash_password(password: str, iterations: Optional[int] = None) -> str:
    """
    Hashes a password using PBKDF2-HMAC-SHA256 with a CSPRNG 16-byte salt.
    Default work factor: 600,000 iterations (OWASP recommendation).
    Format: pbkdf2$<iterations>$<hex_salt>$<hex_hash>
    """
    if not password:
        raise ValueError("Password cannot be empty")
    if iterations is None:
        try:
            from src.config import settings
            iterations = max(LEGACY_PBKDF2_ITERATIONS, int(settings.PBKDF2_ITERATIONS))
        except Exception:
            iterations = DEFAULT_PBKDF2_ITERATIONS
    salt = secrets.token_hex(16)
    key = hashlib.pbkdf2_hmac(
        "sha256",
        password.encode("utf-8"),
        salt.encode("utf-8"),
        iterations,
    )
    return f"pbkdf2${iterations}${salt}${key.hex()}"


def verify_password(stored_hash: Optional[str], password: str) -> bool:
    """
    Verifies a plaintext password against a stored PBKDF2 hash string.
    Supports both legacy (<salt>$<hash>, 100k iterations) and current
    (pbkdf2$<iterations>$<salt>$<hash>) formats using constant-time comparison.
    """
    if not stored_hash or "$" not in stored_hash or not password:
        return False
    try:
        parts = stored_hash.split("$")
        if len(parts) == 4 and parts[0] == "pbkdf2":
            iterations = int(parts[1])
            salt = parts[2]
            key_hex = parts[3]
            if iterations < 10_000 or iterations > 5_000_000:
                return False
        elif len(parts) == 2:
            iterations = LEGACY_PBKDF2_ITERATIONS
            salt, key_hex = parts
        else:
            return False

        key = hashlib.pbkdf2_hmac(
            "sha256",
            password.encode("utf-8"),
            salt.encode("utf-8"),
            iterations,
        )
        return secrets.compare_digest(key.hex(), key_hex)
    except Exception:
        return False


def password_needs_rehash(stored_hash: Optional[str], target_iterations: Optional[int] = None) -> bool:
    """
    Returns True if stored_hash uses the legacy 2-part format or fewer iterations
    than target_iterations (defaulting to settings.PBKDF2_ITERATIONS / 600,000).
    """
    if not stored_hash or "$" not in stored_hash:
        return True
    if target_iterations is None:
        try:
            from src.config import settings
            target_iterations = int(settings.PBKDF2_ITERATIONS)
        except Exception:
            target_iterations = DEFAULT_PBKDF2_ITERATIONS
    parts = stored_hash.split("$")
    if len(parts) != 4 or parts[0] != "pbkdf2":
        return True
    try:
        return int(parts[1]) < target_iterations
    except ValueError:
        return True


def validate_password_strength(password: str, *, min_length: int = 10) -> None:
    """
    Validates password complexity for new passwords and password changes.
    Raises ValueError with a safe, clear message on weak/known-demo passwords.
    """
    if not password or len(password) < min_length:
        raise ValueError(f"Password must be at least {min_length} characters long.")
    if password.strip().lower() in _COMMON_WEAK_PASSWORDS:
        raise ValueError("Password is too common or matches a known demo password. Choose a stronger unique password.")
    has_upper = any(c.isupper() for c in password)
    has_lower = any(c.islower() for c in password)
    has_digit = any(c.isdigit() for c in password)
    has_symbol = any(not c.isalnum() for c in password)
    categories = sum([has_upper, has_lower, has_digit, has_symbol])
    if categories < 3:
        raise ValueError("Password must include at least 3 of: uppercase letters, lowercase letters, numbers, and symbols.")


def _b64url_encode(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def _b64url_decode(data: str) -> bytes:
    padding = "=" * (-len(data) % 4)
    return base64.urlsafe_b64decode(data + padding)


def create_access_token(
    *,
    subject: str,
    role: str,
    secret_key: str,
    issuer: str = "sadhaka-sports-ai",
    expires_minutes: int = 120,
    token_version: int = 0,
) -> str:
    """
    Creates an HS256-signed JWT with standard claims (iss, sub, role, tv, iat, exp, jti).
    """
    if not subject or not secret_key:
        raise ValueError("subject and secret_key are required")

    now = int(time.time())
    header = {"alg": "HS256", "typ": "JWT"}
    payload = {
        "iss": issuer,
        "sub": subject,
        "role": role,
        "tv": int(token_version or 0),
        "iat": now,
        "exp": now + max(1, int(expires_minutes)) * 60,
        "jti": secrets.token_hex(16),
    }
    header_b64 = _b64url_encode(json.dumps(header, separators=(",", ":")).encode("utf-8"))
    payload_b64 = _b64url_encode(json.dumps(payload, separators=(",", ":")).encode("utf-8"))
    signing_input = f"{header_b64}.{payload_b64}".encode("ascii")
    sig = hmac.new(secret_key.encode("utf-8"), signing_input, hashlib.sha256).digest()
    return f"{header_b64}.{payload_b64}.{_b64url_encode(sig)}"


def verify_access_token(
    token: str,
    *,
    secret_key: str,
    issuer: str = "sadhaka-sports-ai",
) -> Optional[Dict[str, Any]]:
    """
    Verifies an HS256-signed JWT signature, algorithm, issuer, and expiration.
    Returns decoded claims dict if valid, otherwise None.
    """
    if not token or not secret_key:
        return None
    parts = token.split(".")
    if len(parts) != 3:
        return None

    header_b64, payload_b64, sig_b64 = parts
    try:
        header = json.loads(_b64url_decode(header_b64).decode("utf-8"))
        if header.get("alg") != "HS256" or header.get("typ") != "JWT":
            return None

        signing_input = f"{header_b64}.{payload_b64}".encode("ascii")
        expected_sig = hmac.new(secret_key.encode("utf-8"), signing_input, hashlib.sha256).digest()
        provided_sig = _b64url_decode(sig_b64)
        if not secrets.compare_digest(expected_sig, provided_sig):
            return None

        payload = json.loads(_b64url_decode(payload_b64).decode("utf-8"))
        if payload.get("iss") != issuer:
            return None

        now = int(time.time())
        exp = payload.get("exp")
        if not isinstance(exp, (int, float)) or now >= exp:
            return None

        if not payload.get("sub"):
            return None

        return payload
    except Exception:
        return None
