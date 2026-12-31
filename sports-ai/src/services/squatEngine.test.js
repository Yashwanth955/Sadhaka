/**
 * Master Verification & Unit Test Suite for SquatEngine
 *
 * Can be executed via:
 *   1. Node directly:  node src/services/squatEngine.test.js
 *   2. Jest runner:    jest src/services/squatEngine.test.js
 */

import assert from 'assert';
import {
  SquatEngine,
  SquatCalibrator,
  SQUAT_CONFIG,
  MP_LANDMARKS,
  calculateJointAngle,
  calculateTorsoLean,
  calibrate,
} from './squatEngine.js';

let testCount = 0;
let passCount = 0;

function runTestCase(name, fn) {
  testCount++;
  try {
    fn();
    console.log(`  [PASS] ${name}`);
    passCount++;
  } catch (err) {
    console.error(`  [FAIL] ${name}`);
    console.error(err);
    throw err;
  }
}

console.log('\n============================================================');
console.log('         SQUAT ASSESSMENT ENGINE — JEST & UNIT TESTS        ');
console.log('============================================================\n');

const DIMS_PORTRAIT = { width: 720, height: 1280 };

/**
 * Generates MediaPipe 33-landmark frame from target pixel geometry.
 *
 * @param {object} params
 * @param {number} params.kneeAngle Knee angle in degrees
 * @param {number} params.torsoLean Torso lean from vertical in degrees
 * @param {number} params.heelLiftPx Heel lift in pixels above baseline
 * @param {number} params.footVis Visibility of heel and footIndex
 * @param {number} params.torsoVis Visibility of shoulder and hip
 * @param {object} dimensions Frame width & height
 */
function makeSquatFrame({
  kneeAngle = 165.0,
  torsoLean = 10.0,
  heelLiftPx = 0.0,
  footVis = 1.0,
  torsoVis = 1.0,
} = {}, dimensions = DIMS_PORTRAIT) {
  const W = dimensions?.width ?? DIMS_PORTRAIT.width;
  const H = dimensions?.height ?? DIMS_PORTRAIT.height;

  // Ground anchor for feet scaled proportionally to frame dimensions
  const ankPx = { x: 0.5 * W, y: 0.85 * H };
  const footIndexPx = { x: ankPx.x + 0.1 * W, y: ankPx.y };
  const heelPx = { x: ankPx.x - 0.05 * W, y: ankPx.y - heelLiftPx };

  const shinLengthPx = 0.25 * H;
  const thighLengthPx = 0.25 * H;
  const torsoLengthPx = 0.24 * H;

  // Shin slight forward tilt during squat
  const shinTiltRad = (((180.0 - kneeAngle) / 180.0) * 12.0 * Math.PI) / 180.0;
  const kneePx = {
    x: ankPx.x + shinLengthPx * Math.sin(shinTiltRad),
    y: ankPx.y - shinLengthPx * Math.cos(shinTiltRad),
  };

  // Mathematically exact knee angle at vertex Knee
  const shinAngleRad = Math.atan2(ankPx.y - kneePx.y, ankPx.x - kneePx.x);
  const hipAngleRad = shinAngleRad - Math.PI - (((180.0 - kneeAngle) * Math.PI) / 180.0);
  const hipPx = {
    x: kneePx.x + thighLengthPx * Math.cos(hipAngleRad),
    y: kneePx.y + thighLengthPx * Math.sin(hipAngleRad),
  };

  // Torso position from lean angle (0° = vertical up, 90° = horizontal forward)
  const leanRad = (torsoLean * Math.PI) / 180.0;
  const shoPx = {
    x: hipPx.x + torsoLengthPx * Math.sin(leanRad),
    y: hipPx.y - torsoLengthPx * Math.cos(leanRad),
  };

  // Pack 33 landmarks into normalized [0, 1] coordinates
  const lm = [];
  for (let i = 0; i < 33; i++) {
    lm.push({ x: 0.5, y: 0.5, z: 0.0, visibility: 0.99 });
  }

  // Right side (camera-facing profile)
  lm[MP_LANDMARKS.RIGHT_SHOULDER] = { x: shoPx.x / W, y: shoPx.y / H, z: 0.0, visibility: torsoVis };
  lm[MP_LANDMARKS.RIGHT_HIP]      = { x: hipPx.x / W, y: hipPx.y / H, z: 0.0, visibility: torsoVis };
  lm[MP_LANDMARKS.RIGHT_KNEE]     = { x: kneePx.x / W, y: kneePx.y / H, z: 0.0, visibility: 0.99 };
  lm[MP_LANDMARKS.RIGHT_ANKLE]    = { x: ankPx.x / W, y: ankPx.y / H, z: 0.0, visibility: 0.99 };
  lm[MP_LANDMARKS.RIGHT_HEEL]     = { x: heelPx.x / W, y: heelPx.y / H, z: 0.0, visibility: footVis };
  lm[MP_LANDMARKS.RIGHT_FOOT_INDEX] = { x: footIndexPx.x / W, y: footIndexPx.y / H, z: 0.0, visibility: footVis };

  // Left side (far side - occluded)
  lm[MP_LANDMARKS.LEFT_SHOULDER] = { ...lm[MP_LANDMARKS.RIGHT_SHOULDER], visibility: 0.2 };
  lm[MP_LANDMARKS.LEFT_HIP]      = { ...lm[MP_LANDMARKS.RIGHT_HIP], visibility: 0.2 };
  lm[MP_LANDMARKS.LEFT_KNEE]     = { ...lm[MP_LANDMARKS.RIGHT_KNEE], visibility: 0.2 };
  lm[MP_LANDMARKS.LEFT_ANKLE]    = { ...lm[MP_LANDMARKS.RIGHT_ANKLE], visibility: 0.2 };
  lm[MP_LANDMARKS.LEFT_HEEL]     = { ...lm[MP_LANDMARKS.RIGHT_HEEL], visibility: 0.2 };
  lm[MP_LANDMARKS.LEFT_FOOT_INDEX] = { ...lm[MP_LANDMARKS.RIGHT_FOOT_INDEX], visibility: 0.2 };

  return lm;
}

