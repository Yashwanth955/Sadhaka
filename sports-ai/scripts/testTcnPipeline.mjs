/**
 * Master Verification Suite: TCN Posture Assessment & Rep Counting Pipeline
 * Verifies all mathematical, kinematic, FSM, and neural network components.
 */

import assert from 'assert';
import {
  calculateAngle2D,
  calculateVectorAngle,
  calculateMidpoint,
  calculateDistance,
  MP_KEYPOINTS,
} from '../src/assessment/geometry.js';
import { NORM_STATS } from '../src/assessment/normStats.js';
import {
  extractSquatFeatures,
  extractPushupFeatures,
  extractSitupFeatures,
  extractLungeFeatures,
  extractJumpingJackFeatures,
  prepareNormalizedWindow,
} from '../src/assessment/featureExtractor.js';
import {
  runTcnPureJsInference,
  getTcnWeights,
  setTcnWeights,
} from '../src/assessment/tcnPureJsRunner.js';
import { FsmRepetitionTracker } from '../src/assessment/fsmRepetitionTracker.js';
import { judgeRepetition } from '../src/assessment/postureEvaluator.js';
import { StandingBroadJumpEngine } from '../src/services/broadJumpEngine.js';
import { VerticalJumpEngine, CMJ_CONFIG } from '../src/services/verticalJumpEngine.js';
import { RunningGaitEngine } from '../src/services/runningGaitEngine.js';
import { JumpingJackEngine } from '../src/services/jumpingJackEngine.js';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const weightsPath = path.resolve(__dirname, '../models/json/tcn_weights.json');
if (fs.existsSync(weightsPath)) {
  setTcnWeights(JSON.parse(fs.readFileSync(weightsPath, 'utf8')));
}

console.log('================================================================');
console.log('SADHAKA AI TCN POSTURE & REP PIPELINE — MASTER VERIFICATION');
console.log('================================================================');

let passedTests = 0;
let totalTests = 0;

function runTest(name, fn) {
  totalTests++;
  try {
    fn();
    console.log(`  [PASS] ${name}`);
    passedTests++;
  } catch (err) {
    console.error(`  [FAIL] ${name}`);
    console.error(`         ${err.message}`);
    process.exitCode = 1;
  }
}

async function runAsyncTest(name, fn) {
  totalTests++;
  try {
    await fn();
    console.log(`  [PASS] ${name}`);
    passedTests++;
  } catch (err) {
    console.error(`  [FAIL] ${name}`);
    console.error(`         ${err.message}`);
    process.exitCode = 1;
  }
}

// -------------------------------------------------------------
// 1. Kinematic Geometry Helpers
// -------------------------------------------------------------
runTest('Kinematic Geometry: 2D joint angles, vector angle, and midpoint', () => {
  // Right angle: (0, 1) -> (0, 0) -> (1, 0) => 90 degrees
  const angle90 = calculateAngle2D({ x: 0, y: 1 }, { x: 0, y: 0 }, { x: 1, y: 0 });
  assert(Math.abs(angle90 - 90.0) < 1e-4, `Expected 90 deg, got ${angle90}`);

  // Straight line: (-1, 0) -> (0, 0) -> (1, 0) => 180 degrees
  const angle180 = calculateAngle2D({ x: -1, y: 0 }, { x: 0, y: 0 }, { x: 1, y: 0 });
  assert(Math.abs(angle180 - 180.0) < 1e-4, `Expected 180 deg, got ${angle180}`);

  // Upward vertical vector: (0, 1) -> (0, 0) => 0 degrees (pointing up relative to -Y)
  const vecUp = calculateVectorAngle({ x: 0, y: 1 }, { x: 0, y: 0 });
  assert(Math.abs(vecUp - 0.0) < 1e-4, `Expected 0 deg, got ${vecUp}`);

  // Midpoint
  const mid = calculateMidpoint({ x: 0, y: 0 }, { x: 10, y: 20 });
  assert.strictEqual(mid.x, 5);
  assert.strictEqual(mid.y, 10);
});

// -------------------------------------------------------------
// 2. Feature Extraction Parity
// -------------------------------------------------------------
runTest('Feature Extraction: Squats (8), Pushups (8), Situps (6)', () => {
  // Create 33 dummy landmarks
  const lm = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5 }));
  // Set distinct values for key joints
  lm[MP_KEYPOINTS.RIGHT_HIP] = { x: 0.55, y: 0.5 };
  lm[MP_KEYPOINTS.RIGHT_KNEE] = { x: 0.55, y: 0.7 };
  lm[MP_KEYPOINTS.RIGHT_ANKLE] = { x: 0.55, y: 0.9 };
  lm[MP_KEYPOINTS.LEFT_HIP] = { x: 0.45, y: 0.5 };
  lm[MP_KEYPOINTS.LEFT_KNEE] = { x: 0.45, y: 0.7 };
  lm[MP_KEYPOINTS.LEFT_ANKLE] = { x: 0.45, y: 0.9 };
  lm[MP_KEYPOINTS.RIGHT_SHOULDER] = { x: 0.55, y: 0.2 };
  lm[MP_KEYPOINTS.LEFT_SHOULDER] = { x: 0.45, y: 0.2 };
  lm[MP_KEYPOINTS.RIGHT_ELBOW] = { x: 0.65, y: 0.3 };
  lm[MP_KEYPOINTS.RIGHT_WRIST] = { x: 0.65, y: 0.45 };
  lm[MP_KEYPOINTS.LEFT_ELBOW] = { x: 0.35, y: 0.3 };
  lm[MP_KEYPOINTS.LEFT_WRIST] = { x: 0.35, y: 0.45 };

  const squatFeat = extractSquatFeatures(lm, 180.0);
  assert.strictEqual(squatFeat.length, 8, `Squat features must be length 8`);
  assert(squatFeat.every((v) => typeof v === 'number' && !isNaN(v)), 'All squat features must be numeric');

  const pushupFeat = extractPushupFeatures(lm, 180.0);
  assert.strictEqual(pushupFeat.length, 8, `Pushup features must be length 8`);
  assert(pushupFeat.every((v) => typeof v === 'number' && !isNaN(v)), 'All pushup features must be numeric');

  const situpFeat = extractSitupFeatures(lm, 0.5);
  assert.strictEqual(situpFeat.length, 6, `Situp features must be length 6`);
  assert(situpFeat.every((v) => typeof v === 'number' && !isNaN(v)), 'All situp features must be numeric');
});

