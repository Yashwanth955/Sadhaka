import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from src.main import app
from src.models.athlete_recommendation import AthleteRecommendation
from src.models.user import User
from src.services.recommendation_engine import (
    CURRENT_RULES_VERSION,
    CANONICAL_RULES,
    evaluate_sports_recommendations,
)


@pytest.fixture
def client(db_session: Session, monkeypatch):
    """Provides a TestClient with database session override and isolated test auth."""
    from src.config import settings
    from src.database import get_db
    import src.auth.dependencies as auth_deps
    monkeypatch.setattr(settings, "ENVIRONMENT", "development")
    monkeypatch.setattr(settings, "DEV_AUTH_BYPASS", True)
    monkeypatch.setattr(auth_deps, "firebase_app", None)
    app.dependency_overrides[get_db] = lambda: db_session
    with TestClient(app) as test_client:
        yield test_client
    app.dependency_overrides.clear()


def test_get_canonical_rules(client: TestClient):
    """Verifies that GET /api/v1/recommendations/rules returns canonical v1.0.0 rules for all 11 sports."""
    response = client.get("/api/v1/recommendations/rules")
    assert response.status_code == 200
    data = response.json()

    assert data["rulesVersion"] == CURRENT_RULES_VERSION
    assert data["methodology"] == "provisional_rules"
    assert "sports" in data
    assert len(data["sports"]) == 11

    # Verify all 11 sports are present
    expected_sports = {
        "cricket", "football", "hockey", "badminton", "basketball",
        "volleyball", "wrestling", "boxing", "kabaddi", "kho-kho", "athletics"
    }
    assert set(data["sports"].keys()) == expected_sports

    # Check non-probabilistic disclaimer
    assert "disclaimer" in data
    assert "NOT a prediction or probability of athletic success" in data["disclaimer"]


def test_recommendation_insufficient_data_empty(client: TestClient, auth_headers: dict):
    """Verifies that empty test battery returns insufficient_data without fabricating scores."""
    response = client.post("/api/v1/recommendations/evaluate", json={"sessions": [], "gender": "male"}, headers=auth_headers)
    assert response.status_code == 200
    data = response.json()

    assert data["isDataSufficient"] is False
    assert data["status"] == "insufficient_data"
    assert data["readinessScore"] is None
    assert len(data["rankedSports"]) == 0
    assert "At least 2 distinct assessment domains" in data["insufficientDataReason"]


def test_recommendation_insufficient_data_single_domain(client: TestClient, auth_headers: dict):
    """Verifies that single domain (squats only) does NOT generate sport recommendations."""
    payload = {
        "gender": "male",
        "sessions": [{"exerciseType": "squats", "score": 25}]
    }
    response = client.post("/api/v1/recommendations/evaluate", json=payload, headers=auth_headers)
    assert response.status_code == 200
    data = response.json()

    assert data["isDataSufficient"] is False
    assert data["status"] == "insufficient_data"
    assert len(data["rankedSports"]) == 0
    assert "Strength" in data["domainScores"]


def test_recommendation_multi_domain_sprinter(client: TestClient, auth_headers: dict):
    """Verifies that multi-domain battery evaluates properly and returns ranked sports with provenance."""
    payload = {
        "gender": "male",
        "sessions": [
            {"exerciseType": "thirtyMeterSprint", "score": 4.10},
            {"exerciseType": "verticalJump", "score": 65.0},
            {"exerciseType": "standingLongJump", "score": 2.05},
            {"exerciseType": "fiveTenFiveShuttleRun", "score": 4.35},
            {"exerciseType": "squats", "score": 25.0}
        ]
    }
    response = client.post("/api/v1/recommendations/evaluate", json=payload, headers=auth_headers)
    assert response.status_code == 200
    data = response.json()

    assert data["isDataSufficient"] is True
    assert data["status"] == "success"
    assert data["readinessScore"] >= 85
    assert len(data["rankedSports"]) > 0

    top_sport = data["rankedSports"][0]
    assert "sportId" in top_sport
    assert "sportName" in top_sport
    assert 35 <= top_sport["provisionalFitScore"] <= 98
    assert top_sport["tier"] in ["High Potential Match", "Moderate Potential Match", "Developing Candidate"]
    assert len(top_sport["strengths"]) > 0
    assert len(top_sport["sources"]) > 0
    assert top_sport["reviewStatus"] == "provisional_evidence_based"

    # Verify Athletics has sub-events ranked
    athletics_item = next((s for s in data["rankedSports"] if s["sportId"] == "athletics"), None)
    assert athletics_item is not None
    assert athletics_item["subEvents"] is not None
    assert len(athletics_item["subEvents"]) > 0


