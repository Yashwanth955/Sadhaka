import json
import math
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional, Union
from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator


class SessionCreate(BaseModel):
    """
    Schema for ingesting an assessment trial from mobile client.
    Handles both standard snake_case and React Native camelCase field mappings.
    """
    test_id: str
    raw_score: float
    client_session_id: Optional[Union[str, int]] = None
    rep_count: int = Field(default=0, ge=0)
    valid_reps: int = Field(default=0, ge=0)
    invalid_reps: int = Field(default=0, ge=0)
    duration_seconds: float = Field(default=0.0, ge=0.0)
    feedback: Optional[str] = ""
    client_metadata: Optional[Dict[str, Any]] = None
    telemetry_history: Optional[List[Dict[str, Any]]] = None
    video_uri: Optional[str] = None
    client_timestamp: Optional[datetime] = None

    @model_validator(mode="before")
    @classmethod
    def map_client_payload_aliases(cls, data: Any) -> Any:
        if not isinstance(data, dict):
            return data

        mapped = dict(data)

        # 1. Map and normalize test identifier
        raw_test_id = mapped.get("test_id") or mapped.get("testId") or mapped.get("exerciseType") or mapped.get("exercise_type")
        if raw_test_id:
            cleaned = str(raw_test_id).strip()
            alias_map = {
                "pushupstest": "pushUps",
                "pushups": "pushUps",
                "verticaljumptest": "verticalJump",
                "verticaljump": "verticalJump",
                "standingbroadjumptest": "standingLongJump",
                "standinglongjump": "standingLongJump",
                "standingbroadjump": "standingLongJump",
                "broadjump": "standingLongJump",
                "planktest": "plank",
                "plank": "plank",
                "squatstest": "squats",
                "squats": "squats",
                "shuttleruntest": "fiveTenFiveShuttleRun",
                "shuttlerun": "fiveTenFiveShuttleRun",
                "fivetenfiveshuttlerun": "fiveTenFiveShuttleRun",
                "30msprinttest": "thirtyMeterSprint",
                "30msprint": "thirtyMeterSprint",
                "thirtymetersprint": "thirtyMeterSprint",
                "50msprinttest": "fiftyMeterSprint",
                "50msprint": "fiftyMeterSprint",
                "fiftymetersprint": "fiftyMeterSprint",
                "sitandreachtest": "flexibilityTest",
                "flexibilitytest": "flexibilityTest",
                "situpstest": "sitUps",
                "situps": "sitUps",
                "jumpingjacktest": "jumpingJacks",
                "jumpingjacks": "jumpingJacks",
                "jumping_jacks": "jumpingJacks",
                "jumpingjack": "jumpingJacks",
                "partialcurlup": "partialCurlUp",
                "partialcurluptest": "partialCurlUp",
                "singlelegbalance": "singleLegBalance",
                "shouldermobility": "shoulderMobility",
                "lateralmovement": "lateralMovement",
                "beeptest": "beepTest",
                "sixhundredmeterrun": "sixHundredMeterRun",
                "endurance800m": "endurance800m",
                "endurance1600m": "endurance1600m",
                "reactiontest": "reactionTest",
                "medicineballthrow": "medicineBallThrow",
                "heighttest": "heightTest",
                "weighttest": "weightTest",
                "bmitest": "bmiTest",
                "lungestest": "lunges",
                "lunges": "lunges",
            }
            mapped["test_id"] = alias_map.get(cleaned.lower(), cleaned)

        # 2. Map raw score
        if "raw_score" not in mapped:
            raw_val = mapped.get("score")
            if raw_val is None:
                raw_val = mapped.get("rawScore", 0.0)
            mapped["raw_score"] = raw_val

        # 3. Map client session identifier for idempotency
        if "client_session_id" not in mapped:
            mapped["client_session_id"] = (
                mapped.get("clientSessionId")
                or mapped.get("client_uuid")
                or mapped.get("clientUuid")
                or mapped.get("localId")
                or mapped.get("local_id")
            )

        # 4. Map repetition counts
        if "rep_count" not in mapped and "repCount" in mapped:
            mapped["rep_count"] = mapped["repCount"]
        if "valid_reps" not in mapped and "validReps" in mapped:
            mapped["valid_reps"] = mapped["validReps"]
        if "invalid_reps" not in mapped and "invalidReps" in mapped:
            mapped["invalid_reps"] = mapped["invalidReps"]

        # 5. Map duration
        if "duration_seconds" not in mapped:
            mapped["duration_seconds"] = mapped.get("duration", 0.0)

        # 6. Map metadata
        meta = mapped.get("client_metadata") or mapped.get("metadata")
        if isinstance(meta, str):
            try:
                mapped["client_metadata"] = json.loads(meta)
            except Exception:
                mapped["client_metadata"] = {"raw_text": meta}
        elif isinstance(meta, dict):
            mapped["client_metadata"] = meta

        # 7. Map telemetry history
        if "telemetry_history" not in mapped:
            mapped["telemetry_history"] = mapped.get("repHistory") or mapped.get("rep_history")

        # 8. Map video URI
        if "video_uri" not in mapped:
            mapped["video_uri"] = mapped.get("videoUri")

        # 9. Map client timestamp
        raw_ts = mapped.get("client_timestamp") or mapped.get("createdAt") or mapped.get("timestamp")
        if raw_ts is not None and "client_timestamp" not in mapped:
            if isinstance(raw_ts, (int, float)):
                # epoch ms vs seconds
                if raw_ts > 1e11:
                    mapped["client_timestamp"] = datetime.fromtimestamp(raw_ts / 1000.0, tz=timezone.utc)
                else:
                    mapped["client_timestamp"] = datetime.fromtimestamp(raw_ts, tz=timezone.utc)
            elif isinstance(raw_ts, str):
                try:
                    mapped["client_timestamp"] = datetime.fromisoformat(raw_ts.replace("Z", "+00:00"))
                except Exception:
                    pass

        return mapped

    @model_validator(mode="after")
    def validate_score_and_units(self) -> "SessionCreate":
        if not math.isfinite(self.raw_score):
            raise ValueError("raw_score must be a finite number")
        if not math.isfinite(self.duration_seconds):
            raise ValueError("duration_seconds must be a finite number")
        if self.test_id != "flexibilityTest" and self.raw_score < 0:
            raise ValueError(f"raw_score cannot be negative for test '{self.test_id}'")
        if self.client_session_id is not None and len(str(self.client_session_id)) > 64:
            raise ValueError("client_session_id must be at most 64 characters")
        return self


class SessionResponse(BaseModel):
    """
    Schema for assessment session return representation.
    """
    id: str
    user_id: str
    test_id: str
    client_session_id: Optional[Union[str, int]] = None
    raw_score: float
    rep_count: int
    valid_reps: int
    invalid_reps: int
    duration_seconds: float
    feedback: Optional[str] = None
    client_metadata: Optional[Dict[str, Any]] = None
    video_uri: Optional[str] = None
    video_upload_status: Optional[str] = "none"
    video_file_size: Optional[int] = None
    video_mime_type: Optional[str] = None
    verification_status: str = Field(..., json_schema_extra={"example": "client_reported"})
    client_timestamp: Optional[datetime] = None
    created_at: datetime
    is_duplicate: bool = False

    @field_validator("client_session_id", mode="before")
    @classmethod
    def format_client_session_id(cls, v: Any) -> Any:
        if v is None:
            return None
        if isinstance(v, int):
            return v
        if isinstance(v, str) and v.isdigit():
            try:
                return int(v)
            except ValueError:
                return v
        return str(v)

    model_config = ConfigDict(from_attributes=True)
