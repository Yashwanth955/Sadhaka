"""
SADHAKA — Reusable, Deterministic, Idempotent Realistic Demo Data Seeder.

Safely populates the authoritative backend SQLite database (or configured DATABASE_URL)
with interconnected, physically plausible demonstration records while strictly preserving
all genuine athlete accounts, real assessments, uploaded media, authentication accounts,
and test/sport configurations.

Safety guarantees:
  - Every generated user, assessment session, and recommendation has is_demo=1,
    deterministic IDs prefixed with 'DEMO-', and reserved '@example.com' emails.
  - Zero fake video URLs or fabricated video files (video_upload_status='none').
  - Zero Firebase Auth / Firestore writes.
  - Uses actual src.services.recommendation_engine.evaluate_sports_recommendations()
    for all MAUT rankings, domain scores, completeness, and readinessScore values.
  - Uses actual src.auth.security.hash_password() with a per-run CSPRNG password
    for demo coaches (no hardcoded password or auth bypass).
  - Supports --dry-run, --apply, and explicitly confirmed --cleanup --confirm-delete-demo.
  - Cleanup NEVER touches non-demo users, Yashwanth V, admin_director, coach_satpal, or real media.

Usage:
  python scripts/seed_realistic_demo.py --dry-run
  python scripts/seed_realistic_demo.py --apply
  python scripts/seed_realistic_demo.py --apply --athletes 150 --coaches 25 --sessions 2000 --seed 20261223
  python scripts/seed_realistic_demo.py --cleanup --confirm-delete-demo
"""

from __future__ import annotations

import argparse
import hashlib
import json
import math
import random
import secrets
import shutil
import sqlite3
import sys
import uuid
from collections import Counter, defaultdict
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

BACKEND_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BACKEND_DIR))

from src.auth.security import hash_password
from src.services.recommendation_engine import (
    CANONICAL_RULES,
    CURRENT_RULES_VERSION,
    evaluate_sports_recommendations,
)

# ---------------------------------------------------------------------------
# Constants & Canonical Datasets
# ---------------------------------------------------------------------------

DB_PATH = BACKEND_DIR / "sports_ai.db"
DEMO_EMAIL_DOMAIN = "example.com"
PROTECTED_USER_IDS = {"admin_director", "coach_satpal", "iPuMRPrEd0ZMShj6oVEl2PBMcMi1"}

SPORTS_CATALOG = [
    ("cricket", "Cricket"),
    ("football", "Football"),
    ("hockey", "Hockey"),
    ("badminton", "Badminton"),
    ("basketball", "Basketball"),
    ("volleyball", "Volleyball"),
    ("wrestling", "Wrestling"),
    ("boxing", "Boxing"),
    ("kabaddi", "Kabaddi"),
    ("kho-kho", "Kho-Kho"),
    ("athletics", "Athletics (Track & Field)"),
]

SPORT_DISPLAY_MAP = dict(SPORTS_CATALOG)
SPORT_WEIGHTS = {
    "Cricket": 14,
    "Football": 13,
    "Athletics (Track & Field)": 12,
    "Kabaddi": 11,
    "Badminton": 9,
    "Basketball": 8,
    "Wrestling": 8,
    "Boxing": 7,
    "Hockey": 7,
    "Volleyball": 6,
    "Kho-Kho": 5,
}

# Authentic state -> [(district, city, area_type), ...] mapping across 15 Indian states
GEO_DATA: Dict[str, List[Tuple[str, str, str]]] = {
    "Karnataka": [
        ("Bengaluru Urban", "Bengaluru", "urban"),
        ("Mysuru", "Mysuru", "urban"),
        ("Dakshina Kannada", "Mangaluru", "semi-urban"),
        ("Dharwad", "Hubballi", "semi-urban"),
        ("Mandya", "Maddur", "rural"),
    ],
    "Andhra Pradesh": [
        ("Visakhapatnam", "Visakhapatnam", "urban"),
        ("NTR", "Vijayawada", "urban"),
        ("Guntur", "Tenali", "semi-urban"),
        ("Anantapur", "Guntakal", "rural"),
    ],
    "Telangana": [
        ("Hyderabad", "Hyderabad", "urban"),
        ("Warangal", "Warangal", "semi-urban"),
        ("Karimnagar", "Karimnagar", "semi-urban"),
        ("Nalgonda", "Miryalaguda", "rural"),
    ],
    "Tamil Nadu": [
        ("Chennai", "Chennai", "urban"),
        ("Coimbatore", "Coimbatore", "urban"),
        ("Madurai", "Madurai", "semi-urban"),
        ("Thanjavur", "Kumbakonam", "rural"),
    ],
    "Kerala": [
        ("Ernakulam", "Kochi", "urban"),
        ("Thiruvananthapuram", "Thiruvananthapuram", "urban"),
        ("Kozhikode", "Kozhikode", "semi-urban"),
        ("Palakkad", "Ottapalam", "rural"),
    ],
    "Maharashtra": [
        ("Pune", "Pune", "urban"),
        ("Mumbai Suburban", "Mumbai", "urban"),
        ("Kolhapur", "Kolhapur", "semi-urban"),
        ("Satara", "Karad", "rural"),
    ],
    "Punjab": [
        ("Ludhiana", "Ludhiana", "urban"),
        ("Jalandhar", "Jalandhar", "semi-urban"),
        ("Patiala", "Patiala", "semi-urban"),
        ("Tarn Taran", "Patti", "rural"),
    ],
    "Haryana": [
        ("Rohtak", "Rohtak", "semi-urban"),
        ("Bhiwani", "Bhiwani", "rural"),
        ("Sonipat", "Sonipat", "semi-urban"),
        ("Gurugram", "Gurugram", "urban"),
    ],
    "Rajasthan": [
        ("Jaipur", "Jaipur", "urban"),
        ("Jodhpur", "Jodhpur", "semi-urban"),
        ("Udaipur", "Udaipur", "semi-urban"),
        ("Churu", "Sujangarh", "rural"),
    ],
    "Uttar Pradesh": [
        ("Lucknow", "Lucknow", "urban"),
        ("Varanasi", "Varanasi", "semi-urban"),
        ("Meerut", "Meerut", "semi-urban"),
        ("Muzaffarnagar", "Khatauli", "rural"),
    ],
    "Odisha": [
        ("Khordha", "Bhubaneswar", "urban"),
        ("Cuttack", "Cuttack", "semi-urban"),
        ("Sundargarh", "Rourkela", "semi-urban"),
        ("Mayurbhanj", "Baripada", "rural"),
    ],
    "West Bengal": [
        ("Kolkata", "Kolkata", "urban"),
        ("North 24 Parganas", "Barasat", "semi-urban"),
        ("Darjeeling", "Siliguri", "semi-urban"),
        ("Bankura", "Bishnupur", "rural"),
    ],
    "Gujarat": [
        ("Ahmedabad", "Ahmedabad", "urban"),
        ("Surat", "Surat", "urban"),
        ("Vadodara", "Vadodara", "semi-urban"),
        ("Banaskantha", "Palanpur", "rural"),
    ],
    "Madhya Pradesh": [
        ("Indore", "Indore", "urban"),
        ("Bhopal", "Bhopal", "urban"),
        ("Jabalpur", "Jabalpur", "semi-urban"),
        ("Sehore", "Ashta", "rural"),
    ],
    "Assam": [
        ("Kamrup Metropolitan", "Guwahati", "urban"),
        ("Dibrugarh", "Dibrugarh", "semi-urban"),
        ("Jorhat", "Jorhat", "semi-urban"),
        ("Nagaon", "Hojai", "rural"),
    ],
}

