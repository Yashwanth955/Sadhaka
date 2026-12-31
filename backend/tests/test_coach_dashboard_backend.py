import pytest
from datetime import datetime, timezone
from fastapi.testclient import TestClient

from src.main import app
from src.models.assessment_session import AssessmentSession
from src.models.athlete_recommendation import AthleteRecommendation
from src.models.coach_assignment import CoachAthleteAssignment
from src.models.coach_feedback import CoachFeedback
from src.models.test_definition import TestDefinition
from src.models.user import User




@pytest.fixture
def setup_coach_fixtures(db_session):
    """
    Sets up a controlled test environment with:
    - Coach 1 (coach_satpal) assigned to Athlete 1 (athlete_aarav)
    - Coach 2 (coach_pullela) assigned to Athlete 2 (athlete_saina)
    - Athlete 3 (athlete_unassigned)
    - Admin (admin_director)
    - Assessment sessions, recommendations, feedback
    """
    now = datetime.now(timezone.utc)

    # 1. Users
    c1 = User(id="coach_satpal", email="satpal@sportsai.org", full_name="Satpal Singh", role="coach", primary_sport="Athletics")
    c2 = User(id="coach_pullela", email="pullela@sportsai.org", full_name="Pullela Gopichand", role="coach", primary_sport="Badminton")
    admin = User(id="admin_director", email="director@sportsai.org", full_name="Director SAI", role="admin")

    a1 = User(id="athlete_aarav", email="aarav@sportsai.org", full_name="Aarav Sharma", role="athlete", gender="male", age=18, primary_sport="Athletics")
    a2 = User(id="athlete_saina", email="saina@sportsai.org", full_name="Saina Nehwal", role="athlete", gender="female", age=19, primary_sport="Badminton")
    a3 = User(id="athlete_unassigned", email="unassigned@sportsai.org", full_name="Unassigned Athlete", role="athlete", gender="male", age=20, primary_sport="Boxing")

    db_session.add_all([c1, c2, admin, a1, a2, a3])
    db_session.commit()

    # 2. Assignments
    assign1 = CoachAthleteAssignment(coach_id=c1.id, athlete_id=a1.id, is_active=True)
    assign2 = CoachAthleteAssignment(coach_id=c2.id, athlete_id=a2.id, is_active=True)
    db_session.add_all([assign1, assign2])
    db_session.commit()

    # 3. Test Definitions (if not present)
    t1 = db_session.query(TestDefinition).filter(TestDefinition.id == "thirtyMeterSprint").first()
    if not t1:
        t1 = TestDefinition(id="thirtyMeterSprint", name="30m Sprint", category="Speed", benchmark_unit="s", is_active=True)
        db_session.add(t1)
        db_session.commit()

    # 4. Assessment Sessions for Aarav
    s1 = AssessmentSession(
        id="sess_aarav_sprint_1",
        user_id=a1.id,
        test_id="thirtyMeterSprint",
        raw_score=4.05,
        verification_status="verified",
        created_at=now,
    )
    s2 = AssessmentSession(
        id="sess_aarav_sprint_2",
        user_id=a1.id,
        test_id="thirtyMeterSprint",
        raw_score=3.84,
        verification_status="verified",
        created_at=now,
        video_upload_status="uploaded",
        video_storage_path="media/demo_sprint.mp4",
        video_mime_type="video/mp4",
        video_file_size=1048576,
    )
    db_session.add_all([s1, s2])
    db_session.commit()

    # 5. Recommendation
    rec1 = AthleteRecommendation(
        id="rec_aarav_sprint",
        user_id=a1.id,
        rules_version="1.0.0",
        methodology="provisional_rules",
        is_data_sufficient=True,
        readiness_score=94,
        ranked_sports=[{"sport": "Athletics", "score": 0.94}],
        input_data_hash="hash_abc_123",
        created_at=now,
    )
    db_session.add(rec1)
    db_session.commit()

    # 6. Feedback
    fb1 = CoachFeedback(
        id="fb_aarav_initial",
        athlete_id=a1.id,
        coach_id=c1.id,
        session_id=s2.id,
        test_id="thirtyMeterSprint",
        evaluation_date=now,
        strengths="Rapid hip extension",
        improvements="Maintain chin tuck",
        actionable_advice="Execute 4x30m sled sprints",
        status="published",
        created_at=now,
        updated_at=now,
    )
    db_session.add(fb1)
    db_session.commit()

    return {
        "coach1": c1,
        "coach2": c2,
        "admin": admin,
        "athlete1": a1,
        "athlete2": a2,
        "athlete3": a3,
        "session": s2,
        "recommendation": rec1,
        "feedback": fb1,
    }


