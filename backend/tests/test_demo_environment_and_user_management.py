import pytest
from datetime import datetime, timezone
from src.database import SessionLocal
from src.models.user import User
from src.models.coach_assignment import CoachAthleteAssignment
from src.models.assessment_session import AssessmentSession
from src.models.athlete_recommendation import AthleteRecommendation
from src.models.coach_feedback import CoachFeedback
from src.models.verification_audit import VerificationAudit
from scripts.seed_demo_environment import seed_demo_environment


def test_seed_demo_environment_repeatability_and_counts(db_session):
    """
    Verifies that seeding the demo database:
    1. Successfully inserts 1 admin, 5 coaches, 20 athletes, 20 assignments, 80 assessments, 20 recommendations.
    2. Uses realistic Indian names and locations.
    3. Has is_demo=True and non-empty hashed_password on all seeded users.
    4. Is fully idempotent: running again does not duplicate users or records.
    """
    # 1. Run seeder
    stats1 = seed_demo_environment(db=db_session, force=True)
    assert stats1["admins_seeded"] >= 1
    assert stats1["coaches_seeded"] == 5
    assert stats1["athletes_seeded"] == 20
    assert stats1["assignments_seeded"] == 20
    assert stats1["sessions_seeded"] == 80
    assert stats1["recommendations_seeded"] == 20

    # Verify admin record
    admin = db_session.query(User).filter(User.id == "admin_director").first()
    assert admin is not None
    assert admin.role == "admin"
    assert admin.email == "admin.director@sadhaka.demo"
    assert admin.full_name == "Vikramaditya Sen"
    assert admin.is_demo is True
    assert admin.hashed_password is not None

    # Verify 5 coaches
    coaches = db_session.query(User).filter(User.role == "coach", User.is_demo == True).all()
    assert len(coaches) >= 5
    coach_ids = {c.id for c in coaches}
    assert "coach_satpal" in coach_ids
    assert "coach_ananya" in coach_ids
    assert "coach_praveen" in coach_ids
    assert "coach_meenakshi" in coach_ids
    assert "coach_harpreet" in coach_ids

    # Verify 20 athletes
    athletes = db_session.query(User).filter(User.role == "athlete", User.is_demo == True).all()
    assert len(athletes) == 20
    for a in athletes:
        assert a.location is not None
        assert a.gender in ("male", "female")
        assert a.is_demo is True
        assert a.hashed_password is not None

    # Verify 20 coach assignments (each coach supervises 4 athletes)
    assignments = db_session.query(CoachAthleteAssignment).all()
    assert len(assignments) >= 20
    for cid in ["coach_satpal", "coach_ananya", "coach_praveen", "coach_meenakshi", "coach_harpreet"]:
        coach_ath_count = (
            db_session.query(CoachAthleteAssignment)
            .filter(CoachAthleteAssignment.coach_id == cid, CoachAthleteAssignment.is_active == True)
            .count()
        )
        assert coach_ath_count == 4, f"Coach {cid} does not have exactly 4 assigned athletes"

    # Verify 80 assessments
    sessions = db_session.query(AssessmentSession).filter(AssessmentSession.is_demo == True).all()
    assert len(sessions) == 80
    for s in sessions:
        assert s.raw_score > 0
        assert s.test_id in [
            "thirtyMeterSprint", "verticalJump", "standingLongJump", "squats",
            "pushups", "medicineBallThrow", "plank", "sitAndReach", "beepTest"
        ]
        assert s.is_demo is True

    # Verify 20 recommendations
    recs = db_session.query(AthleteRecommendation).filter(AthleteRecommendation.is_demo == True).all()
    assert len(recs) == 20
    for r in recs:
        assert r.readiness_score is not None
        assert len(r.ranked_sports) > 0

    # 2. Idempotency test: Re-run seed on the same database
    stats2 = seed_demo_environment(db=db_session, force=True)
    # Counts should not double
    athletes_after = db_session.query(User).filter(User.role == "athlete", User.is_demo == True).count()
    assert athletes_after == 20
    sessions_after = db_session.query(AssessmentSession).filter(AssessmentSession.is_demo == True).count()
    assert sessions_after == 80
    recs_after = db_session.query(AthleteRecommendation).filter(AthleteRecommendation.is_demo == True).count()
    assert recs_after == 20


