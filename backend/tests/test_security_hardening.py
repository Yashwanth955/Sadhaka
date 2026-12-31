import hashlib
import secrets
from datetime import datetime, timedelta, timezone
from unittest.mock import patch

import pytest
from pydantic import ValidationError

from src.auth.audit import cleanup_expired_security_records, log_security_event
from src.auth.security import (
    DEFAULT_PBKDF2_ITERATIONS,
    create_access_token,
    hash_password,
    password_needs_rehash,
    validate_password_strength,
    verify_password,
)
from src.config import Settings, settings
from src.models.coach_assignment import CoachAthleteAssignment
from src.models.security import LoginRateLimit, RevokedToken, SecurityAuditLog
from src.models.user import User


def _legacy_100k_hash(password: str) -> str:
    salt = secrets.token_hex(16)
    key = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt.encode("utf-8"), 100_000)
    return f"{salt}${key.hex()}"


def _login(client, email: str, password: str):
    return client.post("/api/v1/auth/login", json={"email": email, "password": password})


def test_default_settings_are_secure_without_env():
    s = Settings(_env_file=None)
    assert s.DEV_AUTH_BYPASS is False
    assert s.ENABLE_DEMO_SEEDING is False
    assert s.ENABLE_DOCS_IN_PROD is False
    assert s.PBKDF2_ITERATIONS == DEFAULT_PBKDF2_ITERATIONS == 600_000
    assert "*" not in s.CORS_ORIGINS
    assert "*" not in s.TRUSTED_HOSTS


def test_production_config_validation_fails_closed():
    base = dict(
        ENVIRONMENT="production",
        DATABASE_URL="postgresql://user:pass@db:5432/sadhaka",
        AUTH_SECRET_KEY="x" * 48,
        DEV_AUTH_BYPASS=False,
        ENABLE_DEMO_SEEDING=False,
        CORS_ORIGINS=["https://sadhaka.example.org"],
        TRUSTED_HOSTS=["sadhaka.example.org"],
        PBKDF2_ITERATIONS=600_000,
        _env_file=None,
    )
    ok = Settings(**base)
    assert ok.is_production_like is True
    assert ok.docs_enabled is False

    # Missing AUTH_SECRET_KEY
    with pytest.raises(ValidationError):
        Settings(**{**base, "AUTH_SECRET_KEY": None})
    # Wildcard TRUSTED_HOSTS
    with pytest.raises(ValidationError):
        Settings(**{**base, "TRUSTED_HOSTS": ["*"]})
    # DEV_AUTH_BYPASS=True
    with pytest.raises(ValidationError):
        Settings(**{**base, "DEV_AUTH_BYPASS": True})
    # SQLite prohibited
    with pytest.raises(ValidationError):
        Settings(**{**base, "DATABASE_URL": "sqlite:///./prod.db"})
    # Low PBKDF2 work factor
    with pytest.raises(ValidationError):
        Settings(**{**base, "PBKDF2_ITERATIONS": 100_000})


def test_disabled_bypass_rejects_dev_mock_and_demo_tokens(client, monkeypatch):
    monkeypatch.setattr(settings, "DEV_AUTH_BYPASS", False)
    assert client.get("/api/v1/auth/me", headers={"X-Dev-User-Id": "admin_x"}).status_code == 401
    assert client.get("/api/v1/auth/me", headers={"Authorization": "Bearer mock-token-admin_x"}).status_code == 401
    assert client.get("/api/v1/auth/me", headers={"Authorization": "Bearer sadhaka-demo-admin_x"}).status_code == 401
    assert client.get("/api/v1/auth/me", headers={"Authorization": "Bearer malformed"}).status_code == 401


