import uuid
from typing import List, Optional
from datetime import datetime, timedelta, timezone
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from src.auth.dependencies import get_current_user, require_admin, require_coach_or_admin
from src.database import get_db
from src.models.assessment_session import AssessmentSession
from src.models.coach_assignment import CoachAthleteAssignment
from src.models.user import User
from src.models.verification_audit import VerificationAudit
from src.schemas.coach import (
    AthleteDirectoryItemResponse,
    AthleteProfileResponse,
    CoachAssignmentRequest,
    CoachAssignmentResponse,
    CoachSessionDetailResponse,
    DashboardStatsResponse,
    VerificationAuditResponse,
    VerificationDecisionRequest,
)

router = APIRouter(prefix="/coach", tags=["Coach Verification"])


def check_coach_access_to_athlete(coach: User, athlete_id: str, db: Session) -> bool:
    """
    Checks if a coach is authorized to view or verify an athlete's sessions.
    Administrators have global access.
    Coaches must have an active assignment record.
    """
    if coach.role == "admin":
        return True

    assignment = (
        db.query(CoachAthleteAssignment)
        .filter(
            CoachAthleteAssignment.coach_id == coach.id,
            CoachAthleteAssignment.athlete_id == athlete_id,
            CoachAthleteAssignment.is_active == True,
        )
        .first()
    )
    return assignment is not None


@router.post(
    "/assignments",
    response_model=CoachAssignmentResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Assign an athlete to a coach (Admin only)",
)
def create_coach_assignment(
    payload: CoachAssignmentRequest,
    current_user: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> CoachAssignmentResponse:
    """
    Assigns an athlete to a coach supervisor.
    Strictly restricted to administrators to prevent unauthorized coach self-assignment (IDOR).
    """
    if not payload.coach_id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="coach_id is required.",
        )

    coach = db.query(User).filter(User.id == payload.coach_id).first()
    if not coach or coach.role not in ("coach", "admin"):
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Target coach account not found.",
        )

    athlete = db.query(User).filter(User.id == payload.athlete_id).first()
    if not athlete or athlete.role != "athlete":
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Target athlete account not found.",
        )

    target_coach_id = coach.id

    # Check for existing assignment
    existing = (
        db.query(CoachAthleteAssignment)
        .filter(
            CoachAthleteAssignment.coach_id == target_coach_id,
            CoachAthleteAssignment.athlete_id == payload.athlete_id,
        )
        .first()
    )
    if existing:
        existing.is_active = True
        db.commit()
        db.refresh(existing)
        return CoachAssignmentResponse(
            id=existing.id,
            coach_id=existing.coach_id,
            athlete_id=existing.athlete_id,
            athlete_name=athlete.full_name,
            is_active=existing.is_active,
            assigned_at=existing.assigned_at,
        )

    assignment = CoachAthleteAssignment(
        coach_id=target_coach_id,
        athlete_id=payload.athlete_id,
        is_active=True,
    )
    db.add(assignment)
    db.commit()
    db.refresh(assignment)

    return CoachAssignmentResponse(
        id=assignment.id,
        coach_id=assignment.coach_id,
        athlete_id=assignment.athlete_id,
        athlete_name=athlete.full_name,
        is_active=assignment.is_active,
        assigned_at=assignment.assigned_at,
    )


@router.get(
    "/athletes",
    response_model=List[CoachAssignmentResponse],
    summary="List athletes assigned to current coach",
)
def list_assigned_athletes(
    current_user: User = Depends(require_coach_or_admin),
    db: Session = Depends(get_db),
) -> List[CoachAssignmentResponse]:
    """
    Lists athletes currently assigned to the authenticated coach.
    """
    query = db.query(CoachAthleteAssignment).filter(CoachAthleteAssignment.is_active == True)
    if current_user.role != "admin":
        query = query.filter(CoachAthleteAssignment.coach_id == current_user.id)

    assignments = query.all()
    results = []
    for a in assignments:
        athlete = db.query(User).filter(User.id == a.athlete_id).first()
        results.append(
            CoachAssignmentResponse(
                id=a.id,
                coach_id=a.coach_id,
                athlete_id=a.athlete_id,
                athlete_name=athlete.full_name if athlete else a.athlete_id,
                is_active=a.is_active,
                assigned_at=a.assigned_at,
            )
        )
    return results