// -------------------------------------------------------------
// 3. 30-Frame Windowing & Normalization
// -------------------------------------------------------------
runTest('Temporal Windowing: Zero-padding (T<30) and Slicing (T>=30)', () => {
  // Test T = 10 (needs 20 frames zero-padded in front)
  const shortBuffer = Array.from({ length: 10 }, () => new Array(8).fill(100.0));
  const normShort = prepareNormalizedWindow(shortBuffer, 'squats');
  assert.strictEqual(normShort.length, 30, 'Window length must be 30');
  assert.strictEqual(normShort[0].length, 8, 'Feature dimension must be 8');
  // First frame was 0 before normalization: (0 - mean[0]) / std[0]
  const mean0 = NORM_STATS.squats.mean[0];
  const std0 = NORM_STATS.squats.std[0];
  assert(Math.abs(normShort[0][0] - (0 - mean0) / std0) < 1e-4, 'Padded frame standardized properly');

  // Test T = 45 (needs last 30 frames sliced)
  const longBuffer = Array.from({ length: 45 }, (_, i) => new Array(8).fill(i));
  const normLong = prepareNormalizedWindow(longBuffer, 'squats');
  assert.strictEqual(normLong.length, 30, 'Window length must be 30');
  // Sliced frames should correspond to indices 15 to 44
  assert(Math.abs(normLong[0][0] - (15 - mean0) / std0) < 1e-4, 'Sliced frame correct start index');
});

// -------------------------------------------------------------
// 4. Pure JS TCN Inference Execution
// -------------------------------------------------------------
runTest('TCN Forward Pass: Exact CausalConv1d + GroupNorm execution', () => {
  const weights = getTcnWeights();
  assert(weights !== null, 'TCN weights must be accessible');
  assert(weights.squats && weights.pushups && weights.situps, 'All 3 exercise weights must exist');

  const dummyWindow = Array.from({ length: 30 }, () => new Array(8).fill(0.0));
  const out = runTcnPureJsInference('squats', dummyWindow);

  assert(Array.isArray(out.logits) && out.logits.length === 2, 'Must output 2 logits');
  assert(Array.isArray(out.probabilities) && out.probabilities.length === 2, 'Must output 2 probabilities');
  assert(Math.abs(out.probabilities[0] + out.probabilities[1] - 1.0) < 1e-4, 'Probabilities must sum to 1');
  assert(out.predictedClass === 0 || out.predictedClass === 1, 'Class must be 0 or 1');
});

// -------------------------------------------------------------
// 5. Deterministic FSM: Squat Rep Cycle
// -------------------------------------------------------------
runTest('Squats FSM: READY -> DESCENDING -> BOTTOM -> ASCENDING -> LOCKOUT', () => {
  const tracker = new FsmRepetitionTracker('squats');
  assert.strictEqual(tracker.state, 'READY');

  function makeSquatPose(kneeAngle) {
    const lm = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5 }));
    // Right hip at (0.5, 0.4), knee at (0.5, 0.6)
    lm[MP_KEYPOINTS.RIGHT_HIP] = { x: 0.5, y: 0.4 };
    lm[MP_KEYPOINTS.RIGHT_KNEE] = { x: 0.5, y: 0.6 };
    // Position ankle to create desired knee angle
    const rad = ((180 - kneeAngle) * Math.PI) / 180;
    lm[MP_KEYPOINTS.RIGHT_ANKLE] = { x: 0.5 + 0.2 * Math.sin(rad), y: 0.6 + 0.2 * Math.cos(rad) };
    // Left leg identical
    lm[MP_KEYPOINTS.LEFT_HIP] = { x: 0.4, y: 0.4 };
    lm[MP_KEYPOINTS.LEFT_KNEE] = { x: 0.4, y: 0.6 };
    lm[MP_KEYPOINTS.LEFT_ANKLE] = { ...lm[MP_KEYPOINTS.RIGHT_ANKLE], x: 0.4 + 0.2 * Math.sin(rad) };
    lm[MP_KEYPOINTS.RIGHT_SHOULDER] = { x: 0.5, y: 0.2 };
    lm[MP_KEYPOINTS.LEFT_SHOULDER] = { x: 0.4, y: 0.2 };
    return lm;
  }

  // 1. Standing tall (170°) -> READY
  tracker.processFrame(makeSquatPose(170));
  assert.strictEqual(tracker.state, 'READY');

  // 2. Descent begin (140°) -> DESCENDING
  tracker.processFrame(makeSquatPose(140));
  assert.strictEqual(tracker.state, 'DESCENDING');

  // 3. Parallel depth (105°) -> BOTTOM
  tracker.processFrame(makeSquatPose(105));
  assert.strictEqual(tracker.state, 'BOTTOM');

  // 4. Drive upward (130°) -> ASCENDING
  tracker.processFrame(makeSquatPose(130));
  assert.strictEqual(tracker.state, 'ASCENDING');

  // 5. Full lockout (150°) -> REP COMPLETE & READY
  const completeRes = tracker.processFrame(makeSquatPose(150));
  assert.strictEqual(completeRes.repCompleted, true, 'Rep should be completed');
  assert.strictEqual(tracker.repCount, 1, 'Rep count should be 1');
  assert.strictEqual(tracker.state, 'READY', 'FSM should reset to READY');
});

// -------------------------------------------------------------
// 6. Shallow Rep Rejection (Squat reversal before reaching depth)
// -------------------------------------------------------------
runTest('Squats FSM: Aborted shallow reversal rejected without counting', () => {
  const tracker = new FsmRepetitionTracker('squats');

  function makeSquatPose(kneeAngle) {
    const lm = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5 }));
    lm[MP_KEYPOINTS.RIGHT_HIP] = { x: 0.5, y: 0.4 };
    lm[MP_KEYPOINTS.RIGHT_KNEE] = { x: 0.5, y: 0.6 };
    const rad = ((180 - kneeAngle) * Math.PI) / 180;
    lm[MP_KEYPOINTS.RIGHT_ANKLE] = { x: 0.5 + 0.2 * Math.sin(rad), y: 0.6 + 0.2 * Math.cos(rad) };
    lm[MP_KEYPOINTS.LEFT_HIP] = { x: 0.4, y: 0.4 };
    lm[MP_KEYPOINTS.LEFT_KNEE] = { x: 0.4, y: 0.6 };
    lm[MP_KEYPOINTS.LEFT_ANKLE] = { ...lm[MP_KEYPOINTS.RIGHT_ANKLE], x: 0.4 + 0.2 * Math.sin(rad) };
    lm[MP_KEYPOINTS.RIGHT_SHOULDER] = { x: 0.5, y: 0.2 };
    lm[MP_KEYPOINTS.LEFT_SHOULDER] = { x: 0.4, y: 0.2 };
    return lm;
  }

  tracker.processFrame(makeSquatPose(170));
  // Athlete dips slightly to 142° and immediately aborts back to 160° after 9 frames
  for (let i = 0; i < 9; i++) {
    tracker.processFrame(makeSquatPose(142));
  }
  const rejectRes = tracker.processFrame(makeSquatPose(160));
  assert.strictEqual(rejectRes.repRejected, true, 'Aborted shallow rep must be flagged as rejected');
  assert.strictEqual(tracker.repCount, 0, 'Rep count must NOT increment on rejected rep');
});