def test_auth_login_with_demo_credentials(client, db_session):
    """
    Verifies that demo users can authenticate using their secure credentials,
    and invalid attempts / suspended accounts are safely handled.
    """
    seed_demo_environment(db=db_session, force=True)

    # 1. Admin login
    res = client.post("/api/v1/auth/login", json={
        "email": "admin.director@sadhaka.demo",
        "password": "DemoAdmin@2026"
    })
    assert res.status_code == 200
    data = res.json()
    assert data["role"] == "admin"
    assert data["user_id"] == "admin_director"
    assert "token" in data
    assert "password" not in data
    assert "hashed_password" not in data

    # 2. Coach login
    res_coach = client.post("/api/v1/auth/login", json={
        "email": "satpal.singh@sadhaka.demo",
        "password": "DemoCoach@2026"
    })
    assert res_coach.status_code == 200
    assert res_coach.json()["role"] == "coach"
    assert res_coach.json()["user_id"] == "coach_satpal"

    # 3. Athlete login
    res_ath = client.post("/api/v1/auth/login", json={
        "email": "aarav.sharma@sadhaka.demo",
        "password": "DemoAthlete@2026"
    })
    assert res_ath.status_code == 200
    assert res_ath.json()["role"] == "athlete"
    assert res_ath.json()["user_id"] == "ATH-4091"

    # 4. Invalid password rejection (unified error prevents user enumeration)
    res_bad_pw = client.post("/api/v1/auth/login", json={
        "email": "admin.director@sadhaka.demo",
        "password": "WrongPassword@123"
    })
    assert res_bad_pw.status_code == 401
    assert "invalid" in res_bad_pw.json()["detail"].lower()

    # 5. Non-existent user (identical generic 401 message)
    res_bad_user = client.post("/api/v1/auth/login", json={
        "email": "nobody@sadhaka.demo",
        "password": "SomePassword"
    })
    assert res_bad_user.status_code == 401
    assert res_bad_user.json()["detail"] == res_bad_pw.json()["detail"]


def test_admin_create_coach_workflow(client, db_session):
    """
    Verifies that an administrator can create a new coach with specialization,
    experience, assigned athletes, and proper validation.
    """
    seed_demo_environment(db=db_session, force=True)
    admin_hdr = {"X-Dev-User-Id": "admin_director", "X-Dev-Role": "admin"}

    # 1. Successfully create a coach with athlete assignments
    payload = {
        "full_name": "Balbir Singh Dosanjh",
        "email": "balbir.dosanjh@sadhaka.demo",
        "phone": "+91-98765-43210",
        "location": "Jalandhar, Punjab",
        "specialization": "Field Hockey & Speed Dynamics",
        "experience_years": 18,
        "password": "CoachPassword@2026",
        "status": "active",
        "assigned_athlete_ids": ["ATH-4091", "WRE-8821"]
    }

    res = client.post("/api/admin/coaches", json=payload, headers=admin_hdr)
    assert res.status_code == 201
    data = res.json()
    assert data["role"] == "coach"
    assert data["full_name"] == "Balbir Singh Dosanjh"
    assert data["assigned_athletes_count"] == 2
    coach_id = data["id"]

    # Verify DB persistence
    coach_db = db_session.query(User).filter(User.id == coach_id).first()
    assert coach_db is not None
    assert coach_db.specialization == "Field Hockey & Speed Dynamics"
    assert coach_db.experience_years == 18

    # Verify coach-athlete assignments
    assignments = db_session.query(CoachAthleteAssignment).filter(
        CoachAthleteAssignment.coach_id == coach_id
    ).all()
    assert len(assignments) == 2
    assigned_ath_ids = {a.athlete_id for a in assignments}
    assert "ATH-4091" in assigned_ath_ids
    assert "WRE-8821" in assigned_ath_ids

    # 2. Reject duplicate email
    res_dup = client.post("/api/admin/coaches", json=payload, headers=admin_hdr)
    assert res_dup.status_code == 400
    assert "already exists" in res_dup.json()["detail"].lower()