/**
 * Runs a simulated rep through the engine.
 */
function playRep(engine, {
  minKneeAngle = 90.0,
  standingKneeAngle = 172.0,
  torsoLean = 15.0,
  heelLiftPx = 0.0,
  footVis = 1.0,
  torsoVis = 1.0,
  customTorsoFrame = null, // (frameIndex) => lean
  framesCount = 36,
  timeStepMs = 40,
  dimensions = DIMS_PORTRAIT,
  frameDimensions = DIMS_PORTRAIT,
} = {}, startTimeMs = 1000) {
  let t = startTimeMs;
  let lastOutput = null;

  // 1. Ensure WAIT_START is established if in WAIT_START
  if (engine.phase === 'WAIT_START') {
    for (let i = 0; i < 15; i++) {
      t += timeStepMs;
      engine.update(makeSquatFrame({ kneeAngle: standingKneeAngle, torsoLean: 10.0 }, frameDimensions), t, dimensions);
    }
  }

  const half = Math.floor(framesCount / 2);

  // 2. Descent
  for (let i = 0; i <= half; i++) {
    t += timeStepMs;
    const progress = i / half;
    const currentKnee = standingKneeAngle - progress * (standingKneeAngle - minKneeAngle);
    const currentLean = customTorsoFrame ? customTorsoFrame(i) : torsoLean;
    lastOutput = engine.update(
      makeSquatFrame({
        kneeAngle: currentKnee,
        torsoLean: currentLean,
        heelLiftPx,
        footVis,
        torsoVis,
      }, frameDimensions),
      t,
      dimensions
    );
  }

  // 3. Ascent
  for (let i = 1; i <= half; i++) {
    t += timeStepMs;
    const progress = i / half;
    const currentKnee = minKneeAngle + progress * (standingKneeAngle - minKneeAngle);
    const currentLean = customTorsoFrame ? customTorsoFrame(half + i) : torsoLean;
    lastOutput = engine.update(
      makeSquatFrame({
        kneeAngle: currentKnee,
        torsoLean: currentLean,
        heelLiftPx,
        footVis,
        torsoVis,
      }, frameDimensions),
      t,
      dimensions
    );
  }

  return { lastOutput, repResult: engine.repHistory[engine.repHistory.length - 1] ?? null, finalTime: t };
}