MALE_FIRST_NAMES = [
    "Arjun", "Aditya", "Rohit", "Karthik", "Rahul", "Vivek", "Nikhil", "Siddharth",
    "Pranav", "Varun", "Kiran", "Harsh", "Manish", "Abhishek", "Deepak", "Sandeep",
    "Akash", "Rakesh", "Suresh", "Vikram", "Gaurav", "Tejas", "Sagar", "Chetan",
    "Mohit", "Yuvraj", "Shubham", "Ajay", "Pavan", "Naveen", "Dinesh", "Ganesh",
    "Ankit", "Hemant", "Ishaan", "Kunal", "Lalit", "Mayank", "Omkar", "Ritesh",
    "Sameer", "Tanmay", "Uday", "Vishal", "Dev", "Rohan", "Harpreet", "Gurpreet",
]

FEMALE_FIRST_NAMES = [
    "Ananya", "Priya", "Kavya", "Sneha", "Aishwarya", "Meera", "Riya", "Diya",
    "Pooja", "Neha", "Swati", "Shruti", "Divya", "Aditi", "Nandini", "Tanvi",
    "Bhavana", "Ishita", "Kajal", "Lakshmi", "Mitali", "Nikita", "Pallavi", "Rashmi",
    "Sania", "Trisha", "Vaishnavi", "Yamini", "Zoya", "Komal", "Rekha", "Deepika",
    "Harshita", "Jyoti", "Keerthi", "Madhuri", "Nisha", "Prachi", "Roshni", "Sonia",
]

LAST_NAMES = [
    "Reddy", "Sharma", "Kumar", "Gowda", "Patil", "Shetty", "Verma", "Rao",
    "Iyer", "Nair", "Kulkarni", "Krishnan", "Singh", "Deshmukh", "Joshi", "Choudhary",
    "Mishra", "Yadav", "Pillai", "Menon", "Das", "Bose", "Ghosh", "Banerjee",
    "Patel", "Shah", "Thakur", "Chauhan", "Malik", "Bhat", "Hegde", "Kamble",
    "Jadhav", "More", "Pawar", "Sahu", "Mohanty", "Behera", "Barua", "Deka",
    "Gogoi", "Kaur", "Gill", "Bajaj", "Agarwal", "Gupta", "Tiwari", "Pandey",
]

COACH_QUALIFICATIONS = [
    "B.P.Ed (Sports Science Focus)",
    "M.P.Ed (Athletic Conditioning)",
    "Diploma in General Conditioning (Demo Profile)",
    "Strength & Agility Practitioner (Demo Profile)",
    "Youth Talent Development Specialist (Demo Profile)",
]

TRAINING_CENTERS = [
    "District Youth Athletic Ground",
    "Regional Community Sports Complex",
    "City Indoor Training Arena",
    "State School Sports Wing",
    "University Multi-Sport Field",
    "Taluka Grassroots Fitness Centre",
]

FEEDBACK_STRENGTHS = [
    "Good upper-body strength and stable shoulder alignment during push-ups.",
    "Significant improvement in aerobic endurance compared with the previous assessment.",
    "Good explosive power demonstrated during the standing broad jump.",
    "Consistent movement tempo and balanced bilateral control across reps.",
    "Strong acceleration off the starting line and clean sprint posture.",
    "Improved hamstring flexibility and controlled eccentric lowering.",
    "Reliable core bracing and disciplined repetition pacing.",
    "Quick lateral footwork and sharp directional change during agility trials.",
]

FEEDBACK_IMPROVEMENTS = [
    "Maintain proper elbow alignment and avoid hip sag in later push-up repetitions.",
    "Work on maintaining neutral spine alignment during plank holds.",
    "Improve landing stability and lower-body knee tracking after jumps.",
    "Focus on agility deceleration mechanics and acceleration stride length.",
    "Deepen squat hip crease slightly while keeping the chest upright.",
    "Add progressive core stability drills to reduce late-set trunk sway.",
]

FEEDBACK_ADVICE = [
    "Schedule 3x/week progressive bodyweight strength and mobility work.",
    "Recommended for further sport-specific training and follow-up screening in 4 weeks.",
    "Focus on tempo control (2s descent, 1s drive) during the next assessment cycle.",
    "Pair interval shuttle work with dynamic warm-ups to raise agility efficiency.",
    "Maintain current volume and target a 5–8% improvement before the next monthly trial.",
    "Log recovery sleep and hydration alongside high-output sprint sessions.",
]

