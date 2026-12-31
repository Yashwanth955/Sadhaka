# SADHAKA — Assessment-Wise Algorithm Mapping

**Updated:** 2026-12-23  
**Scope:** Exact runtime mapping derived directly from source code in `sports-ai/src/assessment/`, `sports-ai/src/services/`, and `sports-ai/models/json/tcn_weights.json`.

> [!IMPORTANT]
> **Key Architecture Finding:**
> - Only **MediaPipe BlazePose (`pose_landmarker_lite.task`)** runs as a neural pose-estimation model for live camera landmark extraction.
> - Only **`pushups`**, **`situps`**, and **`lunges`** (plus `partialCurlUp` falling back if weights are missing) invoke `tcnPureJsRunner.js` at runtime — **and deterministic biomechanical rule vetoes still override `finalClass` in `postureEvaluator.js` and `pushupFeedback.js`**.
> - `sports-ai/assets/models/tcn_weights.json` (3 keys) is an **unused orphan**; runtime loads `sports-ai/models/json/tcn_weights.json` (5 keys: `squats`, `pushups`, `situps`, `lunges`, `jumping_jacks`).
> - If weights are absent at runtime, `tcnPureJsRunner.js` now explicitly returns `{ isFallback: true, status: 'weights_unavailable', confidence: 0.0 }` instead of spoofing `0.85` confidence.
> - `EMA_CONFIG.masterEnabled` is currently `false` (`sports-ai/src/assessment/emaConfig.js:15`).
> - `backend/src/ml/` is an untrained stub (`modelStatus: "not_trained"`, `datasetSize: 0`).

---

## Complete Assessment-to-Algorithm Matrix

