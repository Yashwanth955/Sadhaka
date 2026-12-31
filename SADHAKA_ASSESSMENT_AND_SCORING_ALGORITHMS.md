# SADHAKA — Assessment, Scoring & Recommendation Algorithms Reference

**Generated:** 2026-12-23  
**Scope:** Exact code-grounded formulas, thresholds, rules, and source-code references for all **26 active assessments** (historical inactive `pullUp` excluded). Zero formulas were invented; zero scoring code was modified.

---

## 1. Architecture Summary: AI vs Rules vs Scoring

- **Pose Estimation (On-Device Native):** MediaPipe 33-landmark pose detection via `react-native-mediapipe-posedetection` (`^0.2.0`) and `react-native-vision-camera` (`^4.7.3`).
- **Temporal Convolutional Network (TCN, Advisory Only):** Pure-JS forward pass in [tcnPureJsRunner.js](file:///c:/project/Sports%20AI/sports-ai/src/assessment/tcnPureJsRunner.js) loading [tcn_weights.json](file:///c:/project/Sports%20AI/sports-ai/models/json/tcn_weights.json) for **5 exercises only:** `squats`, `pushups`, `situps`, `lunges`, `jumping_jacks`.
  - Architecture: 4 Temporal Blocks with causal left-padded 1D convolution (`dilations: 1, 2, 4, 8`), `GroupNorm(1, 64)` (`eps = 1e-5`), `ReLU`, 1×1 residual skip connections, Global Average Pooling over `T = 30` frames, `Linear(64 → 2)`, `Softmax([P(NEEDS_IMPROVEMENT), P(GOOD)])`.
  - Missing-weights fallback: returns `{ isFallback: true, status: 'weights_unavailable', confidence: 0.0 }`.
  - **Rule Override Authority:** Controlled sensitivity tracing proved **`TCN_AFFECTS_VERDICT = false`**. Both [postureEvaluator.js](file:///c:/project/Sports%20AI/sports-ai/src/assessment/postureEvaluator.js) (`judgeRepetition`) and [pushupFeedback.js](file:///c:/project/Sports%20AI/sports-ai/src/services/pushupFeedback.js) (`evaluatePushupFeedback`) deterministically override `modelRes.predictedClass` using physical thresholds and safety vetoes. TCN metadata (`modelClass`, `modelStatus`, `isRuleOverride`, `confidence`) is exposed strictly as an advisory signal.
- **Sports Recommendation Engine:** Deterministic Multi-Attribute Utility Theory (**MAUT**) implemented with parity in [recommendationEngine.js](file:///c:/project/Sports%20AI/sports-ai/src/services/recommendationEngine.js) and [recommendation_engine.py](file:///c:/project/Sports%20AI/backend/src/services/recommendation_engine.py) using [sportsRecommendationRules.json](file:///c:/project/Sports%20AI/sports-ai/src/data/sportsRecommendationRules.json) (`rulesVersion: v1.0.0`).
- **Note on "APP Index":** There is **no** separate `APP Index` / `appIndex` formula in the codebase. The platform's composite index is **`readinessScore`** (documented in §6 below).

---

## 2. All 26 Active Assessments — Thresholds, Norms & Benchmark Points

Source of truth: [saiNormsEvaluator.js](file:///c:/project/Sports%20AI/sports-ai/src/utils/saiNormsEvaluator.js) (`SCORING_REGISTRY`).  
**Important provenance rule:** Official SAI/Khelo India sources verify testing procedures (except `jumpingJacks`, marked `APP_GENERATED`, and `heightTest`/`weightTest`, marked non-graded `OFFICIALLY_VERIFIED`). All **3-point** (and Nelson **7-point**) numeric point conversions and `0–100` composite scores are explicitly labeled **`app_generated` (`is_certified: false`)**.

| # | `testId` | Name | Category | Unit | Dir | Max Pts | Male (Exc / Good / Avg) | Female (Exc / Good / Avg) | Registry Status |
|---:|---|---|---|---|---|---:|---|---|---|
| 1 | `thirtyMeterSprint` | 30m Sprint | Speed | `s` | ↓ | 3 | `4.30 / 4.80 / 5.50` | `4.80 / 5.40 / 6.00` | `PROCEDURE_VERIFIED_ONLY` |
| 2 | `fiftyMeterSprint` | 50m Sprint (Standing Start) | Speed | `s` | ↓ | 3 | `6.80 / 7.50 / 8.50` | `7.80 / 8.80 / 9.80` | `PROCEDURE_VERIFIED_ONLY` |
| 3 | `fiveTenFiveShuttleRun` | 5-10-5 Shuttle Run (Pro Agility) | Agility | `s` | ↓ | 3 | `4.50 / 5.00 / 5.70` | `5.00 / 5.70 / 6.50` | `PROCEDURE_VERIFIED_ONLY` |
| 4 | `fourByTenShuttle` | 4x10m Shuttle Run | Agility | `s` | ↓ | 3 | `10.00 / 11.20 / 12.80` | `10.80 / 12.00 / 13.50` | `PROCEDURE_VERIFIED_ONLY` |
| 5 | `lateralMovement` | Lateral Movement (Side-Step) | Agility | `cycles` | ↑ | 3 | `46 / 42 / 38` | `50 / 46 / 42` | `PROCEDURE_VERIFIED_ONLY` |
| 6 | `jumpingJacks` | Jumping Jacks (30s) | Agility | `reps` | ↑ | 3 | `35 / 28 / 20` | `32 / 25 / 18` | `APP_GENERATED` |
| 7 | `verticalJump` | Standing Vertical Jump | Power | `cm` | ↑ | 3 | `61.0 / 45.7 / 30.5` | `45.7 / 38.1 / 30.5` | `PROCEDURE_VERIFIED_ONLY` |
| 8 | `standingLongJump` | Standing Broad Jump | Power | `m` | ↑ | 3 | `1.83 / 1.52 / 1.22` | `1.52 / 1.22 / 0.91` | `PROCEDURE_VERIFIED_ONLY` |
| 9 | `medicineBallThrow` | Medicine Ball Throw | Power | `m` | ↑ | 3 | `7.00 / 5.50 / 4.00` | `6.00 / 4.50 / 3.50` | `PROCEDURE_VERIFIED_ONLY` |
| 10 | `pushUps` | Push-Ups (1 Minute) | Strength | `reps` | ↑ | 3 | `25 / 20 / 15` | `20 / 15 / 10` | `PROCEDURE_VERIFIED_ONLY` |
| 11 | `squats` | Bodyweight Squats (30s) | Strength | `reps` | ↑ | 3 | `25 / 20 / 15` | `20 / 15 / 10` | `PROCEDURE_VERIFIED_ONLY` |
| 12 | `lunges` | Forward Lunges (30s) | Strength | `reps` | ↑ | 3 | `22 / 18 / 14` | `20 / 16 / 12` | `PROCEDURE_VERIFIED_ONLY` |
| 13 | `sitUps` | Bent-Knee Sit-Ups | Core | `reps` | ↑ | 3 | `25 / 20 / 15` | `15 / 10 / 8` | `PROCEDURE_VERIFIED_ONLY` |
| 14 | `plank` | Prone Forearm Plank Hold | Core | `s` | ↑ | 3 | `120 / 60 / 30` | `90 / 45 / 25` | `PROCEDURE_VERIFIED_ONLY` |
| 15 | `partialCurlUp` | Partial Curl-Up (30s) | Core | `reps` | ↑ | 3 | `25 / 20 / 14` | `22 / 16 / 10` | `PROCEDURE_VERIFIED_ONLY` |
| 16 | `singleLegBalance` | Single-Leg Balance (Flamingo) | Balance | `s` | ↑ | 3 | `50 / 35 / 20` | `50 / 35 / 20` | `PROCEDURE_VERIFIED_ONLY` |
| 17 | `flexibilityTest` | Sit & Reach Flexibility | Mobility | `cm` | ↑ | 3 | `15.2 / 10.1 / 5.0` | `14.0 / 10.1 / 5.0` | `PROCEDURE_VERIFIED_ONLY` |
| 18 | `shoulderMobility` | Shoulder Mobility (Back Scratch) | Mobility | `cm` | ↓ | 3 | `0.0 / 5.0 / 10.0` | `0.0 / 5.0 / 10.0` | `PROCEDURE_VERIFIED_ONLY` |
| 19 | `reactionTest` | Reaction Test (Nelson) | Reaction | `s` | ↓ | 7 | `0.124 / 0.180 / 0.204` | `0.124 / 0.180 / 0.204` | `PROCEDURE_VERIFIED_ONLY` |
| 20 | `beepTest` | 20m Beep Test (MSFT) | Endurance | `shuttles` | ↑ | 3 | `85 / 60 / 40` | `70 / 50 / 30` | `PROCEDURE_VERIFIED_ONLY` |
| 21 | `endurance1600m` | 1.6km Endurance Run | Endurance | `s` | ↓ | 3 | `360 / 450 / 570` | `450 / 540 / 690` | `PROCEDURE_VERIFIED_ONLY` |
| 22 | `endurance800m` | 800m Endurance Run | Endurance | `s` | ↓ | 3 | `145 / 170 / 210` | `170 / 200 / 245` | `PROCEDURE_VERIFIED_ONLY` |
| 23 | `sixHundredMeterRun` | 600m Run/Walk | Endurance | `s` | ↓ | 3 | `150 / 180 / 225` | `180 / 210 / 255` | `PROCEDURE_VERIFIED_ONLY` |
| 24 | `heightTest` | Standing Height | Anthropometrics | `cm` | — | `null` | Non-graded | Non-graded | `OFFICIALLY_VERIFIED` |
| 25 | `weightTest` | Body Mass (Weight) | Anthropometrics | `kg` | — | `null` | Non-graded | Non-graded | `OFFICIALLY_VERIFIED` |
| 26 | `bmiTest` | Body Mass Index (BMI) | Health | `kg/m²` | Range | 3 | `18.5–24.9` healthy (`25.0–29.9` OW) | `18.5–24.9` healthy (`25.0–29.9` OW) | `PROCEDURE_VERIFIED_ONLY` |

*(Excluded historical record: `pullUp`, `is_active = 0`, `benchmark_rules = NULL`, excluded from `/api/v1/reference/tests` and all recommendation scoring.)*

---

## 3. Repetition Counting, Kinematics & Valid/Invalid Rules

### 3.1 Push-Ups ([pushupEngine.js](file:///c:/project/Sports%20AI/sports-ai/src/services/pushupEngine.js), [pushupFeedback.js](file:///c:/project/Sports%20AI/sports-ai/src/services/pushupFeedback.js), [postureEvaluator.js](file:///c:/project/Sports%20AI/sports-ai/src/assessment/postureEvaluator.js))
- **EMA smoothing:** `EMA_ALPHA = 0.50`, `MIN_VISIBILITY = 0.15`, `MIN_PROFILE_CONFIDENCE = 0.30`, `MAX_PROFILE_LOST_FRAMES = 12`.
- **FSM Thresholds:**
  - `LOCKOUT_ANGLE = 138.0°` | `DESCENT_TRIGGER = 132.0°` (6° hysteresis) | `TURN_ANGLE = 125.0°`
  - `WAIT_PLANK_MS = 300 ms` | `MIN_REP_MS = 300 ms` | `MAX_REP_MS = 9000 ms`
  - `MIN_REP_ROM_DEG = 18.0°` (smaller setup dips ignored)
- **Depth Tiers (`minElbowAngle`):** `≤ 95.0°` `FULL DEPTH` | `95.0°–112.0°` `GOOD` | `112.0°–125.0°` `MODERATE` | `> 125.0°` `INCORRECT` (`SHALLOW PUSHUP`).
- **Plank & Spine Vetoes:** `MAX_BODY_SLOPE = 65.0°`, `MIN_SPINE_ANGLE = 145.0°` (`HIP SAG`), `MAX_SPINE_ANGLE = 195.0°` (`HIP PIKE`), `HIP_SAG_THRESHOLD = 0.11`, `HIP_PIKE_THRESHOLD = -0.11` (normalized Y).
- **Rule Quality Score (`pushupFeedback.js`):**
  $$\text{ruleScore} = \frac{s(\text{elbowDepth}, 95, 125) + s(\text{elbowDiff}, 20, 35) + s(\text{trunkDev}, 5, 12) + s(\text{hipStd}, 14, 24)}{8}$$
  where $s(v, g, a) = 2$ if $v \le g$, $1$ if $v \le a$, else $0$. `finalClass = 1` iff `ruleScore >= 0.4` AND no critical veto (`elbowDepth > 125°`, `hasPike` / `maxSpine > 195°`, `hasSag` / `minSpine < 145°`).
- **Side-profile occlusion safeguard:** `sanitizeBufferForActiveSide()` mirrors the clearly visible arm onto the occluded far arm before TCN & rule evaluation.

### 3.2 Bodyweight Squats ([squatEngine.js](file:///c:/project/Sports%20AI/sports-ai/src/services/squatEngine.js), [postureEvaluator.js](file:///c:/project/Sports%20AI/sports-ai/src/assessment/postureEvaluator.js))
- **EMA & Visibility:** `EMA_ALPHA = 0.40`, `MIN_VISIBILITY = 0.50`, `WAIT_START_MS = 500 ms`, `MIN_REP_MS = 500 ms`, `MAX_REP_MS = 8000 ms`, `MIN_PHASE_MS = 180 ms`.
- **FSM Thresholds:** `START_ANGLE = 158.0°` | `DESCENT_DELTA = 10.0°` (trigger `< 148.0°`) | `TURN_ANGLE = 122.0°`.
- **Depth Tiers (`minKneeAngle`):**
  - `≤ 95.0°`: `Full depth` (**CORRECT**)
  - `95.0°–108.0°`: `Good depth` (**CORRECT**)
  - `108.0°–122.0°`: `Partial squat` (**INCORRECT**)
  - `> 122.0°`: `Incomplete` (**Discarded / not counted**)
- **Hard-fail vs Tip Rules:** Hard fails (`['depth', 'torso']`): `TORSO_MAX = 62.0°` for `TORSO_LEAN_PERSIST_FRAMES = 6` consecutive frames (in `postureEvaluator.js`, `maxTorso > 60.0°` vetoes, `minKnee > 125.0°` vetoes). Coaching tips only (rep stays CORRECT): `HEEL_LIFT_MAX_FRAC = 0.25` (5 frames), `KNEE_OVER_TOE_MAX_FRAC = 0.20` (5 frames), tempo.

### 3.3 Prone Plank Hold ([fsmRepetitionTracker.js](file:///c:/project/Sports%20AI/sports-ai/src/assessment/fsmRepetitionTracker.js#L814-L955))
- Evaluates aspect-corrected `spineAngle` (shoulder–hip–valid ankle/knee) + `evaluatePlankPosture(landmarks, frameDims)`.
- **Proper-hold gate:** `isHorizPlank && spineAngle >= 140.0° && !isPike && !isSag`, where:
  - `isPike = dyDeviation < -0.10 || (spineAngle < 140.0 && dyDeviation < -0.04)`
  - `isSag  = dyDeviation >  0.10 || (spineAngle < 140.0 && dyDeviation >= 0.04)`
- Accumulates `properHoldMs += min(max(0, dt), 500)`; score = `floor(properHoldMs / 1000)` seconds. Timer pauses during `ALIGN_BODY`, `SAG`, `PIKE`, or `ADJUST`.

### 3.4 Sit-Ups ([fsmRepetitionTracker.js](file:///c:/project/Sports%20AI/sports-ai/src/assessment/fsmRepetitionTracker.js#L565-L684))
- States: `START → ASCENDING (> 28.0°) → TOP_VERTICAL (≥ 55.0°) → DESCENDING (< 48.0°) → START (≤ 25.0°, rep completed)`.
- Aborted ascent returning to `≤ 22.0°` after `> 6` frames counts as **INVALID REP**.
- `postureEvaluator.js` veto: `maxTrunkFlexion < 55.0°` → `INCOMPLETE ASCENT`.

### 3.5 Partial Curl-Up ([fsmRepetitionTracker.js](file:///c:/project/Sports%20AI/sports-ai/src/assessment/fsmRepetitionTracker.js#L689-L809))
- States: `START → CURLING (> 18.0°) → HOLD_TOP (≥ 28.0°) → LOWERING (< 24.0°) → START (≤ 15.0°, rep completed)`.
- Aborted curl returning to `≤ 12.0°` after `> 6` frames counts as **INVALID REP**.
- `postureEvaluator.js` veto: `maxTrunkFlexion < 18.0°` → `INCOMPLETE CURL`.

### 3.6 Forward Lunges ([fsmRepetitionTracker.js](file:///c:/project/Sports%20AI/sports-ai/src/assessment/fsmRepetitionTracker.js#L957-L1090))
- Uses visible lead bending leg (`Math.min(rKneeAngle, lKneeAngle)` if both visibility `≥ 0.4`, else visible side).
- States: `READY → DESCENDING (< 145.0°) → BOTTOM (≤ 118.0°) → ASCENDING (≥ 125.0°) → READY (≥ 145.0°, rep completed if reachedBottom && frameCount >= 3)`.
- Shallow reversal (`≥ 145.0°` with `minKneeAngle > 120.0°` and `frameCount >= 2`) → `repRejected = true` (not counted).
- `postureEvaluator.js` veto: `minKneeAngle > 115.0°` → `SHALLOW LUNGE`.

### 3.7 Jumping Jacks ([jumpingJackEngine.js](file:///c:/project/Sports%20AI/sports-ai/src/services/jumpingJackEngine.js), [fsmRepetitionTracker.js](file:///c:/project/Sports%20AI/sports-ai/src/assessment/fsmRepetitionTracker.js#L1096-L1229))
- `jumpingJackEngine.js`: `ARM_CLOSED_MAX_DEG = 40°`, `ARM_OVERHEAD_MIN_DEG = 140°` (`132°` sidewise), `ARM_SHALLOW_THRESHOLD_DEG = 120°`, `STANCE_FEET_TOGETHER_RATIO = 1.05`, `STANCE_WIDE_RATIO_MIN = 1.35`, `MIN_REP_DURATION_MS = 380 ms`.
- `fsmRepetitionTracker.js`: enters `JUMPING_OUT` when `armElevation > 55° || stanceMetric > 100 px`, `OVERHEAD_PEAK` at `≥ 138°` (`132°` sidewise), completes at `≤ 50°`. Aborted cycle (`< 48°`, `frameCount >= 5`) counts as **INVALID REP**. `postureEvaluator.js` veto: `maxArmAngle < 120°`.

### 3.8 Vertical Jump — CMJ ([verticalJumpEngine.js](file:///c:/project/Sports%20AI/sports-ai/src/services/verticalJumpEngine.js))
- Phases: `WAIT_START → STANDING → ECCENTRIC → AMORTIZATION → CONCENTRIC → AIRBORNE → LANDED`.
- Key constants: `G = 9.81 m/s²`, `ECCENTRIC_DIP_DELTA_Y = 0.030`, `KNEE_DIP_ANGLE = 152°`, `TAKEOFF_FOOT_LIFT_DELTA = 0.015`, `TAKEOFF_HIP_LIFT_DELTA = 0.020`, `LANDING_FOOT_TOUCH_DELTA = 0.035`, `WAIT_START_MS = 350`, `MIN_FLIGHT_MS = 120`, `MAX_FLIGHT_MS = 1200`, bounds `[5.0, 110.0] cm`.
- **Flight-time height formula:** $h_{\text{flight}} = \frac{g \cdot t_{\text{flight}}^2}{8}$
- **Sayers Peak Power (Watts):** $P_{\text{peak}} = 60.7 \cdot h_{\text{cm}} + 45.3 \cdot \text{mass}_{\text{kg}} - 2055$

### 3.9 Standing Broad Jump ([broadJumpEngine.js](file:///c:/project/Sports%20AI/sports-ai/src/services/broadJumpEngine.js))
- Phases: `WAIT_START → TAKEOFF_READY → CROUCH_PROPULSION → AIRBORNE → LANDING_STABILIZE → LANDED`.
- Thresholds: `CROUCH_KNEE_ANGLE = 142°`, `TAKEOFF_HEEL_LIFT_DELTA = 0.035`, `LANDING_HEEL_TOUCH_DELTA = 0.025`, `STABLE_FRAMES_REQUIRED = 4`, `STABLE_MAX_CHANGE_Y = 0.025`, `WAIT_START_MS = 400`, `MIN_FLIGHT_MS = 150`, `MAX_FLIGHT_MS = 1800`, `MIN_JUMP_DISTANCE_M = 0.35 m`.
- **Polynomial calibration regression** (trailing heel distance $x$):
  $$d_{\text{cm}} = -0.000361764 \cdot x^2 + 1.07447857 \cdot x + 8.18126511$$
  *(Note: requires real-world physical tape calibration verification on target camera/surface.)*

### 3.10 Other Camera / Sensor / Manual Tests
- **Running / Sprint Gait ([runningGaitEngine.js](file:///c:/project/Sports%20AI/sports-ai/src/services/runningGaitEngine.js)):** `OPTIMAL_CADENCE = 160–185 SPM`, `SPRINT_GCT_MAX_MS = 150 ms`, `MIN_STEP_INTERVAL_MS = 180 ms`, `OPTIMAL_TORSO_LEAN = 4°–13°` (max `20°`).
- **Single-Leg Balance (`fsmRepetitionTracker.js:1330`):** timer runs while `|rAnk.y - lAnk.y| > 0.08`.
- **Sit & Reach (`fsmRepetitionTracker.js:1367`):** `reachCm = round((rWri.x - rAnk.x) * 100)`, `repCount = max(0, reachCm + 15)`.
- **Shoulder Mobility (`fsmRepetitionTracker.js:1391`):** `gapCm = round(distPx(rWri, lWri, 640) * 0.15)`.
- **Lateral Movement (`fsmRepetitionTracker.js:1414`):** crosses `midX < 0.40` (`LEFT`) and `midX > 0.60` (`RIGHT`).
- **Shuttle Runs (`fiveTenFiveShuttleRun`, `fourByTenShuttle`), Beep Test, 600m/800m/1.6km Runs, Medicine Ball Throw, Reaction Test, Height, Weight, BMI:** Manual entry or stopwatch/protocol input (`ManualEntryTestScreen.js`); automated CV turn-line timing for shuttle runs is not yet implemented.

---

## 4. Individual Assessment Scoring (`evaluateSaiTestPerformance`)

Source: [saiNormsEvaluator.js](file:///c:/project/Sports%20AI/sports-ai/src/utils/saiNormsEvaluator.js).

### 4.1 App Benchmark Points
- **Standard 3-point matrix** (higher-is-better shown; lower-is-better reverses `>=` to `<=`):
  - `Excellent`: **3 pts** | `Good`: **2 pts** | `Average`: **1 pt** | else: **0 pts** (`Needs Improvement`).
- **Nelson Reaction Test (7-point scale):**
  - `≤ 0.124 s` (`≤ 7.5 cm`): **7 pts** | `≤ 0.180 s` (`≤ 15.9 cm`): **5 pts** | `≤ 0.204 s` (`≤ 20.4 cm`): **3 pts** | `≤ 0.239 s` (`≤ 28.0 cm`): **1 pt** | else: **0 pts**.
- **BMI (3-point general adult reference):** `18.5–24.9`: **3 pts** (`composite = 95`) | `< 18.5`: **1 pt** (`65`) | `25.0–29.9`: **1 pt** (`60`) | `> 29.9`: **0 pts** (`40`).
- **Height / Weight:** non-graded (`points = null`, `composite = 80` if physically valid).

### 4.2 Individual `compositeScore` (0–100)
- **Higher-is-better:**
  - $v \ge E$: $\min(\text{round}(90 + \frac{v - E}{\max(1, E)} \cdot 10), 99)$
  - $G \le v < E$: $\text{round}(80 + \frac{v - G}{\max(1, E - G)} \cdot 10)$
  - $A \le v < G$: $\text{round}(65 + \frac{v - A}{\max(1, G - A)} \cdot 15)$
  - $v < A$: $\max(\text{round}(\frac{v}{\max(1, A)} \cdot 60), 35)$
- **Lower-is-better:**
  - $v \le E$: `95`
  - $v > E$: $\text{clamp}(\text{round}(70 + \frac{A - v}{A - E} \cdot 20), 45, 98)$
  - Invalid / `≤ 0`: `30`
- **Nelson Reaction Test:** $\max(\min(\text{round}(\frac{\text{pts}}{7} \cdot 100), 100), 40)$ (invalid: `35`).

---

## 5. Fitness Component (Domain) Scores & Readiness Score ("APP Index")

*(Reminder: No separate `APP Index` exists in code; the composite index is `readinessScore`.)*

### 5.1 Domain Grouping (`computeOverallInsights` in [saiNormsEvaluator.js](file:///c:/project/Sports%20AI/sports-ai/src/utils/saiNormsEvaluator.js))
Uses personal-best `compositeScore` per canonical `testId` (no fabricated fallback constants):
- **Speed:** `thirtyMeterSprint`, `fiftyMeterSprint`, `fiveTenFiveShuttleRun`, `fourByTenShuttle`, `lateralMovement`, `reactionTest`, `jumpingJacks`
- **Power:** `verticalJump`, `standingLongJump`, `medicineBallThrow`
- **Strength & Endurance:** `squats`, `pushUps`, `sitUps`, `plank`, `partialCurlUp`, `lunges`, `sixHundredMeterRun`, `endurance800m`, `endurance1600m`, `beepTest`
- **Mobility:** `flexibilityTest`, `shoulderMobility`, `singleLegBalance`
- Each domain score = `Math.round(mean(matched test compositeScores))`, or `null` if untested.

### 5.2 Sufficiency Gate & `readinessScore`
- Requires **`≥ 2` distinct domains AND `≥ 2` completed tests**; otherwise returns `status: 'insufficient_data'` with `rankedSports: []`.
- In `saiNormsEvaluator.js`: `readinessScore = Math.round(mean(non-null domain scores))`.
  - Tiers: `≥ 90` `National Elite Tier 1` | `≥ 80` `State Academy Tier 2` | `≥ 70` `District Development Tier 3` | `< 70` `Grassroots Talent Pool`.
- In `recommendation_engine.py` / `recommendationEngine.js`: `readinessScore = round_half_up(mean(domain_scores.values()))`, where each test utility is clamped to `[30, 99]` (see §6).

---

## 6. Sports Recommendation Engine (MAUT Formula & Weights)

Sources: [recommendation_engine.py](file:///c:/project/Sports%20AI/backend/src/services/recommendation_engine.py), [recommendationEngine.js](file:///c:/project/Sports%20AI/sports-ai/src/services/recommendationEngine.js), [sportsRecommendationRules.json](file:///c:/project/Sports%20AI/sports-ai/src/data/sportsRecommendationRules.json).

1. **Test Utility Normalization `normalize_test_utility` (`[30, 99]`):**
   - Lower-is-better:
     - $v \le E$: $\min(99, \text{round}(95 + \frac{E - v}{\max(0.1, E)} \cdot 5))$
     - $E < v \le G$: $\text{round}(80 + \frac{G - v}{\max(0.1, G - E)} \cdot 15)$
     - $G < v \le A$: $\text{round}(65 + \frac{A - v}{\max(0.1, A - G)} \cdot 15)$
     - $v > A$: $\max(30, \text{round}(65 - \frac{v - A}{\max(0.1, A - G)} \cdot 20))$
   - Higher-is-better:
     - $v \ge E$: $\min(99, \text{round}(90 + \frac{v - E}{\max(1, E)} \cdot 10))$
     - $G \le v < E$: $\text{round}(80 + \frac{v - G}{\max(1, E - G)} \cdot 10)$
     - $A \le v < G$: $\text{round}(65 + \frac{v - A}{\max(1, G - A)} \cdot 15)$
     - $v < A$: $\max(30, \text{round}(\frac{v}{\max(1, A)} \cdot 60))$
2. **Per-Sport Weighted Fit Score (`[35, 98]`):**
   - $\text{rawUtility} = \frac{\sum_{t \in \text{tested}} w_t \cdot u_t}{\sum_{t \in \text{tested}} w_t}$
   - $\text{completeness} = \frac{\sum_{t \in \text{tested}} w_t}{\sum_{t \in \text{all}} w_t}$
   - $\text{essentialRatio} = \frac{|\text{essential} \cap \text{tested}|}{|\text{essential}|}$
   - $\text{provisionalFitScore} = \text{clamp}(\text{round}(\text{rawUtility} \cdot (0.80 + 0.20 \cdot \text{completeness}) \cdot (0.85 + 0.15 \cdot \text{essentialRatio})), 35, 98)$
   - Tiers: `≥ 88` `High Potential Match` | `≥ 78` `Moderate Potential Match` | `≥ 65` `Developing Candidate` | `< 65` `General Fitness Baseline`.
   - Sub-events (e.g., Athletics): `clamp(round(subRaw * (0.7 + 0.3 * subComp)), 35, 98)`.
   - Sorted by `(provisionalFitScore DESC, completeness DESC)`.
   - Asymmetry warning fired when `|domainScores.Speed - domainScores.Endurance| >= 30` for endurance-weighted sports.
3. **11 Configured Sports & Weights (`rulesVersion: v1.0.0`):**

| Sport | Essential Tests | Attribute Weights |
|---|---|---|
| **Cricket** | `thirtyMeterSprint`, `verticalJump` | 30m `0.25`, VJ `0.15`, MedBall `0.15`, Reaction `0.15`, 5-10-5 `0.15`, ShoulderMob `0.10`, Balance `0.05` |
| **Football** | `thirtyMeterSprint`, `fiveTenFiveShuttleRun` | 30m `0.25`, 5-10-5 `0.25`, Beep `0.20`, VJ `0.15`, 4×10 `0.15` |
| **Hockey** | `lateralMovement`, `fiveTenFiveShuttleRun` | Lateral `0.25`, 5-10-5 `0.20`, 30m `0.20`, Beep `0.20`, Plank `0.15` |
| **Badminton** | `lateralMovement`, `reactionTest` | Lateral `0.25`, Reaction `0.25`, 5-10-5 `0.20`, VJ `0.15`, ShoulderMob `0.15` |
| **Basketball** | `verticalJump`, `fiveTenFiveShuttleRun` | VJ `0.30`, 5-10-5 `0.25`, 30m `0.20`, BroadJump `0.15`, Beep `0.10` |
| **Volleyball** | `verticalJump`, `shoulderMobility` | VJ `0.35`, BroadJump `0.20`, ShoulderMob `0.20`, Lateral `0.15`, Reaction `0.10` |
| **Wrestling** | `pushUps`, `squats` | PushUps `0.25`, Squats `0.25`, Plank `0.20`, BroadJump `0.15`, SitUps `0.15` |
| **Boxing** | `medicineBallThrow`, `reactionTest` | MedBall `0.30`, Reaction `0.25`, PushUps `0.20`, Plank `0.15`, 5-10-5 `0.10` |
| **Kabaddi** | `standingLongJump`, `plank` | BroadJump `0.25`, Plank `0.25`, Squats `0.20`, 5-10-5 `0.15`, PushUps `0.15` |
| **Kho-Kho** | `thirtyMeterSprint`, `lateralMovement` | 30m `0.30`, Lateral `0.25`, 5-10-5 `0.20`, BroadJump `0.15`, Reaction `0.10` |
| **Athletics** | `thirtyMeterSprint`, `standingLongJump` | 30m `0.25`, BroadJump `0.25`, VJ `0.20`, 1.6km `0.15`, MedBall `0.15` |
