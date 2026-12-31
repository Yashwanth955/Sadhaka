import hashlib
import os
import uuid
from datetime import datetime, timezone
from typing import List, Optional
from fastapi import APIRouter, Depends, File, HTTPException, Query, Request, Response, UploadFile, status
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session

from src.auth.dependencies import get_current_user
from src.config import settings
from src.database import get_db
from src.models.assessment_session import AssessmentSession
from src.models.test_definition import TestDefinition
from src.models.user import User
from src.schemas.session import SessionCreate, SessionResponse
from src.api.v1.coach import check_coach_access_to_athlete

router = APIRouter(prefix="/assessments", tags=["Assessments"])


@router.post(
    "/sessions",
    response_model=SessionResponse,
    summary="Ingest assessment session from mobile client (idempotent)",
)
def create_assessment_session(
    payload: SessionCreate,
    response: Response,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> SessionResponse:
    """
    Ingests an assessment session from the mobile device.
    
    Security & Reliability Guarantees:
      1. Strictly associates session with authenticated current_user.
      2. Preserves client_session_id for idempotent offline retry without creating duplicates.
      3. Sets verification_status to 'client_reported'. Never marks sessions verified purely on client submission.
      4. Validates that test_id exists in the official catalog.
    """
    # 1. Validate test definition exists and is active
    test_obj = db.query(TestDefinition).filter(TestDefinition.id == payload.test_id).first()
    if not test_obj or not test_obj.is_active:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Unknown or inactive test_id '{payload.test_id}'. Check /api/v1/reference/tests for valid test IDs.",
        )

    # 2. Check for duplicate ingestion attempt (idempotency by user_id + client_session_id)
    client_sess_id_str = str(payload.client_session_id) if payload.client_session_id is not None else None
    if client_sess_id_str is not None:
        existing = (
            db.query(AssessmentSession)
            .filter(
                AssessmentSession.user_id == current_user.id,
                AssessmentSession.client_session_id == client_sess_id_str,
            )
            .first()
        )
        if existing:
            # Check if this is an authentic retry of the exact same trial (same test_id and matching raw_score)
            test_matches = existing.test_id == payload.test_id
            score_matches = abs(existing.raw_score - payload.raw_score) < 1e-4

            if test_matches and score_matches:
                # Return existing session with 200 OK and is_duplicate flag set
                response.status_code = status.HTTP_200_OK
                resp = SessionResponse.model_validate(existing)
                resp.is_duplicate = True
                return resp
            else:
                # Conflicting payload reused the same client_session_id!
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail=(
                        f"Client session ID {payload.client_session_id} was already used for test "
                        f"'{existing.test_id}' with score {existing.raw_score}. "
                        f"Cannot reuse same client session ID for conflicting payload (test '{payload.test_id}', score {payload.raw_score})."
                    ),
                )

    # 3. Create new record
    new_session = AssessmentSession(
        user_id=current_user.id,
        test_id=payload.test_id,
        client_session_id=client_sess_id_str,
        raw_score=payload.raw_score,
        rep_count=payload.rep_count,
        valid_reps=payload.valid_reps,
        invalid_reps=payload.invalid_reps,
        duration_seconds=payload.duration_seconds,
        feedback=payload.feedback,
        client_metadata=payload.client_metadata,
        telemetry_history=payload.telemetry_history,
        video_uri=payload.video_uri,
        verification_status="client_reported",
        client_timestamp=payload.client_timestamp,
    )

    try:
        db.add(new_session)
        db.commit()
        db.refresh(new_session)
    except Exception:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Conflict saving assessment session.",
        )

    response.status_code = status.HTTP_201_CREATED
    resp = SessionResponse.model_validate(new_session)
    resp.is_duplicate = False
    return resp


@router.get(
    "/sessions",
    response_model=List[SessionResponse],
    summary="List past assessment sessions for current athlete",
)
def list_athlete_sessions(
    test_id: Optional[str] = Query(None, description="Filter by test ID"),
    limit: int = Query(50, ge=1, le=200),
    offset: int = Query(0, ge=0),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> List[SessionResponse]:
    """
    Retrieves chronological assessment sessions belonging strictly to the authenticated athlete.
    """
    query = (
        db.query(AssessmentSession)
        .filter(AssessmentSession.user_id == current_user.id)
    )
    if test_id:
        query = query.filter(AssessmentSession.test_id == test_id)

    sessions = query.order_by(AssessmentSession.created_at.desc()).offset(offset).limit(limit).all()
    return [SessionResponse.model_validate(s) for s in sessions]


@router.get(
    "/sessions/{session_id}",
    response_model=SessionResponse,
    summary="Get single assessment session",
)
def get_assessment_session(
    session_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> SessionResponse:
    """
    Retrieves full details of a specific assessment session.
    Enforces user ownership.
    """
    session = (
        db.query(AssessmentSession)
        .filter(AssessmentSession.id == session_id)
        .first()
    )
    if not session:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Assessment session '{session_id}' not found.",
        )

    # Enforce ownership: only the owner athlete or an admin can access
    if session.user_id != current_user.id and current_user.role != "admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You do not have permission to view this assessment session.",
        )

    return SessionResponse.model_validate(session)


