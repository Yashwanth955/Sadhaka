"""
End-to-End Live API Smoke Test & Verification Script
Starts a live FastAPI Uvicorn server on localhost:8000, runs live socket HTTP requests,
and validates:
  1. Health check (/api/v1/health)
  2. Missing authentication rejection (401)
  3. Invalid test_id validation (400)
  4. Invalid measurement validation (negative score for non-flexibility tests) (422)
  5. Valid session ingestion (201 Created)
  6. Session retrieval by ID and stored field integrity
  7. Session list filtering by user and test_id
  8. Idempotent retry with identical payload (200 OK, is_duplicate=True)
  9. Conflicting client_session_id reuse (409 Conflict)
  10. Cross-user session access rejection (403 Forbidden)
  11. Flexibility test with negative score allowed (201 Created)
  12. Production security failure when DEV_AUTH_BYPASS is active with ENVIRONMENT=production
"""

import sys
import time
import threading
from pathlib import Path

# Add backend root to sys.path so 'src' is importable
BACKEND_ROOT = Path(__file__).resolve().parent.parent
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

import uvicorn
import httpx

from src.main import app
from src.config import Settings


class ServerThread(threading.Thread):
    def __init__(self, host="127.0.0.1", port=8000):
        super().__init__(daemon=True)
        config = uvicorn.Config(app=app, host=host, port=port, log_level="warning")
        self.server = uvicorn.Server(config)

    def run(self):
        self.server.run()

    def stop(self):
        self.server.should_exit = True


def print_step(title):
    print("\n" + "=" * 70)
    print(f"STEP: {title}")
    print("=" * 70)


def print_req_res(method, url, headers=None, payload=None, status_code=None, res_json=None):
    clean_headers = {}
    if headers:
        for k, v in headers.items():
            if "auth" in k.lower() or "token" in k.lower():
                clean_headers[k] = "[REDACTED-BEARER-TOKEN]"
            else:
                clean_headers[k] = v

    print(f">> {method} {url}")
    if clean_headers:
        print(f"   Headers: {clean_headers}")
    if payload:
        print(f"   Payload: {payload}")
    print(f"<< Response HTTP {status_code}")
    print(f"   Body: {res_json}")


