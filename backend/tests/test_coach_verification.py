import pytest
from src.models.assessment_session import AssessmentSession
from src.models.coach_assignment import CoachAthleteAssignment
from src.models.user import User
from src.models.verification_audit import VerificationAudit


def test_athlete_cannot_access_coach_endpoints(client):
    """
    Verifies that a user with 'athlete' role is forbidden from accessing /coach/* endpoints.
    """
    headers = {
        "X-Dev-User-Id": "athlete_ramesh",
        "X-Dev-Role": "athlete",
    }
    response = client.get("/api/v1/coach/sessions", headers=headers)
    assert response.status_code == 403
    assert "privileges required" in response.json()["detail"].lower()


def test_athlete_cannot_verify_own_session(client, db_session):
    """
    Verifies that an athlete cannot verify their own assessment session, even if they claim coach role.
    """
    # 1. Athlete creates a session
    athlete_headers = {"X-Dev-User-Id": "athlete_arjun", "X-Dev-Role": "athlete"}
    create_res = client.post(
        "/api/v1/assessments/sessions",
        headers=athlete_headers,
        json={"test_id": "pushUps", "raw_score": 40.0, "duration_seconds": 60.0},
    )
    assert create_res.status_code == 201
    session_id = create_res.json()["id"]

    # 2. Athlete attempts to verify their own session with spoofed dev coach role -> 403 forbidden
    self_verify_headers = {"X-Dev-User-Id": "athlete_arjun", "X-Dev-Role": "coach"}
    verify_res = client.post(
        f"/api/v1/coach/sessions/{session_id}/verify",
        headers=self_verify_headers,
        json={
            "status": "verified",
            "decision_reason": "I verified myself as valid.",
        },
    )
    assert verify_res.status_code == 403

    # 3. Even if user has coach role, they cannot verify their own session
    db_athlete = db_session.query(User).filter(User.id == "athlete_arjun").first()
    db_athlete.role = "coach"
    db_session.commit()

    coach_self_verify = client.post(
        f"/api/v1/coach/sessions/{session_id}/verify",
        headers={"X-Dev-User-Id": "athlete_arjun"},
        json={
            "status": "verified",
            "decision_reason": "I am a coach verifying my own session.",
        },
    )
    assert coach_self_verify.status_code == 403
    assert "prohibited from verifying their own" in coach_self_verify.json()["detail"].lower()


def test_unauthorized_coach_cannot_access_or_verify_unassigned_athlete(client):
    """
    Verifies that Coach A cannot view or verify sessions belonging to Athlete B if unassigned.
    """
    # 1. Athlete B creates session
    athlete_headers = {"X-Dev-User-Id": "athlete_deepa", "X-Dev-Role": "athlete"}
    create_res = client.post(
        "/api/v1/assessments/sessions",
        headers=athlete_headers,
        json={"test_id": "verticalJump", "raw_score": 58.0, "duration_seconds": 3.0},
    )
    assert create_res.status_code == 201
    session_id = create_res.json()["id"]

    # 2. Unassigned Coach attempts to get session detail
    unauthorized_coach_headers = {"X-Dev-User-Id": "coach_sharma", "X-Dev-Role": "coach"}
    get_res = client.get(f"/api/v1/coach/sessions/{session_id}", headers=unauthorized_coach_headers)
    assert get_res.status_code == 403
    assert "not authorized to access" in get_res.json()["detail"].lower()

    # 3. Unassigned Coach attempts to record verification
    verify_res = client.post(
        f"/api/v1/coach/sessions/{session_id}/verify",
        headers=unauthorized_coach_headers,
        json={"status": "verified", "decision_reason": "Attempting unauthorized review"},
    )
    assert verify_res.status_code == 403
    assert "not authorized to verify" in verify_res.json()["detail"].lower()