# Assessment generation specs aligned to recommendation_engine.py canonical units & directions
# (unit, direction, is_rep, base_male_low, base_male_high, base_female_low, base_female_high, duration_s, is_int)
TEST_SPECS: Dict[str, Tuple[str, str, bool, float, float, float, float, float, bool]] = {
    "pushUps":               ("reps",    "higher_is_better", True,   8.0,  46.0,   5.0,  36.0,  60.0, True),
    "squats":                ("reps",    "higher_is_better", True,  12.0,  55.0,  10.0,  46.0,  30.0, True),
    "lunges":                ("reps",    "higher_is_better", True,  10.0,  38.0,   8.0,  34.0,  30.0, True),
    "sitUps":                ("reps",    "higher_is_better", True,   8.0,  42.0,   5.0,  34.0,  45.0, True),
    "partialCurlUp":         ("reps",    "higher_is_better", True,  10.0,  34.0,   8.0,  28.0,  30.0, True),
    "jumpingJacks":          ("reps",    "higher_is_better", True,  18.0,  44.0,  16.0,  40.0,  30.0, True),
    "plank":                 ("seconds", "higher_is_better", False, 20.0, 175.0,  18.0, 145.0,   0.0, True),
    "verticalJump":          ("cm",      "higher_is_better", False, 22.0,  68.0,  18.0,  54.0,  10.0, False),
    "standingLongJump":      ("m",       "higher_is_better", False,  1.05,  2.65,  0.88,  2.15,  10.0, False),
    "medicineBallThrow":     ("m",       "higher_is_better", False,  3.50,  8.40,  2.90,  6.80,  12.0, False),
    "thirtyMeterSprint":     ("seconds", "lower_is_better",  False,  4.05,  5.95,  4.55,  6.55,   0.0, False),
    "fiftyMeterSprint":      ("seconds", "lower_is_better",  False,  6.40,  9.20,  7.40, 10.40,   0.0, False),
    "fiveTenFiveShuttleRun": ("seconds", "lower_is_better",  False,  4.25,  6.15,  4.75,  6.85,   0.0, False),
    "fourByTenShuttle":      ("seconds", "lower_is_better",  False,  9.40, 13.60, 10.20, 14.40,   0.0, False),
    "lateralMovement":       ("cycles",  "higher_is_better", True,  34.0,  52.0,  36.0,  55.0,  30.0, True),
    "singleLegBalance":      ("seconds", "higher_is_better", False, 10.0,  82.0,  10.0,  85.0,   0.0, True),
    "flexibilityTest":       ("cm",      "higher_is_better", False,  2.5,  20.0,   4.0,  22.5,  15.0, False),
    "shoulderMobility":      ("cm",      "lower_is_better",  False,  0.0,  12.5,   0.0,  11.0,  15.0, False),
    "reactionTest":          ("s",       "lower_is_better",  False,  0.115, 0.295, 0.120, 0.305,  8.0, False),
    "beepTest":              ("shuttles","higher_is_better", False, 32.0,  96.0,  24.0,  80.0, 360.0, True),
    "sixHundredMeterRun":    ("seconds", "lower_is_better",  False, 125.0, 245.0, 145.0, 275.0,   0.0, False),
    "endurance800m":         ("seconds", "lower_is_better",  False, 135.0, 240.0, 160.0, 270.0,   0.0, False),
    "endurance1600m":        ("seconds", "lower_is_better",  False, 340.0, 610.0, 415.0, 720.0,   0.0, False),
    "heightTest":            ("cm",      "neutral",          False, 150.0, 190.0, 145.0, 176.0,   5.0, False),
    "weightTest":            ("kg",      "neutral",          False,  42.0,  88.0,  38.0,  72.0,   5.0, False),
    "bmiTest":               ("kg/m²",   "range",            False,  17.5,  26.5,  17.0,  25.5,   5.0, False),
}

DOMAIN_TESTS = {
    "speed": ["thirtyMeterSprint", "fiftyMeterSprint", "fiveTenFiveShuttleRun", "fourByTenShuttle", "lateralMovement", "reactionTest", "jumpingJacks"],
    "power": ["verticalJump", "standingLongJump", "medicineBallThrow"],
    "strength": ["pushUps", "squats", "lunges", "sitUps", "partialCurlUp", "plank"],
    "endurance": ["beepTest", "sixHundredMeterRun", "endurance800m", "endurance1600m"],
    "mobility": ["flexibilityTest", "shoulderMobility", "singleLegBalance"],
    "anthro": ["heightTest", "weightTest", "bmiTest"],
}

TREND_TYPES = ["improving", "consistent", "fluctuating", "declining", "incomplete", "specialist", "needs_improvement"]
TREND_WEIGHTS = [0.30, 0.22, 0.16, 0.08, 0.10, 0.08, 0.06]

# Reference norms for app-generated 3-pt / 7-pt benchmark point calculation
SCORING_NORMS = {
    "thirtyMeterSprint":     ("lower",  3, (4.30, 4.80, 5.50), (4.80, 5.40, 6.00)),
    "fiftyMeterSprint":      ("lower",  3, (6.80, 7.50, 8.50), (7.80, 8.80, 9.80)),
    "fiveTenFiveShuttleRun": ("lower",  3, (4.50, 5.00, 5.70), (5.00, 5.70, 6.50)),
    "fourByTenShuttle":      ("lower",  3, (10.0, 11.2, 12.8), (10.8, 12.0, 13.5)),
    "lateralMovement":       ("higher", 3, (46, 42, 38),       (50, 46, 42)),
    "jumpingJacks":          ("higher", 3, (35, 28, 20),       (32, 25, 18)),
    "verticalJump":          ("higher", 3, (61.0, 45.7, 30.5), (45.7, 38.1, 30.5)),
    "standingLongJump":      ("higher", 3, (1.83, 1.52, 1.22), (1.52, 1.22, 0.91)),
    "medicineBallThrow":     ("higher", 3, (7.0, 5.5, 4.0),    (6.0, 4.5, 3.5)),
    "pushUps":               ("higher", 3, (25, 20, 15),       (20, 15, 10)),
    "squats":                ("higher", 3, (25, 20, 15),       (20, 15, 10)),
    "lunges":                ("higher", 3, (22, 18, 14),       (20, 16, 12)),
    "sitUps":                ("higher", 3, (25, 20, 15),       (15, 10, 8)),
    "plank":                 ("higher", 3, (120, 60, 30),      (90, 45, 25)),
    "partialCurlUp":         ("higher", 3, (25, 20, 14),       (22, 16, 10)),
    "singleLegBalance":      ("higher", 3, (50, 35, 20),       (50, 35, 20)),
    "flexibilityTest":       ("higher", 3, (15.2, 10.1, 5.0),  (14.0, 10.1, 5.0)),
    "shoulderMobility":      ("lower",  3, (0.0, 5.0, 10.0),   (0.0, 5.0, 10.0)),
    "reactionTest":          ("nelson", 7, (0.124, 0.180, 0.204, 0.239), (0.124, 0.180, 0.204, 0.239)),
    "beepTest":              ("higher", 3, (85, 60, 40),       (70, 50, 30)),
    "endurance1600m":        ("lower",  3, (360, 450, 570),    (450, 540, 690)),
    "endurance800m":         ("lower",  3, (145, 170, 210),    (170, 200, 245)),
    "sixHundredMeterRun":    ("lower",  3, (150, 180, 225),    (180, 210, 255)),
    "bmiTest":               ("bmi",    3, (18.5, 24.9, 29.9), (18.5, 24.9, 29.9)),
}


def det_uuid(rng: random.Random) -> str:
    return str(uuid.UUID(int=rng.getrandbits(128), version=4))


