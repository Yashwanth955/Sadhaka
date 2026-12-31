from datetime import datetime
from typing import Any, Dict, List, Optional
from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response, status
from sqlalchemy.orm import Session

from src.auth.audit import get_client_ip, log_security_event
from src.auth.dependencies import require_admin
from src.database import get_db
from src.models.security import SecurityAuditLog
from src.models.user import User
from src.schemas.admin_dashboard import (
    AdminAssessmentVerificationPayload,
    AdminCatalogStatusPayload,
    AdminCatalogTestPayload,
    AdminCatalogTestUpdatePayload,
    AdminCreateAthletePayload,
    AdminCreateCoachPayload,
    AdminNotificationItem,
    AdminOverviewResponse,
    AdminSportPayload,
    AdminSportUpdatePayload,
    AdminUpdateUserPayload,
    AdminUserDetailResponse,
    AdminUserItem,
    AdminUserManagementItem,
    AdminUserRolePayload,
    AthleteStatusUpdatePayload,
    CoachAssignAthletesPayload,
    CoachStatusUpdatePayload,
    PaginatedAdminAssessmentsResponse,
    PaginatedAdminAthletesResponse,
    PaginatedAdminCoachesResponse,
    PaginatedAdminRecommendationsResponse,
    PaginatedAdminUsersResponse,
    SystemSettingsModel,
    UserStatusPayload,
)
from src.services.admin_dashboard_service import AdminDashboardService
from src.services.pdf_report_service import build_admin_report_pdf

router = APIRouter(tags=["Admin Dashboard Backend"])


# =========================================================================
# 1. Overview
# =========================================================================

@router.get(
    "/overview",
    response_model=AdminOverviewResponse,
    summary="Get Aggregated Platform Admin Overview",
)
def get_admin_overview(
    current_admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> AdminOverviewResponse:
    """
    Returns platform-wide summary KPIs, registration trends, assessment volume,
    sport distribution, and recent activity. Strictly requires admin role.
    """
    return AdminDashboardService.get_overview(db=db)


# =========================================================================
# 2. Athlete Management
# =========================================================================

@router.get(
    "/athletes",
    response_model=PaginatedAdminAthletesResponse,
    summary="List All Registered Athletes for Administration",
)
def list_athletes(
    page: int = Query(1, ge=1),
    limit: int = Query(20, ge=1, le=100),
    search: Optional[str] = Query(None, description="Search by name, ID, or email"),
    sport: Optional[str] = Query(None, description="Filter by primary sport"),
    status: Optional[str] = Query(None, description="Filter by account status"),
    current_admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> PaginatedAdminAthletesResponse:
    """
    Paginated search and filter of all athletes registered across the platform.
    """
    return AdminDashboardService.list_athletes(
        db=db,
        page=page,
        limit=limit,
        search=search,
        sport=sport,
        status_filter=status,
    )


@router.post(
    "/athletes/{athlete_id}/status",
    summary="Update Athlete Account Status",
)
def update_athlete_status(
    athlete_id: str,
    payload: AthleteStatusUpdatePayload,
    request: Request,
    current_admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    """
    Updates athlete account status (Active, Suspended, Under Review).
    Suspending or deactivating automatically invalidates active backend JWT sessions.
    """
    try:
        res = AdminDashboardService.update_athlete_status(
            db=db,
            athlete_id=athlete_id,
            new_status=payload.status,
        )
        log_security_event(
            db, "admin_athlete_status_changed", actor_id=current_admin.id, target_id=athlete_id,
            client_ip=get_client_ip(request), outcome="success",
            details={"previous": res.get("previous_status"), "new": res.get("status")},
        )
        return res
    except LookupError as e:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(e))
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e))


# =========================================================================
# 3. Coach Management
# =========================================================================

@router.get(
    "/coaches",
    response_model=PaginatedAdminCoachesResponse,
    summary="List All Registered Coaches for Administration",
)
def list_coaches(
    page: int = Query(1, ge=1),
    limit: int = Query(20, ge=1, le=100),
    search: Optional[str] = Query(None, description="Search by name, ID, or email"),
    status: Optional[str] = Query(None, description="Filter by account status"),
    current_admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> PaginatedAdminCoachesResponse:
    """
    Paginated list of coaches with contact info, athlete rosters, and status.
    """
    return AdminDashboardService.list_coaches(
        db=db,
        page=page,
        limit=limit,
        search=search,
        status_filter=status,
    )


@router.post(
    "/coaches/{coach_id}/status",
    summary="Update Coach Account Status",
)
def update_coach_status(
    coach_id: str,
    payload: CoachStatusUpdatePayload,
    request: Request,
    current_admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    """
    Updates coach account status (Active, Suspended).
    Suspending or deactivating automatically invalidates active backend JWT sessions.
    """
    try:
        res = AdminDashboardService.update_coach_status(
            db=db,
            coach_id=coach_id,
            new_status=payload.status,
        )
        log_security_event(
            db, "admin_coach_status_changed", actor_id=current_admin.id, target_id=coach_id,
            client_ip=get_client_ip(request), outcome="success",
            details={"previous": res.get("previous_status"), "new": res.get("status")},
        )
        return res
    except LookupError as e:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(e))
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e))


