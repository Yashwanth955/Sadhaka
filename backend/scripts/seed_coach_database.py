"""
Comprehensive Mock Database Seeder for Saadhaka Sports AI Coach Dashboard & Mobile App.
Populates authoritative mock coaches, athletes, coach assignments, assessment sessions,
recommendations, audits, and coaching feedback directly into the database.
Zero hardcoded fallbacks needed: everything is fetched live from the database.
"""

import sys
import uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path

# Add backend directory to path if running directly
backend_dir = Path(__file__).resolve().parent.parent
if str(backend_dir) not in sys.path:
    sys.path.insert(0, str(backend_dir))

from src.database import SessionLocal, init_db, engine
from src.models.user import User
from src.models.coach_assignment import CoachAthleteAssignment
from src.models.assessment_session import AssessmentSession
from src.models.athlete_recommendation import AthleteRecommendation
from src.models.coach_feedback import CoachFeedback
from src.models.verification_audit import VerificationAudit
from src.models.test_definition import TestDefinition


def seed_mock_users_and_coach_data(db=None):
    close_db_after = False
    if db is None:
        db = SessionLocal()
        close_db_after = True

    try:
        now = datetime.now(timezone.utc)

        # ---------------------------------------------------------------------
        # 1. Seed Coaches
        # ---------------------------------------------------------------------
        coaches_data = [
            {
                "id": "coach_satpal",
                "full_name": "Coach Satpal Singh",
                "email": "satpal.singh@sportsai.gov.in",
                "role": "coach",
                "primary_sport": "Wrestling & Athletics",
                "gender": "male",
                "age": 48,
            },
            {
                "id": "coach_supervisor_001",
                "full_name": "Coach Rajesh V.",
                "email": "rajesh.v@sportsai.gov.in",
                "role": "coach",
                "primary_sport": "Athletics",
                "gender": "male",
                "age": 44,
            },
            {
                "id": "coach_scout_live",
                "full_name": "Coach Sunita Rao",
                "email": "sunita.r@sportsai.gov.in",
                "role": "coach",
                "primary_sport": "Badminton",
                "gender": "female",
                "age": 39,
            },
            {
                "id": "admin_supervisor",
                "full_name": "Director SAI Performance",
                "email": "director@sportsai.gov.in",
                "role": "admin",
                "primary_sport": "Multi-Sport Administration",
                "gender": "male",
                "age": 52,
            },
        ]

        for c_data in coaches_data:
            user = db.query(User).filter(User.id == c_data["id"]).first()
            if not user:
                user = User(**c_data)
                db.add(user)
            else:
                for k, v in c_data.items():
                    setattr(user, k, v)
        db.commit()

        # ---------------------------------------------------------------------
        # 2. Seed Athletes Cohort
        # ---------------------------------------------------------------------
        athletes_data = [
            {
                "id": "ATH-4091",
                "full_name": "Aarav Sharma",
                "email": "aarav.sharma@athletes.sportsai.gov.in",
                "gender": "male",
                "age": 18,
                "primary_sport": "Athletics",
                "height_cm": 181.0,
                "weight_kg": 72.5,
                "role": "athlete",
            },
            {
                "id": "ATH-3022",
                "full_name": "Saina Nehwal",
                "email": "saina.n@athletes.sportsai.gov.in",
                "gender": "female",
                "age": 17,
                "primary_sport": "Badminton",
                "height_cm": 165.0,
                "weight_kg": 55.0,
                "role": "athlete",
            },
            {
                "id": "ATH-5104",
                "full_name": "Mary Kom",
                "email": "mary.kom@athletes.sportsai.gov.in",
                "gender": "female",
                "age": 19,
                "primary_sport": "Boxing",
                "height_cm": 158.0,
                "weight_kg": 51.0,
                "role": "athlete",
            },
            {
                "id": "ATH-1288",
                "full_name": "Rohan Kumar",
                "email": "rohan.k@athletes.sportsai.gov.in",
                "gender": "male",
                "age": 16,
                "primary_sport": "Football",
                "height_cm": 172.0,
                "weight_kg": 63.0,
                "role": "athlete",
            },
            {
                "id": "ATH-6731",
                "full_name": "Priya Verma",
                "email": "priya.verma@athletes.sportsai.gov.in",
                "gender": "female",
                "age": 18,
                "primary_sport": "Athletics",
                "height_cm": 170.0,
                "weight_kg": 58.0,
                "role": "athlete",
            },
            {
                "id": "ATH-9014",
                "full_name": "Vikrant Choudhary",
                "email": "vikrant.c@athletes.sportsai.gov.in",
                "gender": "male",
                "age": 20,
                "primary_sport": "Wrestling",
                "height_cm": 175.0,
                "weight_kg": 74.0,
                "role": "athlete",
            },
            {
                "id": "ATH-4520",
                "full_name": "Ananya Deshmukh",
                "email": "ananya.d@athletes.sportsai.gov.in",
                "gender": "female",
                "age": 17,
                "primary_sport": "Swimming",
                "height_cm": 169.0,
                "weight_kg": 57.0,
                "role": "athlete",
            },
            {
                "id": "ATH-7892",
                "full_name": "Harpreet Singh",
                "email": "harpreet.s@athletes.sportsai.gov.in",
                "gender": "male",
                "age": 19,
                "primary_sport": "Hockey",
                "height_cm": 178.0,
                "weight_kg": 70.0,
                "role": "athlete",
            },
            {
                "id": "ATH-2234",
                "full_name": "Devika Nair",
                "email": "devika.n@athletes.sportsai.gov.in",
                "gender": "female",
                "age": 17,
                "primary_sport": "Badminton",
                "height_cm": 164.0,
                "weight_kg": 53.0,
                "role": "athlete",
            },
            {
                "id": "ATH-6143",
                "full_name": "Krrish Patel",
                "email": "krrish.p@athletes.sportsai.gov.in",
                "gender": "male",
                "age": 17,
                "primary_sport": "Cricket",
                "height_cm": 176.0,
                "weight_kg": 66.0,
                "role": "athlete",
            },
            {
                "id": "ATH-3390",
                "full_name": "Tarun Joshi",
                "email": "tarun.j@athletes.sportsai.gov.in",
                "gender": "male",
                "age": 20,
                "primary_sport": "Weightlifting",
                "height_cm": 173.0,
                "weight_kg": 81.0,
                "role": "athlete",
            },
            {
                "id": "ATH-8120",
                "full_name": "Meera Reddy",
                "email": "meera.r@athletes.sportsai.gov.in",
                "gender": "female",
                "age": 18,
                "primary_sport": "Athletics",
                "height_cm": 167.0,
                "weight_kg": 54.0,
                "role": "athlete",
            },
            {
                "id": "user_athlete_001",
                "full_name": "Aarav Sharma",
                "email": "aarav.sharma@sportsai.in",
                "gender": "male",
                "age": 17,
                "primary_sport": "Cricket",
                "height_cm": 172.0,
                "weight_kg": 64.0,
                "role": "athlete",
            },
        ]

        for a in athletes_data:
            user = db.query(User).filter(User.id == a["id"]).first()
            if not user:
                user = User(**a)
                db.add(user)
            else:
                for k, v in a.items():
                    setattr(user, k, v)
        db.commit()

        # ---------------------------------------------------------------------
        # 3. Coach Assignments
        # ---------------------------------------------------------------------
        assign_coaches = ["coach_satpal", "coach_supervisor_001", "coach_scout_live", "admin_supervisor"]
        for cid in assign_coaches:
            for a in athletes_data:
                aid = a["id"]
                existing = db.query(CoachAthleteAssignment).filter(
                    CoachAthleteAssignment.coach_id == cid,
                    CoachAthleteAssignment.athlete_id == aid,
                ).first()
                if not existing:
                    assignment = CoachAthleteAssignment(
                        coach_id=cid,
                        athlete_id=aid,
                        is_active=True,
                        assigned_at=now - timedelta(days=90),
                    )
                    db.add(assignment)
                else:
                    existing.is_active = True
        db.commit()

        # ---------------------------------------------------------------------
        # 4. Assessment Sessions
        # ---------------------------------------------------------------------
        sessions_seed = [
            # Aarav Sharma (Athletics / Sprint)
            {
                "id": "SESS-4091-01",
                "user_id": "ATH-4091",
                "test_id": "thirtyMeterSprint",
                "raw_score": 3.84,
                "rep_count": 0,
                "valid_reps": 0,
                "invalid_reps": 0,
                "duration_seconds": 3.84,
                "feedback": "Exceptional first-step acceleration and ground reaction propulsion.",
                "client_metadata": {"venue": "Patiala NCOE", "top_speed_kmh": 34.2},
                "verification_status": "verified",
                "created_at": now - timedelta(days=2),
            },
            {
                "id": "SESS-4091-02",
                "user_id": "ATH-4091",
                "test_id": "verticalJump",
                "raw_score": 58.0,
                "rep_count": 0,
                "valid_reps": 0,
                "invalid_reps": 0,
                "duration_seconds": 15.0,
                "feedback": "Strong counter-movement jump takeoff with high explosive impulse.",
                "client_metadata": {"venue": "Patiala NCOE", "jump_height_cm": 58.0},
                "verification_status": "verified",
                "created_at": now - timedelta(days=3),
            },
            {
                "id": "SESS-4091-03",
                "user_id": "ATH-4091",
                "test_id": "pushUps",
                "raw_score": 48.0,
                "rep_count": 48,
                "valid_reps": 48,
                "invalid_reps": 0,
                "duration_seconds": 60.0,
                "feedback": "Rigid core alignment maintained across full 60 seconds cadence.",
                "client_metadata": {"venue": "Patiala NCOE"},
                "verification_status": "verified",
                "created_at": now - timedelta(days=6),
            },
            {
                "id": "SESS-4091-04",
                "user_id": "ATH-4091",
                "test_id": "squats",
                "raw_score": 58.0,
                "rep_count": 58,
                "valid_reps": 58,
                "invalid_reps": 0,
                "duration_seconds": 60.0,
                "feedback": "Consistent sub-parallel hip crease depth.",
                "client_metadata": {"venue": "Patiala NCOE"},
                "verification_status": "verified",
                "created_at": now - timedelta(days=8),
            },
            {
                "id": "SESS-4091-05",
                "user_id": "ATH-4091",
                "test_id": "standingLongJump",
                "raw_score": 2.65,
                "rep_count": 0,
                "valid_reps": 0,
                "invalid_reps": 0,
                "duration_seconds": 8.0,
                "feedback": "High horizontal takeoff velocity transfer.",
                "client_metadata": {"venue": "Patiala NCOE"},
                "verification_status": "verified",
                "created_at": now - timedelta(days=10),
            },
            {
                "id": "SESS-4091-06",
                "user_id": "ATH-4091",
                "test_id": "thirtyMeterSprint",
                "raw_score": 4.02,
                "rep_count": 0,
                "valid_reps": 0,
                "invalid_reps": 0,
                "duration_seconds": 4.02,
                "feedback": "Baseline sprint assessment prior to training block.",
                "client_metadata": {"venue": "Patiala NCOE"},
                "verification_status": "verified",
                "created_at": now - timedelta(days=25),
            },

            # Saina Nehwal (Badminton)
            {
                "id": "SESS-3022-01",
                "user_id": "ATH-3022",
                "test_id": "fiveTenFiveShuttleRun",
                "raw_score": 9.12,
                "rep_count": 0,
                "valid_reps": 0,
                "invalid_reps": 0,
                "duration_seconds": 9.12,
                "feedback": "Superb deceleration and rapid court recovery agility.",
                "client_metadata": {"venue": "Hyderabad Academy"},
                "verification_status": "verified",
                "created_at": now - timedelta(days=2),
            },
            {
                "id": "SESS-3022-02",
                "user_id": "ATH-3022",
                "test_id": "verticalJump",
                "raw_score": 51.0,
                "rep_count": 0,
                "valid_reps": 0,
                "invalid_reps": 0,
                "duration_seconds": 12.0,
                "feedback": "High wrist snap and spike takeoff vertical height.",
                "client_metadata": {"venue": "Hyderabad Academy"},
                "verification_status": "verified",
                "created_at": now - timedelta(days=5),
            },
            {
                "id": "SESS-3022-03",
                "user_id": "ATH-3022",
                "test_id": "plank",
                "raw_score": 180.0,
                "rep_count": 0,
                "valid_reps": 0,
                "invalid_reps": 0,
                "duration_seconds": 180.0,
                "feedback": "Solid rotational core endurance for prolonged rallies.",
                "client_metadata": {"venue": "Hyderabad Academy"},
                "verification_status": "verified",
                "created_at": now - timedelta(days=9),
            },
            {
                "id": "SESS-3022-04",
                "user_id": "ATH-3022",
                "test_id": "fiveTenFiveShuttleRun",
                "raw_score": 9.45,
                "rep_count": 0,
                "valid_reps": 0,
                "invalid_reps": 0,
                "duration_seconds": 9.45,
                "feedback": "Initial baseline shuttle run.",
                "client_metadata": {"venue": "Hyderabad Academy"},
                "verification_status": "verified",
                "created_at": now - timedelta(days=22),
            },

            # Mary Kom (Boxing)
            {
                "id": "SESS-5104-01",
                "user_id": "ATH-5104",
                "test_id": "pushUps",
                "raw_score": 44.0,
                "rep_count": 44,
                "valid_reps": 44,
                "invalid_reps": 0,
                "duration_seconds": 60.0,
                "feedback": "Outstanding punching power endurance in upper body.",
                "client_metadata": {"venue": "Mary Kom Academy Imphal"},
                "verification_status": "verified",
                "created_at": now - timedelta(days=4),
            },
            {
                "id": "SESS-5104-02",
                "user_id": "ATH-5104",
                "test_id": "plank",
                "raw_score": 195.0,
                "rep_count": 0,
                "valid_reps": 0,
                "invalid_reps": 0,
                "duration_seconds": 195.0,
                "feedback": "Iron core stability on rotational line.",
                "client_metadata": {"venue": "Imphal NCOE"},
                "verification_status": "verified",
                "created_at": now - timedelta(days=7),
            },
            {
                "id": "SESS-5104-03",
                "user_id": "ATH-5104",
                "test_id": "medicineBallThrow",
                "raw_score": 7.45,
                "rep_count": 0,
                "valid_reps": 0,
                "invalid_reps": 0,
                "duration_seconds": 6.0,
                "feedback": "Foot contact line review underway.",
                "client_metadata": {"venue": "Imphal NCOE"},
                "verification_status": "under_review",
                "created_at": now - timedelta(days=1),
            },

            # Rohan Kumar (Football - Inactive & Flagged for Attention)
            {
                "id": "SESS-1288-01",
                "user_id": "ATH-1288",
                "test_id": "squats",
                "raw_score": 28.0,
                "rep_count": 28,
                "valid_reps": 22,
                "invalid_reps": 6,
                "duration_seconds": 45.0,
                "feedback": "Right knee collapses inward past parallel depth; fatigue detected.",
                "client_metadata": {"venue": "Goa NCOE", "flag_reason": "Knee valgus under load"},
                "verification_status": "under_review",
                "created_at": now - timedelta(days=17),
            },
            {
                "id": "SESS-1288-02",
                "user_id": "ATH-1288",
                "test_id": "thirtyMeterSprint",
                "raw_score": 3.98,
                "rep_count": 0,
                "valid_reps": 0,
                "invalid_reps": 0,
                "duration_seconds": 3.98,
                "feedback": "Good initial burst speed over 15m.",
                "client_metadata": {"venue": "Goa NCOE"},
                "verification_status": "verified",
                "created_at": now - timedelta(days=24),
            },

            # Priya Verma (Athletics / Long Jump)
            {
                "id": "SESS-6731-01",
                "user_id": "ATH-6731",
                "test_id": "standingLongJump",
                "raw_score": 2.42,
                "rep_count": 0,
                "valid_reps": 0,
                "invalid_reps": 0,
                "duration_seconds": 6.2,
                "feedback": "Broad jump distance in SAI National Tier.",
                "client_metadata": {"venue": "Bhopal NCOE"},
                "verification_status": "verified",
                "created_at": now - timedelta(days=3),
            },
            {
                "id": "SESS-6731-02",
                "user_id": "ATH-6731",
                "test_id": "verticalJump",
                "raw_score": 52.0,
                "rep_count": 0,
                "valid_reps": 0,
                "invalid_reps": 0,
                "duration_seconds": 14.0,
                "feedback": "Strong vertical spring takeoff impulse.",
                "client_metadata": {"venue": "Bhopal NCOE"},
                "verification_status": "verified",
                "created_at": now - timedelta(days=8),
            },

            # Vikrant Choudhary (Wrestling)
            {
                "id": "SESS-9014-01",
                "user_id": "ATH-9014",
                "test_id": "pushUps",
                "raw_score": 52.0,
                "rep_count": 52,
                "valid_reps": 52,
                "invalid_reps": 0,
                "duration_seconds": 60.0,
                "feedback": "Elite SAI Gold Tier push-up endurance.",
                "client_metadata": {"venue": "Chhatrasal Stadium Delhi"},
                "verification_status": "verified",
                "created_at": now - timedelta(days=1),
            },
            {
                "id": "SESS-9014-02",
                "user_id": "ATH-9014",
                "test_id": "plank",
                "raw_score": 220.0,
                "rep_count": 0,
                "valid_reps": 0,
                "invalid_reps": 0,
                "duration_seconds": 220.0,
                "feedback": "Outstanding isometric abdominal wall bracing.",
                "client_metadata": {"venue": "Chhatrasal Stadium Delhi"},
                "verification_status": "verified",
                "created_at": now - timedelta(days=4),
            },
            {
                "id": "SESS-9014-03",
                "user_id": "ATH-9014",
                "test_id": "squats",
                "raw_score": 58.0,
                "rep_count": 58,
                "valid_reps": 58,
                "invalid_reps": 0,
                "duration_seconds": 60.0,
                "feedback": "Explosive hip extension and deep bilateral squat symmetry.",
                "client_metadata": {"venue": "Chhatrasal Stadium Delhi"},
                "verification_status": "verified",
                "created_at": now - timedelta(days=7),
            },

            # Tarun Joshi (Weightlifting)
            {
                "id": "SESS-3390-01",
                "user_id": "ATH-3390",
                "test_id": "verticalJump",
                "raw_score": 62.0,
                "rep_count": 0,
                "valid_reps": 0,
                "invalid_reps": 0,
                "duration_seconds": 12.0,
                "feedback": "Top 1% triple extension power for weightlifting cohort.",
                "client_metadata": {"venue": "NIS Patiala"},
                "verification_status": "verified",
                "created_at": now - timedelta(days=2),
            },
            {
                "id": "SESS-3390-02",
                "user_id": "ATH-3390",
                "test_id": "squats",
                "raw_score": 62.0,
                "rep_count": 62,
                "valid_reps": 62,
                "invalid_reps": 0,
                "duration_seconds": 60.0,
                "feedback": "Rock-solid hip mobility and deep Olympic squat depth.",
                "client_metadata": {"venue": "NIS Patiala"},
                "verification_status": "verified",
                "created_at": now - timedelta(days=5),
            },

            # Ananya Deshmukh (Swimming)
            {
                "id": "SESS-4520-01",
                "user_id": "ATH-4520",
                "test_id": "shoulderMobility",
                "raw_score": 174.0,
                "rep_count": 0,
                "valid_reps": 0,
                "invalid_reps": 0,
                "duration_seconds": 45.0,
                "feedback": "Superb shoulder rotation angle for streamline stroke.",
                "client_metadata": {"venue": "Bangalore Swimming NCOE"},
                "verification_status": "verified",
                "created_at": now - timedelta(days=5),
            },
            {
                "id": "SESS-4520-02",
                "user_id": "ATH-4520",
                "test_id": "plank",
                "raw_score": 165.0,
                "rep_count": 0,
                "valid_reps": 0,
                "invalid_reps": 0,
                "duration_seconds": 165.0,
                "feedback": "Strong torso alignment under isometric load.",
                "client_metadata": {"venue": "Bangalore Swimming NCOE"},
                "verification_status": "verified",
                "created_at": now - timedelta(days=9),
            },

            # Harpreet Singh (Hockey)
            {
                "id": "SESS-7892-01",
                "user_id": "ATH-7892",
                "test_id": "fiveTenFiveShuttleRun",
                "raw_score": 9.35,
                "rep_count": 0,
                "valid_reps": 0,
                "invalid_reps": 0,
                "duration_seconds": 9.35,
                "feedback": "Quick turn acceleration on turf line.",
                "client_metadata": {"venue": "Jalandhar NCOE"},
                "verification_status": "verified",
                "created_at": now - timedelta(days=16),
            },

            # Devika Nair (Badminton)
            {
                "id": "SESS-2234-01",
                "user_id": "ATH-2234",
                "test_id": "verticalJump",
                "raw_score": 51.0,
                "rep_count": 0,
                "valid_reps": 0,
                "invalid_reps": 0,
                "duration_seconds": 10.0,
                "feedback": "High reach and crisp takeoff for smashes.",
                "client_metadata": {"venue": "Kochi NCOE"},
                "verification_status": "verified",
                "created_at": now - timedelta(days=3),
            },

            # Krrish Patel (Cricket)
            {
                "id": "SESS-6143-01",
                "user_id": "ATH-6143",
                "test_id": "thirtyMeterSprint",
                "raw_score": 4.02,
                "rep_count": 0,
                "valid_reps": 0,
                "invalid_reps": 0,
                "duration_seconds": 4.02,
                "feedback": "Fast approach speed for pace bowling.",
                "client_metadata": {"venue": "Ahmedabad Stadium"},
                "verification_status": "verified",
                "created_at": now - timedelta(days=6),
            },

            # Meera Reddy (Athletics / 400m)
            {
                "id": "SESS-8120-01",
                "user_id": "ATH-8120",
                "test_id": "thirtyMeterSprint",
                "raw_score": 4.18,
                "rep_count": 0,
                "valid_reps": 0,
                "invalid_reps": 0,
                "duration_seconds": 4.18,
                "feedback": "High speed reserve over initial sprint phase.",
                "client_metadata": {"venue": "Hyderabad NCOE"},
                "verification_status": "verified",
                "created_at": now - timedelta(days=18),
            },

            # user_athlete_001 (Aarav Sharma - Mobile App Default Test User)
            {
                "id": "SESS-MOCK-001",
                "user_id": "user_athlete_001",
                "test_id": "pushUps",
                "raw_score": 35.0,
                "rep_count": 35,
                "valid_reps": 35,
                "invalid_reps": 0,
                "duration_seconds": 60.0,
                "feedback": "Great cadence and shoulder positioning.",
                "client_metadata": {"device": "Mobile Camera Live", "mode": "client_reported"},
                "verification_status": "verified",
                "created_at": now - timedelta(days=1),
            },
            {
                "id": "SESS-MOCK-002",
                "user_id": "user_athlete_001",
                "test_id": "squats",
                "raw_score": 40.0,
                "rep_count": 40,
                "valid_reps": 40,
                "invalid_reps": 0,
                "duration_seconds": 60.0,
                "feedback": "Deep parallel squats achieved.",
                "client_metadata": {"device": "Mobile Camera Live"},
                "verification_status": "verified",
                "created_at": now - timedelta(days=3),
            },
            {
                "id": "SESS-MOCK-003",
                "user_id": "user_athlete_001",
                "test_id": "verticalJump",
                "raw_score": 50.0,
                "rep_count": 0,
                "valid_reps": 0,
                "invalid_reps": 0,
                "duration_seconds": 15.0,
                "feedback": "Good explosive jump impulse.",
                "client_metadata": {"device": "Mobile Camera Live"},
                "verification_status": "verified",
                "created_at": now - timedelta(days=5),
            },
        ]

        for s_data in sessions_seed:
            sess = db.query(AssessmentSession).filter(AssessmentSession.id == s_data["id"]).first()
            if not sess:
                sess = AssessmentSession(**s_data)
                db.add(sess)
            else:
                for k, v in s_data.items():
                    setattr(sess, k, v)
        db.commit()

        # ---------------------------------------------------------------------
        # 5. AI Recommendations
        # ---------------------------------------------------------------------
        recommendations_seed = [
            {
                "id": "REC-4091-01",
                "user_id": "ATH-4091",
                "rules_version": "2.1.0",
                "methodology": "sai_multidimensional_tid",
                "input_data_hash": "hash_ath_4091_2026",
                "is_data_sufficient": True,
                "readiness_score": 94,
                "domain_scores": {"speed": 96, "power": 92, "agility": 88, "strength": 84, "endurance": 78},
                "ranked_sports": [
                    {"sport": "Athletics (100m / 200m Sprint)", "score": 0.94, "rank": 1},
                    {"sport": "Long Jump", "score": 0.88, "rank": 2},
                    {"sport": "Football (Wing)", "score": 0.82, "rank": 3},
                ],
                "disclaimer": "Authoritative evaluation based on SAI National Talent Identification Norms.",
            },
            {
                "id": "REC-3022-01",
                "user_id": "ATH-3022",
                "rules_version": "2.1.0",
                "methodology": "sai_multidimensional_tid",
                "input_data_hash": "hash_ath_3022_2026",
                "is_data_sufficient": True,
                "readiness_score": 92,
                "domain_scores": {"speed": 90, "power": 86, "agility": 95, "strength": 78, "endurance": 85},
                "ranked_sports": [
                    {"sport": "Badminton (Women's Singles)", "score": 0.92, "rank": 1},
                    {"sport": "Squash", "score": 0.86, "rank": 2},
                    {"sport": "Table Tennis", "score": 0.80, "rank": 3},
                ],
                "disclaimer": "Authoritative evaluation based on SAI National Talent Identification Norms.",
            },
            {
                "id": "REC-9014-01",
                "user_id": "ATH-9014",
                "rules_version": "2.1.0",
                "methodology": "sai_multidimensional_tid",
                "input_data_hash": "hash_ath_9014_2026",
                "is_data_sufficient": True,
                "readiness_score": 95,
                "domain_scores": {"speed": 82, "power": 95, "agility": 88, "strength": 98, "endurance": 91},
                "ranked_sports": [
                    {"sport": "Wrestling (Freestyle 74kg)", "score": 0.95, "rank": 1},
                    {"sport": "Judo", "score": 0.89, "rank": 2},
                    {"sport": "Weightlifting", "score": 0.85, "rank": 3},
                ],
                "disclaimer": "Authoritative evaluation based on SAI National Talent Identification Norms.",
            },
            {
                "id": "REC-1288-01",
                "user_id": "ATH-1288",
                "rules_version": "2.1.0",
                "methodology": "sai_multidimensional_tid",
                "input_data_hash": "hash_ath_1288_2026",
                "is_data_sufficient": True,
                "readiness_score": 84,
                "domain_scores": {"speed": 88, "power": 80, "agility": 82, "strength": 74, "endurance": 76},
                "ranked_sports": [
                    {"sport": "Football (Wing Forward)", "score": 0.84, "rank": 1},
                    {"sport": "Athletics (400m)", "score": 0.79, "rank": 2},
                ],
                "disclaimer": "Authoritative evaluation based on SAI National Talent Identification Norms.",
            },
            {
                "id": "REC-3390-01",
                "user_id": "ATH-3390",
                "rules_version": "2.1.0",
                "methodology": "sai_multidimensional_tid",
                "input_data_hash": "hash_ath_3390_2026",
                "is_data_sufficient": True,
                "readiness_score": 96,
                "domain_scores": {"speed": 76, "power": 98, "agility": 80, "strength": 99, "endurance": 74},
                "ranked_sports": [
                    {"sport": "Weightlifting (81kg Clean & Jerk)", "score": 0.96, "rank": 1},
                    {"sport": "Powerlifting", "score": 0.91, "rank": 2},
                ],
                "disclaimer": "Authoritative evaluation based on SAI National Talent Identification Norms.",
            },
            {
                "id": "REC-MOCK-001",
                "user_id": "user_athlete_001",
                "rules_version": "2.1.0",
                "methodology": "sai_multidimensional_tid",
                "input_data_hash": "hash_user_athlete_001_2026",
                "is_data_sufficient": True,
                "readiness_score": 88,
                "domain_scores": {"speed": 85, "power": 85, "agility": 82, "strength": 86, "endurance": 80},
                "ranked_sports": [
                    {"sport": "Cricket (All-Rounder)", "score": 0.88, "rank": 1},
                    {"sport": "Athletics (Middle Distance)", "score": 0.83, "rank": 2},
                ],
                "disclaimer": "Authoritative evaluation based on SAI National Talent Identification Norms.",
            },
        ]

        for r_data in recommendations_seed:
            rec = db.query(AthleteRecommendation).filter(AthleteRecommendation.id == r_data["id"]).first()
            if not rec:
                rec = AthleteRecommendation(**r_data)
                db.add(rec)
            else:
                for k, v in r_data.items():
                    setattr(rec, k, v)
        db.commit()

        # ---------------------------------------------------------------------
        # 6. Coach Feedback
        # ---------------------------------------------------------------------
        feedback_seed = [
            {
                "id": "FB-SAT-01",
                "athlete_id": "ATH-4091",
                "coach_id": "coach_satpal",
                "session_id": "SESS-4091-01",
                "test_id": "thirtyMeterSprint",
                "evaluation_date": now - timedelta(days=2),
                "strengths": "Outstanding block clearance and rapid stride turnover (3.84s).",
                "improvements": "Slight head lift in initial 10m causing premature upright transition.",
                "actionable_advice": "Execute 4x30m sled-resisted accelerations focusing on chin-down forward lean.",
                "follow_up_date": now + timedelta(days=12),
                "status": "published",
            },
            {
                "id": "FB-SAT-02",
                "athlete_id": "ATH-1288",
                "coach_id": "coach_satpal",
                "session_id": "SESS-1288-01",
                "test_id": "squats",
                "evaluation_date": now - timedelta(days=17),
                "strengths": "Good torso alignment and rhythmic breathing cadence.",
                "improvements": "Right knee collapses inward roughly 12° past parallel depth.",
                "actionable_advice": "Integrate banded glute bridges (3x15) and goblet squats with resistance loop.",
                "follow_up_date": now + timedelta(days=5),
                "status": "published",
            },
            {
                "id": "FB-SAT-03",
                "athlete_id": "ATH-3022",
                "coach_id": "coach_satpal",
                "session_id": "SESS-3022-01",
                "test_id": "fiveTenFiveShuttleRun",
                "evaluation_date": now - timedelta(days=2),
                "strengths": "World-class court plant and rebound agility (9.12s).",
                "improvements": "Late-rally aerobic endurance in prolonged game conditions.",
                "actionable_advice": "Add 4x400m high-intensity interval conditioning twice weekly.",
                "follow_up_date": now + timedelta(days=14),
                "status": "published",
            },
            {
                "id": "FB-SAT-04",
                "athlete_id": "ATH-9014",
                "coach_id": "coach_satpal",
                "session_id": "SESS-9014-01",
                "test_id": "pushUps",
                "evaluation_date": now - timedelta(days=1),
                "strengths": "Exceptional upper-body isometric stamina (52 reps).",
                "improvements": "Cervical spine lateral flexibility during bridge recovery.",
                "actionable_advice": "Maintain current strength phase; add targeted neck and thoracic mobility drills.",
                "follow_up_date": now + timedelta(days=20),
                "status": "published",
            },
            {
                "id": "FB-SAT-05",
                "athlete_id": "user_athlete_001",
                "coach_id": "coach_satpal",
                "session_id": "SESS-MOCK-001",
                "test_id": "pushUps",
                "evaluation_date": now - timedelta(days=1),
                "strengths": "Solid pushup technique and consistent cadence.",
                "improvements": "Increase core stability on final 10 repetitions.",
                "actionable_advice": "Practice 3x60s plank holds after every training session.",
                "follow_up_date": now + timedelta(days=10),
                "status": "published",
            },
        ]

        for fb_data in feedback_seed:
            fb = db.query(CoachFeedback).filter(CoachFeedback.id == fb_data["id"]).first()
            if not fb:
                fb = CoachFeedback(**fb_data)
                db.add(fb)
            else:
                for k, v in fb_data.items():
                    setattr(fb, k, v)
        db.commit()

        print(f"Successfully seeded database: {len(coaches_data)} coaches, {len(athletes_data)} athletes, "
              f"{len(sessions_seed)} sessions, {len(recommendations_seed)} recommendations, {len(feedback_seed)} feedback reviews.")
        return True
    finally:
        if close_db_after:
            db.close()


if __name__ == "__main__":
    init_db()
    seed_mock_users_and_coach_data()
