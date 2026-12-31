import assert from 'node:assert/strict';
import {
  rotateLandmarkNormalized,
  resolveLandmarkRotationDeg,
  transformLandmarksToUpright,
} from '../src/pose/formatPoseFrame.js';
import { PushupEngine, evaluatePlankPosture } from '../src/services/pushupEngine.js';
import { VerticalJumpEngine } from '../src/services/verticalJumpEngine.js';
import { FsmRepetitionTracker } from '../src/assessment/fsmRepetitionTracker.js';

// Helper: inverse of -90 deg rotation (simulates Android landscape sensor output for a portrait athlete)
// Upright (ux, uy) came from sensor (sx, sy) via: ux = 1 - sy, uy = sx => sx = uy, sy = 1 - ux
const toSensorNeg90 = (uprightLms) =>
  uprightLms.map((lm) => ({ ...lm, x: lm.y, y: 1 - lm.x }));

function make33() {
  return Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, z: 0, visibility: 0.95 }));
}

// 1. Exact rotation math parity with BaseViewCoordinator.rotateNormalizedPoint
{
  const p = { x: 0.2, y: 0.7, z: -0.1, visibility: 0.9 };
  assert.deepEqual(rotateLandmarkNormalized(p, 0), p);
  const r90 = rotateLandmarkNormalized(p, 90);
  assert.ok(Math.abs(r90.x - 0.7) < 1e-9 && Math.abs(r90.y - 0.8) < 1e-9);
  const r180 = rotateLandmarkNormalized(p, 180);
  assert.ok(Math.abs(r180.x - 0.8) < 1e-9 && Math.abs(r180.y - 0.3) < 1e-9);
  const rNeg90 = rotateLandmarkNormalized(p, -90);
  assert.ok(Math.abs(rNeg90.x - 0.3) < 1e-9 && Math.abs(rNeg90.y - 0.2) < 1e-9);
  assert.equal(resolveLandmarkRotationDeg({ rotation: -90 }), -90);
  assert.equal(resolveLandmarkRotationDeg({ orientation: 'landscape-left' }), -90);
  assert.equal(resolveLandmarkRotationDeg({}, 'landscape-right', 'portrait'), -90);
  console.log('  [PASS] Rotation math & ViewCoordinator fallback resolution');
}

// 2. Standing Vertical Jump: sensor-rotated body FAILS without transform, PASSES with transform
{
  const standing = make33();
  const setPair = (i, j, x, y) => {
    standing[i] = { x: x - 0.04, y, z: 0, visibility: 0.95 };
    standing[j] = { x: x + 0.04, y, z: 0, visibility: 0.95 };
  };
  standing[0] = { x: 0.5, y: 0.16, z: 0, visibility: 0.95 }; // nose
  setPair(2, 5, 0.5, 0.14);   // eyes
  setPair(11, 12, 0.5, 0.28); // shoulders
  setPair(23, 24, 0.5, 0.50); // hips
  setPair(25, 26, 0.5, 0.69); // knees
  setPair(27, 28, 0.5, 0.87); // ankles
  setPair(29, 30, 0.5, 0.89); // heels
  setPair(31, 32, 0.5, 0.90); // toes

  const sensorRaw = toSensorNeg90(standing);
  const dims = { width: 720, height: 1280 };

  const badEngine = new VerticalJumpEngine();
  badEngine.update(sensorRaw, 1000, dims);
  const badRes = badEngine.update(sensorRaw, 1500, dims);
  assert.equal(badRes.phase, 'WAIT_START', 'Unrotated sensor input must fail standing baseline!');

  const upright = transformLandmarksToUpright(sensorRaw, -90, false);
  const goodEngine = new VerticalJumpEngine();
  goodEngine.update(upright, 1000, dims);
  const goodRes = goodEngine.update(upright, 1500, dims);
  assert.equal(goodRes.phase, 'STANDING', 'Upright transformed input must calibrate VerticalJumpEngine!');
  console.log('  [PASS] VerticalJump: raw sensor fails (WAIT_START), upright calibrates (STANDING)');
}

// 3. Horizontal Side-Profile Plank & Push-up: sensor-rotated body FAILS without transform, PASSES with transform
{
  const plank = make33();
  plank[0]  = { x: 0.18, y: 0.48, z: 0, visibility: 0.95 };
  plank[11] = { x: 0.28, y: 0.50, z: 0.0, visibility: 0.95 }; // shoulder (right near camera)
  plank[12] = { x: 0.28, y: 0.50, z: 0.2, visibility: 0.30 };
  plank[13] = { x: 0.28, y: 0.65, z: 0.0, visibility: 0.95 }; // elbow (arms locked straight)
  plank[14] = { x: 0.28, y: 0.65, z: 0.2, visibility: 0.30 };
  plank[15] = { x: 0.28, y: 0.80, z: 0.0, visibility: 0.95 }; // wrist
  plank[16] = { x: 0.28, y: 0.80, z: 0.2, visibility: 0.30 };
  plank[23] = { x: 0.55, y: 0.50, z: 0.0, visibility: 0.95 }; // hip
  plank[24] = { x: 0.55, y: 0.50, z: 0.2, visibility: 0.30 };
  plank[25] = { x: 0.72, y: 0.50, z: 0.0, visibility: 0.95 }; // knee
  plank[26] = { x: 0.72, y: 0.50, z: 0.2, visibility: 0.30 };
  plank[27] = { x: 0.88, y: 0.50, z: 0.0, visibility: 0.95 }; // ankle
  plank[28] = { x: 0.88, y: 0.50, z: 0.2, visibility: 0.30 };

  const sensorRaw = toSensorNeg90(plank);
  const dims = { width: 720, height: 1280 };

  assert.equal(evaluatePlankPosture(sensorRaw, dims).isPlank, false, 'Unrotated sensor plank must look vertical!');
  const upright = transformLandmarksToUpright(sensorRaw, -90, false);
  assert.equal(evaluatePlankPosture(upright, dims).isPlank, true, 'Upright transformed plank must be horizontal!');

  const pushupEngine = new PushupEngine();
  pushupEngine.update(upright, 1000, dims);
  const armRes = pushupEngine.update(upright, 1450, dims);
  assert.equal(armRes.phase, 'READY', `PushupEngine must arm to READY, got ${armRes.phase}`);

  const plankTracker = new FsmRepetitionTracker('plank');
  plankTracker.processFrame(upright, 1000, dims);
  plankTracker.processFrame(upright, 1400, dims);
  plankTracker.processFrame(upright, 1800, dims);
  const holdRes = plankTracker.processFrame(upright, 2200, dims);
  assert.ok(holdRes.properHoldSeconds >= 1.1, `Plank timer must advance, got ${holdRes.properHoldSeconds}`);
  console.log(`  [PASS] Pushup arms READY & Plank timer advances (${holdRes.properHoldSeconds.toFixed(1)}s)`);
}

console.log('ALL LANDMARK ROTATION & REAL-DEVICE PIPELINE REGRESSION TESTS PASSED (3/3)');