def test_admin_create_athlete_workflow(client, db_session):
    """
    Verifies that an administrator can create a new athlete with demographics,
    biometrics, and coach assignment.
    """
    seed_demo_environment(db=db_session, force=True)
    admin_hdr = {"X-Dev-User-Id": "admin_director", "X-Dev-Role": "admin"}

    payload = {
        "full_name": "Jaspreet Sandhu",
        "email": "jaspreet.sandhu@sadhaka.demo",
        "gender": "male",
        "age": 19,
        "dob": "2007-03-15",
        "phone": "+91-98150-12345",
        "location": "Mohali, Punjab",
        "primary_sport": "Athletics",
        "sports_interests": "400m Sprint, Long Jump",
        "height_cm": 183.0,
        "weight_kg": 74.0,
        "assigned_coach_id": "coach_ananya",
        "password": "AthletePassword@2026",
        "status": "active"
    }

    res = client.post("/api/admin/athletes", json=payload, headers=admin_hdr)
    assert res.status_code == 201
    data = res.json()
    assert data["role"] == "athlete"
    assert data["full_name"] == "Jaspreet Sandhu"
    assert data["linked_coach_id"] == "coach_ananya"
    athlete_id = data["id"]

    # Verify DB persistence
    ath_db = db_session.query(User).filter(User.id == athlete_id).first()
    assert ath_db is not None
    assert ath_db.primary_sport == "Athletics"
    assert ath_db.height_cm == 183.0

    # Verify coach assignment
    assign = db_session.query(CoachAthleteAssignment).filter(
        CoachAthleteAssignment.coach_id == "coach_ananya",
        CoachAthleteAssignment.athlete_id == athlete_id
    ).first()
    assert assign is not None
    assert assign.is_active is True

    # Reject duplicate email
    res_dup = client.post("/api/admin/athletes", json=payload, headers=admin_hdr)
    assert res_dup.status_code == 400
    assert "already exists" in res_dup.json()["detail"].lower()


def test_admin_user_management_list_and_details(client, db_session):
    """
    Verifies listing all users with search, role filters, status filters,
    and retrieving detailed user data including assessments and recommendations.
    """
    seed_demo_environment(db=db_session, force=True)
    admin_hdr = {"X-Dev-User-Id": "admin_director", "X-Dev-Role": "admin"}

    # 1. List all users
    res = client.get("/api/admin/users?page=1&limit=50", headers=admin_hdr)
    assert res.status_code == 200
    data = res.json()
    assert data["total"] >= 26
    assert len(data["items"]) >= 26

    # 2. Filter by role='coach'
    res_coaches = client.get("/api/admin/users?role=coach", headers=admin_hdr)
    assert res_coaches.status_code == 200
    assert all(u["role"] == "coach" for u in res_coaches.json()["items"])

    # 3. Filter by role='athlete'
    res_athletes = client.get("/api/admin/users?role=athlete", headers=admin_hdr)
    assert res_athletes.status_code == 200
    assert all(u["role"] == "athlete" for u in res_athletes.json()["items"])

    # 4. Search by name
    res_search = client.get("/api/admin/users?search=Satpal", headers=admin_hdr)
    assert res_search.status_code == 200
    items = res_search.json()["items"]
    assert len(items) == 1
    assert "Satpal" in items[0]["full_name"]

    # 5. Get user details for an athlete (with assessments & recommendations)
    res_detail = client.get("/api/admin/users/ATH-4091", headers=admin_hdr)
    assert res_detail.status_code == 200
    detail = res_detail.json()
    assert detail["user"]["id"] == "ATH-4091"
    assert len(detail["assessments"]) >= 4
    assert detail["latest_recommendation"] is not None
    assert detail["user"]["linked_coach_name"] == "Satpal Singh Gill"
    assert detail["user"]["linked_coach_id"] == "coach_satpal"

    # 6. Get user details for a coach (with assigned athletes)
    res_coach_detail = client.get("/api/admin/users/coach_satpal", headers=admin_hdr)
    assert res_coach_detail.status_code == 200
    c_detail = res_coach_detail.json()
    assert c_detail["user"]["id"] == "coach_satpal"
    assert len(c_detail["assigned_athletes"]) == 4


def test_admin_update_user_and_toggle_status(client, db_session):
    """
    Verifies that an administrator can update profile fields, reassign coaches,
    and activate/deactivate accounts.
    """
    seed_demo_environment(db=db_session, force=True)
    admin_hdr = {"X-Dev-User-Id": "admin_director", "X-Dev-Role": "admin"}

    # 1. Update athlete profile
    update_payload = {
        "full_name": "Aarav S. Sharma",
        "phone": "+91-99999-88888",
        "location": "Chandigarh, Punjab",
        "assigned_coach_id": "coach_ananya"
    }
    res = client.put("/api/admin/users/ATH-4091", json=update_payload, headers=admin_hdr)
    assert res.status_code == 200
    data = res.json()
    assert data["full_name"] == "Aarav S. Sharma"
    assert data["phone"] == "+91-99999-88888"
    assert data["location"] == "Chandigarh, Punjab"
    assert data["linked_coach_id"] == "coach_ananya"

    # 2. Deactivate / suspend athlete
    res_suspend = client.post("/api/admin/users/ATH-4091/status", json={"status": "suspended"}, headers=admin_hdr)
    assert res_suspend.status_code == 200
    assert res_suspend.json()["status"] == "suspended"

    # Verify suspended athlete is blocked from logging in
    res_login = client.post("/api/v1/auth/login", json={
        "email": "aarav.sharma@sadhaka.demo",
        "password": "DemoAthlete@2026"
    })
    assert res_login.status_code == 403
    assert "disabled" in res_login.json()["detail"].lower()

    # 3. Reactivate athlete
    res_active = client.post("/api/admin/users/ATH-4091/status", json={"status": "active"}, headers=admin_hdr)
    assert res_active.status_code == 200
    assert res_active.json()["status"] == "active"


