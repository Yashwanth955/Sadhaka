from datetime import datetime, timezone
from sqlalchemy import Column, String, Integer, Float, DateTime, Boolean
from sqlalchemy.orm import relationship

from src.database import Base


class User(Base):
    """
    Athlete, coach, or administrator user account.
    Primary key aligns with Firebase UID when available, or UUID for local accounts.
    """
    __tablename__ = "users"

    id = Column(String(128), primary_key=True, index=True)
    display_id = Column(String(32), unique=True, index=True, nullable=True)  # Human-readable code e.g. SAD-ATH-0001
    email = Column(String(255), unique=True, index=True, nullable=True)
    full_name = Column(String(150), nullable=True)
    gender = Column(String(20), default="male")
    age = Column(Integer, nullable=True)
    dob = Column(String(50), nullable=True)
    phone = Column(String(50), nullable=True)
    location = Column(String(150), nullable=True)
    primary_sport = Column(String(100), default="Cricket")
    sports_interests = Column(String(255), nullable=True)
    specialization = Column(String(150), nullable=True)  # Coaching specialty
    experience_years = Column(Integer, nullable=True)     # Coaching experience
    height_cm = Column(Float, nullable=True)
    weight_kg = Column(Float, nullable=True)
    role = Column(String(50), default="athlete")          # "athlete", "coach", "admin"
    status = Column(String(50), default="active", index=True)  # "active", "inactive", "suspended"
    hashed_password = Column(String(256), nullable=True)
    token_version = Column(Integer, default=0, nullable=False, server_default="0")
    password_changed_at = Column(DateTime(timezone=True), nullable=True)
    is_demo = Column(Boolean, default=False, nullable=False, index=True)

    created_at = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))
    updated_at = Column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        onupdate=lambda: datetime.now(timezone.utc),
    )

    # Relationships
    sessions = relationship("AssessmentSession", back_populates="user", cascade="all, delete-orphan")

