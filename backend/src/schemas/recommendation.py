from typing import Any, Dict, List, Optional
from pydantic import BaseModel, Field


class RankedSportItem(BaseModel):
    sportId: str
    sportName: str
    provisionalFitScore: int = Field(..., ge=30, le=100)
    tier: str
    completeness: float
    testedAttributes: List[str] = []
    missingEssentialTests: List[str] = []
    missingAttributes: List[str] = []
    strengths: List[str] = []
    contradictions: List[str] = []
    rationale: str = ""
    sources: List[str] = []
    reviewStatus: str = "provisional_evidence_based"
    subEvents: Optional[List[Dict[str, Any]]] = None
    rawAssessments: Optional[Dict[str, str]] = None


class RecommendationEvaluateRequest(BaseModel):
    athlete_id: Optional[str] = None
    gender: Optional[str] = "male"
    age: Optional[int] = None
    sessions: Optional[List[Dict[str, Any]]] = None
    measurements: Optional[List[Dict[str, Any]]] = None


class RecommendationResponse(BaseModel):
    status: str
    rulesVersion: str
    effectiveDate: str
    methodology: str
    methodologyDescription: str
    disclaimer: str
    isDataSufficient: bool
    hasSessions: bool
    readinessScore: Optional[int] = None
    domainScores: Dict[str, int] = {}
    rankedSports: List[RankedSportItem] = []
    testedCount: int = 0
    invalidMeasurements: List[Dict[str, Any]] = []
    insufficientDataReason: Optional[str] = None
    evaluatedAt: str


class RecommendationSyncRequest(BaseModel):
    athlete_id: str
    rules_version: str
    methodology: Optional[str] = "provisional_rules"
    input_data_hash: Optional[str] = None
    is_data_sufficient: bool = False
    readiness_score: Optional[int] = None
    domain_scores: Optional[Dict[str, int]] = None
    ranked_sports: List[Dict[str, Any]] = []
    invalid_measurements: Optional[List[Dict[str, Any]]] = None
    client_generated_at: Optional[str] = None


class RecommendationSyncResponse(BaseModel):
    status: str
    recommendation_id: str
    is_duplicate: bool
    message: str
