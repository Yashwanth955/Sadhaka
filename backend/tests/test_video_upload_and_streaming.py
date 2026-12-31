import io
import os
import pytest
from fastapi.testclient import TestClient

from src.main import app
from src.database import Base, get_db, seed_test_definitions_if_empty
from src.models.assessment_session import AssessmentSession
from src.models.coach_assignment import CoachAthleteAssignment
from src.models.user import User


def test_video_upload_success(client, db_session):
    """
    Verifies that an athlete can successfully upload an MP4 assessment video for their session.
    """
    athlete_id = "athlete_vid_01"
    # Create test session
    session = AssessmentSession(
        user_id=athlete_id,
        test_id="pushUps",
        client_session_id=101,
        raw_score=25.0,
        rep_count=25,
        valid_reps=25,
        invalid_reps=0,
        duration_seconds=60.0,
        verification_status="client_reported",
    )
    db_session.add(session)
    db_session.commit()
    db_session.refresh(session)

    # Fake MP4 content
    fake_video_bytes = b"\x00\x00\x00 ftypisom\x00\x00\x02\x00isomiso2avc1mp41" + b"\x00" * 1024
    files = {"file": ("pushups_trial.mp4", io.BytesIO(fake_video_bytes), "video/mp4")}

    headers = {"X-Dev-User-Id": athlete_id}
    res = client.post(f"/api/v1/assessments/sessions/{session.id}/video", files=files, headers=headers)

    assert res.status_code == 200
    data = res.json()
    assert data["id"] == session.id
    assert data["video_upload_status"] == "uploaded"
    assert data["video_file_size"] == len(fake_video_bytes)
    assert data["video_mime_type"] == "video/mp4"

    # Verify database state (video_storage_path stored relative to MEDIA_DIR)
    from src.config import settings
    db_session.refresh(session)
    assert session.video_upload_status == "uploaded"
    assert session.video_storage_path is not None
    assert not os.path.isabs(session.video_storage_path)
    assert os.path.exists(os.path.join(settings.MEDIA_DIR, session.video_storage_path))
    assert session.video_file_size == len(fake_video_bytes)


def test_video_upload_idempotency(client, db_session):
    """
    Verifies that re-uploading the exact same video file returns 200 idempotently without duplicate storage.
    """
    athlete_id = "athlete_vid_02"
    session = AssessmentSession(
        user_id=athlete_id,
        test_id="verticalJump",
        client_session_id=102,
        raw_score=50.0,
        verification_status="client_reported",
    )
    db_session.add(session)
    db_session.commit()
    db_session.refresh(session)

    fake_video_bytes = b"TEST_VIDEO_BYTES_IDEMPOTENT_12345"
    files = {"file": ("jump.mp4", io.BytesIO(fake_video_bytes), "video/mp4")}
    headers = {"X-Dev-User-Id": athlete_id}

    # First upload
    res1 = client.post(f"/api/v1/assessments/sessions/{session.id}/video", files=files, headers=headers)
    assert res1.status_code == 200
    path1 = db_session.query(AssessmentSession).filter(AssessmentSession.id == session.id).first().video_storage_path

    # Second upload with identical bytes
    files2 = {"file": ("jump.mp4", io.BytesIO(fake_video_bytes), "video/mp4")}
    res2 = client.post(f"/api/v1/assessments/sessions/{session.id}/video", files=files2, headers=headers)
    assert res2.status_code == 200

    path2 = db_session.query(AssessmentSession).filter(AssessmentSession.id == session.id).first().video_storage_path
    assert path1 == path2


def test_video_upload_rejects_unauthorized_user(client, db_session):
    """
    Verifies that a different athlete cannot upload video for another athlete's session.
    """
    session = AssessmentSession(
        user_id="athlete_owner",
        test_id="pushUps",
        client_session_id=103,
        raw_score=20.0,
        verification_status="client_reported",
    )
    db_session.add(session)
    db_session.commit()

    files = {"file": ("fake.mp4", io.BytesIO(b"data"), "video/mp4")}
    headers = {"X-Dev-User-Id": "athlete_intruder"}

    res = client.post(f"/api/v1/assessments/sessions/{session.id}/video", files=files, headers=headers)
    assert res.status_code == 403
    assert "Forbidden" in res.json()["detail"]


def test_video_upload_rejects_invalid_media_type(client, db_session):
    """
    Verifies that files with unpermitted extensions/MIME types are rejected with 415.
    """
    athlete_id = "athlete_vid_03"
    session = AssessmentSession(
        user_id=athlete_id,
        test_id="squats",
        client_session_id=104,
        raw_score=30.0,
        verification_status="client_reported",
    )
    db_session.add(session)
    db_session.commit()

    # Disallowed executable/script MIME and file extension
    files = {"file": ("malicious.exe", io.BytesIO(b"binary_code"), "application/x-msdownload")}
    headers = {"X-Dev-User-Id": athlete_id}

    res = client.post(f"/api/v1/assessments/sessions/{session.id}/video", files=files, headers=headers)
    assert res.status_code == 415
    assert "Unsupported media type" in res.json()["detail"]


def test_video_upload_rejects_empty_file(client, db_session):
    """
    Verifies that uploading an empty 0-byte file returns 400.
    """
    athlete_id = "athlete_vid_04"
    session = AssessmentSession(
        user_id=athlete_id,
        test_id="squats",
        client_session_id=105,
        raw_score=30.0,
        verification_status="client_reported",
    )
    db_session.add(session)
    db_session.commit()

    files = {"file": ("empty.mp4", io.BytesIO(b""), "video/mp4")}
    headers = {"X-Dev-User-Id": athlete_id}

    res = client.post(f"/api/v1/assessments/sessions/{session.id}/video", files=files, headers=headers)
    assert res.status_code == 400
    assert "empty" in res.json()["detail"].lower()


