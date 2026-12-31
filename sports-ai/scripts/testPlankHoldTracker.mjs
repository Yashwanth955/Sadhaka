/**
 * Test Suite: Plank Hold FSM Biomechanical Verification
 * Tests:
 * 1. Proper horizontal prone plank: timer accumulates seconds
 * 2. Hip sag: timer pauses, posture becomes 'SAG', cue prompts lifting hips
 * 3. Recovery to proper form: timer resumes
 * 4. Hip pike: timer pauses, posture becomes 'PIKE', cue prompts lowering hips
 * 5. Standing up: timer pauses, posture becomes 'ALIGN_BODY'
 * 6. Score strictly equals proper hold seconds
 */

import assert from 'assert';
import { FsmRepetitionTracker } from '../src/assessment/fsmRepetitionTracker.js';
import { MP_KEYPOINTS } from '../src/assessment/geometry.js';

function createPlankLandmarks({
  isStanding = false,
  shoY = 0.55,
  hipY = 0.55,
  ankY = 0.55,
  shoX = 0.25,
  hipX = 0.50,
  ankX = 0.80,
} = {}) {
  const lm = [];
  for (let i = 0; i < 33; i++) {
    lm.push({ x: 0.5, y: 0.5, z: 0, visibility: 0.95 });
  }

  if (isStanding) {
    // Upright vertical posture
    lm[MP_KEYPOINTS.LEFT_SHOULDER] = { x: 0.50, y: 0.20, z: 0, visibility: 0.95 };
    lm[MP_KEYPOINTS.RIGHT_SHOULDER] = { x: 0.50, y: 0.20, z: 0, visibility: 0.95 };
    lm[MP_KEYPOINTS.LEFT_HIP] = { x: 0.50, y: 0.50, z: 0, visibility: 0.95 };
    lm[MP_KEYPOINTS.RIGHT_HIP] = { x: 0.50, y: 0.50, z: 0, visibility: 0.95 };
    lm[MP_KEYPOINTS.LEFT_ANKLE] = { x: 0.50, y: 0.88, z: 0, visibility: 0.95 };
    lm[MP_KEYPOINTS.RIGHT_ANKLE] = { x: 0.50, y: 0.88, z: 0, visibility: 0.95 };
    lm[MP_KEYPOINTS.LEFT_KNEE] = { x: 0.50, y: 0.70, z: 0, visibility: 0.95 };
    lm[MP_KEYPOINTS.RIGHT_KNEE] = { x: 0.50, y: 0.70, z: 0, visibility: 0.95 };
    return lm;
  }

  // Prone horizontal posture
  lm[MP_KEYPOINTS.LEFT_SHOULDER] = { x: shoX, y: shoY, z: 0, visibility: 0.95 };
  lm[MP_KEYPOINTS.RIGHT_SHOULDER] = { x: shoX, y: shoY, z: 0, visibility: 0.95 };
  lm[MP_KEYPOINTS.LEFT_HIP] = { x: hipX, y: hipY, z: 0, visibility: 0.95 };
  lm[MP_KEYPOINTS.RIGHT_HIP] = { x: hipX, y: hipY, z: 0, visibility: 0.95 };
  lm[MP_KEYPOINTS.LEFT_ANKLE] = { x: ankX, y: ankY, z: 0, visibility: 0.95 };
  lm[MP_KEYPOINTS.RIGHT_ANKLE] = { x: ankX, y: ankY, z: 0, visibility: 0.95 };
  lm[MP_KEYPOINTS.LEFT_KNEE] = { x: (hipX + ankX) / 2, y: (hipY + ankY) / 2, z: 0, visibility: 0.95 };
  lm[MP_KEYPOINTS.RIGHT_KNEE] = { x: (hipX + ankX) / 2, y: (hipY + ankY) / 2, z: 0, visibility: 0.95 };

  return lm;
}

console.log('================================================================');
console.log('RUNNING PLANK HOLD TRACKER VERIFICATION');
console.log('================================================================');

let passed = 0;
let total = 0;

function test(name, fn) {
  total++;
  try {
    fn();
    console.log(`  [PASS] ${name}`);
    passed++;
  } catch (err) {
    console.error(`  [FAIL] ${name}`);
    console.error(`         ${err.message}`);
  }
}

// 1. Initial State
test('Initial state: zero hold time, ready status', () => {
  const tracker = new FsmRepetitionTracker('plank');
  assert.strictEqual(tracker.properHoldSeconds, 0);
  assert.strictEqual(tracker.repCount, 0);
  assert.strictEqual(tracker.validReps, 0);
  assert.strictEqual(tracker.invalidReps, 0);
  assert.strictEqual(tracker.isPlankProper, false);
});

// 2. Standing up does not start timer
test('Standing up does not start timer (ALIGN_BODY)', () => {
  const tracker = new FsmRepetitionTracker('plank');
  const standingLm = createPlankLandmarks({ isStanding: true });

  for (let i = 0; i < 5; i++) {
    const res = tracker.processFrame(standingLm);
    assert.strictEqual(res.isProperHold, false);
    assert.strictEqual(res.fsmState, 'ALIGN_BODY');
    assert.strictEqual(tracker.properHoldSeconds, 0);
  }
});

