import hashlib
import json
import logging
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from src.auth.dependencies import get_current_user
from src.database import get_db
from src.models.athlete_recommendation import AthleteRecommendation
from src.models.assessment_session import AssessmentSession
from src.models.user import User
from src.api.v1.coach import check_coach_access_to_athlete
from src.schemas.recommendation import (
    RecommendationEvaluateRequest,
    RecommendationResponse,
    RecommendationSyncRequest,
    RecommendationSyncResponse,
)
from src.services.recommendation_engine import (
    CURRENT_RULES_VERSION,
    CANONICAL_RULES,
    evaluate_sports_recommendations,
)

logger = logging.getLogger("sports_ai_recommendations_api")

router = APIRouter(prefix="/recommendations", tags=["Sports Recommendations"])


def compute_measurements_hash(measurements: List[Dict[str, Any]]) -> str:
    """Computes a deterministic SHA-256 hash of input measurements for deduplication."""
    # Sort measurements by test key to ensure deterministic hashing
    normalized = []
    for m in measurements:
        k = str(m.get("exerciseType") or m.get("testId") or m.get("id") or "").strip().lower()
        v = str(m.get("score") if m.get("score") is not None else m.get("rawScore"))
        normalized.append(f"{k}:{v}")
    normalized.sort()
    combined_str = "|".join(normalized)
    return hashlib.sha256(combined_str.encode("utf-8")).hexdigest()[:32]


@router.get("/rules", summary="Get Canonical Sports Recommendation Rules")
def get_canonical_rules() -> Dict[str, Any]:
    """Returns the current canonical sports recommendation rules specification and version."""
    return {
        "rulesVersion": CANONICAL_RULES.get("rulesVersion", CURRENT_RULES_VERSION),
        "effectiveDate": CANONICAL_RULES.get("effectiveDate", "2026-10-25"),
        "methodology": CANONICAL_RULES.get("methodology", "provisional_rules"),
        "methodologyDescription": CANONICAL_RULES.get("methodologyDescription", ""),
        "disclaimer": CANONICAL_RULES.get("disclaimer", ""),
        "sportsCount": len(CANONICAL_RULES.get("sports", {})),
        "sports": CANONICAL_RULES.get("sports", {}),
        "dataSufficiency": CANONICAL_RULES.get("dataSufficiency", {})
    }


@router.post("/evaluate", response_model=RecommendationResponse, summary="Evaluate Sports Recommendations")
def evaluate_recommendations(
    payload: RecommendationEvaluateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
) -> Dict[str, Any]:
    """
    Evaluates athlete assessment measurements against canonical sports suitability rules.
    Requires authentication. When athlete_id is provided, strictly enforces owner/coach/admin access.
    """
    sessions = payload.sessions or payload.measurements or []
    gender = payload.gender or current_user.gender or "male"

    target_athlete_id = payload.athlete_id
    if target_athlete_id:
        is_owner = target_athlete_id == current_user.id
        is_authorized_coach = check_coach_access_to_athlete(current_user, target_athlete_id, db)
        if not (is_owner or is_authorized_coach):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Forbidden: You do not have permission to evaluate another athlete's records.",
            )

        user = db.query(User).filter(User.id == target_athlete_id).first()
        if user and user.gender:
            gender = user.gender

        if not sessions:
            db_sessions = (
                db.query(AssessmentSession)
                .filter(AssessmentSession.user_id == target_athlete_id)
                .all()
            )
            sessions = [
                {
                    "exerciseType": s.test_id,
                    "score": s.raw_score,
                    "client_timestamp": s.client_timestamp.isoformat() if s.client_timestamp else None
                }
                for s in db_sessions
            ]

    # Run deterministic MAUT recommendation evaluator
    result = evaluate_sports_recommendations(sessions=sessions, gender=gender)
    return result