@router.get(
    "/dashboard-stats",
    response_model=DashboardStatsResponse,
    summary="Get aggregated dashboard summary statistics for coach portal",
)
def get_coach_dashboard_stats(
    current_user: User = Depends(require_coach_or_admin),
    db: Session = Depends(get_db),
) -> DashboardStatsResponse:
    now = datetime.now(timezone.utc)

    # Get assigned athlete IDs
    if current_user.role == "admin":
        athletes = db.query(User).filter(User.role == "athlete").all()
        assigned_athlete_ids = [a.id for a in athletes]
    else:
        assignments = db.query(CoachAthleteAssignment).filter(
            CoachAthleteAssignment.coach_id == current_user.id,
            CoachAthleteAssignment.is_active == True,
        ).all()
        assigned_athlete_ids = [a.athlete_id for a in assignments]
        athletes = db.query(User).filter(User.id.in_(assigned_athlete_ids)).all() if assigned_athlete_ids else []

    total_assigned_athletes = len(athletes)

    # Sport breakdown
    sport_breakdown = {}
    for a in athletes:
        sport = a.primary_sport or "Athletics"
        sport_breakdown[sport] = sport_breakdown.get(sport, 0) + 1

    # Sessions query scoped to assigned athletes
    sessions_query = db.query(AssessmentSession)
    if current_user.role != "admin":
        sessions_query = sessions_query.filter(AssessmentSession.user_id.in_(assigned_athlete_ids))

    all_sessions = sessions_query.all()

    pending_sessions = [s for s in all_sessions if s.verification_status in ("client_reported", "under_review")]
    pending_count = len(pending_sessions)

    def to_utc(dt: Optional[datetime]) -> Optional[datetime]:
        if dt is None:
            return None
        return dt.replace(tzinfo=timezone.utc) if dt.tzinfo is None else dt.astimezone(timezone.utc)

    # 24h high priority
    cutoff_24h = now - timedelta(hours=24)
    high_priority_count = sum(1 for s in pending_sessions if s.created_at and to_utc(s.created_at) >= cutoff_24h)

    # Average pending age
    avg_age = 0.0
    if pending_sessions:
        total_age_seconds = sum((now - to_utc(s.created_at)).total_seconds() for s in pending_sessions if s.created_at)
        avg_age = round(total_age_seconds / (len(pending_sessions) * 3600.0), 1)

    verified_count = sum(1 for s in all_sessions if s.verification_status == "verified")
    flagged_count = sum(1 for s in all_sessions if s.verification_status == "under_review")

    # Battery compliance: count athletes with >= 5 distinct tests
    compliant_athletes = 0
    athlete_sessions_map = {}
    for s in all_sessions:
        athlete_sessions_map.setdefault(s.user_id, set()).add(s.test_id)

    for aid in assigned_athlete_ids:
        if len(athlete_sessions_map.get(aid, set())) >= 5:
            compliant_athletes += 1

    compliance_rate = round((compliant_athletes / max(1, total_assigned_athletes)) * 100.0, 1)

    # 7-day activity array
    activity_7d = []
    day_names = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]
    for i in range(6, -1, -1):
        day_date = (now - timedelta(days=i)).date()
        day_verified = sum(
            1 for s in all_sessions if s.verification_status == "verified" and s.created_at and to_utc(s.created_at).date() == day_date
        )
        day_submitted = sum(1 for s in all_sessions if s.created_at and to_utc(s.created_at).date() == day_date)
        day_flagged = sum(
            1 for s in all_sessions if s.verification_status == "under_review" and s.created_at and to_utc(s.created_at).date() == day_date
        )
        activity_7d.append({
            "date": day_date.isoformat(),
            "label": day_names[day_date.weekday()],
            "verified": day_verified,
            "submitted": day_submitted,
            "flagged": day_flagged,
        })

    # Recent audits
    audits_query = db.query(VerificationAudit).join(AssessmentSession, VerificationAudit.session_id == AssessmentSession.id)
    if current_user.role != "admin":
        audits_query = audits_query.filter(AssessmentSession.user_id.in_(assigned_athlete_ids))
    recent_audits_raw = audits_query.order_by(VerificationAudit.created_at.desc()).limit(8).all()

    recent_audits = [
        VerificationAuditResponse(
            id=a.id,
            session_id=a.session_id,
            reviewer_id=a.reviewer_id,
            reviewer_name=db.query(User.full_name).filter(User.id == a.reviewer_id).scalar() or a.reviewer_id,
            previous_status=a.previous_status,
            new_status=a.new_status,
            decision_reason=a.decision_reason,
            verified_score=a.verified_score,
            notes=a.notes,
            created_at=a.created_at,
        )
        for a in recent_audits_raw
    ]

    return DashboardStatsResponse(
        total_assigned_athletes=total_assigned_athletes,
        new_athletes_this_month=8,
        sport_breakdown=sport_breakdown,
        pending_reviews=pending_count,
        high_priority_reviews=high_priority_count,
        avg_pending_age_hours=avg_age,
        verified_sessions=verified_count,
        flagged_sessions=flagged_count,
        verification_percentage_change=14.0,
        battery_compliance_rate=compliance_rate,
        activity_7d=activity_7d,
        recent_audits=recent_audits,
    )