def compute_benchmark_points(test_id: str, value: float, gender: str) -> Tuple[Optional[int], str]:
    """Matches app-generated 3-pt / 7-pt benchmark classification in saiNormsEvaluator.js."""
    spec = SCORING_NORMS.get(test_id)
    if not spec:
        return None, "Recorded"
    kind, _max_pts, m_t, f_t = spec
    t = f_t if gender == "female" else m_t
    if kind == "higher":
        exc, good, avg = t
        if value >= exc: return 3, "Excellent"
        if value >= good: return 2, "Good"
        if value >= avg: return 1, "Average"
        return 0, "Needs Improvement"
    if kind == "lower":
        exc, good, avg = t
        if value <= exc: return 3, "Excellent"
        if value <= good: return 2, "Good"
        if value <= avg: return 1, "Average"
        return 0, "Needs Improvement"
    if kind == "nelson":
        t1, t2, t3, t4 = t
        if value <= t1: return 7, "Excellent"
        if value <= t2: return 5, "Good"
        if value <= t3: return 3, "Average"
        if value <= t4: return 1, "Below Average"
        return 0, "Needs Improvement"
    if kind == "bmi":
        lo, hi, ow = t
        if lo <= value <= hi: return 3, "Healthy Range"
        if value < lo: return 1, "Underweight"
        if value <= ow: return 1, "Overweight"
        return 0, "Needs Attention"
    return None, "Recorded"


def make_unique_names(rng: random.Random, count: int, gender: str) -> List[str]:
    firsts = MALE_FIRST_NAMES if gender == "male" else FEMALE_FIRST_NAMES
    preferred_seeds = (
        ["Arjun Reddy", "Aditya Sharma", "Rohit Kumar", "Karthik Gowda", "Rahul Patil", "Vivek Shetty", "Nikhil Verma", "Siddharth Rao"]
        if gender == "male"
        else ["Ananya Iyer", "Priya Nair", "Kavya Reddy", "Sneha Kulkarni", "Aishwarya Gowda", "Meera Krishnan", "Riya Singh"]
    )
    used = set()
    out: List[str] = []
    for name in preferred_seeds:
        if len(out) < count and name not in used:
            used.add(name)
            out.append(name)
    attempts = 0
    while len(out) < count and attempts < count * 50:
        attempts += 1
        cand = f"{rng.choice(firsts)} {rng.choice(LAST_NAMES)}"
        if cand not in used:
            used.add(cand)
            out.append(cand)
    while len(out) < count:
        out.append(f"{rng.choice(firsts)} {rng.choice(LAST_NAMES)} {len(out)+1}")
    return out


def realistic_anthro(rng: random.Random, gender: str, age: int, skill: str) -> Tuple[float, float, float]:
    if gender == "male":
        base_h = 152 + min(age - 12, 8) * 3.0 if age < 20 else 174
        h = round(max(145.0, min(194.0, rng.gauss(base_h, 6.2))), 1)
        target_bmi = rng.gauss(20.8 if skill == "advanced" else 21.8, 1.9)
    else:
        base_h = 146 + min(age - 12, 7) * 2.2 if age < 19 else 161
        h = round(max(140.0, min(180.0, rng.gauss(base_h, 5.5))), 1)
        target_bmi = rng.gauss(20.2 if skill == "advanced" else 21.3, 1.8)
    target_bmi = max(17.2, min(27.5, target_bmi))
    w = round(target_bmi * ((h / 100.0) ** 2), 1)
    bmi = round(w / ((h / 100.0) ** 2), 1)
    return h, w, bmi


def generate_score(
    rng: random.Random,
    test_id: str,
    gender: str,
    age: int,
    height_cm: float,
    weight_kg: float,
    bmi: float,
    base_skill: float,
    progress_delta: float,
    noise_scale: float = 0.06,
) -> Tuple[float, int, int, int, float]:
    if test_id == "heightTest":
        return height_cm, 0, 0, 0, 5.0
    if test_id == "weightTest":
        return weight_kg, 0, 0, 0, 5.0
    if test_id == "bmiTest":
        return bmi, 0, 0, 0, 5.0

    unit, direction, is_rep, m_lo, m_hi, f_lo, f_hi, default_dur, is_int = TEST_SPECS[test_id]
    lo, hi = (f_lo, f_hi) if gender == "female" else (m_lo, m_hi)

    # Mild age adjustment for youth vs senior
    age_factor = 0.88 if age <= 13 else (0.94 if age <= 15 else (1.00 if age <= 21 else 0.97))
    p = base_skill + progress_delta + rng.gauss(0.0, noise_scale)
    p = max(0.04, min(0.98, p))

    if direction == "higher_is_better":
        val = (lo + p * (hi - lo)) * age_factor
        val = max(lo * 0.85, min(hi * 1.08, val))
    else:
        # Higher skill p => LOWER (faster / smaller) time or gap
        val = hi - p * (hi - lo) * age_factor
        val = max(lo * 0.94, min(hi * 1.08, val))

    if is_int:
        raw = float(max(1, int(round(val))))
    elif unit == "s":
        raw = round(val, 3)
    else:
        raw = round(val, 2)

    if is_rep:
        valid = int(round(raw))
        invalid_rate = max(0.0, 0.16 - 0.12 * p)
        invalid = int(max(0, round(valid * rng.uniform(0.0, invalid_rate))))
        rep_count = valid + invalid
        dur = default_dur
    elif test_id in ("plank", "singleLegBalance"):
        valid = 0
        invalid = 0
        rep_count = 0
        dur = float(raw)
    elif direction == "lower_is_better" and unit == "seconds":
        valid = 0
        invalid = 0
        rep_count = 0
        dur = float(raw)
    else:
        valid = 1 if test_id in ("verticalJump", "standingLongJump") else 0
        invalid = 0
        rep_count = valid
        dur = default_dur

    return raw, rep_count, valid, invalid, dur


def create_backup(db_path: Path) -> Path:
    bak_dir = BACKEND_DIR / "backups"
    bak_dir.mkdir(parents=True, exist_ok=True)
    ts = datetime.now().strftime("%Y%m%d_%H%M%S")
    bak_path = bak_dir / f"sports_ai_pre_demo_seed_{ts}.db.bak"
    shutil.copy2(db_path, bak_path)
    return bak_path