def test_legacy_password_hash_auto_upgrades_on_login(client, db_session):
    pw = "MyStrong!Pass2026"
    legacy_hash = _legacy_100k_hash(pw)
    assert password_needs_rehash(legacy_hash) is True

    user = User(
        id="legacy_coach_1",
        email="legacy.coach@test.local",
        full_name="Legacy Coach",
        role="coach",
        status="active",
        hashed_password=legacy_hash,
    )
    db_session.add(user)
    db_session.commit()

    res = _login(client, "legacy.coach@test.local", pw)
    assert res.status_code == 200
    db_session.refresh(user)
    assert user.hashed_password.startswith(f"pbkdf2${DEFAULT_PBKDF2_ITERATIONS}$")
    assert password_needs_rehash(user.hashed_password) is False
    assert verify_password(user.hashed_password, pw) is True


def test_weak_and_demo_passwords_rejected():
    for bad in ("short", "password123", "DemoAdmin@2026", "DemoCoach@2026", "alllowercase123"):
        with pytest.raises(ValueError):
            validate_password_strength(bad)
    validate_password_strength("Unique#Vault99!")


def test_logout_revokes_jwt_and_blocks_replay(client, db_session):
    user = User(
        id="logout_admin",
        email="logout.admin@test.local",
        full_name="Logout Admin",
        role="admin",
        status="active",
        hashed_password=hash_password("Unique#Vault99!"),
    )
    db_session.add(user)
    db_session.commit()

    token = _login(client, "logout.admin@test.local", "Unique#Vault99!").json()["token"]
    hdr = {"Authorization": f"Bearer {token}"}
    assert client.get("/api/v1/auth/me", headers=hdr).status_code == 200

    out = client.post("/api/v1/auth/logout", headers=hdr)
    assert out.status_code == 200
    assert out.json()["revoked"] is True

    # Replay must fail with 401
    replay = client.get("/api/v1/auth/me", headers=hdr)
    assert replay.status_code == 401


def test_logout_all_and_password_change_invalidate_all_sessions(client, db_session):
    user = User(
        id="tv_coach",
        email="tv.coach@test.local",
        full_name="TV Coach",
        role="coach",
        status="active",
        hashed_password=hash_password("OldStrong#2026"),
    )
    db_session.add(user)
    db_session.commit()

    t1 = _login(client, "tv.coach@test.local", "OldStrong#2026").json()["token"]
    t2 = _login(client, "tv.coach@test.local", "OldStrong#2026").json()["token"]

    assert client.post("/api/v1/auth/logout-all", headers={"Authorization": f"Bearer {t1}"}).status_code == 200
    assert client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {t1}"}).status_code == 401
    assert client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {t2}"}).status_code == 401

    t3 = _login(client, "tv.coach@test.local", "OldStrong#2026").json()["token"]
    # Reject known demo password
    bad_pw = client.post(
        "/api/v1/auth/change-password",
        headers={"Authorization": f"Bearer {t3}"},
        json={"current_password": "OldStrong#2026", "new_password": "DemoCoach@2026"},
    )
    assert bad_pw.status_code == 400

    ok_pw = client.post(
        "/api/v1/auth/change-password",
        headers={"Authorization": f"Bearer {t3}"},
        json={"current_password": "OldStrong#2026", "new_password": "NewStrong#9999!"},
    )
    assert ok_pw.status_code == 200
    assert client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {t3}"}).status_code == 401
    assert _login(client, "tv.coach@test.local", "OldStrong#2026").status_code == 401
    assert _login(client, "tv.coach@test.local", "NewStrong#9999!").status_code == 200