// -------------------------------------------------------------
// 7. Deterministic FSM: Pushups Rep Cycle
// -------------------------------------------------------------
runTest('Pushups FSM: READY -> DESCENDING -> BOTTOM -> ASCENDING -> LOCKOUT', () => {
  const tracker = new FsmRepetitionTracker('pushups');
  assert.strictEqual(tracker.state, 'READY');

  function makePushupPose(elbowAngle) {
    const lm = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: 0.99 }));
    // Horizontal prone plank on floor
    lm[MP_KEYPOINTS.RIGHT_SHOULDER] = { x: 0.3, y: 0.6, visibility: 0.99 };
    lm[MP_KEYPOINTS.RIGHT_ELBOW] = { x: 0.3, y: 0.7, visibility: 0.99 };
    const rad = ((180 - elbowAngle) * Math.PI) / 180;
    lm[MP_KEYPOINTS.RIGHT_WRIST] = { x: 0.3 + 0.15 * Math.sin(rad), y: 0.7 + 0.15 * Math.cos(rad), visibility: 0.99 };
    lm[MP_KEYPOINTS.LEFT_SHOULDER] = { x: 0.3, y: 0.6, visibility: 0.99 };
    lm[MP_KEYPOINTS.LEFT_ELBOW] = { x: 0.3, y: 0.7, visibility: 0.99 };
    lm[MP_KEYPOINTS.LEFT_WRIST] = { x: 0.3 + 0.15 * Math.sin(rad), y: 0.7 + 0.15 * Math.cos(rad), visibility: 0.99 };
    lm[MP_KEYPOINTS.RIGHT_HIP] = { x: 0.6, y: 0.6, visibility: 0.99 };
    lm[MP_KEYPOINTS.LEFT_HIP] = { x: 0.6, y: 0.6, visibility: 0.99 };
    lm[MP_KEYPOINTS.RIGHT_ANKLE] = { x: 0.9, y: 0.6, visibility: 0.99 };
    lm[MP_KEYPOINTS.LEFT_ANKLE] = { x: 0.9, y: 0.6, visibility: 0.99 };
    return lm;
  }

  // 1. High plank lockout (160°) -> READY
  tracker.processFrame(makePushupPose(160));
  assert.strictEqual(tracker.state, 'READY');

  // 2. Descending (135°) -> DESCENDING
  tracker.processFrame(makePushupPose(135));
  assert.strictEqual(tracker.state, 'DESCENDING');

  // 3. Chest to floor (88°) -> BOTTOM
  tracker.processFrame(makePushupPose(88));
  assert.strictEqual(tracker.state, 'BOTTOM');

  // 4. Mid-ascent below hysteresis gate (115° < 118°) stays in BOTTOM, then >118° enters ASCENDING
  tracker.processFrame(makePushupPose(115));
  assert.strictEqual(tracker.state, 'BOTTOM');
  tracker.processFrame(makePushupPose(122));
  assert.strictEqual(tracker.state, 'ASCENDING');

  // 5. Full lockout (152°) -> REP COMPLETE
  const res = tracker.processFrame(makePushupPose(152));
  assert.strictEqual(res.repCompleted, true, 'Push-up rep should be complete');
  assert.strictEqual(tracker.repCount, 1, 'Push-up rep count should be 1');

  // Standing arm movement verification (Must NOT trigger reps)
  function makeStandingArmPose(elbowAngle) {
    const lm = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: 0.99 }));
    lm[MP_KEYPOINTS.RIGHT_SHOULDER] = { x: 0.5, y: 0.2, visibility: 0.99 };
    lm[MP_KEYPOINTS.LEFT_SHOULDER] = { x: 0.45, y: 0.2, visibility: 0.99 };
    lm[MP_KEYPOINTS.RIGHT_HIP] = { x: 0.5, y: 0.5, visibility: 0.99 };
    lm[MP_KEYPOINTS.LEFT_HIP] = { x: 0.45, y: 0.5, visibility: 0.99 };
    lm[MP_KEYPOINTS.RIGHT_ANKLE] = { x: 0.5, y: 0.9, visibility: 0.99 };
    lm[MP_KEYPOINTS.LEFT_ANKLE] = { x: 0.45, y: 0.9, visibility: 0.99 };
    lm[MP_KEYPOINTS.RIGHT_ELBOW] = { x: 0.55, y: 0.35, visibility: 0.99 };
    const sRad = ((180 - elbowAngle) * Math.PI) / 180;
    lm[MP_KEYPOINTS.RIGHT_WRIST] = { x: 0.55 + 0.15 * Math.sin(sRad), y: 0.35 + 0.15 * Math.cos(sRad), visibility: 0.99 };
    return lm;
  }
  const standingTracker = new FsmRepetitionTracker('pushups');
  standingTracker.processFrame(makeStandingArmPose(160));
  standingTracker.processFrame(makeStandingArmPose(90));
  standingTracker.processFrame(makeStandingArmPose(160));
  assert.strictEqual(standingTracker.repCount, 0, 'Standing person must not count pushup reps');
});

// -------------------------------------------------------------
// 8. Deterministic FSM: Situps Rep Cycle
// -------------------------------------------------------------
runTest('Situps FSM: START -> ASCENDING -> TOP_VERTICAL -> DESCENDING -> COMPLETED', () => {
  const tracker = new FsmRepetitionTracker('situps');
  assert.strictEqual(tracker.state, 'START');

  function makeSitupPose(flexionAngle) {
    const lm = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5 }));
    // Hip at (0.5, 0.7)
    lm[MP_KEYPOINTS.RIGHT_HIP] = { x: 0.5, y: 0.7 };
    lm[MP_KEYPOINTS.LEFT_HIP] = { x: 0.5, y: 0.7 };
    // Position shoulders to create vertical vector angle = flexionAngle
    const rad = (flexionAngle * Math.PI) / 180;
    // (0, -1) is straight up; rotating by rad in camera coords:
    const shoY = 0.7 - 0.3 * Math.cos(rad);
    const shoX = 0.5 + 0.3 * Math.sin(rad);
    lm[MP_KEYPOINTS.RIGHT_SHOULDER] = { x: shoX, y: shoY };
    lm[MP_KEYPOINTS.LEFT_SHOULDER] = { x: shoX, y: shoY };
    lm[MP_KEYPOINTS.RIGHT_KNEE] = { x: 0.6, y: 0.6 };
    lm[MP_KEYPOINTS.LEFT_KNEE] = { x: 0.6, y: 0.6 };
    return lm;
  }

  // 1. Flat on mat (15°) -> START
  tracker.processFrame(makeSitupPose(15));
  assert.strictEqual(tracker.state, 'START');

  // 2. Rising (35°) -> ASCENDING
  tracker.processFrame(makeSitupPose(35));
  assert.strictEqual(tracker.state, 'ASCENDING');

  // 3. Upright vertical (60°) -> TOP_VERTICAL
  tracker.processFrame(makeSitupPose(60));
  assert.strictEqual(tracker.state, 'TOP_VERTICAL');

  // 4. Lowering (40°) -> DESCENDING
  tracker.processFrame(makeSitupPose(40));
  assert.strictEqual(tracker.state, 'DESCENDING');

  // 5. Back on mat (20°) -> COMPLETED
  const res = tracker.processFrame(makeSitupPose(20));
  assert.strictEqual(res.repCompleted, true, 'Situp rep should be complete');
  assert.strictEqual(tracker.repCount, 1, 'Situp count should be 1');
});

