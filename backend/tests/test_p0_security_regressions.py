import io
import time
from datetime import datetime, timezone
from unittest.mock import patch

import pytest
from sqlalchemy import text

from src.auth.security import create_access_token, hash_password
from src.models.assessment_session import AssessmentSession
from src.models.user import User


def test_unsigned_demo_tokens_rejected(client):
    """Unsigned sadhaka-demo-* tokens must always be rejected with 401."""
    for token in (
        "sadhaka-demo-admin_director",
        "sadhaka-demo-coach_satpal",
        "sadhaka-demo-ATH-4091",
    ):
        res = client.get(
            "/api/v1/auth/me",
            headers={"Authorization": f"Bearer {token}"},
        )
        assert res.status_code == 401


def test_signed_jwt_login_verify_and_tamper_rejection(client, db_session):
    """Login issues a signed HS256 JWT; valid JWT works, tampered/expired JWT fails 401."""
    user = User(
        id="jwt_athlete_01",
        email="jwt.athlete@test.local",
        full_name="JWT Athlete",
        role="athlete",
        status="active",
        hashed_password=hash_password("StrongPass@2026"),
    )
    db_session.add(user)
    db_session.commit()

    login_res = client.post(
        "/api/v1/auth/login",
        json={"email": "jwt.athlete@test.local", "password": "StrongPass@2026"},
    )
    assert login_res.status_code == 200
    token = login_res.json()["token"]
    assert token.count(".") == 2  # HS256 JWT format

    # Valid JWT works
    me_res = client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {token}"})
    assert me_res.status_code == 200
    assert me_res.json()["id"] == "jwt_athlete_01"

    # Tampered signature rejected
    parts = token.split(".")
    tampered = f"{parts[0]}.{parts[1]}.{'A' * len(parts[2])}"
    assert client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {tampered}"}).status_code == 401

    # Expired JWT rejected
    import base64, hashlib, hmac, json
    from src.config import settings
    hdr_b64 = base64.urlsafe_b64encode(json.dumps({"alg": "HS256", "typ": "JWT"}).encode()).rstrip(b"=").decode()
    now_ts = int(time.time())
    pld_b64 = base64.urlsafe_b64encode(
        json.dumps({"iss": settings.JWT_ISSUER, "sub": user.id, "role": user.role, "iat": now_ts - 3600, "exp": now_ts - 60}).encode()
    ).rstrip(b"=").decode()
    sig = hmac.new(settings.jwt_signing_key.encode(), f"{hdr_b64}.{pld_b64}".encode(), hashlib.sha256).digest()
    expired = f"{hdr_b64}.{pld_b64}.{base64.urlsafe_b64encode(sig).rstrip(b'=').decode()}"
    assert client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {expired}"}).status_code == 401


def test_self_profile_update_enforces_allowlist(client, db_session):
    """PATCH /auth/me must ignore role/status/email escalation fields."""
    user = User(
        id="self_athlete_01",
        email="self@test.local",
        full_name="Original Name",
        role="athlete",
        status="active",
    )
    db_session.add(user)
    db_session.commit()

    res = client.patch(
        "/api/v1/auth/me",
        headers={"X-Dev-User-Id": "self_athlete_01"},
        json={
            "full_name": "Updated Name",
            "role": "admin",
            "status": "suspended",
            "email": "hijack@test.local",
        },
    )
    assert res.status_code == 200
    db_session.refresh(user)
    assert user.full_name == "Updated Name"
    assert user.role == "athlete"
    assert user.status == "active"
    assert user.email == "self@test.local"


def test_firebase_suspended_user_blocked_403(client, db_session):
    """Suspended accounts must be blocked even with a valid Firebase token."""
    user = User(
        id="fb_suspended_01",
        email="suspended@test.local",
        full_name="Suspended Athlete",
        role="athlete",
        status="suspended",
    )
    db_session.add(user)
    db_session.commit()

    with patch("src.auth.dependencies.firebase_app", True):
        with patch(
            "src.auth.dependencies.fb_auth.verify_id_token",
            return_value={"uid": "fb_suspended_01", "email": "suspended@test.local"},
        ):
            res = client.get(
                "/api/v1/auth/me",
                headers={"Authorization": "Bearer valid-fb-token"},
            )
            assert res.status_code == 403


def test_coach_cannot_self_assign_athlete(client, db_session):
    """Coaches must receive 403 when attempting to call POST /coach/assignments."""
    coach = User(id="c_idor", email="c@test.local", full_name="Coach", role="coach")
    ath = User(id="a_idor", email="a@test.local", full_name="Athlete", role="athlete")
    db_session.add_all([coach, ath])
    db_session.commit()

    res = client.post(
        "/api/v1/coach/assignments",
        json={"coach_id": "c_idor", "athlete_id": "a_idor"},
        headers={"X-Dev-User-Id": "c_idor"},
    )
    assert res.status_code == 403


