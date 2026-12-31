def test_health_check_returns_ok(client):
    """
    Verifies that GET /api/v1/health returns 200 OK and reports database connectivity.
    """
    response = client.get("/api/v1/health")
    assert response.status_code == 200
    data = response.json()
    assert data["status"] == "healthy"
    assert data["database"] == "connected"
    assert "version" in data
    assert "timestamp" in data