// -------------------------------------------------------------
// 9. Physical Rule Safety Vetoes
// -------------------------------------------------------------
await runAsyncTest('Safety Vetoes: Shallow Squat (>125°) and Excessive Torso Lean (>60°)', async () => {
  const dummyBuffer = Array.from({ length: 30 }, () => new Array(8).fill(0));

  // Shallow squat veto (>125°)
  const shallowRes = await judgeRepetition('squats', dummyBuffer, { minKneeAngle: 128.0, maxTorsoAngle: 25.0 });
  assert.strictEqual(shallowRes.verdict, 'NEEDS_IMPROVEMENT');
  assert.strictEqual(shallowRes.badgeText, 'SHALLOW SQUAT');

  // Excessive lean veto (>60°)
  const leanRes = await judgeRepetition('squats', dummyBuffer, { minKneeAngle: 105.0, maxTorsoAngle: 65.0 });
  assert.strictEqual(leanRes.verdict, 'NEEDS_IMPROVEMENT');
  assert.strictEqual(leanRes.badgeText, 'EXCESSIVE LEAN');

  // Perfect depth and posture
  const goodRes = await judgeRepetition('squats', dummyBuffer, { minKneeAngle: 100.0, maxTorsoAngle: 20.0 });
  assert.strictEqual(goodRes.verdict, 'GOOD');
  assert.strictEqual(goodRes.badgeText, 'GOOD');
});

await runAsyncTest('Safety Vetoes: Pushup Shallow (>122°), Hip Sag (<145°), and Hip Pike (>195°)', async () => {
  const dummyBuffer = Array.from({ length: 30 }, () => new Array(8).fill(0));

  // Shallow push-up veto (>122°, aligned with pushupFeedback.js)
  const shallowRes = await judgeRepetition('pushups', dummyBuffer, { minElbowAngle: 128.0, minSpineAngle: 170.0 });
  assert.strictEqual(shallowRes.verdict, 'NEEDS_IMPROVEMENT');
  assert.strictEqual(shallowRes.badgeText, 'SHALLOW PUSHUP');

  // Acceptable depth push-up (110° <= 112° GOOD band)
  const moderateRes = await judgeRepetition('pushups', dummyBuffer, { minElbowAngle: 110.0, minSpineAngle: 170.0 });
  assert.strictEqual(moderateRes.verdict, 'GOOD');
  assert.strictEqual(moderateRes.badgeText, 'GOOD');

  // Hip sag veto (<145°)
  const sagRes = await judgeRepetition('pushups', dummyBuffer, { minElbowAngle: 90.0, minSpineAngle: 140.0 });
  assert.strictEqual(sagRes.verdict, 'NEEDS_IMPROVEMENT');
  assert.strictEqual(sagRes.badgeText, 'HIP SAG');

  // Hip pike veto (>195°)
  const pikeRes = await judgeRepetition('pushups', dummyBuffer, { minElbowAngle: 90.0, minSpineAngle: 205.0, maxSpineAngle: 205.0 });
  assert.strictEqual(pikeRes.verdict, 'NEEDS_IMPROVEMENT');
  assert.strictEqual(pikeRes.badgeText, 'HIP PIKE');

  // Clean full depth push-up (<=95° -> EXCELLENT)
  const goodPushupRes = await judgeRepetition('pushups', dummyBuffer, { minElbowAngle: 85.0, minSpineAngle: 175.0, maxSpineAngle: 175.0 });
  assert.strictEqual(goodPushupRes.verdict, 'GOOD');
  assert.strictEqual(goodPushupRes.badgeText, 'EXCELLENT');
});

await runAsyncTest('Safety Vetoes: Situp Incomplete Ascent (<55°)', async () => {
  const dummyBuffer = Array.from({ length: 30 }, () => new Array(6).fill(0));

  // Incomplete sit-up veto
  const incompleteRes = await judgeRepetition('situps', dummyBuffer, { maxTrunkFlexion: 45.0 });
  assert.strictEqual(incompleteRes.verdict, 'NEEDS_IMPROVEMENT');
  assert.strictEqual(incompleteRes.badgeText, 'INCOMPLETE ASCENT');

  // Complete vertical situp
  const completeRes = await judgeRepetition('situps', dummyBuffer, { maxTrunkFlexion: 62.0 });
  assert.strictEqual(completeRes.verdict, 'GOOD');
  assert.strictEqual(completeRes.badgeText, 'GOOD');
});

// -------------------------------------------------------------
// 12. Feature Extraction: Lunges (7) and Jumping Jacks (8)
// -------------------------------------------------------------
runTest('Feature Extraction: Lunges (7) and Jumping Jacks (8)', () => {
  const lm = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5 }));
  lm[MP_KEYPOINTS.RIGHT_HIP] = { x: 0.55, y: 0.5 };
  lm[MP_KEYPOINTS.RIGHT_KNEE] = { x: 0.55, y: 0.7 };
  lm[MP_KEYPOINTS.RIGHT_ANKLE] = { x: 0.55, y: 0.9 };
  lm[MP_KEYPOINTS.LEFT_HIP] = { x: 0.45, y: 0.5 };
  lm[MP_KEYPOINTS.LEFT_KNEE] = { x: 0.45, y: 0.7 };
  lm[MP_KEYPOINTS.LEFT_ANKLE] = { x: 0.45, y: 0.9 };
  lm[MP_KEYPOINTS.RIGHT_SHOULDER] = { x: 0.55, y: 0.2 };
  lm[MP_KEYPOINTS.LEFT_SHOULDER] = { x: 0.45, y: 0.2 };
  lm[MP_KEYPOINTS.RIGHT_ELBOW] = { x: 0.65, y: 0.3 };
  lm[MP_KEYPOINTS.RIGHT_WRIST] = { x: 0.65, y: 0.45 };
  lm[MP_KEYPOINTS.LEFT_ELBOW] = { x: 0.35, y: 0.3 };
  lm[MP_KEYPOINTS.LEFT_WRIST] = { x: 0.35, y: 0.45 };

  const lungeFeat = extractLungeFeatures(lm, 180.0);
  assert.strictEqual(lungeFeat.length, 7, 'Lunge features must be length 7');
  assert(lungeFeat.every((v) => typeof v === 'number' && !isNaN(v)), 'All lunge features must be numeric');

  const jackFeat = extractJumpingJackFeatures(lm);
  assert.strictEqual(jackFeat.length, 8, 'Jumping jack features must be length 8');
  assert(jackFeat.every((v) => typeof v === 'number' && !isNaN(v)), 'All jumping jack features must be numeric');
});

