from datetime import datetime, timezone
from sqlalchemy import Column, DateTime, String, Text

from src.database import Base


class SystemSetting(Base):
    """
    Persistent key/value store for administrator platform settings.
    Replaces the previous volatile in-memory Python dictionary.
    """
    __tablename__ = "system_settings"

    key = Column(String(100), primary_key=True, index=True)
    value_json = Column(Text, nullable=False)
    updated_at = Column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        onupdate=lambda: datetime.now(timezone.utc),
        nullable=False,
    )