// ---------------------------------------------------------------------------
// TEST a: Clean Full-Depth Rep with Upright Torso
// ---------------------------------------------------------------------------
runTestCase('a) Clean full-depth rep with upright torso -> CORRECT, no issues, no tips', () => {
  const engine = new SquatEngine();
  const { repResult } = playRep(engine, { minKneeAngle: 88.0, torsoLean: 18.0 });

  assert(repResult !== null, 'Rep must be completed and recorded');
  assert.strictEqual(repResult.correct, true, 'Rep should be CORRECT');
  assert.strictEqual(repResult.tier, 'Full depth');
  assert.strictEqual(repResult.issues.length, 0, 'Should have 0 hard fail issues');
  assert.strictEqual(repResult.tips.length, 0, 'Should have 0 coaching tips');
  assert.strictEqual(engine.totalReps, 1);
  assert.strictEqual(engine.correctReps, 1);
});

// ---------------------------------------------------------------------------
// TEST b: Deep Rep with a Single Noisy Lean Frame of 80°
// ---------------------------------------------------------------------------
runTestCase('b) Deep rep with a single noisy lean frame of 80° -> still CORRECT (not sustained)', () => {
  const engine = new SquatEngine();
  // Frame 5 has a glitch lean of 80°, all other frames are 20°
  const customTorso = (i) => (i === 5 ? 80.0 : 20.0);
  const { repResult } = playRep(engine, { minKneeAngle: 90.0, customTorsoFrame: customTorso });

  assert(repResult !== null, 'Rep must complete');
  assert.strictEqual(repResult.correct, true, 'Single noisy frame must NOT fail the rep');
  assert(!repResult.issues.includes('Keep your chest up'), 'Should not flag sustained torso lean');
});

// ---------------------------------------------------------------------------
// TEST c: Deep Rep with Sustained Forward Lean Over 62° for 10 Frames
// ---------------------------------------------------------------------------
runTestCase('c) Deep rep with sustained forward lean over 62° for 10 frames -> INCORRECT, issue "Keep your chest up"', () => {
  const engine = new SquatEngine();
  // Sustained lean of 68° across 10 consecutive frames
  const customTorso = (i) => (i >= 10 && i <= 20 ? 68.0 : 20.0);
  const { repResult } = playRep(engine, { minKneeAngle: 90.0, customTorsoFrame: customTorso });

  assert(repResult !== null, 'Rep must complete');
  assert.strictEqual(repResult.correct, false, 'Sustained lean must make rep INCORRECT');
  assert(repResult.issues.includes('Keep your chest up'), 'Must include "Keep your chest up" issue');
  assert.strictEqual(engine.incorrectReps, 1);
});

// ---------------------------------------------------------------------------
// TEST d: Deep Rep with Heel Visibility Below 0.5
// ---------------------------------------------------------------------------
runTestCase('d) Deep rep with heel visibility below 0.5 -> CORRECT, heel check skipped', () => {
  const engine = new SquatEngine();
  // Foot visibility is 0.3 (occluded), heel rises, but heel check must be skipped
  const { repResult } = playRep(engine, { minKneeAngle: 90.0, heelLiftPx: 100.0, footVis: 0.3 });

  assert(repResult !== null, 'Rep must complete');
  assert.strictEqual(repResult.correct, true, 'Rep should be CORRECT when feet are occluded');
  assert(!repResult.tips.includes('Keep your heels down'), 'Heel check must be skipped on low visibility');
});

// ---------------------------------------------------------------------------
// TEST e: Deep Rep with Heel Lift Over 25% for 8 Frames
// ---------------------------------------------------------------------------
runTestCase('e) Deep rep with heel lift over 25% for 8 frames -> CORRECT with coaching tip "Keep your heels down"', () => {
  const engine = new SquatEngine();
  // 90px lift on a 300px shin = 30% lift (> 25% threshold)
  const { repResult } = playRep(engine, { minKneeAngle: 90.0, heelLiftPx: 90.0, footVis: 0.99 });

  assert(repResult !== null, 'Rep must complete');
  assert.strictEqual(repResult.correct, true, 'Rep stays CORRECT because heel lift is a coaching tip, not hard fail');
  assert(repResult.tips.includes('Keep your heels down'), 'Tips must include "Keep your heels down"');
  assert.strictEqual(repResult.issues.length, 0, 'No hard fail issues');
});