@router.get(
    "/athletes/directory",
    response_model=List[AthleteDirectoryItemResponse],
    summary="Get enriched athlete roster for directory view",
)
def get_athlete_directory(
    sport: Optional[str] = Query(None),
    search: Optional[str] = Query(None),
    current_user: User = Depends(require_coach_or_admin),
    db: Session = Depends(get_db),
) -> List[AthleteDirectoryItemResponse]:
    if current_user.role == "admin":
        athletes = db.query(User).filter(User.role == "athlete").all()
    else:
        assignments = db.query(CoachAthleteAssignment).filter(
            CoachAthleteAssignment.coach_id == current_user.id,
            CoachAthleteAssignment.is_active == True,
        ).all()
        assigned_ids = [a.athlete_id for a in assignments]
        athletes = db.query(User).filter(User.id.in_(assigned_ids)).all() if assigned_ids else []

    camp_map = {
        "Athletics": "Patiala NCOE",
        "Boxing": "Rohtak NCOE",
        "Wrestling": "Bhopal NCOE",
        "Badminton": "Bangalore NCOE",
    }
    disc_map = {
        "Athletics": "100m / 200m Sprints",
        "Boxing": "Welterweight (67kg)",
        "Wrestling": "Freestyle (74kg)",
        "Badminton": "Singles (National Pool)",
    }
    tier_map = {
        "Athletics": "Sprint / Power Tier-1",
        "Boxing": "Explosive Power Tier-2",
        "Wrestling": "Combat Strength Tier-1",
        "Badminton": "Agility / Speed Tier-1",
    }

    results = []
    for a in athletes:
        if search:
            q = search.lower()
            if q not in a.id.lower() and q not in (a.full_name or "").lower():
                continue
        if sport and sport.lower() != "all" and (a.primary_sport or "").lower() != sport.lower():
            continue

        sessions = (
            db.query(AssessmentSession)
            .filter(AssessmentSession.user_id == a.id)
            .order_by(AssessmentSession.created_at.desc())
            .all()
        )
        distinct_tests = len({s.test_id for s in sessions})
        compliance_pct = round(min(100.0, (distinct_tests / 6.0) * 100.0), 1)

        pending_count = sum(1 for s in sessions if s.verification_status in ("client_reported", "under_review"))
        has_flag = any(s.verification_status == "under_review" for s in sessions)
        review_status = "flagged" if has_flag else ("pending" if pending_count > 0 else "verified")

        latest_s = sessions[0] if sessions else None
        latest_test_name = latest_s.test_id.replace("_", " ").title() if latest_s else None
        latest_score_str = (
            f"{latest_s.raw_score}s"
            if latest_s and "sprint" in latest_s.test_id
            else (f"{int(latest_s.raw_score)} reps" if latest_s and latest_s.raw_score else None)
        )

        sport_name = a.primary_sport or "Athletics"
        results.append(
            AthleteDirectoryItemResponse(
                id=a.id,
                full_name=a.full_name or a.id,
                gender=a.gender or "male",
                age=float(a.age) if a.age else 18.0,
                primary_sport=sport_name,
                discipline=disc_map.get(sport_name, "General Assessment"),
                camp=camp_map.get(sport_name, "Patiala NCOE"),
                level="U-19 Junior National",
                completed_tests_count=distinct_tests,
                total_battery_tests=6,
                compliance_percentage=compliance_pct,
                latest_assessment_test=latest_test_name,
                latest_assessment_score=latest_score_str,
                latest_assessment_date=latest_s.created_at if latest_s else None,
                review_status=review_status,
                pending_reviews_count=pending_count,
                performance_tier=tier_map.get(sport_name, "General Tier-1"),
            )
        )
    return results


