from datetime import datetime
from typing import Any, Dict, List, Literal, Optional, Union
from pydantic import BaseModel, ConfigDict, Field


VerificationStatusType = Literal["under_review", "verified", "rejected"]


class VerificationDecisionRequest(BaseModel):
    """
    Schema for a coach or referee submitting a verification decision.
    """
    status: VerificationStatusType = Field(
        ...,
        description="Updated verification status: 'under_review', 'verified', or 'rejected'"
    )
    decision_reason: str = Field(
        ...,
        min_length=3,
        max_length=1000,
        description="Justification or evidence notes for the decision."
    )
    verified_score: Optional[float] = Field(
        None,
        description="Optional referee-verified performance score if calibrated/corrected."
    )
    notes: Optional[str] = Field(
        None,
        max_length=1000,
        description="Additional technical coaching notes or observations."
    )


class VerificationAuditResponse(BaseModel):
    """
    Audit log record representation.
    """
    id: str
    session_id: str
    reviewer_id: str
    reviewer_name: Optional[str] = None
    previous_status: str
    new_status: str
    decision_reason: str
    verified_score: Optional[float] = None
    notes: Optional[str] = None
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class CoachSessionDetailResponse(BaseModel):
    """
    Full session details visible to an authorized coach, including athlete details and audit trail.
    """
    id: str
    user_id: str
    athlete_name: Optional[str] = None
    athlete_email: Optional[str] = None
    test_id: str
    client_session_id: Optional[Union[str, int]] = None
    raw_score: float
    rep_count: int
    valid_reps: int
    invalid_reps: int
    duration_seconds: float
    feedback: Optional[str] = None
    client_metadata: Optional[Dict[str, Any]] = None
    telemetry_history: Optional[List[Dict[str, Any]]] = None
    video_uri: Optional[str] = None
    video_upload_status: Optional[str] = "none"
    video_file_size: Optional[int] = None
    video_mime_type: Optional[str] = None
    video_playback_url: Optional[str] = None
    verification_status: str
    client_timestamp: Optional[datetime] = None
    created_at: datetime
    audits: List[VerificationAuditResponse] = Field(default_factory=list)

    model_config = ConfigDict(from_attributes=True)


class CoachAssignmentRequest(BaseModel):
    """
    Request to assign an athlete to a coach.
    """
    athlete_id: str = Field(..., description="Athlete user ID to assign")
    coach_id: Optional[str] = Field(None, description="Coach user ID (admin only; defaults to calling coach)")


class CoachAssignmentResponse(BaseModel):
    id: int
    coach_id: str
    athlete_id: str
    athlete_name: Optional[str] = None
    is_active: bool
    assigned_at: datetime

    model_config = ConfigDict(from_attributes=True)


class DashboardStatsResponse(BaseModel):
    total_assigned_athletes: int
    new_athletes_this_month: int = 8
    sport_breakdown: Dict[str, int]
    pending_reviews: int
    high_priority_reviews: int
    avg_pending_age_hours: float
    verified_sessions: int
    flagged_sessions: int
    verification_percentage_change: float = 14.0
    battery_compliance_rate: float
    activity_7d: List[Dict[str, Any]]
    recent_audits: List[VerificationAuditResponse]


class AthleteDirectoryItemResponse(BaseModel):
    id: str
    full_name: str
    gender: Optional[str] = "male"
    age: Optional[float] = 18.0
    primary_sport: Optional[str] = "Athletics"
    discipline: Optional[str] = None
    camp: Optional[str] = "Patiala NCOE"
    level: Optional[str] = "U-19 Junior National"
    completed_tests_count: int = 0
    total_battery_tests: int = 6
    compliance_percentage: float = 0.0
    latest_assessment_test: Optional[str] = None
    latest_assessment_score: Optional[str] = None
    latest_assessment_date: Optional[datetime] = None
    review_status: str = "verified"  # verified, pending, flagged
    pending_reviews_count: int = 0
    performance_tier: Optional[str] = None


class AthleteProfileResponse(BaseModel):
    id: str
    full_name: str
    email: Optional[str] = None
    gender: Optional[str] = "male"
    age: Optional[float] = 18.4
    height_cm: Optional[float] = None
    weight_kg: Optional[float] = None
    bmi: Optional[float] = None
    primary_sport: Optional[str] = "Athletics"
    discipline: Optional[str] = "100m / 200m Sprints"
    camp: Optional[str] = "Patiala NCOE"
    level: Optional[str] = "U-19 Junior National"
    tier: Optional[str] = "Active National Talent Pool - Tier 1"
    completed_tests_count: int = 0
    total_battery_tests: int = 6
    compliance_percentage: float = 0.0
    pending_reviews_count: int = 0
    recent_sessions: List[CoachSessionDetailResponse] = Field(default_factory=list)
    radar_metrics: Dict[str, float] = Field(default_factory=dict)