// ---------------------------------------------------------------------------
// TEST f: Shallow Rep with a Minimum of 115°
// ---------------------------------------------------------------------------
runTestCase('f) Shallow rep with a minimum of 115° -> INCORRECT, Partial squat', () => {
  const engine = new SquatEngine();
  const { repResult } = playRep(engine, { minKneeAngle: 115.0 });

  assert(repResult !== null, 'Rep must complete');
  assert.strictEqual(repResult.correct, false, 'Partial squat must be INCORRECT');
  assert.strictEqual(repResult.tier, 'Partial squat');
  assert(repResult.issues.includes('Go lower'), 'Must issue "Go lower"');
});

// ---------------------------------------------------------------------------
// TEST g: A Dip to 140°
// ---------------------------------------------------------------------------
runTestCase('g) A dip to 140° -> INCOMPLETE, not counted', () => {
  const engine = new SquatEngine();
  playRep(engine, { minKneeAngle: 140.0 });

  assert.strictEqual(engine.totalReps, 0, 'Dip to 140° must NOT be counted as a completed rep');
  assert.strictEqual(engine.repHistory.length, 0);
});

// ---------------------------------------------------------------------------
// TEST h: Rep with Minimum of 123.5° Handled Consistently with TURN_ANGLE
// ---------------------------------------------------------------------------
runTestCase('h) A rep with a minimum of 123.5° -> handled consistently with the single boundary value (incomplete / not counted)', () => {
  const engine = new SquatEngine();
  playRep(engine, { minKneeAngle: 123.5 });

  // TURN_ANGLE is 122.0°. Reversal at 123.5° is above TURN_ANGLE, so it is cleanly discarded as incomplete
  assert.strictEqual(engine.totalReps, 0, 'Rep reversing at 123.5° (> TURN_ANGLE 122°) must be discarded as incomplete');
});

// ---------------------------------------------------------------------------
// TEST i: Standing Lean Over 45° During WAIT_START
// ---------------------------------------------------------------------------
runTestCase('i) Standing lean over 45° during WAIT_START -> ORIENTATION_WARNING, no torso failures raised', () => {
  const engine = new SquatEngine();
  let t = 1000;

  // Athlete standing tilted at 52° during WAIT_START
  let out = null;
  for (let i = 0; i < 18; i++) {
    t += 40;
    out = engine.update(makeSquatFrame({ kneeAngle: 165.0, torsoLean: 52.0 }), t, DIMS_PORTRAIT);
  }

  assert.strictEqual(out.status, 'ORIENTATION_WARNING', 'Status must be ORIENTATION_WARNING');
  assert(out.message.includes('Camera angle looks wrong'), 'Message must cue camera angle adjustment');
  assert.strictEqual(engine.orientationWarning, true);

  // Even if they squat, torso failures should NOT be raised while orientation warning is active
  const { repResult } = playRep(engine, { minKneeAngle: 90.0, torsoLean: 70.0 }, t);
  assert(repResult !== null);
  assert(!repResult.issues.includes('Keep your chest up'), 'Torso lean hard fails must be suppressed when camera orientation is wrong');
});

// ---------------------------------------------------------------------------
// TEST j: Timestamps Given in Seconds
// ---------------------------------------------------------------------------
runTestCase('j) Timestamps given in seconds -> warning logged and reps still counted', () => {
  const engine = new SquatEngine();
  let tSec = 10.0; // Seconds instead of milliseconds!

  // Establish WAIT_START in seconds (30 fps = 0.033s per frame)
  for (let i = 0; i < 18; i++) {
    tSec += 0.033;
    engine.update(makeSquatFrame({ kneeAngle: 165.0, torsoLean: 10.0 }), tSec, DIMS_PORTRAIT);
  }

  assert.strictEqual(engine.phase, 'STANDING', 'Engine should arm standing despite seconds timestamps');

  // Do a clean rep
  for (let angle = 160; angle >= 90; angle -= 5) {
    tSec += 0.033;
    engine.update(makeSquatFrame({ kneeAngle: angle, torsoLean: 10.0 }), tSec, DIMS_PORTRAIT);
  }
  for (let angle = 90; angle <= 165; angle += 5) {
    tSec += 0.033;
    engine.update(makeSquatFrame({ kneeAngle: angle, torsoLean: 10.0 }), tSec, DIMS_PORTRAIT);
  }

  assert.strictEqual(engine.totalReps, 1, 'Rep must still complete with seconds timestamp normalization');
  assert(engine.repHistory[0].durationMs >= 400, `Duration should be normalized to ms, got ${engine.repHistory[0].durationMs}ms`);
});

