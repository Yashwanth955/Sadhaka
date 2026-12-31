"""
═══════════════════════════════════════════════════════════════════════════════
SPORTS AI PROVISIONAL RECOMMENDATION ENGINE (FastAPI Backend Evaluator)
═══════════════════════════════════════════════════════════════════════════════

Deterministic, explainable Multi-Attribute Utility Theory (MAUT) evaluator.
Maintains 100% mathematical and behavioral parity with the mobile JavaScript engine.
"""

import json
import math
import logging
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

logger = logging.getLogger("sports_ai_recommendations")

# Load canonical rules specification
RULES_FILE = Path(__file__).resolve().parent.parent / "data" / "sports_recommendation_rules.json"
if not RULES_FILE.exists():
    # Fallback to mobile repo location if running in local monorepo development
    RULES_FILE = Path(__file__).resolve().parent.parent.parent.parent / "sports-ai" / "src" / "data" / "sportsRecommendationRules.json"

try:
    with open(RULES_FILE, "r", encoding="utf-8") as f:
        CANONICAL_RULES = json.load(f)
except Exception as e:
    logger.error("Failed to load canonical rules from %s: %s", RULES_FILE, e)
    CANONICAL_RULES = {"rulesVersion": "v1.0.0", "sports": {}, "testBenchmarks": {}}

CURRENT_RULES_VERSION = CANONICAL_RULES.get("rulesVersion", "v1.0.0")

# Test aliases to canonical keys
CANONICAL_TEST_KEYS = {
    # Speed
    "30msprinttest": "thirtyMeterSprint",
    "thirtymetersprint": "thirtyMeterSprint",
    "30m sprint": "thirtyMeterSprint",
    "30 m sprint": "thirtyMeterSprint",
    "30msprint": "thirtyMeterSprint",
    "50msprinttest": "fiftyMeterSprint",
    "fiftymetersprint": "fiftyMeterSprint",
    "50m sprint": "fiftyMeterSprint",
    "50 m sprint": "fiftyMeterSprint",
    "50msprint": "fiftyMeterSprint",
    "50m sprint (standing start)": "fiftyMeterSprint",
    # Agility
    "shuttleruntest": "fiveTenFiveShuttleRun",
    "fivetenfiveshuttlerun": "fiveTenFiveShuttleRun",
    "5-10-5 shuttle run": "fiveTenFiveShuttleRun",
    "5-10-5 shuttle": "fiveTenFiveShuttleRun",
    "pro agility": "fiveTenFiveShuttleRun",
    "shuttle run": "fiveTenFiveShuttleRun",
    "fourbytenshuttle": "fourByTenShuttle",
    "4x10m shuttle run": "fourByTenShuttle",
    "4x10m shuttle": "fourByTenShuttle",
    "4 x 10m shuttle": "fourByTenShuttle",
    "lateralmovement": "lateralMovement",
    "lateral movement": "lateralMovement",
    "side-step test": "lateralMovement",
    "jumpingjacks": "jumpingJacks",
    "jumping jacks": "jumpingJacks",
    "jumping_jacks": "jumpingJacks",
    "jumping jacks (30s)": "jumpingJacks",
    # Power
    "verticaljumptest": "verticalJump",
    "verticaljump": "verticalJump",
    "vertical jump": "verticalJump",
    "standingbroadjumptest": "standingLongJump",
    "standinglongjump": "standingLongJump",
    "standing long jump": "standingLongJump",
    "standing broad jump": "standingLongJump",
    "broad jump": "standingLongJump",
    "medicineballthrow": "medicineBallThrow",
    "medicine ball throw": "medicineBallThrow",
    "medicine ball throw (backward overhead)": "medicineBallThrow",
    # Strength & Core
    "pushupstest": "pushUps",
    "pushups": "pushUps",
    "push-ups": "pushUps",
    "push ups": "pushUps",
    "push-ups (1 minute)": "pushUps",
    "squatstest": "squats",
    "squats": "squats",
    "squat": "squats",
    "squats (30s)": "squats",
    "lunges": "lunges",
    "forward lunges": "lunges",
    "lungestest": "lunges",
    "forward lunges (30s)": "lunges",
    "situps": "sitUps",
    "sit-ups": "sitUps",
    "sit-ups (30/45s)": "sitUps",
    "situpstest": "sitUps",
    "planktest": "plank",
    "plank": "plank",
    "plank hold": "plank",
    "partialcurluptest": "partialCurlUp",
    "partialcurlup": "partialCurlUp",
    "partial curl-up": "partialCurlUp",
    "partial curl-up (30s)": "partialCurlUp",
    # Balance & Mobility
    "singlelegbalance": "singleLegBalance",
    "single-leg balance": "singleLegBalance",
    "single-leg balance (flamingo)": "singleLegBalance",
    "flamingo balance": "singleLegBalance",
    "sitandreachtest": "flexibilityTest",
    "flexibilitytest": "flexibilityTest",
    "flexibility test": "flexibilityTest",
    "sit & reach": "flexibilityTest",
    "sit and reach": "flexibilityTest",
    "sit & reach (flexibility)": "flexibilityTest",
    "shouldermobility": "shoulderMobility",
    "shoulder mobility": "shoulderMobility",
    "back scratch test": "shoulderMobility",
    # Reaction
    "reactiontest": "reactionTest",
    "reaction test": "reactionTest",
    "nelson reaction test": "reactionTest",
    "plate tapping": "reactionTest",
    # Endurance
    "beeptest": "beepTest",
    "beep test": "beepTest",
    "multi-stage fitness test": "beepTest",
    "sixhundredmeterrun": "sixHundredMeterRun",
    "600m run": "sixHundredMeterRun",
    "600m run/walk": "sixHundredMeterRun",
    "endurance800m": "endurance800m",
    "800m run": "endurance800m",
    "800m endurance run": "endurance800m",
    "800m endurance run (u12)": "endurance800m",
    "endurance1600m": "endurance1600m",
    "1.6 km run": "endurance1600m",
    "1.6km run": "endurance1600m",
    "1.6km endurance run": "endurance1600m",
    "1.6km endurance run (12+)": "endurance1600m",
    # Anthropometrics & Health
    "bmitest": "bmiTest",
    "bmi test": "bmiTest",
    "bmi test (body composition)": "bmiTest",
    "heighttest": "heightTest",
    "height test": "heightTest",
    "weighttest": "weightTest",
    "weight test": "weightTest",
}


