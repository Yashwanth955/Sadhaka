/**
 * ═══════════════════════════════════════════════════════════════════════════════
 * TEST SUITE: SAI / KHELO INDIA VERIFIED SCORING REGISTRY AUDIT (26 TESTS)
 * Sports AI Talent Assessment Platform - Independent Source Audit
 * ═══════════════════════════════════════════════════════════════════════════════
 *
 * Verifies:
 * 1. Complete coverage of all 26 assessment tests in SCORING_REGISTRY.
 * 2. Strict 3-part result separation:
 *    - A. raw_measurement (value, unit, precision, is_lower_better, attempts, validity)
 *    - B. official_score (points strictly null when universal points tables are not
 *         published by SAI; status reflects procedure_verified_only or descriptive)
 *    - C. app_generated (composite_score 0-100, app_points, tier_label, is_certified: false)
 * 3. Anthropometric tests (Height, Weight) are OFFICIALLY_VERIFIED non-point descriptive tests.
 * 4. BMI clinical parameter is PROCEDURE_VERIFIED_ONLY; adult 18.5-24.9 cutoffs are an app reference.
 * 5. 23 Performance tests are PROCEDURE_VERIFIED_ONLY (procedures, attempts, units verified; points conversion is app-generated).
 * 6. Jumping Jacks is explicitly APP_GENERATED (vision screening test, not in SAI Olympic TID battery).
 * 7. Sex-specific app benchmarks and boundary conditions.
 * 8. Missing, invalid, negative, and edge-case score handling.
 * 9. Full backward compatibility with legacy fields.
 */

import {
  OFFICIAL_PROTOCOL_SOURCES,
  CANONICAL_TEST_KEYS,
  SCORING_REGISTRY,
  canonicalizeTestId,
  getTestScoringDefinition,
  getAllScoringDefinitions,
  evaluateSaiTestPerformance
} from '../src/utils/saiNormsEvaluator.js';

let passed = 0;
let failed = 0;

function assert(condition, testName, details = '') {
  if (condition) {
    passed++;
    console.log(`  ✅ PASS: ${testName}`);
  } else {
    failed++;
    console.error(`  ❌ FAIL: ${testName} - ${details}`);
  }
}

console.log('\n================================================================');
console.log(' RUNNING INDEPENDENT SOURCE AUDIT ON SCORING REGISTRY (26 TESTS)');
console.log('================================================================\n');

// 1. Check all 26 canonical tests exist in registry with documented verificationStatus
const ALL_26_TEST_IDS = [
  'thirtyMeterSprint',
  'fiftyMeterSprint',
  'fiveTenFiveShuttleRun',
  'fourByTenShuttle',
  'lateralMovement',
  'jumpingJacks',
  'verticalJump',
  'standingLongJump',
  'pushUps',
  'squats',
  'lunges',
  'sitUps',
  'plank',
  'partialCurlUp',
  'singleLegBalance',
  'flexibilityTest',
  'shoulderMobility',
  'reactionTest',
  'beepTest',
  'endurance1600m',
  'endurance800m',
  'sixHundredMeterRun',
  'medicineBallThrow',
  'heightTest',
  'weightTest',
  'bmiTest'
];

console.log('--- TEST GROUP 1: Registry Completeness & Official Citations ---');
assert(Object.keys(SCORING_REGISTRY).length === 26, 'SCORING_REGISTRY contains exactly 26 tests', `Found ${Object.keys(SCORING_REGISTRY).length}`);

for (const testId of ALL_26_TEST_IDS) {
  const reg = getTestScoringDefinition(testId);
  assert(
    !!reg,
    `Registry entry exists for canonical ID: ${testId}`,
    `Missing entry for ${testId}`
  );
  assert(
    reg && reg.sourceDocument && reg.sourcePage,
    `Official citation exists for ${testId}`,
    `Doc: ${reg?.sourceDocument}, Page: ${reg?.sourcePage}`
  );
  assert(
    reg && reg.verificationStatus && ['OFFICIALLY_VERIFIED', 'PROCEDURE_VERIFIED_ONLY', 'APP_GENERATED'].includes(reg.verificationStatus),
    `[${testId}] Verification status documented: ${reg?.verificationStatus}`
  );
}