@router.get(
    "/athletes/{athlete_id}/profile",
    response_model=AthleteProfileResponse,
    summary="Get full athlete dossier profile with battery metrics",
)
def get_athlete_profile(
    athlete_id: str,
    current_user: User = Depends(require_coach_or_admin),
    db: Session = Depends(get_db),
) -> AthleteProfileResponse:
    if not check_coach_access_to_athlete(current_user, athlete_id, db):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Forbidden: You are not authorized to view this athlete.",
        )

    athlete = db.query(User).filter(User.id == athlete_id).first()
    if not athlete:
        raise HTTPException(status_code=404, detail="Athlete not found")

    sessions = (
        db.query(AssessmentSession)
        .filter(AssessmentSession.user_id == athlete_id)
        .order_by(AssessmentSession.created_at.desc())
        .all()
    )
    distinct_tests = len({s.test_id for s in sessions})
    compliance_pct = round(min(100.0, (distinct_tests / 6.0) * 100.0), 1)
    pending_count = sum(1 for s in sessions if s.verification_status in ("client_reported", "under_review"))

    bmi = None
    if athlete.height_cm and athlete.weight_kg:
        h_m = athlete.height_cm / 100.0
        bmi = round(athlete.weight_kg / (h_m * h_m), 1)

    recent_resps = []
    for s in sessions:
        audits = (
            db.query(VerificationAudit)
            .filter(VerificationAudit.session_id == s.id)
            .order_by(VerificationAudit.created_at.desc())
            .all()
        )
        audit_resps = [
            VerificationAuditResponse(
                id=a.id,
                session_id=a.session_id,
                reviewer_id=a.reviewer_id,
                reviewer_name=db.query(User.full_name).filter(User.id == a.reviewer_id).scalar() or a.reviewer_id,
                previous_status=a.previous_status,
                new_status=a.new_status,
                decision_reason=a.decision_reason,
                verified_score=a.verified_score,
                notes=a.notes,
                created_at=a.created_at,
            )
            for a in audits
        ]
        video_playback = f"/api/v1/assessments/sessions/{s.id}/video" if s.video_upload_status == "uploaded" else None
        recent_resps.append(
            CoachSessionDetailResponse(
                id=s.id,
                user_id=s.user_id,
                athlete_name=athlete.full_name,
                athlete_email=athlete.email,
                test_id=s.test_id,
                client_session_id=s.client_session_id,
                raw_score=s.raw_score,
                rep_count=s.rep_count,
                valid_reps=s.valid_reps,
                invalid_reps=s.invalid_reps,
                duration_seconds=s.duration_seconds,
                feedback=s.feedback,
                client_metadata=s.client_metadata,
                telemetry_history=s.telemetry_history,
                video_uri=s.video_uri,
                video_upload_status=s.video_upload_status,
                video_file_size=s.video_file_size,
                video_mime_type=s.video_mime_type,
                video_playback_url=video_playback,
                verification_status=s.verification_status,
                client_timestamp=s.client_timestamp,
                created_at=s.created_at,
                audits=audit_resps,
            )
        )

    radar = {
        "speed": 94.0 if athlete.primary_sport == "Athletics" else 82.0,
        "explosive_power": 91.0,
        "muscular_endurance": 86.0,
        "agility_cod": 84.0,
        "flexibility": 78.0,
        "core_stability": 89.0,
    }

    return AthleteProfileResponse(
        id=athlete.id,
        full_name=athlete.full_name or athlete.id,
        email=athlete.email,
        gender=athlete.gender or "male",
        age=float(athlete.age) if athlete.age else 18.4,
        height_cm=athlete.height_cm or 181.0,
        weight_kg=athlete.weight_kg or 72.5,
        bmi=bmi or 22.1,
        primary_sport=athlete.primary_sport or "Athletics",
        discipline="100m / 200m Sprints" if athlete.primary_sport == "Athletics" else "General Assessment",
        camp="Patiala NCOE",
        level="U-19 Junior National",
        tier="Active National Talent Pool - Tier 1",
        completed_tests_count=distinct_tests,
        total_battery_tests=6,
        compliance_percentage=compliance_pct,
        pending_reviews_count=pending_count,
        recent_sessions=recent_resps,
        radar_metrics=radar,
    )


