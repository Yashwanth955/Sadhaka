from datetime import datetime
from typing import List, Optional
from fastapi import APIRouter, Depends, Query, Response, status
from sqlalchemy.orm import Session

from src.auth.dependencies import require_coach_or_admin
from src.database import get_db
from src.models.user import User
from src.schemas.coach_dashboard import (
    AssessmentDetailResponse,
    AthletePerformanceResponse,
    AthleteProfileResponse,
    AthleteRecommendationDetailResponse,
    BenchmarkItem,
    CoachFeedbackCreatePayload,
    CoachFeedbackResponse,
    CoachFeedbackUpdatePayload,
    CoachProfileResponse,
    CoachProfileUpdatePayload,
    DashboardOverviewResponse,
    PaginatedAthletesResponse,
    SportCatalogItem,
    VideoMetadataItem,
)
from src.schemas.test_definition import TestDefinitionResponse
from src.services.coach_dashboard_service import CoachDashboardService
from src.services.pdf_report_service import build_athlete_dossier_pdf, build_coach_roster_pdf

router = APIRouter(tags=["Coach Dashboard Backend"])


# =========================================================================
# 1. Dashboard Overview
# =========================================================================

@router.get(
    "/dashboard",
    response_model=DashboardOverviewResponse,
    summary="Get Aggregated Coach Dashboard Overview",
)
def get_dashboard(
    days: int = Query(30, ge=1, le=365, description="Lookback window in days"),
    date_from: Optional[datetime] = Query(None, description="Start date ISO string"),
    date_to: Optional[datetime] = Query(None, description="End date ISO string"),
    current_coach: User = Depends(require_coach_or_admin),
    db: Session = Depends(get_db),
) -> DashboardOverviewResponse:
    """
    Returns aggregate summary KPI cards, progress breakdown, sport breakdown,
    recent activity, and score trends scoped strictly to the coach's assigned athletes.
    """
    return CoachDashboardService.get_dashboard_overview(
        coach=current_coach,
        db=db,
        days=days,
        date_from=date_from,
        date_to=date_to,
    )


# =========================================================================
# 2. Assigned Athletes
# =========================================================================

@router.get(
    "/athletes",
    response_model=PaginatedAthletesResponse,
    summary="List Athletes Assigned to Coach",
)
def list_assigned_athletes(
    search: Optional[str] = Query(None, description="Search by athlete name or UID"),
    sport: Optional[str] = Query(None, description="Filter by primary sport"),
    status: Optional[str] = Query(None, description="Filter by attention status"),
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
    current_coach: User = Depends(require_coach_or_admin),
    db: Session = Depends(get_db),
) -> PaginatedAthletesResponse:
    """
    Returns paginated list of athletes assigned to the authenticated coach.
    Supports real-time search, sport filtering, and attention status filters.
    """
    return CoachDashboardService.list_assigned_athletes(
        coach=current_coach,
        db=db,
        search=search,
        sport=sport,
        status_filter=status,
        offset=offset,
        limit=limit,
    )


@router.get(
    "/athletes/roster.pdf",
    summary="Download Assigned Athletes Roster as PDF",
)
def download_coach_roster_pdf(
    current_coach: User = Depends(require_coach_or_admin),
    db: Session = Depends(get_db),
):
    pdf_bytes, filename = build_coach_roster_pdf(db=db, coach=current_coach)
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={
            "Content-Disposition": f'attachment; filename="{filename}"',
            "X-Content-Type-Options": "nosniff",
        },
    )


@router.get(
    "/athletes/{athlete_id}/report.pdf",
    summary="Download Individual Athlete Performance Dossier as PDF",
)
def download_athlete_dossier_pdf(
    athlete_id: str,
    current_coach: User = Depends(require_coach_or_admin),
    db: Session = Depends(get_db),
):
    pdf_bytes, filename = build_athlete_dossier_pdf(db=db, coach=current_coach, athlete_id=athlete_id)
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={
            "Content-Disposition": f'attachment; filename="{filename}"',
            "X-Content-Type-Options": "nosniff",
        },
    )


