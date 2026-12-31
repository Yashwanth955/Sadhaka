import assert from 'assert';
import { PushupEngine, MP_LANDMARKS } from './pushupEngine.js';

console.log('\n============================================================');
console.log('         SADHAKA PUSH-UP ASSESSMENT VERIFICATION SUITE       ');
console.log('============================================================\n');

/**
 * Creates neutral prone pushup landmarks in horizontal plank on floor.
 * Head to left (x=0.25), feet to right (x=0.85).
 */
function createPronePlankLandmarks(elbowAngle = 160.0, spineAngle = 175.0, collapseFarArm = false) {
  const lm = [];
  for (let i = 0; i < 33; i++) {
    lm.push({ x: 0.5, y: 0.5, z: 0.0, visibility: 0.99 });
  }

  // Prone body stretched horizontally on floor
  // Shoulders at (0.28, 0.60)
  lm[MP_LANDMARKS.RIGHT_SHOULDER] = { x: 0.28, y: 0.60, z: 0.0, visibility: 0.99 };
  lm[MP_LANDMARKS.LEFT_SHOULDER] = { x: 0.28, y: 0.60, z: 0.0, visibility: 0.30 }; // Far arm lower vis

  // Elbows & Wrists for Right Arm (profile facing camera)
  // Elbow below shoulder; wrist on floor
  const rad = ((180.0 - elbowAngle) * Math.PI) / 180.0;
  lm[MP_LANDMARKS.RIGHT_ELBOW] = { x: 0.28, y: 0.70, z: 0.0, visibility: 0.99 };
  lm[MP_LANDMARKS.RIGHT_WRIST] = {
    x: 0.28 + 0.15 * Math.sin(rad),
    y: 0.70 + 0.15 * Math.cos(rad),
    z: 0.0,
    visibility: 0.99,
  };

  // Left arm (occluded arm)
  lm[MP_LANDMARKS.LEFT_ELBOW] = { x: 0.28, y: 0.70, z: 0.0, visibility: 0.30 };
  lm[MP_LANDMARKS.LEFT_WRIST] = {
    x: 0.28,
    y: collapseFarArm ? 0.70 : 0.85,
    z: 0.0,
    visibility: 0.30,
  };

  // Hips & Ankles: collinear spine line
  const spineDeviation = (180.0 - spineAngle) * 0.004; // positive is sag (hips drop to floor)
  lm[MP_LANDMARKS.RIGHT_HIP] = { x: 0.55, y: 0.60 + spineDeviation, z: 0.0, visibility: 0.99 };
  lm[MP_LANDMARKS.LEFT_HIP] = { x: 0.55, y: 0.60 + spineDeviation, z: 0.0, visibility: 0.30 };

  lm[MP_LANDMARKS.RIGHT_ANKLE] = { x: 0.85, y: 0.60, z: 0.0, visibility: 0.99 };
  lm[MP_LANDMARKS.LEFT_ANKLE] = { x: 0.85, y: 0.60, z: 0.0, visibility: 0.30 };

  lm[MP_LANDMARKS.RIGHT_KNEE] = { x: 0.70, y: (0.60 + spineDeviation + 0.60) / 2, z: 0.0, visibility: 0.99 };
  lm[MP_LANDMARKS.LEFT_KNEE] = { x: 0.70, y: (0.60 + spineDeviation + 0.60) / 2, z: 0.0, visibility: 0.30 };

  return lm;
}

/**
 * Creates standing upright landmarks (not doing a pushup).
 */
function createStandingLandmarks(elbowAngle = 90.0) {
  const lm = [];
  for (let i = 0; i < 33; i++) {
    lm.push({ x: 0.5, y: 0.5, z: 0.0, visibility: 0.99 });
  }

  // Vertical body
  lm[MP_LANDMARKS.RIGHT_SHOULDER] = { x: 0.50, y: 0.20, z: 0.0, visibility: 0.99 };
  lm[MP_LANDMARKS.LEFT_SHOULDER] = { x: 0.45, y: 0.20, z: 0.0, visibility: 0.99 };

  lm[MP_LANDMARKS.RIGHT_HIP] = { x: 0.50, y: 0.50, z: 0.0, visibility: 0.99 };
  lm[MP_LANDMARKS.LEFT_HIP] = { x: 0.45, y: 0.50, z: 0.0, visibility: 0.99 };

  lm[MP_LANDMARKS.RIGHT_KNEE] = { x: 0.50, y: 0.72, z: 0.0, visibility: 0.99 };
  lm[MP_LANDMARKS.LEFT_KNEE] = { x: 0.45, y: 0.72, z: 0.0, visibility: 0.99 };

  lm[MP_LANDMARKS.RIGHT_ANKLE] = { x: 0.50, y: 0.92, z: 0.0, visibility: 0.99 };
  lm[MP_LANDMARKS.LEFT_ANKLE] = { x: 0.45, y: 0.92, z: 0.0, visibility: 0.99 };

  // Arms bent to elbowAngle (e.g., holding phone or drinking water)
  lm[MP_LANDMARKS.RIGHT_ELBOW] = { x: 0.55, y: 0.35, z: 0.0, visibility: 0.99 };
  const rad = ((180.0 - elbowAngle) * Math.PI) / 180.0;
  lm[MP_LANDMARKS.RIGHT_WRIST] = {
    x: 0.55 + 0.15 * Math.sin(rad),
    y: 0.35 + 0.15 * Math.cos(rad),
    z: 0.0,
    visibility: 0.99,
  };

  return lm;
}

