from typing import Any, Dict, Optional
from pydantic import BaseModel, ConfigDict


class TestDefinitionResponse(BaseModel):
    id: str
    name: str
    category: str
    short_description: Optional[str] = None
    why_it_matters: Optional[str] = None
    instructions: Optional[str] = None
    fixed_duration: Optional[int] = None
    detection_method: Optional[str] = None
    implementation_status: Optional[str] = None
    benchmark_unit: Optional[str] = None
    benchmark_direction: Optional[str] = None
    benchmark_rules: Optional[Dict[str, Any]] = None
    is_active: bool

    model_config = ConfigDict(from_attributes=True)
