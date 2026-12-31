import assert from 'assert';
import { PushupEngine, MP_LANDMARKS } from './pushupEngine.js';
import { FsmRepetitionTracker } from '../assessment/fsmRepetitionTracker.js';

console.log('\n============================================================');
console.log('   PUSH-UP & PLANK COUNTING & VERDICT VERIFICATION SUITE    ');
console.log('============================================================\n');

function createPronePlankLandmarks(elbowAngle = 160.0, spineAngle = 175.0) {
  const lm = [];
  for (let i = 0; i < 33; i++) {
    lm.push({ x: 0.5, y: 0.5, z: 0.0, visibility: 0.99 });
  }

  // Prone body stretched horizontally on floor
  lm[12] = { x: 0.28, y: 0.60, z: 0.0, visibility: 0.99 }; // RIGHT_SHOULDER
  lm[11] = { x: 0.28, y: 0.60, z: 0.0, visibility: 0.30 }; // LEFT_SHOULDER

  const rad = ((180.0 - elbowAngle) * Math.PI) / 180.0;
  lm[14] = { x: 0.28, y: 0.70, z: 0.0, visibility: 0.99 }; // RIGHT_ELBOW
  lm[16] = {
    x: 0.28 + 0.15 * Math.sin(rad),
    y: 0.70 + 0.15 * Math.cos(rad),
    z: 0.0,
    visibility: 0.99,
  }; // RIGHT_WRIST

  lm[13] = { x: 0.28, y: 0.70, z: 0.0, visibility: 0.30 };
  lm[15] = { x: 0.28, y: 0.85, z: 0.0, visibility: 0.30 };

  const spineDeviation = (180.0 - spineAngle) * 0.004;
  lm[24] = { x: 0.55, y: 0.60 + spineDeviation, z: 0.0, visibility: 0.99 }; // RIGHT_HIP
  lm[23] = { x: 0.55, y: 0.60 + spineDeviation, z: 0.0, visibility: 0.30 }; // LEFT_HIP

  lm[28] = { x: 0.85, y: 0.60, z: 0.0, visibility: 0.99 }; // RIGHT_ANKLE
  lm[27] = { x: 0.85, y: 0.60, z: 0.0, visibility: 0.30 }; // LEFT_ANKLE

  lm[26] = { x: 0.70, y: (0.60 + spineDeviation + 0.60) / 2, z: 0.0, visibility: 0.99 }; // RIGHT_KNEE
  lm[25] = { x: 0.70, y: (0.60 + spineDeviation + 0.60) / 2, z: 0.0, visibility: 0.30 }; // LEFT_KNEE

  return lm;
}

function createStandingLandmarks() {
  const lm = [];
  for (let i = 0; i < 33; i++) {
    lm.push({ x: 0.5, y: 0.5, z: 0.0, visibility: 0.99 });
  }
  lm[12] = { x: 0.50, y: 0.20, z: 0.0, visibility: 0.99 };
  lm[11] = { x: 0.45, y: 0.20, z: 0.0, visibility: 0.99 };
  lm[24] = { x: 0.50, y: 0.50, z: 0.0, visibility: 0.99 };
  lm[23] = { x: 0.45, y: 0.50, z: 0.0, visibility: 0.99 };
  lm[28] = { x: 0.50, y: 0.92, z: 0.0, visibility: 0.99 };
  lm[27] = { x: 0.45, y: 0.92, z: 0.0, visibility: 0.99 };
  return lm;
}

// ---------------------------------------------------------------------------
// TEST 1: Pushup Multiple Consecutive Reps Counted & Accepted as CORRECT
// ---------------------------------------------------------------------------
console.log('--- TEST 1: Pushup Multiple Reps (Counted & Judged CORRECT) ---');
const pushup = new PushupEngine();
let t = 1000;

// Setup in high plank
for (let i = 0; i < 10; i++) {
  t += 50;
  pushup.update(createPronePlankLandmarks(160, 175), t);
}
assert.strictEqual(pushup.phase, 'READY');

