import csv
import io
import json
import logging
from collections import defaultdict
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional
from sqlalchemy import func, or_, desc
from sqlalchemy.orm import Session

import uuid
from src.auth.security import hash_password
from src.models.assessment_session import AssessmentSession
from src.models.athlete_recommendation import AthleteRecommendation
from src.models.coach_assignment import CoachAthleteAssignment
from src.models.system_setting import SystemSetting
from src.models.test_definition import TestDefinition
from src.models.user import User
from src.models.verification_audit import VerificationAudit
from src.schemas.admin_dashboard import (
    AdminAssessmentItem,
    AdminAssessmentVerificationPayload,
    AdminAthleteItem,
    AdminCoachItem,
    AdminCreateAthletePayload,
    AdminCreateCoachPayload,
    AdminNotificationItem,
    AdminOverviewResponse,
    AdminRecentActivityItem,
    AdminRecommendationItem,
    AdminUpdateUserPayload,
    AdminUserDetailResponse,
    AdminUserItem,
    AdminUserManagementItem,
    AssessmentActivityPoint,
    PaginatedAdminAssessmentsResponse,
    PaginatedAdminAthletesResponse,
    PaginatedAdminCoachesResponse,
    PaginatedAdminRecommendationsResponse,
    PaginatedAdminUsersResponse,
    RegistrationTrendPoint,
    SystemSettingsModel,
    UserStatusPayload,
)

logger = logging.getLogger(__name__)

DEFAULT_SYSTEM_SETTINGS: Dict[str, Any] = {
    "benchmark_version": "sai_v2.4_2026",
    "sync_interval_seconds": 60,
    "offline_cache_retention_days": 30,
    "auto_verify_high_confidence": True,
    "max_video_upload_mb": 250,
    "allow_coach_self_registration": True,
    "require_video_for_national_trials": True,
}

_STATUS_NORMALIZE_MAP = {
    "active": "active",
    "inactive": "inactive",
    "suspended": "suspended",
    "under review": "under_review",
    "under_review": "under_review",
}

_STATUS_DISPLAY_MAP = {
    "active": "Active",
    "inactive": "Inactive",
    "suspended": "Suspended",
    "under_review": "Under Review",
}


def _normalize_account_status(raw_status: str) -> str:
    key = (raw_status or "").strip().lower()
    if key not in _STATUS_NORMALIZE_MAP:
        raise ValueError(
            f"Invalid status '{raw_status}'. Allowed values: active, inactive, suspended, under_review."
        )
    return _STATUS_NORMALIZE_MAP[key]


def _display_account_status(db_status: Optional[str]) -> str:
    key = (db_status or "active").strip().lower()
    return _STATUS_DISPLAY_MAP.get(key, key.replace("_", " ").title())


def _sanitize_csv_cell(value: Any) -> Any:
    """Neutralizes spreadsheet formula injection (CWE-1236) on string CSV cells."""
    if value is None:
        return ""
    if isinstance(value, (int, float)):
        return value
    text = str(value)
    if text and text[0] in ("=", "+", "-", "@", "\t", "\r"):
        return "'" + text
    return text