@router.post(
    "/coaches/{coach_id}/assign",
    summary="Assign Athletes to Coach",
)
def assign_athletes(
    coach_id: str,
    payload: CoachAssignAthletesPayload,
    request: Request,
    current_admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    """
    Assigns athlete IDs to a coach.
    """
    try:
        res = AdminDashboardService.assign_athletes_to_coach(
            db=db,
            coach_id=coach_id,
            athlete_ids=payload.athlete_ids,
        )
        log_security_event(
            db, "admin_coach_assignment_updated", actor_id=current_admin.id, target_id=coach_id,
            client_ip=get_client_ip(request), outcome="success",
            details={"assigned_count": len(payload.athlete_ids or [])},
        )
        return res
    except LookupError as e:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(e))
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e))


# =========================================================================
# 4. Assessment Monitoring & Verification
# =========================================================================

@router.get(
    "/assessments",
    response_model=PaginatedAdminAssessmentsResponse,
    summary="Central Assessment Monitoring Table",
)
def list_assessments(
    page: int = Query(1, ge=1),
    limit: int = Query(20, ge=1, le=100),
    search: Optional[str] = Query(None, description="Search athlete, trial ID, or test"),
    test_id: Optional[str] = Query(None, description="Filter by test definition ID"),
    status: Optional[str] = Query(None, description="Filter by verification status"),
    current_admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> PaginatedAdminAssessmentsResponse:
    """
    Lists platform assessment trials with units, reps, and telemetry state.
    """
    return AdminDashboardService.list_assessments(
        db=db,
        page=page,
        limit=limit,
        search=search,
        test_id=test_id,
        status_filter=status,
    )


@router.post(
    "/assessments/{session_id}/verify",
    summary="Admin Verification of Assessment Trial",
)
def verify_assessment(
    session_id: str,
    payload: AdminAssessmentVerificationPayload,
    current_admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    """
    Updates trial verification status and logs an immutable audit trail entry.
    """
    try:
        return AdminDashboardService.verify_assessment(
            db=db,
            session_id=session_id,
            reviewer=current_admin,
            payload=payload,
        )
    except LookupError as e:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(e))
    except PermissionError as e:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(e))
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e))


# =========================================================================
# 5. Sports Recommendations
# =========================================================================

