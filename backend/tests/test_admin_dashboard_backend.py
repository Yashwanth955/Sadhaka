import pytest
from datetime import datetime, timezone

from src.models.assessment_session import AssessmentSession
from src.models.athlete_recommendation import AthleteRecommendation
from src.models.coach_assignment import CoachAthleteAssignment
from src.models.test_definition import TestDefinition
from src.models.user import User
from src.models.verification_audit import VerificationAudit


@pytest.fixture
def setup_admin_fixtures(db_session):
    now = datetime.now(timezone.utc)

    # 1. Users
    admin = User(id="admin_supervisor", email="admin@sportsai.org", full_name="National Director", role="admin")
    coach = User(id="coach_satpal", email="satpal@sportsai.org", full_name="Coach Satpal Singh", role="coach", primary_sport="Wrestling")
    athlete1 = User(id="ath_1", email="ath1@sportsai.org", full_name="Rohan Bopanna", role="athlete", primary_sport="Tennis", gender="male", age=22)
    athlete2 = User(id="ath_2", email="ath2@sportsai.org", full_name="Mary Kom", role="athlete", primary_sport="Boxing", gender="female", age=24)

    db_session.add_all([admin, coach, athlete1, athlete2])
    db_session.commit()

    # 2. Assignment
    assign = CoachAthleteAssignment(coach_id=coach.id, athlete_id=athlete1.id, is_active=True)
    db_session.add(assign)
    db_session.commit()

    # 3. Test Definitions
    t1 = db_session.query(TestDefinition).filter(TestDefinition.id == "vertical_jump").first()
    if not t1:
        t1 = TestDefinition(id="vertical_jump", name="Vertical Jump", category="Explosive Power", benchmark_unit="cm", is_active=True)
        db_session.add(t1)
        db_session.commit()

    # 4. Assessment Sessions
    s1 = AssessmentSession(
        id="session_admin_test_1",
        user_id=athlete1.id,
        test_id="vertical_jump",
        raw_score=52.5,
        rep_count=3,
        valid_reps=3,
        invalid_reps=0,
        duration_seconds=12.0,
        verification_status="under_review",
        video_upload_status="uploaded",
        created_at=now,
    )
    db_session.add(s1)
    db_session.commit()

    # 5. Recommendation
    rec = AthleteRecommendation(
        id="rec_admin_test_1",
        user_id=athlete1.id,
        rules_version="sai_v2.4_2026",
        methodology="provisional_rules",
        is_data_sufficient=True,
        readiness_score=85,
        ranked_sports=[{"sport": "Tennis", "score": 92}, {"sport": "Badminton", "score": 88}],
        domain_scores={"speed": 85, "power": 90},
        created_at=now,
    )
    db_session.add(rec)
    db_session.commit()

    return {
        "admin": admin,
        "coach": coach,
        "athlete1": athlete1,
        "athlete2": athlete2,
        "session": s1,
    }


def test_admin_authorization_enforcement(client, setup_admin_fixtures):
    # 1. Unauthenticated request -> 401
    res = client.get("/api/admin/overview")
    assert res.status_code == 401

    # 2. Coach request -> 403 Forbidden
    res = client.get(
        "/api/admin/overview",
        headers={"X-Dev-User-Id": "coach_satpal"},
    )
    assert res.status_code == 403

    # 3. Athlete request -> 403 Forbidden
    res = client.get(
        "/api/admin/overview",
        headers={"X-Dev-User-Id": "ath_1"},
    )
    assert res.status_code == 403

    # 4. Admin request -> 200 OK
    res = client.get(
        "/api/admin/overview",
        headers={"X-Dev-User-Id": "admin_supervisor"},
    )
    assert res.status_code == 200
    data = res.json()
    assert data["total_athletes"] >= 2
    assert data["total_coaches"] >= 1
    assert data["total_assessments"] >= 1


def test_admin_athlete_management(client, setup_admin_fixtures):
    admin_hdr = {"X-Dev-User-Id": "admin_supervisor"}

    # List athletes
    res = client.get("/api/admin/athletes?page=1&limit=10", headers=admin_hdr)
    assert res.status_code == 200
    data = res.json()
    assert data["total"] >= 2
    items = data["items"]
    assert any(a["id"] == "ath_1" for a in items)

    # Search filter
    res = client.get("/api/admin/athletes?search=Bopanna", headers=admin_hdr)
    assert res.status_code == 200
    assert len(res.json()["items"]) == 1
    assert res.json()["items"][0]["full_name"] == "Rohan Bopanna"

    # Update athlete status
    res = client.post(
        "/api/admin/athletes/ath_1/status",
        json={"status": "Suspended"},
        headers=admin_hdr,
    )
    assert res.status_code == 200
    assert res.json()["account_status"] == "Suspended"


