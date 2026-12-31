from unittest.mock import patch
import pytest
from src.config import Settings, settings


def test_protected_endpoint_without_auth_returns_401(client):
    """
    Verifies that calling a protected endpoint without authentication returns 401 Unauthorized.
    """
    response = client.post("/api/v1/assessments/sessions", json={
        "test_id": "squats",
        "raw_score": 20.0
    })
    assert response.status_code == 401
    assert "credentials were not provided" in response.json()["detail"].lower()


def test_malformed_auth_headers_returns_401(client):
    """
    Verifies that malformed or non-Bearer authorization headers return 401 Unauthorized.
    """
    # Non-bearer scheme
    response = client.post(
        "/api/v1/assessments/sessions",
        headers={"Authorization": "Basic dXNlcjpwYXNz"},
        json={"test_id": "squats", "raw_score": 20.0}
    )
    assert response.status_code == 401

    # Empty Bearer token
    response = client.post(
        "/api/v1/assessments/sessions",
        headers={"Authorization": "Bearer "},
        json={"test_id": "squats", "raw_score": 20.0}
    )
    assert response.status_code == 401


def test_public_reference_endpoints_accessible_without_auth(client):
    """
    Verifies that reference catalogs (test definitions) are public.
    """
    response = client.get("/api/v1/reference/tests")
    assert response.status_code == 200
    assert len(response.json()) == 26


def test_dev_user_header_auth(client):
    """
    Verifies that X-Dev-User-Id allows local testing in development mode.
    """
    headers = {"X-Dev-User-Id": "coach_scout_55"}
    payload = {
        "test_id": "thirtyMeterSprint",
        "raw_score": 4.25,
        "duration_seconds": 4.25
    }
    response = client.post("/api/v1/assessments/sessions", json=payload, headers=headers)
    assert response.status_code == 201
    assert response.json()["user_id"] == "coach_scout_55"


def test_production_mode_rejects_dev_user_header(client, monkeypatch):
    """
    Verifies that when DEV_AUTH_BYPASS is False, X-Dev-User-Id is rejected with 401.
    """
    monkeypatch.setattr(settings, "DEV_AUTH_BYPASS", False)
    headers = {"X-Dev-User-Id": "coach_scout_55"}
    payload = {
        "test_id": "thirtyMeterSprint",
        "raw_score": 4.25,
        "duration_seconds": 4.25
    }
    response = client.post("/api/v1/assessments/sessions", json=payload, headers=headers)
    assert response.status_code == 401
    assert "valid bearer token required" in response.json()["detail"].lower()


def test_firebase_token_verification_success(client, monkeypatch):
    """
    Verifies that a valid Firebase ID token extracts UID and successfully authenticates.
    """
    mock_decoded_token = {
        "uid": "firebase-athlete-456",
        "email": "athlete456@sportsai.in",
        "name": "Pooja Sharma",
    }
    
    with patch("src.auth.dependencies.firebase_app", True):
        with patch("src.auth.dependencies.fb_auth.verify_id_token", return_value=mock_decoded_token):
            headers = {"Authorization": "Bearer mock-valid-jwt-token"}
            payload = {
                "test_id": "verticalJump",
                "raw_score": 55.0,
                "duration_seconds": 3.0,
            }
            response = client.post("/api/v1/assessments/sessions", json=payload, headers=headers)
            assert response.status_code == 201
            data = response.json()
            assert data["user_id"] == "firebase-athlete-456"


def test_firebase_token_expired_returns_401(client, monkeypatch):
    """
    Verifies that an expired or invalid Firebase ID token returns 401 Unauthorized.
    """
    with patch("src.auth.dependencies.firebase_app", True):
        with patch("src.auth.dependencies.fb_auth.verify_id_token", side_effect=Exception("Firebase ID token has expired.")):
            headers = {"Authorization": "Bearer expired-token"}
            payload = {
                "test_id": "verticalJump",
                "raw_score": 55.0,
                "duration_seconds": 3.0,
            }
            response = client.post("/api/v1/assessments/sessions", json=payload, headers=headers)
            assert response.status_code == 401
            assert "token has expired" in response.json()["detail"].lower()