// ---------------------------------------------------------------------------
// TEST 1: Standing Person Bending Arms Must Register 0 Reps
// ---------------------------------------------------------------------------
console.log('--- TEST 1: Standing Person Bending Arms (0 Reps Expected) ---');
const engine1 = new PushupEngine();

// Standing person bending arms repeatedly 5 times from 160° to 85° and back
for (let cycle = 0; cycle < 5; cycle++) {
  for (let angle = 160; angle >= 85; angle -= 10) {
    const res = engine1.update(createStandingLandmarks(angle), Date.now());
    assert.strictEqual(res.status, 'NOT_IN_PLANK');
  }
  for (let angle = 85; angle <= 160; angle += 10) {
    const res = engine1.update(createStandingLandmarks(angle), Date.now());
    assert.strictEqual(res.status, 'NOT_IN_PLANK');
  }
}

assert.strictEqual(engine1.totalReps, 0, 'Standing person must NEVER count reps');
assert.strictEqual(engine1.correctReps, 0, 'Standing person must NEVER count correct reps');
console.log('  [PASS] Standing arm movements completely rejected: 0 reps counted\n');

// ---------------------------------------------------------------------------
// TEST 2: High Plank Lockout Hold Requirement Before Rep 1
// ---------------------------------------------------------------------------
console.log('--- TEST 2: High Plank Lockout Hold Requirement ---');
const engine2 = new PushupEngine();

// Athlete gets onto floor, moving arms before stable lockout
let t = 1000;
engine2.update(createPronePlankLandmarks(130), t); // Arms bent while getting down
assert.strictEqual(engine2.phase, 'WAIT_START', 'Must start in WAIT_START');

// Holds lockout for 200ms (not yet 400ms)
for (let i = 0; i < 4; i++) {
  t += 50;
  engine2.update(createPronePlankLandmarks(162), t);
}
assert.strictEqual(engine2.phase, 'WAIT_START', 'Still in WAIT_START before 400ms threshold');

// Holds lockout past 400ms threshold
for (let i = 0; i < 6; i++) {
  t += 50;
  engine2.update(createPronePlankLandmarks(162), t);
}
assert.strictEqual(engine2.phase, 'READY', 'Transitions to READY once lockout is stably held');
assert.strictEqual(engine2.totalReps, 0, 'No reps counted during setup');
console.log('  [PASS] High plank hold correctly required and armed\n');

// ---------------------------------------------------------------------------
// TEST 3: Clean Full Depth Push-Up (Counts 1 CORRECT Rep)
// ---------------------------------------------------------------------------
console.log('--- TEST 3: Clean Full Depth Push-Up (1 CORRECT Rep Expected) ---');
const engine3 = new PushupEngine();
t = 1000;

// 1. Arm plank
for (let i = 0; i < 10; i++) {
  t += 50;
  engine3.update(createPronePlankLandmarks(162, 175), t);
}
assert.strictEqual(engine3.phase, 'READY');

// 2. Descend to 88° (chest to floor) over 12 frames
for (let angle = 155; angle >= 88; angle -= 6) {
  t += 50;
  engine3.update(createPronePlankLandmarks(angle, 175), t);
}
assert(engine3.phase === 'BOTTOM' || engine3.phase === 'DESCENDING', `Phase should be BOTTOM or DESCENDING, got: ${engine3.phase}`);

// 3. Ascend back to 160° lockout over 12 frames
let completedRes = null;
for (let angle = 90; angle <= 162; angle += 6) {
  t += 50;
  const res = engine3.update(createPronePlankLandmarks(angle, 175), t);
  if (res.repResult) completedRes = res.repResult;
}

assert.strictEqual(engine3.totalReps, 1, 'Should count exactly 1 rep');
assert.strictEqual(engine3.correctReps, 1, 'Should judge rep as CORRECT');
assert.strictEqual(engine3.incorrectReps, 0, 'No incorrect reps');
assert(completedRes !== null, 'Rep result must be emitted on completion');
assert.strictEqual(completedRes.correct, true, 'RepResult must be correct');
assert(completedRes.minElbowAngle <= 95, `Min elbow angle should be <= 95°, got ${completedRes.minElbowAngle}`);
console.log('  [PASS] Clean push-up counted as 1 CORRECT rep\n');

// ---------------------------------------------------------------------------
// TEST 4: Shallow Push-Up (Counts 1 INCORRECT Rep)
// ---------------------------------------------------------------------------
console.log('--- TEST 4: Shallow Push-Up (1 INCORRECT Rep Expected) ---');
const engine4 = new PushupEngine();
t = 1000;

