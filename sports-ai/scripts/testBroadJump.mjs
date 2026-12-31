import { StandingBroadJumpEngine, BROAD_JUMP_CONFIG } from '../src/services/broadJumpEngine.js';

function createLandmarks({
  heelX = 0.20,
  heelY = 0.90,
  ankleY = 0.88,
  kneeAngle = 175,
  eyeY = 0.15,
} = {}) {
  const lms = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: 0.95 }));

  lms[2] = { x: heelX, y: eyeY, visibility: 0.99 }; // LEFT_EYE
  lms[5] = { x: heelX, y: eyeY, visibility: 0.99 }; // RIGHT_EYE
  lms[0] = { x: heelX, y: eyeY, visibility: 0.99 }; // NOSE

  lms[23] = { x: heelX, y: 0.55, visibility: 0.99 }; // LEFT_HIP
  lms[24] = { x: heelX, y: 0.55, visibility: 0.99 }; // RIGHT_HIP

  const kneeBendOffset = (180 - kneeAngle) * 0.002;
  lms[25] = { x: heelX + kneeBendOffset, y: 0.72, visibility: 0.99 }; // LEFT_KNEE
  lms[26] = { x: heelX + kneeBendOffset, y: 0.72, visibility: 0.99 }; // RIGHT_KNEE

  lms[27] = { x: heelX, y: ankleY, visibility: 0.99 }; // LEFT_ANKLE
  lms[28] = { x: heelX, y: ankleY, visibility: 0.99 }; // RIGHT_ANKLE

  lms[29] = { x: heelX, y: heelY, visibility: 0.99 }; // LEFT_HEEL
  lms[30] = { x: heelX + 0.02, y: heelY, visibility: 0.99 }; // RIGHT_HEEL

  return lms;
}

console.log('--- Testing StandingBroadJumpEngine ---');
const engine = new StandingBroadJumpEngine({ gender: 'male', userHeightMeters: 1.75 });

// 1. Initial State
console.assert(engine.phase === 'WAIT_START', 'Should start in WAIT_START');
console.log('✓ Initialized in WAIT_START');

// 2. Standing Lockout & Calibration
const startLms = createLandmarks({ heelX: 0.20, heelY: 0.90, ankleY: 0.88, kneeAngle: 175, eyeY: 0.15 });
engine.update(startLms, 1000);
const readyRes = engine.update(startLms, 1500);
console.assert(readyRes.phase === 'TAKEOFF_READY', `Expected TAKEOFF_READY, got ${readyRes.phase}`);
console.log(`✓ Height calibrated! Scale: ${engine.scaleNormToMeters.toFixed(2)}m/norm. Phase: ${readyRes.phase}`);

// 3. Deep Crouch
const crouchRes = engine.update(createLandmarks({ heelX: 0.20, heelY: 0.90, kneeAngle: 108 }), 1700);
console.assert(crouchRes.phase === 'CROUCH_PROPULSION', `Expected CROUCH_PROPULSION, got ${crouchRes.phase}`);
console.log(`✓ Crouch detected! Knee: ${crouchRes.kneeAngle}°, Depth progress: ${crouchRes.depthProgress.toFixed(2)}`);

// 4. Airborne Takeoff
const airRes = engine.update(createLandmarks({ heelX: 0.45, heelY: 0.78, kneeAngle: 165 }), 1900);
console.assert(airRes.phase === 'AIRBORNE', `Expected AIRBORNE, got ${airRes.phase}`);
console.log(`✓ Airborne flight initiated! Distance in flight: ${airRes.jumpDistanceMeters}m`);

// Peak flight
engine.update(createLandmarks({ heelX: 0.60, heelY: 0.70, kneeAngle: 145 }), 2050);

// 5. Landing contact
const landStart = engine.update(createLandmarks({ heelX: 0.78, heelY: 0.88, kneeAngle: 130 }), 2200);
console.assert(landStart.phase === 'LANDING_STABILIZE', `Expected LANDING_STABILIZE, got ${landStart.phase}`);
console.log(`✓ Landing descent detected!`);

// Stabilize window
let finalRes = null;
const times = [2250, 2300, 2350, 2400];
for (const t of times) {
  const r = engine.update(createLandmarks({ heelX: 0.78, heelY: 0.90, kneeAngle: 120 + (t - 2250) / 15 }), t);
  if (r.repResult) {
    finalRes = r;
    break;
  }
}

if (!finalRes && engine.lastRepResult) {
  finalRes = { repResult: engine.lastRepResult, phase: engine.phase };
}

console.assert(finalRes && finalRes.phase === 'LANDED', `Expected LANDED, got ${finalRes?.phase}`);
console.assert(finalRes && finalRes.repResult !== null, 'repResult should be populated');
console.log(`✓ Jump successfully completed and scored!`);
console.log(`  - Distance: ${finalRes.repResult.jumpDistanceMeters}m (${finalRes.repResult.jumpDistanceCm} cm)`);
console.log(`  - SAI Tier: ${finalRes.repResult.tier}`);
console.log(`  - Verdict: ${finalRes.repResult.verdict}`);
console.log(`  - Coaching Cue: ${finalRes.repResult.coachingCue}`);

// 6. Test SAI Khelo India Tiers
const t1 = engine._evaluateSaiTier(2.30);
console.assert(t1.tier.includes('Tier 1'), '2.30m should be Tier 1');
const t2 = engine._evaluateSaiTier(1.90);
console.assert(t2.tier.includes('Tier 2'), '1.90m should be Tier 2');
const t3 = engine._evaluateSaiTier(1.50);
console.assert(t3.tier.includes('Tier 3'), '1.50m should be Tier 3');
console.log('✓ SAI Norms benchmarks validated successfully.');

// 7. Full Tier 1 jump execution
engine.reset();
engine.update(startLms, 3000);
engine.update(startLms, 3500); // TAKEOFF_READY
engine.update(createLandmarks({ heelX: 0.20, heelY: 0.90, kneeAngle: 105 }), 3700); // CROUCH
engine.update(createLandmarks({ heelX: 0.50, heelY: 0.75, kneeAngle: 165 }), 3900); // AIRBORNE
engine.update(createLandmarks({ heelX: 0.75, heelY: 0.70, kneeAngle: 145 }), 4050); // PEAK
engine.update(createLandmarks({ heelX: 1.25, heelY: 0.88, kneeAngle: 130 }), 4200); // LANDING
let tier1Res = null;
for (const t of [4250, 4300, 4350, 4400]) {
  const r = engine.update(createLandmarks({ heelX: 1.25, heelY: 0.90, kneeAngle: 120 }), t);
  if (r.repResult) {
    tier1Res = r;
    break;
  }
}
console.assert(tier1Res && tier1Res.repResult.jumpDistanceMeters >= 2.20, 'Should reach >= 2.20m');
console.assert(tier1Res.repResult.tier.includes('Tier 1'), 'Should be Tier 1');
console.assert(tier1Res.repResult.correct === true, 'Tier 1 jump should be correct');
console.log(`✓ Tier 1 Jump verified: ${tier1Res.repResult.jumpDistanceMeters}m (${tier1Res.repResult.tier})`);

console.log('ALL BROAD JUMP TESTS PASSED!');
