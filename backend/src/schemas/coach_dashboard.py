from datetime import datetime
from typing import Any, Dict, List, Optional
from pydantic import BaseModel, Field


# =========================================================================
# 1. Dashboard Overview Schemas
# =========================================================================

class RecentActivityItem(BaseModel):
    session_id: str
    athlete_id: str
    athlete_name: str
    sport: str
    test_id: str
    test_name: str
    raw_score: float
    unit: Optional[str] = None
    verification_status: str
    has_video: bool
    timestamp: datetime


class ScoreTrendPoint(BaseModel):
    date: str
    cohort_mean: float
    benchmark_elite: float


class DashboardOverviewResponse(BaseModel):
    total_assigned_athletes: int
    completed_assessments: int
    athletes_improving: int
    athletes_maintaining: int
    athletes_declining: int
    athletes_needing_attention: int
    pending_feedback_count: int
    sport_breakdown: Dict[str, int]
    recent_activity: List[RecentActivityItem]
    score_trends: List[ScoreTrendPoint]


# =========================================================================
# 2. Assigned Athletes Schemas
# =========================================================================

class AssignedAthleteItemResponse(BaseModel):
    id: str
    display_id: Optional[str] = None
    full_name: str
    gender: Optional[str] = "male"
    age: Optional[float] = None
    age_group: Optional[str] = "General"
    primary_sport: Optional[str] = "Athletics"
    latest_score: Optional[float] = None
    previous_score: Optional[float] = None
    performance_trend: Optional[float] = None
    last_assessment_date: Optional[datetime] = None
    attention_status: str = "On Track"
    completed_tests_count: int = 0


class PaginatedAthletesResponse(BaseModel):
    total: int
    offset: int
    limit: int
    items: List[AssignedAthleteItemResponse]


class AthleteProfileResponse(BaseModel):
    id: str
    display_id: Optional[str] = None
    full_name: str
    email: Optional[str] = None
    gender: Optional[str] = "male"
    age: Optional[float] = None
    age_group: Optional[str] = "General"
    primary_sport: Optional[str] = "Athletics"
    height_cm: Optional[float] = None
    weight_kg: Optional[float] = None
    role: str = "athlete"
    created_at: datetime
    assigned_coach: Optional[Dict[str, str]] = None
    summary: Dict[str, Any] = Field(default_factory=dict)


# =========================================================================
# 3. Athlete Performance Schemas
# =========================================================================

class ScoreHistoryPoint(BaseModel):
    date: str
    score: float
    test_name: str


class AthletePerformanceResponse(BaseModel):
    athlete_id: str
    full_name: str
    primary_sport: str
    latest_overall_score: Optional[float] = None
    previous_overall_score: Optional[float] = None
    progress_percent: Optional[float] = None
    completed_assessments: int = 0
    score_history: List[ScoreHistoryPoint] = Field(default_factory=list)
    radar_traits: Dict[str, float] = Field(default_factory=dict)
    strengths: List[str] = Field(default_factory=list)
    improvements: List[str] = Field(default_factory=list)
    benchmarks_comparison: List[Dict[str, Any]] = Field(default_factory=list)


# =========================================================================
# 4. Assessment History & Detail Schemas
# =========================================================================

class AssessmentDetailResponse(BaseModel):
    id: str
    athlete_id: str
    athlete_name: str
    sport: str
    test_id: str
    test_name: str
    category: str
    raw_score: float
    measurement_unit: Optional[str] = None
    rep_count: int = 0
    valid_reps: int = 0
    duration_seconds: float = 0.0
    verification_status: str
    benchmark_tier: Optional[str] = None
    benchmark_target: Optional[str] = None
    created_at: datetime
    has_video: bool = False
    video_playback_url: Optional[str] = None
    feedback: Optional[str] = None
    telemetry: Optional[Dict[str, Any]] = None


# =========================================================================
# 5. Sports & Assessment Directory Schemas
# =========================================================================

class SportCatalogItem(BaseModel):
    sport_id: str
    sport_name: str
    icon: Optional[str] = None
    image: Optional[str] = None
    test_ids: List[str] = Field(default_factory=list)
    category: Optional[str] = "Olympic Sport"
    description: Optional[str] = None
    eligibility: Optional[str] = None


class BenchmarkItem(BaseModel):
    test_id: str
    test_name: str
    category: str
    unit: Optional[str] = None
    direction: Optional[str] = "higher_is_better"
    excellent_male: Optional[float] = None
    good_male: Optional[float] = None
    average_male: Optional[float] = None
    excellent_female: Optional[float] = None
    good_female: Optional[float] = None
    average_female: Optional[float] = None
    source: Optional[str] = None


# =========================================================================
# 6. Recommendations Schemas
# =========================================================================

class AthleteRecommendationDetailResponse(BaseModel):
    id: str
    athlete_id: str
    athlete_name: str
    recommended_sport: str
    suitability_score: Optional[float] = None
    readiness_score: Optional[int] = None
    supporting_evidence: List[Dict[str, Any]] = Field(default_factory=list)
    strengths: List[str] = Field(default_factory=list)
    improvements: List[str] = Field(default_factory=list)
    rationale: Optional[str] = None
    disclaimer: Optional[str] = None
    generated_at: datetime


# =========================================================================
# 7. Video Schemas
# =========================================================================

class VideoMetadataItem(BaseModel):
    session_id: str
    athlete_id: str
    test_id: str
    test_name: str
    video_upload_status: str
    video_mime_type: Optional[str] = None
    video_file_size: Optional[int] = None
    video_uploaded_at: Optional[datetime] = None
    playback_url: Optional[str] = None


# =========================================================================
# 8. Coach Feedback Schemas
# =========================================================================

class CoachFeedbackCreatePayload(BaseModel):
    session_id: Optional[str] = None
    test_id: Optional[str] = None
    evaluation_date: Optional[datetime] = None
    strengths: Optional[str] = None
    improvements: Optional[str] = None
    actionable_advice: str = Field(..., min_length=2, max_length=2000)
    follow_up_date: Optional[datetime] = None
    status: str = Field(default="published", pattern="^(draft|published)$")


class CoachFeedbackUpdatePayload(BaseModel):
    strengths: Optional[str] = None
    improvements: Optional[str] = None
    actionable_advice: Optional[str] = Field(None, min_length=2, max_length=2000)
    follow_up_date: Optional[datetime] = None
    status: Optional[str] = Field(None, pattern="^(draft|published)$")


class CoachFeedbackResponse(BaseModel):
    id: str
    athlete_id: str
    athlete_name: str
    coach_id: str
    coach_name: str
    session_id: Optional[str] = None
    test_id: Optional[str] = None
    test_name: Optional[str] = None
    evaluation_date: datetime
    strengths: Optional[str] = None
    improvements: Optional[str] = None
    actionable_advice: str
    follow_up_date: Optional[datetime] = None
    status: str
    created_at: datetime
    updated_at: datetime


# =========================================================================
# 9. Coach Profile Schemas
# =========================================================================

class CoachProfileResponse(BaseModel):
    id: str
    email: Optional[str] = None
    full_name: str
    role: str
    primary_sport: Optional[str] = None
    assigned_athletes_count: int = 0
    accreditations: Optional[str] = "SAI / IAAF Certified Coach"
    specializations: List[str] = Field(default_factory=list)
    created_at: datetime


class CoachProfileUpdatePayload(BaseModel):
    full_name: Optional[str] = Field(None, min_length=2, max_length=150)
    primary_sport: Optional[str] = Field(None, min_length=2, max_length=100)
