import pytest
from fastapi.testclient import TestClient

from src.main import app


@pytest.fixture(autouse=False)
def _unused_legacy_client():
    return TestClient(app)


def test_modern_coach_dashboard_served(client):
    """
    Verifies that the Modern Coach Dashboard SPA is served at /coach/.
    """
    response = client.get("/coach/")
    assert response.status_code == 200
    assert "Saadhaka Sports AI" in response.text
    assert "Track athlete progress and performance." in response.text

    css_res = client.get("/coach/styles.css")
    assert css_res.status_code == 200

    js_res = client.get("/coach/app.js")
    assert js_res.status_code == 200


def test_root_returns_api_status(client):
    """
    Verifies that visiting the root path / returns API information and does not redirect to coach portal.
    """
    response = client.get("/", follow_redirects=False)
    assert response.status_code == 200
    data = response.json()
    assert data["status"] == "online"
    assert "/docs" in data["docs"]


def test_coach_portal_authentication_safety(client):
    """
    Verifies that coach API endpoints strictly reject unauthenticated requests.
    """
    # 1. No credentials -> 401
    res_no_auth = client.get("/api/v1/coach/sessions")
    assert res_no_auth.status_code == 401

    # 2. Athlete role credentials -> 403 Forbidden
    res_athlete = client.get(
        "/api/v1/coach/sessions",
        headers={"X-Dev-User-Id": "athlete_user_1", "X-Dev-Role": "athlete"}
    )
    assert res_athlete.status_code == 403

    # 3. Coach role credentials -> 200 OK
    res_coach = client.get(
        "/api/v1/coach/sessions",
        headers={"X-Dev-User-Id": "coach_scout_live", "X-Dev-Role": "coach"}
    )
    assert res_coach.status_code == 200
    assert isinstance(res_coach.json(), list)


def test_coach_verification_full_workflow(client, db_session):
    """
    Tests complete review workflow using isolated db_session and admin-only assignment:
    1. Ingest client-reported session from athlete.
    2. Create coach & assign athlete as administrator.
    3. Coach retrieves session and inspects raw values.
    4. Coach approves with mandatory reason and calibrated score.
    5. Confirms session updated and immutable audit trail created.
    6. Confirms original raw score remains completely uncorrupted.
    """
    import uuid
    import random
    from src.models.user import User

    coach_id = f"coach_{uuid.uuid4().hex[:6]}"
    athlete_id = f"athlete_{uuid.uuid4().hex[:6]}"
    client_sess_id = random.randint(1000000, 9999999)

    db_session.add(User(id=coach_id, email=f"{coach_id}@test.local", full_name="Test Coach", role="coach"))
    db_session.commit()

    # Step 1: Athlete submits session
    session_payload = {
        "userId": athlete_id,
        "testId": "squats",
        "clientSessionId": client_sess_id,
        "rawScore": 25.0,
        "repCount": 25,
        "validReps": 25,
        "invalidReps": 0,
        "durationSeconds": 45.0,
        "feedback": "Deep squats completed",
    }
    create_res = client.post(
        "/api/v1/assessments/sessions",
        json=session_payload,
        headers={"X-Dev-User-Id": athlete_id, "X-Dev-Role": "athlete"}
    )
    assert create_res.status_code == 201
    session_data = create_res.json()
    session_id = session_data["id"]
    assert session_data["verification_status"] == "client_reported"
    assert session_data["raw_score"] == 25.0

    # Step 2a: Coach CANNOT self-assign (IDOR protection) -> 403
    self_assign_res = client.post(
        "/api/v1/coach/assignments",
        json={"coach_id": coach_id, "athlete_id": athlete_id},
        headers={"X-Dev-User-Id": coach_id, "X-Dev-Role": "coach"}
    )
    assert self_assign_res.status_code == 403

    # Step 2b: Admin assigns athlete to coach
    assign_res = client.post(
        "/api/v1/coach/assignments",
        json={"coach_id": coach_id, "athlete_id": athlete_id},
        headers={"X-Dev-User-Id": "admin_assigner", "X-Dev-Role": "admin"}
    )
    assert assign_res.status_code == 201

    # Step 3: Coach lists sessions and checks raw values
    list_res = client.get(
        f"/api/v1/coach/sessions?athlete_id={athlete_id}",
        headers={"X-Dev-User-Id": coach_id, "X-Dev-Role": "coach"}
    )
    assert list_res.status_code == 200
    sessions = list_res.json()
    assert len(sessions) >= 1
    target = next(s for s in sessions if s["id"] == session_id)
    assert target["raw_score"] == 25.0
    assert target["verification_status"] == "client_reported"

    # Step 4: Short reason (< 3 chars) is rejected with 422
    short_res = client.post(
        f"/api/v1/coach/sessions/{session_id}/verify",
        json={"status": "verified", "decision_reason": "ok"},
        headers={"X-Dev-User-Id": coach_id, "X-Dev-Role": "coach"}
    )
    assert short_res.status_code == 422

    # Step 5: Coach approves with valid mandatory reason and calibrated score
    verify_payload = {
        "status": "verified",
        "decision_reason": "Verified full hip depth on all 25 reps with standard vertical posture.",
        "verified_score": 24.5,
        "notes": "Slight torso forward lean on final rep 25 accounted for."
    }
    verify_res = client.post(
        f"/api/v1/coach/sessions/{session_id}/verify",
        json=verify_payload,
        headers={"X-Dev-User-Id": coach_id, "X-Dev-Role": "coach"}
    )
    assert verify_res.status_code == 200
    verified_data = verify_res.json()
    assert verified_data["verification_status"] == "verified"
    # CRITICAL: raw_score is strictly preserved!
    assert verified_data["raw_score"] == 25.0
    assert len(verified_data["audits"]) == 1
    audit = verified_data["audits"][0]
    assert audit["reviewer_id"] == coach_id
    assert audit["previous_status"] == "client_reported"
    assert audit["new_status"] == "verified"
    assert audit["verified_score"] == 24.5

    # Step 6: Idempotent duplicate verification returns 200 without duplicate audit row
    dup_res = client.post(
        f"/api/v1/coach/sessions/{session_id}/verify",
        json=verify_payload,
        headers={"X-Dev-User-Id": coach_id, "X-Dev-Role": "coach"}
    )
    assert dup_res.status_code == 200
    assert len(dup_res.json()["audits"]) == 1


