from datetime import datetime
from typing import Optional
from pydantic import BaseModel, ConfigDict


class UserBase(BaseModel):
    id: str
    email: Optional[str] = None
    full_name: Optional[str] = None
    gender: Optional[str] = "male"
    age: Optional[int] = None
    primary_sport: Optional[str] = "Cricket"
    height_cm: Optional[float] = None
    weight_kg: Optional[float] = None
    role: Optional[str] = "athlete"


class UserCreate(UserBase):
    pass


class UserResponse(UserBase):
    created_at: datetime
    updated_at: datetime

    model_config = ConfigDict(from_attributes=True)