@router.get(
    "/recommendations",
    response_model=PaginatedAdminRecommendationsResponse,
    summary="Platform AI Sports Recommendations",
)
def list_recommendations(
    page: int = Query(1, ge=1),
    limit: int = Query(20, ge=1, le=100),
    search: Optional[str] = Query(None, description="Search athlete or UID"),
    current_admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> PaginatedAdminRecommendationsResponse:
    """
    Lists athlete talent recommendations with readiness score and domain traits.
    """
    return AdminDashboardService.list_recommendations(
        db=db,
        page=page,
        limit=limit,
        search=search,
    )


# =========================================================================
# 6. Categories & Sports Catalog
# =========================================================================

@router.get(
    "/categories",
    summary="List Supported Sports Categories and SAI Batteries",
)
def get_categories(
    current_admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    """
    Returns supported sports categories and mapped physical test batteries.
    """
    return AdminDashboardService.get_sports_categories(db=db)


# =========================================================================
# 7. Notifications & Audit Logs
# =========================================================================

@router.get(
    "/notifications",
    response_model=List[AdminNotificationItem],
    summary="Platform Operational Notifications and Live Audit Feed",
)
def get_notifications(
    current_admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> List[AdminNotificationItem]:
    """
    Returns platform alerts, verification logs, and synchronization warnings.
    """
    return AdminDashboardService.get_notifications(db=db)


# =========================================================================
# 8. User Management (Athletes, Coaches, Admins)
# =========================================================================

@router.get(
    "/users",
    response_model=PaginatedAdminUsersResponse,
    summary="List Platform Users with Filtering and Pagination",
)
def list_users(
    page: int = Query(1, ge=1),
    limit: int = Query(20, ge=1, le=100),
    search: Optional[str] = Query(None, description="Search by name, ID, or email"),
    role: Optional[str] = Query(None, description="Filter by role: all, athlete, coach, admin"),
    status: Optional[str] = Query(None, description="Filter by status: all, active, inactive, suspended"),
    sport: Optional[str] = Query(None, description="Filter by sport/specialization"),
    current_admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> PaginatedAdminUsersResponse:
    """
    Returns paginated platform users across all roles with linked metadata.
    """
    return AdminDashboardService.list_all_users(
        db=db,
        page=page,
        limit=limit,
        search=search,
        role=role,
        status_filter=status,
        sport=sport,
    )


@router.get(
    "/users/admins",
    response_model=List[AdminUserItem],
    summary="List Platform Administrators and Granted Roles",
)
def list_admin_users(
    current_admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> List[AdminUserItem]:
    """
    Returns active administrators and their role assignments.
    """
    return AdminDashboardService.list_admin_users(db=db)


@router.get(
    "/users/{user_id}",
    response_model=AdminUserDetailResponse,
    summary="Get Detailed User Information and Linked Records",
)
def get_user_detail(
    user_id: str,
    current_admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> AdminUserDetailResponse:
    """
    Returns full profile, linked assessments, assigned coach/athletes, and recommendations.
    """
    try:
        return AdminDashboardService.get_user_detail(db=db, user_id=user_id)
    except LookupError as e:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(e))


@router.post(
    "/coaches",
    response_model=AdminUserManagementItem,
    status_code=status.HTTP_201_CREATED,
    summary="Admin Option to Create a Coach Account",
)
def create_coach(
    payload: AdminCreateCoachPayload,
    current_admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> AdminUserManagementItem:
    """
    Creates a new Coach account with validated credentials and assignments.
    """
    try:
        return AdminDashboardService.create_coach(db=db, payload=payload)
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e))


@router.post(
    "/athletes",
    response_model=AdminUserManagementItem,
    status_code=status.HTTP_201_CREATED,
    summary="Admin Option to Create an Athlete Account",
)
def create_athlete(
    payload: AdminCreateAthletePayload,
    current_admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> AdminUserManagementItem:
    """
    Creates a new Athlete account with validated demographics, coach assignment, and credentials.
    """
    try:
        return AdminDashboardService.create_athlete(db=db, payload=payload)
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e))


@router.put(
    "/users/{user_id}",
    response_model=AdminUserManagementItem,
    summary="Edit Permitted User Profile Information",
)
def update_user(
    user_id: str,
    payload: AdminUpdateUserPayload,
    current_admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> AdminUserManagementItem:
    """
    Updates permitted user profile fields, assignments, and account status.
    """
    try:
        return AdminDashboardService.update_user(db=db, user_id=user_id, payload=payload)
    except LookupError as e:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(e))
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e))


@router.post(
    "/users/{user_id}/status",
    summary="Activate or Deactivate User Account",
)
def update_user_status(
    user_id: str,
    payload: UserStatusPayload,
    request: Request,
    current_admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    """
    Activates, deactivates, or suspends an account.
    """
    try:
        res = AdminDashboardService.update_user_status(
            db=db,
            user_id=user_id,
            new_status=payload.status,
        )
        log_security_event(
            db, "admin_user_status_changed", actor_id=current_admin.id, target_id=user_id,
            client_ip=get_client_ip(request), outcome="success",
            details={"previous": res.get("previous_status"), "new": res.get("status")},
        )
        return res
    except LookupError as e:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(e))
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e))



# =========================================================================
# 9. System Settings
# =========================================================================

