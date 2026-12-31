"""
Live verification script for Sports AI recommendations engine and Coach Portal video flow.
Executes actual HTTP requests against http://127.0.0.1:8000.
"""
import io
import json
import time
import urllib.request
import urllib.error
import urllib.parse

BASE_URL = "http://127.0.0.1:8000/api/v1"

def http_req(url, method="GET", data=None, headers=None):
    if headers is None:
        headers = {}
    encoded_data = None
    if data is not None:
        if isinstance(data, (dict, list)):
            encoded_data = json.dumps(data).encode("utf-8")
            if "Content-Type" not in headers:
                headers["Content-Type"] = "application/json"
        elif isinstance(data, (bytes, bytearray)):
            encoded_data = data
        elif isinstance(data, str):
            encoded_data = data.encode("utf-8")

    req = urllib.request.Request(url, data=encoded_data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req) as resp:
            body = resp.read()
            return resp.status, dict(resp.headers), body
    except urllib.error.HTTPError as e:
        body = e.read()
        return e.code, dict(e.headers), body

print("=" * 70)
print("LIVE SPORTS AI BACKEND VERIFICATION SUITE")
print("=" * 70)

# Check 1: Startup & Health
status_code, headers, body = http_req(f"{BASE_URL}/health")
assert status_code == 200, f"Health check failed: {status_code}"
health_data = json.loads(body)
print(f"[*] Live Health Check: HTTP {status_code} - {health_data}")

# Check 2: OpenAPI Check for Endpoints
status_code, headers, body = http_req("http://127.0.0.1:8000/openapi.json")
assert status_code == 200, f"OpenAPI failed: {status_code}"
openapi_data = json.loads(body)
required_paths = [
    "/api/v1/recommendations/rules",
    "/api/v1/recommendations/evaluate",
    "/api/v1/recommendations/sync",
    "/api/v1/recommendations/athlete/{athlete_id}",
]
print("[*] Verifying registered OpenAPI paths:")
for p in required_paths:
    assert p in openapi_data["paths"], f"Path {p} missing from openapi.json"
    print(f"    - Found path: {p} ({list(openapi_data['paths'][p].keys())})")

# Check 3: GET /recommendations/rules
status_code, headers, body = http_req(f"{BASE_URL}/recommendations/rules")
assert status_code == 200, f"Rules endpoint failed: {status_code}"
rules_data = json.loads(body)
print(f"[*] GET /recommendations/rules: HTTP {status_code}")
print(f"    - Rules Version: {rules_data.get('rulesVersion')}")
print(f"    - Methodology: {rules_data.get('methodology')}")
print(f"    - Sports Count: {rules_data.get('sportsCount')} sports registered")
assert rules_data.get("rulesVersion") == "v1.0.0"
assert rules_data.get("sportsCount") == 11
assert "cricket" in rules_data.get("sports", {})
assert "athletics" in rules_data.get("sports", {})
assert "NOT a prediction" in rules_data.get("disclaimer", "")

# Check 4: POST /recommendations/evaluate - Valid Multi-Domain Athlete
valid_payload = {
    "gender": "male",
    "sessions": [
        {"exerciseType": "thirtyMeterSprint", "score": 4.10},
        {"exerciseType": "verticalJump", "score": 65.0},
        {"exerciseType": "standingLongJump", "score": 2.05},
        {"exerciseType": "fiveTenFiveShuttleRun", "score": 4.35},
        {"exerciseType": "squats", "score": 25.0}
    ]
}
status_code, headers, body = http_req(f"{BASE_URL}/recommendations/evaluate", method="POST", data=valid_payload)
assert status_code == 200, f"Evaluate valid failed: {status_code}"
eval_data = json.loads(body)
print(f"[*] POST /recommendations/evaluate (Valid Input): HTTP {status_code}")
print(f"    - Status: {eval_data.get('status')}")
print(f"    - isDataSufficient: {eval_data.get('isDataSufficient')}")
print(f"    - Readiness Score: {eval_data.get('readinessScore')}")
print(f"    - Domain Scores: {eval_data.get('domainScores')}")
print(f"    - Top Sport: {eval_data['rankedSports'][0]['sportName']} (Fit: {eval_data['rankedSports'][0]['provisionalFitScore']})")
assert eval_data.get("isDataSufficient") is True
assert eval_data.get("status") == "success"
assert eval_data.get("readinessScore") >= 80

# Check 5: POST /recommendations/evaluate - Insufficient Data (Empty & Single Domain)
empty_payload = {"gender": "male", "sessions": []}
status_code, headers, body = http_req(f"{BASE_URL}/recommendations/evaluate", method="POST", data=empty_payload)
assert status_code == 200
eval_empty = json.loads(body)
print(f"[*] POST /recommendations/evaluate (Empty Input): HTTP {status_code}")
print(f"    - isDataSufficient: {eval_empty.get('isDataSufficient')}")
print(f"    - Status: {eval_empty.get('status')}")
print(f"    - Insufficient Reason: {eval_empty.get('insufficientDataReason')}")
assert eval_empty.get("isDataSufficient") is False
assert eval_empty.get("status") == "insufficient_data"
assert len(eval_empty.get("rankedSports", [])) == 0