def test_role_change_and_suspension_invalidate_existing_jwt(client, db_session):
    admin = User(id="sec_adm", email="sec.adm@test.local", full_name="Sec Admin", role="admin", status="active",
                 hashed_password=hash_password("AdminVault#2026"))
    coach = User(id="sec_coach", email="sec.coach@test.local", full_name="Sec Coach", role="coach", status="active",
                 hashed_password=hash_password("CoachVault#2026"))
    db_session.add_all([admin, coach])
    db_session.commit()

    adm_tok = _login(client, "sec.adm@test.local", "AdminVault#2026").json()["token"]
    coach_tok = _login(client, "sec.coach@test.local", "CoachVault#2026").json()["token"]
    adm_hdr = {"Authorization": f"Bearer {adm_tok}"}
    coach_hdr = {"Authorization": f"Bearer {coach_tok}"}

    # Role change bumps token_version -> old coach JWT rejected
    rc = client.patch("/api/admin/users/sec_coach/role", json={"role": "athlete"}, headers=adm_hdr)
    assert rc.status_code == 200
    assert client.get("/api/coach/athletes", headers=coach_hdr).status_code == 401

    # Re-login as athlete -> still 403 on coach endpoints
    ath_tok = _login(client, "sec.coach@test.local", "CoachVault#2026").json()["token"]
    assert client.get("/api/coach/athletes", headers={"Authorization": f"Bearer {ath_tok}"}).status_code == 403

    # Suspend bumps token_version and blocks access
    sus = client.post("/api/admin/users/sec_coach/status", json={"status": "suspended"}, headers=adm_hdr)
    assert sus.status_code == 200
    assert client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {ath_tok}"}).status_code == 403
    assert _login(client, "sec.coach@test.local", "CoachVault#2026").status_code == 403


def test_db_rate_limiting_and_password_spray_protection(client, db_session, monkeypatch):
    monkeypatch.setattr(settings, "LOGIN_RATE_LIMIT_MAX_ATTEMPTS", 3)
    monkeypatch.setattr(settings, "LOGIN_RATE_LIMIT_ACCOUNT_MAX_ATTEMPTS", 4)
    monkeypatch.setattr(settings, "LOGIN_RATE_LIMIT_IP_MAX_ATTEMPTS", 5)

    for i in range(5):
        r = _login(client, f"spray{i}@test.local", "wrongpass")
        assert r.status_code == 401

    # 6th attempt across brand-new email triggers per-IP spray throttle
    blocked = _login(client, "victim@test.local", "wrongpass")
    assert blocked.status_code == 429
    assert blocked.headers.get("Retry-After") is not None


def test_rbac_on_pdfs_csvs_and_audit_logs(client, db_session):
    admin = User(id="r_adm", email="r.adm@test.local", full_name="Adm", role="admin", status="active",
                 hashed_password=hash_password("AdmPass#2026!"))
    coach = User(id="r_coach", email="r.coach@test.local", full_name="Coach", role="coach", status="active",
                 hashed_password=hash_password("CoachPass#2026!"))
    ath_ok = User(id="r_ath_ok", email="r.ath1@test.local", full_name="Assigned", role="athlete", status="active",
                  hashed_password=hash_password("AthPass#2026!"))
    ath_no = User(id="r_ath_no", email="r.ath2@test.local", full_name="Unassigned", role="athlete", status="active")
    db_session.add_all([admin, coach, ath_ok, ath_no])
    db_session.commit()
    db_session.add(CoachAthleteAssignment(coach_id="r_coach", athlete_id="r_ath_ok", is_active=True))
    db_session.commit()

    adm_hdr = {"Authorization": f"Bearer {_login(client, 'r.adm@test.local', 'AdmPass#2026!').json()['token']}"}
    coach_hdr = {"Authorization": f"Bearer {_login(client, 'r.coach@test.local', 'CoachPass#2026!').json()['token']}"}
    ath_hdr = {"Authorization": f"Bearer {_login(client, 'r.ath1@test.local', 'AthPass#2026!').json()['token']}"}

    # Athlete blocked from all privileged APIs
    assert client.get("/api/admin/overview", headers=ath_hdr).status_code == 403
    assert client.get("/api/admin/reports/export.pdf?report_type=registrations", headers=ath_hdr).status_code == 403
    assert client.get("/api/admin/security/audit-logs", headers=ath_hdr).status_code == 403
    assert client.get("/api/coach/athletes/roster.pdf", headers=ath_hdr).status_code == 403

    # Coach blocked from admin APIs & unassigned athlete dossier PDF
    assert client.get("/api/admin/overview", headers=coach_hdr).status_code == 403
    assert client.get("/api/admin/reports/export.pdf?report_type=registrations", headers=coach_hdr).status_code == 403
    assert client.get("/api/admin/security/audit-logs", headers=coach_hdr).status_code == 403
    assert client.get("/api/coach/athletes/r_ath_no/report.pdf", headers=coach_hdr).status_code == 403
    assert client.get("/api/coach/athletes/r_ath_ok/report.pdf", headers=coach_hdr).status_code == 200

    # Admin can access audit logs & PDFs
    audit_res = client.get("/api/admin/security/audit-logs", headers=adm_hdr)
    assert audit_res.status_code == 200
    assert audit_res.json()["total"] >= 1