def test_admin_coach_management(client, setup_admin_fixtures):
    admin_hdr = {"X-Dev-User-Id": "admin_supervisor"}

    # List coaches
    res = client.get("/api/admin/coaches?page=1&limit=10", headers=admin_hdr)
    assert res.status_code == 200
    data = res.json()
    assert data["total"] >= 1
    coach_item = next(c for c in data["items"] if c["id"] == "coach_satpal")
    assert "Satpal Singh" in coach_item["full_name"]
    assert coach_item["assigned_athletes_count"] >= 1

    # Assign athlete
    res = client.post(
        "/api/admin/coaches/coach_satpal/assign",
        json={"athlete_ids": ["ath_1", "ath_2"]},
        headers=admin_hdr,
    )
    assert res.status_code == 200
    assert res.json()["success"] is True


def test_admin_assessment_monitoring_and_verification(client, setup_admin_fixtures):
    admin_hdr = {"X-Dev-User-Id": "admin_supervisor"}

    # List assessments
    res = client.get("/api/admin/assessments", headers=admin_hdr)
    assert res.status_code == 200
    data = res.json()
    assert data["total"] >= 1
    sess_item = next(s for s in data["items"] if s["id"] == "session_admin_test_1")
    assert sess_item["verification_status"] == "under_review"

    # Verify assessment
    res = client.post(
        "/api/admin/assessments/session_admin_test_1/verify",
        json={
            "verification_status": "verified",
            "decision_reason": "Clear hip and knee angle extension confirmed by referee.",
            "verified_score": 53.0,
            "notes": "Official SAI verification check passed.",
        },
        headers=admin_hdr,
    )
    assert res.status_code == 200
    assert res.json()["new_status"] == "verified"


def test_admin_recommendations_and_categories(client, setup_admin_fixtures):
    admin_hdr = {"X-Dev-User-Id": "admin_supervisor"}

    # Recommendations
    res = client.get("/api/admin/recommendations", headers=admin_hdr)
    assert res.status_code == 200
    assert res.json()["total"] >= 1

    # Categories
    res = client.get("/api/admin/categories", headers=admin_hdr)
    assert res.status_code == 200
    categories = res.json()
    assert len(categories) >= 1


def test_admin_reports_csv_export(client, setup_admin_fixtures):
    admin_hdr = {"X-Dev-User-Id": "admin_supervisor"}

    # Export registrations CSV
    res = client.get("/api/admin/reports/export?report_type=registrations", headers=admin_hdr)
    assert res.status_code == 200
    assert "User ID,Full Name,Email" in res.text

    # Export assessments CSV
    res = client.get("/api/admin/reports/export?report_type=assessments", headers=admin_hdr)
    assert res.status_code == 200
    assert "Session ID,Athlete ID" in res.text


def test_admin_system_settings(client, setup_admin_fixtures):
    admin_hdr = {"X-Dev-User-Id": "admin_supervisor"}

    res = client.get("/api/admin/settings", headers=admin_hdr)
    assert res.status_code == 200
    settings = res.json()
    assert "benchmark_version" in settings

    res = client.put(
        "/api/admin/settings",
        json={
            "benchmark_version": "sai_v3.0_2027",
            "sync_interval_seconds": 30,
            "offline_cache_retention_days": 45,
            "auto_verify_high_confidence": False,
            "max_video_upload_mb": 500,
            "allow_coach_self_registration": False,
            "require_video_for_national_trials": True,
        },
        headers=admin_hdr,
    )
    assert res.status_code == 200
    assert res.json()["benchmark_version"] == "sai_v3.0_2027"


def test_portal_static_mounts(client):
    # Verify Coach Portal is mounted
    res = client.get("/coach/")
    assert res.status_code == 200
    assert "Saadhaka Sports AI" in res.text
    assert "Admin Portal" in res.text

    # Verify Admin Portal is mounted
    res = client.get("/admin/")
    assert res.status_code == 200
    assert "National Admin Portal" in res.text
    assert "Coach Dashboard" in res.text

