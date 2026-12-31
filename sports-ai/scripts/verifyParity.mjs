import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { evaluateSportsRecommendations } from '../src/services/recommendationEngine.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const fixturesPath = path.resolve(__dirname, '../src/data/recommendation_golden_fixtures.json');
const pyResultsPath = path.resolve(__dirname, '../../backend/tests/fixtures/py_fixture_results.json');

const fixturesData = JSON.parse(fs.readFileSync(fixturesPath, 'utf8'));
const pyResults = JSON.parse(fs.readFileSync(pyResultsPath, 'utf8'));

let passed = 0;
let failed = 0;

function assertEqual(actual, expected, pathStr) {
  if (JSON.stringify(actual) === JSON.stringify(expected)) {
    return true;
  }
  console.error(`  [MISMATCH at ${pathStr}]:`);
  console.error(`    JS: `, actual);
  console.error(`    PY: `, expected);
  return false;
}

console.log(`\n══════════════════════════════════════════════════════════════════`);
console.log(`PARITY TEST SUITE: JavaScript vs. Python Golden Fixture Evaluators`);
console.log(`══════════════════════════════════════════════════════════════════\n`);

for (const fixture of fixturesData.fixtures) {
  console.log(`Testing Fixture [${fixture.id}]: ${fixture.name}`);
  const jsRes = evaluateSportsRecommendations(fixture.sessions, fixture.gender);
  delete jsRes.evaluatedAt;

  const pyRes = pyResults[fixture.id];
  if (!pyRes) {
    console.error(`  [FAIL] Missing Python result for ${fixture.id}`);
    failed++;
    continue;
  }

  let fixtureOk = true;

  // Check top-level scalars
  if (!assertEqual(jsRes.status, pyRes.status, `${fixture.id}.status`)) fixtureOk = false;
  if (!assertEqual(jsRes.isDataSufficient, pyRes.isDataSufficient, `${fixture.id}.isDataSufficient`)) fixtureOk = false;
  if (!assertEqual(jsRes.readinessScore, pyRes.readinessScore, `${fixture.id}.readinessScore`)) fixtureOk = false;
  if (!assertEqual(jsRes.testedCount, pyRes.testedCount, `${fixture.id}.testedCount`)) fixtureOk = false;
  if (!assertEqual(jsRes.domainScores, pyRes.domainScores, `${fixture.id}.domainScores`)) fixtureOk = false;
  if (!assertEqual(jsRes.rankedSports.length, pyRes.rankedSports.length, `${fixture.id}.rankedSports.length`)) fixtureOk = false;

  // Check ranked sports in detail
  for (let i = 0; i < jsRes.rankedSports.length; i++) {
    const jsSport = jsRes.rankedSports[i];
    const pySport = pyRes.rankedSports[i];

    if (!assertEqual(jsSport.sportId, pySport.sportId, `${fixture.id}.rankedSports[${i}].sportId`)) fixtureOk = false;
    if (!assertEqual(jsSport.provisionalFitScore, pySport.provisionalFitScore, `${fixture.id}.rankedSports[${i}].provisionalFitScore`)) fixtureOk = false;
    if (!assertEqual(jsSport.tier, pySport.tier, `${fixture.id}.rankedSports[${i}].tier`)) fixtureOk = false;
    if (!assertEqual(jsSport.completeness, pySport.completeness, `${fixture.id}.rankedSports[${i}].completeness`)) fixtureOk = false;
  }

  // Check invalid measurements
  if (!assertEqual(jsRes.invalidMeasurements.length, pyRes.invalidMeasurements.length, `${fixture.id}.invalidMeasurements.length`)) fixtureOk = false;

  if (fixtureOk) {
    console.log(`  [PASS] 100% exact parity on ${fixture.id} (${jsRes.rankedSports.length} ranked sports evaluated)`);
    passed++;
  } else {
    failed++;
  }
}

console.log(`\n══════════════════════════════════════════════════════════════════`);
console.log(`Parity Verification: ${passed} passed, ${failed} failed`);
console.log(`══════════════════════════════════════════════════════════════════\n`);

if (failed > 0) process.exit(1);