// 3. Proper Horizontal Plank Accumulates Hold Time
test('Proper horizontal plank accumulates hold seconds', () => {
  const tracker = new FsmRepetitionTracker('plank');
  const properLm = createPlankLandmarks({ shoY: 0.55, hipY: 0.55, ankY: 0.55 });

  // Frame 1 initializes lastPlankFrameTime
  let res = tracker.processFrame(properLm);
  assert.strictEqual(res.isProperHold, true);
  assert.strictEqual(res.fsmState, 'PROPER');

  // Simulate 3 seconds of proper frames (30 frames at 100ms dt)
  for (let f = 0; f < 30; f++) {
    tracker.lastPlankFrameTime = Date.now() - 100;
    res = tracker.processFrame(properLm);
    assert.strictEqual(res.isProperHold, true);
  }

  assert.ok(tracker.properHoldSeconds >= 2.9, `Expected ~3s proper hold, got ${tracker.properHoldSeconds}s`);
  assert.strictEqual(tracker.holdDurationSec, 3);
  assert.strictEqual(tracker.repCount, 3);
  assert.strictEqual(tracker.validReps, 3);
  assert.strictEqual(tracker.invalidReps, 0);
});

// 4. Hip Sagging Pauses Timer
test('Hip sag pauses timer and alerts athlete to lift hips', () => {
  const tracker = new FsmRepetitionTracker('plank');
  const properLm = createPlankLandmarks({ shoY: 0.55, hipY: 0.55, ankY: 0.55 });
  const sagLm = createPlankLandmarks({ shoY: 0.55, hipY: 0.68, ankY: 0.55 }); // Hips lower towards floor

  // Run 10 proper frames (1.0 second)
  tracker.processFrame(properLm);
  for (let f = 0; f < 10; f++) {
    tracker.lastPlankFrameTime = Date.now() - 100;
    tracker.processFrame(properLm);
  }
  const holdAtSag = tracker.properHoldSeconds;
  assert.ok(holdAtSag >= 0.9 && holdAtSag <= 1.1, `Hold at sag should be ~1.0s, got ${holdAtSag}s`);

  // Run 15 sagged frames (1.5 seconds while sagging)
  for (let f = 0; f < 15; f++) {
    tracker.lastPlankFrameTime = Date.now() - 100;
    const res = tracker.processFrame(sagLm);
    assert.strictEqual(res.isProperHold, false);
    assert.strictEqual(res.fsmState, 'SAG');
    assert.ok(res.feedbackCue.includes('sagging') || res.feedbackCue.includes('lift hips'));
  }

  // Timer must NOT have advanced during sag!
  assert.strictEqual(tracker.properHoldSeconds, holdAtSag, 'Timer must strictly pause during hip sag');
});

// 5. Hip Pike Pauses Timer
test('Hip pike pauses timer and alerts athlete to lower hips', () => {
  const tracker = new FsmRepetitionTracker('plank');
  const properLm = createPlankLandmarks({ shoY: 0.55, hipY: 0.55, ankY: 0.55 });
  const pikeLm = createPlankLandmarks({ shoY: 0.60, hipY: 0.40, ankY: 0.60 }); // Hips piked up towards ceiling

  // Run 10 proper frames (1.0 second)
  tracker.processFrame(properLm);
  for (let f = 0; f < 10; f++) {
    tracker.lastPlankFrameTime = Date.now() - 100;
    tracker.processFrame(properLm);
  }
  const holdAtPike = tracker.properHoldSeconds;

  // Run 15 piked frames (1.5 seconds while piking)
  for (let f = 0; f < 15; f++) {
    tracker.lastPlankFrameTime = Date.now() - 100;
    const res = tracker.processFrame(pikeLm);
    assert.strictEqual(res.isProperHold, false);
    assert.strictEqual(res.fsmState, 'PIKE');
    assert.ok(res.feedbackCue.includes('piked') || res.feedbackCue.includes('Lower hips'));
  }

  // Timer must NOT have advanced during pike!
  assert.strictEqual(tracker.properHoldSeconds, holdAtPike, 'Timer must strictly pause during hip pike');
});

// 6. Resuming Proper Form Resumes Timer Seamlessly
test('Resuming proper form resumes timer without losing prior seconds', () => {
  const tracker = new FsmRepetitionTracker('plank');
  const properLm = createPlankLandmarks({ shoY: 0.55, hipY: 0.55, ankY: 0.55 });
  const sagLm = createPlankLandmarks({ shoY: 0.55, hipY: 0.68, ankY: 0.55 });

  // 1. Hold proper for 1.0s (10 frames)
  tracker.processFrame(properLm);
  for (let f = 0; f < 10; f++) {
    tracker.lastPlankFrameTime = Date.now() - 100;
    tracker.processFrame(properLm);
  }
  assert.strictEqual(Math.round(tracker.properHoldSeconds), 1);

  // 2. Sag for 2.0s (20 frames) -> Timer paused
  for (let f = 0; f < 20; f++) {
    tracker.lastPlankFrameTime = Date.now() - 100;
    tracker.processFrame(sagLm);
  }
  assert.strictEqual(Math.round(tracker.properHoldSeconds), 1);

  // 3. Resume proper form for 2.0s (20 frames) -> Timer advances to ~3s
  for (let f = 0; f < 20; f++) {
    tracker.lastPlankFrameTime = Date.now() - 100;
    const res = tracker.processFrame(properLm);
    assert.strictEqual(res.isProperHold, true);
  }
  assert.strictEqual(Math.round(tracker.properHoldSeconds), 3);
  assert.strictEqual(tracker.holdDurationSec, 3);
  assert.strictEqual(tracker.repCount, 3);
  assert.strictEqual(tracker.validReps, 3);
  assert.strictEqual(tracker.invalidReps, 0);
});

console.log('================================================================');
console.log(`TOTAL PLANK TESTS: ${total} | PASSED: ${passed} | FAILED: ${total - passed}`);
console.log('================================================================');
if (passed === total) {
  process.exit(0);
} else {
  process.exit(1);
}