@router.get(
    "/settings",
    response_model=SystemSettingsModel,
    summary="Get System Configuration Settings",
)
def get_settings(
    current_admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> SystemSettingsModel:
    """
    Returns current platform settings persisted in the database.
    """
    return AdminDashboardService.get_settings(db)


@router.put(
    "/settings",
    response_model=SystemSettingsModel,
    summary="Update System Configuration Settings",
)
def update_settings(
    payload: SystemSettingsModel,
    current_admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> SystemSettingsModel:
    """
    Updates and persists platform configuration settings in the database.
    """
    return AdminDashboardService.update_settings(db, payload)


# =========================================================================
# 10. Reports & Data Export
# =========================================================================

@router.get(
    "/reports/export",
    summary="Export Platform Reports as CSV",
)
def export_report_csv(
    report_type: str = Query("registrations", pattern="^(registrations|assessments|recommendations)$"),
    current_admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    """
    Generates and downloads a CSV export file of official platform data.
    """
    csv_content = AdminDashboardService.generate_report_csv(db=db, report_type=report_type)
    filename = f"sadhaka_{report_type}_export_{datetime.now().strftime('%Y%m%d')}.csv"
    return Response(
        content=csv_content,
        media_type="text/csv; charset=utf-8",
        headers={
            "Content-Disposition": f"attachment; filename={filename}",
            "X-Content-Type-Options": "nosniff",
        },
    )


@router.get(
    "/reports/export.pdf",
    summary="Export Platform Reports as PDF",
)
def export_report_pdf(
    report_type: str = Query("registrations", pattern="^(registrations|assessments|recommendations)$"),
    current_admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    """
    Generates and downloads a formatted PDF report of official platform data.
    """
    pdf_bytes, filename = build_admin_report_pdf(db=db, report_type=report_type)
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={
            "Content-Disposition": f'attachment; filename="{filename}"',
            "X-Content-Type-Options": "nosniff",
        },
    )


# =========================================================================
# 11. Assessment Catalog, Benchmarks & RBAC Role Management
# =========================================================================

@router.get(
    "/assessments/catalog",
    summary="List All Assessment Definitions (Active & Inactive)",
)
def list_catalog_tests(
    include_inactive: bool = Query(True),
    current_admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    return AdminDashboardService.list_catalog_tests(db=db, include_inactive=include_inactive)


@router.post(
    "/assessments/catalog",
    status_code=status.HTTP_201_CREATED,
    summary="Create Assessment Definition with Optional Validated Benchmarks",
)
def create_catalog_test(
    payload: AdminCatalogTestPayload,
    current_admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    try:
        return AdminDashboardService.create_catalog_test(db=db, payload=payload)
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e))


@router.put(
    "/assessments/catalog/{test_id}",
    summary="Update Assessment Definition and/or Benchmark Rules",
)
def update_catalog_test(
    test_id: str,
    payload: AdminCatalogTestUpdatePayload,
    current_admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    try:
        return AdminDashboardService.update_catalog_test(db=db, test_id=test_id, payload=payload)
    except LookupError as e:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(e))
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e))


@router.patch(
    "/assessments/catalog/{test_id}/status",
    summary="Activate or Deactivate Assessment Definition (Soft Toggle)",
)
def toggle_catalog_test_status(
    test_id: str,
    payload: AdminCatalogStatusPayload,
    current_admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    try:
        return AdminDashboardService.toggle_catalog_test_status(
            db=db, test_id=test_id, is_active=payload.is_active
        )
    except LookupError as e:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(e))


@router.patch(
    "/users/{user_id}/role",
    summary="Update User Role (Admin-Only RBAC; Self-Demotion Blocked)",
)
def update_user_role(
    user_id: str,
    payload: AdminUserRolePayload,
    request: Request,
    current_admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    try:
        res = AdminDashboardService.update_user_role(
            db=db, actor=current_admin, user_id=user_id, new_role=payload.role
        )
        log_security_event(
            db, "admin_user_role_changed", actor_id=current_admin.id, target_id=user_id,
            client_ip=get_client_ip(request), outcome="success",
            details={"previous": res.get("previous_role"), "new": res.get("role")},
        )
        return res
    except LookupError as e:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(e))
    except PermissionError as e:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(e))
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e))


@router.get(
    "/security/audit-logs",
    summary="List Recent Security Audit Logs (Admin-Only)",
)
def list_security_audit_logs(
    limit: int = Query(50, ge=1, le=200),
    event_type: Optional[str] = Query(None),
    current_admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    q = db.query(SecurityAuditLog)
    if event_type:
        q = q.filter(SecurityAuditLog.event_type == event_type.strip())
    rows = q.order_by(SecurityAuditLog.created_at.desc()).limit(limit).all()
    return {
        "total": len(rows),
        "items": [
            {
                "id": r.id,
                "event_type": r.event_type,
                "actor_id": r.actor_id,
                "target_id": r.target_id,
                "client_ip": r.client_ip,
                "outcome": r.outcome,
                "details": r.details,
                "created_at": r.created_at.isoformat() if r.created_at else None,
            }
            for r in rows
        ],
    }


# =========================================================================
# 12. Sports Registry CRUD (Soft Toggle, DB-Persisted)
# =========================================================================

@router.get("/sports", summary="List All Sports Disciplines")
def list_sports(
    include_inactive: bool = Query(True),
    current_admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    return AdminDashboardService.list_sports(db=db, include_inactive=include_inactive)


@router.post("/sports", status_code=status.HTTP_201_CREATED, summary="Create Sport Discipline")
def create_sport(
    payload: AdminSportPayload,
    current_admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    try:
        return AdminDashboardService.create_sport(db=db, payload=payload)
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e))


@router.put("/sports/{sport_id}", summary="Update Sport Discipline")
def update_sport(
    sport_id: str,
    payload: AdminSportUpdatePayload,
    current_admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    try:
        return AdminDashboardService.update_sport(db=db, sport_id=sport_id, payload=payload)
    except LookupError as e:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(e))


@router.patch("/sports/{sport_id}/status", summary="Activate or Deactivate Sport Discipline")
def toggle_sport_status(
    sport_id: str,
    payload: AdminCatalogStatusPayload,
    current_admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    try:
        return AdminDashboardService.toggle_sport_status(db=db, sport_id=sport_id, is_active=payload.is_active)
    except LookupError as e:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(e))


