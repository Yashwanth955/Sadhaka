import uuid
from datetime import datetime, timezone
from sqlalchemy import Column, String, Integer, Float, Text, JSON, DateTime, Boolean, ForeignKey, UniqueConstraint
from sqlalchemy.orm import relationship

from src.database import Base


class AssessmentSession(Base):
    """
    Ingested assessment session trial record from mobile device.
    Grounded in the mobile app's sessionPayload and local SQLite schema.
    """
    __tablename__ = "assessment_sessions"

    id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()), index=True)
    user_id = Column(String(128), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    test_id = Column(String(100), ForeignKey("test_definitions.id"), nullable=False, index=True)

    # Client identifier for offline-first idempotency (supports UUID strings and legacy ints)
    client_session_id = Column(String(64), nullable=True, index=True)

    # Raw unadulterated performance measurements
    raw_score = Column(Float, nullable=False)
    rep_count = Column(Integer, default=0)
    valid_reps = Column(Integer, default=0)
    invalid_reps = Column(Integer, default=0)
    duration_seconds = Column(Float, default=0.0)

    # Qualitative and contextual telemetry
    feedback = Column(Text, nullable=True)
    client_metadata = Column(JSON, nullable=True)
    telemetry_history = Column(JSON, nullable=True)
    video_uri = Column(String(512), nullable=True)
    video_storage_path = Column(String(512), nullable=True)
    video_file_size = Column(Integer, nullable=True)
    video_mime_type = Column(String(100), nullable=True)
    video_checksum = Column(String(64), nullable=True, index=True)
    video_uploaded_at = Column(DateTime(timezone=True), nullable=True)
    video_upload_status = Column(String(50), default="none", nullable=False, index=True)

    # Verification lifecycle
    # Valid values: "client_reported", "under_review", "verified", "rejected"
    # Sessions submitted by client are ALWAYS initialized as "client_reported"
    verification_status = Column(String(50), default="client_reported", nullable=False, index=True)
    is_demo = Column(Boolean, default=False, nullable=False, index=True)

    # Timestamps
    client_timestamp = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc), nullable=False)
    updated_at = Column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        onupdate=lambda: datetime.now(timezone.utc),
        nullable=False,
    )

    # Relationships
    user = relationship("User", back_populates="sessions")
    test_definition = relationship("TestDefinition", back_populates="sessions")
    verification_audits = relationship(
        "VerificationAudit",
        back_populates="session",
        cascade="all, delete-orphan",
        order_by="VerificationAudit.created_at.desc()"
    )

    # Prevent duplicate records when offline queue retries with the same client_session_id
    __table_args__ = (
        UniqueConstraint("user_id", "client_session_id", name="uq_user_client_session"),
    )