def cleanup_demo_data(conn: sqlite3.Connection, dry_run: bool = False) -> Dict[str, int]:
    """Removes ONLY synthetic demo rows (is_demo=1 AND DEMO- prefix / @example.com email)."""
    conn.execute("PRAGMA foreign_keys = ON;")
    demo_users = [
        r[0]
        for r in conn.execute(
            """SELECT id FROM users
               WHERE is_demo = 1
                 AND id LIKE 'DEMO-%'
                 AND email LIKE ?""",
            (f"%@{DEMO_EMAIL_DOMAIN}",),
        ).fetchall()
        if r[0] not in PROTECTED_USER_IDS
    ]

    if not demo_users:
        return {"users": 0, "sessions": 0, "recommendations": 0, "assignments": 0, "feedbacks": 0, "audits": 0}

    ph = ",".join(["?"] * len(demo_users))
    counts = {
        "audits": conn.execute(
            f"SELECT count(*) FROM verification_audits WHERE session_id IN (SELECT id FROM assessment_sessions WHERE is_demo = 1 AND id LIKE 'DEMO-%' OR user_id IN ({ph}))",
            demo_users,
        ).fetchone()[0],
        "feedbacks": conn.execute(
            f"SELECT count(*) FROM coach_feedbacks WHERE athlete_id IN ({ph}) OR coach_id IN ({ph})",
            demo_users + demo_users,
        ).fetchone()[0],
        "recommendations": conn.execute(
            f"SELECT count(*) FROM athlete_recommendations WHERE is_demo = 1 AND user_id IN ({ph})",
            demo_users,
        ).fetchone()[0],
        "sessions": conn.execute(
            f"SELECT count(*) FROM assessment_sessions WHERE is_demo = 1 AND user_id IN ({ph})",
            demo_users,
        ).fetchone()[0],
        "assignments": conn.execute(
            f"SELECT count(*) FROM coach_athlete_assignments WHERE athlete_id IN ({ph}) OR coach_id IN ({ph})",
            demo_users + demo_users,
        ).fetchone()[0],
        "users": len(demo_users),
    }

    if dry_run:
        return counts

    conn.execute("BEGIN;")
    try:
        conn.execute(
            f"DELETE FROM verification_audits WHERE session_id IN (SELECT id FROM assessment_sessions WHERE is_demo = 1 AND user_id IN ({ph}))",
            demo_users,
        )
        conn.execute(
            f"DELETE FROM coach_feedbacks WHERE athlete_id IN ({ph}) OR coach_id IN ({ph})",
            demo_users + demo_users,
        )
        conn.execute(
            f"DELETE FROM athlete_recommendations WHERE is_demo = 1 AND user_id IN ({ph})",
            demo_users,
        )
        conn.execute(
            f"DELETE FROM assessment_sessions WHERE is_demo = 1 AND user_id IN ({ph})",
            demo_users,
        )
        conn.execute(
            f"DELETE FROM coach_athlete_assignments WHERE athlete_id IN ({ph}) OR coach_id IN ({ph})",
            demo_users + demo_users,
        )
        conn.execute(f"DELETE FROM users WHERE id IN ({ph}) AND is_demo = 1", demo_users)
        fk_err = conn.execute("PRAGMA foreign_key_check;").fetchall()
        if fk_err:
            raise RuntimeError(f"Foreign key violations after cleanup: {fk_err}")
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    conn.execute("VACUUM;")
    return counts