def test_video_streaming_and_range_requests(client, db_session):
    """
    Verifies Range requests (HTTP 206 Partial Content) and video streaming playback.
    """
    athlete_id = "athlete_vid_stream"
    session = AssessmentSession(
        user_id=athlete_id,
        test_id="pushUps",
        client_session_id=106,
        raw_score=30.0,
        verification_status="client_reported",
    )
    db_session.add(session)
    db_session.commit()
    db_session.refresh(session)

    # 10,000 bytes of test video data
    test_data = bytes([i % 256 for i in range(10000)])
    files = {"file": ("test_stream.mp4", io.BytesIO(test_data), "video/mp4")}
    headers = {"X-Dev-User-Id": athlete_id}

    upload_res = client.post(f"/api/v1/assessments/sessions/{session.id}/video", files=files, headers=headers)
    assert upload_res.status_code == 200

    # 1. Full content stream (no Range header)
    full_res = client.get(f"/api/v1/assessments/sessions/{session.id}/video", headers=headers)
    assert full_res.status_code == 200
    assert full_res.headers.get("accept-ranges") == "bytes"
    assert int(full_res.headers.get("content-length")) == 10000
    assert full_res.content == test_data

    # 2. Range request: first 1000 bytes
    range_headers = {"X-Dev-User-Id": athlete_id, "Range": "bytes=0-999"}
    range_res = client.get(f"/api/v1/assessments/sessions/{session.id}/video", headers=range_headers)
    assert range_res.status_code == 206
    assert range_res.headers.get("content-range") == "bytes 0-999/10000"
    assert int(range_res.headers.get("content-length")) == 1000
    assert range_res.content == test_data[0:1000]

    # 3. Range request: middle chunk (e.g. video scrubbing)
    range_headers_mid = {"X-Dev-User-Id": athlete_id, "Range": "bytes=5000-5999"}
    mid_res = client.get(f"/api/v1/assessments/sessions/{session.id}/video", headers=range_headers_mid)
    assert mid_res.status_code == 206
    assert mid_res.headers.get("content-range") == "bytes 5000-5999/10000"
    assert mid_res.content == test_data[5000:6000]

    # 4. Range request: suffix to end (bytes=8000-)
    range_headers_end = {"X-Dev-User-Id": athlete_id, "Range": "bytes=8000-"}
    end_res = client.get(f"/api/v1/assessments/sessions/{session.id}/video", headers=range_headers_end)
    assert end_res.status_code == 206
    assert end_res.headers.get("content-range") == "bytes 8000-9999/10000"
    assert end_res.content == test_data[8000:10000]


def test_coach_can_stream_assigned_athlete_video(client, db_session):
    """
    Verifies that an assigned coach can access and stream athlete's video,
    while an unassigned coach is forbidden.
    """
    athlete_id = "athlete_for_coach"
    coach_assigned_id = "coach_assigned_01"
    coach_unassigned_id = "coach_stranger_01"

    # Create users & assignment
    athlete = User(id=athlete_id, email="ath@test.com", full_name="Athlete Test", role="athlete")
    coach_a = User(id=coach_assigned_id, email="coacha@test.com", full_name="Coach Assigned", role="coach")
    coach_b = User(id=coach_unassigned_id, email="coachb@test.com", full_name="Coach Stranger", role="coach")
    db_session.add_all([athlete, coach_a, coach_b])
    db_session.commit()

    assignment = CoachAthleteAssignment(coach_id=coach_assigned_id, athlete_id=athlete_id, is_active=True)
    db_session.add(assignment)

    session = AssessmentSession(
        user_id=athlete_id,
        test_id="sitUps",
        client_session_id=107,
        raw_score=40.0,
        verification_status="client_reported",
    )
    db_session.add(session)
    db_session.commit()
    db_session.refresh(session)

    # Upload video as athlete
    files = {"file": ("situps.mp4", io.BytesIO(b"SITUPS_VIDEO_CONTENT"), "video/mp4")}
    client.post(f"/api/v1/assessments/sessions/{session.id}/video", files=files, headers={"X-Dev-User-Id": athlete_id})

    # 1. Assigned coach accesses video via header
    coach_res = client.get(f"/api/v1/assessments/sessions/{session.id}/video", headers={"X-Dev-User-Id": coach_assigned_id})
    assert coach_res.status_code == 200
    assert coach_res.content == b"SITUPS_VIDEO_CONTENT"

    # 2. Query-string auth tokens (?dev_user_id=, ?token=) are strictly rejected (CWE-598)
    query_res = client.get(f"/api/v1/assessments/sessions/{session.id}/video?dev_user_id={coach_assigned_id}")
    assert query_res.status_code == 401

    token_query_res = client.get(f"/api/v1/assessments/sessions/{session.id}/video?token=mock-token-{coach_assigned_id}")
    assert token_query_res.status_code == 401

    # 3. Unassigned coach cannot access video
    unassigned_res = client.get(f"/api/v1/assessments/sessions/{session.id}/video", headers={"X-Dev-User-Id": coach_unassigned_id})
    assert unassigned_res.status_code == 403
    assert "Forbidden" in unassigned_res.json()["detail"]

    # 4. Coach session detail response includes video_playback_url
    detail_res = client.get(f"/api/v1/coach/sessions/{session.id}", headers={"X-Dev-User-Id": coach_assigned_id})
    assert detail_res.status_code == 200
    data = detail_res.json()
    assert data["video_playback_url"] == f"/api/v1/assessments/sessions/{session.id}/video"
    assert data["video_upload_status"] == "uploaded"