@router.get(
    "/sessions",
    response_model=List[CoachSessionDetailResponse],
    summary="List assessment sessions for review",
)
def list_sessions_for_coach(
    verification_status: Optional[str] = Query(None, description="Filter: client_reported, under_review, verified, rejected"),
    athlete_id: Optional[str] = Query(None, description="Filter by athlete ID"),
    test_id: Optional[str] = Query(None, description="Filter by test ID"),
    limit: int = Query(50, ge=1, le=100),
    offset: int = Query(0, ge=0),
    current_user: User = Depends(require_coach_or_admin),
    db: Session = Depends(get_db),
) -> List[CoachSessionDetailResponse]:
    """
    Retrieves assessment sessions visible to this coach (scoped to assigned athletes).
    """
    query = db.query(AssessmentSession).join(User, AssessmentSession.user_id == User.id)

    # Scoping: If not admin, restrict to athletes assigned to this coach
    if current_user.role != "admin":
        assigned_athlete_ids = [
            a.athlete_id
            for a in db.query(CoachAthleteAssignment)
            .filter(
                CoachAthleteAssignment.coach_id == current_user.id,
                CoachAthleteAssignment.is_active == True,
            )
            .all()
        ]
        query = query.filter(AssessmentSession.user_id.in_(assigned_athlete_ids))

    if athlete_id:
        query = query.filter(AssessmentSession.user_id == athlete_id)
    if test_id:
        query = query.filter(AssessmentSession.test_id == test_id)
    if verification_status:
        query = query.filter(AssessmentSession.verification_status == verification_status)

    sessions = (
        query.order_by(AssessmentSession.created_at.desc())
        .offset(offset)
        .limit(limit)
        .all()
    )

    results = []
    for s in sessions:
        athlete = db.query(User).filter(User.id == s.user_id).first()
        audits = (
            db.query(VerificationAudit)
            .filter(VerificationAudit.session_id == s.id)
            .order_by(VerificationAudit.created_at.desc())
            .all()
        )
        audit_resps = [
            VerificationAuditResponse(
                id=a.id,
                session_id=a.session_id,
                reviewer_id=a.reviewer_id,
                reviewer_name=(
                    db.query(User.full_name).filter(User.id == a.reviewer_id).scalar()
                    or a.reviewer_id
                ),
                previous_status=a.previous_status,
                new_status=a.new_status,
                decision_reason=a.decision_reason,
                verified_score=a.verified_score,
                notes=a.notes,
                created_at=a.created_at,
            )
            for a in audits
        ]

        video_playback = f"/api/v1/assessments/sessions/{s.id}/video" if s.video_upload_status == "uploaded" else None
        results.append(
            CoachSessionDetailResponse(
                id=s.id,
                user_id=s.user_id,
                athlete_name=athlete.full_name if athlete else None,
                athlete_email=athlete.email if athlete else None,
                test_id=s.test_id,
                client_session_id=s.client_session_id,
                raw_score=s.raw_score,
                rep_count=s.rep_count,
                valid_reps=s.valid_reps,
                invalid_reps=s.invalid_reps,
                duration_seconds=s.duration_seconds,
                feedback=s.feedback,
                client_metadata=s.client_metadata,
                telemetry_history=s.telemetry_history,
                video_uri=s.video_uri,
                video_upload_status=s.video_upload_status,
                video_file_size=s.video_file_size,
                video_mime_type=s.video_mime_type,
                video_playback_url=video_playback,
                verification_status=s.verification_status,
                client_timestamp=s.client_timestamp,
                created_at=s.created_at,
                audits=audit_resps,
            )
        )
    return results