@router.get(
    "/athletes/{athlete_id}",
    response_model=AthleteProfileResponse,
    summary="Get Authorized Athlete Profile",
)
def get_athlete_profile(
    athlete_id: str,
    current_coach: User = Depends(require_coach_or_admin),
    db: Session = Depends(get_db),
) -> AthleteProfileResponse:
    """
    Returns full profile, assigned coach information, and latest test summary
    for an athlete supervised by the authenticated coach.
    """
    return CoachDashboardService.get_athlete_profile(
        coach=current_coach,
        athlete_id=athlete_id,
        db=db,
    )


# =========================================================================
# 3. Athlete Performance
# =========================================================================

@router.get(
    "/athletes/{athlete_id}/performance",
    response_model=AthletePerformanceResponse,
    summary="Get Athlete Performance Trends & Radar Breakdown",
)
def get_athlete_performance(
    athlete_id: str,
    date_from: Optional[datetime] = Query(None, description="Start date ISO string"),
    date_to: Optional[datetime] = Query(None, description="End date ISO string"),
    test_id: Optional[str] = Query(None, description="Filter by assessment test ID"),
    current_coach: User = Depends(require_coach_or_admin),
    db: Session = Depends(get_db),
) -> AthletePerformanceResponse:
    """
    Returns historical score progression over time, 6-axis biomechanical radar traits,
    validated strengths, improvement directives, and SAI elite benchmark comparisons.
    """
    return CoachDashboardService.get_athlete_performance(
        coach=current_coach,
        athlete_id=athlete_id,
        db=db,
        date_from=date_from,
        date_to=date_to,
        test_id=test_id,
    )


# =========================================================================
# 4. Assessment History & Detail
# =========================================================================

@router.get(
    "/athletes/{athlete_id}/assessments",
    response_model=List[AssessmentDetailResponse],
    summary="List Athlete Completed Assessment Sessions",
)
def list_athlete_assessments(
    athlete_id: str,
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
    current_coach: User = Depends(require_coach_or_admin),
    db: Session = Depends(get_db),
) -> List[AssessmentDetailResponse]:
    """
    Returns historical assessment trials, scores, metrics, verification status,
    and video playback availability for the authorized athlete.
    """
    return CoachDashboardService.list_athlete_assessments(
        coach=current_coach,
        athlete_id=athlete_id,
        db=db,
        offset=offset,
        limit=limit,
    )


@router.get(
    "/assessments",
    response_model=List[AssessmentDetailResponse],
    summary="List Completed Assessment Sessions for All Assigned Athletes",
)
def list_all_assessments(
    sport: Optional[str] = Query(None, description="Filter by athlete sport"),
    test_id: Optional[str] = Query(None, description="Filter by test ID"),
    search: Optional[str] = Query(None, description="Search by athlete name or test"),
    offset: int = Query(0, ge=0),
    limit: int = Query(100, ge=1, le=200),
    current_coach: User = Depends(require_coach_or_admin),
    db: Session = Depends(get_db),
) -> List[AssessmentDetailResponse]:
    """
    Returns historical assessment trials, scores, metrics, and video playback availability
    for all athletes supervised by the authenticated coach.
    """
    return CoachDashboardService.list_all_assessments(
        coach=current_coach,
        db=db,
        sport=sport,
        test_id=test_id,
        search=search,
        offset=offset,
        limit=limit,
    )


@router.get(
    "/assessments/catalog",
    response_model=List[TestDefinitionResponse],
    summary="List Supported Assessment Definitions Catalog",
)
def list_assessments_catalog(
    category: Optional[str] = Query(None, description="Filter by physical category"),
    current_coach: User = Depends(require_coach_or_admin),
    db: Session = Depends(get_db),
) -> List[TestDefinitionResponse]:
    """
    Returns standardized assessment definitions, protocols, and measurement units.
    """
    return CoachDashboardService.list_assessments_catalog(db=db, category=category)