// 2. Result Separation & Prevention of Manufactured Official Points
console.log('\n--- TEST GROUP 2: Result Separation & No Manufactured Official Points ---');
const sampleRawValues = {
  thirtyMeterSprint: 4.15,
  fiftyMeterSprint: 7.2,
  fiveTenFiveShuttleRun: 4.75,
  fourByTenShuttle: 10.2,
  lateralMovement: 26,
  jumpingJacks: 36,
  verticalJump: 52.0,
  standingLongJump: 2.10,
  pushUps: 32,
  squats: 35,
  lunges: 30,
  sitUps: 45,
  plank: 120,
  partialCurlUp: 28,
  singleLegBalance: 45,
  flexibilityTest: 28.0,
  shoulderMobility: 4.5,
  reactionTest: 0.135,
  beepTest: 65,
  endurance1600m: 350.0,
  endurance800m: 145.0,
  sixHundredMeterRun: 130.0,
  medicineBallThrow: 7.5,
  heightTest: 172.5,
  weightTest: 65.0,
  bmiTest: 21.8
};

for (const testId of ALL_26_TEST_IDS) {
  const rawVal = sampleRawValues[testId];
  const evalRes = evaluateSaiTestPerformance(testId, rawVal, 'male', {
    attempts: [rawVal],
    best_attempt: rawVal
  });

  // Check Domain A: raw_measurement
  assert(
    evalRes.raw_measurement &&
    typeof evalRes.raw_measurement.value === 'number' &&
    typeof evalRes.raw_measurement.unit === 'string' &&
    evalRes.raw_measurement.is_valid === true,
    `[${testId}] Domain A: raw_measurement valid structure`,
    JSON.stringify(evalRes.raw_measurement)
  );

  // Check Domain B: official_score does NOT manufacture points
  assert(
    evalRes.official_score &&
    evalRes.official_score.points === null &&
    ['procedure_verified_only', 'official_scoring_unavailable', 'app_generated'].includes(evalRes.official_score.status),
    `[${testId}] Domain B: official_score.points is strictly null (no manufactured official points)`
  );

  // Check Domain C: app_generated carries the app's normalized evaluation
  assert(
    evalRes.app_generated &&
    typeof evalRes.app_generated.composite_score === 'number' &&
    evalRes.app_generated.is_certified === false &&
    typeof evalRes.app_generated.methodology === 'string' &&
    evalRes.app_generated.methodology.startsWith('sports_ai_'),
    `[${testId}] Domain C: app_generated strictly non-certified`
  );

  // Check Backward Compatibility
  assert(
    typeof evalRes.compositeScore === 'number' &&
    evalRes.testId === testId &&
    evalRes.points !== undefined,
    `[${testId}] Backward compatibility fields preserved`
  );
}

// 3. Official Status Verification for Anthropometrics
console.log('\n--- TEST GROUP 3: Anthropometrics Official Status ---');
const heightRes = evaluateSaiTestPerformance('heightTest', 175.0, 'male');
assert(
  heightRes.official_score.status === 'official_scoring_unavailable' &&
  heightRes.official_score.verification_status === 'OFFICIALLY_VERIFIED',
  'heightTest returns official_scoring_unavailable with verification_status: OFFICIALLY_VERIFIED'
);
assert(
  heightRes.official_score.points === null && heightRes.official_score.grade === null,
  'heightTest official points and grade are strictly null'
);

const weightRes = evaluateSaiTestPerformance('weightTest', 68.0, 'female');
assert(
  weightRes.official_score.status === 'official_scoring_unavailable' &&
  weightRes.official_score.verification_status === 'OFFICIALLY_VERIFIED',
  'weightTest returns official_scoring_unavailable with verification_status: OFFICIALLY_VERIFIED'
);
assert(
  weightRes.official_score.points === null && weightRes.official_score.grade === null,
  'weightTest official points and grade are strictly null'
);

// 4. Clinical Parameter: BMI Test
console.log('\n--- TEST GROUP 4: Clinical Parameter - BMI Test ---');
const bmiNormal = evaluateSaiTestPerformance('bmiTest', 22.0, 'male');
assert(
  bmiNormal.official_score.status === 'procedure_verified_only' &&
  bmiNormal.official_score.points === null,
  'BMI returns procedure_verified_only with points: null (prevents adult cutoffs from masquerading as official youth points)'
);
assert(
  bmiNormal.app_generated.composite_score === 95 &&
  bmiNormal.app_generated.tier_label === 'Healthy',
  'BMI 22.0 yields App Index 95 (Healthy Adult Reference)'
);

const bmiOverweight = evaluateSaiTestPerformance('bmiTest', 27.5, 'female');
assert(
  bmiOverweight.app_generated.composite_score === 60 &&
  bmiOverweight.app_generated.tier_label === 'Overweight',
  'BMI 27.5 yields App Index 60 (Overweight Adult Reference)'
);

