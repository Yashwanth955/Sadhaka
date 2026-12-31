import json
import sys
from pathlib import Path

# Add backend directory to sys.path
backend_dir = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(backend_dir))

from src.services.recommendation_engine import evaluate_sports_recommendations

fixtures_file = backend_dir / "tests" / "fixtures" / "recommendation_golden_fixtures.json"
with open(fixtures_file, "r", encoding="utf-8") as f:
    data = json.load(f)

fixtures = data["fixtures"]
print(f"Testing {len(fixtures)} fixtures in Python...")

py_results = {}
for fix in fixtures:
    res = evaluate_sports_recommendations(fix["sessions"], fix["gender"])
    res_copy = {k: v for k, v in res.items() if k != "evaluatedAt"}
    py_results[fix["id"]] = res_copy
    print(f"  [PY] {fix['id']}: status={res['status']}, readiness={res['readinessScore']}, rankedCount={len(res['rankedSports'])}")

out_file = backend_dir / "tests" / "fixtures" / "py_fixture_results.json"
with open(out_file, "w", encoding="utf-8") as f:
    json.dump(py_results, f, indent=2)

print("Python results saved to py_fixture_results.json")