@router.get(
    "/assessments/{assessment_id}",
    response_model=AssessmentDetailResponse,
    summary="Get Single Assessment Session Detail",
)
def get_assessment_detail(
    assessment_id: str,
    current_coach: User = Depends(require_coach_or_admin),
    db: Session = Depends(get_db),
) -> AssessmentDetailResponse:
    """
    Retrieves full details of a single assessment session including measurements,
    computer vision metrics, verification state, and authorized video playback URL.
    """
    return CoachDashboardService.get_assessment_detail(
        coach=current_coach,
        assessment_id=assessment_id,
        db=db,
    )


# =========================================================================
# 5. Sports and Assessment Directories
# =========================================================================

@router.get(
    "/sports",
    response_model=List[SportCatalogItem],
    summary="List Supported Sports Catalog",
)
def list_sports(
    category: Optional[str] = Query(None, description="Filter by sport category"),
    current_coach: User = Depends(require_coach_or_admin),
) -> List[SportCatalogItem]:
    """
    Returns the authoritative catalog of sports supported by the Saadhaka Sports AI system.
    """
    return CoachDashboardService.list_sports(category=category)


@router.get(
    "/benchmarks",
    response_model=List[BenchmarkItem],
    summary="List Official SAI Talent Identification Benchmarks",
)
def list_benchmarks(
    sport: Optional[str] = Query(None, description="Filter by sport"),
    test_id: Optional[str] = Query(None, description="Filter by test definition ID"),
    current_coach: User = Depends(require_coach_or_admin),
    db: Session = Depends(get_db),
) -> List[BenchmarkItem]:
    """
    Returns official SAI National Elite, Good, and Average benchmark thresholds.
    """
    return CoachDashboardService.list_benchmarks(db=db, sport=sport, test_id=test_id)


# =========================================================================
# 6. Sports Recommendations
# =========================================================================

@router.get(
    "/athletes/{athlete_id}/recommendations",
    response_model=List[AthleteRecommendationDetailResponse],
    summary="List AI Sports Recommendations for Athlete",
)
def list_athlete_recommendations(
    athlete_id: str,
    current_coach: User = Depends(require_coach_or_admin),
    db: Session = Depends(get_db),
) -> List[AthleteRecommendationDetailResponse]:
    """
    Returns AI-generated sports suitability recommendations, readiness score,
    supporting assessment evidence, strengths, and areas for improvement.
    """
    return CoachDashboardService.list_athlete_recommendations(
        coach=current_coach,
        athlete_id=athlete_id,
        db=db,
    )


@router.get(
    "/recommendations",
    response_model=List[AthleteRecommendationDetailResponse],
    summary="List AI Sports Recommendations for All Assigned Athletes",
)
def list_all_recommendations(
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
    current_coach: User = Depends(require_coach_or_admin),
    db: Session = Depends(get_db),
) -> List[AthleteRecommendationDetailResponse]:
    """
    Returns AI-generated sports recommendations for all athletes supervised by the coach.
    """
    return CoachDashboardService.list_all_recommendations(
        coach=current_coach,
        db=db,
        offset=offset,
        limit=limit,
    )


@router.get(
    "/recommendations/{recommendation_id}",
    response_model=AthleteRecommendationDetailResponse,
    summary="Get Single Recommendation Detail",
)
def get_recommendation_detail(
    recommendation_id: str,
    current_coach: User = Depends(require_coach_or_admin),
    db: Session = Depends(get_db),
) -> AthleteRecommendationDetailResponse:
    """
    Retrieves full details of an AI recommendation record.
    """
    return CoachDashboardService.get_recommendation_detail(
        coach=current_coach,
        recommendation_id=recommendation_id,
        db=db,
    )


# =========================================================================
# 7. Assessment Videos
# =========================================================================