@router.post("/sync", response_model=RecommendationSyncResponse, summary="Sync Offline Recommendation Record")
def sync_recommendation_record(
    payload: RecommendationSyncRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
) -> Dict[str, Any]:
    """
    Ingests an offline-generated recommendation record from mobile SQLite cache.
    Guarantees idempotency: ignores duplicates with the identical input_data_hash and rules_version.
    Enforces that users can only synchronize recommendations for their own athlete account unless authorized coach/admin.
    """
    is_owner = payload.athlete_id == current_user.id
    is_authorized_coach = check_coach_access_to_athlete(current_user, payload.athlete_id, db)
    if not (is_owner or is_authorized_coach):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Forbidden: You do not have permission to synchronize recommendations for another athlete.",
        )

    if payload.input_data_hash:
        input_hash = payload.input_data_hash
    else:
        # Deterministic fallback hash over ranked sport IDs, scores, and domain scores
        canonical_payload = json.dumps(
            {
                "ranked_sports": [
                    {
                        "sportId": r.get("sportId") or r.get("sport"),
                        "provisionalFitScore": r.get("provisionalFitScore") or r.get("score"),
                    }
                    for r in (payload.ranked_sports or [])
                    if isinstance(r, dict)
                ],
                "domain_scores": payload.domain_scores or {},
                "readiness_score": payload.readiness_score,
            },
            sort_keys=True,
            separators=(",", ":"),
        )
        input_hash = hashlib.sha256(canonical_payload.encode("utf-8")).hexdigest()[:32]

    # Check for existing recommendation record
    existing = (
        db.query(AthleteRecommendation)
        .filter(
            AthleteRecommendation.user_id == payload.athlete_id,
            AthleteRecommendation.rules_version == payload.rules_version,
            AthleteRecommendation.input_data_hash == input_hash,
        )
        .first()
    )

    if existing:
        return {
            "status": "already_synced",
            "recommendation_id": existing.id,
            "is_duplicate": True,
            "message": "Recommendation record with this version and input hash is already synchronized."
        }

    # Ensure user exists in database to avoid foreign key violation
    user = db.query(User).filter(User.id == payload.athlete_id).first()
    if not user:
        # Create minimal athlete stub if mobile synced prior to user sync
        user = User(
            id=payload.athlete_id,
            full_name="Athlete",
            email=None,
            role="athlete",
        )
        db.add(user)
        db.commit()

    # Parse client generated timestamp
    client_gen_at = None
    if payload.client_generated_at:
        try:
            client_gen_at = datetime.fromisoformat(payload.client_generated_at.replace("Z", "+00:00"))
        except Exception:
            client_gen_at = datetime.now(timezone.utc)

    new_rec = AthleteRecommendation(
        user_id=payload.athlete_id,
        rules_version=payload.rules_version,
        methodology=payload.methodology or "provisional_rules",
        input_data_hash=input_hash,
        is_data_sufficient=payload.is_data_sufficient,
        readiness_score=payload.readiness_score,
        domain_scores=payload.domain_scores,
        ranked_sports=payload.ranked_sports,
        invalid_measurements=payload.invalid_measurements,
        disclaimer=CANONICAL_RULES.get("disclaimer", ""),
        sync_source="mobile_sync",
        client_generated_at=client_gen_at,
        created_at=datetime.now(timezone.utc)
    )

    db.add(new_rec)
    db.commit()
    db.refresh(new_rec)

    return {
        "status": "synced",
        "recommendation_id": new_rec.id,
        "is_duplicate": False,
        "message": "Offline recommendation synchronized successfully."
    }


@router.get("/athlete/{athlete_id}", summary="Get Stored Athlete Recommendations")
def get_athlete_recommendations(
    athlete_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
) -> Dict[str, Any]:
    """Retrieves all stored recommendation records for an athlete with rules version and timestamps."""
    is_owner = athlete_id == current_user.id
    is_authorized_coach = check_coach_access_to_athlete(current_user, athlete_id, db)
    if not (is_owner or is_authorized_coach):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Forbidden: You do not have permission to view recommendations for this athlete.",
        )

    records = (
        db.query(AthleteRecommendation)
        .filter(AthleteRecommendation.user_id == athlete_id)
        .order_by(AthleteRecommendation.created_at.desc())
        .all()
    )

    return {
        "athlete_id": athlete_id,
        "count": len(records),
        "recommendations": [
            {
                "id": r.id,
                "rules_version": r.rules_version,
                "methodology": r.methodology,
                "input_data_hash": r.input_data_hash,
                "is_data_sufficient": r.is_data_sufficient,
                "readiness_score": r.readiness_score,
                "domain_scores": r.domain_scores,
                "ranked_sports": r.ranked_sports,
                "sync_source": r.sync_source,
                "client_generated_at": r.client_generated_at.isoformat() if r.client_generated_at else None,
                "created_at": r.created_at.isoformat() if r.created_at else None
            }
            for r in records
        ]
    }