@router.post(
    "/sessions/{session_id}/video",
    response_model=SessionResponse,
    summary="Upload assessment video for session (multipart)",
)
async def upload_session_video(
    session_id: str,
    file: UploadFile = File(...),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> SessionResponse:
    """
    Secure multipart assessment video upload.
    
    Guarantees:
      1. Strictly enforces ownership (athlete owner or authorized supervising coach/admin).
      2. Validates video MIME type and file extension.
      3. Validates file size <= MAX_VIDEO_SIZE_BYTES (50MB) during streaming chunk write.
      4. Idempotently deduplicates uploads via SHA-256 hash.
      5. Updates session record with storage path, checksum, file size, mime type, and video_upload_status='uploaded'.
    """
    session = db.query(AssessmentSession).filter(AssessmentSession.id == session_id).first()
    if not session:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Assessment session '{session_id}' not found.",
        )

    # Ownership check: athlete owner or authorized coach
    is_owner = session.user_id == current_user.id
    is_authorized_coach = check_coach_access_to_athlete(current_user, session.user_id, db)
    if not (is_owner or is_authorized_coach):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Forbidden: You do not have permission to upload video for this assessment session.",
        )

    # Validate both file extension AND Content-Type against strict allowlists
    content_type = (file.content_type or "").split(";", 1)[0].strip().lower()
    filename = os.path.basename(file.filename or "video.mp4")
    ext = os.path.splitext(filename)[1].lower()
    valid_ext = ext in settings.ALLOWED_VIDEO_EXTENSIONS
    valid_mime = content_type in settings.ALLOWED_VIDEO_MIME_TYPES

    if not (valid_ext and valid_mime):
        raise HTTPException(
            status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            detail="Unsupported media type or file extension. Allowed formats: MP4, MOV, WebM, M4V.",
        )

    # Ensure media directory exists
    media_root = os.path.realpath(settings.MEDIA_DIR)
    os.makedirs(media_root, exist_ok=True)
    temp_filename = f"temp_{session.id}_{uuid.uuid4().hex}.tmp"
    temp_path = os.path.join(media_root, temp_filename)

    hasher = hashlib.sha256()
    total_bytes = 0

    try:
        with open(temp_path, "wb") as f:
            while chunk := await file.read(64 * 1024):
                total_bytes += len(chunk)
                if total_bytes > settings.MAX_VIDEO_SIZE_BYTES:
                    raise HTTPException(
                        status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
                        detail=f"Video file exceeds maximum allowed size of {settings.MAX_VIDEO_SIZE_BYTES // (1024 * 1024)}MB.",
                    )
                hasher.update(chunk)
                f.write(chunk)

        if total_bytes == 0:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Uploaded video file is empty.",
            )

        video_checksum = hasher.hexdigest()

        # Idempotency check: If existing video for this session has identical checksum, keep existing
        if session.video_checksum == video_checksum and session.video_storage_path:
            existing_candidate = (
                session.video_storage_path
                if os.path.isabs(session.video_storage_path)
                else os.path.join(media_root, session.video_storage_path)
            )
            existing_abs = os.path.realpath(existing_candidate)
            if existing_abs.startswith(media_root + os.sep) and os.path.isfile(existing_abs):
                if os.path.exists(temp_path):
                    os.remove(temp_path)
                session.video_upload_status = "uploaded"
                db.commit()
                db.refresh(session)
                return SessionResponse.model_validate(session)

        # Permanent destination with allowlisted extension stored relative to MEDIA_DIR
        final_filename = f"{session.id}_{uuid.uuid4().hex[:8]}{ext}"
        final_path = os.path.realpath(os.path.join(media_root, final_filename))
        if not final_path.startswith(media_root + os.sep):
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid file path.")

        # If session previously had a different file inside MEDIA_DIR, clean it up
        if session.video_storage_path:
            prev_abs = (
                os.path.realpath(session.video_storage_path)
                if os.path.isabs(session.video_storage_path)
                else os.path.realpath(os.path.join(media_root, session.video_storage_path))
            )
            if prev_abs.startswith(media_root + os.sep) and os.path.exists(prev_abs) and prev_abs != final_path:
                try:
                    os.remove(prev_abs)
                except OSError:
                    pass

        os.replace(temp_path, final_path)

        # Store path relative to MEDIA_DIR for Docker/host portability
        session.video_storage_path = final_filename
        session.video_file_size = total_bytes
        session.video_mime_type = content_type
        session.video_checksum = video_checksum
        session.video_uploaded_at = datetime.now(timezone.utc)
        session.video_upload_status = "uploaded"
        session.video_uri = f"/api/v1/assessments/sessions/{session.id}/video"

        db.commit()
        db.refresh(session)
        return SessionResponse.model_validate(session)

    except HTTPException:
        if os.path.exists(temp_path):
            os.remove(temp_path)
        raise
    except Exception:
        if os.path.exists(temp_path):
            os.remove(temp_path)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to process video upload.",
        )