@router.get(
    "/athletes/{athlete_id}/videos",
    response_model=List[VideoMetadataItem],
    summary="List Available Assessment Trial Recordings for Athlete",
)
def list_athlete_videos(
    athlete_id: str,
    current_coach: User = Depends(require_coach_or_admin),
    db: Session = Depends(get_db),
) -> List[VideoMetadataItem]:
    """
    Returns video metadata and authorized streaming endpoints for available recordings.
    """
    return CoachDashboardService.list_athlete_videos(
        coach=current_coach,
        athlete_id=athlete_id,
        db=db,
    )


# =========================================================================
# 8. Coach Feedback
# =========================================================================

@router.get(
    "/athletes/{athlete_id}/feedback",
    response_model=List[CoachFeedbackResponse],
    summary="List Feedback & Coaching Reviews for Athlete",
)
def list_athlete_feedback(
    athlete_id: str,
    current_coach: User = Depends(require_coach_or_admin),
    db: Session = Depends(get_db),
) -> List[CoachFeedbackResponse]:
    """
    Lists past coaching evaluations and directives saved for the athlete.
    """
    return CoachDashboardService.list_athlete_feedback(
        coach=current_coach,
        athlete_id=athlete_id,
        db=db,
    )


@router.post(
    "/athletes/{athlete_id}/feedback",
    response_model=CoachFeedbackResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create Coaching Feedback for Athlete",
)
def create_athlete_feedback(
    athlete_id: str,
    payload: CoachFeedbackCreatePayload,
    current_coach: User = Depends(require_coach_or_admin),
    db: Session = Depends(get_db),
) -> CoachFeedbackResponse:
    """
    Creates and links official coaching feedback, observations, and training directives
    to the authorized athlete.
    """
    return CoachDashboardService.create_athlete_feedback(
        coach=current_coach,
        athlete_id=athlete_id,
        payload=payload,
        db=db,
    )


@router.get(
    "/feedback",
    response_model=List[CoachFeedbackResponse],
    summary="List Feedback & Coaching Reviews for All Assigned Athletes",
)
def list_all_feedback(
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
    current_coach: User = Depends(require_coach_or_admin),
    db: Session = Depends(get_db),
) -> List[CoachFeedbackResponse]:
    """
    Returns coaching evaluations and directives saved for all supervised athletes.
    """
    return CoachDashboardService.list_all_feedback(
        coach=current_coach,
        db=db,
        offset=offset,
        limit=limit,
    )


@router.patch(
    "/feedback/{feedback_id}",
    response_model=CoachFeedbackResponse,
    summary="Update Coaching Feedback Record",
)
def update_feedback(
    feedback_id: str,
    payload: CoachFeedbackUpdatePayload,
    current_coach: User = Depends(require_coach_or_admin),
    db: Session = Depends(get_db),
) -> CoachFeedbackResponse:
    """
    Updates an existing feedback record. Enforces that only the authoring coach
    or an administrator can modify the record.
    """
    return CoachDashboardService.update_feedback(
        coach=current_coach,
        feedback_id=feedback_id,
        payload=payload,
        db=db,
    )


# =========================================================================
# 9. Coach Profile
# =========================================================================

@router.get(
    "/profile",
    response_model=CoachProfileResponse,
    summary="Get Authenticated Coach Profile",
)
def get_coach_profile(
    current_coach: User = Depends(require_coach_or_admin),
    db: Session = Depends(get_db),
) -> CoachProfileResponse:
    """
    Returns profile information, accreditations, and assigned athlete count for the coach.
    """
    return CoachDashboardService.get_coach_profile(coach=current_coach, db=db)


@router.patch(
    "/profile",
    response_model=CoachProfileResponse,
    summary="Update Coach Profile Details",
)
def update_coach_profile(
    payload: CoachProfileUpdatePayload,
    current_coach: User = Depends(require_coach_or_admin),
    db: Session = Depends(get_db),
) -> CoachProfileResponse:
    """
    Allows the coach to update permitted profile fields (e.g. full name, primary sport).
    """
    return CoachDashboardService.update_coach_profile(
        coach=current_coach,
        payload=payload,
        db=db,
    )