def build_dataset(
    num_athletes: int,
    num_coaches: int,
    num_sessions: int,
    num_feedbacks: int,
    num_endorsements: int,
    seed: int,
) -> Dict[str, Any]:
    rng = random.Random(seed)
    now = datetime.now(timezone.utc).replace(microsecond=0)
    six_months_ago = now - timedelta(days=180)

    # 1. Coaches (25 fictional Indian coaches across all 11 configured sports)
    male_coach_count = num_coaches // 2 + 1
    female_coach_count = num_coaches - male_coach_count
    coach_names_m = make_unique_names(rng, male_coach_count, "male")
    coach_names_f = make_unique_names(rng, female_coach_count, "female")
    states = list(GEO_DATA.keys())
    sport_names = [name for _, name in SPORTS_CATALOG]

    coaches: List[Dict[str, Any]] = []
    # Random per-run demo password hash (not hardcoded in source)
    demo_pw_hash = hash_password(secrets.token_urlsafe(24))

    for i in range(num_coaches):
        is_male = i < male_coach_count
        name = coach_names_m[i] if is_male else coach_names_f[i - male_coach_count]
        gender = "male" if is_male else "female"
        cid = f"DEMO-COACH-{i+1:03d}"
        sport = sport_names[i % len(sport_names)]
        state = states[i % len(states)]
        district, city, _area = rng.choice(GEO_DATA[state])
        exp = rng.randint(4, 22)
        joined = six_months_ago - timedelta(days=rng.randint(30, 720))
        status = "inactive" if i == num_coaches - 1 else "active"
        slug = name.lower().replace(" ", ".")
        coaches.append({
            "id": cid,
            "email": f"coach.{slug}.{i+1:03d}@{DEMO_EMAIL_DOMAIN}",
            "full_name": f"Coach {name}",
            "gender": gender,
            "age": exp + rng.randint(24, 34),
            "primary_sport": sport,
            "height_cm": None,
            "weight_kg": None,
            "role": "coach",
            "status": status,
            "hashed_password": demo_pw_hash,
            "phone": f"+91-00000-{10000 + i:05d}",
            "location": f"{city}, {district}, {state} — {rng.choice(TRAINING_CENTERS)}",
            "specialization": f"{sport} | {rng.choice(COACH_QUALIFICATIONS)}",
            "experience_years": exp,
            "dob": f"{now.year - (exp + 27)}-0{rng.randint(1,9)}-{rng.randint(10,28)}",
            "sports_interests": sport,
            "is_demo": 1,
            "created_at": joined.isoformat(),
            "updated_at": now.isoformat(),
        })

    # 2. Athletes (150 fictional Indian athletes across 15 states & 11 sports)
    male_ath_count = int(round(num_athletes * 0.56))
    female_ath_count = num_athletes - male_ath_count
    ath_names_m = make_unique_names(rng, male_ath_count, "male")
    ath_names_f = make_unique_names(rng, female_ath_count, "female")
    weighted_sports = list(SPORT_WEIGHTS.keys())
    sport_probs = list(SPORT_WEIGHTS.values())

    coaches_by_sport: Dict[str, List[str]] = defaultdict(list)
    for ch in coaches:
        if ch["status"] == "active":
            coaches_by_sport[ch["primary_sport"]].append(ch["id"])

    athletes: List[Dict[str, Any]] = []
    athlete_meta: Dict[str, Dict[str, Any]] = {}
    assignments: List[Dict[str, Any]] = []

    for i in range(num_athletes):
        is_male = i < male_ath_count
        name = ath_names_m[i] if is_male else ath_names_f[i - male_ath_count]
        gender = "male" if is_male else "female"
        aid = f"DEMO-ATH-{i+1:03d}"
        age = rng.randint(12, 24)
        birth_year = now.year - age
        dob = f"{birth_year}-{rng.randint(1,12):02d}-{rng.randint(1,28):02d}"
        skill_level = rng.choices(["beginner", "intermediate", "advanced"], weights=[0.30, 0.48, 0.22])[0]
        height_cm, weight_kg, bmi = realistic_anthro(rng, gender, age, skill_level)
        state = states[i % len(states)]
        district, city, area_type = rng.choice(GEO_DATA[state])
        primary_sport = rng.choices(weighted_sports, weights=sport_probs)[0]
        pref_pool = [s for s in weighted_sports if s != primary_sport]
        preferred = ", ".join([primary_sport] + rng.sample(pref_pool, k=2))
        reg_date = six_months_ago + timedelta(days=rng.randint(0, 75))
        status = "inactive" if i % 30 == 29 else "active"
        trend = rng.choices(TREND_TYPES, weights=TREND_WEIGHTS)[0]
        exp_years = 0 if skill_level == "beginner" else (rng.randint(1, 3) if skill_level == "intermediate" else rng.randint(3, 7))
        slug = name.lower().replace(" ", ".")

        # Assign to sport-matching demo coach; share ~10 athletes with coach_satpal for rich demo view
        matching = coaches_by_sport.get(primary_sport) or [c["id"] for c in coaches if c["status"] == "active"]
        if i < 10 and primary_sport in ("Athletics (Track & Field)", "Kabaddi", "Wrestling", "Cricket", "Football"):
            assigned_coach = "coach_satpal"
        else:
            assigned_coach = matching[i % len(matching)]

        athletes.append({
            "id": aid,
            "email": f"athlete.{slug}.{i+1:03d}@{DEMO_EMAIL_DOMAIN}",
            "full_name": name,
            "gender": gender,
            "age": age,
            "primary_sport": primary_sport,
            "height_cm": height_cm,
            "weight_kg": weight_kg,
            "role": "athlete",
            "status": status,
            "hashed_password": None,
            "phone": f"+91-00000-{20000 + i:05d}",
            "location": f"{city}, {district}, {state} ({area_type})",
            "specialization": f"{skill_level.title()} | {exp_years} yrs training",
            "experience_years": exp_years,
            "dob": dob,
            "sports_interests": preferred,
            "is_demo": 1,
            "created_at": reg_date.isoformat(),
            "updated_at": now.isoformat(),
        })
        athlete_meta[aid] = {
            "gender": gender,
            "age": age,
            "height_cm": height_cm,
            "weight_kg": weight_kg,
            "bmi": bmi,
            "skill_level": skill_level,
            "base_skill": {"beginner": 0.28, "intermediate": 0.56, "advanced": 0.80}[skill_level] + rng.uniform(-0.08, 0.08),
            "trend": trend,
            "primary_sport": primary_sport,
            "assigned_coach": assigned_coach,
            "reg_date": reg_date,
            "state": state,
            "district": district,
            "city": city,
            "area_type": area_type,
        }
        assignments.append({
            "coach_id": assigned_coach,
            "athlete_id": aid,
            "is_active": 1,
            "assigned_at": (reg_date + timedelta(days=rng.randint(0, 3))).isoformat(),
        })

    # 3. Assessment Sessions (~2,000 sessions across all 26 active tests & 6 months)
    all_tests = list(TEST_SPECS.keys())
    sports_rules = CANONICAL_RULES.get("sports", {})
    sport_name_to_rule = {v.get("sportName"): v for v in sports_rules.values()}

    # Decide how many sessions each athlete gets (respecting incomplete profiles)
    session_counts: Dict[str, int] = {}
    target_pool = []
    for ath in athletes:
        aid = ath["id"]
        if athlete_meta[aid]["trend"] == "incomplete":
            session_counts[aid] = rng.randint(1, 3)
        else:
            session_counts[aid] = rng.randint(11, 17)
            target_pool.append(aid)

    diff = num_sessions - sum(session_counts.values())
    idx = 0
    while diff != 0 and target_pool:
        aid = target_pool[idx % len(target_pool)]
        if diff > 0:
            session_counts[aid] += 1
            diff -= 1
        elif session_counts[aid] > 6:
            session_counts[aid] -= 1
            diff += 1
        idx += 1

    sessions: List[Dict[str, Any]] = []
    sessions_by_athlete: Dict[str, List[Dict[str, Any]]] = defaultdict(list)
    audits: List[Dict[str, Any]] = []
    test_counter: Counter = Counter()

    for ath in athletes:
        aid = ath["id"]
        meta = athlete_meta[aid]
        n = session_counts[aid]
        reg_dt = meta["reg_date"]
        span_days = max(14, (now - reg_dt).days)
        rule = sport_name_to_rule.get(meta["primary_sport"], {})
        sport_core_tests = list(rule.get("attributeWeights", {}).keys())

        # Choose test sequence ensuring broad coverage of sport tests + general battery
        chosen_tests: List[str] = []
        if meta["trend"] == "incomplete":
            chosen_tests = rng.sample(sport_core_tests or all_tests, k=min(n, len(sport_core_tests or all_tests)))
        else:
            # Include all sport core tests first (with repeat trials for progression curves)
            for t in sport_core_tests:
                if len(chosen_tests) < n:
                    chosen_tests.append(t)
            # Repeat 2-3 core tests to show clear longitudinal trend
            for _ in range(min(3, max(0, n - len(chosen_tests)))):
                chosen_tests.append(rng.choice(sport_core_tests or ["pushUps", "squats", "thirtyMeterSprint"]))
            # Fill remaining with diverse tests from all 26 active assessments
            while len(chosen_tests) < n:
                # Slightly favor less-used tests so every one of the 26 tests has rich coverage
                least = min(all_tests, key=lambda x: test_counter[x])
                chosen_tests.append(least if rng.random() < 0.45 else rng.choice(all_tests))
        chosen_tests = chosen_tests[:n]
        for t in chosen_tests:
            test_counter[t] += 1

        # Spread timestamps chronologically from registration date to now
        offsets = sorted(rng.randint(1, span_days * 24) for _ in range(n))
        for j, test_id in enumerate(chosen_tests):
            ts = min(now - timedelta(minutes=rng.randint(5, 180)), reg_dt + timedelta(hours=offsets[j]))
            frac = j / max(1, n - 1)
            trend = meta["trend"]
            if trend == "improving":
                prog = -0.06 + 0.18 * frac
            elif trend == "consistent":
                prog = rng.uniform(-0.02, 0.02)
            elif trend == "fluctuating":
                prog = 0.08 * math.sin(j * 1.6)
            elif trend == "declining":
                prog = 0.06 - 0.14 * frac
            elif trend == "specialist":
                prog = 0.16 if test_id in sport_core_tests else -0.10
            elif trend == "needs_improvement":
                prog = -0.18 + 0.04 * frac
            else:
                prog = 0.0

            raw, rep_count, valid_reps, invalid_reps, dur = generate_score(
                rng, test_id, meta["gender"], meta["age"],
                meta["height_cm"], meta["weight_kg"], meta["bmi"],
                meta["base_skill"], prog,
            )
            pts, grade = compute_benchmark_points(test_id, raw, meta["gender"])
            unit = TEST_SPECS[test_id][0]
            sid = f"DEMO-SES-{hashlib.sha1(f'{seed}:{aid}:{j}:{test_id}'.encode()).hexdigest()[:16]}"
            cid_sess = f"demo_{seed}_{aid}_{j+1:02d}_{test_id}"
            verif_status = rng.choices(["verified", "client_reported", "under_review"], weights=[0.52, 0.34, 0.14])[0]
            fb_line = f"{grade} ({raw} {unit}). " + (
                f"{valid_reps} valid / {invalid_reps} invalid reps recorded."
                if rep_count > 0 and unit == "reps"
                else "Synthetic demonstration record generated via canonical SADHAKA protocol ranges."
            )

            sess = {
                "id": sid,
                "user_id": aid,
                "test_id": test_id,
                "client_session_id": cid_sess,
                "raw_score": raw,
                "rep_count": rep_count,
                "valid_reps": valid_reps,
                "invalid_reps": invalid_reps,
                "duration_seconds": dur,
                "feedback": fb_line,
                "client_metadata": json.dumps({
                    "is_demo": True,
                    "benchmark_points_app_generated": pts,
                    "performance_grade": grade,
                    "unit": unit,
                    "area_type": meta["area_type"],
                    "state": meta["state"],
                    "district": meta["district"],
                    "city": meta["city"],
                    "skill_level": meta["skill_level"],
                    "trend_profile": trend,
                    "sync_status": "synced",
                }),
                "telemetry_history": json.dumps({"demo": True, "source": "seed_realistic_demo.py"}),
                "video_uri": None,
                "verification_status": verif_status,
                "client_timestamp": ts.isoformat(),
                "created_at": ts.isoformat(),
                "updated_at": ts.isoformat(),
                "video_storage_path": None,
                "video_file_size": None,
                "video_mime_type": None,
                "video_checksum": None,
                "video_uploaded_at": None,
                "video_upload_status": "none",
                "is_demo": 1,
            }
            sessions.append(sess)
            sessions_by_athlete[aid].append(sess)

            if verif_status in ("verified", "under_review") and rng.random() < 0.35:
                audits.append({
                    "id": f"DEMO-AUD-{hashlib.sha1(f'aud:{sid}'.encode()).hexdigest()[:16]}",
                    "session_id": sid,
                    "reviewer_id": meta["assigned_coach"],
                    "previous_status": "client_reported",
                    "new_status": verif_status,
                    "decision_reason": (
                        "Synthetic demo review: measurements align with athlete progression."
                        if verif_status == "verified"
                        else "Flagged for follow-up coach verification (demo record)."
                    ),
                    "verified_score": raw if verif_status == "verified" else None,
                    "notes": "Demo audit record",
                    "created_at": (ts + timedelta(hours=rng.randint(2, 48))).isoformat(),
                })

    # 4. MAUT Recommendations (computed directly with canonical evaluate_sports_recommendations!)
    recommendations: List[Dict[str, Any]] = []
    for ath in athletes:
        aid = ath["id"]
        meta = athlete_meta[aid]
        ath_sessions = sessions_by_athlete[aid]
        eval_input = [{"testId": s["test_id"], "score": s["raw_score"]} for s in ath_sessions]
        res = evaluate_sports_recommendations(eval_input, gender=meta["gender"])
        data_hash = hashlib.sha256(
            json.dumps(sorted((s["test_id"], s["raw_score"]) for s in ath_sessions)).encode()
        ).hexdigest()
        recommendations.append({
            "id": f"DEMO-REC-{hashlib.sha1(f'{seed}:rec:{aid}'.encode()).hexdigest()[:16]}",
            "user_id": aid,
            "rules_version": res.get("rulesVersion", CURRENT_RULES_VERSION),
            "methodology": res.get("methodology", "provisional_rules"),
            "input_data_hash": data_hash,
            "is_data_sufficient": 1 if res.get("isDataSufficient") else 0,
            "readiness_score": res.get("readinessScore"),
            "domain_scores": json.dumps(res.get("domainScores") or {}),
            "ranked_sports": json.dumps(res.get("rankedSports") or []),
            "invalid_measurements": json.dumps(res.get("invalidMeasurements") or []),
            "disclaimer": res.get("disclaimer", ""),
            "sync_source": "backend_evaluator",
            "client_generated_at": now.isoformat(),
            "created_at": now.isoformat(),
            "is_demo": 1,
            "_top_sport": (res.get("rankedSports") or [{}])[0].get("sportName"),
        })

    # 5. Coach Feedback (~300) & Athlete Endorsements (~75) — strictly by assigned coach!
    feedbacks: List[Dict[str, Any]] = []
    sample_sessions = list(sessions)
    rng.shuffle(sample_sessions)
    for i, s in enumerate(sample_sessions[:num_feedbacks]):
        aid = s["user_id"]
        coach_id = athlete_meta[aid]["assigned_coach"]
        created_dt = datetime.fromisoformat(s["created_at"]) + timedelta(hours=rng.randint(4, 72))
        if created_dt > now:
            created_dt = now - timedelta(minutes=rng.randint(5, 60))
        sess_id = s["id"]
        feedbacks.append({
            "id": f"DEMO-FB-{hashlib.sha1(f'{seed}:fb:{i}:{sess_id}'.encode()).hexdigest()[:16]}",
            "athlete_id": aid,
            "coach_id": coach_id,
            "session_id": s["id"],
            "test_id": s["test_id"],
            "evaluation_date": created_dt.isoformat(),
            "strengths": rng.choice(FEEDBACK_STRENGTHS),
            "improvements": rng.choice(FEEDBACK_IMPROVEMENTS),
            "actionable_advice": rng.choice(FEEDBACK_ADVICE),
            "follow_up_date": (created_dt + timedelta(days=28)).isoformat(),
            "status": rng.choice(["submitted", "reviewed"]),
            "created_at": created_dt.isoformat(),
            "updated_at": created_dt.isoformat(),
        })

    eligible_recs = [r for r in recommendations if r["is_data_sufficient"] == 1 and r.get("_top_sport")]
    rng.shuffle(eligible_recs)
    for i, r in enumerate(eligible_recs[:num_endorsements]):
        aid = r["user_id"]
        coach_id = athlete_meta[aid]["assigned_coach"]
        sport = r["_top_sport"]
        created_dt = now - timedelta(days=rng.randint(1, 30))
        feedbacks.append({
            "id": f"DEMO-END-{hashlib.sha1(f'{seed}:end:{i}:{aid}'.encode()).hexdigest()[:16]}",
            "athlete_id": aid,
            "coach_id": coach_id,
            "session_id": sessions_by_athlete[aid][-1]["id"] if sessions_by_athlete[aid] else None,
            "test_id": None,
            "evaluation_date": created_dt.isoformat(),
            "strengths": f"Endorsed sports recommendation: {sport}",
            "improvements": "Continue targeted sport-specific conditioning and periodic re-testing.",
            "actionable_advice": f"Coach endorsed athlete pathway for {sport}. Schedule targeted sport-specific trial verification.",
            "follow_up_date": (created_dt + timedelta(days=30)).isoformat(),
            "status": "submitted",
            "created_at": created_dt.isoformat(),
            "updated_at": created_dt.isoformat(),
        })

    # Strip helper key before DB insert
    for r in recommendations:
        r.pop("_top_sport", None)

    return {
        "coaches": coaches,
        "athletes": athletes,
        "assignments": assignments,
        "sessions": sessions,
        "audits": audits,
        "recommendations": recommendations,
        "feedbacks": feedbacks,
        "athlete_meta": athlete_meta,
        "test_counter": test_counter,
    }


