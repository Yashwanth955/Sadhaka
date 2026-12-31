from datetime import datetime
from typing import Any, Dict, List, Literal, Optional
from pydantic import BaseModel, Field


# =========================================================================
# 1. Overview Schemas
# =========================================================================

class RegistrationTrendPoint(BaseModel):
    date: str
    athletes: int
    coaches: int


class AssessmentActivityPoint(BaseModel):
    date: str
    count: int


class AdminRecentActivityItem(BaseModel):
    session_id: str
    athlete_id: str
    athlete_name: str
    test_id: str
    test_name: str
    sport: str
    raw_score: float
    unit: Optional[str] = None
    verification_status: str
    video_upload_status: str
    timestamp: datetime


class AdminOverviewResponse(BaseModel):
    total_athletes: int
    total_coaches: int
    total_assessments: int
    assessments_today: int
    supported_sports_count: int
    pending_issues_count: int
    registration_trends: List[RegistrationTrendPoint]
    assessment_activity: List[AssessmentActivityPoint]
    sport_participation: Dict[str, int]
    completion_status_breakdown: Dict[str, int]
    recent_activity: List[AdminRecentActivityItem]


# =========================================================================
# 2. Athlete Management Schemas
# =========================================================================

class AdminAthleteItem(BaseModel):
    id: str
    display_id: Optional[str] = None
    full_name: str
    email: Optional[str] = None
    gender: Optional[str] = "male"
    age: Optional[int] = None
    primary_sport: Optional[str] = "Athletics"
    created_at: Optional[datetime] = None
    assessments_count: int = 0
    latest_assessment_date: Optional[datetime] = None
    account_status: str = "Active"
    assigned_coach_name: Optional[str] = None
    assigned_coach_id: Optional[str] = None


class PaginatedAdminAthletesResponse(BaseModel):
    total: int
    page: int
    limit: int
    items: List[AdminAthleteItem]


class AthleteStatusUpdatePayload(BaseModel):
    status: Literal[
        "Active", "Suspended", "Under Review", "Inactive",
        "active", "suspended", "under_review", "inactive",
    ] = Field(..., description="'Active', 'Suspended', 'Inactive', or 'Under Review'")


# =========================================================================
# 3. Coach Management Schemas
# =========================================================================

class AdminCoachItem(BaseModel):
    id: str
    full_name: str
    email: Optional[str] = None
    primary_sport: Optional[str] = "All Sports"
    created_at: Optional[datetime] = None
    assigned_athletes_count: int = 0
    account_status: str = "Active"


class PaginatedAdminCoachesResponse(BaseModel):
    total: int
    page: int
    limit: int
    items: List[AdminCoachItem]


class CoachStatusUpdatePayload(BaseModel):
    status: Literal[
        "Active", "Suspended", "Inactive",
        "active", "suspended", "inactive",
    ] = Field(..., description="'Active', 'Inactive', or 'Suspended'")


class CoachAssignAthletesPayload(BaseModel):
    athlete_ids: List[str]


# =========================================================================
# 4. Assessment Monitoring Schemas
# =========================================================================

class AdminAssessmentItem(BaseModel):
    id: str
    user_id: str
    athlete_name: str
    test_id: str
    test_name: str
    sport_category: str
    raw_score: float
    unit: Optional[str] = None
    rep_count: int = 0
    valid_reps: int = 0
    invalid_reps: int = 0
    duration_seconds: float = 0.0
    detection_method: Optional[str] = None
    verification_status: str
    video_upload_status: str
    has_video: bool = False
    created_at: datetime
    feedback: Optional[str] = None


class PaginatedAdminAssessmentsResponse(BaseModel):
    total: int
    page: int
    limit: int
    items: List[AdminAssessmentItem]


class AdminAssessmentVerificationPayload(BaseModel):
    verification_status: Literal["verified", "under_review", "rejected"] = Field(
        ..., description="'verified', 'under_review', or 'rejected'"
    )
    decision_reason: str = Field(..., min_length=3)
    verified_score: Optional[float] = None
    notes: Optional[str] = None


