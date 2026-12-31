/**
 * Regression Test Suite: Evidence-Based Sports Recommendations
 * Verifies Issue 5 Remediation:
 * 1. Missing data handling: Returns clear insufficient-data state instead of fake scores.
 * 2. Incomplete battery handling: Prevents recommending Olympic sports when < 2 domains assessed.
 * 3. Domain score integrity: Zero-tested domains return null, never artificial 85-88 fallbacks.
 * 4. Multi-domain calculations: Matches sports strictly from actual Khelo India test percentiles.
 * 5. Separation of concerns: Raw measurements, official protocol scores, and app recommendations kept distinct.
 */

import { computeOverallInsights, evaluateSaiTestPerformance } from '../src/utils/saiNormsEvaluator.js';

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

console.log('--- Test Suite: Empty Assessment Sessions (Zero Data) ---');

const emptyResult = computeOverallInsights([], 'male');
assert(!emptyResult.hasSessions, 'hasSessions is false when sessions array is empty');
assert(!emptyResult.isDataSufficient, 'isDataSufficient is false when sessions array is empty');
assert(emptyResult.readinessScore === null, 'readinessScore is null (no fake 82 score)');
assert(emptyResult.speedScore === null, 'speedScore is null (no fake 85 score)');
assert(emptyResult.powerScore === null, 'powerScore is null (no fake 82 score)');
assert(emptyResult.strengthScore === null, 'strengthScore is null (no fake 80 score)');
assert(Array.isArray(emptyResult.recommendedSports) && emptyResult.recommendedSports.length === 0, 'recommendedSports is empty array');
assert(Array.isArray(emptyResult.detailedRecommendations) && emptyResult.detailedRecommendations.length === 0, 'detailedRecommendations is empty array');
assert(typeof emptyResult.insufficientDataReason === 'string', 'insufficientDataReason provides informative feedback');

console.log('\n--- Test Suite: Single Domain Assessment (Incomplete Battery) ---');

// Athlete only completed squats (1 domain: Strength)
const singleDomainSessions = [
  { exerciseType: 'squats', score: 26, metadata: JSON.stringify({ validReps: 26 }) }
];

const singleResult = computeOverallInsights(singleDomainSessions, 'male');
assert(singleResult.hasSessions, 'hasSessions is true');
assert(!singleResult.isDataSufficient, 'isDataSufficient is FALSE for single domain test');
assert(singleResult.strengthScore !== null && singleResult.strengthScore >= 90, 'strengthScore reflects real squats performance');
assert(singleResult.speedScore === null, 'speedScore is NULL (did NOT fabricate 88%)');
assert(singleResult.powerScore === null, 'powerScore is NULL (did NOT fabricate 86%)');
assert(singleResult.recommendedSports.length === 0, 'Does NOT recommend sports with only 1 domain tested');
assert(singleResult.insufficientDataReason.includes('2 distinct assessment domains'), 'Explains >= 2 domains are required');

console.log('\n--- Test Suite: Invalid and Borderline Measurements ---');

// Invalid / extreme values
const zeroScoreEval = evaluateSaiTestPerformance('squats', 0, 'male');
assert(zeroScoreEval.compositeScore <= 35, '0 squats receives lowest tier without crash');

const negativeScoreEval = evaluateSaiTestPerformance('thirtyMeterSprint', -5, 'male');
assert(negativeScoreEval.compositeScore <= 35, 'Negative sprint time is handled safely without crashing');

// Borderline Khelo India tiers for male squats:
// < 15: Needs Improvement, 15: Average, 20: Good, >= 25: Excellent
const squat14 = evaluateSaiTestPerformance('squats', 14, 'male');
assert(squat14.shortTier === 'Needs Improvement' || squat14.tier.includes('Needs Improvement'), '14 squats = Needs Improvement');

const squat15 = evaluateSaiTestPerformance('squats', 15, 'male');
assert(squat15.shortTier === 'Average' || squat15.tier.includes('Average'), '15 squats = Average boundary');

const squat20 = evaluateSaiTestPerformance('squats', 20, 'male');
assert(squat20.shortTier === 'Good' || squat20.tier.includes('Good'), '20 squats = Good boundary');

const squat25 = evaluateSaiTestPerformance('squats', 25, 'male');
assert(squat25.shortTier === 'Excellent' || squat25.tier.includes('Excellent'), '25 squats = Excellent boundary');

console.log('\n--- Test Suite: Multi-Domain Battery (Sufficient Assessment Data) ---');

// Athlete with verified assessments in Speed + Power
const multiDomainSessions = [
  { exerciseType: 'thirtyMeterSprint', score: 4.12, metadata: JSON.stringify({ sprintTimeSeconds: 4.12 }) },
  { exerciseType: 'verticalJump', score: 65.0, metadata: JSON.stringify({ bestHeightCm: 65.0 }) },
  { exerciseType: 'squats', score: 25.0, metadata: JSON.stringify({ validReps: 25 }) }
];

const multiResult = computeOverallInsights(multiDomainSessions, 'male');
assert(multiResult.hasSessions, 'hasSessions is true');
assert(multiResult.isDataSufficient, 'isDataSufficient is TRUE for multi-domain battery');
assert(multiResult.speedScore !== null && multiResult.speedScore >= 90, 'speedScore computed from real 30m sprint (>= 90)');
assert(multiResult.powerScore !== null && multiResult.powerScore >= 90, 'powerScore computed from real vertical jump (>= 90)');
assert(multiResult.strengthScore !== null && multiResult.strengthScore >= 90, 'strengthScore computed from real squats (>= 90)');
assert(multiResult.readinessScore >= 90, 'readinessScore correctly aggregates real domains');
assert(multiResult.recommendedSports.length > 0, `Generated ${multiResult.recommendedSports.length} evidence-based sport recommendations`);

const topRec = multiResult.detailedRecommendations[0];
assert(topRec !== undefined, 'Primary recommendation object generated');
assert(typeof topRec.matchPercent === 'number' && topRec.matchPercent >= 80, `Match percent calculated from actual percentiles: ${topRec.matchPercent}%`);
assert(Array.isArray(topRec.strengths) && topRec.strengths.length > 0, 'Strengths extracted from tests scoring in high tiers');

console.log('\n--- Test Suite: Separation of Raw Measurements and Recommendations ---');

assert(topRec.rawAssessments !== undefined, 'rawAssessments object is explicitly separate');
assert(topRec.protocolScores !== undefined, 'protocolScores object is explicitly separate');
assert(topRec.tier !== undefined, 'App-defined tier recommendation is separate');
assert(typeof topRec.reason === 'string' && topRec.reason.length > 0, 'Evidence-based reason is provided');

console.log(`\n========================================`);
console.log(`Total: ${passed + failed} | Passed: ${passed} | Failed: ${failed}`);
console.log(`========================================`);

if (failed > 0) process.exit(1);