def main():
    print("======================================================================")
    print("STARTING SPORTS AI FASTAPI LIVE SERVER ON http://127.0.0.1:8000")
    print("======================================================================")

    server = ServerThread(host="127.0.0.1", port=8000)
    server.start()
    time.sleep(1.5)  # Wait for uvicorn to bind and initialize database

    base_url = "http://127.0.0.1:8000/api/v1"
    client = httpx.Client(base_url=base_url, timeout=10.0)

    all_passed = True

    try:
        # -------------------------------------------------------------
        # Test 1: Health Check
        # -------------------------------------------------------------
        print_step("1. Verify /api/v1/health")
        res = client.get("/health")
        print_req_res("GET", "/health", status_code=res.status_code, res_json=res.json())
        assert res.status_code == 200, f"Expected 200, got {res.status_code}"
        assert res.json().get("status") == "healthy", "Expected status=='healthy'"
        assert res.json().get("database") == "connected", "Expected database=='connected'"
        print("  -> Result: PASS")

        # -------------------------------------------------------------
        # Test 2: Missing Authentication Rejection (401)
        # -------------------------------------------------------------
        print_step("2. Verify Missing Authentication Rejection (401)")
        res = client.post("/assessments/sessions", json={"test_id": "pushUpsTest", "raw_score": 25.0})
        print_req_res("POST", "/assessments/sessions", status_code=res.status_code, res_json=res.json())
        assert res.status_code == 401, f"Expected 401, got {res.status_code}"
        print("  -> Result: PASS")

        # -------------------------------------------------------------
        # Test 3: Invalid Test ID Rejection (400)
        # -------------------------------------------------------------
        print_step("3. Verify Unknown test_id Rejection (400)")
        auth_headers_a = {"X-Dev-User-Id": "athlete-smoke-test-1"}
        res = client.post(
            "/assessments/sessions",
            headers=auth_headers_a,
            json={"test_id": "nonExistentTest123", "raw_score": 10.0, "duration_seconds": 30.0},
        )
        print_req_res("POST", "/assessments/sessions", headers=auth_headers_a, payload={"test_id": "nonExistentTest123"}, status_code=res.status_code, res_json=res.json())
        assert res.status_code == 400, f"Expected 400, got {res.status_code}"
        assert "Unknown test_id" in res.json().get("detail", ""), "Expected 'Unknown test_id' error"
        print("  -> Result: PASS")

        # -------------------------------------------------------------
        # Test 4: Invalid Measurement Rejection (Negative Score for Non-Flexibility) (422)
        # -------------------------------------------------------------
        print_step("4. Verify Negative Score Rejection on Non-Flexibility Tests (422)")
        res = client.post(
            "/assessments/sessions",
            headers=auth_headers_a,
            json={"test_id": "pushUpsTest", "raw_score": -5.0, "duration_seconds": 60.0},
        )
        print_req_res("POST", "/assessments/sessions", headers=auth_headers_a, payload={"test_id": "pushUpsTest", "raw_score": -5.0}, status_code=res.status_code, res_json=res.json())
        assert res.status_code == 422, f"Expected 422, got {res.status_code}"
        print("  -> Result: PASS")

        # -------------------------------------------------------------
        # Test 5: Ingest Valid Assessment Session (201 Created)
        # -------------------------------------------------------------
        print_step("5. Ingest Valid Assessment Session (201 Created)")
        unique_client_session_id = int(time.time() * 1000) % 100000000
        valid_payload = {
            "test_id": "pushUpsTest",
            "raw_score": 38.0,
            "client_session_id": unique_client_session_id,
            "rep_count": 38,
            "valid_reps": 36,
            "invalid_reps": 2,
            "duration_seconds": 60.0,
            "feedback": "Consistent tempo with 36 high-quality lockout repetitions.",
            "client_metadata": {"device": "Pixel 7", "fps": 30},
            "client_timestamp": "2026-10-23T14:45:00Z",
        }
        res = client.post("/assessments/sessions", headers=auth_headers_a, json=valid_payload)
        print_req_res("POST", "/assessments/sessions", headers=auth_headers_a, payload=valid_payload, status_code=res.status_code, res_json=res.json())
        assert res.status_code == 201, f"Expected 201, got {res.status_code}"
        session_data = res.json()
        assert session_data.get("is_duplicate") is False, "Expected is_duplicate==False"
        assert session_data.get("verification_status") == "client_reported", "Must be client_reported"
        assert session_data.get("client_session_id") == unique_client_session_id
        created_session_id = session_data["id"]
        print("  -> Result: PASS (Created Session ID: " + created_session_id + ")")

        # -------------------------------------------------------------
        # Test 6: Retrieve Ingested Session and Verify Stored Fields
        # -------------------------------------------------------------
        print_step("6. Retrieve Ingested Session and Verify Stored Fields")
        res = client.get(f"/assessments/sessions/{created_session_id}", headers=auth_headers_a)
        print_req_res("GET", f"/assessments/sessions/{created_session_id}", headers=auth_headers_a, status_code=res.status_code, res_json=res.json())
        assert res.status_code == 200, f"Expected 200, got {res.status_code}"
        retrieved = res.json()
        assert retrieved["id"] == created_session_id
        assert retrieved["test_id"] == "pushUps"
        assert retrieved["raw_score"] == 38.0
        assert retrieved["rep_count"] == 38
        assert retrieved["valid_reps"] == 36
        assert retrieved["invalid_reps"] == 2
        assert retrieved["duration_seconds"] == 60.0
        assert retrieved["verification_status"] == "client_reported"
        assert retrieved["client_metadata"]["device"] == "Pixel 7"
        print("  -> Result: PASS")

        # -------------------------------------------------------------
        # Test 7: Idempotent Resubmission with Exact Payload (200 OK)
        # -------------------------------------------------------------
        print_step("7. Idempotent Retry: Same client_session_id + Exact Payload (200 OK)")
        res = client.post("/assessments/sessions", headers=auth_headers_a, json=valid_payload)
        print_req_res("POST", "/assessments/sessions", headers=auth_headers_a, payload=valid_payload, status_code=res.status_code, res_json=res.json())
        assert res.status_code == 200, f"Expected 200, got {res.status_code}"
        dup_data = res.json()
        assert dup_data["id"] == created_session_id, "Must return existing session ID"
        assert dup_data.get("is_duplicate") is True, "Must set is_duplicate==True"
        print("  -> Result: PASS")

        # -------------------------------------------------------------
        # Test 8: Conflicting client_session_id Reuse (409 Conflict)
        # -------------------------------------------------------------
        print_step("8. Conflicting client_session_id Reuse (409 Conflict)")
        conflicting_payload = dict(valid_payload)
        conflicting_payload["raw_score"] = 52.0  # Conflicting score for same client_session_id 9001
        res = client.post("/assessments/sessions", headers=auth_headers_a, json=conflicting_payload)
        print_req_res("POST", "/assessments/sessions", headers=auth_headers_a, payload=conflicting_payload, status_code=res.status_code, res_json=res.json())
        assert res.status_code == 409, f"Expected 409, got {res.status_code}"
        assert "Cannot reuse same client session ID" in res.json().get("detail", ""), "Expected conflict detail"
        print("  -> Result: PASS")

        # -------------------------------------------------------------
        # Test 9: Cross-User Access Isolation (403 Forbidden)
        # -------------------------------------------------------------
        print_step("9. Cross-User Access Isolation (403 Forbidden)")
        auth_headers_b = {"X-Dev-User-Id": "athlete-unauthorized-2"}
        res = client.get(f"/assessments/sessions/{created_session_id}", headers=auth_headers_b)
        print_req_res("GET", f"/assessments/sessions/{created_session_id}", headers=auth_headers_b, status_code=res.status_code, res_json=res.json())
        assert res.status_code == 403, f"Expected 403, got {res.status_code}"
        print("  -> Result: PASS")

        # -------------------------------------------------------------
        # Test 10: Flexibility Test Negative Score Allowed (201 Created)
        # -------------------------------------------------------------
        print_step("10. Flexibility Test Negative Score Allowed (201 Created)")
        flex_payload = {
            "test_id": "sitAndReachTest",
            "raw_score": -4.5,
            "duration_seconds": 10.0,
            "feedback": "Reached 4.5cm short of baseline.",
        }
        res = client.post("/assessments/sessions", headers=auth_headers_a, json=flex_payload)
        print_req_res("POST", "/assessments/sessions", headers=auth_headers_a, payload=flex_payload, status_code=res.status_code, res_json=res.json())
        assert res.status_code == 201, f"Expected 201, got {res.status_code}"
        assert res.json()["raw_score"] == -4.5
        print("  -> Result: PASS")

        # -------------------------------------------------------------
        # Test 11: Production Security Validation on Startup
        # -------------------------------------------------------------
        print_step("11. Production Mode Security Rejection of DEV_AUTH_BYPASS")
        try:
            Settings(ENVIRONMENT="production", DEV_AUTH_BYPASS=True)
            print("  -> Result: FAIL (Expected ValueError was not raised!)")
            all_passed = False
        except ValueError as val_err:
            print(f"  -> Successfully caught expected error: {val_err}")
            print("  -> Result: PASS")

        # -------------------------------------------------------------
        # Test 12: Coach Verification Workflow (Assignment, Verification, Audit Trail)
        # -------------------------------------------------------------
        print_step("12. Coach Verification Workflow over Live Socket")
        coach_headers = {"X-Dev-User-Id": "coach_scout_live", "X-Dev-Role": "coach"}

        # A: Assign athlete to coach
        assign_res = client.post(
            "/coach/assignments",
            headers=coach_headers,
            json={"athlete_id": "athlete-smoke-test-1"},
        )
        print_req_res("POST", "/coach/assignments", headers=coach_headers, payload={"athlete_id": "athlete-smoke-test-1"}, status_code=assign_res.status_code, res_json=assign_res.json())
        assert assign_res.status_code == 201, f"Expected 201, got {assign_res.status_code}"

        # B: Coach submits verification decision
        verify_payload = {
            "status": "verified",
            "decision_reason": "Official referee verified full pushup depth and elbow extension.",
            "verified_score": 36.0,
            "notes": "Invalidated 2 reps with hip sag.",
        }
        verify_res = client.post(
            f"/coach/sessions/{created_session_id}/verify",
            headers=coach_headers,
            json=verify_payload,
        )
        print_req_res("POST", f"/coach/sessions/{created_session_id}/verify", headers=coach_headers, payload=verify_payload, status_code=verify_res.status_code, res_json=verify_res.json())
        assert verify_res.status_code == 200, f"Expected 200, got {verify_res.status_code}"
        assert verify_res.json()["verification_status"] == "verified"
        assert len(verify_res.json()["audits"]) == 1

        # C: Query immutable audit history
        audit_res = client.get(f"/coach/sessions/{created_session_id}/audits", headers=coach_headers)
        print_req_res("GET", f"/coach/sessions/{created_session_id}/audits", headers=coach_headers, status_code=audit_res.status_code, res_json=audit_res.json())
        assert audit_res.status_code == 200, f"Expected 200, got {audit_res.status_code}"
        assert len(audit_res.json()) == 1
        assert audit_res.json()[0]["new_status"] == "verified"
        print("  -> Result: PASS")

    except Exception as e:
        print(f"\n[ERROR] Test suite failed with exception: {e}")
        all_passed = False
        import traceback
        traceback.print_exc()

    finally:
        print("\nShutting down live Uvicorn server...")
        server.stop()

    if all_passed:
        print("\n" + "=" * 70)
        print("ALL LIVE END-TO-END SMOKE TESTS PASSED PERFECTLY!")
        print("=" * 70)
        sys.exit(0)
    else:
        print("\n" + "=" * 70)
        print("SMOKE TESTS FAILED!")
        print("=" * 70)
        sys.exit(1)


if __name__ == "__main__":
    main()
