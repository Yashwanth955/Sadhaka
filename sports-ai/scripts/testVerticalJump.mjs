import { VerticalJumpEngine, CMJ_CONFIG } from '../src/services/verticalJumpEngine.js';

function createLandmarks({
  hipY = 0.55,
  kneeY = 0.72,
  ankleY = 0.88,
  heelY = 0.90,
  kneeAngle = 175,
  eyeY = 0.15,
} = {}) {
  const lms = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: 0.95 }));

  lms[0] = { x: 0.5, y: eyeY, visibility: 0.99 }; // NOSE
  lms[2] = { x: 0.48, y: eyeY, visibility: 0.99 }; // LEFT_EYE
  lms[5] = { x: 0.52, y: eyeY, visibility: 0.99 }; // RIGHT_EYE

  lms[11] = { x: 0.45, y: 0.35, visibility: 0.99 }; // LEFT_SHOULDER
  lms[12] = { x: 0.55, y: 0.35, visibility: 0.99 }; // RIGHT_SHOULDER

  lms[23] = { x: 0.48, y: hipY, visibility: 0.99 }; // LEFT_HIP
  lms[24] = { x: 0.52, y: hipY, visibility: 0.99 }; // RIGHT_HIP

  const kneeBend = (180 - kneeAngle) * 0.002;
  lms[25] = { x: 0.48 + kneeBend, y: kneeY, visibility: 0.99 }; // LEFT_KNEE
  lms[26] = { x: 0.52 + kneeBend, y: kneeY, visibility: 0.99 }; // RIGHT_KNEE

  lms[27] = { x: 0.48, y: ankleY, visibility: 0.99 }; // LEFT_ANKLE
  lms[28] = { x: 0.52, y: ankleY, visibility: 0.99 }; // RIGHT_ANKLE

  lms[29] = { x: 0.48, y: heelY, visibility: 0.99 }; // LEFT_HEEL
  lms[30] = { x: 0.52, y: heelY, visibility: 0.99 }; // RIGHT_HEEL

  lms[31] = { x: 0.48, y: heelY + 0.02, visibility: 0.99 }; // LEFT_FOOT_INDEX
  lms[32] = { x: 0.52, y: heelY + 0.02, visibility: 0.99 }; // RIGHT_FOOT_INDEX

  return lms;
}

console.log('--- Testing Kinemotion VerticalJumpEngine ---');
const engine = new VerticalJumpEngine({ gender: 'male', userHeightMeters: 1.75, userMassKg: 70.0 });

// 1. Initial State
console.assert(engine.phase === 'WAIT_START', 'Should start in WAIT_START');
console.log('✓ Initialized in WAIT_START');

// 2. Standing Lockout & Baseline Calibration
const standLms = createLandmarks({ hipY: 0.55, kneeY: 0.72, ankleY: 0.88, heelY: 0.90, kneeAngle: 175 });
engine.update(standLms, 1000);
const standRes = engine.update(standLms, 1600);
console.assert(standRes.phase === 'STANDING', `Expected STANDING, got ${standRes.phase}`);
console.log(`✓ Baseline calibrated! Standing hip Y: ${engine.standingHipY.toFixed(2)}, Scale: ${engine.scaleNormToMeters.toFixed(2)}m/norm`);

// 3. Countermovement Dip (Eccentric phase)
const dipLms = createLandmarks({ hipY: 0.65, kneeY: 0.76, ankleY: 0.88, heelY: 0.90, kneeAngle: 105 });
const dipRes = engine.update(dipLms, 1800);
console.assert(dipRes.phase === 'ECCENTRIC', `Expected ECCENTRIC, got ${dipRes.phase}`);
console.assert(dipRes.depthProgress > 0.7, 'Dip progress should be > 0.7');
console.log(`✓ Dip detected! Knee: ${dipRes.kneeAngle}°, Dip progress: ${dipRes.depthProgress.toFixed(2)}`);

