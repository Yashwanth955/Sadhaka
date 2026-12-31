import assert from 'assert';
import { RunningGaitEngine, RUNNING_GAIT_CONFIG } from '../src/services/runningGaitEngine.js';

function createRunnerLandmarks({
  midX = 0.20,
  torsoLeanDeg = 8.0,
  lAnkleY = 0.88,
  rAnkleY = 0.75,
  lHeelY = 0.88,
  lFootIdxY = 0.88,
  lKneeAngle = 130,
  rKneeAngle = 170,
} = {}) {
  const lms = Array.from({ length: 33 }, () => ({ x: midX, y: 0.5, visibility: 0.95 }));

  const leanOffset = Math.tan((torsoLeanDeg * Math.PI) / 180.0) * 0.20;
  // Shoulders lean forward
  lms[11] = { x: midX + leanOffset - 0.04, y: 0.32, visibility: 0.99 };
  lms[12] = { x: midX + leanOffset + 0.04, y: 0.32, visibility: 0.99 };

  // Hips
  lms[23] = { x: midX - 0.03, y: 0.52, visibility: 0.99 };
  lms[24] = { x: midX + 0.03, y: 0.52, visibility: 0.99 };

  // Knees
  lms[25] = { x: midX - 0.03, y: 0.68, visibility: 0.99 };
  lms[26] = { x: midX + 0.03, y: 0.65, visibility: 0.99 };

  // Ankles
  lms[27] = { x: midX - 0.03, y: lAnkleY, visibility: 0.99 };
  lms[28] = { x: midX + 0.03, y: rAnkleY, visibility: 0.99 };

  // Heels & Forefeet
  lms[29] = { x: midX - 0.03, y: lHeelY, visibility: 0.99 };
  lms[30] = { x: midX + 0.03, y: rAnkleY + 0.02, visibility: 0.99 };
  lms[31] = { x: midX - 0.01, y: lFootIdxY, visibility: 0.99 };
  lms[32] = { x: midX + 0.05, y: rAnkleY + 0.02, visibility: 0.99 };

  return lms;
}

console.log('--- Testing RunningPose RunningGaitEngine ---');
const engine = new RunningGaitEngine({ testType: 'thirtyMeterSprint', gender: 'male', userHeightMeters: 1.75 });

// 1. Initial State
assert.strictEqual(engine.phase, 'WAIT_START', 'Should start in WAIT_START');
console.log('✓ Initialized in WAIT_START');

// 2. Breakout Start
const startLms = createRunnerLandmarks({ midX: 0.20, lKneeAngle: 120 });
engine.update(startLms, 1000);
const runRes = engine.update(createRunnerLandmarks({ midX: 0.23, lKneeAngle: 100 }), 1100);
assert.strictEqual(runRes.phase, 'RUNNING', 'Movement breakout triggers RUNNING phase');
console.log('✓ Sprint breakout detected! Phase: RUNNING');

// 3. Stride Gait Cycles & Cadence
// Step 1: Left foot strike at t=1300
engine.update(createRunnerLandmarks({ midX: 0.28, lAnkleY: 0.90, lHeelY: 0.90, lFootIdxY: 0.90 }), 1300);
// Step 2: Right foot strike at t=1650 (interval = 350ms -> ~171 SPM)
const step2Res = engine.update(createRunnerLandmarks({ midX: 0.35, rAnkleY: 0.90, lAnkleY: 0.72 }), 1650);
// Step 3: Left foot strike at t=2000
const step3Res = engine.update(createRunnerLandmarks({ midX: 0.42, lAnkleY: 0.90, rAnkleY: 0.72 }), 2000);

assert(engine.stepCount >= 2, 'Multiple steps must be registered');
assert(engine.liveCadenceSpm > 140, `Cadence should be computed (>140 SPM), got ${engine.liveCadenceSpm}`);
console.log(`✓ Stride cadence verified: ${engine.liveCadenceSpm} SPM (Total steps: ${engine.stepCount})`);

// 4. Torso Forward Lean
assert(engine.liveTorsoLeanDeg >= 4.0 && engine.liveTorsoLeanDeg <= 15.0, `Torso lean in range, got ${engine.liveTorsoLeanDeg}°`);
console.log(`✓ Torso forward lean tracked: ${engine.liveTorsoLeanDeg}°`);

// 5. Laser Gate Finish Line Crossing (midX >= 0.50 at t=4500, elapsed = 3.40s)
const finishLms = createRunnerLandmarks({ midX: 0.52 });
const finishRes = engine.update(finishLms, 4500);

assert.strictEqual(finishRes.phase, 'FINISHED', 'Crossing finish gate triggers FINISHED');
assert(finishRes.repResult !== null, 'repResult must be populated on finish');
assert(finishRes.sprintTimeSeconds > 3.0, 'Sprint duration must be > 3s');
console.log(`✓ Finish line crossed! Official sprint time: ${finishRes.sprintTimeSeconds}s`);
console.log(`  - Average Cadence: ${finishRes.repResult.averageCadenceSpm} SPM`);
console.log(`  - Foot Strike Pattern: ${finishRes.repResult.predominantStrike}`);
console.log(`  - SAI Sprint Tier: ${finishRes.repResult.tier}`);

// 6. SAI Khelo India Sprint Norms Verification
const tier1 = engine._evaluateSaiSprintTier(3.95);
assert(tier1.tier.includes('Tier 1'), '3.95s should be Tier 1');
const tier2 = engine._evaluateSaiSprintTier(4.50);
assert(tier2.tier.includes('Tier 2'), '4.50s should be Tier 2');
const tier3 = engine._evaluateSaiSprintTier(5.10);
assert(tier3.tier.includes('Tier 3'), '5.10s should be Tier 3');
const tier4 = engine._evaluateSaiSprintTier(5.90);
assert(tier4.tier.includes('Tier 4'), '5.90s should be Tier 4');
console.log('✓ SAI Khelo India sprint benchmarks mathematically verified.');

console.log('ALL RUNNING GAIT ENGINE TESTS PASSED!');