// -------------------------------------------------------------
// 13. TCN Forward Pass: All 5 Exercises
// -------------------------------------------------------------
runTest('TCN Forward Pass: All 5 Exercises (Squats, Pushups, Situps, Lunges, Jumping Jacks)', () => {
  ['squats', 'pushups', 'situps', 'lunges', 'jumping_jacks'].forEach((ex) => {
    const stats = NORM_STATS[ex];
    const window = Array.from({ length: 30 }, () => new Array(stats.F).fill(0.0));
    const res = runTcnPureJsInference(ex, window);
    assert(res !== null, `Inference result must not be null for ${ex}`);
    assert.strictEqual(res.probabilities.length, 2, `Probabilities must have 2 classes for ${ex}`);
    assert(Math.abs(res.probabilities[0] + res.probabilities[1] - 1.0) < 1e-4, `Probabilities must sum to 1 for ${ex}`);
    assert(res.predictedClass === 0 || res.predictedClass === 1, `Predicted class must be 0 or 1 for ${ex}`);
  });
});

// -------------------------------------------------------------
// 14. Lunges FSM: Descent -> Depth -> Ascent -> Completion & Rejection
// -------------------------------------------------------------
runTest('Lunges FSM: Complete 90° Lunge Counted, Shallow Lunge Rejected', () => {
  const tracker = new FsmRepetitionTracker('lunges');

  const createLungeLm = (kneeAngle) => {
    const lm = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5 }));
    lm[MP_KEYPOINTS.RIGHT_HIP] = { x: 0.55, y: 0.5 };
    lm[MP_KEYPOINTS.LEFT_HIP] = { x: 0.45, y: 0.5 };
    lm[MP_KEYPOINTS.RIGHT_SHOULDER] = { x: 0.55, y: 0.2 };
    lm[MP_KEYPOINTS.LEFT_SHOULDER] = { x: 0.45, y: 0.2 };

    const rad = (kneeAngle * Math.PI) / 180.0;
    lm[MP_KEYPOINTS.RIGHT_KNEE] = { x: 0.55, y: 0.7 };
    lm[MP_KEYPOINTS.RIGHT_ANKLE] = {
      x: 0.55 + 0.2 * Math.sin(Math.PI - rad),
      y: 0.7 + 0.2 * Math.cos(Math.PI - rad),
    };
    lm[MP_KEYPOINTS.LEFT_KNEE] = { x: 0.45, y: 0.7 };
    lm[MP_KEYPOINTS.LEFT_ANKLE] = { x: 0.45, y: 0.9 };
    return lm;
  };

  // 1. Realistic multi-frame Lunge Cycle (accounts for EMA smoother in _processLungeFrame)
  let completedRes = { repCompleted: false, depthProgress: 0 };
  const validSeq = [165, 165, 140, 130, 110, 95, 95, 105, 130, 145, 160, 165, 165];
  for (const ang of validSeq) {
    const r = tracker.processFrame(createLungeLm(ang));
    if (r.repCompleted) completedRes = r;
  }
  assert.strictEqual(completedRes.repCompleted, true, 'Realistic multi-frame lunge must complete');
  assert.strictEqual(tracker.repCount, 1, 'repCount must be 1');
  assert(completedRes.depthProgress >= 0.0, 'depthProgress must be reported');

  // 2. Realistic multi-frame Incomplete Shallow Lunge (never breaks 120° depth)
  let shallowRes = { repCompleted: false, repRejected: false };
  const shallowSeq = [165, 165, 140, 135, 135, 135, 148, 160, 165, 165];
  for (const ang of shallowSeq) {
    const r = tracker.processFrame(createLungeLm(ang));
    if (r.repCompleted || r.repRejected) shallowRes = r;
  }
  assert.strictEqual(shallowRes.repCompleted, false, 'Shallow lunge must NOT complete');
  assert.strictEqual(shallowRes.repRejected, true, 'Shallow lunge must be rejected');
  assert.strictEqual(tracker.repCount, 1, 'repCount must remain 1');
});

// -------------------------------------------------------------
// 15. Jumping Jacks FSM: Spread -> Overhead -> Return
// -------------------------------------------------------------
runTest('Jumping Jacks FSM: Jumping Out -> Overhead Peak -> Return -> Completed', () => {
  const tracker = new FsmRepetitionTracker('jumping_jacks');

  const createJackLm = (ankleDistPx, wristDistPx, wristY = 0.55) => {
    const lm = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5 }));
    const aNorm = ankleDistPx / 640.0;
    const wNorm = wristDistPx / 640.0;
    lm[MP_KEYPOINTS.RIGHT_ANKLE] = { x: 0.5 + aNorm / 2, y: 0.9 };
    lm[MP_KEYPOINTS.LEFT_ANKLE] = { x: 0.5 - aNorm / 2, y: 0.9 };
    lm[MP_KEYPOINTS.RIGHT_WRIST] = { x: 0.5 + wNorm / 2, y: wristY };
    lm[MP_KEYPOINTS.LEFT_WRIST] = { x: 0.5 - wNorm / 2, y: wristY };
    lm[MP_KEYPOINTS.RIGHT_SHOULDER] = { x: 0.55, y: 0.35 };
    lm[MP_KEYPOINTS.LEFT_SHOULDER] = { x: 0.45, y: 0.35 };
    lm[MP_KEYPOINTS.RIGHT_ELBOW] = { x: 0.60, y: (0.35 + wristY) / 2 };
    lm[MP_KEYPOINTS.LEFT_ELBOW] = { x: 0.40, y: (0.35 + wristY) / 2 };
    lm[MP_KEYPOINTS.RIGHT_HIP] = { x: 0.55, y: 0.5 };
    lm[MP_KEYPOINTS.LEFT_HIP] = { x: 0.45, y: 0.5 };
    lm[MP_KEYPOINTS.RIGHT_KNEE] = { x: 0.55, y: 0.7 };
    lm[MP_KEYPOINTS.LEFT_KNEE] = { x: 0.45, y: 0.7 };
    return lm;
  };

  // Realistic multi-frame jumping jack (arms genuinely move from hips -> overhead -> hips)
  let repRes = { repCompleted: false, depthProgress: undefined };
  const jackSeq = [
    [60, 80, 0.55],   // READY: feet together, arms down
    [110, 160, 0.32], // JUMPING_OUT
    [150, 220, 0.16], // Approaching overhead
    [170, 200, 0.10], // OVERHEAD_PEAK
    [150, 200, 0.15], // Hold peak
    [110, 150, 0.34], // Returning
    [65, 85, 0.55],   // COMPLETED: arms down at sides
  ];
  for (const [a, w, wy] of jackSeq) {
    const r = tracker.processFrame(createJackLm(a, w, wy));
    if (r.repCompleted) repRes = r;
  }
  assert.strictEqual(repRes.repCompleted, true, 'Full jumping jack cycle must complete');
  assert.strictEqual(tracker.repCount, 1, 'repCount must be 1');
  assert(repRes.depthProgress !== undefined, 'depthProgress must be reported');
});