@router.get(
    "/sessions/{session_id}/video",
    summary="Stream assessment video with Range header (HTTP 206) support",
)
def stream_session_video(
    session_id: str,
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """
    Streams assessment video for playback with HTTP 206 Partial Content support.
    
    Security & Streaming Guarantees:
      1. Strictly requires authentication via Bearer token or authorized token query parameter.
      2. Enforces athlete ownership or assigned coach/admin verification privileges.
      3. Handles HTTP Range requests for video seeking/scrubbing and HTML5 video players.
      4. Never exposes internal filesystem paths to the client.
    """
    session = db.query(AssessmentSession).filter(AssessmentSession.id == session_id).first()
    if not session:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Assessment session '{session_id}' not found.",
        )

    # Ownership check
    is_owner = session.user_id == current_user.id
    is_authorized_coach = check_coach_access_to_athlete(current_user, session.user_id, db)
    if not (is_owner or is_authorized_coach):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Forbidden: You do not have permission to view this assessment video.",
        )

    if not session.video_storage_path:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Video file not found or has not been uploaded yet for this session.",
        )

    media_root = os.path.realpath(settings.MEDIA_DIR)
    candidate_path = (
        session.video_storage_path
        if os.path.isabs(session.video_storage_path)
        else os.path.join(media_root, session.video_storage_path)
    )
    file_path = os.path.realpath(candidate_path)
    if not file_path.startswith(media_root + os.sep):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Forbidden: Invalid media storage path.",
        )
    if not os.path.isfile(file_path):
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Video file not found or has not been uploaded yet for this session.",
        )

    file_size = os.path.getsize(file_path)
    stored_mime = (session.video_mime_type or "").lower()
    mime_type = stored_mime if stored_mime in settings.ALLOWED_VIDEO_MIME_TYPES else "video/mp4"

    range_header = request.headers.get("Range")
    if range_header:
        # Parse Range header: 'bytes=start-end'
        try:
            range_unit, range_spec = range_header.strip().split("=")
            if range_unit != "bytes":
                raise ValueError()
            parts = range_spec.split("-")
            start = int(parts[0]) if parts[0] else 0
            end = int(parts[1]) if len(parts) > 1 and parts[1] else file_size - 1
            if start >= file_size or start > end:
                raise HTTPException(
                    status_code=status.HTTP_416_RANGE_NOT_SATISFIABLE,
                    headers={"Content-Range": f"bytes */{file_size}"},
                    detail="Requested Range Not Satisfiable",
                )
            end = min(end, file_size - 1)
            content_length = end - start + 1
        except HTTPException:
            raise
        except Exception:
            raise HTTPException(
                status_code=status.HTTP_416_RANGE_NOT_SATISFIABLE,
                headers={"Content-Range": f"bytes */{file_size}"},
                detail="Invalid Range header format.",
            )

        def iter_range(path: str, offset: int, length: int):
            with open(path, "rb") as f:
                f.seek(offset)
                remaining = length
                while remaining > 0:
                    read_len = min(64 * 1024, remaining)
                    chunk = f.read(read_len)
                    if not chunk:
                        break
                    remaining -= len(chunk)
                    yield chunk

        return StreamingResponse(
            iter_range(file_path, start, content_length),
            status_code=status.HTTP_206_PARTIAL_CONTENT,
            headers={
                "Content-Range": f"bytes {start}-{end}/{file_size}",
                "Accept-Ranges": "bytes",
                "Content-Length": str(content_length),
                "Content-Type": mime_type,
                "X-Content-Type-Options": "nosniff",
            },
        )

    # Full content delivery
    def iter_full(path: str):
        with open(path, "rb") as f:
            while chunk := f.read(64 * 1024):
                yield chunk

    return StreamingResponse(
        iter_full(file_path),
        status_code=status.HTTP_200_OK,
        headers={
            "Accept-Ranges": "bytes",
            "Content-Length": str(file_size),
            "Content-Type": mime_type,
            "X-Content-Type-Options": "nosniff",
        },
    )
