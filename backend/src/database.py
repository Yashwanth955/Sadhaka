import json
import logging
from pathlib import Path
from typing import Generator
from sqlalchemy import create_engine, event
from sqlalchemy.orm import declarative_base, sessionmaker, Session

from src.config import settings

logger = logging.getLogger(__name__)

# Configure connect_args based on DB dialect (SQLite requires check_same_thread=False)
connect_args = {}
if settings.DATABASE_URL.startswith("sqlite"):
    connect_args = {"check_same_thread": False}

engine = create_engine(
    settings.DATABASE_URL,
    connect_args=connect_args,
    echo=False,
)

# Enforce foreign-key constraints and cascades on every SQLite connection
if settings.DATABASE_URL.startswith("sqlite"):
    @event.listens_for(engine, "connect")
    def _set_sqlite_pragma(dbapi_connection, connection_record):
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()

SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)

Base = declarative_base()


def get_db() -> Generator[Session, None, None]:
    """
    FastAPI dependency that yields a scoped database session and closes it on completion.
    """
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def seed_test_definitions_if_empty(db: Session) -> int:
    """
    Seeds the 26 standard test definitions from testDefinitionsData.json if the table is empty.
    """
    from src.models.test_definition import TestDefinition

    existing_count = db.query(TestDefinition).count()
    if existing_count > 0:
        return 0

    local_data_path = Path(__file__).resolve().parent / "data" / "testDefinitionsData.json"
    monorepo_data_path = Path(__file__).resolve().parent.parent.parent / "sports-ai" / "src" / "data" / "testDefinitionsData.json"

    if local_data_path.exists():
        data_path = local_data_path
    elif monorepo_data_path.exists():
        data_path = monorepo_data_path
    else:
        logger.warning(
            "testDefinitionsData.json not found at %s or %s. Skipping auto-seed.",
            local_data_path,
            monorepo_data_path,
        )
        return 0

    try:
        with open(data_path, "r", encoding="utf-8") as f:
            catalog = json.load(f)

        seeded = 0
        for test_id, item in catalog.items():
            test_obj = TestDefinition(
                id=test_id,
                name=item.get("name", test_id),
                category=item.get("category", "General"),
                short_description=item.get("shortDescription"),
                why_it_matters=item.get("whyItMatters"),
                instructions=item.get("instructions"),
                fixed_duration=item.get("fixedDuration"),
                detection_method=item.get("detectionMethod"),
                implementation_status=item.get("implementationStatus"),
                benchmark_unit=item.get("benchmarkUnit"),
                benchmark_direction=item.get("benchmarkDirection"),
                benchmark_rules={
                    "excellent_male": item.get("benchmarkExcellentMale"),
                    "good_male": item.get("benchmarkGoodMale"),
                    "average_male": item.get("benchmarkAverageMale"),
                    "excellent_female": item.get("benchmarkExcellentFemale"),
                    "good_female": item.get("benchmarkGoodFemale"),
                    "average_female": item.get("benchmarkAverageFemale"),
                    "source": item.get("sourceReference"),
                },
                is_active=True,
            )
            db.add(test_obj)
            seeded += 1

        db.commit()
        logger.info("Successfully seeded %d test definitions into database.", seeded)
        return seeded
    except Exception as e:
        db.rollback()
        logger.error("Failed to seed test definitions: %s", e)
        return 0


def _migrate_sqlite_columns() -> None:
    if not settings.DATABASE_URL.startswith("sqlite"):
        return
    try:
        with engine.connect() as conn:
            res = conn.exec_driver_sql("PRAGMA table_info(assessment_sessions)").fetchall()
            col_names = {row[1] for row in res}
            if col_names:
                new_session_cols = [
                    ("video_storage_path", "VARCHAR(512)"),
                    ("video_file_size", "INTEGER"),
                    ("video_mime_type", "VARCHAR(100)"),
                    ("video_checksum", "VARCHAR(64)"),
                    ("video_uploaded_at", "DATETIME"),
                    ("video_upload_status", "VARCHAR(50) DEFAULT 'none'"),
                    ("is_demo", "BOOLEAN DEFAULT 0"),
                ]
                for col_name, col_type in new_session_cols:
                    if col_name not in col_names:
                        conn.exec_driver_sql(f"ALTER TABLE assessment_sessions ADD COLUMN {col_name} {col_type}")

            user_res = conn.exec_driver_sql("PRAGMA table_info(users)").fetchall()
            user_cols = {row[1] for row in user_res}
            if user_cols:
                new_user_cols = [
                    ("status", "VARCHAR(50) DEFAULT 'active'"),
                    ("hashed_password", "VARCHAR(256)"),
                    ("phone", "VARCHAR(50)"),
                    ("location", "VARCHAR(150)"),
                    ("specialization", "VARCHAR(150)"),
                    ("experience_years", "INTEGER"),
                    ("dob", "VARCHAR(50)"),
                    ("sports_interests", "VARCHAR(255)"),
                    ("is_demo", "BOOLEAN DEFAULT 0"),
                    ("display_id", "VARCHAR(32)"),
                    ("token_version", "INTEGER DEFAULT 0 NOT NULL"),
                    ("password_changed_at", "DATETIME"),
                ]
                for col_name, col_type in new_user_cols:
                    if col_name not in user_cols:
                        conn.exec_driver_sql(f"ALTER TABLE users ADD COLUMN {col_name} {col_type}")
                conn.exec_driver_sql("CREATE UNIQUE INDEX IF NOT EXISTS ix_users_display_id ON users (display_id)")

            rec_res = conn.exec_driver_sql("PRAGMA table_info(athlete_recommendations)").fetchall()
            rec_cols = {row[1] for row in rec_res}
            if rec_cols and "is_demo" not in rec_cols:
                conn.exec_driver_sql("ALTER TABLE athlete_recommendations ADD COLUMN is_demo BOOLEAN DEFAULT 0")

            conn.commit()
    except Exception as e:
        logger.warning("Auto SQLite column migration check failed: %s", e)


def init_db() -> None:
    """
    Initializes database schema and ensures all models are created.
    Demo data seeding is strictly restricted to development when ENABLE_DEMO_SEEDING=True.
    """
    import src.models  # noqa: F401

    Base.metadata.create_all(bind=engine)
    _migrate_sqlite_columns()

    with SessionLocal() as db:
        seed_test_definitions_if_empty(db)
        if settings.ENVIRONMENT.lower() == "development" and settings.ENABLE_DEMO_SEEDING:
            seed_mock_users_and_coach_data_if_empty(db)


def seed_mock_users_and_coach_data_if_empty(db: Session) -> bool:
    """
    Seeds demo coaches, athletes, sessions, and recommendations when explicitly enabled
    in development mode only. Never invoked in staging or production.
    """
    if settings.ENVIRONMENT.lower() != "development":
        logger.warning("Refusing to seed demo data outside development environment.")
        return False

    from src.models.coach_assignment import CoachAthleteAssignment
    has_assignments = db.query(CoachAthleteAssignment).filter(
        CoachAthleteAssignment.coach_id == "coach_satpal"
    ).first()

    if has_assignments:
        return False

    try:
        from scripts.seed_coach_database import seed_mock_users_and_coach_data
        seed_mock_users_and_coach_data(db)
        return True
    except Exception as e:
        logger.warning("Could not auto-seed coach database: %s", e)
        return False