# =========================================================================
# 5. Sports Recommendations Schemas
# =========================================================================

class AdminRecommendationItem(BaseModel):
    id: str
    user_id: str
    athlete_name: str
    age: Optional[int] = None
    gender: Optional[str] = "male"
    readiness_score: Optional[int] = None
    rules_version: str
    methodology: str
    ranked_sports: List[Dict[str, Any]]
    domain_scores: Optional[Dict[str, Any]] = None
    created_at: datetime


class PaginatedAdminRecommendationsResponse(BaseModel):
    total: int
    page: int
    limit: int
    items: List[AdminRecommendationItem]


# =========================================================================
# 6. Audit & Notification Schemas
# =========================================================================

class AdminAuditLogItem(BaseModel):
    id: str
    session_id: str
    reviewer_id: str
    reviewer_name: str
    previous_status: str
    new_status: str
    decision_reason: str
    verified_score: Optional[float] = None
    notes: Optional[str] = None
    created_at: datetime


class AdminNotificationItem(BaseModel):
    id: str
    type: str
    title: str
    message: str
    timestamp: datetime
    severity: str = "info"


# =========================================================================
# 7. System Settings Schemas
# =========================================================================

class SystemSettingsModel(BaseModel):
    benchmark_version: str = "sai_v2.4_2026"
    sync_interval_seconds: int = Field(60, ge=5, le=3600)
    offline_cache_retention_days: int = Field(30, ge=1, le=365)
    auto_verify_high_confidence: bool = True
    max_video_upload_mb: int = Field(250, ge=1, le=2048)
    allow_coach_self_registration: bool = True
    require_video_for_national_trials: bool = True
    updated_at: Optional[datetime] = None


class AdminUserItem(BaseModel):
    id: str
    display_id: Optional[str] = None
    full_name: str
    email: Optional[str] = None
    role: str
    created_at: Optional[datetime] = None
    permissions: List[str] = ["all"]


# =========================================================================
# 8. User Management (Athletes, Coaches, Admins)
# =========================================================================

class AdminUserManagementItem(BaseModel):
    id: str
    display_id: Optional[str] = None
    full_name: str
    email: Optional[str] = None
    role: str
    status: str
    gender: Optional[str] = None
    age: Optional[int] = None
    dob: Optional[str] = None
    phone: Optional[str] = None
    location: Optional[str] = None
    primary_sport: Optional[str] = None
    specialization: Optional[str] = None
    experience_years: Optional[int] = None
    sports_interests: Optional[str] = None
    height_cm: Optional[float] = None
    weight_kg: Optional[float] = None
    is_demo: bool = False
    created_at: Optional[datetime] = None
    linked_coach_name: Optional[str] = None
    linked_coach_id: Optional[str] = None
    assigned_athletes_count: Optional[int] = 0
    assessments_count: Optional[int] = 0
    latest_score: Optional[str] = None


class PaginatedAdminUsersResponse(BaseModel):
    total: int
    page: int
    limit: int
    items: List[AdminUserManagementItem]


class AdminCreateCoachPayload(BaseModel):
    full_name: str = Field(..., min_length=2)
    email: str
    password: str = Field(..., min_length=8)
    phone: Optional[str] = None
    location: Optional[str] = None
    specialization: Optional[str] = None
    experience_years: Optional[int] = None
    status: Optional[Literal["active", "inactive", "suspended"]] = "active"
    assigned_athlete_ids: Optional[List[str]] = None


class AdminCreateAthletePayload(BaseModel):
    full_name: str = Field(..., min_length=2)
    email: str
    password: str = Field(..., min_length=8)
    gender: Optional[str] = "male"
    age: Optional[int] = None
    dob: Optional[str] = None
    phone: Optional[str] = None
    location: Optional[str] = None
    primary_sport: Optional[str] = "Athletics"
    sports_interests: Optional[str] = None
    height_cm: Optional[float] = None
    weight_kg: Optional[float] = None
    assigned_coach_id: Optional[str] = None
    status: Optional[Literal["active", "inactive", "suspended"]] = "active"


