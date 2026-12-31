def test_create_assessment_session_success(client, auth_headers):
    """
    Verifies valid assessment session ingestion.
    Assures:
      - Returns 201 Created
      - Correctly maps raw scores and repetitions
      - Sets verification_status strictly to 'client_reported' (NEVER fake verified)
    """
    payload = {
        "test_id": "squats",
        "raw_score": 24.0,
        "client_session_id": 101,
        "rep_count": 25,
        "valid_reps": 24,
        "invalid_reps": 1,
        "duration_seconds": 30.0,
        "feedback": "Deep parallel knee bend",
        "client_metadata": {
            "minKneeAngle": 84.5,
            "cadenceSpm": 48
        },
        "video_uri": "file:///data/user/0/com.sportsai/cache/squats_trial_101.mp4",
        "client_timestamp": "2026-10-23T14:00:00Z"
    }

    response = client.post("/api/v1/assessments/sessions", json=payload, headers=auth_headers)
    assert response.status_code == 201
    data = response.json()

    assert data["test_id"] == "squats"
    assert data["raw_score"] == 24.0
    assert data["rep_count"] == 25
    assert data["valid_reps"] == 24
    assert data["invalid_reps"] == 1
    assert data["duration_seconds"] == 30.0
    assert data["client_session_id"] == 101
    assert data["verification_status"] == "client_reported"
    assert data["is_duplicate"] is False
    assert data["user_id"] == "athlete_test_01"


def test_create_assessment_session_camelcase_client_payload(client, auth_headers):
    """
    Verifies that payloads formatted with mobile app's camelCase keys
    (e.g. from CameraScreen or SessionModel) are normalized properly.
    """
    payload = {
        "testId": "standingLongJump",
        "score": 2.45,
        "clientSessionId": 202,
        "repCount": 1,
        "validReps": 1,
        "duration": 3.2,
        "feedback": "Excellent forward stick",
        "metadata": '{"takeoffAngle": 42.1}'
    }

    response = client.post("/api/v1/assessments/sessions", json=payload, headers=auth_headers)
    assert response.status_code == 201
    data = response.json()

    assert data["test_id"] == "standingLongJump"
    assert data["raw_score"] == 2.45
    assert data["client_session_id"] == 202
    assert data["duration_seconds"] == 3.2
    assert data["client_metadata"] == {"takeoffAngle": 42.1}


def test_idempotent_duplicate_session_ingestion(client, auth_headers, db_session):
    """
    Verifies that when a mobile client retries syncing an offline session
    with the same client_session_id, it returns 200 OK with is_duplicate=True
    without creating a duplicate row in the database.
    """
    payload = {
        "test_id": "pushUps",
        "raw_score": 45.0,
        "client_session_id": 303,
        "duration_seconds": 60.0
    }

    # First attempt -> 201 Created
    first_res = client.post("/api/v1/assessments/sessions", json=payload, headers=auth_headers)
    assert first_res.status_code == 201
    first_id = first_res.json()["id"]

    # Second attempt (offline queue retry) -> 200 OK with is_duplicate=True
    second_res = client.post("/api/v1/assessments/sessions", json=payload, headers=auth_headers)
    assert second_res.status_code == 200
    second_data = second_res.json()
    assert second_data["id"] == first_id
    assert second_data["is_duplicate"] is True

    # Confirm only 1 row exists in the database
    from src.models.assessment_session import AssessmentSession
    count = db_session.query(AssessmentSession).filter(
        AssessmentSession.user_id == "athlete_test_01",
        AssessmentSession.client_session_id == 303
    ).count()
    assert count == 1


def test_unknown_test_id_returns_400(client, auth_headers):
    """
    Verifies that submitting an invalid or uncataloged test_id returns 400 Bad Request.
    """
    payload = {
        "test_id": "non_existent_exercise_xyz",
        "raw_score": 10.0,
        "duration_seconds": 15.0
    }
    response = client.post("/api/v1/assessments/sessions", json=payload, headers=auth_headers)
    assert response.status_code == 400
    assert "unknown or inactive test_id" in response.json()["detail"].lower()


def test_negative_duration_returns_422(client, auth_headers):
    """
    Verifies that schema validation rejects impossible physical values like negative duration.
    """
    payload = {
        "test_id": "squats",
        "raw_score": 10.0,
        "duration_seconds": -5.0
    }
    response = client.post("/api/v1/assessments/sessions", json=payload, headers=auth_headers)
    assert response.status_code == 422


def test_user_id_cannot_be_spoofed(client, auth_headers):
    """
    Verifies that passing a different 'userId' or 'user_id' in the JSON body
    is strictly ignored and the session is bound to the authenticated user.
    """
    payload = {
        "test_id": "thirtyMeterSprint",
        "raw_score": 4.15,
        "duration_seconds": 4.15,
        "userId": "victim_athlete_999",
        "user_id": "victim_athlete_999"
    }

    response = client.post("/api/v1/assessments/sessions", json=payload, headers=auth_headers)
    assert response.status_code == 201
    data = response.json()
    assert data["user_id"] == "athlete_test_01"
    assert data["user_id"] != "victim_athlete_999"


def test_session_ownership_isolation(client, auth_headers, other_user_auth_headers):
    """
    Verifies that Athlete 2 cannot read Athlete 1's private session details.
    """
    # Athlete 1 creates a session
    create_res = client.post("/api/v1/assessments/sessions", json={
        "test_id": "verticalJump",
        "raw_score": 62.0,
        "duration_seconds": 2.5
    }, headers=auth_headers)
    session_id = create_res.json()["id"]

    # Athlete 1 can view it -> 200 OK
    view_res_1 = client.get(f"/api/v1/assessments/sessions/{session_id}", headers=auth_headers)
    assert view_res_1.status_code == 200

    # Athlete 2 tries to view Athlete 1's session -> 403 Forbidden
    view_res_2 = client.get(f"/api/v1/assessments/sessions/{session_id}", headers=other_user_auth_headers)
    assert view_res_2.status_code == 403


