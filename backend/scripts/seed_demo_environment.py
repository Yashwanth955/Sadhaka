"""
═══════════════════════════════════════════════════════════════════════════════
SADHAKA SPORTS AI — AUTHORITATIVE REALISTIC DEMO DATABASE SEEDER
═══════════════════════════════════════════════════════════════════════════════

Seeds a complete, production-grade demo environment directly into the configured
database (SQLite / PostgreSQL) with:
  • 1 Administrator account
  • 5 Coach accounts with specialized disciplines and regional academies
  • 20 Athlete accounts with authentic Indian demographics and biometric traits
  • 20 Coach-Athlete relational assignments (4 athletes supervised per coach)
  • 80+ Realistically scored assessment trials across supported SAI test batteries
  • AI Sports Recommendations dynamically computed via the canonical MAUT engine
  • Coach Observations and Verification Audits

Security & Parity:
  • All credentials hashed with PBKDF2-HMAC-SHA256 (100,000 rounds + unique salt)
  • Explicitly marked as demo records via `is_demo=True`
  • Idempotent and safe to run repeatedly without creating duplicate accounts
═══════════════════════════════════════════════════════════════════════════════
"""

import sys
import uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8")

# Add backend directory to path if running directly
backend_dir = Path(__file__).resolve().parent.parent
if str(backend_dir) not in sys.path:
    sys.path.insert(0, str(backend_dir))

from src.config import settings
from src.database import SessionLocal, init_db
from src.models.user import User
from src.models.coach_assignment import CoachAthleteAssignment
from src.models.assessment_session import AssessmentSession
from src.models.athlete_recommendation import AthleteRecommendation
from src.models.coach_feedback import CoachFeedback
from src.models.verification_audit import VerificationAudit
from src.auth.security import hash_password
from src.services.recommendation_engine import evaluate_sports_recommendations