| Assessment / Test ID | Camera Pose (BlazePose) | TCN Inference (`tcnPureJsRunner.js`) | Deterministic Engine / FSM | Joint-Angle / Kinematics | Rule / Threshold Checks | Timer / Physics | Manual Input | Primary Source File(s) |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :--- |
| **Push-ups** (`pushups` / `pushUps`) | Yes | **Yes** (mirrors visible arm if far arm occluded) | `PushupEngine` (`WAIT_START → HIGH_PLANK → DESCENDING → BOTTOM → ASCENDING → LOCKOUT`) | Yes (aspect-corrected 2D elbow & spine angles; signed hip sag/pike `dyDeviation`) | Yes (depth `<=125°`, `minSpineAngle >=145°`, `HIP_SAG=0.11`, `HIP_PIKE=-0.11`, `MIN_REP_ROM=18°`) | `MAX_REP_MS=9000` | Fallback | [pushupEngine.js](file:///c:/project/Sports%20AI/sports-ai/src/services/pushupEngine.js), [pushupFeedback.js](file:///c:/project/Sports%20AI/sports-ai/src/services/pushupFeedback.js) |
| **Squats** (`squats`) | Yes | No (weights exist, runtime uses pure `SquatEngine`) | `SquatEngine` (`WAIT_START → STANDING → DESCENDING → BOTTOM → ASCENDING`) | Yes (knee angle, torso lean, heel lift, knee-over-toe) | Yes (`TURN_ANGLE=122°` hard gate, `DEPTH_FULL<=95°`, `DEPTH_GOOD<=108°`, `TORSO_MAX=62°`, 6-frame persistence) | `WAIT_START_MS=500`, `MIN_REP_MS=500`, `MAX_REP_MS=8000` | Fallback | [squatEngine.js](file:///c:/project/Sports%20AI/sports-ai/src/services/squatEngine.js) |
| **Plank Hold** (`plank`) | Yes | No | `FsmRepetitionTracker._processPlankFrame` | Yes (aspect-corrected spine angle; per-side leg/knee fallback) | Yes (`>=140°` straightness; `SAG`/`PIKE`/`ALIGN_BODY` override `HOLDING`) | Yes (active hold timer pauses on form break) | Fallback | [fsmRepetitionTracker.js](file:///c:/project/Sports%20AI/sports-ai/src/assessment/fsmRepetitionTracker.js), [useExerciseTracker.js](file:///c:/project/Sports%20AI/sports-ai/src/assessment/useExerciseTracker.js) |
| **Sit-ups / Partial Curl-Up** (`situps`, `partialCurlUp`) | Yes | **Yes** (`situps` weights; `partialCurlUp` returns `weights_unavailable` if unmatched) | `FsmRepetitionTracker` (`START → ASCENDING → TOP_VERTICAL → DESCENDING → COMPLETED`) | Yes (torso vertical flexion angle) | Yes (incomplete ascent `<55°` veto) | Optional test timer | Fallback | [fsmRepetitionTracker.js](file:///c:/project/Sports%20AI/sports-ai/src/assessment/fsmRepetitionTracker.js), `postureEvaluator.js` |
| **Lunges** (`lunges`) | Yes | **Yes** | `FsmRepetitionTracker._processLungeFrame` | Yes (lead knee angle) | Yes (`<=118°` depth gate; shallow reversal flagged invalid) | Frame count checks | Fallback | [fsmRepetitionTracker.js](file:///c:/project/Sports%20AI/sports-ai/src/assessment/fsmRepetitionTracker.js) |
| **Jumping Jacks** (`jumpingJacks`) | Yes | No (weights exist, runtime uses `JumpingJack` FSM) | `FsmRepetitionTracker._processJumpingJackFrame` (`READY → JUMPING_OUT → OVERHEAD_PEAK → RETURNING`) | Yes (bilateral arm abduction & ankle/wrist distance; `ankleDist`/`wristDist` ReferenceError fixed) | Yes (overhead `>=132°/138°`, return `<=50°`) | Optional timer | Fallback | [fsmRepetitionTracker.js](file:///c:/project/Sports%20AI/sports-ai/src/assessment/fsmRepetitionTracker.js) |
| **Vertical Jump** (`verticalJump`) | Yes | No | `VerticalJumpEngine` (CMJ phases) | Yes (knee angle, ankle vertical displacement) | Yes (landing stability) | Physics: flight-time `h = (g·t²)/8`, Sayers peak power | Fallback | `verticalJumpEngine.js`, [fsmRepetitionTracker.js](file:///c:/project/Sports%20AI/sports-ai/src/assessment/fsmRepetitionTracker.js) |
| **Standing Broad Jump** (`standingBroadJump`) | Yes | No | `StandingBroadJumpEngine` | Yes (knee angle, eye/heel tracking, polynomial calibration) | Yes (trailing heel detection) | Horizontal scale calibration | Fallback | `broadJumpEngine.js` |
| **30m Sprint / Running Gait** (`thirtyMeterSprint`) | Yes | No | Running gait tracker | Yes (stride cadence, GCT, foot strike) | Finish gate crossing | Stopwatch / optical timer | Fallback | `runningPose` / [fsmRepetitionTracker.js](file:///c:/project/Sports%20AI/sports-ai/src/assessment/fsmRepetitionTracker.js) |
| **Shuttle Runs** (`fiveTenFiveShuttleRun`, `fourByTenShuttle`) | Partial | No | Manual/timer entry (automatic turn-line CV timing pending) | No | Norm lookup only | Stopwatch / manual seconds | **Yes (Primary)** | `ManualEntryTestScreen.js`, [saiNormsEvaluator.js](file:///c:/project/Sports%20AI/sports-ai/src/utils/saiNormsEvaluator.js) |
| **Flexibility / Throws / Endurance** (`sitAndReach`, `medicineBallThrow`, `beepTest`, etc.) | No | No | None | No | SAI/Khelo India norm banding | Manual entry | **Yes (Primary)** | `ManualEntryTestScreen.js`, [saiNormsEvaluator.js](file:///c:/project/Sports%20AI/sports-ai/src/utils/saiNormsEvaluator.js) |

---

## Sports Recommendation System Distinction

The **Sports Recommendation Engine** (`sports-ai/src/services/recommendationEngine.js` and `backend/src/services/recommendation_engine.py`) is **NOT** a machine-learning classifier. It is a **deterministic, rule-based multi-domain weighted scoring engine** (`methodology: "provisional_rules"`, `rulesVersion: "v1.0.0"`) covering 11 sports with explicit non-probabilistic disclaimers:

- Requires at least **2 distinct assessment domains**; otherwise returns `status: "insufficient_data"` with `readinessScore: null` and empty `rankedSports: []`.
- Invalid/negative/non-numeric measurements are reported in `invalidMeasurements` and excluded from scoring.
- Exact JS-vs-Python parity verified **6/6 golden fixtures passing** via `sports-ai/scripts/verifyParity.mjs`.

---

## Training Script & Offline Model Notes

- Fixed `aimodel3/home-training-feedback-test/scripts/eval_service.py`: applied binary label remapping (`np.where(y_raw == 2, 1, 0)`) to match `train.py:remap_binary()`. Previous `service_eval.json` metrics remain **invalid until `eval_service.py` is re-run on the dataset**.
- `aimodel/sadhaka_phase4_other_tests` (`plank_posture_rf.joblib`) uses frame-level `train_test_split`, introducing subject leakage; metrics are **not** cited as valid generalization performance.
- No accuracy percentages are claimed or fabricated without subject-disjoint runtime evaluation.


---

## Controlled TCN Sensitivity Experiment (2026-12-23)

Executed via isolated Node.js trace forcing TCN `fc` layer logits to `P(NEEDS_IMPROVEMENT)=1.000` (`[+10, -10]`) vs `P(GOOD)=1.000` (`[-10, +10]`) on identical valid movement sequences:

| Function / Exercise | Forced `NEEDS_IMPROVEMENT` | Forced `GOOD` | Does TCN Affect Verdict? |
| :--- | :--- | :--- | :---: |
| `judgeRepetition('squats')` | `verdict=GOOD`, `modelClass=0`, `isRuleOverride=true` | `verdict=GOOD`, `modelClass=1`, `isRuleOverride=false` | **NO** |
| `judgeRepetition('pushups')` | `verdict=GOOD`, `modelClass=0`, `isRuleOverride=true` | `verdict=GOOD`, `modelClass=1`, `isRuleOverride=false` | **NO** |
| `judgeRepetition('situps')` | `verdict=GOOD`, `modelClass=0`, `isRuleOverride=true` | `verdict=GOOD`, `modelClass=1`, `isRuleOverride=false` | **NO** |
| `judgeRepetition('lunges')` | `verdict=GOOD`, `modelClass=0`, `isRuleOverride=true` | `verdict=GOOD`, `modelClass=1`, `isRuleOverride=false` | **NO** |
| `judgeRepetition('jumping_jacks')` | `verdict=GOOD`, `modelClass=0`, `isRuleOverride=true` | `verdict=GOOD`, `modelClass=1`, `isRuleOverride=false` | **NO** |
| `evaluatePushupFeedback` | `correct=true`, `tier=FULL DEPTH`, `reason=rules_override_model` | `correct=true`, `tier=FULL DEPTH`, `reason=confirmed_good` | **NO** |
| `evaluatePushupFeedback` (**real weights**) | `correct=true`, `modelClass=0`, `conf=0.8479`, `probs=[0.8479, 0.1521]`, `reason=rules_override_model` | — | **NO** |

**Conclusion:** TCN runs genuine neural forward passes on-device, **but functions strictly as an advisory/diagnostic signal**. Deterministic biomechanical rules decide 100% of final verdicts. `postureEvaluator.js` now exposes `modelClass`, `modelStatus`, and `isRuleOverride` explicitly for transparency, and push-up spine alignment thresholds were aligned to `minSpine < 145°` (sag) and `maxSpine > 195°` (pike).