def round_half_up(val: float) -> int:
    """Exact IEEE 754 half-up rounding matching JavaScript Math.round."""
    if val >= 0:
        return math.floor(val + 0.5)
    return math.ceil(val - 0.5)


def canonicalize_test_key(raw_key: str) -> str:
    """Normalizes any test alias string into its canonical camelCase identifier."""
    if not raw_key or not isinstance(raw_key, str):
        return ""
    cleaned = raw_key.strip().lower()
    return CANONICAL_TEST_KEYS.get(cleaned, raw_key)


def is_test_lower_better(test_key: str, test_def: Optional[Dict[str, Any]] = None) -> bool:
    """Identifies if a lower numerical measurement represents superior performance."""
    if test_def and test_def.get("direction"):
        return test_def["direction"] == "lower_is_better"
    lower_better_keys = {
        "thirtyMeterSprint", "fiftyMeterSprint", "fiveTenFiveShuttleRun",
        "fourByTenShuttle", "reactionTest", "sixHundredMeterRun",
        "endurance800m", "endurance1600m", "shoulderMobility"
    }
    return test_key in lower_better_keys


def validate_measurement(test_key: str, raw_value: Any, test_def: Optional[Dict[str, Any]] = None) -> Tuple[bool, Optional[float], str]:
    """Validates raw measurement data."""
    if raw_value is None or raw_value == "":
        return False, None, "Measurement value is missing or empty"

    try:
        num = float(raw_value)
    except (ValueError, TypeError):
        return False, None, f'Value "{raw_value}" is not a finite number'

    if not math.isfinite(num):
        return False, None, f'Value "{raw_value}" is not finite'

    lower_better = is_test_lower_better(test_key, test_def)
    if lower_better and num <= 0:
        return False, None, f"Timed metric must be strictly positive (got {num})"

    if num < 0:
        return False, None, f"Measurement cannot be negative (got {num})"

    return True, num, "valid"


