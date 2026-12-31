def test_get_all_reference_tests(client):
    """
    Verifies that GET /api/v1/reference/tests returns all 26 seeded tests.
    """
    response = client.get("/api/v1/reference/tests")
    assert response.status_code == 200
    data = response.json()
    assert len(data) == 26
    ids = [t["id"] for t in data]
    assert "thirtyMeterSprint" in ids
    assert "squats" in ids
    assert "verticalJump" in ids
    assert "standingLongJump" in ids
    assert "jumpingJacks" in ids


def test_filter_reference_tests_by_category(client):
    """
    Verifies filtering test definitions by category.
    """
    response = client.get("/api/v1/reference/tests?category=Speed")
    assert response.status_code == 200
    data = response.json()
    assert len(data) >= 2
    for t in data:
        assert "speed" in t["category"].lower()


def test_get_single_reference_test_success(client):
    """
    Verifies retrieving a specific test definition by id.
    """
    response = client.get("/api/v1/reference/tests/thirtyMeterSprint")
    assert response.status_code == 200
    data = response.json()
    assert data["id"] == "thirtyMeterSprint"
    assert data["name"] == "30m Sprint"
    assert data["category"] == "Speed"
    assert data["benchmark_unit"] == "seconds"
    assert data["benchmark_rules"] is not None


def test_get_single_reference_test_not_found(client):
    """
    Verifies that requesting an invalid test ID returns 404.
    """
    response = client.get("/api/v1/reference/tests/unknown_test_123")
    assert response.status_code == 404
    assert "not found" in response.json()["detail"].lower()