def test_list_athlete_sessions(client, auth_headers):
    """
    Verifies listing past sessions for the authenticated athlete with optional filtering.
    """
    client.post("/api/v1/assessments/sessions", json={
        "test_id": "squats",
        "raw_score": 20.0,
        "duration_seconds": 30.0
    }, headers=auth_headers)

    client.post("/api/v1/assessments/sessions", json={
        "test_id": "pushUps",
        "raw_score": 30.0,
        "duration_seconds": 60.0
    }, headers=auth_headers)

    list_res = client.get("/api/v1/assessments/sessions", headers=auth_headers)
    assert list_res.status_code == 200
    sessions = list_res.json()
    assert len(sessions) >= 2

    # Filter by test_id
    squat_res = client.get("/api/v1/assessments/sessions?test_id=squats", headers=auth_headers)
    assert squat_res.status_code == 200
    squat_sessions = squat_res.json()
    assert len(squat_sessions) >= 1
    assert all(s["test_id"] == "squats" for s in squat_sessions)


def test_get_nonexistent_session_returns_404(client, auth_headers):
    """
    Verifies that requesting a non-existent session returns 404.
    """
    res = client.get("/api/v1/assessments/sessions/non_existent_uuid_999", headers=auth_headers)
    assert res.status_code == 404
    assert "not found" in res.json()["detail"].lower()


def test_reusing_client_session_id_with_conflicting_payload_returns_409(client, auth_headers):
    """
    Verifies that reusing the same client_session_id for a different test or score
    raises 409 Conflict instead of silently misrepresenting data.
    """
    # 1. Post initial squats trial with client_session_id=500
    res1 = client.post("/api/v1/assessments/sessions", json={
        "test_id": "squats",
        "raw_score": 22.0,
        "client_session_id": 500,
        "duration_seconds": 30.0
    }, headers=auth_headers)
    assert res1.status_code == 201

    # 2. Conflicting attempt: Reusing client_session_id=500 for a completely different test (verticalJump)
    res2 = client.post("/api/v1/assessments/sessions", json={
        "test_id": "verticalJump",
        "raw_score": 65.0,
        "client_session_id": 500,
        "duration_seconds": 2.5
    }, headers=auth_headers)
    assert res2.status_code == 409
    assert "already used for test 'squats'" in res2.json()["detail"]


def test_negative_score_for_non_flexibility_test_rejected(client, auth_headers):
    """
    Verifies that negative raw_score is rejected for tests where negative scores are impossible.
    """
    res = client.post("/api/v1/assessments/sessions", json={
        "test_id": "squats",
        "raw_score": -10.0,
        "duration_seconds": 30.0
    }, headers=auth_headers)
    assert res.status_code == 422


def test_negative_score_allowed_for_flexibility_test(client, auth_headers):
    """
    Verifies that Sit & Reach (flexibilityTest) allows negative scores (e.g. -4 cm short of toe line).
    """
    res = client.post("/api/v1/assessments/sessions", json={
        "test_id": "flexibilityTest",
        "raw_score": -4.5,
        "duration_seconds": 5.0
    }, headers=auth_headers)
    assert res.status_code == 201
    assert res.json()["raw_score"] == -4.5


def test_client_session_uuid_idempotency_and_preservation(client, auth_headers):
    """
    Verifies that globally unique UUID strings (Phase 3 requirement)
    can be used as clientSessionId, are preserved verbatim, and support idempotent retries.
    """
    uuid_client_id = "f47ac10b-58cc-4372-a567-0e02b2c3d479"
    payload = {
        "test_id": "verticalJump",
        "raw_score": 58.5,
        "client_session_id": uuid_client_id,
        "duration_seconds": 4.0
    }

    # First attempt -> 201 Created
    res1 = client.post("/api/v1/assessments/sessions", json=payload, headers=auth_headers)
    assert res1.status_code == 201
    data1 = res1.json()
    assert data1["client_session_id"] == uuid_client_id
    assert data1["is_duplicate"] is False

    # Second attempt (offline queue retry with same UUID) -> 200 OK with is_duplicate=True
    res2 = client.post("/api/v1/assessments/sessions", json=payload, headers=auth_headers)
    assert res2.status_code == 200
    data2 = res2.json()
    assert data2["id"] == data1["id"]
    assert data2["client_session_id"] == uuid_client_id
    assert data2["is_duplicate"] is True


def test_cross_account_history_isolation(client):
    """
    Verifies that User B cannot retrieve User A's session history (Phase 2 requirement).
    """
    user_a_headers = {"Authorization": "Bearer mock-token-user_alpha"}
    user_b_headers = {"Authorization": "Bearer mock-token-user_beta"}

    # User A creates a session
    res_a = client.post("/api/v1/assessments/sessions", json={
        "test_id": "pushUps",
        "raw_score": 30.0,
        "client_session_id": "uuid-user-a-sess-1",
        "duration_seconds": 60.0
    }, headers=user_a_headers)
    assert res_a.status_code == 201
    session_a_id = res_a.json()["id"]

    # User B queries their own history -> must NOT contain User A's session
    res_b_list = client.get("/api/v1/assessments/sessions", headers=user_b_headers)
    assert res_b_list.status_code == 200
    b_session_ids = [s["id"] for s in res_b_list.json()]
    assert session_a_id not in b_session_ids

    # User B attempts to access User A's session by ID -> 403 Forbidden
    res_b_single = client.get(f"/api/v1/assessments/sessions/{session_a_id}", headers=user_b_headers)
    assert res_b_single.status_code == 403