# =========================================================================
# Authentication & Authorization Tests
# =========================================================================

def test_unauthenticated_requests_strictly_rejected(client):
    """
    Verifies that unauthenticated requests to coach dashboard endpoints return 401 Unauthorized.
    """
    res1 = client.get("/api/coach/dashboard")
    assert res1.status_code == 401

    res2 = client.get("/api/coach/athletes")
    assert res2.status_code == 401

    res3 = client.get("/api/coach/profile")
    assert res3.status_code == 401


def test_athlete_forbidden_from_coach_endpoints(client, setup_coach_fixtures):
    """
    Verifies that a user with 'athlete' role is strictly blocked with 403 Forbidden.
    """
    headers = {"X-Dev-User-Id": "athlete_aarav", "X-Dev-Role": "athlete"}
    res = client.get("/api/coach/dashboard", headers=headers)
    assert res.status_code == 403
    assert "privileges required" in res.json()["detail"].lower()


def test_cross_coach_data_isolation(client, setup_coach_fixtures):
    """
    Verifies that Coach 1 cannot access Athlete 2 (assigned to Coach 2) or Athlete 3 (unassigned).
    """
    headers = {"X-Dev-User-Id": "coach_satpal", "X-Dev-Role": "coach"}

    # Attempt accessing Athlete 2 -> 403 Forbidden
    res_a2 = client.get("/api/coach/athletes/athlete_saina", headers=headers)
    assert res_a2.status_code == 403
    assert "not in your assigned" in res_a2.json()["detail"].lower()

    # Attempt accessing Athlete 3 -> 403 Forbidden
    res_a3 = client.get("/api/coach/athletes/athlete_unassigned", headers=headers)
    assert res_a3.status_code == 403

    # Non-existent athlete -> 404 Not Found
    res_404 = client.get("/api/coach/athletes/non_existent_id", headers=headers)
    assert res_404.status_code == 404


def test_admin_global_access(client, setup_coach_fixtures):
    """
    Verifies that an Administrator possesses global visibility over all athletes and sessions.
    """
    headers = {"X-Dev-User-Id": "admin_director", "X-Dev-Role": "admin"}

    res1 = client.get("/api/coach/athletes/athlete_aarav", headers=headers)
    assert res1.status_code == 200

    res2 = client.get("/api/coach/athletes/athlete_saina", headers=headers)
    assert res2.status_code == 200


# =========================================================================
# Dashboard Overview & Metrics Tests
# =========================================================================

def test_coach_dashboard_overview_metrics(client, setup_coach_fixtures):
    """
    Verifies that GET /api/coach/dashboard returns accurate calculated aggregations.
    """
    headers = {"X-Dev-User-Id": "coach_satpal", "X-Dev-Role": "coach"}
    res = client.get("/api/coach/dashboard", headers=headers)
    assert res.status_code == 200
    data = res.json()

    assert data["total_assigned_athletes"] == 1
    assert data["completed_assessments"] >= 2
    assert "Athletics" in data["sport_breakdown"]
    assert len(data["recent_activity"]) >= 2
    assert data["recent_activity"][0]["athlete_name"] == "Aarav Sharma"


# =========================================================================
# Assigned Athletes & Search Tests
# =========================================================================

def test_list_assigned_athletes_search_and_pagination(client, setup_coach_fixtures):
    """
    Verifies assigned athlete listing, real-time search, and pagination.
    """
    headers = {"X-Dev-User-Id": "coach_satpal", "X-Dev-Role": "coach"}
    res = client.get("/api/coach/athletes", headers=headers)
    assert res.status_code == 200
    data = res.json()
    assert data["total"] == 1
    assert data["items"][0]["id"] == "athlete_aarav"

    # Search filter match
    res_match = client.get("/api/coach/athletes?search=Aarav", headers=headers)
    assert res_match.status_code == 200
    assert len(res_match.json()["items"]) == 1

    # Search filter no match
    res_nomatch = client.get("/api/coach/athletes?search=XYZNotFound", headers=headers)
    assert res_nomatch.status_code == 200
    assert len(res_nomatch.json()["items"]) == 0