def test_coach_reject_workflow(client, db_session):
    """
    Tests coach rejecting an invalid trial with a reason.
    """
    import uuid
    import random
    from src.models.user import User

    coach_id = f"coach_{uuid.uuid4().hex[:6]}"
    athlete_id = f"athlete_{uuid.uuid4().hex[:6]}"
    client_sess_id = random.randint(1000000, 9999999)

    db_session.add(User(id=coach_id, email=f"{coach_id}@test.local", full_name="Test Coach Reject", role="coach"))
    db_session.commit()

    create_res = client.post(
        "/api/v1/assessments/sessions",
        json={
            "userId": athlete_id,
            "testId": "pushUps",
            "clientSessionId": client_sess_id,
            "rawScore": 10.0,
            "repCount": 10,
            "validReps": 10,
            "invalidReps": 0,
            "durationSeconds": 20.0,
        },
        headers={"X-Dev-User-Id": athlete_id, "X-Dev-Role": "athlete"}
    )
    assert create_res.status_code == 201
    session_id = create_res.json()["id"]

    # Admin assigns athlete to coach
    assign_res = client.post(
        "/api/v1/coach/assignments",
        json={"coach_id": coach_id, "athlete_id": athlete_id},
        headers={"X-Dev-User-Id": "admin_assigner", "X-Dev-Role": "admin"}
    )
    assert assign_res.status_code == 201

    # Reject
    reject_res = client.post(
        f"/api/v1/coach/sessions/{session_id}/verify",
        json={
            "status": "rejected",
            "decision_reason": "Camera angle obstructed; athlete body partially out of frame during trials.",
        },
        headers={"X-Dev-User-Id": coach_id, "X-Dev-Role": "coach"}
    )
    assert reject_res.status_code == 200
    assert reject_res.json()["verification_status"] == "rejected"
    assert reject_res.json()["audits"][0]["new_status"] == "rejected"


def test_coach_dashboard_stats_endpoint(client):
    """
    Verifies that GET /api/v1/coach/dashboard-stats computes real aggregations.
    """
    res = client.get(
        "/api/v1/coach/dashboard-stats",
        headers={"X-Dev-User-Id": "coach_supervisor_001", "X-Dev-Role": "coach"}
    )
    assert res.status_code == 200
    data = res.json()
    assert "total_assigned_athletes" in data
    assert "pending_reviews" in data
    assert "verified_sessions" in data
    assert "flagged_sessions" in data
    assert "activity_7d" in data
    assert isinstance(data["activity_7d"], list)
    assert len(data["activity_7d"]) == 7


def test_coach_athletes_directory_and_profile_endpoints(client, db_session):
    """
    Verifies that athlete directory and profile endpoints return enriched athlete models.
    """
    from src.models.coach_assignment import CoachAthleteAssignment
    from src.models.user import User

    coach = User(id="coach_supervisor_001", email="sup@test.local", full_name="Supervisor Coach", role="coach")
    athlete = User(id="ATH-4091", email="aarav@test.local", full_name="Aarav Sharma", role="athlete", primary_sport="Athletics")
    db_session.add_all([coach, athlete])
    db_session.commit()
    db_session.add(CoachAthleteAssignment(coach_id=coach.id, athlete_id=athlete.id, is_active=True))
    db_session.commit()

    # Directory
    dir_res = client.get(
        "/api/v1/coach/athletes/directory",
        headers={"X-Dev-User-Id": "coach_supervisor_001", "X-Dev-Role": "coach"}
    )
    assert dir_res.status_code == 200
    roster = dir_res.json()
    assert isinstance(roster, list)
    assert len(roster) > 0
    assert any(a["id"] == "ATH-4091" for a in roster)

    # Profile for Aarav Sharma
    prof_res = client.get(
        "/api/v1/coach/athletes/ATH-4091/profile",
        headers={"X-Dev-User-Id": "coach_supervisor_001", "X-Dev-Role": "coach"}
    )
    assert prof_res.status_code == 200
    prof = prof_res.json()
    assert prof["id"] == "ATH-4091"
    assert prof["full_name"] == "Aarav Sharma"
    assert "recent_sessions" in prof
    assert "radar_metrics" in prof