def apply_dataset(conn: sqlite3.Connection, ds: Dict[str, Any]) -> None:
    conn.execute("BEGIN;")
    try:
        conn.execute("PRAGMA foreign_keys = ON;")

        def upsert_many(table: str, rows: List[Dict[str, Any]], pk: str = "id") -> None:
            if not rows:
                return
            cols = list(rows[0].keys())
            placeholders = ",".join(["?"] * len(cols))
            updates = ",".join([f"{col}=excluded.{col}" for col in cols if col != pk])
            sql = f"INSERT INTO {table} ({','.join(cols)}) VALUES ({placeholders}) ON CONFLICT({pk}) DO UPDATE SET {updates};"
            conn.executemany(sql, [tuple(r[c] for c in cols) for r in rows])

        upsert_many("users", ds["coaches"] + ds["athletes"])

        # Assignments use unique(coach_id, athlete_id)
        for a in ds["assignments"]:
            conn.execute(
                """INSERT INTO coach_athlete_assignments (coach_id, athlete_id, is_active, assigned_at)
                   VALUES (?, ?, ?, ?)
                   ON CONFLICT(coach_id, athlete_id) DO UPDATE SET is_active=excluded.is_active, assigned_at=excluded.assigned_at;""",
                (a["coach_id"], a["athlete_id"], a["is_active"], a["assigned_at"]),
            )

        upsert_many("assessment_sessions", ds["sessions"])
        upsert_many("verification_audits", ds["audits"])
        upsert_many("athlete_recommendations", ds["recommendations"])
        upsert_many("coach_feedbacks", ds["feedbacks"])

        fk_err = conn.execute("PRAGMA foreign_key_check;").fetchall()
        if fk_err:
            raise RuntimeError(f"Foreign key violations after seeding: {fk_err[:5]}")
        conn.commit()
    except Exception:
        conn.rollback()
        raise


