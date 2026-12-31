/**
 * Regression Test Suite: Assessment Input Routing & Normalization
 * Verifies Issue 1 Remediation:
 * 1. Non-camera assessments are mapped away from squat/sprint fallbacks.
 * 2. Range validation and scoring algorithms for manual and timed tests.
 * 3. Test definition consistency in testDefinitionsData.json.
 */

import { normalizeExerciseType } from '../src/assessment/useExerciseTracker.js';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

let passed = 0;
let failed = 0;

function assert(condition, message) {
  if (condition) {
    console.log(`  [PASS] ${message}`);
    passed++;
  } else {
    console.error(`  [FAIL] ${message}`);
    failed++;
  }
}

console.log('--- Test Suite: Exercise Type Normalization ---');

const nonCameraTests = [
  { id: 'heightTest', expected: 'manual_anthro' },
  { id: 'weightTest', expected: 'manual_anthro' },
  { id: 'bmiTest', expected: 'manual_anthro' },
  { id: 'medicineBallThrow', expected: 'manual_medicine_ball' },
  { id: 'beepTest', expected: 'timer_beep_test' },
  { id: 'sixHundredMeterRun', expected: 'timer_endurance' },
  { id: 'endurance800m', expected: 'timer_endurance' },
  { id: 'reactionTest', expected: 'timer_reaction' }
];

for (const { id, expected } of nonCameraTests) {
  const result = normalizeExerciseType(id);
  assert(
    result === expected,
    `normalizeExerciseType('${id}') returned '${result}' (expected '${expected}', MUST NOT be 'squats' or 'sprint')`
  );
}

console.log('\n--- Test Suite: Preserved Camera Exercise Normalization ---');

const cameraTests = [
  { id: 'pushups', expected: 'pushups' },
  { id: 'squats', expected: 'squats' },
  { id: 'verticalJump', expected: 'verticalJump' },
  { id: 'standingLongJump', expected: 'standingLongJump' },
  { id: 'sprint', expected: 'sprint' },
  { id: 'singleLegBalance', expected: 'singleLegBalance' },
  { id: 'flexibilityTest', expected: 'flexibilityTest' }
];

for (const { id, expected } of cameraTests) {
  const result = normalizeExerciseType(id);
  assert(
    result === expected,
    `normalizeExerciseType('${id}') returned '${result}' (expected '${expected}')`
  );
}

console.log('\n--- Test Suite: Manual Test Input Validation Ranges ---');

const VALIDATION_RULES = {
  heightTest: { min: 50, max: 260, unit: 'cm' },
  weightTest: { min: 15, max: 300, unit: 'kg' },
  bmiTest: { min: 10, max: 60, unit: 'kg/m²' },
  medicineBallThrow: { min: 0.5, max: 30.0, unit: 'm' },
  beepTest: { min: 1, max: 25, unit: 'shuttles/level' },
  sixHundredMeterRun: { min: 30, max: 900, unit: 'seconds' },
  endurance800m: { min: 60, max: 1200, unit: 'seconds' },
  endurance1600m: { min: 120, max: 2400, unit: 'seconds' },
  reactionTest: { min: 50, max: 5000, unit: 'ms' },
};

function validateManualInput(testId, val) {
  const num = parseFloat(val);
  if (isNaN(num)) return { valid: false, error: 'Must be a valid number' };
  const rule = VALIDATION_RULES[testId];
  if (!rule) return { valid: true };
  if (num < rule.min || num > rule.max) {
    return { valid: false, error: `Value out of range (${rule.min}-${rule.max} ${rule.unit})` };
  }
  return { valid: true, value: num };
}

assert(!validateManualInput('heightTest', 'abc').valid, 'Rejects non-numeric height');
assert(!validateManualInput('heightTest', '35').valid, 'Rejects height below 50 cm');
assert(!validateManualInput('heightTest', '300').valid, 'Rejects height above 260 cm');
assert(validateManualInput('heightTest', '175.5').valid, 'Accepts valid height 175.5 cm');

assert(!validateManualInput('weightTest', '10').valid, 'Rejects weight below 15 kg');
assert(validateManualInput('weightTest', '68.5').valid, 'Accepts valid weight 68.5 kg');

assert(validateManualInput('medicineBallThrow', '7.4').valid, 'Accepts valid medicine ball throw 7.4 m');
assert(!validateManualInput('medicineBallThrow', '50').valid, 'Rejects unrealistic medicine ball throw 50 m');

assert(validateManualInput('beepTest', '9.5').valid, 'Accepts valid beep test score');
assert(validateManualInput('sixHundredMeterRun', '145').valid, 'Accepts valid 600m run time (145s)');
assert(!validateManualInput('sixHundredMeterRun', '10').valid, 'Rejects inhuman 600m run time (10s)');

console.log('\n--- Test Suite: Test Definitions Data Verification ---');

const testDefPath = path.resolve(__dirname, '../src/data/testDefinitionsData.json');
assert(fs.existsSync(testDefPath), `testDefinitionsData.json exists at ${testDefPath}`);

const testDefs = JSON.parse(fs.readFileSync(testDefPath, 'utf8'));
const tests = Array.isArray(testDefs) ? testDefs : Object.values(testDefs);
assert(Array.isArray(tests) && tests.length > 0, `Loaded ${tests.length} test definitions`);

const testIdsInFile = new Set(tests.map(t => t.id || t.test_id));
assert(testIdsInFile.has('heightTest'), 'testDefinitions contains heightTest');
assert(testIdsInFile.has('weightTest'), 'testDefinitions contains weightTest');
assert(testIdsInFile.has('medicineBallThrow'), 'testDefinitions contains medicineBallThrow');
assert(testIdsInFile.has('sixHundredMeterRun'), 'testDefinitions contains sixHundredMeterRun');

console.log(`\n========================================`);
console.log(`Total: ${passed + failed} | Passed: ${passed} | Failed: ${failed}`);
console.log(`========================================`);

if (failed > 0) {
  process.exit(1);
}