def test_security_headers_and_static_file_blocks(client):
    for page in ("/admin/", "/coach/"):
        res = client.get(page)
        assert res.status_code == 200
        assert res.headers.get("x-content-type-options") == "nosniff"
        assert res.headers.get("x-frame-options") == "DENY"
        assert res.headers.get("referrer-policy") == "strict-origin-when-cross-origin"
        assert "camera=()" in (res.headers.get("permissions-policy") or "")
        csp = res.headers.get("content-security-policy") or ""
        assert "frame-ancestors 'none'" in csp
        script_src = [d.strip() for d in csp.split(";") if d.strip().startswith("script-src")][0]
        assert "'unsafe-inline'" not in script_src

    assert client.get("/admin/secrets.env").status_code == 404
    assert client.get("/coach/download_stitch.py").status_code == 404
    assert client.get("/coach/sports_ai.db").status_code == 404


def test_audit_log_redacts_secrets_and_cleanup_purges_expired_tokens(db_session):
    user = User(id="clean_u", email="clean@test.local", full_name="Clean", role="athlete", status="active")
    db_session.add(user)
    db_session.commit()

    log_security_event(
        db_session, "test_redaction", actor_id="clean_u",
        details={"password": "SUPER_SECRET_PASSWORD", "access_token": "abc.def.ghi", "safe_field": "ok"},
    )
    row = db_session.query(SecurityAuditLog).filter(SecurityAuditLog.event_type == "test_redaction").first()
    assert row is not None
    assert row.details["password"] == "[REDACTED]"
    assert row.details["access_token"] == "[REDACTED]"
    assert row.details["safe_field"] == "ok"

    now = datetime.now(timezone.utc)
    db_session.add(RevokedToken(jti="expired_jti", user_id="clean_u", expires_at=now - timedelta(hours=1), reason="logout"))
    db_session.add(RevokedToken(jti="active_jti", user_id="clean_u", expires_at=now + timedelta(hours=1), reason="logout"))
    db_session.commit()

    stats = cleanup_expired_security_records(db_session)
    assert stats["revoked_tokens_deleted"] == 1
    remaining = [r.jti for r in db_session.query(RevokedToken).all()]
    assert remaining == ["active_jti"]


def test_firebase_athlete_unaffected_by_backend_jwt_revocation(client, db_session):
    user = User(id="fb_ath_ok", email="fb.ath@test.local", full_name="FB Athlete", role="athlete", status="active", token_version=5)
    db_session.add(user)
    db_session.commit()

    with patch("src.auth.dependencies.firebase_app", True):
        with patch("src.auth.dependencies.fb_auth.verify_id_token", return_value={"uid": "fb_ath_ok", "email": "fb.ath@test.local"}):
            res = client.get("/api/v1/auth/me", headers={"Authorization": "Bearer fb-valid-id-token"})
            assert res.status_code == 200
            assert res.json()["id"] == "fb_ath_ok"