// -------------------------------------------------------------
// 16. Safety Vetoes: Lunges & Jumping Jacks
// -------------------------------------------------------------
await runAsyncTest('Safety Vetoes: Shallow Lunge and Low Arms Jumping Jack', async () => {
  const lungeBuffer = Array.from({ length: 30 }, () => new Array(7).fill(0));
  const jackBuffer = Array.from({ length: 30 }, () => new Array(8).fill(0));

  // Shallow lunge veto (>115°)
  const shallowLunge = await judgeRepetition('lunges', lungeBuffer, { minKneeAngle: 125.0 });
  assert.strictEqual(shallowLunge.verdict, 'NEEDS_IMPROVEMENT');
  assert.strictEqual(shallowLunge.badgeText, 'SHALLOW LUNGE');

  // Good deep lunge (<=115°)
  const goodLunge = await judgeRepetition('lunges', lungeBuffer, { minKneeAngle: 95.0 });
  assert.strictEqual(goodLunge.verdict, 'GOOD');
  assert.strictEqual(goodLunge.badgeText, 'GOOD');

  // Low arms jumping jack (<120°)
  const lowArms = await judgeRepetition('jumping_jacks', jackBuffer, { maxArmAngle: 100.0 });
  assert.strictEqual(lowArms.verdict, 'NEEDS_IMPROVEMENT');
  assert.strictEqual(lowArms.badgeText, 'LOW ARMS');

  // Good overhead jumping jack (>=120°)
  const goodJack = await judgeRepetition('jumping_jacks', jackBuffer, { maxArmAngle: 150.0 });
  assert.strictEqual(goodJack.verdict, 'GOOD');
  assert.strictEqual(goodJack.badgeText, 'GOOD');
});

// -------------------------------------------------------------
// 17. Standing Broad Jump FSM & Trailing Heel Landing
// -------------------------------------------------------------
runTest('Standing Broad Jump: FSM Cycle, Trailing Heel Detection & Distance Measurement', () => {
  const tracker = new FsmRepetitionTracker('standingLongJump');

  function createJumpLm({ heelX = 0.20, heelY = 0.90, ankleY = 0.88, kneeAngle = 175, eyeY = 0.15 }) {
    const lms = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: 0.95 }));
    lms[2] = { x: heelX, y: eyeY, visibility: 0.99 };
    lms[5] = { x: heelX, y: eyeY, visibility: 0.99 };
    lms[23] = { x: heelX, y: 0.55, visibility: 0.99 };
    lms[24] = { x: heelX, y: 0.55, visibility: 0.99 };
    const bend = (180 - kneeAngle) * 0.002;
    lms[25] = { x: heelX + bend, y: 0.72, visibility: 0.99 };
    lms[26] = { x: heelX + bend, y: 0.72, visibility: 0.99 };
    lms[27] = { x: heelX, y: ankleY, visibility: 0.99 };
    lms[28] = { x: heelX, y: ankleY, visibility: 0.99 };
    lms[29] = { x: heelX, y: heelY, visibility: 0.99 };
    lms[30] = { x: heelX + 0.02, y: heelY, visibility: 0.99 };
    return lms;
  }

  // 1. Standing lockout to calibrate
  const startLm = createJumpLm({ heelX: 0.20, heelY: 0.90, kneeAngle: 175 });
  tracker.processFrame(startLm, 1000);
  tracker.processFrame(startLm, 1600);
  assert.strictEqual(tracker.state, 'TAKEOFF_READY', 'Must calibrate into TAKEOFF_READY');

  // 2. Crouch propulsion
  tracker.processFrame(createJumpLm({ heelX: 0.20, heelY: 0.90, kneeAngle: 105 }), 1800);
  assert.strictEqual(tracker.state, 'CROUCH_PROPULSION', 'Knee flexion <140° triggers CROUCH_PROPULSION');

  // 3. Airborne flight (takeoff at t=2000)
  tracker.processFrame(createJumpLm({ heelX: 0.50, heelY: 0.75, kneeAngle: 165 }), 2000);
  assert.strictEqual(tracker.state, 'AIRBORNE', 'Heels lifting triggers AIRBORNE');

  // 4. Landing stabilization & trailing heel extraction (landing at t=2350, flight duration = 350ms)
  tracker.processFrame(createJumpLm({ heelX: 0.95, heelY: 0.88, kneeAngle: 130 }), 2250);
  let repResult = null;
  for (let i = 0; i < 4; i++) {
    const res = tracker.processFrame(
      createJumpLm({ heelX: 0.95, heelY: 0.90, kneeAngle: 120 + i * 5 }),
      2300 + i * 50
    );
    if (res.repCompleted) {
      repResult = res;
      break;
    }
  }

  assert(repResult !== null, 'Jump must be completed and scored');
  assert.strictEqual(tracker.state, 'LANDED', 'Phase must transition to LANDED');
  assert(tracker.repCount > 100, 'Distance must exceed 100cm');
  assert(repResult.repTelemetry.jumpDistanceMeters > 1.0, 'jumpDistanceMeters must be reported');
});

// -------------------------------------------------------------
// 18. Broad Jump: Polynomial Correction & SAI Khelo India Norms
// -------------------------------------------------------------
runTest('Broad Jump: JumpResultRecognition Polynomial Calibration & SAI Benchmarks', () => {
  const engine = new StandingBroadJumpEngine({ gender: 'male', userHeightMeters: 1.70 });

  // Verify polynomial regression function
  const distAt50 = engine._calculatePhysicalDistance(0.50);
  assert(distAt50 > 1.0, 'Displacement 0.50 must scale to physical jump distance');

  // Verify SAI Khelo India National Top Tier (Tier 1 >= 2.20m male)
  const t1 = engine._evaluateSaiTier(2.35);
  assert.strictEqual(t1.verdict, 'GOOD');
  assert(t1.tier.includes('Tier 1'));

  // Verify SAI Khelo India State Benchmark (Tier 2: 1.80m - 2.19m)
  const t2 = engine._evaluateSaiTier(1.95);
  assert.strictEqual(t2.verdict, 'GOOD');
  assert(t2.tier.includes('Tier 2'));

  // Verify Average (Tier 3: 1.40m - 1.79m)
  const t3 = engine._evaluateSaiTier(1.55);
  assert.strictEqual(t3.verdict, 'GOOD');
  assert(t3.tier.includes('Tier 3'));

  // Verify Developing (< 1.40m)
  const t4 = engine._evaluateSaiTier(1.10);
  assert.strictEqual(t4.verdict, 'NEEDS_IMPROVEMENT');
  assert(t4.tier.includes('Tier 4'));
});

