import uuid
from datetime import datetime, timezone
from sqlalchemy import Column, String, Integer, Boolean, Text, JSON, DateTime, ForeignKey, UniqueConstraint
from sqlalchemy.orm import relationship

from src.database import Base


class AthleteRecommendation(Base):
    """
    Persisted recommendation record with canonical rules provenance and versioning.
    Supports offline-first sync without overwriting or duplicating records.
    """
    __tablename__ = "athlete_recommendations"

    id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()), index=True)
    user_id = Column(String(128), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)

    # Versioning & methodology provenance
    rules_version = Column(String(50), nullable=False, index=True)
    methodology = Column(String(100), default="provisional_rules", nullable=False)
    input_data_hash = Column(String(64), nullable=True, index=True)

    # Core recommendation scores
    is_data_sufficient = Column(Boolean, default=False, nullable=False)
    readiness_score = Column(Integer, nullable=True)
    domain_scores = Column(JSON, nullable=True)
    ranked_sports = Column(JSON, nullable=False)
    invalid_measurements = Column(JSON, nullable=True)

    # Explainability & non-probabilistic disclaimer
    disclaimer = Column(Text, nullable=True)
    sync_source = Column(String(50), default="backend_evaluated", nullable=False)
    is_demo = Column(Boolean, default=False, nullable=False, index=True)

    # Timestamps
    client_generated_at = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc), nullable=False)

    # Ensure idempotency: An athlete cannot have multiple records with the identical input_data_hash and rules_version
    __table_args__ = (
        UniqueConstraint("user_id", "input_data_hash", "rules_version", name="uq_athlete_rec_hash_version"),
    )

    user = relationship("User", backref="recommendations")