def test_firebase_token_missing_uid_returns_401(client, monkeypatch):
    """
    Verifies that a decoded token missing a UID returns 401 Unauthorized.
    """
    with patch("src.auth.dependencies.firebase_app", True):
        with patch("src.auth.dependencies.fb_auth.verify_id_token", return_value={"email": "no-uid@test.com"}):
            headers = {"Authorization": "Bearer token-without-uid"}
            payload = {
                "test_id": "verticalJump",
                "raw_score": 55.0,
                "duration_seconds": 3.0,
            }
            response = client.post("/api/v1/assessments/sessions", json=payload, headers=headers)
            assert response.status_code == 401
            assert "missing uid" in response.json()["detail"].lower()


def test_production_configuration_rejects_sqlite_database():
    """
    Verifies that Settings model validator fails safely if someone attempts to start
    in production environment with SQLite DATABASE_URL.
    """
    with pytest.raises(ValueError) as excinfo:
        Settings(ENVIRONMENT="production", DATABASE_URL="sqlite:///./sports_ai.db", DEV_AUTH_BYPASS=False)
    assert "CRITICAL DATABASE CONFIGURATION ERROR" in str(excinfo.value)


def test_production_configuration_rejects_dev_auth_bypass():
    """
    Verifies that Settings model validator fails safely if someone attempts to start
    in production environment with DEV_AUTH_BYPASS=True.
    """
    with pytest.raises(ValueError) as excinfo:
        Settings(
            ENVIRONMENT="production", 
            DATABASE_URL="postgresql://user:pass@localhost:5432/db", 
            DEV_AUTH_BYPASS=True
        )
    assert "CRITICAL SECURITY CONFIGURATION ERROR" in str(excinfo.value)


def test_staging_configuration_rejects_dev_auth_bypass():
    """
    Verifies that staging environment also strictly rejects DEV_AUTH_BYPASS=True.
    """
    with pytest.raises(ValueError) as excinfo:
        Settings(
            ENVIRONMENT="staging", 
            DATABASE_URL="postgresql://user:pass@localhost:5432/db", 
            DEV_AUTH_BYPASS=True
        )
    assert "CRITICAL SECURITY CONFIGURATION ERROR" in str(excinfo.value)


def test_production_configuration_rejects_wildcard_cors():
    """
    Verifies that wildcard CORS_ORIGINS ['*'] is rejected in production/staging.
    """
    with pytest.raises(ValueError) as excinfo:
        Settings(
            ENVIRONMENT="production", 
            DATABASE_URL="postgresql://user:pass@localhost:5432/db", 
            DEV_AUTH_BYPASS=False, 
            CORS_ORIGINS=["*"]
        )
    assert "Wildcard CORS_ORIGINS ['*'] is prohibited" in str(excinfo.value)


def test_cors_origin_whitelist_enforcement(client):
    """
    Verifies that authorized origin receives CORS headers and unauthorized origin is denied.
    """
    # 1. Allowed origin
    res_allowed = client.options(
        "/api/v1/health",
        headers={
            "Origin": "http://localhost:3000",
            "Access-Control-Request-Method": "GET",
        }
    )
    assert res_allowed.headers.get("access-control-allow-origin") == "http://localhost:3000"

    # 2. Unauthorized origin
    res_denied = client.options(
        "/api/v1/health",
        headers={
            "Origin": "https://unauthorized-malicious-domain.com",
            "Access-Control-Request-Method": "GET",
        }
    )
    assert res_denied.headers.get("access-control-allow-origin") is None


def test_athlete_cannot_spoof_coach_role_via_header(client, db_session):
    """
    Verifies that an existing athlete user CANNOT escalate privileges to coach
    or admin by submitting an X-Dev-Role header.
    """
    from src.models.user import User

    # Create athlete user in database
    athlete = User(
        id="athlete_genuine_01",
        email="athlete01@test.local",
        full_name="Genuine Athlete",
        role="athlete"
    )
    db_session.add(athlete)
    db_session.commit()

    # Attempt to access coach-only endpoint with spoofed X-Dev-Role
    headers = {
        "X-Dev-User-Id": "athlete_genuine_01",
        "X-Dev-Role": "coach"
    }
    response = client.get("/api/v1/coach/sessions", headers=headers)
    assert response.status_code == 403
    assert "coach or administrator privileges required" in response.json()["detail"].lower()

    # Verify athlete role was NOT mutated in the database
    refreshed_athlete = db_session.query(User).filter(User.id == "athlete_genuine_01").first()
    assert refreshed_athlete.role == "athlete"
