"""
═══════════════════════════════════════════════════════════════════════════════
SPORTS AI FUTURE ML DATA SCHEMA & GOVERNANCE PROTOCOL
═══════════════════════════════════════════════════════════════════════════════

Defines the canonical data specification for collecting and curating longitudinal
athletic talent outcomes. 

CRITICAL ETHICAL & SCIENTIFIC SAFEGUARDS:
1. Self-selected sport is NOT ground truth suitability. An athlete playing cricket
   does not mean cricket is their optimal physiological match.
2. Ground truth requires verifiable outcomes: coach trial evaluations, competitive
   podium rankings, academy retention, and multi-year longitudinal progression.
3. Informed consent and minor assent are mandatory before data inclusion.
4. Protocol missingness, measurement noise, and device provenance must be tracked.
"""

from typing import Dict, List, Optional, Any
from datetime import date, datetime
from pydantic import BaseModel, Field


class AthleteConsent(BaseModel):
    """Explicit consent metadata for research and AI model training."""
    has_consented: bool = Field(..., description="Athlete or guardian explicitly consented to AI research training.")
    consent_date: datetime = Field(..., description="Timestamp when consent was recorded.")
    consent_version: str = Field(..., description="Version of the informed consent disclosure document.")
    guardian_consent: Optional[bool] = Field(None, description="Guardian consent flag if athlete is under 18.")
    data_usage_scope: List[str] = Field(
        default=["talent_identification_research", "model_training"],
        description="Permitted research purposes authorized by the athlete/guardian."
    )
    withdrawal_requested: bool = Field(default=False, description="Flag indicating if consent was revoked.")


class AthleteDemographics(BaseModel):
    """Demographic and developmental attributes."""
    athlete_id: str = Field(..., description="Pseudonymized unique athlete identifier.")
    birth_date: date = Field(..., description="Date of birth for exact biological age calculation.")
    biological_sex: str = Field(..., description="'male' or 'female' for physiological norm referencing.")
    biological_maturity_status: Optional[str] = Field(
        None,
        description="Maturity indicator (e.g. 'pre-PHV', 'mid-PHV', 'post-PHV') to control for developmental timing bias."
    )
    height_cm: Optional[float] = Field(None, ge=100.0, le=250.0)
    weight_kg: Optional[float] = Field(None, ge=20.0, le=200.0)
    sitting_height_cm: Optional[float] = Field(None, description="Used in Khamis-Roche or Mirwald PHV offset.")


class PhysicalAssessmentBattery(BaseModel):
    """Curated physical assessment measurements across standard batteries."""
    test_id: str = Field(..., description="Canonical test identifier matching testDefinitionsData.json.")
    measured_value: float = Field(..., description="Raw measured value in protocol units.")
    measurement_unit: str = Field(..., description="s, cm, m, reps, shuttles, etc.")
    session_id: str = Field(..., description="Foreign key to assessment_sessions table.")
    detection_method: str = Field(..., description="e.g. timed_crossing, pose_tcn_counting, fall_count_fixed.")
    verification_status: str = Field(..., description="client_reported, under_review, verified, rejected.")
    measured_at: datetime = Field(..., description="Timestamp of physical test administration.")
    device_model: Optional[str] = Field(None, description="Hardware device running computer vision inference.")
    app_version: Optional[str] = Field(None, description="Mobile app build version.")


class CoachEvaluation(BaseModel):
    """Expert coach multi-dimensional assessment during in-person trials."""
    coach_id: str = Field(..., description="Pseudonymized coach identifier.")
    coach_credentials: str = Field(..., description="e.g. 'NIS Certified Coach', 'SAI Senior Coach', 'National Federation Coach'.")
    sport_evaluated: str = Field(..., description="Sport category under expert evaluation.")
    evaluation_date: date
    technical_aptitude: int = Field(..., ge=1, le=10, description="Sport-specific motor skill and coordination rating (1-10).")
    tactical_comprehension: int = Field(..., ge=1, le=10, description="Spatial awareness, decision-making, and game intelligence (1-10).")
    psychological_resilience: int = Field(..., ge=1, le=10, description="Coachability, competitive temperament, and effort (1-10).")
    coach_scouting_recommendation: str = Field(..., description="'High Potential National', 'State Academy Candidate', 'District Development', 'Non-Selected'.")


class SportTrialOutcome(BaseModel):
    """Objective selection trial results."""
    trial_id: str
    sport: str = Field(..., description="Sport tested in formal trial.")
    trial_level: str = Field(..., description="'district', 'state', 'national_selection', 'khelo_india_talent_hunt'.")
    trial_date: date
    trial_result: str = Field(..., description="'selected', 'shortlisted', 'unselected'.")
    selection_committee: Optional[str] = None


class LongitudinalOutcome(BaseModel):
    """1-to-3 year follow-up outcomes representing true athletic suitability."""
    follow_up_months: int = Field(..., description="Months elapsed since initial assessment (e.g. 6, 12, 24, 36).")
    sport: str = Field(..., description="Sport pursued during follow-up period.")
    still_active_in_sport: bool = Field(..., description="Whether athlete remained active in this sport.")
    competitive_achievements: List[str] = Field(
        default=[],
        description="e.g. ['District Gold 100m 2025', 'State Semi-Finalist Badminton 2026']."
    )
    dropout_reason: Optional[str] = Field(
        None,
        description="Reason if dropped out (e.g. 'injury', 'academic_prioritization', 'lack_of_interest', 'switched_sport')."
    )


class ConsentingAthleteRecord(BaseModel):
    """
    Complete consolidated record for AI/ML dataset ingestion.
    Contains rigorous provenance, data quality indicators, and outcome labels.
    """
    record_id: str
    athlete: AthleteDemographics
    consent: AthleteConsent
    self_selected_primary_sport: str = Field(
        ...,
        description="Athlete's declared sport of interest. Explicitly recorded as subjective interest, NOT target label."
    )
    assessments: List[PhysicalAssessmentBattery] = Field(..., description="Completed physical assessment test battery.")
    coach_evaluations: List[CoachEvaluation] = Field(default=[], description="Coach ratings from selection camps.")
    trial_outcomes: List[SportTrialOutcome] = Field(default=[], description="Formal competitive selection results.")
    longitudinal_outcomes: List[LongitudinalOutcome] = Field(default=[], description="Multi-year retention and competitive milestones.")
    
    # Data Quality Governance
    data_quality_score: float = Field(..., ge=0.0, le=1.0, description="Completeness and verification index of test battery.")
    is_eligible_for_training: bool = Field(
        ...,
        description="True ONLY if consent is verified, >= 8 assessments verified by coaches, and objective trial/retention label exists."
    )
    eligibility_notes: str = Field(default="", description="Explanation of why record is or is not eligible for model training.")