def test_coach_assigned_athletes_isolation(client, db_session):
    """
    Verifies that the Coach Dashboard strictly filters queries by the authenticated
    coach's assigned athletes, and cross-coach access returns 403 Forbidden.
    """
    seed_demo_environment(db=db_session, force=True)

    # Coach Satpal's headers
    satpal_hdr = {"X-Dev-User-Id": "coach_satpal", "X-Dev-Role": "coach"}
    # Coach Ananya's headers
    ananya_hdr = {"X-Dev-User-Id": "coach_ananya", "X-Dev-Role": "coach"}

    # 1. Coach Satpal retrieves their roster -> exactly 4 athletes
    res_satpal = client.get("/api/coach/athletes", headers=satpal_hdr)
    assert res_satpal.status_code == 200
    satpal_athletes = res_satpal.json()["items"]
    assert len(satpal_athletes) == 4
    satpal_ath_ids = {a["id"] for a in satpal_athletes}
    assert "ATH-4091" in satpal_ath_ids
    assert "WRE-8821" in satpal_ath_ids
    # Should NOT contain Coach Ananya's athlete
    assert "ATH-5102" not in satpal_ath_ids

    # 2. Coach Satpal accesses their assigned athlete details -> 200 OK
    res_ath = client.get("/api/coach/athletes/ATH-4091", headers=satpal_hdr)
    assert res_ath.status_code == 200
    assert res_ath.json()["id"] == "ATH-4091"

    # 3. Coach Satpal attempts to access Coach Ananya's athlete -> 403 Forbidden
    res_cross = client.get("/api/coach/athletes/ATH-5102", headers=satpal_hdr)
    assert res_cross.status_code == 403
    assert "not in your assigned" in res_cross.json()["detail"].lower()

    # 4. Coach Ananya retrieves their roster -> exactly 4 athletes
    res_ananya = client.get("/api/coach/athletes", headers=ananya_hdr)
    assert res_ananya.status_code == 200
    ananya_athletes = res_ananya.json()["items"]
    assert len(ananya_athletes) == 4
    ananya_ath_ids = {a["id"] for a in ananya_athletes}
    assert "ATH-5102" in ananya_ath_ids
    assert "ATH-4091" not in ananya_ath_ids


def test_rbac_non_admin_cannot_manage_users(client, db_session):
    """
    Verifies that athletes and coaches cannot access user management
    or create administrator, coach, or athlete accounts.
    """
    seed_demo_environment(db=db_session, force=True)

    ath_hdr = {"X-Dev-User-Id": "ATH-4091", "X-Dev-Role": "athlete"}
    coach_hdr = {"X-Dev-User-Id": "coach_satpal", "X-Dev-Role": "coach"}

    coach_payload = {
        "full_name": "Rogue Coach",
        "email": "rogue.coach@sadhaka.demo",
        "password": "Password@123"
    }

    # 1. Athlete attempting to create coach -> 403 Forbidden
    res1 = client.post("/api/admin/coaches", json=coach_payload, headers=ath_hdr)
    assert res1.status_code == 403

    # 2. Coach attempting to create coach -> 403 Forbidden
    res2 = client.post("/api/admin/coaches", json=coach_payload, headers=coach_hdr)
    assert res2.status_code == 403

    # 3. Unauthenticated attempt -> 401 Unauthorized
    res3 = client.post("/api/admin/coaches", json=coach_payload)
    assert res3.status_code == 401

    # 4. Athlete accessing admin overview -> 403 Forbidden
    res4 = client.get("/api/admin/overview", headers=ath_hdr)
    assert res4.status_code == 403

    # 5. Coach accessing admin overview -> 403 Forbidden
    res5 = client.get("/api/admin/overview", headers=coach_hdr)
    assert res5.status_code == 403