// Arm plank
for (let i = 0; i < 10; i++) {
  t += 50;
  engine4.update(createPronePlankLandmarks(162, 175), t);
}

// Descends only to 128° (very shallow dip) and returns to lockout
for (let angle = 155; angle >= 128; angle -= 3) {
  t += 50;
  engine4.update(createPronePlankLandmarks(angle, 175), t);
}
for (let angle = 129; angle <= 162; angle += 3) {
  t += 50;
  engine4.update(createPronePlankLandmarks(angle, 175), t);
}

assert.strictEqual(engine4.totalReps, 1, 'Should register shallow rep attempt');
assert.strictEqual(engine4.correctReps, 0, 'Must NOT award correct rep for shallow dip');
assert.strictEqual(engine4.incorrectReps, 1, 'Should judge rep as INCORRECT');
console.log('  [PASS] Shallow push-up correctly judged INCORRECT\n');

// ---------------------------------------------------------------------------
// TEST 5: Hip Sag Push-Up (Counts 1 INCORRECT Rep with Hip Sag Issue)
// ---------------------------------------------------------------------------
console.log('--- TEST 5: Hip Sag Push-Up (1 INCORRECT Rep Expected) ---');
const engine5 = new PushupEngine();
t = 1000;

// Arm plank
for (let i = 0; i < 10; i++) {
  t += 50;
  engine5.update(createPronePlankLandmarks(162, 175), t);
}

// Deep descent (88°), but hips sag severely to 135° (spine collinearity broken)
for (let angle = 155; angle >= 88; angle -= 6) {
  t += 50;
  engine5.update(createPronePlankLandmarks(angle, 135), t);
}
for (let angle = 90; angle <= 162; angle += 6) {
  t += 50;
  engine5.update(createPronePlankLandmarks(angle, 135), t);
}

assert.strictEqual(engine5.totalReps, 1, 'Should count 1 rep');
assert.strictEqual(engine5.correctReps, 0, 'Must NOT award correct rep when hips sag');
assert.strictEqual(engine5.incorrectReps, 1, 'Must judge as INCORRECT for hip sag');
assert(engine5.repHistory[0].issues.some((issue) => issue.includes('sagging')), 'Must flag hip sag issue');
console.log('  [PASS] Hip sag push-up correctly judged INCORRECT with coaching cue\n');

// ---------------------------------------------------------------------------
// TEST 6: Occluded Arm Landmark Jitter While Holding Plank (0 Reps Expected)
// ---------------------------------------------------------------------------
console.log('--- TEST 6: Occluded Arm Jitter While Holding Plank ---');
const engine6 = new PushupEngine();
t = 1000;

// Arm plank
for (let i = 0; i < 10; i++) {
  t += 50;
  engine6.update(createPronePlankLandmarks(162, 175), t);
}

// Athlete holds high plank steadily (right arm straight at 162°),
// but occluded left arm landmark collapses to 70° and jitters wildly
for (let frame = 0; frame < 30; frame++) {
  t += 50;
  const lm = createPronePlankLandmarks(162, 175);
  // Simulate far-arm collapse
  lm[MP_LANDMARKS.LEFT_WRIST] = { x: 0.28, y: 0.65, z: 0.0, visibility: 0.20 };
  lm[MP_LANDMARKS.LEFT_ELBOW] = { x: 0.28, y: 0.62, z: 0.0, visibility: 0.20 }; // Fake collapsed angle ~65°

  engine6.update(lm, t);
}

assert.strictEqual(engine6.totalReps, 0, 'Occluded arm collapse must NOT trigger false reps');
assert.strictEqual(engine6.correctReps, 0, 'Occluded arm collapse must NOT award correct reps');
console.log('  [PASS] Occluded arm landmark collapse completely ignored: 0 false reps\n');

// ---------------------------------------------------------------------------
// TEST 7: Valid Profile Rep With Collapsed Far Arm Is Still CORRECT
// ---------------------------------------------------------------------------
console.log('--- TEST 7: Valid Profile Rep With Collapsed Far Arm ---');
const profileEngine = new PushupEngine();
t = 1000;

for (let i = 0; i < 10; i++) {
  t += 50;
  profileEngine.update(createPronePlankLandmarks(162, 175, true), t);
}
for (let angle = 155; angle >= 88; angle -= 6) {
  t += 50;
  profileEngine.update(createPronePlankLandmarks(angle, 175, true), t);
}
for (let angle = 90; angle <= 162; angle += 6) {
  t += 50;
  profileEngine.update(createPronePlankLandmarks(angle, 175, true), t);
}

assert.strictEqual(profileEngine.totalReps, 1, 'Profile rep must be counted');
assert.strictEqual(profileEngine.correctReps, 1, 'Selected visible arm must control form verdict');
assert.strictEqual(profileEngine.incorrectReps, 0, 'Collapsed far arm must not veto valid rep');
console.log('  [PASS] Collapsed far arm no longer marks valid profile rep incorrect\n');

console.log('============================================================');
console.log('      ALL PUSH-UP ENGINE VERIFICATION SUITES PASSED!        ');
console.log('============================================================\n');
