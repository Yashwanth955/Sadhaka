import assert from 'assert';
import { JumpingJackEngine, JUMPING_JACK_CONFIG } from '../src/services/jumpingJackEngine.js';

function createJjLandmarks({
  armAngle = 25.0, // 25 = arms at side, 150 = overhead
  stanceRatio = 0.90, // 0.90 = feet together, 1.50 = feet spread
} = {}) {
  const lms = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: 0.95 }));

  const shoulderHalfWidth = 0.08;
  lms[11] = { x: 0.5 - shoulderHalfWidth, y: 0.35, visibility: 0.99 }; // Left shoulder
  lms[12] = { x: 0.5 + shoulderHalfWidth, y: 0.35, visibility: 0.99 }; // Right shoulder

  lms[23] = { x: 0.45, y: 0.55, visibility: 0.99 }; // Left hip
  lms[24] = { x: 0.55, y: 0.55, visibility: 0.99 }; // Right hip

  // Wrists positioned based on arm angle from hips/shoulders
  const rad = (armAngle * Math.PI) / 180.0;
  const armLen = 0.25;
  // Left arm abducts to left (negative x) and upward (negative y)
  lms[15] = { x: (0.5 - shoulderHalfWidth) - Math.sin(rad) * armLen, y: 0.35 + Math.cos(rad) * armLen, visibility: 0.99 };
  lms[16] = { x: (0.5 + shoulderHalfWidth) + Math.sin(rad) * armLen, y: 0.35 + Math.cos(rad) * armLen, visibility: 0.99 };

  // Ankles spread based on stanceRatio
  const ankleHalfWidth = (shoulderHalfWidth * 2.0 * stanceRatio) / 2.0;
  lms[27] = { x: 0.5 - ankleHalfWidth, y: 0.90, visibility: 0.99 };
  lms[28] = { x: 0.5 + ankleHalfWidth, y: 0.90, visibility: 0.99 };

  return lms;
}

console.log('--- Testing JumpingJackEngine ---');
const engine = new JumpingJackEngine({ gender: 'male' });

// 1. Initial State
assert.strictEqual(engine.phase, 'FEET_TOGETHER');
console.log('✓ Initialized in FEET_TOGETHER');

// 2. Jumping Out (arms raising, feet spreading)
engine.update(createJjLandmarks({ armAngle: 30, stanceRatio: 0.95 }), 1000);
const outRes = engine.update(createJjLandmarks({ armAngle: 85, stanceRatio: 1.25 }), 1200);
assert.strictEqual(outRes.phase, 'JUMPING_OUT');
console.log('✓ Jump out detected! Phase: JUMPING_OUT');

// 3. Overhead Peak reached (armAngle >= 140, stanceRatio >= 1.35)
const peakRes = engine.update(createJjLandmarks({ armAngle: 155, stanceRatio: 1.45 }), 1350);
assert.strictEqual(peakRes.phase, 'OVERHEAD_PEAK');
assert(peakRes.depthProgress >= 0.95, 'Depth progress at peak should be near 1.0');
console.log('✓ Overhead peak reached! Progress: ' + peakRes.depthProgress.toFixed(2));

// 4. Returning to feet together
const retRes = engine.update(createJjLandmarks({ armAngle: 75, stanceRatio: 1.15 }), 1500);
assert.strictEqual(retRes.phase, 'RETURNING');

// 5. Completed Repetition (t=1650, duration = 450ms)
const compRes = engine.update(createJjLandmarks({ armAngle: 30, stanceRatio: 0.95 }), 1650);
assert.strictEqual(compRes.repCount, 1, 'repCount should increment to 1');
assert.strictEqual(compRes.validReps, 1, 'validReps should increment to 1');
assert(compRes.repResult !== null, 'repResult must be populated');
assert.strictEqual(compRes.repResult.correct, true);
console.log('✓ Complete valid repetition counted! Rep: 1, Duration: ' + compRes.repResult.durationMs + 'ms');

// 6. SAI Khelo India Norms
const tier1 = engine._evaluateSaiTier(36);
assert(tier1.tier.includes('Tier 1'));
const tier2 = engine._evaluateSaiTier(29);
assert(tier2.tier.includes('Tier 2'));
const tier3 = engine._evaluateSaiTier(22);
assert(tier3.tier.includes('Tier 3'));
const tier4 = engine._evaluateSaiTier(15);
assert(tier4.tier.includes('Tier 4'));
console.log('✓ SAI Khelo India 30s Jumping Jack benchmarks verified.');

console.log('ALL JUMPING JACK ENGINE TESTS PASSED!');