def test_coach_assignment_and_verification_lifecycle(client, db_session):
    """
    Full end-to-end test of the coach verification lifecycle:
      1. Athlete records session.
      2. Coach self-assignment is rejected (403); admin assigns athlete.
      3. Coach retrieves session with raw measurements.
      4. Coach records 'verified' decision with reason.
      5. Coach records secondary 'under_review' decision with justification.
      6. Audit trail is verified for immutability and raw measurements are preserved.
    """
    db_session.add(User(id="coach_kapoor", email="kapoor@test.local", full_name="Coach Kapoor", role="coach"))
    db_session.commit()

    # 1. Athlete records trial session
    athlete_headers = {"X-Dev-User-Id": "athlete_karan", "X-Dev-Role": "athlete"}
    create_res = client.post(
        "/api/v1/assessments/sessions",
        headers=athlete_headers,
        json={
            "test_id": "squats",
            "raw_score": 32.0,
            "rep_count": 32,
            "valid_reps": 30,
            "invalid_reps": 2,
            "duration_seconds": 45.0,
            "feedback": "Deep squat with clean parallel lockout.",
        },
    )
    assert create_res.status_code == 201
    session_id = create_res.json()["id"]

    # 2. Coach cannot self-assign; Admin assigns athlete
    coach_headers = {"X-Dev-User-Id": "coach_kapoor", "X-Dev-Role": "coach"}
    deny_res = client.post(
        "/api/v1/coach/assignments",
        headers=coach_headers,
        json={"coach_id": "coach_kapoor", "athlete_id": "athlete_karan"},
    )
    assert deny_res.status_code == 403

    admin_headers = {"X-Dev-User-Id": "referee_admin", "X-Dev-Role": "admin"}
    assign_res = client.post(
        "/api/v1/coach/assignments",
        headers=admin_headers,
        json={"coach_id": "coach_kapoor", "athlete_id": "athlete_karan"},
    )
    assert assign_res.status_code == 201
    assert assign_res.json()["athlete_id"] == "athlete_karan"

    # 3. Coach lists visible sessions and finds the trial
    list_res = client.get("/api/v1/coach/sessions", headers=coach_headers)
    assert list_res.status_code == 200
    sessions = list_res.json()
    assert any(s["id"] == session_id for s in sessions)

    # 4. Coach retrieves full details of the session
    detail_res = client.get(f"/api/v1/coach/sessions/{session_id}", headers=coach_headers)
    assert detail_res.status_code == 200
    detail = detail_res.json()
    assert detail["raw_score"] == 32.0
    assert detail["verification_status"] == "client_reported"
    assert len(detail["audits"]) == 0

    # 5. Coach records 'verified' decision
    verify_res = client.post(
        f"/api/v1/coach/sessions/{session_id}/verify",
        headers=coach_headers,
        json={
            "status": "verified",
            "decision_reason": "Video review confirms 30 reps reached 90 degrees knee flexion.",
            "verified_score": 30.0,
            "notes": "Invalidated 2 reps due to incomplete ascent lockout.",
        },
    )
    assert verify_res.status_code == 200
    verified_data = verify_res.json()
    assert verified_data["verification_status"] == "verified"
    assert len(verified_data["audits"]) == 1
    assert verified_data["audits"][0]["new_status"] == "verified"
    assert verified_data["audits"][0]["previous_status"] == "client_reported"
    assert verified_data["audits"][0]["reviewer_id"] == "coach_kapoor"

    # 6. Idempotent re-submission check
    dup_res = client.post(
        f"/api/v1/coach/sessions/{session_id}/verify",
        headers=coach_headers,
        json={
            "status": "verified",
            "decision_reason": "Video review confirms 30 reps reached 90 degrees knee flexion.",
            "verified_score": 30.0,
            "notes": "Invalidated 2 reps due to incomplete ascent lockout.",
        },
    )
    assert dup_res.status_code == 200
    assert len(dup_res.json()["audits"]) == 1  # No duplicate audit created

    # 7. Referee updates status to 'under_review' with reason
    review_res = client.post(
        f"/api/v1/coach/sessions/{session_id}/verify",
        headers=admin_headers,
        json={
            "status": "under_review",
            "decision_reason": "Dispute lodged regarding knee flexion calibration.",
        },
    )
    assert review_res.status_code == 200
    updated_data = review_res.json()
    assert updated_data["verification_status"] == "under_review"
    assert len(updated_data["audits"]) == 2

    # 8. Verify audit history endpoint
    audit_res = client.get(f"/api/v1/coach/sessions/{session_id}/audits", headers=coach_headers)
    assert audit_res.status_code == 200
    audits = audit_res.json()
    assert len(audits) == 2
    assert audits[0]["new_status"] == "under_review"
    assert audits[1]["new_status"] == "verified"

    # 9. Verify original raw measurements are completely preserved
    assert updated_data["raw_score"] == 32.0  # Original client reported score preserved
    assert updated_data["duration_seconds"] == 45.0