class AdminUpdateUserPayload(BaseModel):
    full_name: Optional[str] = None
    email: Optional[str] = None
    phone: Optional[str] = None
    location: Optional[str] = None
    gender: Optional[str] = None
    age: Optional[int] = None
    dob: Optional[str] = None
    primary_sport: Optional[str] = None
    specialization: Optional[str] = None
    experience_years: Optional[int] = None
    sports_interests: Optional[str] = None
    height_cm: Optional[float] = None
    weight_kg: Optional[float] = None
    status: Optional[str] = None
    assigned_coach_id: Optional[str] = None
    assigned_athlete_ids: Optional[List[str]] = None


class UserStatusPayload(BaseModel):
    status: Literal[
        "active", "inactive", "suspended", "under_review",
        "Active", "Inactive", "Suspended", "Under Review",
    ] = Field(..., description="'active', 'inactive', 'suspended', or 'under_review'")


class AdminUserDetailResponse(BaseModel):
    user: AdminUserManagementItem
    assessments: List[Dict[str, Any]] = []
    assigned_athletes: List[Dict[str, Any]] = []
    latest_recommendation: Optional[Dict[str, Any]] = None


# =========================================================================
# 9. Assessment Catalog, Benchmarks & RBAC Role Management
# =========================================================================

class AdminCatalogTestPayload(BaseModel):
    id: str = Field(..., min_length=2, max_length=100, pattern=r"^[A-Za-z0-9_]+$")
    name: str = Field(..., min_length=2, max_length=150)
    category: str = Field(..., min_length=2, max_length=100)
    short_description: Optional[str] = Field(default=None, max_length=1000)
    why_it_matters: Optional[str] = Field(default=None, max_length=1000)
    instructions: Optional[str] = Field(default=None, max_length=2000)
    fixed_duration: Optional[int] = Field(default=None, ge=1, le=7200)
    detection_method: Optional[str] = Field(default="Manual / Configurable", max_length=100)
    benchmark_unit: Optional[str] = Field(default=None, max_length=50)
    benchmark_direction: Literal["higher_is_better", "lower_is_better"] = "higher_is_better"
    benchmark_rules: Optional[Dict[str, Any]] = None
    is_active: bool = True


class AdminCatalogTestUpdatePayload(BaseModel):
    name: Optional[str] = Field(default=None, min_length=2, max_length=150)
    category: Optional[str] = Field(default=None, min_length=2, max_length=100)
    short_description: Optional[str] = Field(default=None, max_length=1000)
    why_it_matters: Optional[str] = Field(default=None, max_length=1000)
    instructions: Optional[str] = Field(default=None, max_length=2000)
    fixed_duration: Optional[int] = Field(default=None, ge=1, le=7200)
    detection_method: Optional[str] = Field(default=None, max_length=100)
    benchmark_unit: Optional[str] = Field(default=None, max_length=50)
    benchmark_direction: Optional[Literal["higher_is_better", "lower_is_better"]] = None
    benchmark_rules: Optional[Dict[str, Any]] = None
    is_active: Optional[bool] = None


class AdminCatalogStatusPayload(BaseModel):
    is_active: bool


class AdminUserRolePayload(BaseModel):
    role: Literal["athlete", "coach", "admin"]


class AdminSportPayload(BaseModel):
    id: str = Field(..., min_length=2, max_length=64, pattern=r"^[a-z0-9_]+$")
    name: str = Field(..., min_length=2, max_length=100)
    category: str = Field(default="General", min_length=2, max_length=80)
    description: Optional[str] = Field(default=None, max_length=500)
    is_active: bool = True


class AdminSportUpdatePayload(BaseModel):
    name: Optional[str] = Field(default=None, min_length=2, max_length=100)
    category: Optional[str] = Field(default=None, min_length=2, max_length=80)
    description: Optional[str] = Field(default=None, max_length=500)
    is_active: Optional[bool] = None