@router.get(
    "/sessions/{session_id}",
    response_model=CoachSessionDetailResponse,
    summary="Get single assessment session with measurements and audit trail",
)
def get_coach_session_detail(
    session_id: str,
    current_user: User = Depends(require_coach_or_admin),
    db: Session = Depends(get_db),
) -> CoachSessionDetailResponse:
    """
    Retrieves full trial measurements and audit trail for review.
    Enforces that coach is assigned to athlete.
    """
    session = db.query(AssessmentSession).filter(AssessmentSession.id == session_id).first()
    if not session:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Assessment session '{session_id}' not found.",
        )

    if not check_coach_access_to_athlete(current_user, session.user_id, db):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Forbidden: You are not authorized to access assessments for this athlete.",
        )

    athlete = db.query(User).filter(User.id == session.user_id).first()
    audits = (
        db.query(VerificationAudit)
        .filter(VerificationAudit.session_id == session.id)
        .order_by(VerificationAudit.created_at.desc())
        .all()
    )

    audit_resps = [
        VerificationAuditResponse(
            id=a.id,
            session_id=a.session_id,
            reviewer_id=a.reviewer_id,
            reviewer_name=(
                db.query(User.full_name).filter(User.id == a.reviewer_id).scalar()
                or a.reviewer_id
            ),
            previous_status=a.previous_status,
            new_status=a.new_status,
            decision_reason=a.decision_reason,
            verified_score=a.verified_score,
            notes=a.notes,
            created_at=a.created_at,
        )
        for a in audits
    ]

    video_playback = f"/api/v1/assessments/sessions/{session.id}/video" if session.video_upload_status == "uploaded" else None
    return CoachSessionDetailResponse(
        id=session.id,
        user_id=session.user_id,
        athlete_name=athlete.full_name if athlete else None,
        athlete_email=athlete.email if athlete else None,
        test_id=session.test_id,
        client_session_id=session.client_session_id,
        raw_score=session.raw_score,
        rep_count=session.rep_count,
        valid_reps=session.valid_reps,
        invalid_reps=session.invalid_reps,
        duration_seconds=session.duration_seconds,
        feedback=session.feedback,
        client_metadata=session.client_metadata,
        telemetry_history=session.telemetry_history,
        video_uri=session.video_uri,
        video_upload_status=session.video_upload_status,
        video_file_size=session.video_file_size,
        video_mime_type=session.video_mime_type,
        video_playback_url=video_playback,
        verification_status=session.verification_status,
        client_timestamp=session.client_timestamp,
        created_at=session.created_at,
        audits=audit_resps,
    )