// Perform Rep 1 (depth to 92°)
for (let angle = 155; angle >= 92; angle -= 6) {
  t += 50;
  pushup.update(createPronePlankLandmarks(angle, 175), t);
}
for (let angle = 95; angle <= 160; angle += 6) {
  t += 50;
  pushup.update(createPronePlankLandmarks(angle, 175), t);
}
assert.strictEqual(pushup.totalReps, 1, 'Pushup Rep 1 counted');
assert.strictEqual(pushup.correctReps, 1, 'Pushup Rep 1 accepted as CORRECT');

// Perform Rep 2 (depth to 105° - moderate realistic depth)
for (let angle = 155; angle >= 105; angle -= 6) {
  t += 50;
  pushup.update(createPronePlankLandmarks(angle, 170), t);
}
for (let angle = 110; angle <= 160; angle += 6) {
  t += 50;
  pushup.update(createPronePlankLandmarks(angle, 170), t);
}
assert.strictEqual(pushup.totalReps, 2, 'Pushup Rep 2 counted');
assert.strictEqual(pushup.correctReps, 2, 'Pushup Rep 2 accepted as CORRECT');

// Perform Rep 3 (depth to 112° - good pushup)
for (let angle = 155; angle >= 112; angle -= 6) {
  t += 50;
  pushup.update(createPronePlankLandmarks(angle, 168), t);
}
for (let angle = 115; angle <= 160; angle += 6) {
  t += 50;
  pushup.update(createPronePlankLandmarks(angle, 168), t);
}
assert.strictEqual(pushup.totalReps, 3, 'Pushup Rep 3 counted');
assert.strictEqual(pushup.correctReps, 3, 'Pushup Rep 3 accepted as CORRECT');
console.log('  [PASS] All 3 pushup repetitions counted and accepted as CORRECT!\n');

// ---------------------------------------------------------------------------
// TEST 2: Plank Hold Seconds Continuously Accumulate & Accepted
// ---------------------------------------------------------------------------
console.log('--- TEST 2: Plank Hold Seconds (Continuously Counts Hold Time) ---');
const plankTracker = new FsmRepetitionTracker('plank');
let plankTime = 1000;

// Frame 1: Establish baseline time
plankTracker.processFrame(createPronePlankLandmarks(160, 165), plankTime);

// Simulate 5 seconds of plank hold (50 frames x 100ms)
for (let step = 1; step <= 50; step++) {
  plankTime += 100;
  const res = plankTracker.processFrame(createPronePlankLandmarks(160, 165), plankTime);
  assert.strictEqual(res.isProperHold, true, `Step ${step}: Should be proper hold`);
  assert(res.fsmState === 'PROPER' || res.fsmState === 'HOLDING', `Step ${step}: State should be PROPER or HOLDING`);
}

assert(plankTracker.properHoldSeconds >= 4.9, `Hold seconds should be >= 4.9s, got ${plankTracker.properHoldSeconds}s`);
assert.strictEqual(plankTracker.holdDurationSec, 5, 'Hold duration should be 5 seconds');
assert.strictEqual(plankTracker.validReps, 5, 'Valid reps score should be 5 seconds');
console.log(`  [PASS] Plank held for ${plankTracker.holdDurationSec}s counted accurately and accepted as CORRECT!\n`);

// ---------------------------------------------------------------------------
// TEST 3: Standing Person Does NOT Count Plank Seconds
// ---------------------------------------------------------------------------
console.log('--- TEST 3: Standing Person Does NOT Count Plank Seconds ---');
const standingPlankTracker = new FsmRepetitionTracker('plank');
let standTime = 1000;

for (let step = 0; step < 20; step++) {
  standTime += 100;
  const res = standingPlankTracker.processFrame(createStandingLandmarks(), standTime);
  assert.strictEqual(res.isProperHold, false, 'Standing should NOT be proper hold');
}
assert.strictEqual(standingPlankTracker.holdDurationSec, 0, 'Standing person must have 0 hold seconds');
console.log('  [PASS] Standing person correctly registered 0 plank seconds!\n');