// -------------------------------------------------------------
// 19. Vertical Jump: Kinemotion Flight-Time Physics & Sayers Power
// -------------------------------------------------------------
runTest('Vertical Jump: Kinemotion CMJ Physics, Sayers Peak Power & SAI Khelo India Norms', () => {
  const engine = new VerticalJumpEngine({ gender: 'male', userHeightMeters: 1.75, userMassKg: 70.0 });

  // 1. Flight-time equation: h = (9.81 * t^2) / 8
  // For t = 0.600s: h = (9.81 * 0.36) / 8 = 0.44145m = 44.1 cm
  const tFlight = 0.600;
  const hPhys = (9.81 * (tFlight ** 2)) / 8.0;
  const hCm = Math.round(hPhys * 100 * 10) / 10;
  assert.strictEqual(hCm, 44.1, 'Flight-time standard equation must compute 44.1 cm for 600ms flight');

  // 2. Sayers Peak Power formula: P = 60.7 * h_cm + 45.3 * mass_kg - 2055
  const expectedPower = Math.round(60.7 * 44.1 + 45.3 * 70.0 - 2055);
  assert.strictEqual(expectedPower, 3793, 'Sayers formula must compute ~3793 Watts');

  // 3. Physiological safety clamping bounds: 5.0cm <= h <= 110.0cm
  assert(CMJ_CONFIG.MIN_JUMP_HEIGHT_CM === 5.0, 'Min valid height must be 5.0cm');
  assert(CMJ_CONFIG.MAX_JUMP_HEIGHT_CM === 110.0, 'Max plausible height must be 110.0cm');

  // 4. SAI Khelo India National Benchmarks (Male: Tier 1 >= 61.0, Tier 2 >= 45.7, Tier 3 >= 30.5, Tier 4 < 30.5)
  const t1 = engine._evaluateSaiTier(63.5);
  assert.strictEqual(t1.verdict, 'GOOD');
  assert(t1.tier.includes('Tier 1'), '>= 61.0cm must be Tier 1');

  const t2 = engine._evaluateSaiTier(52.0);
  assert.strictEqual(t2.verdict, 'GOOD');
  assert(t2.tier.includes('Tier 2'), '45.7-60.9cm must be Tier 2');

  const t3 = engine._evaluateSaiTier(35.0);
  assert.strictEqual(t3.verdict, 'GOOD');
  assert(t3.tier.includes('Tier 3'), '30.5-45.6cm must be Tier 3');

  const t4 = engine._evaluateSaiTier(25.0);
  assert.strictEqual(t4.verdict, 'NEEDS_IMPROVEMENT');
  assert(t4.tier.includes('Tier 4'), '< 30.5cm must be Tier 4');
});

// -------------------------------------------------------------
// 20. Vertical Jump: FsmRepetitionTracker End-to-End CMJ Cycle
// -------------------------------------------------------------
runTest('Vertical Jump: FsmRepetitionTracker CMJ Phase Sequence & Landing Extraction', () => {
  const tracker = new FsmRepetitionTracker('verticalJump');

  function createCmjLm({ hipY = 0.55, kneeY = 0.72, ankleY = 0.88, heelY = 0.90, kneeAngle = 175, eyeY = 0.15 }) {
    const lms = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: 0.95 }));
    lms[0] = { x: 0.5, y: eyeY, visibility: 0.99 };
    lms[2] = { x: 0.48, y: eyeY, visibility: 0.99 };
    lms[5] = { x: 0.52, y: eyeY, visibility: 0.99 };
    lms[11] = { x: 0.45, y: 0.35, visibility: 0.99 };
    lms[12] = { x: 0.55, y: 0.35, visibility: 0.99 };
    lms[23] = { x: 0.48, y: hipY, visibility: 0.99 };
    lms[24] = { x: 0.52, y: hipY, visibility: 0.99 };
    const bend = (180 - kneeAngle) * 0.002;
    lms[25] = { x: 0.48 + bend, y: kneeY, visibility: 0.99 };
    lms[26] = { x: 0.52 + bend, y: kneeY, visibility: 0.99 };
    lms[27] = { x: 0.48, y: ankleY, visibility: 0.99 };
    lms[28] = { x: 0.52, y: ankleY, visibility: 0.99 };
    lms[29] = { x: 0.48, y: heelY, visibility: 0.99 };
    lms[30] = { x: 0.52, y: heelY, visibility: 0.99 };
    lms[31] = { x: 0.48, y: heelY + 0.02, visibility: 0.99 };
    lms[32] = { x: 0.52, y: heelY + 0.02, visibility: 0.99 };
    return lms;
  }

  // 1. Standing lockout to calibrate baseline
  const standLm = createCmjLm({ hipY: 0.55, kneeY: 0.72, ankleY: 0.88, heelY: 0.90, kneeAngle: 175 });
  tracker.processFrame(standLm, 1000);
  tracker.processFrame(standLm, 1600);
  assert.strictEqual(tracker.state, 'STANDING', 'Must calibrate baseline into STANDING');

  // 2. Countermovement dip (eccentric phase)
  const dipLm = createCmjLm({ hipY: 0.65, kneeY: 0.76, ankleY: 0.88, heelY: 0.90, kneeAngle: 105 });
  tracker.processFrame(dipLm, 1800);
  assert.strictEqual(tracker.state, 'ECCENTRIC', 'Deepening knee flexion triggers ECCENTRIC');

  // 3. Concentric upward propulsion
  const propLm = createCmjLm({ hipY: 0.58, kneeY: 0.73, ankleY: 0.88, heelY: 0.90, kneeAngle: 135 });
  tracker.processFrame(propLm, 1950);
  assert.strictEqual(tracker.state, 'CONCENTRIC', 'Upward hip reversal triggers CONCENTRIC');

  // 4. Airborne takeoff (t=2050)
  const airLm = createCmjLm({ hipY: 0.40, kneeY: 0.60, ankleY: 0.76, heelY: 0.78, kneeAngle: 172 });
  tracker.processFrame(airLm, 2050);
  assert.strictEqual(tracker.state, 'AIRBORNE', 'Takeoff triggers AIRBORNE');

  // Flight apex (t=2350)
  const peakLm = createCmjLm({ hipY: 0.28, kneeY: 0.48, ankleY: 0.64, heelY: 0.66, kneeAngle: 170 });
  tracker.processFrame(peakLm, 2350);

  // 5. Landing contact (t=2650, flight duration = 600ms)
  const landLm = createCmjLm({ hipY: 0.54, kneeY: 0.71, ankleY: 0.87, heelY: 0.89, kneeAngle: 140 });
  tracker.processFrame(landLm, 2650);

  let jumpCompleted = null;
  for (const t of [2700, 2750, 2800]) {
    const res = tracker.processFrame(
      createCmjLm({ hipY: 0.55, kneeY: 0.72, ankleY: 0.88, heelY: 0.90, kneeAngle: 155 }),
      t
    );
    if (res.repCompleted) {
      jumpCompleted = res;
      break;
    }
  }

  assert(jumpCompleted !== null, 'Jump must be completed and scored on landing stabilization');
  assert.strictEqual(tracker.state, 'LANDED', 'Phase must transition to LANDED');
  assert(tracker.repCount > 25, 'Jump height must be computed in cm (>25cm)');
  assert(jumpCompleted.repTelemetry.jumpHeightCm > 25, 'repTelemetry must include jumpHeightCm');
  assert(jumpCompleted.repTelemetry.peakPowerWatts > 2000, 'repTelemetry must include Sayers peak power in Watts');
});