def test_admin_status_and_settings_persist_in_db(client, db_session):
    """Admin athlete status and system settings must persist in SQLAlchemy tables."""
    admin = User(id="adm_p0", email="adm@test.local", full_name="Admin", role="admin")
    ath = User(id="ath_p0", email="ath@test.local", full_name="Athlete", role="athlete", status="active")
    db_session.add_all([admin, ath])
    db_session.commit()

    adm_hdr = {"X-Dev-User-Id": "adm_p0"}

    # Suspend athlete via /athletes/{id}/status
    s_res = client.post("/api/admin/athletes/ath_p0/status", json={"status": "Suspended"}, headers=adm_hdr)
    assert s_res.status_code == 200
    assert s_res.json()["account_status"] == "Suspended"
    db_session.refresh(ath)
    assert ath.status == "suspended"

    # Filtering athletes by status happens before pagination
    list_res = client.get("/api/admin/athletes?status=suspended", headers=adm_hdr)
    assert list_res.status_code == 200
    assert list_res.json()["total"] == 1
    assert list_res.json()["items"][0]["id"] == "ath_p0"

    # Update settings and confirm stored in DB table
    put_res = client.put(
        "/api/admin/settings",
        json={
            "benchmark_version": "sai_p0_persisted",
            "sync_interval_seconds": 45,
            "offline_cache_retention_days": 14,
            "auto_verify_high_confidence": False,
            "max_video_upload_mb": 120,
            "allow_coach_self_registration": False,
            "require_video_for_national_trials": True,
        },
        headers=adm_hdr,
    )
    assert put_res.status_code == 200
    row_count = db_session.execute(text("SELECT COUNT(*) FROM system_settings")).scalar()
    assert row_count >= 7

    get_res = client.get("/api/admin/settings", headers=adm_hdr)
    assert get_res.status_code == 200
    assert get_res.json()["benchmark_version"] == "sai_p0_persisted"


def test_admin_csv_formula_injection_neutralized(client, db_session):
    """Leading =, +, -, @ characters in exported CSV cells must be prefixed with a single quote."""
    admin = User(id="adm_csv", email="admcsv@test.local", full_name="Admin CSV", role="admin")
    evil = User(id="ath_csv", email="evil@test.local", full_name="=CMD|' /C calc'!A0", role="athlete")
    db_session.add_all([admin, evil])
    db_session.commit()

    res = client.get("/api/admin/reports/export?report_type=registrations", headers={"X-Dev-User-Id": "adm_csv"})
    assert res.status_code == 200
    assert res.headers.get("x-content-type-options") == "nosniff"
    assert "'=CMD|' /C calc'!A0" in res.text


def test_admin_missing_user_returns_404_and_verify_zero_score(client, db_session):
    """Missing users return 404; self-verification blocked (403); verified_score=0.0 preserved."""
    admin = User(id="adm_v", email="admv@test.local", full_name="Admin V", role="admin")
    ath = User(id="ath_v", email="athv@test.local", full_name="Athlete V", role="athlete")
    db_session.add_all([admin, ath])
    db_session.commit()

    adm_hdr = {"X-Dev-User-Id": "adm_v"}
    assert client.put("/api/admin/users/does_not_exist", json={"full_name": "X"}, headers=adm_hdr).status_code == 404
    assert client.post("/api/admin/users/does_not_exist/status", json={"status": "active"}, headers=adm_hdr).status_code == 404

    own_sess = AssessmentSession(user_id="adm_v", test_id="pushups", raw_score=10.0, verification_status="under_review")
    ath_sess = AssessmentSession(user_id="ath_v", test_id="pushups", raw_score=20.0, verification_status="under_review")
    db_session.add_all([own_sess, ath_sess])
    db_session.commit()

    self_res = client.post(
        f"/api/admin/assessments/{own_sess.id}/verify",
        json={"verification_status": "verified", "decision_reason": "Self verify attempt"},
        headers=adm_hdr,
    )
    assert self_res.status_code == 403

    zero_res = client.post(
        f"/api/admin/assessments/{ath_sess.id}/verify",
        json={"verification_status": "rejected", "decision_reason": "All reps incomplete", "verified_score": 0.0},
        headers=adm_hdr,
    )
    assert zero_res.status_code == 200
    audit_val = db_session.execute(
        text("SELECT verified_score FROM verification_audits WHERE session_id = :sid"),
        {"sid": ath_sess.id},
    ).scalar()
    assert audit_val == 0.0


def test_video_upload_strict_ext_and_mime_and_blocked_stitch_paths(client, db_session):
    """Mismatched extension/MIME rejected (415); coach stitch scripts blocked (404)."""
    ath = User(id="ath_mime", email="mime@test.local", full_name="Mime Athlete", role="athlete")
    db_session.add(ath)
    db_session.commit()
    sess = AssessmentSession(user_id="ath_mime", test_id="pushups", raw_score=5.0)
    db_session.add(sess)
    db_session.commit()

    # Valid ext, bogus MIME -> 415
    bad_mime = client.post(
        f"/api/v1/assessments/sessions/{sess.id}/video",
        files={"file": ("clip.mp4", io.BytesIO(b"1234"), "text/plain")},
        headers={"X-Dev-User-Id": "ath_mime"},
    )
    assert bad_mime.status_code == 415

    # Valid ext, octet-stream -> 415
    bad_octet = client.post(
        f"/api/v1/assessments/sessions/{sess.id}/video",
        files={"file": ("clip.mp4", io.BytesIO(b"1234"), "application/octet-stream")},
        headers={"X-Dev-User-Id": "ath_mime"},
    )
    assert bad_octet.status_code == 415

    # Bad ext, valid MIME -> 415
    bad_ext = client.post(
        f"/api/v1/assessments/sessions/{sess.id}/video",
        files={"file": ("payload.exe", io.BytesIO(b"1234"), "video/mp4")},
        headers={"X-Dev-User-Id": "ath_mime"},
    )
    assert bad_ext.status_code == 415

    # Sensitive static paths blocked
    assert client.get("/coach/download_stitch.py").status_code == 404
    assert client.get("/coach/stitch_designs/index.html").status_code == 404


def test_sqlite_foreign_keys_enabled(tmp_path):
    """Verifies production database engine listener enables SQLite PRAGMA foreign_keys=ON."""
    from src.database import engine
    if str(engine.url).startswith("sqlite"):
        with engine.connect() as conn:
            val = conn.execute(text("PRAGMA foreign_keys")).scalar()
            assert val == 1