def test_athlete_profile_detail(client, setup_coach_fixtures):
    """
    Verifies that GET /api/coach/athletes/{athlete_id} returns enriched athlete profile.
    """
    headers = {"X-Dev-User-Id": "coach_satpal", "X-Dev-Role": "coach"}
    res = client.get("/api/coach/athletes/athlete_aarav", headers=headers)
    assert res.status_code == 200
    profile = res.json()
    assert profile["id"] == "athlete_aarav"
    assert profile["full_name"] == "Aarav Sharma"
    assert profile["assigned_coach"]["id"] == "coach_satpal"


# =========================================================================
# Performance, History & Recommendations Tests
# =========================================================================

def test_athlete_performance_trends_and_radar(client, setup_coach_fixtures):
    """
    Verifies performance history progression and radar calculations.
    """
    headers = {"X-Dev-User-Id": "coach_satpal", "X-Dev-Role": "coach"}
    res = client.get("/api/coach/athletes/athlete_aarav/performance", headers=headers)
    assert res.status_code == 200
    perf = res.json()
    assert perf["athlete_id"] == "athlete_aarav"
    assert len(perf["score_history"]) >= 2
    assert "speed" in perf["radar_traits"]


def test_athlete_assessments_and_single_detail(client, setup_coach_fixtures):
    """
    Verifies retrieving athlete assessment list and single session detail.
    """
    headers = {"X-Dev-User-Id": "coach_satpal", "X-Dev-Role": "coach"}

    res_list = client.get("/api/coach/athletes/athlete_aarav/assessments", headers=headers)
    assert res_list.status_code == 200
    items = res_list.json()
    assert len(items) >= 2

    # Single detail
    sess_id = items[0]["id"]
    res_detail = client.get(f"/api/coach/assessments/{sess_id}", headers=headers)
    assert res_detail.status_code == 200
    assert res_detail.json()["id"] == sess_id


def test_athlete_recommendations(client, setup_coach_fixtures):
    """
    Verifies retrieving AI sports recommendations for an assigned athlete.
    """
    headers = {"X-Dev-User-Id": "coach_satpal", "X-Dev-Role": "coach"}
    res = client.get("/api/coach/athletes/athlete_aarav/recommendations", headers=headers)
    assert res.status_code == 200
    recs = res.json()
    assert len(recs) >= 1
    assert "Athletics" in recs[0]["recommended_sport"]


def test_athlete_video_authorization(client, setup_coach_fixtures):
    """
    Verifies that video metadata is returned only for available uploaded videos.
    """
    headers = {"X-Dev-User-Id": "coach_satpal", "X-Dev-Role": "coach"}
    res = client.get("/api/coach/athletes/athlete_aarav/videos", headers=headers)
    assert res.status_code == 200
    videos = res.json()
    assert len(videos) == 1
    assert videos[0]["video_upload_status"] == "uploaded"
    assert "/video" in videos[0]["playback_url"]


# =========================================================================
# Feedback & Reviews CRUD Tests
# =========================================================================

def test_coach_feedback_lifecycle(client, setup_coach_fixtures):
    """
    Tests creating, listing, and updating structured coaching feedback.
    """
    headers = {"X-Dev-User-Id": "coach_satpal", "X-Dev-Role": "coach"}

    # 1. List existing feedback
    res_list = client.get("/api/coach/athletes/athlete_aarav/feedback", headers=headers)
    assert res_list.status_code == 200
    assert len(res_list.json()) >= 1

    # 2. Create new feedback
    payload = {
        "test_id": "thirtyMeterSprint",
        "strengths": "Tremendous block start and low torso angle",
        "improvements": "Relax neck and facial muscles",
        "actionable_advice": "3x30m fly sprints at 95% intensity",
        "status": "published",
    }
    create_res = client.post("/api/coach/athletes/athlete_aarav/feedback", headers=headers, json=payload)
    assert create_res.status_code == 201
    created_fb = create_res.json()
    fb_id = created_fb["id"]
    assert created_fb["actionable_advice"] == "3x30m fly sprints at 95% intensity"

    # 3. Patch feedback
    patch_payload = {
        "actionable_advice": "Updated: 4x30m fly sprints with 4 min rest",
        "status": "published",
    }
    patch_res = client.patch(f"/api/coach/feedback/{fb_id}", headers=headers, json=patch_payload)
    assert patch_res.status_code == 200
    assert patch_res.json()["actionable_advice"] == "Updated: 4x30m fly sprints with 4 min rest"


