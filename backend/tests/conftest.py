import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from fastapi.testclient import TestClient

from src.main import app
from src.database import Base, get_db, seed_test_definitions_if_empty
from src.models.user import User

from sqlalchemy.pool import StaticPool

# In-Memory SQLite database with StaticPool for cross-session test isolation
SQLALCHEMY_DATABASE_URL = "sqlite:///:memory:"

engine = create_engine(
    SQLALCHEMY_DATABASE_URL,
    connect_args={"check_same_thread": False},
    poolclass=StaticPool,
)
TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)


@pytest.fixture(scope="function")
def db_session():
    """
    Creates a fresh database schema for each test function.
    """
    Base.metadata.create_all(bind=engine)
    db = TestingSessionLocal()
    seed_test_definitions_if_empty(db)
    try:
        yield db
    finally:
        db.close()
        Base.metadata.drop_all(bind=engine)


@pytest.fixture(scope="function")
def client(db_session, tmp_path, monkeypatch):
    """
    FastAPI TestClient with overridden get_db dependency and isolated temporary MEDIA_DIR.
    """
    from src.config import settings
    import src.auth.dependencies as auth_deps
    monkeypatch.setattr(settings, "MEDIA_DIR", str(tmp_path / "media"))
    # Strictly isolate dev auth bypass to automated pytest runs only; app default is False.
    monkeypatch.setattr(settings, "ENVIRONMENT", "development")
    monkeypatch.setattr(settings, "DEV_AUTH_BYPASS", True)
    # Prevent live Firebase Admin cert in backend/.env from intercepting mock-token-* test fixtures
    monkeypatch.setattr(auth_deps, "firebase_app", None)

    def override_get_db():
        try:
            yield db_session
        finally:
            pass

    app.dependency_overrides[get_db] = override_get_db
    with TestClient(app) as test_client:
        yield test_client
    app.dependency_overrides.clear()


@pytest.fixture
def auth_headers():
    """
    Standard development test authorization headers.
    """
    return {"Authorization": "Bearer mock-token-athlete_test_01"}


@pytest.fixture
def other_user_auth_headers():
    """
    Secondary athlete authorization headers for testing ownership isolation.
    """
    return {"Authorization": "Bearer mock-token-athlete_test_02"}