// ---------------------------------------------------------------------------
// TEST 4: Immediate Descent Push-Up (Auto-starts from WAIT_START)
// ---------------------------------------------------------------------------
console.log('--- TEST 4: Pushup Immediate Descent Without Pre-Hold ---');
const quickPushup = new PushupEngine();
let quickT = 2000;

// Athlete immediately descends into pushup from floor plank
for (let angle = 135; angle >= 95; angle -= 5) {
  quickT += 50;
  quickPushup.update(createPronePlankLandmarks(angle, 170), quickT);
}
assert(quickPushup.phase === 'BOTTOM' || quickPushup.phase === 'DESCENDING' || quickPushup.phase === 'ASCENDING');

for (let angle = 95; angle <= 145; angle += 5) {
  quickT += 50;
  quickPushup.update(createPronePlankLandmarks(angle, 170), quickT);
}
assert.strictEqual(quickPushup.totalReps, 1, 'Quick pushup must be counted');
assert.strictEqual(quickPushup.correctReps, 1, 'Quick pushup must be accepted as CORRECT');
console.log('  [PASS] Immediate descent pushup correctly counted and judged CORRECT!\n');

// ---------------------------------------------------------------------------
// TEST 5: Moderate Depth Push-Up (120°) Accepted as CORRECT
// ---------------------------------------------------------------------------
console.log('--- TEST 5: Moderate Depth Push-Up (120°) Accepted as CORRECT ---');
const moderatePushup = new PushupEngine();
let modT = 3000;

for (let i = 0; i < 8; i++) {
  modT += 50;
  moderatePushup.update(createPronePlankLandmarks(150, 165), modT);
}
for (let angle = 140; angle >= 120; angle -= 4) {
  modT += 50;
  moderatePushup.update(createPronePlankLandmarks(angle, 165), modT);
}
for (let angle = 122; angle <= 148; angle += 4) {
  modT += 50;
  moderatePushup.update(createPronePlankLandmarks(angle, 165), modT);
}
assert.strictEqual(moderatePushup.totalReps, 1, 'Moderate pushup counted');
assert.strictEqual(moderatePushup.correctReps, 1, 'Moderate pushup accepted as CORRECT');
console.log('  [PASS] Moderate depth pushup correctly counted and judged CORRECT!\n');

// ---------------------------------------------------------------------------
// TEST 6: Plank with Occluded/Off-Screen Feet (Counts Hold Time Reliably)
// ---------------------------------------------------------------------------
console.log('--- TEST 6: Plank with Occluded Feet (Knee-Based Alignment) ---');
const occludedPlankTracker = new FsmRepetitionTracker('plank');
let occTime = 4000;

function createOccludedFeetPlankLandmarks() {
  const lm = createPronePlankLandmarks(160, 170);
  // Ankles off-screen / occluded
  lm[28] = { x: 1.15, y: 0.60, z: 0.0, visibility: 0.05 };
  lm[27] = { x: 1.15, y: 0.60, z: 0.0, visibility: 0.05 };
  return lm;
}

occludedPlankTracker.processFrame(createOccludedFeetPlankLandmarks(), occTime);
for (let step = 1; step <= 30; step++) {
  occTime += 100;
  const res = occludedPlankTracker.processFrame(createOccludedFeetPlankLandmarks(), occTime);
  assert.strictEqual(res.isProperHold, true, `Step ${step}: Should count proper hold with knee reference`);
}
assert.strictEqual(occludedPlankTracker.holdDurationSec, 3, 'Must accumulate 3 seconds of hold');
assert.strictEqual(occludedPlankTracker.validReps, 3, 'Valid reps must equal 3');
console.log('  [PASS] Plank with occluded feet successfully counted 3 seconds of hold!\n');

console.log('============================================================');
console.log('    ALL PUSH-UP & PLANK COUNTING TESTS PASSED PERFECTLY!    ');
console.log('============================================================\n');
