from datetime import date, datetime, timezone
import pytest
from src.ml.athlete_outcome_schema import (
    ConsentingAthleteRecord,
    AthleteConsent,
    AthleteDemographics,
    PhysicalAssessmentBattery,
    CoachEvaluation,
    SportTrialOutcome,
)
from src.ml.train_pipeline import get_model_status, run_training_pipeline
from src.ml.export_model import export_model_for_mobile


def test_initial_ml_model_status_is_not_trained():
    """Verifies that ML model status is explicitly 'not_trained' when no real dataset exists."""
    status = get_model_status()
    assert status["modelStatus"] == "not_trained"
    assert status["activeEngine"] == "provisional_rules"
    assert status["datasetSize"] == 0


def test_training_pipeline_without_data_remains_not_trained():
    """Verifies pipeline does not fabricate synthetic data and remains not_trained."""
    result = run_training_pipeline()
    assert result["modelStatus"] == "not_trained"
    assert "Genuine labelled dataset not found" in result.get("reason", "")
    assert "safeguards" in result
    assert "Athlete-separated GroupKFold splitting by athlete_id" in result["safeguards"]


def test_export_interface_rejects_unvalidated_model():
    """Verifies export to Android ONNX/TFLite is blocked while model status is not_trained."""
    res_onnx = export_model_for_mobile("onnx")
    assert res_onnx["success"] is False
    assert res_onnx["exported"] is False
    assert res_onnx["modelStatus"] == "not_trained"
    assert "unvalidated" in res_onnx["reason"]

    res_tflite = export_model_for_mobile("tflite")
    assert res_tflite["success"] is False
    assert res_tflite["exported"] is False


def test_consenting_athlete_schema_validation():
    """Verifies that consenting athlete outcome schema enforces consent, demographics, and outcomes."""
    athlete = AthleteDemographics(
        athlete_id="ath_001_blr",
        birth_date=date(2009, 6, 15),
        biological_sex="male",
        biological_maturity_status="mid-PHV",
        height_cm=168.5,
        weight_kg=56.0
    )

    consent = AthleteConsent(
        has_consented=True,
        consent_date=datetime.now(timezone.utc),
        consent_version="v2.1",
        guardian_consent=True,
        data_usage_scope=["talent_identification_research", "model_training"]
    )

    assessment = PhysicalAssessmentBattery(
        test_id="thirtyMeterSprint",
        measured_value=4.15,
        measurement_unit="s",
        session_id="sess_123",
        detection_method="timed_crossing",
        verification_status="verified",
        measured_at=datetime.now(timezone.utc)
    )

    coach_eval = CoachEvaluation(
        coach_id="coach_007",
        coach_credentials="SAI Senior Coach",
        sport_evaluated="athletics",
        evaluation_date=date(2026, 10, 20),
        technical_aptitude=9,
        tactical_comprehension=8,
        psychological_resilience=9,
        coach_scouting_recommendation="High Potential National"
    )

    trial = SportTrialOutcome(
        trial_id="trial_state_001",
        sport="athletics",
        trial_level="state",
        trial_date=date(2026, 10, 22),
        trial_result="selected"
    )

    record = ConsentingAthleteRecord(
        record_id="rec_001",
        athlete=athlete,
        consent=consent,
        self_selected_primary_sport="Cricket",
        assessments=[assessment],
        coach_evaluations=[coach_eval],
        trial_outcomes=[trial],
        data_quality_score=0.92,
        is_eligible_for_training=True,
        eligibility_notes="Verified state trial selection label with full parental consent."
    )

    assert record.record_id == "rec_001"
    assert record.athlete.biological_maturity_status == "mid-PHV"
    assert record.self_selected_primary_sport == "Cricket"
    assert record.trial_outcomes[0].trial_result == "selected"