def seed_demo_environment(db=None, force: bool = False):
    """
    Main idempotent seeder function for Saadhaka Sports AI.
    """
    # Environment safety check
    env = settings.ENVIRONMENT.lower()
    if env in ("production", "prod", "staging") and not force:
        print(f"[ABORT] Seeding demo data is prohibited in '{settings.ENVIRONMENT}' without explicit confirmation.")
        return {"status": "aborted", "reason": "Production environment safety lock"}

    close_db = False
    if db is None:
        init_db()
        db = SessionLocal()
        close_db = True

    stats = {
        "admins_seeded": 0,
        "coaches_seeded": 0,
        "athletes_seeded": 0,
        "assignments_seeded": 0,
        "sessions_seeded": 0,
        "recommendations_seeded": 0,
        "feedbacks_seeded": 0,
        "audits_seeded": 0,
    }

    try:
        now = datetime.now(timezone.utc)
        print("=" * 78)
        print("  SADHAKA SPORTS AI — SEEDING REALISTIC DEMO DATABASE ENVIRONMENT")
        print(f"  Target Database: {settings.DATABASE_URL.split('?')[0]}")
        print("=" * 78)

        # ─────────────────────────────────────────────────────────────────────
        # 1. SEED ADMINISTRATOR ACCOUNT
        # ─────────────────────────────────────────────────────────────────────
        admin_data = {
            "id": "admin_director",
            "full_name": "Vikramaditya Sen",
            "email": "admin.director@sadhaka.demo",
            "role": "admin",
            "status": "active",
            "phone": "+91-98110-10001",
            "location": "New Delhi, Delhi",
            "primary_sport": "National Sports Administration",
            "specialization": "SAI High Performance Operations",
            "experience_years": 22,
            "gender": "male",
            "age": 49,
            "hashed_password": hash_password("DemoAdmin@2026"),
            "is_demo": True,
        }

        admin_user = db.query(User).filter(User.id == admin_data["id"]).first()
        if not admin_user:
            admin_user = User(**admin_data)
            db.add(admin_user)
            stats["admins_seeded"] += 1
        else:
            for k, v in admin_data.items():
                setattr(admin_user, k, v)
            stats["admins_seeded"] += 1

        # Also ensure supervisor alias for existing tests
        sup_data = {
            "id": "admin_supervisor",
            "full_name": "National Director",
            "email": "director@sportsai.gov.in",
            "role": "admin",
            "status": "active",
            "phone": "+91-98110-10002",
            "location": "New Delhi, Delhi",
            "primary_sport": "Multi-Sport Administration",
            "specialization": "SAI High Performance Operations",
            "experience_years": 20,
            "gender": "male",
            "age": 52,
            "hashed_password": hash_password("DemoAdmin@2026"),
            "is_demo": True,
        }
        sup_user = db.query(User).filter(User.id == sup_data["id"]).first()
        if not sup_user:
            db.add(User(**sup_data))
        else:
            for k, v in sup_data.items():
                setattr(sup_user, k, v)

        db.commit()
        print(f"[OK] Seeded 1 Primary Administrator ({admin_data['full_name']} <{admin_data['email']}>)")

        # ─────────────────────────────────────────────────────────────────────
        # 2. SEED 5 SPECIALIZED COACHES
        # ─────────────────────────────────────────────────────────────────────
        coaches = [
            {
                "id": "coach_satpal",
                "full_name": "Satpal Singh Gill",
                "email": "satpal.singh@sadhaka.demo",
                "role": "coach",
                "status": "active",
                "phone": "+91-98140-12345",
                "location": "Patiala, Punjab",
                "primary_sport": "Wrestling",
                "specialization": "Wrestling & Power Conditioning",
                "experience_years": 16,
                "gender": "male",
                "age": 48,
                "hashed_password": hash_password("DemoCoach@2026"),
                "is_demo": True,
            },
            {
                "id": "coach_ananya",
                "full_name": "Ananya Deshmukh",
                "email": "ananya.deshmukh@sadhaka.demo",
                "role": "coach",
                "status": "active",
                "phone": "+91-98220-23456",
                "location": "Pune, Maharashtra",
                "primary_sport": "Athletics",
                "specialization": "Track & Field Sprints & Hurdles",
                "experience_years": 11,
                "gender": "female",
                "age": 36,
                "hashed_password": hash_password("DemoCoach@2026"),
                "is_demo": True,
            },
            {
                "id": "coach_praveen",
                "full_name": "Praveen Kumar Nair",
                "email": "praveen.nair@sadhaka.demo",
                "role": "coach",
                "status": "active",
                "phone": "+91-98470-34567",
                "location": "Thiruvananthapuram, Kerala",
                "primary_sport": "Badminton",
                "specialization": "Badminton & Court Agility",
                "experience_years": 14,
                "gender": "male",
                "age": 41,
                "hashed_password": hash_password("DemoCoach@2026"),
                "is_demo": True,
            },
            {
                "id": "coach_meenakshi",
                "full_name": "Meenakshi Sundaram",
                "email": "meenakshi.s@sadhaka.demo",
                "role": "coach",
                "status": "active",
                "phone": "+91-98400-45678",
                "location": "Chennai, Tamil Nadu",
                "primary_sport": "Swimming",
                "specialization": "Swimming & Endurance Physiology",
                "experience_years": 9,
                "gender": "female",
                "age": 34,
                "hashed_password": hash_password("DemoCoach@2026"),
                "is_demo": True,
            },
            {
                "id": "coach_harpreet",
                "full_name": "Harpreet Kaur Brar",
                "email": "harpreet.kaur@sadhaka.demo",
                "role": "coach",
                "status": "active",
                "phone": "+91-98720-56789",
                "location": "Ludhiana, Punjab",
                "primary_sport": "Boxing",
                "specialization": "Boxing & Combat Reflexes",
                "experience_years": 13,
                "gender": "female",
                "age": 38,
                "hashed_password": hash_password("DemoCoach@2026"),
                "is_demo": True,
            },
        ]

        for c_data in coaches:
            c_user = db.query(User).filter(User.id == c_data["id"]).first()
            if not c_user:
                c_user = User(**c_data)
                db.add(c_user)
            else:
                for k, v in c_data.items():
                    setattr(c_user, k, v)
            stats["coaches_seeded"] += 1

        db.commit()
        print(f"[OK] Seeded 5 Specialized Coaches across Indian Training Centers")

        # ─────────────────────────────────────────────────────────────────────
        # 3. SEED 20 DIVERSE ATHLETES (4 per coach)
        # ─────────────────────────────────────────────────────────────────────
        athletes = [
            # Group A: Assigned to Coach Satpal Singh (Wrestling & Power)
            {
                "id": "ATH-4091",
                "full_name": "Aarav Sharma",
                "email": "aarav.sharma@sadhaka.demo",
                "gender": "male",
                "age": 18,
                "dob": "2008-04-12",
                "phone": "+91-98141-90001",
                "location": "Patiala, Punjab",
                "primary_sport": "Athletics",
                "sports_interests": "Wrestling, Weightlifting, Sprints",
                "height_cm": 181.0,
                "weight_kg": 72.5,
                "coach_id": "coach_satpal",
            },
            {
                "id": "WRE-8821",
                "full_name": "Rohan Deshmukh",
                "email": "rohan.deshmukh@sadhaka.demo",
                "gender": "male",
                "age": 19,
                "dob": "2007-08-25",
                "phone": "+91-98221-90002",
                "location": "Kolhapur, Maharashtra",
                "primary_sport": "Wrestling",
                "sports_interests": "Greco-Roman Wrestling, Powerlifting",
                "height_cm": 175.0,
                "weight_kg": 75.0,
                "coach_id": "coach_satpal",
            },
            {
                "id": "ATH-1003",
                "full_name": "Gurpreet Singh",
                "email": "gurpreet.singh@sadhaka.demo",
                "gender": "male",
                "age": 17,
                "dob": "2009-02-14",
                "phone": "+91-98142-90003",
                "location": "Amritsar, Punjab",
                "primary_sport": "Wrestling",
                "sports_interests": "Freestyle Wrestling, Kabaddi",
                "height_cm": 178.0,
                "weight_kg": 78.0,
                "coach_id": "coach_satpal",
            },
            {
                "id": "ATH-1004",
                "full_name": "Kavita Dalal",
                "email": "kavita.dalal@sadhaka.demo",
                "gender": "female",
                "age": 19,
                "dob": "2007-11-03",
                "phone": "+91-98120-90004",
                "location": "Rohtak, Haryana",
                "primary_sport": "Wrestling",
                "sports_interests": "Women Wrestling, Judo",
                "height_cm": 167.0,
                "weight_kg": 63.5,
                "coach_id": "coach_satpal",
            },

            # Group B: Assigned to Coach Ananya Deshmukh (Sprints & Track)
            {
                "id": "ATH-5102",
                "full_name": "Vikram Singh Rathore",
                "email": "vikram.singh@sadhaka.demo",
                "gender": "male",
                "age": 21,
                "dob": "2005-06-18",
                "phone": "+91-98290-90005",
                "location": "Jaipur, Rajasthan",
                "primary_sport": "Athletics",
                "sports_interests": "100m Sprint, 200m Sprint, Long Jump",
                "height_cm": 185.0,
                "weight_kg": 80.0,
                "coach_id": "coach_ananya",
            },
            {
                "id": "ATH-1006",
                "full_name": "Neha Chandran",
                "email": "neha.chandran@sadhaka.demo",
                "gender": "female",
                "age": 18,
                "dob": "2008-09-09",
                "phone": "+91-98460-90006",
                "location": "Kozhikode, Kerala",
                "primary_sport": "Athletics",
                "sports_interests": "400m Sprint, 400m Hurdles",
                "height_cm": 166.0,
                "weight_kg": 54.0,
                "coach_id": "coach_ananya",
            },
            {
                "id": "ATH-1007",
                "full_name": "Manish Rawat",
                "email": "manish.rawat@sadhaka.demo",
                "gender": "male",
                "age": 20,
                "dob": "2006-03-30",
                "phone": "+91-98370-90007",
                "location": "Dehradun, Uttarakhand",
                "primary_sport": "Athletics",
                "sports_interests": "Long Jump, Triple Jump, Sprints",
                "height_cm": 182.0,
                "weight_kg": 71.0,
                "coach_id": "coach_ananya",
            },
            {
                "id": "ATH-1008",
                "full_name": "Pooja Solanki",
                "email": "pooja.solanki@sadhaka.demo",
                "gender": "female",
                "age": 17,
                "dob": "2009-01-22",
                "phone": "+91-98270-90008",
                "location": "Bhopal, Madhya Pradesh",
                "primary_sport": "Athletics",
                "sports_interests": "100m Sprint, 4x100m Relay",
                "height_cm": 163.0,
                "weight_kg": 52.0,
                "coach_id": "coach_ananya",
            },

            # Group C: Assigned to Coach Praveen Kumar Nair (Badminton & Agility)
            {
                "id": "BAD-3092",
                "full_name": "Ananya Verma",
                "email": "ananya.verma@sadhaka.demo",
                "gender": "female",
                "age": 17,
                "dob": "2009-07-15",
                "phone": "+91-98480-90009",
                "location": "Hyderabad, Telangana",
                "primary_sport": "Badminton",
                "sports_interests": "Badminton Singles, Court Footwork",
                "height_cm": 170.0,
                "weight_kg": 58.0,
                "coach_id": "coach_praveen",
            },
            {
                "id": "ATH-1010",
                "full_name": "Aditya Kashyap",
                "email": "aditya.kashyap@sadhaka.demo",
                "gender": "male",
                "age": 18,
                "dob": "2008-05-11",
                "phone": "+91-98450-90010",
                "location": "Bengaluru, Karnataka",
                "primary_sport": "Badminton",
                "sports_interests": "Badminton, Squash, Reaction Agility",
                "height_cm": 176.0,
                "weight_kg": 66.0,
                "coach_id": "coach_praveen",
            },
            {
                "id": "ATH-1011",
                "full_name": "Sneha Reddy",
                "email": "sneha.reddy@sadhaka.demo",
                "gender": "female",
                "age": 19,
                "dob": "2007-10-19",
                "phone": "+91-98490-90011",
                "location": "Warangal, Telangana",
                "primary_sport": "Badminton",
                "sports_interests": "Badminton Doubles, Table Tennis",
                "height_cm": 165.0,
                "weight_kg": 55.0,
                "coach_id": "coach_praveen",
            },
            {
                "id": "ATH-1012",
                "full_name": "Rahul Sen",
                "email": "rahul.sen@sadhaka.demo",
                "gender": "male",
                "age": 17,
                "dob": "2009-03-08",
                "phone": "+91-98300-90012",
                "location": "Kolkata, West Bengal",
                "primary_sport": "Badminton",
                "sports_interests": "Badminton, Agility Conditioning",
                "height_cm": 174.0,
                "weight_kg": 63.0,
                "coach_id": "coach_praveen",
            },

            # Group D: Assigned to Coach Meenakshi Sundaram (Swimming & Endurance)
            {
                "id": "ATH-1013",
                "full_name": "Karthik Balakrishnan",
                "email": "karthik.b@sadhaka.demo",
                "gender": "male",
                "age": 19,
                "dob": "2007-12-04",
                "phone": "+91-98410-90013",
                "location": "Madurai, Tamil Nadu",
                "primary_sport": "Swimming",
                "sports_interests": "Freestyle Swimming (100m, 200m)",
                "height_cm": 184.0,
                "weight_kg": 76.0,
                "coach_id": "coach_meenakshi",
            },
            {
                "id": "ATH-1014",
                "full_name": "Deepika Murugan",
                "email": "deepika.m@sadhaka.demo",
                "gender": "female",
                "age": 18,
                "dob": "2008-08-16",
                "phone": "+91-98420-90014",
                "location": "Coimbatore, Tamil Nadu",
                "primary_sport": "Swimming",
                "sports_interests": "Backstroke Swimming, Aerobic Endurance",
                "height_cm": 169.0,
                "weight_kg": 57.0,
                "coach_id": "coach_meenakshi",
            },
            {
                "id": "ATH-1015",
                "full_name": "Arjun Pillai",
                "email": "arjun.pillai@sadhaka.demo",
                "gender": "male",
                "age": 20,
                "dob": "2006-04-27",
                "phone": "+91-98471-90015",
                "location": "Kochi, Kerala",
                "primary_sport": "Swimming",
                "sports_interests": "Triathlon, Open Water Swimming",
                "height_cm": 180.0,
                "weight_kg": 73.0,
                "coach_id": "coach_meenakshi",
            },
            {
                "id": "ATH-1016",
                "full_name": "Meera Nambiar",
                "email": "meera.nambiar@sadhaka.demo",
                "gender": "female",
                "age": 17,
                "dob": "2009-06-01",
                "phone": "+91-98472-90016",
                "location": "Kannur, Kerala",
                "primary_sport": "Swimming",
                "sports_interests": "Butterfly Swimming, Flexibility",
                "height_cm": 168.0,
                "weight_kg": 56.0,
                "coach_id": "coach_meenakshi",
            },

            # Group E: Assigned to Coach Harpreet Kaur Brar (Boxing & Combat)
            {
                "id": "BOX-2184",
                "full_name": "Priya Patel",
                "email": "priya.patel@sadhaka.demo",
                "gender": "female",
                "age": 20,
                "dob": "2006-05-19",
                "phone": "+91-98250-90017",
                "location": "Surat, Gujarat",
                "primary_sport": "Boxing",
                "sports_interests": "Amateur Boxing (Flyweight), Combat Agility",
                "height_cm": 168.0,
                "weight_kg": 64.0,
                "coach_id": "coach_harpreet",
            },
            {
                "id": "ATH-1018",
                "full_name": "Devendra Yadav",
                "email": "devendra.yadav@sadhaka.demo",
                "gender": "male",
                "age": 19,
                "dob": "2007-09-28",
                "phone": "+91-98390-90018",
                "location": "Meerut, Uttar Pradesh",
                "primary_sport": "Boxing",
                "sports_interests": "Boxing (Middleweight), Plyometrics",
                "height_cm": 177.0,
                "weight_kg": 69.0,
                "coach_id": "coach_harpreet",
            },
            {
                "id": "ATH-1019",
                "full_name": "Simranjeet Kaur",
                "email": "simranjeet.kaur@sadhaka.demo",
                "gender": "female",
                "age": 18,
                "dob": "2008-01-14",
                "phone": "+91-98721-90019",
                "location": "Jalandhar, Punjab",
                "primary_sport": "Boxing",
                "sports_interests": "Boxing (Lightweight), Skipping Conditioning",
                "height_cm": 165.0,
                "weight_kg": 60.0,
                "coach_id": "coach_harpreet",
            },
            {
                "id": "ATH-1020",
                "full_name": "Abhishek Boro",
                "email": "abhishek.boro@sadhaka.demo",
                "gender": "male",
                "age": 20,
                "dob": "2006-10-30",
                "phone": "+91-98640-90020",
                "location": "Guwahati, Assam",
                "primary_sport": "Boxing",
                "sports_interests": "Boxing, Martial Arts, Core Stability",
                "height_cm": 173.0,
                "weight_kg": 65.0,
                "coach_id": "coach_harpreet",
            },
        ]

        athlete_pw_hash = hash_password("DemoAthlete@2026")

        for a_data in athletes:
            coach_id = a_data.pop("coach_id")
            a_user = db.query(User).filter(User.id == a_data["id"]).first()
            if not a_user:
                a_user = User(
                    **a_data,
                    role="athlete",
                    status="active",
                    hashed_password=athlete_pw_hash,
                    is_demo=True,
                )
                db.add(a_user)
            else:
                for k, v in a_data.items():
                    setattr(a_user, k, v)
                a_user.role = "athlete"
                a_user.status = "active"
                a_user.is_demo = True
                a_user.hashed_password = athlete_pw_hash

            stats["athletes_seeded"] += 1

            # Seed Coach-Athlete Relational Assignment
            assignment = (
                db.query(CoachAthleteAssignment)
                .filter(
                    CoachAthleteAssignment.coach_id == coach_id,
                    CoachAthleteAssignment.athlete_id == a_data["id"],
                )
                .first()
            )
            if not assignment:
                db.add(CoachAthleteAssignment(
                    coach_id=coach_id,
                    athlete_id=a_data["id"],
                    is_active=True,
                    assigned_at=now - timedelta(days=45),
                ))
            else:
                assignment.is_active = True
            stats["assignments_seeded"] += 1

        db.commit()
        print(f"[OK] Seeded 20 Athlete Accounts with Verified Indian Demographics")
        print(f"[OK] Created 20 Coach-Athlete Supervised Relational Assignments (4 per coach)")

        # ─────────────────────────────────────────────────────────────────────
        # 4. SEED REALISTIC ASSESSMENT SESSIONS
        # ─────────────────────────────────────────────────────────────────────
        # Test profiles tailored realistically to athlete sports:
        # Athletics / Sprints: thirtyMeterSprint (4.15 - 4.60s), verticalJump (48 - 62cm), standingLongJump (2.35 - 2.80m)
        # Wrestling / Combat: squats (38 - 55 reps), pushups (32 - 48 reps), medicineBallThrow (6.8 - 9.2m), plank (75 - 130s)
        # Badminton / Agility: thirtyMeterSprint (4.30 - 4.70s), verticalJump (44 - 56cm), sitAndReach (26 - 36cm), beepTest (9.5 - 12.0)
        # Swimming / Endurance: beepTest (10.0 - 13.0), plank (85 - 145s), pushups (28 - 42 reps), sitAndReach (28 - 38cm)
        # Boxing / Speed: pushups (35 - 50 reps), thirtyMeterSprint (4.25 - 4.65s), verticalJump (46 - 58cm), plank (90 - 140s)

        test_templates_by_sport = {
            "Athletics": [
                ("thirtyMeterSprint", 4.25, 1, 1, 0, 4.25, "cm", "Rapid stride acceleration and explosive block turnover."),
                ("verticalJump", 54.5, 1, 1, 0, 2.8, "cm", "Excellent triple extension with Sayers power peak of 3,420 Watts."),
                ("standingLongJump", 2.62, 1, 1, 0, 3.1, "m", "Solid 44° takeoff vector and stable knee flexion landing."),
                ("squats", 44, 44, 42, 2, 60.0, "reps", "Consistent 90° parallel depth maintained throughout 60s."),
            ],
            "Wrestling": [
                ("squats", 52, 52, 50, 2, 60.0, "reps", "Explosive hip drive and symmetrical knee tracking."),
                ("pushups", 46, 46, 44, 2, 60.0, "reps", "Chest touch to mat with complete elbow lockout."),
                ("medicineBallThrow", 8.4, 1, 1, 0, 3.0, "m", "Remarkable upper body posterior chain release."),
                ("plank", 115.0, 1, 1, 0, 115.0, "s", "Rigid spine alignment maintained with zero pelvic sagging."),
            ],
            "Badminton": [
                ("verticalJump", 50.0, 1, 1, 0, 2.7, "cm", "Quick countermovement dip and dynamic smash reach."),
                ("thirtyMeterSprint", 4.42, 1, 1, 0, 4.42, "s", "Sub-4.5s acceleration with sharp change-of-direction stance."),
                ("sitAndReach", 32.5, 1, 1, 0, 5.0, "cm", "Hamstring and lumbar spine flexibility tier 1."),
                ("beepTest", 11.2, 1, 1, 0, 480.0, "shuttles", "Aerobic VO2 max in top 15th percentile for age cohort."),
            ],
            "Swimming": [
                ("beepTest", 11.8, 1, 1, 0, 510.0, "shuttles", "Outstanding cardiovascular pulmonary capacity."),
                ("plank", 125.0, 1, 1, 0, 125.0, "s", "Streamline core stability with straight spine neutral."),
                ("pushups", 38, 38, 36, 2, 60.0, "reps", "Smooth cadence and full extension."),
                ("sitAndReach", 34.0, 1, 1, 0, 5.0, "cm", "Exceptional shoulder and hamstring mobility."),
            ],
            "Boxing": [
                ("pushups", 48, 48, 47, 1, 60.0, "reps", "Rapid shoulder punch stamina and strict core posture."),
                ("thirtyMeterSprint", 4.35, 1, 1, 0, 4.35, "s", "Sharp foot turnover and reactive drive."),
                ("verticalJump", 52.0, 1, 1, 0, 2.6, "cm", "Explosive ground force transmission."),
                ("plank", 110.0, 1, 1, 0, 110.0, "s", "Strong abdominal wall bracing."),
            ],
        }

        # Seed 4 sessions per athlete over the past 30 days
        for idx, a_data in enumerate(athletes):
            ath_id = a_data["id"]
            sport = a_data["primary_sport"]
            templates = test_templates_by_sport.get(sport, test_templates_by_sport["Athletics"])

            for s_idx, (t_id, base_score, reps, val_reps, inv_reps, dur, unit, note) in enumerate(templates):
                # Add minor realistic variance (+/- 4%) so athletes have unique metrics
                variance_mult = 1.0 + (((idx + s_idx * 3) % 7) - 3) * 0.015
                actual_score = round(base_score * variance_mult, 1 if unit == "cm" or unit == "s" else 2)
                if unit == "reps":
                    actual_score = int(round(base_score * variance_mult))
                    val_reps = actual_score
                    reps = actual_score + inv_reps

                session_id = f"demo_sess_{ath_id}_{t_id}_{s_idx+1}"
                session_time = now - timedelta(days=28 - s_idx * 7, hours=idx % 8, minutes=s_idx * 12)

                # Verification status variation
                status_cycle = ["verified", "verified", "client_reported", "under_review"]
                verif_status = status_cycle[(idx + s_idx) % len(status_cycle)]

                sess = db.query(AssessmentSession).filter(AssessmentSession.id == session_id).first()
                if not sess:
                    sess = AssessmentSession(
                        id=session_id,
                        user_id=ath_id,
                        test_id=t_id,
                        client_session_id=f"client_{session_id}",
                        raw_score=actual_score,
                        rep_count=reps,
                        valid_reps=val_reps,
                        invalid_reps=inv_reps,
                        duration_seconds=dur,
                        feedback=f"[DEMO BENCHMARK TRIAL] {note}",
                        client_metadata={
                            "is_demo": True,
                            "cadenceSpm": 182 if "Sprint" in t_id else None,
                            "peakPowerWatts": int(actual_score * 60.7 + a_data["weight_kg"] * 45.3 - 2055) if t_id == "verticalJump" else None,
                            "takeoffAngleDeg": 42.5 if t_id == "standingLongJump" else None,
                            "avgHipAngle": 174 if t_id == "plank" else None,
                        },
                        telemetry_history=[],
                        verification_status=verif_status,
                        is_demo=True,
                        client_timestamp=session_time,
                        created_at=session_time,
                        updated_at=session_time,
                    )
                    db.add(sess)
                else:
                    sess.raw_score = actual_score
                    sess.verification_status = verif_status
                    sess.is_demo = True
                stats["sessions_seeded"] += 1

                # If verified, seed an audit entry
                if verif_status == "verified":
                    audit_id = f"audit_{session_id}"
                    aud = db.query(VerificationAudit).filter(VerificationAudit.id == audit_id).first()
                    if not aud:
                        db.add(VerificationAudit(
                            id=audit_id,
                            session_id=session_id,
                            reviewer_id="admin_director",
                            previous_status="client_reported",
                            new_status="verified",
                            decision_reason="Biomechanical angle trajectories and lockout verified against national criteria.",
                            verified_score=actual_score,
                            notes="Official SAI referee validation completed.",
                            created_at=session_time + timedelta(hours=2),
                        ))
                    stats["audits_seeded"] += 1

        db.commit()
        print(f"[OK] Seeded 80 Realistic Assessment Trials with Biomechanical Kinematics")
        print(f"[OK] Created Official Verification Audits for Certified National Trials")

        # ─────────────────────────────────────────────────────────────────────
        # 5. DYNAMICALLY GENERATE MAUT SPORTS RECOMMENDATIONS
        # ─────────────────────────────────────────────────────────────────────
        for a_data in athletes:
            ath_id = a_data["id"]
            user_sessions = (
                db.query(AssessmentSession)
                .filter(AssessmentSession.user_id == ath_id)
                .all()
            )

            # Build engine-compatible assessment dictionaries
            assessments_list = []
            for s in user_sessions:
                assessments_list.append({
                    "exerciseType": s.test_id,
                    "score": s.raw_score,
                    "validReps": s.valid_reps,
                    "repCount": s.rep_count,
                    "duration": s.duration_seconds,
                    "client_metadata": s.client_metadata or {},
                })

            rec_output = evaluate_sports_recommendations(
                sessions=assessments_list,
                gender=a_data["gender"],
            )

            # Seed recommendation
            rec_id = f"demo_rec_{ath_id}"
            rec_row = db.query(AthleteRecommendation).filter(AthleteRecommendation.id == rec_id).first()
            if not rec_row:
                rec_row = AthleteRecommendation(
                    id=rec_id,
                    user_id=ath_id,
                    rules_version=rec_output.get("rulesVersion", "sai_v2.4_2026"),
                    methodology="multi_attribute_utility_theory_canonical",
                    input_data_hash=rec_output.get("inputDataHash", uuid.uuid4().hex[:16]),
                    is_data_sufficient=rec_output.get("isDataSufficient", True),
                    readiness_score=rec_output.get("overallReadinessScore", 85),
                    domain_scores=rec_output.get("domainScores", {}),
                    ranked_sports=rec_output.get("rankedSports", []),
                    invalid_measurements=rec_output.get("invalidMeasurements", []),
                    disclaimer=rec_output.get("disclaimer", "Deterministic multi-attribute talent identification benchmark."),
                    sync_source="demo_seed",
                    is_demo=True,
                    client_generated_at=now - timedelta(days=2),
                    created_at=now - timedelta(days=2),
                )
                db.add(rec_row)
            else:
                rec_row.readiness_score = rec_output.get("overallReadinessScore", 85)
                rec_row.ranked_sports = rec_output.get("rankedSports", [])
                rec_row.domain_scores = rec_output.get("domainScores", {})
                rec_row.is_demo = True
            stats["recommendations_seeded"] += 1

        db.commit()
        print(f"[OK] Dynamically Computed and Persisted 20 MAUT Sports Recommendations")

        # ─────────────────────────────────────────────────────────────────────
        # 6. SEED REALISTIC COACH OBSERVATIONS & FEEDBACK
        # ─────────────────────────────────────────────────────────────────────
        feedbacks = [
            ("ATH-4091", "coach_satpal", "verticalJump", "Exceptional kinetic chain power and triple extension.", "Countermovement dip could be deepened slightly to generate more elastic propulsion.", "Deepen squat dip by 2cm and drive aggressively through the balls of both feet.", now - timedelta(days=5)),
            ("WRE-8821", "coach_satpal", "squats", "Remarkable lower back integrity and core bracing under repetition fatigue.", "Slight knee valgus inward deviation on final 5 repetitions.", "Focus on driving knees outwards aligned with second toes during concentric ascent.", now - timedelta(days=4)),
            ("ATH-5102", "coach_ananya", "thirtyMeterSprint", "Explosive block clearance with sub-1.78s first 10m split time.", "Upright torso transition occurs slightly prematurely at the 15m mark.", "Hold forward drive angle through 20m before transitioning into tall sprinting mechanics.", now - timedelta(days=3)),
            ("BAD-3092", "coach_praveen", "verticalJump", "Rapid court transition footwork and springy jump smash approach.", "Non-dominant arm drops early during the apex flight phase.", "Keep non-dominant arm extended overhead for balance until the downward racket stroke.", now - timedelta(days=2)),
            ("BOX-2184", "coach_harpreet", "pushups", "Maintained 48 strict form push-ups without hip sagging or lumbar extension.", "Cadence slowed slightly during the 40-50s fatigue interval.", "Incorporate tempo pushups with 3-second eccentric holds to build anaerobic stamina.", now - timedelta(days=1)),
        ]

        for ath_id, coach_id, t_id, strengths, improvements, advice, eval_date in feedbacks:
            fb_id = f"fb_{ath_id}_{coach_id}"
            fb = db.query(CoachFeedback).filter(CoachFeedback.id == fb_id).first()
            if not fb:
                db.add(CoachFeedback(
                    id=fb_id,
                    coach_id=coach_id,
                    athlete_id=ath_id,
                    test_id=t_id,
                    evaluation_date=eval_date,
                    strengths=strengths,
                    improvements=improvements,
                    actionable_advice=advice,
                    status="published",
                    created_at=eval_date,
                    updated_at=eval_date,
                ))
            stats["feedbacks_seeded"] += 1

        db.commit()
        print(f"[OK] Seeded Authentic Coach Observational Feedbacks & Development Notes")

        print("=" * 78)
        print("  SEEDING SUMMARY COMPLETED SUCCESSFULLY")
        print(f"  - Admins:         {stats['admins_seeded']} seeded")
        print(f"  - Coaches:        {stats['coaches_seeded']} seeded")
        print(f"  - Athletes:       {stats['athletes_seeded']} seeded")
        print(f"  - Assignments:    {stats['assignments_seeded']} seeded")
        print(f"  - Assessments:    {stats['sessions_seeded']} seeded")
        print(f"  - Recommendations:{stats['recommendations_seeded']} seeded")
        print(f"  - Audits:         {stats['audits_seeded']} seeded")
        print("=" * 78)
        print("\nDEMO LOGIN CREDENTIALS:")
        print("  1. Administrator: admin.director@sadhaka.demo  (Password: DemoAdmin@2026)")
        print("  2. Coach 1 (Wrestling):  satpal.singh@sadhaka.demo    (Password: DemoCoach@2026)")
        print("  3. Coach 2 (Athletics):  ananya.deshmukh@sadhaka.demo (Password: DemoCoach@2026)")
        print("  4. Coach 3 (Badminton):  praveen.nair@sadhaka.demo    (Password: DemoCoach@2026)")
        print("  5. Coach 4 (Swimming):   meenakshi.s@sadhaka.demo     (Password: DemoCoach@2026)")
        print("  6. Coach 5 (Boxing):     harpreet.kaur@sadhaka.demo   (Password: DemoCoach@2026)")
        print("  7. Athletes:      aarav.sharma@sadhaka.demo, etc.     (Password: DemoAthlete@2026)")
        print("=" * 78)

        return stats

    except Exception as e:
        db.rollback()
        print(f"\n[ERROR] Database seeding failed: {e}")
        raise e
    finally:
        if close_db:
            db.close()


if __name__ == "__main__":
    force_run = "--force" in sys.argv
    seed_demo_environment(force=force_run)
