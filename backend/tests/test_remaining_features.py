from datetime import datetime, timedelta, timezone

from src.models.assessment_session import AssessmentSession
from src.models.user import User


def test_profile_sync_stale_write_guard_and_protected_fields(client, db_session):
    newer_dt = datetime.now(timezone.utc)
    user = User(
        id="sync_prof_u1",
        email="syncprof@test.local",
        full_name="Newer Server Name",
        role="athlete",
        status="active",
        primary_sport="Athletics",
        updated_at=newer_dt,
    )
    db_session.add(user)
    db_session.commit()

    hdr = {"X-Dev-User-Id": "sync_prof_u1"}
    get_res = client.get("/api/v1/auth/me", headers=hdr)
    assert get_res.status_code == 200
    assert get_res.json()["updated_at"] is not None

    # Stale offline update (older than server updated_at) must NOT overwrite server
    stale_ts = (newer_dt - timedelta(hours=2)).isoformat()
    stale_res = client.patch(
        "/api/v1/auth/me",
        headers=hdr,
        json={"full_name": "Stale Offline Name", "client_updated_at": stale_ts, "role": "admin"},
    )
    assert stale_res.status_code == 200
    db_session.refresh(user)
    assert user.full_name == "Newer Server Name"
    assert user.role == "athlete"

    # Fresh update succeeds and preserves role/status/email
    fresh_ts = (newer_dt + timedelta(minutes=5)).isoformat()
    fresh_res = client.patch(
        "/api/v1/auth/me",
        headers=hdr,
        json={"full_name": "Fresh Name", "height_cm": 178.5, "client_updated_at": fresh_ts, "role": "admin", "status": "suspended"},
    )
    assert fresh_res.status_code == 200
    db_session.refresh(user)
    assert user.full_name == "Fresh Name"
    assert user.height_cm == 178.5
    assert user.role == "athlete"
    assert user.status == "active"


def test_admin_catalog_crud_benchmark_validation_and_soft_toggle(client, db_session):
    admin = User(id="adm_cat", email="admcat@test.local", full_name="Admin Cat", role="admin")
    ath = User(id="ath_cat", email="athcat@test.local", full_name="Athlete Cat", role="athlete")
    db_session.add_all([admin, ath])
    db_session.commit()

    adm_hdr = {"X-Dev-User-Id": "adm_cat"}
    ath_hdr = {"X-Dev-User-Id": "ath_cat"}

    # Non-admin denied
    assert client.post("/api/admin/assessments/catalog", json={"id": "customTest", "name": "Custom", "category": "Agility"}, headers=ath_hdr).status_code == 403

    # Create valid assessment with NO fabricated benchmarks
    c_res = client.post(
        "/api/admin/assessments/catalog",
        json={"id": "customAgility", "name": "Custom Agility", "category": "Agility", "benchmark_unit": "seconds", "benchmark_direction": "lower_is_better"},
        headers=adm_hdr,
    )
    assert c_res.status_code == 201
    assert c_res.json()["benchmark_rules"] is None

    # Duplicate rejected
    assert client.post(
        "/api/admin/assessments/catalog",
        json={"id": "customAgility", "name": "Dup", "category": "Agility"},
        headers=adm_hdr,
    ).status_code == 400

    # Invalid inverted lower_is_better benchmark rejected (excellent > good)
    bad_bm = client.put(
        "/api/admin/assessments/catalog/customAgility",
        json={"benchmark_rules": {"male": {"excellent": 12.0, "good": 8.0, "average": 10.0}}},
        headers=adm_hdr,
    )
    assert bad_bm.status_code == 400

    # Valid benchmark accepted
    ok_bm = client.put(
        "/api/admin/assessments/catalog/customAgility",
        json={"benchmark_rules": {"male": {"excellent": 8.0, "good": 9.5, "average": 11.0}}},
        headers=adm_hdr,
    )
    assert ok_bm.status_code == 200
    assert ok_bm.json()["benchmark_rules"]["male"]["excellent"] == 8.0

    # Record historical session, then soft-deactivate assessment -> history preserved, new live submit blocked
    sess = AssessmentSession(user_id="ath_cat", test_id="customAgility", raw_score=9.2)
    db_session.add(sess)
    db_session.commit()

    off_res = client.patch("/api/admin/assessments/catalog/customAgility/status", json={"is_active": False}, headers=adm_hdr)
    assert off_res.status_code == 200
    assert off_res.json()["is_active"] is False
    assert db_session.query(AssessmentSession).filter(AssessmentSession.id == sess.id).first() is not None
    assert client.post("/api/v1/assessments/sessions", json={"test_id": "customAgility", "raw_score": 8.9}, headers=ath_hdr).status_code == 400