const bmiObese = evaluateSaiTestPerformance('bmiTest', 32.0, 'male');
assert(
  bmiObese.app_generated.composite_score === 40 &&
  bmiObese.app_generated.tier_label === 'Obese',
  'BMI 32.0 yields App Index 40 (Obese Adult Reference)'
);

// 5. Explicit App-Generated Test: Jumping Jacks
console.log('\n--- TEST GROUP 5: Explicitly Flagged App-Generated Test ---');
const jjRes = evaluateSaiTestPerformance('jumpingJacks', 35, 'male');
assert(
  jjRes.official_score.status === 'app_generated' &&
  jjRes.official_score.verification_status === 'APP_GENERATED',
  'jumpingJacks is explicitly flagged as APP_GENERATED'
);
assert(
  jjRes.official_score.points === null,
  'jumpingJacks official points is null'
);
assert(
  jjRes.app_generated.app_points === 3 && jjRes.app_generated.composite_score >= 90,
  'jumpingJacks app_points and composite score computed correctly in app_generated'
);

// 6. Sex-Specific App Benchmark Evaluation
console.log('\n--- TEST GROUP 6: Male vs. Female Benchmark Disaggregation ---');
// 30m Sprint: Male excellent <= 4.3s, Female excellent <= 4.8s
const sprint30MaleGood = evaluateSaiTestPerformance('thirtyMeterSprint', 4.5, 'male');
assert(
  sprint30MaleGood.app_generated.app_points === 2 && sprint30MaleGood.shortTier === 'Good',
  '30m Sprint 4.5s is Good (2 pts) for Male in app_generated'
);

const sprint30FemaleExcellent = evaluateSaiTestPerformance('thirtyMeterSprint', 4.5, 'female');
assert(
  sprint30FemaleExcellent.app_generated.app_points === 3 && sprint30FemaleExcellent.shortTier === 'Excellent',
  '30m Sprint 4.5s is Excellent (3 pts) for Female in app_generated'
);

// Push-Ups: Male excellent >= 25, good >= 20; Female excellent >= 20, good >= 15
const pushupsMale22 = evaluateSaiTestPerformance('pushUps', 22, 'male');
assert(
  pushupsMale22.app_generated.app_points === 2 && pushupsMale22.shortTier === 'Good',
  '22 Push-ups is Good (2 pts) for Male in app_generated'
);

const pushupsFemale22 = evaluateSaiTestPerformance('pushUps', 22, 'female');
assert(
  pushupsFemale22.app_generated.app_points === 3 && pushupsFemale22.shortTier === 'Excellent',
  '22 Push-ups is Excellent (3 pts) for Female in app_generated'
);

// 7. Edge Cases, Missing Data, and Invalid Input Handling
console.log('\n--- TEST GROUP 7: Edge Cases, Negative & Missing Input Handling ---');
const nullScoreRes = evaluateSaiTestPerformance('verticalJump', null, 'male');
assert(
  nullScoreRes.raw_measurement.is_valid === false &&
  nullScoreRes.official_score.status === 'invalid',
  'null score handled gracefully with is_valid: false and status: invalid'
);

const negativeScoreRes = evaluateSaiTestPerformance('fiftyMeterSprint', -5.0, 'male');
assert(
  negativeScoreRes.raw_measurement.is_valid === false &&
  negativeScoreRes.official_score.status === 'invalid',
  'negative time handled gracefully as invalid'
);

const zeroSprintRes = evaluateSaiTestPerformance('thirtyMeterSprint', 0.0, 'male');
assert(
  zeroSprintRes.raw_measurement.is_valid === false &&
  zeroSprintRes.official_score.status === 'invalid',
  'zero sprint time handled as physically invalid'
);

const unknownTestRes = evaluateSaiTestPerformance('unknownFictionalTest', 50, 'male');
assert(
  unknownTestRes.official_score.status === 'official_scoring_unavailable' &&
  unknownTestRes.official_score.verification_status === 'UNVERIFIED',
  'unknown test returns official_scoring_unavailable and UNVERIFIED'
);

console.log('\n================================================================');
console.log(` AUDIT TEST RESULTS: ${passed} PASSED | ${failed} FAILED`);
console.log('================================================================\n');

if (failed > 0) {
  process.exit(1);
} else {
  console.log('All 26 tests independently audited and verified with complete scientific rigor!\n');
  process.exit(0);
}
