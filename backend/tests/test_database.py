from sqlalchemy import inspect
from src.models.test_definition import TestDefinition


def test_database_tables_created(db_session):
    """
    Verifies that all required SQLAlchemy tables exist in SQLite schema.
    """
    inspector = inspect(db_session.bind)
    tables = inspector.get_table_names()

    assert "users" in tables
    assert "test_definitions" in tables
    assert "assessment_sessions" in tables


def test_test_definitions_seeded_with_26_tests(db_session):
    """
    Verifies that all 26 official assessment test definitions are seeded into the database.
    """
    test_count = db_session.query(TestDefinition).count()
    assert test_count == 26

    # Verify specific key tests exist
    for test_key in [
        "thirtyMeterSprint",
        "fiftyMeterSprint",
        "verticalJump",
        "standingLongJump",
        "pushUps",
        "squats",
        "jumpingJacks",
        "lunges",
        "sitUps",
        "plank",
        "flexibilityTest",
    ]:
        test_obj = db_session.query(TestDefinition).filter(TestDefinition.id == test_key).first()
        assert test_obj is not None, f"Expected test '{test_key}' to be seeded"
        assert test_obj.name
        assert test_obj.category
        assert test_obj.benchmark_rules is not None


def test_seeding_self_contained_in_backend():
    """
    Verifies that the backend contains its own internal testDefinitionsData.json
    for clean Docker container builds without reaching outside build context.
    """
    from pathlib import Path
    import json
    from src.database import seed_test_definitions_if_empty
    from src.models.test_definition import TestDefinition

    internal_data = Path(__file__).resolve().parent.parent / "src" / "data" / "testDefinitionsData.json"
    assert internal_data.exists(), "backend/src/data/testDefinitionsData.json must exist inside backend package"

    with open(internal_data, "r", encoding="utf-8") as f:
        catalog = json.load(f)
    assert len(catalog) >= 26
    assert "thirtyMeterSprint" in catalog
    assert "squats" in catalog
    assert "standingLongJump" in catalog
