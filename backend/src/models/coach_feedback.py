import uuid
from datetime import datetime, timezone
from sqlalchemy import Column, String, Text, DateTime, ForeignKey
from sqlalchemy.orm import relationship

from src.database import Base


class CoachFeedback(Base):
    """
    Structured coaching feedback and directives provided by a coach to an assigned athlete.
    Linked to an athlete, coach, and optionally a specific assessment session.
    """
    __tablename__ = "coach_feedbacks"

    id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()), index=True)
    athlete_id = Column(String(128), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    coach_id = Column(String(128), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    session_id = Column(String(36), ForeignKey("assessment_sessions.id", ondelete="SET NULL"), nullable=True, index=True)
    test_id = Column(String(100), nullable=True)

    evaluation_date = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc), nullable=False)
    strengths = Column(Text, nullable=True)
    improvements = Column(Text, nullable=True)
    actionable_advice = Column(Text, nullable=False)
    follow_up_date = Column(DateTime(timezone=True), nullable=True)
    status = Column(String(50), default="published", nullable=False)  # "draft" or "published"

    created_at = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc), nullable=False)
    updated_at = Column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        onupdate=lambda: datetime.now(timezone.utc),
        nullable=False,
    )

    # Relationships
    athlete = relationship("User", foreign_keys=[athlete_id])
    coach = relationship("User", foreign_keys=[coach_id])
    session = relationship("AssessmentSession", foreign_keys=[session_id])