def test_recommendation_sync_idempotency(client: TestClient, db_session: Session):
    """Verifies duplicate-free offline synchronization into PostgreSQL/SQLite."""
    athlete_id = "test_athlete_sync_101"
    sync_payload = {
        "athlete_id": athlete_id,
        "rules_version": "v1.0.0",
        "methodology": "provisional_rules",
        "input_data_hash": "hash_abc_12345",
        "is_data_sufficient": True,
        "readiness_score": 88,
        "domain_scores": {"Speed": 92, "Power": 84},
        "ranked_sports": [
            {
                "sportId": "athletics",
                "sportName": "Athletics (Track & Field)",
                "provisionalFitScore": 89,
                "tier": "High Potential Match"
            }
        ],
        "client_generated_at": "2026-10-25T10:00:00Z"
    }
    headers = {"Authorization": f"Bearer mock-token-{athlete_id}"}

    # First sync (authenticated)
    res1 = client.post("/api/v1/recommendations/sync", json=sync_payload, headers=headers)
    assert res1.status_code == 200
    data1 = res1.json()
    assert data1["status"] == "synced"
    assert data1["is_duplicate"] is False
    rec_id = data1["recommendation_id"]

    # Redundant second sync (same input hash & version)
    res2 = client.post("/api/v1/recommendations/sync", json=sync_payload, headers=headers)
    assert res2.status_code == 200
    data2 = res2.json()
    assert data2["status"] == "already_synced"
    assert data2["is_duplicate"] is True
    assert data2["recommendation_id"] == rec_id

    # Retrieve history (authenticated)
    history_res = client.get(f"/api/v1/recommendations/athlete/{athlete_id}", headers=headers)
    assert history_res.status_code == 200
    history_data = history_res.json()
    assert history_data["count"] == 1
    assert history_data["recommendations"][0]["rules_version"] == "v1.0.0"
    assert history_data["recommendations"][0]["readiness_score"] == 88

    # Security check: User B cannot sync or view User A's recommendations
    user_b_headers = {"Authorization": "Bearer mock-token-user_b_intruder"}
    cross_sync_res = client.post("/api/v1/recommendations/sync", json=sync_payload, headers=user_b_headers)
    assert cross_sync_res.status_code == 403

    cross_view_res = client.get(f"/api/v1/recommendations/athlete/{athlete_id}", headers=user_b_headers)
    assert cross_view_res.status_code == 403


def test_invalid_measurement_handling(client: TestClient, auth_headers: dict):
    """Verifies that invalid measurements are safely handled and reported without breaking evaluation."""
    payload = {
        "gender": "male",
        "sessions": [
            {"exerciseType": "thirtyMeterSprint", "score": -5.0},
            {"exerciseType": "pushUps", "score": "not_a_number"},
            {"exerciseType": "squats", "score": 25},
            {"exerciseType": "verticalJump", "score": 60}
        ]
    }
    response = client.post("/api/v1/recommendations/evaluate", json=payload, headers=auth_headers)
    assert response.status_code == 200
    data = response.json()

    assert data["isDataSufficient"] is True
    assert len(data["invalidMeasurements"]) == 2
    assert any(inv["testKey"] == "thirtyMeterSprint" for inv in data["invalidMeasurements"])
    assert any(inv["testKey"] == "pushUps" for inv in data["invalidMeasurements"])


def test_recommendation_evaluate_requires_auth_and_enforces_ownership(client: TestClient, auth_headers: dict):
    """Regression test: /recommendations/evaluate requires auth (401) and blocks cross-athlete IDOR (403)."""
    unauth = client.post("/api/v1/recommendations/evaluate", json={"sessions": [], "gender": "male"})
    assert unauth.status_code == 401

    cross = client.post(
        "/api/v1/recommendations/evaluate",
        json={"sessions": [], "gender": "male", "athlete_id": "someone_else_999"},
        headers=auth_headers,
    )
    assert cross.status_code == 403