def normalize_test_utility(test_key: str, numeric_score: float, gender: str = "male", test_def: Optional[Dict[str, Any]] = None) -> int:
    """
    Normalizes a physical measurement into a [30, 99] utility score.
    Identical logic to JavaScript recommendationEngine.normalizeTestUtility.
    """
    if not test_def:
        return 50

    gender_key = "female" if (gender or "male").lower() == "female" else "male"
    norms = test_def.get(gender_key) or test_def.get("male") or {"excellent": 100, "good": 50, "average": 25}
    lower_better = is_test_lower_better(test_key, test_def)

    excellent = float(norms.get("excellent", 100))
    good = float(norms.get("good", 50))
    average = float(norms.get("average", 25))

    utility = 50

    if lower_better:
        if numeric_score <= excellent:
            margin = max(0.1, excellent)
            ratio = (excellent - numeric_score) / margin
            utility = min(99, round_half_up(95 + ratio * 5))
        elif numeric_score <= good:
            spread = max(0.1, good - excellent)
            ratio = (good - numeric_score) / spread
            utility = round_half_up(80 + ratio * 15)
        elif numeric_score <= average:
            spread = max(0.1, average - good)
            ratio = (average - numeric_score) / spread
            utility = round_half_up(65 + ratio * 15)
        else:
            spread = max(0.1, average - good)
            excess = (numeric_score - average) / spread
            utility = max(30, round_half_up(65 - excess * 20))
    else:
        if numeric_score >= excellent:
            margin = max(1.0, excellent)
            ratio = (numeric_score - excellent) / margin
            utility = min(99, round_half_up(90 + ratio * 10))
        elif numeric_score >= good:
            spread = max(1.0, excellent - good)
            ratio = (numeric_score - good) / spread
            utility = round_half_up(80 + ratio * 10)
        elif numeric_score >= average:
            spread = max(1.0, good - average)
            ratio = (numeric_score - average) / spread
            utility = round_half_up(65 + ratio * 15)
        else:
            margin = max(1.0, average)
            ratio = numeric_score / margin
            utility = max(30, round_half_up(ratio * 60))

    return min(99, max(30, utility))


