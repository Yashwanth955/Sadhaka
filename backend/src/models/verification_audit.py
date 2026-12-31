import uuid
from datetime import datetime, timezone
from sqlalchemy import Column, String, Float, Text, DateTime, ForeignKey
from sqlalchemy.orm import relationship

from src.database import Base


class VerificationAudit(Base):
    """
    Immutable audit log entry documenting a coach or official referee's
    verification decision on an assessment trial.
    """
    __tablename__ = "verification_audits"

    id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()), index=True)
    session_id = Column(String(36), ForeignKey("assessment_sessions.id", ondelete="CASCADE"), nullable=False, index=True)
    reviewer_id = Column(String(128), ForeignKey("users.id"), nullable=False, index=True)
    previous_status = Column(String(50), nullable=False)
    new_status = Column(String(50), nullable=False)
    decision_reason = Column(Text, nullable=False)
    verified_score = Column(Float, nullable=True)
    notes = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc), nullable=False)

    # Relationships
    session = relationship("AssessmentSession", back_populates="verification_audits")
    reviewer = relationship("User", foreign_keys=[reviewer_id])