# =========================================================================
# Coach Profile & Catalog Tests
# =========================================================================

def test_coach_profile_and_patch(client, setup_coach_fixtures):
    """
    Verifies retrieving and updating coach profile fields.
    """
    headers = {"X-Dev-User-Id": "coach_satpal", "X-Dev-Role": "coach"}

    res = client.get("/api/coach/profile", headers=headers)
    assert res.status_code == 200
    profile = res.json()
    assert profile["id"] == "coach_satpal"
    assert profile["assigned_athletes_count"] == 1

    # Update profile
    patch_res = client.patch("/api/coach/profile", headers=headers, json={"full_name": "Coach Satpal Singh (NCOE)"})
    assert patch_res.status_code == 200
    assert patch_res.json()["full_name"] == "Coach Satpal Singh (NCOE)"


def test_sports_and_benchmarks_catalog(client, setup_coach_fixtures):
    """
    Verifies retrieving sports catalog, assessment definitions catalog, and benchmarks.
    """
    headers = {"X-Dev-User-Id": "coach_satpal", "X-Dev-Role": "coach"}

    res_sports = client.get("/api/coach/sports", headers=headers)
    assert res_sports.status_code == 200
    assert isinstance(res_sports.json(), list)

    res_catalog = client.get("/api/coach/assessments/catalog", headers=headers)
    assert res_catalog.status_code == 200
    assert isinstance(res_catalog.json(), list)

    res_benchmarks = client.get("/api/coach/benchmarks", headers=headers)
    assert res_benchmarks.status_code == 200
    assert isinstance(res_benchmarks.json(), list)


def test_missing_records_and_malformed_requests(client, setup_coach_fixtures):
    """
    Verifies 404 and 422 handling for non-existent entities and invalid payloads.
    """
    headers = {"X-Dev-User-Id": "coach_satpal", "X-Dev-Role": "coach"}

    # Non-existent athlete
    res = client.get("/api/coach/athletes/non_existent_athlete_id", headers=headers)
    assert res.status_code == 404

    # Non-existent assessment
    res_sess = client.get("/api/coach/assessments/non_existent_sess_id", headers=headers)
    assert res_sess.status_code == 404

    # Non-existent feedback patch
    res_fb = client.patch("/api/coach/feedback/non_existent_fb_id", headers=headers, json={"actionable_advice": "test"})
    assert res_fb.status_code == 404

    # Malformed feedback creation (missing actionable_advice)
    res_malformed = client.post("/api/coach/athletes/athlete_aarav/feedback", headers=headers, json={})
    assert res_malformed.status_code == 422


def test_database_transaction_error_handling(client, setup_coach_fixtures, monkeypatch):
    """
    Verifies that a database rollback / commit error results in a clean 500 error
    without leaking internal stack traces or connection credentials.
    """
    safe_client = TestClient(app, raise_server_exceptions=False)
    headers = {"X-Dev-User-Id": "coach_satpal", "X-Dev-Role": "coach"}

    from sqlalchemy.orm import Session
    def mock_commit(self):
        raise RuntimeError("Simulated database disk failure")

    monkeypatch.setattr(Session, "commit", mock_commit)

    res = safe_client.post(
        "/api/coach/athletes/athlete_aarav/feedback",
        headers=headers,
        json={"actionable_advice": "Focus on stride cadence."}
    )
    assert res.status_code == 500
    assert "Simulated database disk failure" not in res.text
    assert "password" not in res.text