def test_admin_rbac_role_management_and_self_demotion_block(client, db_session):
    admin = User(id="adm_rbac", email="admrbac@test.local", full_name="Admin RBAC", role="admin")
    ath = User(id="ath_rbac", email="athrbac@test.local", full_name="Athlete RBAC", role="athlete")
    db_session.add_all([admin, ath])
    db_session.commit()

    adm_hdr = {"X-Dev-User-Id": "adm_rbac"}
    ath_hdr = {"X-Dev-User-Id": "ath_rbac"}

    # Non-admin cannot change roles
    assert client.patch("/api/admin/users/ath_rbac/role", json={"role": "admin"}, headers=ath_hdr).status_code == 403

    # Admin cannot demote self (lockout protection)
    assert client.patch("/api/admin/users/adm_rbac/role", json={"role": "athlete"}, headers=adm_hdr).status_code == 403

    # Admin promotes athlete -> coach persistently
    r_ok = client.patch("/api/admin/users/ath_rbac/role", json={"role": "coach"}, headers=adm_hdr)
    assert r_ok.status_code == 200
    assert r_ok.json()["previous_role"] == "athlete"
    assert r_ok.json()["role"] == "coach"
    db_session.refresh(ath)
    assert ath.role == "coach"


def test_admin_sports_crud_persistence_and_soft_toggle(client, db_session):
    admin = User(id="adm_sp", email="admsp@test.local", full_name="Admin Sport", role="admin")
    ath = User(id="ath_sp", email="athsp@test.local", full_name="Athlete Sport", role="athlete", primary_sport="Cricket")
    db_session.add_all([admin, ath])
    db_session.commit()

    adm_hdr = {"X-Dev-User-Id": "adm_sp"}
    ath_hdr = {"X-Dev-User-Id": "ath_sp"}

    # Non-admin blocked
    assert client.get("/api/admin/sports", headers=ath_hdr).status_code == 403
    assert client.post("/api/admin/sports", json={"id": "hockey", "name": "Hockey"}, headers=ath_hdr).status_code == 403

    # Seeded list reflects existing real athlete primary_sport
    initial = client.get("/api/admin/sports", headers=adm_hdr)
    assert initial.status_code == 200
    assert any(s["name"] == "Cricket" for s in initial.json())

    # Create
    cr = client.post(
        "/api/admin/sports",
        json={"id": "field_hockey", "name": "Field Hockey", "category": "Team Sport", "description": "Olympic turf hockey"},
        headers=adm_hdr,
    )
    assert cr.status_code == 201
    assert cr.json()["is_active"] is True

    # Duplicate slug / name rejected
    assert client.post("/api/admin/sports", json={"id": "field_hockey", "name": "Other"}, headers=adm_hdr).status_code == 400
    assert client.post("/api/admin/sports", json={"id": "fh2", "name": "field hockey"}, headers=adm_hdr).status_code == 400

    # Edit
    up = client.put(
        "/api/admin/sports/field_hockey",
        json={"description": "National & Olympic field hockey"},
        headers=adm_hdr,
    )
    assert up.status_code == 200
    assert up.json()["description"] == "National & Olympic field hockey"

    # Soft deactivate (preserved when include_inactive=true, hidden when false)
    tg = client.patch("/api/admin/sports/field_hockey/status", json={"is_active": False}, headers=adm_hdr)
    assert tg.status_code == 200
    assert tg.json()["is_active"] is False
    assert all(s["id"] != "field_hockey" for s in client.get("/api/admin/sports?include_inactive=false", headers=adm_hdr).json())
    assert any(s["id"] == "field_hockey" and not s["is_active"] for s in client.get("/api/admin/sports?include_inactive=true", headers=adm_hdr).json())


def test_mobile_test_id_aliases_accepted_on_session_ingest(client, db_session):
    from src.models.test_definition import TestDefinition

    ath = User(id="ath_alias_sync", email="alias@test.local", full_name="Alias Athlete", role="athlete")
    db_session.add(ath)
    for tid, name in [
        ("jumpingJacks", "Jumping Jacks"),
        ("partialCurlUp", "Partial Curl-Up"),
        ("singleLegBalance", "Single-Leg Balance"),
    ]:
        if not db_session.query(TestDefinition).filter(TestDefinition.id == tid).first():
            db_session.add(TestDefinition(id=tid, name=name, category="Fitness", is_active=True))
    db_session.commit()

    hdr = {"X-Dev-User-Id": "ath_alias_sync"}
    for raw_alias, expected_canonical in [
        ("jumping_jacks", "jumpingJacks"),
        ("partialcurlup", "partialCurlUp"),
        ("singlelegbalance", "singleLegBalance"),
    ]:
        res = client.post(
            "/api/v1/assessments/sessions",
            headers=hdr,
            json={"testId": raw_alias, "exerciseType": raw_alias, "score": 20, "clientSessionId": f"alias_{raw_alias}"},
        )
        assert res.status_code == 201, f"Failed for alias {raw_alias}: {res.text}"
        assert res.json()["test_id"] == expected_canonical