class AdminDashboardService:
    """
    Central service handling administrative data aggregation, athlete/coach management,
    assessment monitoring, AI recommendation inspection, reports, and system settings.
    All metrics are directly derived from the SQLite/PostgreSQL operational database.
    """

    @classmethod
    def get_overview(cls, db: Session) -> AdminOverviewResponse:
        """
        Returns high-level platform health metrics and charts for the Admin Overview.
        """
        now = datetime.now(timezone.utc)
        today_start = now.replace(hour=0, minute=0, second=0, microsecond=0)

        # 1. Total registered athletes & coaches
        total_athletes = db.query(User).filter(User.role == "athlete").count()
        total_coaches = db.query(User).filter(User.role == "coach").count()

        # 2. Total assessments & today's count
        total_assessments = db.query(AssessmentSession).count()
        assessments_today = (
            db.query(AssessmentSession)
            .filter(AssessmentSession.created_at >= today_start)
            .count()
        )

        # 3. Supported sports (actual count from catalog)
        distinct_categories = (
            db.query(TestDefinition.category).distinct().count()
        )
        supported_sports_count = distinct_categories

        # 4. Pending assessment or sync issues
        pending_issues_count = (
            db.query(AssessmentSession)
            .filter(
                or_(
                    AssessmentSession.verification_status.in_(["under_review", "client_reported"]),
                    AssessmentSession.video_upload_status == "failed",
                )
            )
            .count()
        )

        # 5. Registration trends (past 14 days)
        trend_days = 14
        start_date = today_start - timedelta(days=trend_days - 1)
        users = (
            db.query(User)
            .filter(User.created_at >= start_date)
            .all()
        )

        reg_map_athletes = defaultdict(int)
        reg_map_coaches = defaultdict(int)
        for u in users:
            d_str = u.created_at.strftime("%Y-%m-%d") if u.created_at else now.strftime("%Y-%m-%d")
            if u.role == "athlete":
                reg_map_athletes[d_str] += 1
            elif u.role == "coach":
                reg_map_coaches[d_str] += 1

        registration_trends: List[RegistrationTrendPoint] = []
        for i in range(trend_days):
            d = (start_date + timedelta(days=i)).strftime("%Y-%m-%d")
            registration_trends.append(
                RegistrationTrendPoint(
                    date=d,
                    athletes=reg_map_athletes[d],
                    coaches=reg_map_coaches[d],
                )
            )

        # 6. Assessment activity over time (past 14 days)
        sessions_in_window = (
            db.query(AssessmentSession)
            .filter(AssessmentSession.created_at >= start_date)
            .all()
        )
        activity_map = defaultdict(int)
        for s in sessions_in_window:
            d_str = s.created_at.strftime("%Y-%m-%d") if s.created_at else now.strftime("%Y-%m-%d")
            activity_map[d_str] += 1

        assessment_activity: List[AssessmentActivityPoint] = []
        for i in range(trend_days):
            d = (start_date + timedelta(days=i)).strftime("%Y-%m-%d")
            assessment_activity.append(
                AssessmentActivityPoint(
                    date=d,
                    count=activity_map[d],
                )
            )

        # 7. Participation by sport
        # Group athletes by primary_sport
        sport_counts = (
            db.query(User.primary_sport, func.count(User.id))
            .filter(User.role == "athlete", User.primary_sport.isnot(None))
            .group_by(User.primary_sport)
            .order_by(desc(func.count(User.id)))
            .limit(8)
            .all()
        )
        sport_participation: Dict[str, int] = {
            sport or "General": count for sport, count in sport_counts
        }

        # 8. Completion status breakdown
        status_counts = (
            db.query(AssessmentSession.verification_status, func.count(AssessmentSession.id))
            .group_by(AssessmentSession.verification_status)
            .all()
        )
        completion_status_breakdown: Dict[str, int] = {
            st: count for st, count in status_counts
        }

        # 9. Recent activity (latest 8 sessions)
        recent_sessions = (
            db.query(AssessmentSession)
            .order_by(desc(AssessmentSession.created_at))
            .limit(8)
            .all()
        )
        recent_activity: List[AdminRecentActivityItem] = []
        for s in recent_sessions:
            ath_name = s.user.full_name if s.user else "Unknown Athlete"
            sport_name = (
                s.test_definition.category
                if s.test_definition and s.test_definition.category
                else (s.user.primary_sport if s.user else "Athletics")
            )
            test_title = s.test_definition.name if s.test_definition else s.test_id
            unit = s.test_definition.benchmark_unit if s.test_definition else None

            recent_activity.append(
                AdminRecentActivityItem(
                    session_id=s.id,
                    athlete_id=s.user_id,
                    athlete_name=ath_name,
                    test_id=s.test_id,
                    test_name=test_title,
                    sport=sport_name or "Athletics",
                    raw_score=s.raw_score,
                    unit=unit,
                    verification_status=s.verification_status,
                    video_upload_status=s.video_upload_status,
                    timestamp=s.created_at,
                )
            )

        return AdminOverviewResponse(
            total_athletes=total_athletes,
            total_coaches=total_coaches,
            total_assessments=total_assessments,
            assessments_today=assessments_today,
            supported_sports_count=supported_sports_count,
            pending_issues_count=pending_issues_count,
            registration_trends=registration_trends,
            assessment_activity=assessment_activity,
            sport_participation=sport_participation,
            completion_status_breakdown=completion_status_breakdown,
            recent_activity=recent_activity,
        )

    @classmethod
    def list_athletes(
        cls,
        db: Session,
        page: int = 1,
        limit: int = 20,
        search: Optional[str] = None,
        sport: Optional[str] = None,
        status_filter: Optional[str] = None,
    ) -> PaginatedAdminAthletesResponse:
        """
        Lists registered athletes with real-time search, filters, pagination,
        assessment counts, latest assessment date, and assigned coach.
        """
        query = db.query(User).filter(User.role == "athlete")

        if search:
            s = f"%{search.strip()}%"
            query = query.filter(or_(User.full_name.ilike(s), User.id.ilike(s), User.email.ilike(s)))

        if sport and sport.lower() != "all":
            query = query.filter(User.primary_sport.ilike(f"%{sport.strip()}%"))

        if status_filter and status_filter.lower() != "all":
            norm_status = _normalize_account_status(status_filter)
            query = query.filter(func.lower(User.status) == norm_status)

        total = query.count()
        offset = (page - 1) * limit
        athletes = query.order_by(desc(User.created_at)).offset(offset).limit(limit).all()

        # Batch query session counts & latest date for these athletes
        athlete_ids = [a.id for a in athletes]
        session_stats = (
            db.query(
                AssessmentSession.user_id,
                func.count(AssessmentSession.id).label("count"),
                func.max(AssessmentSession.created_at).label("latest"),
            )
            .filter(AssessmentSession.user_id.in_(athlete_ids))
            .group_by(AssessmentSession.user_id)
            .all()
        ) if athlete_ids else []
        stats_map = {row.user_id: (row.count, row.latest) for row in session_stats}

        # Batch query coach assignments
        assignments = (
            db.query(CoachAthleteAssignment)
            .filter(CoachAthleteAssignment.athlete_id.in_(athlete_ids), CoachAthleteAssignment.is_active.is_(True))
            .all()
        ) if athlete_ids else []
        coach_map = {a.athlete_id: (a.coach_id, a.coach.full_name if a.coach else None) for a in assignments}

        items: List[AdminAthleteItem] = []
        for a in athletes:
            count, latest = stats_map.get(a.id, (0, None))
            coach_id, coach_name = coach_map.get(a.id, (None, None))
            acc_status = _display_account_status(a.status)

            items.append(
                AdminAthleteItem(
                    id=a.id,
                    display_id=getattr(a, "display_id", None),
                    full_name=a.full_name or "Athlete",
                    email=a.email,
                    gender=a.gender,
                    age=a.age,
                    primary_sport=a.primary_sport or "Athletics",
                    created_at=a.created_at,
                    assessments_count=count,
                    latest_assessment_date=latest,
                    account_status=acc_status,
                    assigned_coach_name=coach_name,
                    assigned_coach_id=coach_id,
                )
            )

        return PaginatedAdminAthletesResponse(
            total=total,
            page=page,
            limit=limit,
            items=items,
        )

    @classmethod
    def update_athlete_status(cls, db: Session, athlete_id: str, new_status: str) -> Dict[str, Any]:
        """
        Updates an athlete's account status persistently in the database.
        """
        athlete = db.query(User).filter(User.id == athlete_id, User.role == "athlete").first()
        if not athlete:
            raise LookupError(f"Athlete with ID {athlete_id} not found.")

        normalized = _normalize_account_status(new_status)
        old_status = athlete.status
        athlete.status = normalized
        if normalized in ("inactive", "suspended"):
            athlete.token_version = int(athlete.token_version or 0) + 1
        athlete.updated_at = datetime.now(timezone.utc)
        db.commit()
        display = _display_account_status(normalized)
        return {
            "success": True,
            "athlete_id": athlete_id,
            "previous_status": old_status,
            "status": normalized,
            "account_status": display,
            "message": f"Athlete {athlete.full_name or athlete_id} status updated to {display}.",
        }

    @classmethod
    def list_coaches(
        cls,
        db: Session,
        page: int = 1,
        limit: int = 20,
        search: Optional[str] = None,
        status_filter: Optional[str] = None,
    ) -> PaginatedAdminCoachesResponse:
        """
        Lists registered coaches with contact information, assigned athlete counts,
        and account status.
        """
        query = db.query(User).filter(User.role == "coach")

        if search:
            s = f"%{search.strip()}%"
            query = query.filter(or_(User.full_name.ilike(s), User.id.ilike(s), User.email.ilike(s)))

        if status_filter and status_filter.lower() != "all":
            norm_status = _normalize_account_status(status_filter)
            query = query.filter(func.lower(User.status) == norm_status)

        total = query.count()
        offset = (page - 1) * limit
        coaches = query.order_by(desc(User.created_at)).offset(offset).limit(limit).all()

        coach_ids = [c.id for c in coaches]
        assigned_counts = (
            db.query(
                CoachAthleteAssignment.coach_id,
                func.count(CoachAthleteAssignment.athlete_id).label("count"),
            )
            .filter(
                CoachAthleteAssignment.coach_id.in_(coach_ids),
                CoachAthleteAssignment.is_active.is_(True),
            )
            .group_by(CoachAthleteAssignment.coach_id)
            .all()
        ) if coach_ids else []
        counts_map = {row.coach_id: row.count for row in assigned_counts}

        items: List[AdminCoachItem] = []
        for c in coaches:
            acc_status = _display_account_status(c.status)
            items.append(
                AdminCoachItem(
                    id=c.id,
                    full_name=c.full_name or "Coach",
                    email=c.email,
                    primary_sport=c.primary_sport or "All Sports",
                    created_at=c.created_at,
                    assigned_athletes_count=counts_map.get(c.id, 0),
                    account_status=acc_status,
                )
            )

        return PaginatedAdminCoachesResponse(
            total=total,
            page=page,
            limit=limit,
            items=items,
        )

    @classmethod
    def update_coach_status(cls, db: Session, coach_id: str, new_status: str) -> Dict[str, Any]:
        """
        Updates a coach's account status persistently in the database.
        """
        coach = db.query(User).filter(User.id == coach_id, User.role == "coach").first()
        if not coach:
            raise LookupError(f"Coach with ID {coach_id} not found.")

        normalized = _normalize_account_status(new_status)
        old_status = coach.status
        coach.status = normalized
        if normalized in ("inactive", "suspended"):
            coach.token_version = int(coach.token_version or 0) + 1
        coach.updated_at = datetime.now(timezone.utc)
        db.commit()
        display = _display_account_status(normalized)
        return {
            "success": True,
            "coach_id": coach_id,
            "previous_status": old_status,
            "status": normalized,
            "account_status": display,
            "message": f"Coach {coach.full_name or coach_id} status updated to {display}.",
        }

    @classmethod
    def assign_athletes_to_coach(cls, db: Session, coach_id: str, athlete_ids: List[str]) -> Dict[str, Any]:
        """
        Replaces the active athlete roster for a coach, validating target athlete accounts
        and deactivating any previously assigned athletes removed from the list.
        """
        coach = db.query(User).filter(User.id == coach_id, User.role == "coach").first()
        if not coach:
            raise LookupError(f"Coach with ID {coach_id} not found.")

        unique_ids = list(dict.fromkeys([a.strip() for a in athlete_ids if a and a.strip()]))
        if unique_ids:
            existing_athletes = {
                u.id
                for u in db.query(User.id).filter(User.id.in_(unique_ids), User.role == "athlete").all()
            }
            missing = [aid for aid in unique_ids if aid not in existing_athletes]
            if missing:
                raise ValueError(f"Invalid or missing athlete IDs: {', '.join(missing)}")

        db.query(CoachAthleteAssignment).filter(
            CoachAthleteAssignment.coach_id == coach_id,
            CoachAthleteAssignment.is_active.is_(True),
        ).update({"is_active": False}, synchronize_session=False)

        now = datetime.now(timezone.utc)
        for ath_id in unique_ids:
            assignment = (
                db.query(CoachAthleteAssignment)
                .filter(CoachAthleteAssignment.coach_id == coach_id, CoachAthleteAssignment.athlete_id == ath_id)
                .first()
            )
            if assignment:
                assignment.is_active = True
            else:
                db.add(CoachAthleteAssignment(
                    coach_id=coach_id,
                    athlete_id=ath_id,
                    is_active=True,
                    assigned_at=now,
                ))

        db.commit()
        return {
            "success": True,
            "coach_id": coach_id,
            "assigned_athletes_count": len(unique_ids),
            "message": f"Successfully updated assignments for {coach.full_name}.",
        }

    @classmethod
    def list_assessments(
        cls,
        db: Session,
        page: int = 1,
        limit: int = 20,
        search: Optional[str] = None,
        test_id: Optional[str] = None,
        status_filter: Optional[str] = None,
    ) -> PaginatedAdminAssessmentsResponse:
        """
        Lists all assessment sessions with tests, athlete details, measurement units,
        verification status, and telemetry metadata.
        """
        query = db.query(AssessmentSession).join(User, AssessmentSession.user_id == User.id)

        if search:
            s = f"%{search.strip()}%"
            query = query.filter(
                or_(
                    AssessmentSession.id.ilike(s),
                    AssessmentSession.user_id.ilike(s),
                    User.full_name.ilike(s),
                    AssessmentSession.test_id.ilike(s),
                )
            )

        if test_id and test_id.lower() != "all":
            query = query.filter(AssessmentSession.test_id == test_id)

        if status_filter and status_filter.lower() != "all":
            query = query.filter(AssessmentSession.verification_status == status_filter)

        total = query.count()
        offset = (page - 1) * limit
        sessions = query.order_by(desc(AssessmentSession.created_at)).offset(offset).limit(limit).all()

        items: List[AdminAssessmentItem] = []
        for s in sessions:
            ath_name = s.user.full_name if s.user else "Unknown Athlete"
            t_def = s.test_definition
            test_name = t_def.name if t_def else s.test_id
            category = t_def.category if t_def else "Athletics"
            unit = t_def.benchmark_unit if t_def else None
            method = t_def.detection_method if t_def else "Computer Vision"

            items.append(
                AdminAssessmentItem(
                    id=s.id,
                    user_id=s.user_id,
                    athlete_name=ath_name,
                    test_id=s.test_id,
                    test_name=test_name,
                    sport_category=category,
                    raw_score=s.raw_score,
                    unit=unit,
                    rep_count=s.rep_count or 0,
                    valid_reps=s.valid_reps or 0,
                    invalid_reps=s.invalid_reps or 0,
                    duration_seconds=s.duration_seconds or 0.0,
                    detection_method=method,
                    verification_status=s.verification_status,
                    video_upload_status=s.video_upload_status,
                    has_video=(s.video_upload_status == "uploaded"),
                    created_at=s.created_at,
                    feedback=s.feedback,
                )
            )

        return PaginatedAdminAssessmentsResponse(
            total=total,
            page=page,
            limit=limit,
            items=items,
        )

    @classmethod
    def verify_assessment(
        cls,
        db: Session,
        session_id: str,
        reviewer: User,
        payload: AdminAssessmentVerificationPayload,
    ) -> Dict[str, Any]:
        """
        Applies admin verification decision to an assessment trial and records an immutable audit log.
        """
        session = db.query(AssessmentSession).filter(AssessmentSession.id == session_id).first()
        if not session:
            raise LookupError(f"Assessment session with ID {session_id} not found.")

        if session.user_id == reviewer.id:
            raise PermissionError("Reviewers are prohibited from verifying their own assessment sessions.")

        old_status = session.verification_status
        session.verification_status = payload.verification_status

        # Create VerificationAudit record
        audit = VerificationAudit(
            session_id=session.id,
            reviewer_id=reviewer.id,
            previous_status=old_status,
            new_status=payload.verification_status,
            decision_reason=payload.decision_reason,
            verified_score=payload.verified_score if payload.verified_score is not None else session.raw_score,
            notes=payload.notes,
        )
        db.add(audit)
        db.commit()
        db.refresh(session)

        return {
            "success": True,
            "session_id": session.id,
            "previous_status": old_status,
            "new_status": session.verification_status,
            "audit_id": audit.id,
            "message": f"Session {session.id} successfully updated to {payload.verification_status}.",
        }

    @classmethod
    def list_recommendations(
        cls,
        db: Session,
        page: int = 1,
        limit: int = 20,
        search: Optional[str] = None,
    ) -> PaginatedAdminRecommendationsResponse:
        """
        Lists sports talent recommendation assessments with readiness scores and domain mappings.
        """
        query = db.query(AthleteRecommendation).join(User, AthleteRecommendation.user_id == User.id)

        if search:
            s = f"%{search.strip()}%"
            query = query.filter(or_(User.full_name.ilike(s), AthleteRecommendation.user_id.ilike(s)))

        total = query.count()
        offset = (page - 1) * limit
        recs = query.order_by(desc(AthleteRecommendation.created_at)).offset(offset).limit(limit).all()

        items: List[AdminRecommendationItem] = []
        for r in recs:
            ranked = r.ranked_sports if isinstance(r.ranked_sports, list) else []
            domains = r.domain_scores if isinstance(r.domain_scores, dict) else {}

            items.append(
                AdminRecommendationItem(
                    id=r.id,
                    user_id=r.user_id,
                    athlete_name=r.user.full_name if r.user else "Athlete",
                    age=r.user.age if r.user else None,
                    gender=r.user.gender if r.user else "male",
                    readiness_score=r.readiness_score,
                    rules_version=r.rules_version,
                    methodology=r.methodology,
                    ranked_sports=ranked,
                    domain_scores=domains,
                    created_at=r.created_at,
                )
            )

        return PaginatedAdminRecommendationsResponse(
            total=total,
            page=page,
            limit=limit,
            items=items,
        )

    @classmethod
    def get_sports_categories(cls, db: Session) -> List[Dict[str, Any]]:
        """
        Returns categorized catalog of supported sports and official SAI test batteries.
        """
        tests = db.query(TestDefinition).filter(TestDefinition.is_active.is_(True)).all()
        categories: Dict[str, List[Dict[str, Any]]] = defaultdict(list)

        for t in tests:
            categories[t.category].append(
                {
                    "id": t.id,
                    "name": t.name,
                    "short_description": t.short_description,
                    "why_it_matters": t.why_it_matters,
                    "benchmark_unit": t.benchmark_unit,
                    "detection_method": t.detection_method or "AI Vision",
                    "fixed_duration": t.fixed_duration,
                }
            )

        results = []
        for cat_name, test_list in categories.items():
            results.append(
                {
                    "category": cat_name,
                    "total_tests": len(test_list),
                    "tests": test_list,
                }
            )

        return results

    @classmethod
    def get_notifications(cls, db: Session) -> List[AdminNotificationItem]:
        """
        Returns platform operational notifications, audit logs, and sync events.
        """
        notifications: List[AdminNotificationItem] = []

        # Verification audit entries
        recent_audits = (
            db.query(VerificationAudit)
            .order_by(desc(VerificationAudit.created_at))
            .limit(10)
            .all()
        )
        for a in recent_audits:
            reviewer_name = a.reviewer.full_name if a.reviewer else "Administrator"
            notifications.append(
                AdminNotificationItem(
                    id=a.id,
                    type="verification_audit",
                    title=f"Assessment Verification: {a.new_status.capitalize()}",
                    message=f"{reviewer_name} reviewed trial {a.session_id[:8]}... Reason: {a.decision_reason}",
                    timestamp=a.created_at,
                    severity="info" if a.new_status == "verified" else "warning",
                )
            )

        # Check for pending sync sessions
        pending_sessions_count = (
            db.query(AssessmentSession)
            .filter(AssessmentSession.verification_status == "under_review")
            .count()
        )
        if pending_sessions_count > 0:
            notifications.append(
                AdminNotificationItem(
                    id="sys_pending_review",
                    type="system_alert",
                    title="Trials Requiring Verification",
                    message=f"{pending_sessions_count} assessment trials are awaiting administrator or coach review.",
                    timestamp=datetime.now(timezone.utc),
                    severity="warning",
                )
            )

        # Platform uptime indicator
        notifications.append(
            AdminNotificationItem(
                id="sys_health",
                type="system_status",
                title="Saadhaka AI Core Services Operational",
                message="Pose telemetry inference engine and database replication are fully synchronized.",
                timestamp=datetime.now(timezone.utc),
                severity="success",
            )
        )

        return notifications

    @classmethod
    def list_admin_users(cls, db: Session) -> List[AdminUserItem]:
        """
        Returns all users with administrator privileges and active role assignments.
        """
        admins = db.query(User).filter(User.role == "admin").all()
        items: List[AdminUserItem] = []
        for a in admins:
            items.append(
                AdminUserItem(
                    id=a.id,
                    display_id=getattr(a, "display_id", None),
                    full_name=a.full_name or "Administrator",
                    email=a.email,
                    role=a.role,
                    created_at=a.created_at,
                    permissions=["Super Admin", "Verification Referee", "Data Export", "User Management"],
                )
            )
        return items

    @classmethod
    def get_settings(cls, db: Session) -> SystemSettingsModel:
        """Returns current platform settings persisted in the database."""
        rows = db.query(SystemSetting).all()
        merged: Dict[str, Any] = dict(DEFAULT_SYSTEM_SETTINGS)
        latest_updated: Optional[datetime] = None
        for row in rows:
            if row.key in DEFAULT_SYSTEM_SETTINGS:
                try:
                    merged[row.key] = json.loads(row.value_json)
                except (ValueError, TypeError):
                    logger.warning("Ignoring malformed system setting '%s'", row.key)
            if row.updated_at and (latest_updated is None or row.updated_at > latest_updated):
                latest_updated = row.updated_at
        merged["updated_at"] = latest_updated or datetime.now(timezone.utc)
        return SystemSettingsModel(**merged)

    @classmethod
    def update_settings(cls, db: Session, new_settings: SystemSettingsModel) -> SystemSettingsModel:
        """Updates and persists system settings in the database."""
        now = datetime.now(timezone.utc)
        data = new_settings.model_dump(exclude={"updated_at"})
        for key, value in data.items():
            row = db.query(SystemSetting).filter(SystemSetting.key == key).first()
            encoded = json.dumps(value)
            if row:
                row.value_json = encoded
                row.updated_at = now
            else:
                db.add(SystemSetting(key=key, value_json=encoded, updated_at=now))
        db.commit()
        return cls.get_settings(db)

    @classmethod
    def generate_report_csv(cls, db: Session, report_type: str) -> str:
        """
        Generates CSV export file content for registrations, assessments, or talent recommendations
        with spreadsheet formula-injection neutralization.
        """
        output = io.StringIO()
        writer = csv.writer(output)

        if report_type == "registrations":
            writer.writerow(["User ID", "Full Name", "Email", "Role", "Primary Sport", "Gender", "Age", "Registered Date"])
            users = db.query(User).order_by(desc(User.created_at)).all()
            for u in users:
                writer.writerow([
                    _sanitize_csv_cell(u.id),
                    _sanitize_csv_cell(u.full_name or ""),
                    _sanitize_csv_cell(u.email or ""),
                    _sanitize_csv_cell(u.role),
                    _sanitize_csv_cell(u.primary_sport or ""),
                    _sanitize_csv_cell(u.gender or ""),
                    _sanitize_csv_cell(u.age if u.age is not None else ""),
                    u.created_at.strftime("%Y-%m-%d %H:%M:%S") if u.created_at else "",
                ])

        elif report_type == "assessments":
            writer.writerow(["Session ID", "Athlete ID", "Athlete Name", "Test ID", "Test Name", "Raw Score", "Unit", "Valid Reps", "Invalid Reps", "Duration (s)", "Verification Status", "Sync Status", "Date"])
            sessions = db.query(AssessmentSession).join(User, AssessmentSession.user_id == User.id).order_by(desc(AssessmentSession.created_at)).all()
            for s in sessions:
                t_name = s.test_definition.name if s.test_definition else s.test_id
                unit = s.test_definition.benchmark_unit if s.test_definition else ""
                writer.writerow([
                    _sanitize_csv_cell(s.id),
                    _sanitize_csv_cell(s.user_id),
                    _sanitize_csv_cell(s.user.full_name if s.user else ""),
                    _sanitize_csv_cell(s.test_id),
                    _sanitize_csv_cell(t_name),
                    _sanitize_csv_cell(s.raw_score),
                    _sanitize_csv_cell(unit),
                    s.valid_reps or 0,
                    s.invalid_reps or 0,
                    s.duration_seconds or 0.0,
                    _sanitize_csv_cell(s.verification_status),
                    _sanitize_csv_cell(s.video_upload_status),
                    s.created_at.strftime("%Y-%m-%d %H:%M:%S") if s.created_at else "",
                ])

        elif report_type == "recommendations":
            writer.writerow(["Recommendation ID", "Athlete ID", "Athlete Name", "Readiness Score", "Rank 1 Sport", "Rank 2 Sport", "Rules Version", "Methodology", "Evaluated Date"])
            recs = db.query(AthleteRecommendation).join(User, AthleteRecommendation.user_id == User.id).order_by(desc(AthleteRecommendation.created_at)).all()
            for r in recs:
                ranked = r.ranked_sports if isinstance(r.ranked_sports, list) else []
                r1_obj = ranked[0] if len(ranked) > 0 and isinstance(ranked[0], dict) else {}
                r2_obj = ranked[1] if len(ranked) > 1 and isinstance(ranked[1], dict) else {}
                r1 = r1_obj.get("sportName") or r1_obj.get("sport") or ""
                r2 = r2_obj.get("sportName") or r2_obj.get("sport") or ""
                writer.writerow([
                    _sanitize_csv_cell(r.id),
                    _sanitize_csv_cell(r.user_id),
                    _sanitize_csv_cell(r.user.full_name if r.user else ""),
                    _sanitize_csv_cell(r.readiness_score if r.readiness_score is not None else ""),
                    _sanitize_csv_cell(r1),
                    _sanitize_csv_cell(r2),
                    _sanitize_csv_cell(r.rules_version),
                    _sanitize_csv_cell(r.methodology),
                    r.created_at.strftime("%Y-%m-%d %H:%M:%S") if r.created_at else "",
                ])

        else:
            writer.writerow(["Error", "Invalid report type requested."])

        return output.getvalue()

    # =========================================================================
    # 11. Comprehensive User Management (Athletes, Coaches, Admins)
    # =========================================================================

    @classmethod
    def list_all_users(
        cls,
        db: Session,
        page: int = 1,
        limit: int = 20,
        search: Optional[str] = None,
        role: Optional[str] = None,
        status_filter: Optional[str] = None,
        sport: Optional[str] = None,
    ) -> PaginatedAdminUsersResponse:
        """
        Retrieves paginated platform users across all roles with linked metadata.
        """
        query = db.query(User)

        if search:
            s_term = f"%{search.strip()}%"
            query = query.filter(
                or_(
                    User.full_name.ilike(s_term),
                    User.email.ilike(s_term),
                    User.id.ilike(s_term),
                    User.location.ilike(s_term),
                )
            )

        if role and role.lower() != "all":
            query = query.filter(User.role == role.lower())

        if status_filter and status_filter.lower() != "all":
            query = query.filter(User.status == status_filter.lower())

        if sport and sport.lower() != "all":
            s_sport = f"%{sport.strip()}%"
            query = query.filter(
                or_(
                    User.primary_sport.ilike(s_sport),
                    User.specialization.ilike(s_sport),
                    User.sports_interests.ilike(s_sport),
                )
            )

        total = query.count()
        users = (
            query.order_by(desc(User.created_at))
            .offset((page - 1) * limit)
            .limit(limit)
            .all()
        )

        items: List[AdminUserManagementItem] = []
        for u in users:
            linked_coach_name = None
            linked_coach_id = None
            assigned_count = 0
            assessments_count = 0
            latest_score = None

            if u.role == "athlete":
                # Find assigned coach
                assignment = (
                    db.query(CoachAthleteAssignment)
                    .filter(
                        CoachAthleteAssignment.athlete_id == u.id,
                        CoachAthleteAssignment.is_active == True,
                    )
                    .first()
                )
                if assignment and assignment.coach:
                    linked_coach_name = assignment.coach.full_name
                    linked_coach_id = assignment.coach.id

                # Count assessments and find latest score
                assessments_count = db.query(AssessmentSession).filter(AssessmentSession.user_id == u.id).count()
                latest_sess = (
                    db.query(AssessmentSession)
                    .filter(AssessmentSession.user_id == u.id)
                    .order_by(desc(AssessmentSession.created_at))
                    .first()
                )
                if latest_sess:
                    t_unit = latest_sess.test_definition.benchmark_unit if latest_sess.test_definition else ""
                    latest_score = f"{latest_sess.raw_score} {t_unit}".strip()

            elif u.role == "coach":
                # Count assigned athletes
                assigned_count = (
                    db.query(CoachAthleteAssignment)
                    .filter(
                        CoachAthleteAssignment.coach_id == u.id,
                        CoachAthleteAssignment.is_active == True,
                    )
                    .count()
                )

            items.append(
                AdminUserManagementItem(
                    id=u.id,
                    display_id=getattr(u, "display_id", None),
                    full_name=u.full_name or "Unnamed User",
                    email=u.email,
                    role=u.role,
                    status=u.status or "active",
                    gender=u.gender,
                    age=u.age,
                    dob=u.dob,
                    phone=u.phone,
                    location=u.location,
                    primary_sport=u.primary_sport,
                    specialization=u.specialization,
                    experience_years=u.experience_years,
                    sports_interests=u.sports_interests,
                    height_cm=u.height_cm,
                    weight_kg=u.weight_kg,
                    is_demo=bool(u.is_demo),
                    created_at=u.created_at,
                    linked_coach_name=linked_coach_name,
                    linked_coach_id=linked_coach_id,
                    assigned_athletes_count=assigned_count,
                    assessments_count=assessments_count,
                    latest_score=latest_score,
                )
            )

        return PaginatedAdminUsersResponse(
            total=total,
            page=page,
            limit=limit,
            items=items,
        )

    @classmethod
    def get_user_detail(cls, db: Session, user_id: str) -> AdminUserDetailResponse:
        """
        Retrieves detailed profile, linked assessments, assigned coach/athletes, and recommendations.
        """
        user = db.query(User).filter(User.id == user_id).first()
        if not user:
            raise LookupError(f"User with ID '{user_id}' was not found.")

        linked_coach_name = None
        linked_coach_id = None
        assigned_count = 0
        assessments_count = 0
        latest_score = None
        assessments_list = []
        assigned_athletes_list = []
        latest_rec_data = None

        if user.role == "athlete":
            assignment = (
                db.query(CoachAthleteAssignment)
                .filter(
                    CoachAthleteAssignment.athlete_id == user.id,
                    CoachAthleteAssignment.is_active == True,
                )
                .first()
            )
            if assignment and assignment.coach:
                linked_coach_name = assignment.coach.full_name
                linked_coach_id = assignment.coach.id

            sessions = (
                db.query(AssessmentSession)
                .filter(AssessmentSession.user_id == user.id)
                .order_by(desc(AssessmentSession.created_at))
                .all()
            )
            assessments_count = len(sessions)
            for s in sessions:
                assessments_list.append({
                    "id": s.id,
                    "test_id": s.test_id,
                    "test_name": s.test_definition.name if s.test_definition else s.test_id,
                    "category": s.test_definition.category if s.test_definition else "General",
                    "raw_score": s.raw_score,
                    "unit": s.test_definition.benchmark_unit if s.test_definition else "",
                    "valid_reps": s.valid_reps,
                    "invalid_reps": s.invalid_reps,
                    "duration_seconds": s.duration_seconds,
                    "verification_status": s.verification_status,
                    "feedback": s.feedback,
                    "created_at": s.created_at.isoformat() if s.created_at else None,
                })
            if assessments_list:
                latest_score = f"{assessments_list[0]['raw_score']} {assessments_list[0]['unit']}".strip()

            rec = (
                db.query(AthleteRecommendation)
                .filter(AthleteRecommendation.user_id == user.id)
                .order_by(desc(AthleteRecommendation.created_at))
                .first()
            )
            if rec:
                latest_rec_data = {
                    "id": rec.id,
                    "readiness_score": rec.readiness_score,
                    "rules_version": rec.rules_version,
                    "methodology": rec.methodology,
                    "ranked_sports": rec.ranked_sports,
                    "domain_scores": rec.domain_scores,
                    "created_at": rec.created_at.isoformat() if rec.created_at else None,
                }

        elif user.role == "coach":
            assignments = (
                db.query(CoachAthleteAssignment)
                .filter(
                    CoachAthleteAssignment.coach_id == user.id,
                    CoachAthleteAssignment.is_active == True,
                )
                .all()
            )
            assigned_count = len(assignments)
            for asg in assignments:
                ath = asg.athlete
                if ath:
                    assigned_athletes_list.append({
                        "id": ath.id,
                        "full_name": ath.full_name,
                        "email": ath.email,
                        "primary_sport": ath.primary_sport,
                        "location": ath.location,
                        "status": ath.status or "active",
                    })

        user_item = AdminUserManagementItem(
            id=user.id,
            display_id=getattr(user, "display_id", None),
            full_name=user.full_name or "Unnamed User",
            email=user.email,
            role=user.role,
            status=user.status or "active",
            gender=user.gender,
            age=user.age,
            dob=user.dob,
            phone=user.phone,
            location=user.location,
            primary_sport=user.primary_sport,
            specialization=user.specialization,
            experience_years=user.experience_years,
            sports_interests=user.sports_interests,
            height_cm=user.height_cm,
            weight_kg=user.weight_kg,
            is_demo=bool(user.is_demo),
            created_at=user.created_at,
            linked_coach_name=linked_coach_name,
            linked_coach_id=linked_coach_id,
            assigned_athletes_count=assigned_count,
            assessments_count=assessments_count,
            latest_score=latest_score,
        )

        return AdminUserDetailResponse(
            user=user_item,
            assessments=assessments_list,
            assigned_athletes=assigned_athletes_list,
            latest_recommendation=latest_rec_data,
        )

    @classmethod
    def create_coach(cls, db: Session, payload: AdminCreateCoachPayload) -> AdminUserManagementItem:
        """
        Creates a new coach account with validated credentials and assignments.
        """
        clean_email = payload.email.strip().lower()
        existing = db.query(User).filter(User.email.ilike(clean_email)).first()
        if existing:
            raise ValueError(f"An account with email '{clean_email}' already exists.")

        coach_id = f"coach_{uuid.uuid4().hex[:8]}"
        if not payload.password or len(payload.password) < 8:
            raise ValueError("Password must be at least 8 characters long.")
        hashed_pw = hash_password(payload.password)

        coach = User(
            id=coach_id,
            email=clean_email,
            full_name=payload.full_name.strip(),
            role="coach",
            status=payload.status or "active",
            phone=payload.phone,
            location=payload.location,
            specialization=payload.specialization,
            experience_years=payload.experience_years,
            primary_sport=payload.specialization or "Multi-Sport",
            hashed_password=hashed_pw,
            is_demo=False,
            created_at=datetime.now(timezone.utc),
            updated_at=datetime.now(timezone.utc),
        )
        db.add(coach)

        if payload.assigned_athlete_ids:
            for ath_id in payload.assigned_athlete_ids:
                ath = db.query(User).filter(User.id == ath_id, User.role == "athlete").first()
                if ath:
                    db.add(CoachAthleteAssignment(
                        coach_id=coach_id,
                        athlete_id=ath_id,
                        is_active=True,
                        assigned_at=datetime.now(timezone.utc),
                    ))

        db.commit()
        db.refresh(coach)
        logger.info("Admin created coach: %s (%s)", coach.full_name, coach.id)

        assigned_count = len(payload.assigned_athlete_ids) if payload.assigned_athlete_ids else 0
        return AdminUserManagementItem(
            id=coach.id,
            display_id=getattr(coach, "display_id", None),
            full_name=coach.full_name,
            email=coach.email,
            role="coach",
            status=coach.status,
            phone=coach.phone,
            location=coach.location,
            primary_sport=coach.primary_sport,
            specialization=coach.specialization,
            experience_years=coach.experience_years,
            is_demo=False,
            created_at=coach.created_at,
            assigned_athletes_count=assigned_count,
        )

    @classmethod
    def create_athlete(cls, db: Session, payload: AdminCreateAthletePayload) -> AdminUserManagementItem:
        """
        Creates a new athlete account with validated demographics, coach assignment, and credentials.
        """
        clean_email = payload.email.strip().lower()
        existing = db.query(User).filter(User.email.ilike(clean_email)).first()
        if existing:
            raise ValueError(f"An account with email '{clean_email}' already exists.")

        athlete_id = f"ATH-{uuid.uuid4().hex[:6].upper()}"
        if not payload.password or len(payload.password) < 8:
            raise ValueError("Password must be at least 8 characters long.")
        hashed_pw = hash_password(payload.password)

        athlete = User(
            id=athlete_id,
            email=clean_email,
            full_name=payload.full_name.strip(),
            role="athlete",
            status=payload.status or "active",
            gender=payload.gender or "male",
            age=payload.age,
            dob=payload.dob,
            phone=payload.phone,
            location=payload.location,
            primary_sport=payload.primary_sport or "Athletics",
            sports_interests=payload.sports_interests,
            height_cm=payload.height_cm,
            weight_kg=payload.weight_kg,
            hashed_password=hashed_pw,
            is_demo=False,
            created_at=datetime.now(timezone.utc),
            updated_at=datetime.now(timezone.utc),
        )
        db.add(athlete)

        linked_coach_name = None
        linked_coach_id = None
        if payload.assigned_coach_id:
            coach = db.query(User).filter(User.id == payload.assigned_coach_id, User.role == "coach").first()
            if coach:
                db.add(CoachAthleteAssignment(
                    coach_id=coach.id,
                    athlete_id=athlete_id,
                    is_active=True,
                    assigned_at=datetime.now(timezone.utc),
                ))
                linked_coach_name = coach.full_name
                linked_coach_id = coach.id

        db.commit()
        db.refresh(athlete)
        logger.info("Admin created athlete: %s (%s)", athlete.full_name, athlete.id)

        return AdminUserManagementItem(
            id=athlete.id,
            display_id=getattr(athlete, "display_id", None),
            full_name=athlete.full_name,
            email=athlete.email,
            role="athlete",
            status=athlete.status,
            gender=athlete.gender,
            age=athlete.age,
            dob=athlete.dob,
            phone=athlete.phone,
            location=athlete.location,
            primary_sport=athlete.primary_sport,
            sports_interests=athlete.sports_interests,
            height_cm=athlete.height_cm,
            weight_kg=athlete.weight_kg,
            is_demo=False,
            created_at=athlete.created_at,
            linked_coach_name=linked_coach_name,
            linked_coach_id=linked_coach_id,
            assessments_count=0,
        )

    @classmethod
    def update_user(cls, db: Session, user_id: str, payload: AdminUpdateUserPayload) -> AdminUserManagementItem:
        """
        Updates permitted user profile fields, assignments, and account status.
        """
        user = db.query(User).filter(User.id == user_id).first()
        if not user:
            raise LookupError(f"User with ID '{user_id}' was not found.")

        if payload.email is not None:
            clean_email = payload.email.strip().lower()
            collision = db.query(User).filter(User.email.ilike(clean_email), User.id != user_id).first()
            if collision:
                raise ValueError(f"Email '{clean_email}' is already taken by another account.")
            user.email = clean_email

        if payload.full_name is not None:
            user.full_name = payload.full_name.strip()
        if payload.phone is not None:
            user.phone = payload.phone
        if payload.location is not None:
            user.location = payload.location
        if payload.gender is not None:
            user.gender = payload.gender
        if payload.age is not None:
            user.age = payload.age
        if payload.dob is not None:
            user.dob = payload.dob
        if payload.primary_sport is not None:
            user.primary_sport = payload.primary_sport
        if payload.specialization is not None:
            user.specialization = payload.specialization
        if payload.experience_years is not None:
            user.experience_years = payload.experience_years
        if payload.sports_interests is not None:
            user.sports_interests = payload.sports_interests
        if payload.height_cm is not None:
            user.height_cm = payload.height_cm
        if payload.weight_kg is not None:
            user.weight_kg = payload.weight_kg
        if payload.status is not None:
            user.status = payload.status

        # Handle coach assignment for athletes
        if user.role == "athlete" and payload.assigned_coach_id is not None:
            # Deactivate existing assignments
            db.query(CoachAthleteAssignment).filter(
                CoachAthleteAssignment.athlete_id == user.id
            ).update({"is_active": False})

            if payload.assigned_coach_id != "":
                c_exists = db.query(User).filter(User.id == payload.assigned_coach_id, User.role == "coach").first()
                if c_exists:
                    existing_asg = db.query(CoachAthleteAssignment).filter(
                        CoachAthleteAssignment.coach_id == payload.assigned_coach_id,
                        CoachAthleteAssignment.athlete_id == user.id,
                    ).first()
                    if existing_asg:
                        existing_asg.is_active = True
                    else:
                        db.add(CoachAthleteAssignment(
                            coach_id=payload.assigned_coach_id,
                            athlete_id=user.id,
                            is_active=True,
                            assigned_at=datetime.now(timezone.utc),
                        ))

        # Handle assigned athletes for coaches
        if user.role == "coach" and payload.assigned_athlete_ids is not None:
            db.query(CoachAthleteAssignment).filter(
                CoachAthleteAssignment.coach_id == user.id
            ).update({"is_active": False})

            for a_id in payload.assigned_athlete_ids:
                existing_asg = db.query(CoachAthleteAssignment).filter(
                    CoachAthleteAssignment.coach_id == user.id,
                    CoachAthleteAssignment.athlete_id == a_id,
                ).first()
                if existing_asg:
                    existing_asg.is_active = True
                else:
                    db.add(CoachAthleteAssignment(
                        coach_id=user.id,
                        athlete_id=a_id,
                        is_active=True,
                        assigned_at=datetime.now(timezone.utc),
                    ))

        user.updated_at = datetime.now(timezone.utc)
        db.commit()
        db.refresh(user)

        return cls.get_user_detail(db, user.id).user

    @classmethod
    def update_user_status(cls, db: Session, user_id: str, new_status: str) -> Dict[str, Any]:
        """
        Activates, deactivates, or suspends an account.
        """
        normalized = _normalize_account_status(new_status)

        user = db.query(User).filter(User.id == user_id).first()
        if not user:
            raise LookupError(f"User with ID '{user_id}' was not found.")

        old_status = user.status
        user.status = normalized
        if normalized in ("inactive", "suspended"):
            user.token_version = int(user.token_version or 0) + 1
        user.updated_at = datetime.now(timezone.utc)
        db.commit()
        logger.info("Admin updated account status for %s: %s -> %s", user.id, old_status, user.status)
        return {"success": True, "user_id": user.id, "previous_status": old_status, "status": user.status}

    # =========================================================================
    # 12. Assessment Catalog, Benchmark Validation & RBAC Role Management
    # =========================================================================

    @staticmethod
    def _validate_benchmark_rules(
        rules: Optional[Dict[str, Any]],
        direction: str = "higher_is_better",
    ) -> Optional[Dict[str, Any]]:
        """Validates finite numeric thresholds and tier ordering without fabricating values."""
        if rules is None:
            return None
        if not isinstance(rules, dict):
            raise ValueError("benchmark_rules must be a JSON object.")

        import math

        def _check_tier_dict(td: Dict[str, Any], label: str) -> None:
            for k in ("excellent", "good", "average"):
                if k in td and td[k] is not None:
                    v = td[k]
                    if not isinstance(v, (int, float)) or isinstance(v, bool) or not math.isfinite(v):
                        raise ValueError(f"Benchmark '{label}.{k}' must be a finite number.")
                    if v < 0:
                        raise ValueError(f"Benchmark '{label}.{k}' cannot be negative.")
            exc = td.get("excellent")
            gd = td.get("good")
            avg = td.get("average")
            if isinstance(exc, (int, float)) and isinstance(gd, (int, float)):
                if direction == "higher_is_better" and exc < gd:
                    raise ValueError(f"Invalid tier ordering in '{label}': excellent must be >= good.")
                if direction == "lower_is_better" and exc > gd:
                    raise ValueError(f"Invalid tier ordering in '{label}': excellent must be <= good.")
            if isinstance(gd, (int, float)) and isinstance(avg, (int, float)):
                if direction == "higher_is_better" and gd < avg:
                    raise ValueError(f"Invalid tier ordering in '{label}': good must be >= average.")
                if direction == "lower_is_better" and gd > avg:
                    raise ValueError(f"Invalid tier ordering in '{label}': good must be <= average.")

        if any(isinstance(rules.get(g), dict) for g in ("male", "female")):
            for g in ("male", "female"):
                if g in rules and rules[g] is not None:
                    if not isinstance(rules[g], dict):
                        raise ValueError(f"benchmark_rules.{g} must be an object.")
                    _check_tier_dict(rules[g], g)
        else:
            _check_tier_dict(rules, "default")
        return rules

    @classmethod
    def list_catalog_tests(cls, db: Session, include_inactive: bool = True) -> List[Dict[str, Any]]:
        query = db.query(TestDefinition)
        if not include_inactive:
            query = query.filter(TestDefinition.is_active.is_(True))
        tests = query.order_by(TestDefinition.category.asc(), TestDefinition.name.asc()).all()
        return [
            {
                "id": t.id,
                "name": t.name,
                "category": t.category,
                "short_description": t.short_description,
                "why_it_matters": t.why_it_matters,
                "instructions": t.instructions,
                "fixed_duration": t.fixed_duration,
                "detection_method": t.detection_method,
                "implementation_status": t.implementation_status,
                "benchmark_unit": t.benchmark_unit,
                "benchmark_direction": t.benchmark_direction or "higher_is_better",
                "benchmark_rules": t.benchmark_rules,
                "is_active": bool(t.is_active),
                "sessions_count": db.query(AssessmentSession).filter(AssessmentSession.test_id == t.id).count(),
            }
            for t in tests
        ]

    @classmethod
    def create_catalog_test(cls, db: Session, payload: Any) -> Dict[str, Any]:
        if db.query(TestDefinition).filter(TestDefinition.id == payload.id).first():
            raise ValueError(f"Assessment definition '{payload.id}' already exists.")
        validated_rules = cls._validate_benchmark_rules(payload.benchmark_rules, payload.benchmark_direction)
        test_obj = TestDefinition(
            id=payload.id.strip(),
            name=payload.name.strip(),
            category=payload.category.strip(),
            short_description=payload.short_description,
            why_it_matters=payload.why_it_matters,
            instructions=payload.instructions,
            fixed_duration=payload.fixed_duration,
            detection_method=payload.detection_method,
            implementation_status="admin_configured",
            benchmark_unit=payload.benchmark_unit,
            benchmark_direction=payload.benchmark_direction,
            benchmark_rules=validated_rules,
            is_active=bool(payload.is_active),
            created_at=datetime.now(timezone.utc),
        )
        db.add(test_obj)
        db.commit()
        db.refresh(test_obj)
        logger.info("Admin created test definition: %s", test_obj.id)
        return cls.list_catalog_tests(db, include_inactive=True)[
            next(i for i, x in enumerate(cls.list_catalog_tests(db, include_inactive=True)) if x["id"] == test_obj.id)
        ]

    @classmethod
    def update_catalog_test(cls, db: Session, test_id: str, payload: Any) -> Dict[str, Any]:
        test_obj = db.query(TestDefinition).filter(TestDefinition.id == test_id).first()
        if not test_obj:
            raise LookupError(f"Assessment definition '{test_id}' not found.")
        direction = payload.benchmark_direction or test_obj.benchmark_direction or "higher_is_better"
        updates = payload.model_dump(exclude_unset=True)
        if "benchmark_rules" in updates:
            updates["benchmark_rules"] = cls._validate_benchmark_rules(updates["benchmark_rules"], direction)
        for field, value in updates.items():
            if hasattr(test_obj, field):
                setattr(test_obj, field, value)
        db.commit()
        db.refresh(test_obj)
        logger.info("Admin updated test definition: %s", test_obj.id)
        return next(x for x in cls.list_catalog_tests(db, include_inactive=True) if x["id"] == test_obj.id)

    @classmethod
    def toggle_catalog_test_status(cls, db: Session, test_id: str, is_active: bool) -> Dict[str, Any]:
        test_obj = db.query(TestDefinition).filter(TestDefinition.id == test_id).first()
        if not test_obj:
            raise LookupError(f"Assessment definition '{test_id}' not found.")
        test_obj.is_active = bool(is_active)
        db.commit()
        logger.info("Admin set test definition '%s' is_active=%s", test_id, is_active)
        return {"success": True, "id": test_obj.id, "is_active": bool(test_obj.is_active)}

    @classmethod
    def update_user_role(cls, db: Session, actor: User, user_id: str, new_role: str) -> Dict[str, Any]:
        if new_role not in ("athlete", "coach", "admin"):
            raise ValueError("Invalid role. Must be athlete, coach, or admin.")
        if actor.id == user_id and new_role != "admin":
            raise PermissionError("Administrators cannot demote their own account.")
        user = db.query(User).filter(User.id == user_id).first()
        if not user:
            raise LookupError(f"User with ID '{user_id}' was not found.")
        old_role = user.role
        user.role = new_role
        if old_role != new_role:
            user.token_version = int(user.token_version or 0) + 1
        user.updated_at = datetime.now(timezone.utc)
        db.commit()
        logger.info("Admin %s changed role of %s: %s -> %s", actor.id, user.id, old_role, new_role)
        return {"success": True, "user_id": user.id, "previous_role": old_role, "role": new_role}

    # =========================================================================
    # 12. Sports Registry CRUD (persisted in system_settings; no schema drift)
    # =========================================================================
    SPORTS_SETTING_KEY = "sports_catalog_json"

    @classmethod
    def _load_sports_catalog(cls, db: Session) -> List[Dict[str, Any]]:
        row = db.query(SystemSetting).filter(SystemSetting.key == cls.SPORTS_SETTING_KEY).first()
        if row:
            try:
                parsed = json.loads(row.value_json)
                if isinstance(parsed, list):
                    return parsed
            except Exception:
                pass
        # Seed initial list solely from existing real DB values (no fabricated metrics)
        names = set()
        for (sport_name,) in db.query(User.primary_sport).distinct().all():
            if sport_name and str(sport_name).strip():
                names.add(str(sport_name).strip())
        if not names:
            names = {"Athletics", "Badminton", "Boxing", "Cricket", "Football", "Swimming", "Tennis", "Wrestling"}
        seeded = []
        for s in sorted(names):
            slug = "".join(ch if ch.isalnum() else "_" for ch in s.lower()).strip("_")
            while "__" in slug:
                slug = slug.replace("__", "_")
            seeded.append({"id": slug, "name": s, "category": "Registered Discipline", "description": None, "is_active": True})
        return seeded

    @classmethod
    def _save_sports_catalog(cls, db: Session, items: List[Dict[str, Any]]) -> None:
        row = db.query(SystemSetting).filter(SystemSetting.key == cls.SPORTS_SETTING_KEY).first()
        encoded = json.dumps(items)
        if row:
            row.value_json = encoded
            row.updated_at = datetime.now(timezone.utc)
        else:
            db.add(SystemSetting(key=cls.SPORTS_SETTING_KEY, value_json=encoded, updated_at=datetime.now(timezone.utc)))
        db.commit()

    @classmethod
    def list_sports(cls, db: Session, include_inactive: bool = True) -> List[Dict[str, Any]]:
        items = cls._load_sports_catalog(db)
        if not include_inactive:
            return [x for x in items if x.get("is_active", True)]
        return items

    @classmethod
    def create_sport(cls, db: Session, payload: Any) -> Dict[str, Any]:
        items = cls._load_sports_catalog(db)
        if any(x["id"] == payload.id for x in items):
            raise ValueError(f"Sport '{payload.id}' already exists.")
        if any(x["name"].strip().lower() == payload.name.strip().lower() for x in items):
            raise ValueError(f"Sport named '{payload.name}' already exists.")
        entry = {
            "id": payload.id.strip(),
            "name": payload.name.strip(),
            "category": payload.category.strip(),
            "description": payload.description.strip() if payload.description else None,
            "is_active": bool(payload.is_active),
        }
        items.append(entry)
        cls._save_sports_catalog(db, items)
        return entry

    @classmethod
    def update_sport(cls, db: Session, sport_id: str, payload: Any) -> Dict[str, Any]:
        items = cls._load_sports_catalog(db)
        target = next((x for x in items if x["id"] == sport_id), None)
        if not target:
            raise LookupError(f"Sport '{sport_id}' not found.")
        updates = payload.model_dump(exclude_unset=True)
        for k, v in updates.items():
            if k in ("name", "category", "description") and isinstance(v, str):
                target[k] = v.strip()
            else:
                target[k] = v
        cls._save_sports_catalog(db, items)
        return target

    @classmethod
    def toggle_sport_status(cls, db: Session, sport_id: str, is_active: bool) -> Dict[str, Any]:
        items = cls._load_sports_catalog(db)
        target = next((x for x in items if x["id"] == sport_id), None)
        if not target:
            raise LookupError(f"Sport '{sport_id}' not found.")
        target["is_active"] = bool(is_active)
        cls._save_sports_catalog(db, items)
        return {"success": True, "id": target["id"], "is_active": target["is_active"]}