def print_summary(ds: Dict[str, Any]) -> None:
    state_dist = Counter(m["state"] for m in ds["athlete_meta"].values())
    sport_dist = Counter(m["primary_sport"] for m in ds["athlete_meta"].values())
    area_dist = Counter(m["area_type"] for m in ds["athlete_meta"].values())
    trend_dist = Counter(m["trend"] for m in ds["athlete_meta"].values())
    sufficient = sum(1 for r in ds["recommendations"] if r["is_data_sufficient"] == 1)
    endorsements = sum(1 for f in ds["feedbacks"] if f["id"].startswith("DEMO-END-"))
    print(f"  Demo coaches:          {len(ds['coaches'])}")
    print(f"  Demo athletes:         {len(ds['athletes'])}")
    print(f"  Assignments:           {len(ds['assignments'])}")
    print(f"  Assessment sessions:   {len(ds['sessions'])} (covering {len(ds['test_counter'])}/26 active tests)")
    print(f"  Verification audits:   {len(ds['audits'])}")
    print(f"  Recommendations:       {len(ds['recommendations'])} ({sufficient} data-sufficient)")
    print(f"  Coach feedbacks:       {len(ds['feedbacks']) - endorsements}")
    print(f"  Athlete endorsements:  {endorsements}")
    print(f"  Area mix:              {dict(area_dist)}")
    print(f"  Trend mix:             {dict(trend_dist)}")
    print(f"  State distribution:    {dict(sorted(state_dist.items()))}")
    print(f"  Sport distribution:    {dict(sorted(sport_dist.items(), key=lambda x: -x[1]))}")


def main() -> None:
    parser = argparse.ArgumentParser(description="SADHAKA Realistic Demo Data Seeder")
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--dry-run", action="store_true", help="Preview generated counts without writing to DB")
    mode.add_argument("--apply", action="store_true", help="Backup DB and insert/update demo records transactionally")
    mode.add_argument("--cleanup", action="store_true", help="Remove ONLY synthetic demo records (requires --confirm-delete-demo)")
    parser.add_argument("--confirm-delete-demo", action="store_true", help="Required safety flag for --cleanup")
    parser.add_argument("--athletes", type=int, default=150)
    parser.add_argument("--coaches", type=int, default=25)
    parser.add_argument("--sessions", type=int, default=2000)
    parser.add_argument("--feedbacks", type=int, default=300)
    parser.add_argument("--endorsements", type=int, default=75)
    parser.add_argument("--seed", type=int, default=20261223)
    parser.add_argument("--db", type=Path, default=DB_PATH)
    args = parser.parse_args()

    if not args.db.exists():
        raise SystemExit(f"Database not found: {args.db}")

    if args.cleanup:
        if not args.confirm_delete_demo:
            raise SystemExit("Refusing cleanup without --confirm-delete-demo safety flag.")
        bak = create_backup(args.db)
        print(f"Backup created: {bak}")
        conn = sqlite3.connect(str(args.db))
        removed = cleanup_demo_data(conn, dry_run=False)
        conn.close()
        print("Removed demo records:", removed)
        return

    print(f"Building deterministic demo dataset (seed={args.seed})...")
    ds = build_dataset(
        num_athletes=args.athletes,
        num_coaches=args.coaches,
        num_sessions=args.sessions,
        num_feedbacks=args.feedbacks,
        num_endorsements=args.endorsements,
        seed=args.seed,
    )
    print("\n=== GENERATED DATASET SUMMARY ===")
    print_summary(ds)

    if args.dry_run:
        print("\n[DRY RUN] Zero changes written to database.")
        return

    bak = create_backup(args.db)
    print(f"\nBackup created: {bak}")
    conn = sqlite3.connect(str(args.db))
    try:
        apply_dataset(conn, ds)
        ic = conn.execute("PRAGMA integrity_check;").fetchall()
        fk = len(conn.execute("PRAGMA foreign_key_check;").fetchall())
        print(f"\n[APPLY COMPLETE] integrity_check={ic}, foreign_key_check={fk}")
        for tbl in ["users", "assessment_sessions", "coach_athlete_assignments", "athlete_recommendations", "coach_feedbacks", "verification_audits", "test_definitions"]:
            print(f"  TOTAL {tbl}: {conn.execute(f'SELECT count(*) FROM {tbl}').fetchone()[0]}")
    finally:
        conn.close()


if __name__ == "__main__":
    main()