def evaluate_sports_recommendations(
    sessions: List[Any],
    gender: str = "male",
    options: Optional[Dict[str, Any]] = None
) -> Dict[str, Any]:
    """
    Main recommendation engine evaluation pipeline in Python.
    Matches JavaScript engine 100%.
    """
    rules = (options or {}).get("customRules") or CANONICAL_RULES
    athlete_gender = "female" if (gender or "male").lower() == "female" else "male"
    test_benchmarks = rules.get("testBenchmarks", {})
    sports_catalog = rules.get("sports", {})
    data_sufficiency = rules.get("dataSufficiency", {
        "minDistinctDomains": 2,
        "minCompletedTests": 2,
        "insufficientDataReason": "At least 2 distinct assessment domains must be completed to prevent speculative sport matching."
    })

    has_sessions = isinstance(sessions, list) and len(sessions) > 0

    valid_measurements: Dict[str, float] = {}
    invalid_measurements: List[Dict[str, Any]] = []

    if has_sessions:
        for s in sessions:
            if isinstance(s, dict):
                raw_key = s.get("exerciseType") or s.get("testId") or s.get("id") or ""
                raw_score = s.get("score") if s.get("score") is not None else s.get("rawScore")
            else:
                raw_key = getattr(s, "exercise_type", "") or getattr(s, "testId", "")
                raw_score = getattr(s, "score", None)

            c_key = canonicalize_test_key(raw_key)
            if not c_key:
                continue

            test_def = test_benchmarks.get(c_key)
            is_valid, num_val, reason = validate_measurement(c_key, raw_score, test_def)

            if not is_valid:
                invalid_measurements.append({
                    "testKey": c_key,
                    "rawScore": raw_score,
                    "reason": reason
                })
                continue

            # Retain personal best
            lower_better = is_test_lower_better(c_key, test_def)
            if c_key not in valid_measurements:
                valid_measurements[c_key] = num_val
            else:
                if lower_better:
                    valid_measurements[c_key] = min(valid_measurements[c_key], num_val)
                else:
                    valid_measurements[c_key] = max(valid_measurements[c_key], num_val)

    valid_test_keys = list(valid_measurements.keys())

    # Utilities and domain aggregation
    test_utilities: Dict[str, int] = {}
    domain_test_scores: Dict[str, List[int]] = {}

    for t_key in valid_test_keys:
        t_def = test_benchmarks.get(t_key)
        u = normalize_test_utility(t_key, valid_measurements[t_key], athlete_gender, t_def)
        test_utilities[t_key] = u

        dom = (t_def.get("domain") if t_def else None) or "Fitness"
        if dom not in domain_test_scores:
            domain_test_scores[dom] = []
        domain_test_scores[dom].append(u)

    domain_scores: Dict[str, int] = {}
    for dom, scs in domain_test_scores.items():
        domain_scores[dom] = round_half_up(sum(scs) / len(scs))

    distinct_domain_count = len(domain_scores)
    is_data_sufficient = (
        distinct_domain_count >= data_sufficiency.get("minDistinctDomains", 2)
        and len(valid_test_keys) >= data_sufficiency.get("minCompletedTests", 2)
    )

    if not is_data_sufficient:
        valid_scores_list = list(test_utilities.values())
        preliminary_score = (
            round_half_up(sum(valid_scores_list) / len(valid_scores_list))
            if valid_scores_list
            else None
        )
        return {
            "status": "insufficient_data",
            "rulesVersion": rules.get("rulesVersion", CURRENT_RULES_VERSION),
            "effectiveDate": rules.get("effectiveDate", "2026-10-25"),
            "methodology": rules.get("methodology", "provisional_rules"),
            "methodologyDescription": rules.get("methodologyDescription", ""),
            "disclaimer": rules.get("disclaimer", ""),
            "isDataSufficient": False,
            "hasSessions": has_sessions,
            "readinessScore": preliminary_score,
            "domainScores": domain_scores,
            "rankedSports": [],
            "testedCount": len(valid_test_keys),
            "invalidMeasurements": invalid_measurements,
            "insufficientDataReason": data_sufficiency.get("insufficientDataReason", ""),
            "evaluatedAt": datetime.now(timezone.utc).isoformat()
        }

    # Readiness score
    dom_vals = list(domain_scores.values())
    readiness_score = round_half_up(sum(dom_vals) / len(dom_vals)) if dom_vals else None

    # Multi-Attribute Utility Evaluation across all sports
    ranked_sports = []

    for sport_id, sport_rule in sports_catalog.items():
        attribute_weights = sport_rule.get("attributeWeights", {})
        essential_tests = sport_rule.get("essentialTests", [])
        sport_name = sport_rule.get("sportName", sport_id)

        tested_attributes = []
        missing_essential_tests = []
        missing_attributes = []

        weighted_sum = 0.0
        covered_weight = 0.0
        total_target_weight = 0.0

        for attr_key, weight in attribute_weights.items():
            total_target_weight += weight
            if attr_key in test_utilities:
                tested_attributes.append(attr_key)
                weighted_sum += weight * test_utilities[attr_key]
                covered_weight += weight
            else:
                missing_attributes.append(attr_key)

        for ess_key in essential_tests:
            if ess_key not in test_utilities and ess_key not in missing_essential_tests:
                missing_essential_tests.append(ess_key)

        completeness = (covered_weight / total_target_weight) if total_target_weight > 0 else 0.0

        if covered_weight <= 0:
            continue

        raw_utility = weighted_sum / covered_weight

        essential_ratio = (
            (len(essential_tests) - len(missing_essential_tests)) / len(essential_tests)
            if essential_tests
            else 1.0
        )

        adjusted_score = raw_utility * (0.80 + 0.20 * completeness) * (0.85 + 0.15 * essential_ratio)
        provisional_fit_score = min(98, max(35, round_half_up(adjusted_score)))

        tier = "General Fitness Baseline"
        if provisional_fit_score >= 88:
            tier = "High Potential Match"
        elif provisional_fit_score >= 78:
            tier = "Moderate Potential Match"
        elif provisional_fit_score >= 65:
            tier = "Developing Candidate"

        strengths = []
        for attr_key in tested_attributes:
            u = test_utilities[attr_key]
            if u >= 78:
                t_def = test_benchmarks.get(attr_key, {})
                t_name = t_def.get("name", attr_key)
                val = valid_measurements[attr_key]
                unit = f" {t_def['unit']}" if t_def.get("unit") else ""
                strengths.append(f"{t_name} ({val}{unit})")

        contradictions = []
        if missing_essential_tests:
            missing_names = ", ".join(
                test_benchmarks.get(k, {}).get("name", k) for k in missing_essential_tests
            )
            contradictions.append(
                f"Missing essential assessment(s): {missing_names}. Score confidence is discounted."
            )

        speed_score = domain_scores.get("Speed")
        endurance_score = domain_scores.get("Endurance")
        if speed_score is not None and endurance_score is not None and abs(speed_score - endurance_score) >= 30:
            if speed_score > endurance_score and ("beepTest" in attribute_weights or "endurance1600m" in attribute_weights):
                contradictions.append(
                    f"Physiological asymmetry: high Sprint Speed ({speed_score}) paired with low Aerobic Endurance ({endurance_score})."
                )

        raw_assessments = {}
        for attr_key in tested_attributes:
            t_def = test_benchmarks.get(attr_key, {})
            unit = f" {t_def['unit']}" if t_def.get("unit") else ""
            raw_assessments[t_def.get("name", attr_key)] = f"{valid_measurements[attr_key]}{unit}"

        # Sub-events evaluation (e.g. Athletics)
        sub_events_result = None
        if isinstance(sport_rule.get("subEvents"), list) and sport_rule["subEvents"]:
            sub_events_result = []
            for sub in sport_rule["subEvents"]:
                sub_w_sum = 0.0
                sub_cov = 0.0
                sub_tot = 0.0
                for sub_key, sub_w in sub.get("attributeWeights", {}).items():
                    sub_tot += sub_w
                    if sub_key in test_utilities:
                        sub_w_sum += sub_w * test_utilities[sub_key]
                        sub_cov += sub_w
                sub_comp = (sub_cov / sub_tot) if sub_tot > 0 else 0.0
                sub_raw = (sub_w_sum / sub_cov) if sub_cov > 0 else 50.0
                sub_score = min(98, max(35, round_half_up(sub_raw * (0.7 + 0.3 * sub_comp))))
                sub_events_result.append({
                    "subEventId": sub.get("subEventId"),
                    "subEventName": sub.get("subEventName"),
                    "fitScore": sub_score,
                    "completeness": round(sub_comp, 2)
                })
            sub_events_result.sort(key=lambda x: x["fitScore"], reverse=True)

        ranked_sports.append({
            "sportId": sport_id,
            "sportName": sport_name,
            "provisionalFitScore": provisional_fit_score,
            "tier": tier,
            "completeness": round(completeness, 2),
            "testedAttributes": tested_attributes,
            "missingEssentialTests": missing_essential_tests,
            "missingAttributes": missing_attributes,
            "strengths": strengths if strengths else ["Baseline Measurement Established"],
            "contradictions": contradictions,
            "rationale": sport_rule.get("rationale", ""),
            "sources": sport_rule.get("sources", []),
            "reviewStatus": sport_rule.get("reviewStatus", "provisional_evidence_based"),
            "subEvents": sub_events_result,
            "rawAssessments": raw_assessments
        })

    # Sort candidates by provisionalFitScore DESC, then completeness DESC
    ranked_sports.sort(key=lambda s: (s["provisionalFitScore"], s["completeness"]), reverse=True)

    return {
        "status": "success",
        "rulesVersion": rules.get("rulesVersion", CURRENT_RULES_VERSION),
        "effectiveDate": rules.get("effectiveDate", "2026-10-25"),
        "methodology": rules.get("methodology", "provisional_rules"),
        "methodologyDescription": rules.get("methodologyDescription", ""),
        "disclaimer": rules.get("disclaimer", ""),
        "isDataSufficient": True,
        "hasSessions": has_sessions,
        "readinessScore": readiness_score,
        "domainScores": domain_scores,
        "rankedSports": ranked_sports,
        "testedCount": len(valid_test_keys),
        "invalidMeasurements": invalid_measurements,
        "evaluatedAt": datetime.now(timezone.utc).isoformat()
    }