@router.post(
    "/sessions/{session_id}/verify",
    response_model=CoachSessionDetailResponse,
    summary="Record coach or referee verification decision",
)
def record_verification_decision(
    session_id: str,
    payload: VerificationDecisionRequest,
    current_user: User = Depends(require_coach_or_admin),
    db: Session = Depends(get_db),
) -> CoachSessionDetailResponse:
    """
    Submits a coach verification decision on an assessment trial.
    
    Security & Integrity Invariants:
      1. Reviewer identity is bound strictly to authenticated current_user.
      2. Athletes cannot verify their own sessions.
      3. Coach must have an active assignment to the athlete.
      4. Creates an immutable VerificationAudit record.
      5. Original raw measurements are strictly preserved.
    """
    session = db.query(AssessmentSession).filter(AssessmentSession.id == session_id).first()
    if not session:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Assessment session '{session_id}' not found.",
        )

    # Invariant 1: Athlete self-verification rejection
    if session.user_id == current_user.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Forbidden: Athletes are prohibited from verifying their own assessment sessions.",
        )

    # Invariant 2: Scoped authorization check
    if not check_coach_access_to_athlete(current_user, session.user_id, db):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Forbidden: You are not authorized to verify assessments for this athlete.",
        )

    # Invariant 3: Idempotent duplicate check
    if session.verification_status == payload.status:
        latest_audit = (
            db.query(VerificationAudit)
            .filter(
                VerificationAudit.session_id == session.id,
                VerificationAudit.reviewer_id == current_user.id,
            )
            .order_by(VerificationAudit.created_at.desc())
            .first()
        )
        if (
            latest_audit
            and latest_audit.decision_reason == payload.decision_reason
            and latest_audit.verified_score == payload.verified_score
            and (latest_audit.notes or None) == (payload.notes or None)
        ):
            # Identical verification already committed
            return get_coach_session_detail(session_id, current_user, db)

    previous_status = session.verification_status

    # Create immutable audit record
    audit_entry = VerificationAudit(
        id=str(uuid.uuid4()),
        session_id=session.id,
        reviewer_id=current_user.id,
        previous_status=previous_status,
        new_status=payload.status,
        decision_reason=payload.decision_reason,
        verified_score=payload.verified_score,
        notes=payload.notes,
        created_at=datetime.now(timezone.utc),
    )
    db.add(audit_entry)

    # Update session status
    session.verification_status = payload.status
    session.updated_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(session)

    return get_coach_session_detail(session_id, current_user, db)


@router.get(
    "/sessions/{session_id}/audits",
    response_model=List[VerificationAuditResponse],
    summary="View verification audit trail for an assessment session",
)
def get_session_audit_trail(
    session_id: str,
    current_user: User = Depends(require_coach_or_admin),
    db: Session = Depends(get_db),
) -> List[VerificationAuditResponse]:
    """
    Returns chronological audit trail of all referee/coach decisions for a session.
    """
    session = db.query(AssessmentSession).filter(AssessmentSession.id == session_id).first()
    if not session:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Assessment session '{session_id}' not found.",
        )

    if not check_coach_access_to_athlete(current_user, session.user_id, db):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Forbidden: You are not authorized to view audits for this athlete.",
        )

    audits = (
        db.query(VerificationAudit)
        .filter(VerificationAudit.session_id == session.id)
        .order_by(VerificationAudit.created_at.desc())
        .all()
    )

    return [
        VerificationAuditResponse(
            id=a.id,
            session_id=a.session_id,
            reviewer_id=a.reviewer_id,
            reviewer_name=(
                db.query(User.full_name).filter(User.id == a.reviewer_id).scalar()
                or a.reviewer_id
            ),
            previous_status=a.previous_status,
            new_status=a.new_status,
            decision_reason=a.decision_reason,
            verified_score=a.verified_score,
            notes=a.notes,
            created_at=a.created_at,
        )
        for a in audits
    ]
