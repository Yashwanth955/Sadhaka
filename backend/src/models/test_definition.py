from datetime import datetime, timezone
from sqlalchemy import Column, String, Integer, Text, Boolean, JSON, DateTime
from sqlalchemy.orm import relationship

from src.database import Base


class TestDefinition(Base):
    """
    Catalog of official sports talent assessment test definitions.
    """
    __tablename__ = "test_definitions"
    __test__ = False

    id = Column(String(100), primary_key=True, index=True)
    name = Column(String(150), nullable=False)
    category = Column(String(100), nullable=False, index=True)
    short_description = Column(Text, nullable=True)
    why_it_matters = Column(Text, nullable=True)
    instructions = Column(Text, nullable=True)
    fixed_duration = Column(Integer, nullable=True)
    detection_method = Column(String(100), nullable=True)
    implementation_status = Column(String(100), nullable=True)
    benchmark_unit = Column(String(50), nullable=True)
    benchmark_direction = Column(String(50), nullable=True)
    benchmark_rules = Column(JSON, nullable=True)
    is_active = Column(Boolean, default=True)

    created_at = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))

    # Relationships
    sessions = relationship("AssessmentSession", back_populates="test_definition")