// ---------------------------------------------------------------------------
// TEST k: The Same Rep Fed With and Without Width/Height
// ---------------------------------------------------------------------------
runTestCase('k) The same rep fed with and without width/height -> pixel-space result is the correct one', () => {
  // Mobile camera frames (e.g. 1280x720 landscape sensor buffer) distort angles when measured
  // in normalized [0, 1] coordinates.
  // A clean, deep squat is performed with a physical knee angle of 96.0° (Good depth, <= 108°).
  const DIMS_LANDSCAPE = { width: 1280, height: 720 };

  // 1. With frame dimensions provided: engine converts to pixel coordinates, preserving true depth
  const engineWithDims = new SquatEngine();
  const { repResult: resultPixels } = playRep(engineWithDims, {
    minKneeAngle: 96.0,
    dimensions: DIMS_LANDSCAPE,
    frameDimensions: DIMS_LANDSCAPE,
  });

  assert(resultPixels !== null, 'Rep with dimensions should be completed');
  assert.strictEqual(resultPixels.correct, true, 'With pixel dimensions, clean squat is correctly judged Good depth (CORRECT)');
  assert.strictEqual(resultPixels.tier, 'Good depth');
  assert(resultPixels.minKneeAngle <= 108.0, `Pixel space depth should be <= 108°, was: ${resultPixels.minKneeAngle}°`);

  // 2. The exact same landmark sequence fed WITHOUT dimensions (normalized fallback):
  const engineNormalized = new SquatEngine();
  const { repResult: resultNormalized } = playRep(engineNormalized, {
    minKneeAngle: 96.0,
    dimensions: null, // Omit dimensions to force normalized fallback
    frameDimensions: DIMS_LANDSCAPE,
  });

  assert(resultNormalized !== null, 'Rep without dimensions completes');
  // Without dimensions, aspect ratio distortion compresses the y-axis, making 96° measure as ~114.7° (> 108°)!
  assert(
    resultNormalized.minKneeAngle > 108.0,
    `Normalized min knee angle should be distorted > 108°, was: ${resultNormalized.minKneeAngle}°`
  );
  assert.strictEqual(
    resultNormalized.correct,
    false,
    'Without pixel space, normalized coordinates falsely fail the clean squat as Partial squat (INCORRECT)'
  );
});

// ---------------------------------------------------------------------------
// TEST l: Calibrate Helper & setConfig Runtime Thresholds
// ---------------------------------------------------------------------------
runTestCase('l) Calibrate helper & setConfig runtime threshold customization', () => {
  const calibrator = new SquatCalibrator();
  calibrator.recordTrialRep(164.0, 92.0, 12.0, 0.05);
  calibrator.recordTrialRep(166.0, 90.0, 14.0, 0.06);
  const configOutput = calibrator.recordTrialRep(165.0, 91.0, 13.0, 0.05);

  assert(configOutput !== null);
  assert.strictEqual(configOutput.typicalStandingKneeAngle, 165.0);
  assert.strictEqual(configOutput.typicalBottomKneeAngle, 91.0);
  assert.strictEqual(configOutput.suggestedConfig.START_ANGLE, 155.0);

  // Apply to engine via setConfig
  const engine = new SquatEngine();
  engine.setConfig(configOutput.suggestedConfig);
  assert.strictEqual(engine.config.START_ANGLE, 155.0);
  assert.strictEqual(engine.config.DEPTH_FULL, 91.0);
});

console.log('\n============================================================');
console.log(`RESULTS: ${passCount} / ${testCount} test suites PASSED (0 failures)`);
console.log('============================================================\n');