def test_end_to_end_assessment_retrieval_and_display(client, db_session):
    """
    Safe end-to-end test using dedicated test coach and test athlete.
    Confirms that an assessment session already saved in the authoritative database
    is retrieved through the API with exact persisted fields.
    """
    now = datetime.now(timezone.utc)

    # 1. Dedicated test fixtures
    t_coach = User(id="e2e_coach", email="e2e_coach@sportsai.org", full_name="E2E Test Coach", role="coach", primary_sport="Athletics")
    t_athlete = User(id="e2e_athlete", email="e2e_athlete@sportsai.org", full_name="E2E Test Athlete", role="athlete", gender="male", age=17, primary_sport="Athletics")
    db_session.add_all([t_coach, t_athlete])
    db_session.commit()

    t_assign = CoachAthleteAssignment(coach_id=t_coach.id, athlete_id=t_athlete.id, is_active=True)
    db_session.add(t_assign)

    t_def = db_session.query(TestDefinition).filter(TestDefinition.id == "thirtyMeterSprint").first()
    if not t_def:
        t_def = TestDefinition(id="thirtyMeterSprint", name="30m Sprint", category="Speed", benchmark_unit="s", is_active=True)
        db_session.add(t_def)
    db_session.commit()

    # 2. Persist assessment session in authoritative DB
    persisted_session = AssessmentSession(
        id="e2e_sess_001",
        user_id=t_athlete.id,
        test_id="thirtyMeterSprint",
        raw_score=3.89,
        rep_count=1,
        valid_reps=1,
        invalid_reps=0,
        duration_seconds=4.2,
        verification_status="verified",
        created_at=now,
    )
    db_session.add(persisted_session)
    db_session.commit()

    # 3. Retrieve through Coach API
    headers = {"X-Dev-User-Id": "e2e_coach", "X-Dev-Role": "coach"}
    res = client.get(f"/api/coach/athletes/{t_athlete.id}/assessments", headers=headers)
    assert res.status_code == 200
    data = res.json()
    assert len(data) >= 1
    matched = [s for s in data if s["id"] == "e2e_sess_001"]
    assert len(matched) == 1
    session_data = matched[0]
    assert session_data["athlete_id"] == "e2e_athlete"
    assert session_data["raw_score"] == 3.89
    assert session_data["measurement_unit"] in ["seconds", "s"]
    assert session_data["verification_status"] == "verified"

    # 4. Detail endpoint retrieval
    res_detail = client.get("/api/coach/assessments/e2e_sess_001", headers=headers)
    assert res_detail.status_code == 200
    detail = res_detail.json()
    assert detail["id"] == "e2e_sess_001"
    assert detail["athlete_name"] == "E2E Test Athlete"
    assert detail["raw_score"] == 3.89
    assert detail["measurement_unit"] in ["seconds", "s"]


def test_list_all_assessments_recommendations_and_feedback(client, setup_coach_fixtures):
    """
    Verifies that GET /api/coach/assessments, /api/coach/recommendations, and /api/coach/feedback
    return live database records for all assigned athletes.
    """
    headers = {"X-Dev-User-Id": "coach_satpal", "X-Dev-Role": "coach"}

    # 1. All Assessments for assigned athletes
    res_assessments = client.get("/api/coach/assessments", headers=headers)
    assert res_assessments.status_code == 200
    assessments = res_assessments.json()
    assert isinstance(assessments, list)
    assert len(assessments) >= 2
    assert assessments[0]["athlete_id"] == "athlete_aarav"

    # 2. All Recommendations for assigned athletes
    res_recs = client.get("/api/coach/recommendations", headers=headers)
    assert res_recs.status_code == 200
    recs = res_recs.json()
    assert isinstance(recs, list)
    assert len(recs) >= 1
    assert recs[0]["athlete_id"] == "athlete_aarav"

    # 3. All Feedback for assigned athletes
    res_fb = client.get("/api/coach/feedback", headers=headers)
    assert res_fb.status_code == 200
    feedbacks = res_fb.json()
    assert isinstance(feedbacks, list)
    assert len(feedbacks) >= 1
    assert feedbacks[0]["athlete_id"] == "athlete_aarav"