single_payload = {"gender": "male", "sessions": [{"exerciseType": "squats", "score": 25}]}
status_code, headers, body = http_req(f"{BASE_URL}/recommendations/evaluate", method="POST", data=single_payload)
assert status_code == 200
eval_single = json.loads(body)
print(f"[*] POST /recommendations/evaluate (Single Domain): HTTP {status_code}")
print(f"    - isDataSufficient: {eval_single.get('isDataSufficient')}")
print(f"    - Domain Scores: {eval_single.get('domainScores')}")
assert eval_single.get("isDataSufficient") is False
assert len(eval_single.get("rankedSports", [])) == 0

# Check 6: POST /recommendations/evaluate - Invalid Measurements Handled Gracefully
invalid_payload = {
    "gender": "male",
    "sessions": [
        {"exerciseType": "thirtyMeterSprint", "score": -5.0},
        {"exerciseType": "pushUps", "score": "non_numeric"},
        {"exerciseType": "squats", "score": 25},
        {"exerciseType": "verticalJump", "score": 60}
    ]
}
status_code, headers, body = http_req(f"{BASE_URL}/recommendations/evaluate", method="POST", data=invalid_payload)
assert status_code == 200
eval_inv = json.loads(body)
print(f"[*] POST /recommendations/evaluate (Invalid Inputs): HTTP {status_code}")
print(f"    - isDataSufficient: {eval_inv.get('isDataSufficient')}")
print(f"    - Invalid Measurements Count: {len(eval_inv.get('invalidMeasurements', []))}")
assert len(eval_inv.get("invalidMeasurements", [])) == 2
assert eval_inv.get("isDataSufficient") is True # squats and verticalJump are 2 distinct valid domains

# Check 7: POST /recommendations/sync & Idempotency
test_ts = int(time.time())
test_athlete_id = f"athlete_rec_sync_{test_ts}"
sync_payload = {
    "athlete_id": test_athlete_id,
    "rules_version": "v1.0.0",
    "methodology": "provisional_rules",
    "input_data_hash": f"hash_test_{test_ts}",
    "is_data_sufficient": True,
    "readiness_score": 86,
    "domain_scores": {"Speed": 90, "Power": 82},
    "ranked_sports": [
        {
            "sportId": "athletics",
            "sportName": "Athletics",
            "provisionalFitScore": 88,
            "tier": "High Potential Match"
        }
    ],
    "client_generated_at": "2026-10-25T14:00:00Z"
}

status_code1, headers1, body1 = http_req(f"{BASE_URL}/recommendations/sync", method="POST", data=sync_payload)
assert status_code1 == 200
sync_res1 = json.loads(body1)
print(f"[*] POST /recommendations/sync (First Attempt): HTTP {status_code1}")
print(f"    - Status: {sync_res1.get('status')}")
print(f"    - is_duplicate: {sync_res1.get('is_duplicate')}")
print(f"    - Recommendation ID: {sync_res1.get('recommendation_id')}")
assert sync_res1.get("status") == "synced"
assert sync_res1.get("is_duplicate") is False

status_code2, headers2, body2 = http_req(f"{BASE_URL}/recommendations/sync", method="POST", data=sync_payload)
assert status_code2 == 200
sync_res2 = json.loads(body2)
print(f"[*] POST /recommendations/sync (Idempotent Second Attempt): HTTP {status_code2}")
print(f"    - Status: {sync_res2.get('status')}")
print(f"    - is_duplicate: {sync_res2.get('is_duplicate')}")
assert sync_res2.get("status") == "already_synced"
assert sync_res2.get("is_duplicate") is True
assert sync_res2.get("recommendation_id") == sync_res1.get("recommendation_id")

# Check 8: GET /recommendations/athlete/{athlete_id}
status_code, headers, body = http_req(f"{BASE_URL}/recommendations/athlete/{test_athlete_id}")
assert status_code == 200
ath_data = json.loads(body)
print(f"[*] GET /recommendations/athlete/{test_athlete_id}: HTTP {status_code}")
print(f"    - Count: {ath_data.get('count')}")
assert ath_data.get("count") == 1
assert ath_data["recommendations"][0]["rules_version"] == "v1.0.0"
assert ath_data["recommendations"][0]["readiness_score"] == 86

print("\n" + "=" * 70)
print("ALL LIVE RECOMMENDATIONS HTTP CHECKS PASSED SUCCESSFULLY")
print("=" * 70)