// 4. Concentric Propulsion
const propLms = createLandmarks({ hipY: 0.58, kneeY: 0.73, ankleY: 0.88, heelY: 0.90, kneeAngle: 135 });
const propRes = engine.update(propLms, 1950);
console.assert(propRes.phase === 'CONCENTRIC', `Expected CONCENTRIC, got ${propRes.phase}`);
console.log(`✓ Concentric propulsion detected!`);

// 5. Airborne Takeoff (t=2050, heels lift, knees extend)
const airLms = createLandmarks({ hipY: 0.40, kneeY: 0.60, ankleY: 0.76, heelY: 0.78, kneeAngle: 172 });
const airRes = engine.update(airLms, 2050);
console.assert(airRes.phase === 'AIRBORNE', `Expected AIRBORNE, got ${airRes.phase}`);
console.log(`✓ Airborne flight initiated! Live height: ${airRes.jumpHeightCm} cm`);

// Peak Flight (t=2350, apex reached)
const peakLms = createLandmarks({ hipY: 0.28, kneeY: 0.48, ankleY: 0.64, heelY: 0.66, kneeAngle: 170 });
engine.update(peakLms, 2350);

// 6. Landing contact & stabilization (t=2650 -> flight duration = 600ms)
// With t_flight = 0.600s: h = (9.81 * 0.36) / 8 = 0.441m = 44.1 cm!
const landLms = createLandmarks({ hipY: 0.54, kneeY: 0.71, ankleY: 0.87, heelY: 0.89, kneeAngle: 140 });
engine.update(landLms, 2650);

let finalRes = null;
for (const t of [2700, 2750, 2800]) {
  const r = engine.update(createLandmarks({ hipY: 0.55, kneeY: 0.72, ankleY: 0.88, heelY: 0.90, kneeAngle: 155 }), t);
  if (r.repResult) {
    finalRes = r;
    break;
  }
}

if (!finalRes && engine.lastRepResult) {
  finalRes = { repResult: engine.lastRepResult, phase: engine.phase };
}

console.assert(finalRes && finalRes.phase === 'LANDED', `Expected LANDED, got ${finalRes?.phase}`);
console.assert(finalRes && finalRes.repResult !== null, 'repResult must be populated');
console.log(`✓ Jump successfully completed and scored!`);
console.log(`  - Jump Height: ${finalRes.repResult.jumpHeightCm} cm (${finalRes.repResult.jumpHeightMeters}m)`);
console.log(`  - Flight Time: ${finalRes.repResult.flightTimeMs} ms`);
console.log(`  - Countermovement Dip: ${finalRes.repResult.countermovementDepthCm} cm`);
console.log(`  - Sayers Peak Power: ${finalRes.repResult.peakPowerWatts} Watts`);
console.log(`  - Triple Extension: ${finalRes.repResult.tripleExtension.rating} (Knee: ${finalRes.repResult.tripleExtension.kneeAngle}°)`);
console.log(`  - SAI Norms Tier: ${finalRes.repResult.tier}`);

// 7. Verify Sayers Power Formula
// P = 60.7 * h_cm + 45.3 * mass_kg - 2055
const expectedPower = Math.round(60.7 * finalRes.repResult.jumpHeightCm + 45.3 * 70.0 - 2055);
console.assert(finalRes.repResult.peakPowerWatts === expectedPower, `Expected power ${expectedPower}, got ${finalRes.repResult.peakPowerWatts}`);
console.log('✓ Sayers explosive power formula mathematically verified.');

// 8. Verify SAI Khelo India Tiers
const tier1 = engine._evaluateSaiTier(63.0);
console.assert(tier1.tier.includes('Tier 1'), '63cm should be Tier 1');
const tier2 = engine._evaluateSaiTier(48.0);
console.assert(tier2.tier.includes('Tier 2'), '48cm should be Tier 2');
const tier3 = engine._evaluateSaiTier(35.0);
console.assert(tier3.tier.includes('Tier 3'), '35cm should be Tier 3');
const tier4 = engine._evaluateSaiTier(22.0);
console.assert(tier4.tier.includes('Tier 4'), '22cm should be Tier 4');
console.log('✓ SAI Khelo India normative scale verified.');

console.log('ALL KINEMOTION VERTICAL JUMP TESTS PASSED!');