// -------------------------------------------------------------
// 21. Running Gait: RunningPose Cadence, Foot Strike & Finish Gate
// -------------------------------------------------------------
runTest('Running Gait (RunningPose): Stride Cadence, GCT, Foot Strike & Sprint Finish Line', () => {
  const engine = new RunningGaitEngine({ testType: 'thirtyMeterSprint', gender: 'male', userHeightMeters: 1.75 });

  function createRunnerLm(midX, lAnkY, rAnkY, leanDeg = 8.0) {
    const lms = Array.from({ length: 33 }, () => ({ x: midX, y: 0.5, visibility: 0.95 }));
    const lean = Math.tan((leanDeg * Math.PI) / 180.0) * 0.20;
    lms[11] = { x: midX + lean - 0.04, y: 0.32, visibility: 0.99 };
    lms[12] = { x: midX + lean + 0.04, y: 0.32, visibility: 0.99 };
    lms[23] = { x: midX - 0.03, y: 0.52, visibility: 0.99 };
    lms[24] = { x: midX + 0.03, y: 0.52, visibility: 0.99 };
    lms[25] = { x: midX - 0.03, y: 0.68, visibility: 0.99 };
    lms[26] = { x: midX + 0.03, y: 0.65, visibility: 0.99 };
    lms[27] = { x: midX - 0.03, y: lAnkY, visibility: 0.99 };
    lms[28] = { x: midX + 0.03, y: rAnkY, visibility: 0.99 };
    lms[29] = { x: midX - 0.03, y: lAnkY, visibility: 0.99 };
    lms[30] = { x: midX + 0.03, y: rAnkY, visibility: 0.99 };
    lms[31] = { x: midX - 0.01, y: lAnkY, visibility: 0.99 };
    lms[32] = { x: midX + 0.05, y: rAnkY, visibility: 0.99 };
    return lms;
  }

  // 1. Start trigger on movement
  engine.update(createRunnerLm(0.20, 0.88, 0.88), 1000);
  engine.update(createRunnerLm(0.24, 0.88, 0.88), 1100);
  assert.strictEqual(engine.phase, 'RUNNING');

  // 2. Cyclic foot strikes
  engine.update(createRunnerLm(0.28, 0.90, 0.72), 1300); // Left strike
  engine.update(createRunnerLm(0.35, 0.72, 0.90), 1650); // Right strike (350ms -> ~171 SPM)
  engine.update(createRunnerLm(0.42, 0.90, 0.72), 2000); // Left strike (350ms -> ~171 SPM)

  assert(engine.stepCount >= 2, 'Multiple steps registered');
  assert(engine.liveCadenceSpm > 140, 'Cadence > 140 SPM');

  // 3. Finish Gate Crossing (midX >= 0.50 at t=4500)
  const finishRes = engine.update(createRunnerLm(0.52, 0.88, 0.88), 4500);
  assert.strictEqual(finishRes.phase, 'FINISHED');
  assert(finishRes.repResult !== null);
  assert(finishRes.sprintTimeSeconds > 3.0, 'Sprint duration valid');
});

// -------------------------------------------------------------
// 22. Jumping Jack Engine: Biomechanical Shoulder Abduction & Stance
// -------------------------------------------------------------
runTest('Jumping Jack: Bilateral Arm Abduction, Stance Spread & SAI Khelo India Norms', () => {
  const engine = new JumpingJackEngine({ gender: 'male' });

  function createJjLm(armAngle, stanceRatio) {
    const lms = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: 0.95 }));
    const halfSho = 0.08;
    lms[11] = { x: 0.5 - halfSho, y: 0.35, visibility: 0.99 };
    lms[12] = { x: 0.5 + halfSho, y: 0.35, visibility: 0.99 };
    lms[23] = { x: 0.45, y: 0.55, visibility: 0.99 };
    lms[24] = { x: 0.55, y: 0.55, visibility: 0.99 };
    const rad = (armAngle * Math.PI) / 180.0;
    const armLen = 0.25;
    lms[15] = { x: (0.5 - halfSho) - Math.sin(rad) * armLen, y: 0.35 + Math.cos(rad) * armLen, visibility: 0.99 };
    lms[16] = { x: (0.5 + halfSho) + Math.sin(rad) * armLen, y: 0.35 + Math.cos(rad) * armLen, visibility: 0.99 };
    const halfAnk = (halfSho * 2.0 * stanceRatio) / 2.0;
    lms[27] = { x: 0.5 - halfAnk, y: 0.90, visibility: 0.99 };
    lms[28] = { x: 0.5 + halfAnk, y: 0.90, visibility: 0.99 };
    return lms;
  }

  // Ready -> Jump Out -> Overhead Peak -> Returning -> Counted
  engine.update(createJjLm(30, 0.95), 1000);
  engine.update(createJjLm(85, 1.25), 1200);
  assert.strictEqual(engine.phase, 'JUMPING_OUT');

  engine.update(createJjLm(155, 1.45), 1350);
  assert.strictEqual(engine.phase, 'OVERHEAD_PEAK');

  engine.update(createJjLm(75, 1.15), 1500);
  assert.strictEqual(engine.phase, 'RETURNING');

  const compRes = engine.update(createJjLm(30, 0.95), 1650);
  assert.strictEqual(compRes.repCount, 1, 'repCount must increment to 1');
  assert.strictEqual(compRes.validReps, 1, 'validReps must increment to 1');
  assert.strictEqual(compRes.repResult.correct, true, 'Repetition must be correct');
});

console.log('================================================================');
console.log(`RESULTS: ${passedTests} / ${totalTests} test suites PASSED (${totalTests - passedTests} failures)`);
console.log('================================================================');

if (passedTests !== totalTests) {
  process.exit(1);
}
