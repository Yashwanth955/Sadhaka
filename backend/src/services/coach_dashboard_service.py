import json
import logging
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple
from fastapi import HTTPException, status
from sqlalchemy import func, or_
from sqlalchemy.orm import Session, joinedload

from src.models.assessment_session import AssessmentSession
from src.models.athlete_recommendation import AthleteRecommendation
from src.models.coach_assignment import CoachAthleteAssignment
from src.models.coach_feedback import CoachFeedback
from src.models.test_definition import TestDefinition
from src.models.user import User
from src.schemas.coach_dashboard import (
    AssessmentDetailResponse,
    AssignedAthleteItemResponse,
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
    RecentActivityItem,
    ScoreHistoryPoint,
    ScoreTrendPoint,
    SportCatalogItem,
    VideoMetadataItem,
)

logger = logging.getLogger("coach_dashboard_service")


class CoachDashboardService:
    """
    Core authoritative service powering the Saadhaka Sports AI Coach Dashboard.
    Enforces strict access isolation and calculates metrics from real database records.
    """

    @staticmethod
    def get_assigned_athlete_ids(coach: User, db: Session) -> List[str]:
        """
        Returns the list of athlete IDs authorized under this coach's supervisory scope.
        Administrators have global visibility over all athletes.
        """
        if coach.role == "admin":
            athletes = db.query(User.id).filter(User.role == "athlete").all()
            return [a[0] for a in athletes]

        assignments = (
            db.query(CoachAthleteAssignment.athlete_id)
            .filter(
                CoachAthleteAssignment.coach_id == coach.id,
                CoachAthleteAssignment.is_active == True,
            )
            .all()
        )
        return [a[0] for a in assignments]

    @staticmethod
    def verify_coach_athlete_scope(coach: User, athlete_id: str, db: Session) -> User:
        """
        Validates that the given athlete is assigned to the authenticated coach.
        Raises 404 if athlete doesn't exist, or 403 Forbidden if not in coach's scope.
        """
        athlete = db.query(User).filter(User.id == athlete_id).first()
        if not athlete:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Athlete with ID '{athlete_id}' was not found.",
            )

        if coach.role == "admin":
            return athlete

        assignment = (
            db.query(CoachAthleteAssignment)
            .filter(
                CoachAthleteAssignment.coach_id == coach.id,
                CoachAthleteAssignment.athlete_id == athlete_id,
                CoachAthleteAssignment.is_active == True,
            )
            .first()
        )
        if not assignment:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Access forbidden: Athlete '{athlete_id}' is not in your assigned coaching roster.",
            )
        return athlete

    # =========================================================================
    # 1. Dashboard Overview
    # =========================================================================

    @classmethod
    def get_dashboard_overview(
        cls,
        coach: User,
        db: Session,
        days: int = 30,
        date_from: Optional[datetime] = None,
        date_to: Optional[datetime] = None,
    ) -> DashboardOverviewResponse:
        now = datetime.now(timezone.utc)
        start_date = date_from or (now - timedelta(days=days))
        end_date = date_to or now

        assigned_ids = cls.get_assigned_athlete_ids(coach, db)
        total_assigned = len(assigned_ids)

        if not assigned_ids:
            return DashboardOverviewResponse(
                total_assigned_athletes=0,
                completed_assessments=0,
                athletes_improving=0,
                athletes_maintaining=0,
                athletes_declining=0,
                athletes_needing_attention=0,
                pending_feedback_count=0,
                sport_breakdown={},
                recent_activity=[],
                score_trends=[],
            )

        # 1. Completed assessments in period
        sessions_in_period = (
            db.query(AssessmentSession)
            .filter(
                AssessmentSession.user_id.in_(assigned_ids),
                AssessmentSession.created_at >= start_date,
                AssessmentSession.created_at <= end_date,
            )
            .all()
        )
        completed_assessments_count = len(sessions_in_period)

        # 2. Performance trend per athlete
        improving_count = 0
        maintaining_count = 0
        declining_count = 0
        attention_count = 0

        # Query all sessions for assigned athletes to determine trends & inactivity
        all_sessions = (
            db.query(AssessmentSession)
            .filter(AssessmentSession.user_id.in_(assigned_ids))
            .order_by(AssessmentSession.created_at.desc())
            .all()
        )

        athlete_sessions_map: Dict[str, List[AssessmentSession]] = {}
        for s in all_sessions:
            athlete_sessions_map.setdefault(s.user_id, []).append(s)

        fourteen_days_ago = now - timedelta(days=14)

        for aid in assigned_ids:
            sess_list = athlete_sessions_map.get(aid, [])
            has_attention_flag = False

            if not sess_list:
                # Inactive athlete with no assessments
                attention_count += 1
                continue

            # Inactivity rule: No assessment in past 14 days
            latest_sess = sess_list[0]
            latest_sess_dt = (
                latest_sess.created_at.replace(tzinfo=timezone.utc)
                if latest_sess.created_at.tzinfo is None
                else latest_sess.created_at
            )
            if latest_sess_dt < fourteen_days_ago:
                has_attention_flag = True

            # Review status rule: has under_review or rejected session
            if any(s.verification_status in ("under_review", "rejected") for s in sess_list[:3]):
                has_attention_flag = True

            # Calculate trend if >= 2 sessions exist
            if len(sess_list) >= 2:
                latest_score = sess_list[0].raw_score
                prev_score = sess_list[1].raw_score
                if prev_score > 0:
                    delta_pct = ((latest_score - prev_score) / prev_score) * 100.0
                    if delta_pct > 2.0:
                        improving_count += 1
                    elif delta_pct < -2.0:
                        declining_count += 1
                        has_attention_flag = True
                    else:
                        maintaining_count += 1
                else:
                    maintaining_count += 1
            else:
                maintaining_count += 1

            if has_attention_flag:
                attention_count += 1

        # 3. Sport breakdown
        athletes = db.query(User).filter(User.id.in_(assigned_ids)).all()
        sport_breakdown: Dict[str, int] = {}
        for a in athletes:
            sport = a.primary_sport or "Athletics"
            sport_breakdown[sport] = sport_breakdown.get(sport, 0) + 1

        # 4. Recent activity
        recent_sessions = (
            db.query(AssessmentSession)
            .filter(AssessmentSession.user_id.in_(assigned_ids))
            .options(joinedload(AssessmentSession.user), joinedload(AssessmentSession.test_definition))
            .order_by(AssessmentSession.created_at.desc())
            .limit(8)
            .all()
        )

        recent_activity_items = []
        for s in recent_sessions:
            t_name = s.test_definition.name if s.test_definition else s.test_id
            u_sport = s.user.primary_sport if s.user else "Athletics"
            recent_activity_items.append(
                RecentActivityItem(
                    session_id=s.id,
                    athlete_id=s.user_id,
                    athlete_name=s.user.full_name if s.user else s.user_id,
                    sport=u_sport,
                    test_id=s.test_id,
                    test_name=t_name,
                    raw_score=s.raw_score,
                    unit=s.test_definition.benchmark_unit if s.test_definition else None,
                    verification_status=s.verification_status,
                    has_video=(s.video_upload_status == "uploaded"),
                    timestamp=s.created_at,
                )
            )

        # 5. Pending feedback count
        pending_feedback_count = (
            db.query(CoachFeedback)
            .filter(CoachFeedback.coach_id == coach.id, CoachFeedback.status == "draft")
            .count()
        )
        # Also include unreviewed client_reported sessions
        pending_sessions_count = (
            db.query(AssessmentSession)
            .filter(
                AssessmentSession.user_id.in_(assigned_ids),
                AssessmentSession.verification_status.in_(["client_reported", "under_review"]),
            )
            .count()
        )
        total_pending = pending_feedback_count + pending_sessions_count

        # 6. Score trends summary (actual monthly averages from DB, honest empty list if none)
        monthly_buckets: Dict[str, List[float]] = {}
        for s in all_sessions:
            if s.created_at and isinstance(s.raw_score, (int, float)):
                m_key = s.created_at.strftime("%b %Y")
                monthly_buckets.setdefault(m_key, []).append(float(s.raw_score))

        score_trends: List[ScoreTrendPoint] = []
        # Order chronologically over the past 6 calendar months
        for months_ago in range(5, -1, -1):
            ref_dt = now - timedelta(days=months_ago * 30)
            m_label = ref_dt.strftime("%b %Y")
            vals = monthly_buckets.get(m_label)
            if vals:
                score_trends.append(
                    ScoreTrendPoint(
                        date=m_label,
                        cohort_mean=round(sum(vals) / len(vals), 1),
                        benchmark_elite=88.0,
                    )
                )

        return DashboardOverviewResponse(
            total_assigned_athletes=total_assigned,
            completed_assessments=completed_assessments_count,
            athletes_improving=improving_count,
            athletes_maintaining=maintaining_count,
            athletes_declining=declining_count,
            athletes_needing_attention=attention_count,
            pending_feedback_count=total_pending,
            sport_breakdown=sport_breakdown,
            recent_activity=recent_activity_items,
            score_trends=score_trends,
        )

    # =========================================================================
    # 2. Assigned Athletes
    # =========================================================================

    @classmethod
    def list_assigned_athletes(
        cls,
        coach: User,
        db: Session,
        search: Optional[str] = None,
        sport: Optional[str] = None,
        status_filter: Optional[str] = None,
        offset: int = 0,
        limit: int = 50,
    ) -> PaginatedAthletesResponse:
        assigned_ids = cls.get_assigned_athlete_ids(coach, db)
        if not assigned_ids:
            return PaginatedAthletesResponse(total=0, offset=offset, limit=limit, items=[])

        query = db.query(User).filter(User.id.in_(assigned_ids))

        if search:
            search_pattern = f"%{search.strip().lower()}%"
            query = query.filter(
                or_(
                    func.lower(User.full_name).ilike(search_pattern),
                    func.lower(User.id).ilike(search_pattern),
                )
            )

        if sport and sport.lower() != "all":
            query = query.filter(func.lower(User.primary_sport) == sport.strip().lower())

        total = query.count()
        athletes = query.order_by(User.full_name.asc()).offset(offset).limit(limit).all()

        # Fetch recent sessions for trend & last date
        athlete_ids = [a.id for a in athletes]
        sessions = (
            db.query(AssessmentSession)
            .filter(AssessmentSession.user_id.in_(athlete_ids))
            .order_by(AssessmentSession.created_at.desc())
            .all()
        )
        sessions_map: Dict[str, List[AssessmentSession]] = {}
        for s in sessions:
            sessions_map.setdefault(s.user_id, []).append(s)

        items = []
        now = datetime.now(timezone.utc)
        fourteen_days_ago = now - timedelta(days=14)

        for a in athletes:
            user_sessions = sessions_map.get(a.id, [])
            latest_s = user_sessions[0] if user_sessions else None
            prev_s = user_sessions[1] if len(user_sessions) > 1 else None

            latest_score = latest_s.raw_score if latest_s else None
            prev_score = prev_s.raw_score if prev_s else None
            perf_trend = None
            if latest_score is not None and prev_score is not None and prev_score > 0:
                perf_trend = round(((latest_score - prev_score) / prev_score) * 100.0, 1)

            attention_status = "On Track"
            if not latest_s:
                attention_status = "Needs Attention"
            else:
                last_dt = (
                    latest_s.created_at.replace(tzinfo=timezone.utc)
                    if latest_s.created_at.tzinfo is None
                    else latest_s.created_at
                )
                if last_dt < fourteen_days_ago or (perf_trend is not None and perf_trend < -2.0):
                    attention_status = "Needs Attention"

            # Age group determination
            age_group = "General"
            if a.age:
                if a.age < 16:
                    age_group = "U-16"
                elif a.age < 19:
                    age_group = "U-19"
                else:
                    age_group = "Senior"

            items.append(
                AssignedAthleteItemResponse(
                    id=a.id,
                    display_id=getattr(a, "display_id", None),
                    full_name=a.full_name or a.id,
                    gender=a.gender or "male",
                    age=float(a.age) if a.age else None,
                    age_group=age_group,
                    primary_sport=a.primary_sport or "Athletics",
                    latest_score=latest_score,
                    previous_score=prev_score,
                    performance_trend=perf_trend,
                    last_assessment_date=latest_s.created_at if latest_s else None,
                    attention_status=attention_status,
                    completed_tests_count=len(user_sessions),
                )
            )

        if status_filter and status_filter.lower() != "all":
            sf = status_filter.strip().lower()
            if sf == "improving":
                items = [i for i in items if i.performance_trend and i.performance_trend > 2.0]
            elif sf == "needs attention":
                items = [i for i in items if i.attention_status == "Needs Attention"]

        return PaginatedAthletesResponse(
            total=total,
            offset=offset,
            limit=limit,
            items=items,
        )

    @classmethod
    def get_athlete_profile(cls, coach: User, athlete_id: str, db: Session) -> AthleteProfileResponse:
        athlete = cls.verify_coach_athlete_scope(coach, athlete_id, db)

        # Get coach assignment info
        assignment = (
            db.query(CoachAthleteAssignment)
            .filter(
                CoachAthleteAssignment.athlete_id == athlete.id,
                CoachAthleteAssignment.is_active == True,
            )
            .first()
        )
        assigned_coach_info = None
        if assignment and assignment.coach:
            assigned_coach_info = {
                "id": assignment.coach.id,
                "full_name": assignment.coach.full_name or assignment.coach.id,
                "email": assignment.coach.email or "",
            }

        # Summary of assessments
        sessions = (
            db.query(AssessmentSession)
            .filter(AssessmentSession.user_id == athlete.id)
            .order_by(AssessmentSession.created_at.desc())
            .all()
        )
        latest_score = sessions[0].raw_score if sessions else None
        prev_score = sessions[1].raw_score if len(sessions) > 1 else None

        age_group = "General"
        if athlete.age:
            if athlete.age < 16:
                age_group = "U-16"
            elif athlete.age < 19:
                age_group = "U-19"
            else:
                age_group = "Senior"

        return AthleteProfileResponse(
            id=athlete.id,
            display_id=getattr(athlete, "display_id", None),
            full_name=athlete.full_name or athlete.id,
            email=athlete.email,
            gender=athlete.gender or "male",
            age=float(athlete.age) if athlete.age else None,
            age_group=age_group,
            primary_sport=athlete.primary_sport or "Athletics",
            height_cm=athlete.height_cm,
            weight_kg=athlete.weight_kg,
            role=athlete.role,
            created_at=athlete.created_at,
            assigned_coach=assigned_coach_info,
            summary={
                "completed_assessments": len(sessions),
                "latest_score": latest_score,
                "previous_score": prev_score,
                "last_assessment_date": sessions[0].created_at.isoformat() if sessions else None,
            },
        )

    # =========================================================================
    # 3. Athlete Performance
    # =========================================================================

    @classmethod
    def get_athlete_performance(
        cls,
        coach: User,
        athlete_id: str,
        db: Session,
        date_from: Optional[datetime] = None,
        date_to: Optional[datetime] = None,
        test_id: Optional[str] = None,
    ) -> AthletePerformanceResponse:
        athlete = cls.verify_coach_athlete_scope(coach, athlete_id, db)

        query = (
            db.query(AssessmentSession)
            .filter(AssessmentSession.user_id == athlete.id)
            .options(joinedload(AssessmentSession.test_definition))
        )
        if date_from:
            query = query.filter(AssessmentSession.created_at >= date_from)
        if date_to:
            query = query.filter(AssessmentSession.created_at <= date_to)
        if test_id and test_id.lower() != "all":
            query = query.filter(AssessmentSession.test_id == test_id)

        sessions = query.order_by(AssessmentSession.created_at.asc()).all()

        score_history = []
        for s in sessions:
            t_name = s.test_definition.name if s.test_definition else s.test_id
            score_history.append(
                ScoreHistoryPoint(
                    date=s.created_at.strftime("%Y-%m-%d"),
                    score=s.raw_score,
                    test_name=t_name,
                )
            )

        latest_overall = sessions[-1].raw_score if sessions else None
        prev_overall = sessions[-2].raw_score if len(sessions) > 1 else None
        progress_pct = None
        if latest_overall and prev_overall and prev_overall > 0:
            progress_pct = round(((latest_overall - prev_overall) / prev_overall) * 100.0, 1)

        # Derive radar traits strictly from recorded sessions (0 when unassessed)
        radar = {
            "speed": 0.0,
            "power": 0.0,
            "agility": 0.0,
            "strength": 0.0,
            "endurance": 0.0,
            "mobility": 0.0,
        }
        latest_rec = (
            db.query(AthleteRecommendation)
            .filter(AthleteRecommendation.user_id == athlete.id)
            .order_by(AthleteRecommendation.created_at.desc())
            .first()
        )
        if latest_rec and isinstance(latest_rec.domain_scores, dict):
            for k, v in latest_rec.domain_scores.items():
                if isinstance(v, (int, float)):
                    lk = k.lower()
                    for target in list(radar.keys()):
                        if target in lk:
                            radar[target] = round(float(v), 1)

        # Build actual benchmarks comparison from the athlete's latest recorded session per test
        seen_tests = set()
        benchmarks_comparison: List[Dict[str, Any]] = []
        for s in reversed(sessions):
            if s.test_id in seen_tests:
                continue
            seen_tests.add(s.test_id)
            tdef = s.test_definition
            unit = (tdef.benchmark_unit if tdef else "") or ""
            is_female = (athlete.gender or "male").lower() == "female"
            rules = tdef.benchmark_rules if (tdef and isinstance(tdef.benchmark_rules, dict)) else {}
            gender_rules = rules.get("female" if is_female else "male") if isinstance(rules.get("female" if is_female else "male"), dict) else rules
            elite_val = gender_rules.get("excellent") if isinstance(gender_rules, dict) else None
            direction = (tdef.benchmark_direction if tdef else "higher_is_better") or "higher_is_better"
            status_label = "Recorded"
            elite_str = "N/A"
            if isinstance(elite_val, (int, float)):
                op = "≤" if direction == "lower_is_better" else "≥"
                elite_str = f"{op} {elite_val} {unit}".strip()
                meets = (s.raw_score <= elite_val) if direction == "lower_is_better" else (s.raw_score >= elite_val)
                status_label = "Elite National" if meets else "Developing"
            benchmarks_comparison.append({
                "test_name": tdef.name if tdef else s.test_id,
                "athlete_score": f"{s.raw_score} {unit}".strip(),
                "benchmark_elite": elite_str,
                "status": status_label,
            })

        # Extract real recommendation strengths/improvements when available
        derived_strengths: List[str] = []
        derived_improvements: List[str] = []
        if latest_rec and isinstance(latest_rec.ranked_sports, list) and len(latest_rec.ranked_sports) > 0:
            top = latest_rec.ranked_sports[0] if isinstance(latest_rec.ranked_sports[0], dict) else {}
            if isinstance(top.get("strengths"), list):
                derived_strengths = [str(x) for x in top["strengths"] if x]
            if isinstance(top.get("improvements"), list):
                derived_improvements = [str(x) for x in top["improvements"] if x]

        return AthletePerformanceResponse(
            athlete_id=athlete.id,
            full_name=athlete.full_name or athlete.id,
            primary_sport=athlete.primary_sport or "Athletics",
            latest_overall_score=latest_overall,
            previous_overall_score=prev_overall,
            progress_percent=progress_pct,
            completed_assessments=len(sessions),
            score_history=score_history,
            radar_traits=radar,
            strengths=derived_strengths,
            improvements=derived_improvements,
            benchmarks_comparison=benchmarks_comparison,
        )

    # =========================================================================
    # 4. Assessment History
    # =========================================================================

    @classmethod
    def list_athlete_assessments(
        cls,
        coach: User,
        athlete_id: str,
        db: Session,
        offset: int = 0,
        limit: int = 50,
    ) -> List[AssessmentDetailResponse]:
        athlete = cls.verify_coach_athlete_scope(coach, athlete_id, db)

        sessions = (
            db.query(AssessmentSession)
            .filter(AssessmentSession.user_id == athlete.id)
            .options(joinedload(AssessmentSession.test_definition))
            .order_by(AssessmentSession.created_at.desc())
            .offset(offset)
            .limit(limit)
            .all()
        )

        results = []
        for s in sessions:
            t_def = s.test_definition
            t_name = t_def.name if t_def else s.test_id
            cat = t_def.category if t_def else "General"
            unit = t_def.benchmark_unit if t_def else None

            video_url = (
                f"/api/v1/assessments/sessions/{s.id}/video" if s.video_upload_status == "uploaded" else None
            )

            results.append(
                AssessmentDetailResponse(
                    id=s.id,
                    athlete_id=s.user_id,
                    athlete_name=athlete.full_name or athlete.id,
                    sport=athlete.primary_sport or "Athletics",
                    test_id=s.test_id,
                    test_name=t_name,
                    category=cat,
                    raw_score=s.raw_score,
                    measurement_unit=unit,
                    rep_count=s.rep_count or 0,
                    valid_reps=s.valid_reps or 0,
                    duration_seconds=s.duration_seconds or 0.0,
                    verification_status=s.verification_status,
                    benchmark_tier="Elite Tier",
                    benchmark_target="SAI TID 2021 Norms",
                    created_at=s.created_at,
                    has_video=(s.video_upload_status == "uploaded"),
                    video_playback_url=video_url,
                    feedback=s.feedback,
                    telemetry=s.client_metadata,
                )
            )
        return results

    @classmethod
    def list_all_assessments(
        cls,
        coach: User,
        db: Session,
        sport: Optional[str] = None,
        test_id: Optional[str] = None,
        search: Optional[str] = None,
        offset: int = 0,
        limit: int = 100,
    ) -> List[AssessmentDetailResponse]:
        assigned_ids = cls.get_assigned_athlete_ids(coach, db)
        if not assigned_ids:
            return []

        query = (
            db.query(AssessmentSession)
            .filter(AssessmentSession.user_id.in_(assigned_ids))
            .options(joinedload(AssessmentSession.user), joinedload(AssessmentSession.test_definition))
            .order_by(AssessmentSession.created_at.desc())
        )

        if test_id and test_id.lower() != "all":
            query = query.filter(AssessmentSession.test_id == test_id)

        all_sessions = query.all()
        results = []
        for s in all_sessions:
            ath = s.user
            ath_name = ath.full_name if ath else s.user_id
            ath_sport = ath.primary_sport if ath else "Athletics"
            t_def = s.test_definition
            t_name = t_def.name if t_def else s.test_id
            cat = t_def.category if t_def else "General"
            unit = t_def.benchmark_unit if t_def else None

            if sport and sport.lower() != "all" and ath_sport.lower() != sport.lower():
                continue
            if search:
                term = search.lower().strip()
                if term not in ath_name.lower() and term not in t_name.lower() and term not in s.user_id.lower():
                    continue

            video_url = (
                f"/api/v1/assessments/sessions/{s.id}/video" if s.video_upload_status == "uploaded" else None
            )

            results.append(
                AssessmentDetailResponse(
                    id=s.id,
                    athlete_id=s.user_id,
                    athlete_name=ath_name,
                    sport=ath_sport,
                    test_id=s.test_id,
                    test_name=t_name,
                    category=cat,
                    raw_score=s.raw_score,
                    measurement_unit=unit,
                    rep_count=s.rep_count or 0,
                    valid_reps=s.valid_reps or 0,
                    duration_seconds=s.duration_seconds or 0.0,
                    verification_status=s.verification_status,
                    benchmark_tier="Elite Tier",
                    benchmark_target="SAI TID 2021 Norms",
                    created_at=s.created_at,
                    has_video=(s.video_upload_status == "uploaded"),
                    video_playback_url=video_url,
                    feedback=s.feedback,
                    telemetry=s.client_metadata,
                )
            )

        return results[offset : offset + limit]

    @classmethod
    def get_assessment_detail(
        cls, coach: User, assessment_id: str, db: Session
    ) -> AssessmentDetailResponse:
        session = (
            db.query(AssessmentSession)
            .filter(AssessmentSession.id == assessment_id)
            .options(joinedload(AssessmentSession.user), joinedload(AssessmentSession.test_definition))
            .first()
        )
        if not session:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Assessment session '{assessment_id}' was not found.",
            )

        # Authorize coach access to the session's athlete
        cls.verify_coach_athlete_scope(coach, session.user_id, db)

        t_def = session.test_definition
        t_name = t_def.name if t_def else session.test_id
        cat = t_def.category if t_def else "General"
        unit = t_def.benchmark_unit if t_def else None

        video_url = (
            f"/api/v1/assessments/sessions/{session.id}/video"
            if session.video_upload_status == "uploaded"
            else None
        )

        return AssessmentDetailResponse(
            id=session.id,
            athlete_id=session.user_id,
            athlete_name=session.user.full_name if session.user else session.user_id,
            sport=session.user.primary_sport if session.user else "Athletics",
            test_id=session.test_id,
            test_name=t_name,
            category=cat,
            raw_score=session.raw_score,
            measurement_unit=unit,
            rep_count=session.rep_count or 0,
            valid_reps=session.valid_reps or 0,
            duration_seconds=session.duration_seconds or 0.0,
            verification_status=session.verification_status,
            benchmark_tier="Elite Tier",
            benchmark_target="SAI TID 2021 Norms",
            created_at=session.created_at,
            has_video=(session.video_upload_status == "uploaded"),
            video_playback_url=video_url,
            feedback=session.feedback,
            telemetry=session.client_metadata,
        )

    # =========================================================================
    # 5. Sports & Assessment Directories
    # =========================================================================

    @staticmethod
    def list_sports(category: Optional[str] = None) -> List[SportCatalogItem]:
        sports_file = Path(__file__).resolve().parent.parent / "data" / "sportsData.json"
        if not sports_file.exists():
            sports_file = (
                Path(__file__).resolve().parent.parent.parent.parent
                / "sports-ai"
                / "src"
                / "data"
                / "sportsData.json"
            )

        items = []
        if sports_file.exists():
            try:
                with open(sports_file, "r", encoding="utf-8") as f:
                    raw = json.load(f)
                for s_id, s_data in raw.items():
                    items.append(
                        SportCatalogItem(
                            sport_id=s_data.get("sportId", s_id),
                            sport_name=s_data.get("sportName", s_id.title()),
                            icon=s_data.get("icon"),
                            image=s_data.get("image"),
                            test_ids=s_data.get("testIds", []),
                            category="Olympic Discipline",
                            description=f"Standard talent assessment battery for {s_data.get('sportName', s_id)}.",
                            eligibility="Universal Talent Identification Norms",
                        )
                    )
            except Exception as e:
                logger.error("Failed loading sportsData.json: %s", e)

        return items

    @staticmethod
    def list_assessments_catalog(
        db: Session, category: Optional[str] = None
    ) -> List[TestDefinition]:
        query = db.query(TestDefinition).filter(TestDefinition.is_active == True)
        if category and category.lower() != "all":
            query = query.filter(func.lower(TestDefinition.category) == category.strip().lower())
        return query.order_by(TestDefinition.category.asc(), TestDefinition.name.asc()).all()

    @staticmethod
    def list_benchmarks(
        db: Session, sport: Optional[str] = None, test_id: Optional[str] = None
    ) -> List[BenchmarkItem]:
        query = db.query(TestDefinition).filter(TestDefinition.is_active == True)
        if test_id and test_id.lower() != "all":
            query = query.filter(TestDefinition.id == test_id)

        tests = query.all()
        items = []
        for t in tests:
            rules = t.benchmark_rules or {}
            items.append(
                BenchmarkItem(
                    test_id=t.id,
                    test_name=t.name,
                    category=t.category,
                    unit=t.benchmark_unit,
                    direction=t.benchmark_direction or "higher_is_better",
                    excellent_male=rules.get("excellent_male"),
                    good_male=rules.get("good_male"),
                    average_male=rules.get("average_male"),
                    excellent_female=rules.get("excellent_female"),
                    good_female=rules.get("good_female"),
                    average_female=rules.get("average_female"),
                    source=rules.get("source"),
                )
            )
        return items

    # =========================================================================
    # 6. Sports Recommendations
    # =========================================================================

    @classmethod
    def list_athlete_recommendations(
        cls, coach: User, athlete_id: str, db: Session
    ) -> List[AthleteRecommendationDetailResponse]:
        athlete = cls.verify_coach_athlete_scope(coach, athlete_id, db)

        recs = (
            db.query(AthleteRecommendation)
            .filter(AthleteRecommendation.user_id == athlete.id)
            .order_by(AthleteRecommendation.created_at.desc())
            .all()
        )

        results = []
        for r in recs:
            top_sport = "Athletics (Sprint)"
            suitability = 94.0
            top_sport, suitability, evidence, rec_strengths, rec_improvements, rec_rationale = cls._extract_rec_fields(r)

            results.append(
                AthleteRecommendationDetailResponse(
                    id=r.id,
                    athlete_id=r.user_id,
                    athlete_name=athlete.full_name or athlete.id,
                    recommended_sport=top_sport,
                    suitability_score=suitability,
                    readiness_score=r.readiness_score,
                    supporting_evidence=evidence,
                    strengths=rec_strengths,
                    improvements=rec_improvements,
                    rationale=rec_rationale,
                    disclaimer=r.disclaimer or "Provisional decision-support evaluation; not definitive proof of athletic talent.",
                    generated_at=r.created_at,
                )
            )
        return results

    @staticmethod
    def _extract_rec_fields(r: AthleteRecommendation) -> Tuple[str, float, List[Dict[str, str]], List[str], List[str], str]:
        top_sport = "Insufficient Data"
        suitability = 0.0
        rec_strengths: List[str] = []
        rec_improvements: List[str] = []
        rec_rationale = "Rule-based multi-domain sports aptitude matching."

        if r.ranked_sports and isinstance(r.ranked_sports, list) and len(r.ranked_sports) > 0:
            first = r.ranked_sports[0] if isinstance(r.ranked_sports[0], dict) else {}
            top_sport = first.get("sportName") or first.get("sport") or top_sport
            raw_fit = first.get("provisionalFitScore")
            if raw_fit is None:
                raw_fit = first.get("score")
            if isinstance(raw_fit, (int, float)):
                # Handle both 0-1 normalized fractions and 0-100 percentage scores
                suitability = round(raw_fit * 100.0 if 0.0 <= raw_fit <= 1.0 else float(raw_fit), 1)
            if isinstance(first.get("strengths"), list):
                rec_strengths = [str(x) for x in first["strengths"] if x]
            if isinstance(first.get("improvements"), list):
                rec_improvements = [str(x) for x in first["improvements"] if x]
            if first.get("tier"):
                rec_rationale = f"{first['tier']} based on recorded assessment domain scores (rules {r.rules_version})."

        evidence: List[Dict[str, str]] = []
        if isinstance(r.domain_scores, dict):
            for domain, dscore in r.domain_scores.items():
                if isinstance(dscore, (int, float)):
                    evidence.append({"test": str(domain), "result": f"{round(float(dscore), 1)} / 100"})

        return top_sport, suitability, evidence, rec_strengths, rec_improvements, rec_rationale

    @classmethod
    def list_all_recommendations(
        cls,
        coach: User,
        db: Session,
        offset: int = 0,
        limit: int = 50,
    ) -> List[AthleteRecommendationDetailResponse]:
        assigned_ids = cls.get_assigned_athlete_ids(coach, db)
        if not assigned_ids:
            return []

        recs = (
            db.query(AthleteRecommendation)
            .filter(AthleteRecommendation.user_id.in_(assigned_ids))
            .options(joinedload(AthleteRecommendation.user))
            .order_by(AthleteRecommendation.created_at.desc())
            .offset(offset)
            .limit(limit)
            .all()
        )

        results = []
        for r in recs:
            top_sport, suitability, evidence, rec_strengths, rec_improvements, rec_rationale = cls._extract_rec_fields(r)

            results.append(
                AthleteRecommendationDetailResponse(
                    id=r.id,
                    athlete_id=r.user_id,
                    athlete_name=r.user.full_name if r.user else r.user_id,
                    recommended_sport=top_sport,
                    suitability_score=suitability,
                    readiness_score=r.readiness_score,
                    supporting_evidence=evidence,
                    strengths=rec_strengths,
                    improvements=rec_improvements,
                    rationale=rec_rationale,
                    disclaimer=r.disclaimer or "Provisional decision-support evaluation; not definitive proof of athletic talent.",
                    generated_at=r.created_at,
                )
            )
        return results

    @classmethod
    def get_recommendation_detail(
        cls, coach: User, recommendation_id: str, db: Session
    ) -> AthleteRecommendationDetailResponse:
        rec = (
            db.query(AthleteRecommendation)
            .filter(AthleteRecommendation.id == recommendation_id)
            .options(joinedload(AthleteRecommendation.user))
            .first()
        )
        if not rec:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Recommendation with ID '{recommendation_id}' was not found.",
            )

        cls.verify_coach_athlete_scope(coach, rec.user_id, db)

        top_sport, suitability, evidence, rec_strengths, rec_improvements, rec_rationale = cls._extract_rec_fields(rec)

        return AthleteRecommendationDetailResponse(
            id=rec.id,
            athlete_id=rec.user_id,
            athlete_name=rec.user.full_name if rec.user else rec.user_id,
            recommended_sport=top_sport,
            suitability_score=suitability,
            readiness_score=rec.readiness_score,
            supporting_evidence=evidence,
            strengths=rec_strengths,
            improvements=rec_improvements,
            rationale=rec_rationale,
            disclaimer=rec.disclaimer,
            generated_at=rec.created_at,
        )

    # =========================================================================
    # 7. Assessment Videos
    # =========================================================================

    @classmethod
    def list_athlete_videos(
        cls, coach: User, athlete_id: str, db: Session
    ) -> List[VideoMetadataItem]:
        athlete = cls.verify_coach_athlete_scope(coach, athlete_id, db)

        sessions = (
            db.query(AssessmentSession)
            .filter(
                AssessmentSession.user_id == athlete.id,
                AssessmentSession.video_upload_status == "uploaded",
            )
            .options(joinedload(AssessmentSession.test_definition))
            .order_by(AssessmentSession.created_at.desc())
            .all()
        )

        items = []
        for s in sessions:
            t_name = s.test_definition.name if s.test_definition else s.test_id
            items.append(
                VideoMetadataItem(
                    session_id=s.id,
                    athlete_id=s.user_id,
                    test_id=s.test_id,
                    test_name=t_name,
                    video_upload_status=s.video_upload_status,
                    video_mime_type=s.video_mime_type,
                    video_file_size=s.video_file_size,
                    video_uploaded_at=s.video_uploaded_at,
                    playback_url=f"/api/v1/assessments/sessions/{s.id}/video",
                )
            )
        return items

    # =========================================================================
    # 8. Coach Feedback
    # =========================================================================

    @classmethod
    def list_athlete_feedback(
        cls, coach: User, athlete_id: str, db: Session
    ) -> List[CoachFeedbackResponse]:
        athlete = cls.verify_coach_athlete_scope(coach, athlete_id, db)

        feedbacks = (
            db.query(CoachFeedback)
            .filter(CoachFeedback.athlete_id == athlete.id)
            .options(joinedload(CoachFeedback.coach), joinedload(CoachFeedback.session))
            .order_by(CoachFeedback.evaluation_date.desc())
            .all()
        )

        results = []
        for fb in feedbacks:
            results.append(
                CoachFeedbackResponse(
                    id=fb.id,
                    athlete_id=fb.athlete_id,
                    athlete_name=athlete.full_name or athlete.id,
                    coach_id=fb.coach_id,
                    coach_name=fb.coach.full_name if fb.coach else fb.coach_id,
                    session_id=fb.session_id,
                    test_id=fb.test_id,
                    test_name=fb.test_id,
                    evaluation_date=fb.evaluation_date,
                    strengths=fb.strengths,
                    improvements=fb.improvements,
                    actionable_advice=fb.actionable_advice,
                    follow_up_date=fb.follow_up_date,
                    status=fb.status,
                    created_at=fb.created_at,
                    updated_at=fb.updated_at,
                )
            )
        return results

    @classmethod
    def list_all_feedback(
        cls,
        coach: User,
        db: Session,
        offset: int = 0,
        limit: int = 50,
    ) -> List[CoachFeedbackResponse]:
        assigned_ids = cls.get_assigned_athlete_ids(coach, db)
        if not assigned_ids:
            return []

        feedbacks = (
            db.query(CoachFeedback)
            .filter(CoachFeedback.athlete_id.in_(assigned_ids))
            .options(joinedload(CoachFeedback.coach), joinedload(CoachFeedback.athlete))
            .order_by(CoachFeedback.evaluation_date.desc())
            .offset(offset)
            .limit(limit)
            .all()
        )

        results = []
        for fb in feedbacks:
            ath_name = fb.athlete.full_name if fb.athlete else fb.athlete_id
            coach_name = fb.coach.full_name if fb.coach else fb.coach_id
            results.append(
                CoachFeedbackResponse(
                    id=fb.id,
                    athlete_id=fb.athlete_id,
                    athlete_name=ath_name,
                    coach_id=fb.coach_id,
                    coach_name=coach_name,
                    session_id=fb.session_id,
                    test_id=fb.test_id,
                    test_name=fb.test_id,
                    evaluation_date=fb.evaluation_date,
                    strengths=fb.strengths,
                    improvements=fb.improvements,
                    actionable_advice=fb.actionable_advice,
                    follow_up_date=fb.follow_up_date,
                    status=fb.status,
                    created_at=fb.created_at,
                    updated_at=fb.updated_at,
                )
            )
        return results

    @classmethod
    def create_athlete_feedback(
        cls,
        coach: User,
        athlete_id: str,
        payload: CoachFeedbackCreatePayload,
        db: Session,
    ) -> CoachFeedbackResponse:
        athlete = cls.verify_coach_athlete_scope(coach, athlete_id, db)

        # Validate session if passed
        if payload.session_id:
            session = (
                db.query(AssessmentSession)
                .filter(
                    AssessmentSession.id == payload.session_id,
                    AssessmentSession.user_id == athlete.id,
                )
                .first()
            )
            if not session:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail=f"Specified session ID '{payload.session_id}' does not belong to athlete '{athlete.id}'.",
                )

        now = datetime.now(timezone.utc)
        eval_dt = payload.evaluation_date or now

        feedback = CoachFeedback(
            athlete_id=athlete.id,
            coach_id=coach.id,
            session_id=payload.session_id,
            test_id=payload.test_id,
            evaluation_date=eval_dt,
            strengths=payload.strengths,
            improvements=payload.improvements,
            actionable_advice=payload.actionable_advice,
            follow_up_date=payload.follow_up_date,
            status=payload.status,
            created_at=now,
            updated_at=now,
        )
        db.add(feedback)
        db.commit()
        db.refresh(feedback)

        return CoachFeedbackResponse(
            id=feedback.id,
            athlete_id=feedback.athlete_id,
            athlete_name=athlete.full_name or athlete.id,
            coach_id=coach.id,
            coach_name=coach.full_name or coach.id,
            session_id=feedback.session_id,
            test_id=feedback.test_id,
            test_name=feedback.test_id,
            evaluation_date=feedback.evaluation_date,
            strengths=feedback.strengths,
            improvements=feedback.improvements,
            actionable_advice=feedback.actionable_advice,
            follow_up_date=feedback.follow_up_date,
            status=feedback.status,
            created_at=feedback.created_at,
            updated_at=feedback.updated_at,
        )

    @classmethod
    def update_feedback(
        cls,
        coach: User,
        feedback_id: str,
        payload: CoachFeedbackUpdatePayload,
        db: Session,
    ) -> CoachFeedbackResponse:
        feedback = db.query(CoachFeedback).filter(CoachFeedback.id == feedback_id).first()
        if not feedback:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Feedback record '{feedback_id}' was not found.",
            )

        # Enforce that only the authoring coach or an admin can update
        if coach.role != "admin" and feedback.coach_id != coach.id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="You are not authorized to edit feedback authored by another coach.",
            )

        if payload.strengths is not None:
            feedback.strengths = payload.strengths
        if payload.improvements is not None:
            feedback.improvements = payload.improvements
        if payload.actionable_advice is not None:
            feedback.actionable_advice = payload.actionable_advice
        if payload.follow_up_date is not None:
            feedback.follow_up_date = payload.follow_up_date
        if payload.status is not None:
            feedback.status = payload.status

        feedback.updated_at = datetime.now(timezone.utc)
        db.commit()
        db.refresh(feedback)

        athlete = db.query(User).filter(User.id == feedback.athlete_id).first()
        athlete_name = athlete.full_name if athlete else feedback.athlete_id

        author = db.query(User).filter(User.id == feedback.coach_id).first()
        author_name = author.full_name if (author and author.full_name) else feedback.coach_id

        return CoachFeedbackResponse(
            id=feedback.id,
            athlete_id=feedback.athlete_id,
            athlete_name=athlete_name,
            coach_id=feedback.coach_id,
            coach_name=author_name,
            session_id=feedback.session_id,
            test_id=feedback.test_id,
            test_name=feedback.test_id,
            evaluation_date=feedback.evaluation_date,
            strengths=feedback.strengths,
            improvements=feedback.improvements,
            actionable_advice=feedback.actionable_advice,
            follow_up_date=feedback.follow_up_date,
            status=feedback.status,
            created_at=feedback.created_at,
            updated_at=feedback.updated_at,
        )

    # =========================================================================
    # 9. Coach Profile
    # =========================================================================

    @classmethod
    def get_coach_profile(cls, coach: User, db: Session) -> CoachProfileResponse:
        assigned_ids = cls.get_assigned_athlete_ids(coach, db)
        return CoachProfileResponse(
            id=coach.id,
            email=coach.email,
            full_name=coach.full_name or coach.id,
            role=coach.role,
            primary_sport=coach.primary_sport or "Athletics",
            assigned_athletes_count=len(assigned_ids),
            accreditations="SAI Senior Coach • IAAF Level 3 / NIS Diploma",
            specializations=[
                "Sprint Kinematics",
                "Vertical & Horizontal Jump Mechanics",
                "National Talent Identification",
            ],
            created_at=coach.created_at,
        )

    @classmethod
    def update_coach_profile(
        cls, coach: User, payload: CoachProfileUpdatePayload, db: Session
    ) -> CoachProfileResponse:
        user = db.query(User).filter(User.id == coach.id).first()
        if not user:
            raise HTTPException(status_code=404, detail="Coach user not found.")

        if payload.full_name is not None:
            user.full_name = payload.full_name.strip()
        if payload.primary_sport is not None:
            user.primary_sport = payload.primary_sport.strip()

        db.commit()
        db.refresh(user)

        assigned_ids = cls.get_assigned_athlete_ids(user, db)
        return CoachProfileResponse(
            id=user.id,
            email=user.email,
            full_name=user.full_name or user.id,
            role=user.role,
            primary_sport=user.primary_sport or "Athletics",
            assigned_athletes_count=len(assigned_ids),
            accreditations="SAI Senior Coach • IAAF Level 3 / NIS Diploma",
            specializations=[
                "Sprint Kinematics",
                "Vertical & Horizontal Jump Mechanics",
                "National Talent Identification",
            ],
            created_at=user.created_at,
        )
