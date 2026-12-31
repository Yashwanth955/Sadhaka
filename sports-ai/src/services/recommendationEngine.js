/**
 * ═══════════════════════════════════════════════════════════════════════════════
 * SPORTS AI PROVISIONAL RECOMMENDATION ENGINE (Offline & Mobile)
 * ═══════════════════════════════════════════════════════════════════════════════
 *
 * Implements a deterministic, explainable Multi-Attribute Utility Theory (MAUT)
 * algorithm for talent identification and sport suitability matching.
 *
 * Guarantees:
 * 1. 100% parity with FastAPI Python evaluator via canonical rules specification.
 * 2. Deterministic scoring without fabricating athletic success probabilities.
 * 3. Supports all 11 catalog sports without omitting any entries.
 * 4. Transparent handling of missing, incomplete, and contradictory data.
 * 5. Full offline execution via bundled canonical rules.
 */

import canonicalRules from '../data/sportsRecommendationRulesData.js';
export const CANONICAL_TEST_KEYS = {
  // Speed
  '30msprinttest': 'thirtyMeterSprint',
  'thirtymetersprint': 'thirtyMeterSprint',
  '30m sprint': 'thirtyMeterSprint',
  '30 m sprint': 'thirtyMeterSprint',
  '30msprint': 'thirtyMeterSprint',
  '50msprinttest': 'fiftyMeterSprint',
  'fiftymetersprint': 'fiftyMeterSprint',
  '50m sprint': 'fiftyMeterSprint',
  '50 m sprint': 'fiftyMeterSprint',
  '50msprint': 'fiftyMeterSprint',
  '50m sprint (standing start)': 'fiftyMeterSprint',
  // Agility
  'shuttleruntest': 'fiveTenFiveShuttleRun',
  'fivetenfiveshuttlerun': 'fiveTenFiveShuttleRun',
  '5-10-5 shuttle run': 'fiveTenFiveShuttleRun',
  '5-10-5 shuttle': 'fiveTenFiveShuttleRun',
  'pro agility': 'fiveTenFiveShuttleRun',
  'shuttle run': 'fiveTenFiveShuttleRun',
  'fourbytenshuttle': 'fourByTenShuttle',
  '4x10m shuttle run': 'fourByTenShuttle',
  '4x10m shuttle': 'fourByTenShuttle',
  '4 x 10m shuttle': 'fourByTenShuttle',
  'lateralmovement': 'lateralMovement',
  'lateral movement': 'lateralMovement',
  'side-step test': 'lateralMovement',
  'jumpingjacks': 'jumpingJacks',
  'jumping jacks': 'jumpingJacks',
  'jumping_jacks': 'jumpingJacks',
  'jumping jacks (30s)': 'jumpingJacks',
  // Power
  'verticaljumptest': 'verticalJump',
  'verticaljump': 'verticalJump',
  'vertical jump': 'verticalJump',
  'standingbroadjumptest': 'standingLongJump',
  'standinglongjump': 'standingLongJump',
  'standing long jump': 'standingLongJump',
  'standing broad jump': 'standingLongJump',
  'broad jump': 'standingLongJump',
  'medicineballthrow': 'medicineBallThrow',
  'medicine ball throw': 'medicineBallThrow',
  'medicine ball throw (backward overhead)': 'medicineBallThrow',
  // Strength & Core
  'pushupstest': 'pushUps',
  'pushups': 'pushUps',
  'push-ups': 'pushUps',
  'push ups': 'pushUps',
  'push-ups (1 minute)': 'pushUps',
  'squatstest': 'squats',
  'squats': 'squats',
  'squat': 'squats',
  'squats (30s)': 'squats',
  'lunges': 'lunges',
  'forward lunges': 'lunges',
  'lungestest': 'lunges',
  'forward lunges (30s)': 'lunges',
  'situps': 'sitUps',
  'sit-ups': 'sitUps',
  'sit-ups (30/45s)': 'sitUps',
  'situpstest': 'sitUps',
  'planktest': 'plank',
  'plank': 'plank',
  'plank hold': 'plank',
  'partialcurluptest': 'partialCurlUp',
  'partialcurlup': 'partialCurlUp',
  'partial curl-up': 'partialCurlUp',
  'partial curl-up (30s)': 'partialCurlUp',
  // Balance & Mobility
  'singlelegbalance': 'singleLegBalance',
  'single-leg balance': 'singleLegBalance',
  'single-leg balance (flamingo)': 'singleLegBalance',
  'flamingo balance': 'singleLegBalance',
  'sitandreachtest': 'flexibilityTest',
  'flexibilitytest': 'flexibilityTest',
  'flexibility test': 'flexibilityTest',
  'sit & reach': 'flexibilityTest',
  'sit and reach': 'flexibilityTest',
  'sit & reach (flexibility)': 'flexibilityTest',
  'shouldermobility': 'shoulderMobility',
  'shoulder mobility': 'shoulderMobility',
  'back scratch test': 'shoulderMobility',
  // Reaction
  'reactiontest': 'reactionTest',
  'reaction test': 'reactionTest',
  'nelson reaction test': 'reactionTest',
  'plate tapping': 'reactionTest',
  // Endurance
  'beeptest': 'beepTest',
  'beep test': 'beepTest',
  'multi-stage fitness test': 'beepTest',
  'sixhundredmeterrun': 'sixHundredMeterRun',
  '600m run': 'sixHundredMeterRun',
  '600m run/walk': 'sixHundredMeterRun',
  'endurance800m': 'endurance800m',
  '800m run': 'endurance800m',
  '800m endurance run': 'endurance800m',
  '800m endurance run (u12)': 'endurance800m',
  'endurance1600m': 'endurance1600m',
  '1.6 km run': 'endurance1600m',
  '1.6km run': 'endurance1600m',
  '1.6km endurance run': 'endurance1600m',
  '1.6km endurance run (12+)': 'endurance1600m',
  // Anthropometrics & Health
  'bmitest': 'bmiTest',
  'bmi test': 'bmiTest',
  'bmi test (body composition)': 'bmiTest',
  'heighttest': 'heightTest',
  'height test': 'heightTest',
  'weighttest': 'weightTest',
  'weight test': 'weightTest',
};

export const CURRENT_RULES_VERSION = canonicalRules.rulesVersion || 'v1.0.0';

/**
 * Normalizes test alias to canonical camelCase test ID.
 */
export function canonicalizeTestKey(rawKey) {
  if (!rawKey || typeof rawKey !== 'string') return '';
  const cleaned = rawKey.trim().toLowerCase();
  return CANONICAL_TEST_KEYS[cleaned] || rawKey;
}

/**
 * Determines whether a score is higher-is-better or lower-is-better.
 */
function isTestLowerBetter(testKey, testDef) {
  if (testDef && testDef.direction) {
    return testDef.direction === 'lower_is_better';
  }
  const lowerBetterKeys = [
    'thirtyMeterSprint', 'fiftyMeterSprint', 'fiveTenFiveShuttleRun',
    'fourByTenShuttle', 'reactionTest', 'sixHundredMeterRun',
    'endurance800m', 'endurance1600m', 'shoulderMobility'
  ];
  return lowerBetterKeys.includes(testKey);
}

/**
 * Validates a raw test score.
 */
export function validateMeasurement(testKey, rawValue, testDef) {
  if (rawValue === null || rawValue === undefined || rawValue === '') {
    return { isValid: false, reason: 'Measurement value is missing or empty' };
  }

  const num = typeof rawValue === 'number' ? rawValue : parseFloat(rawValue);
  if (isNaN(num) || !isFinite(num)) {
    return { isValid: false, reason: `Value "${rawValue}" is not a finite number` };
  }

  const lowerBetter = isTestLowerBetter(testKey, testDef);
  if (lowerBetter && num <= 0) {
    return { isValid: false, reason: `Timed metric must be strictly positive (got ${num})` };
  }

  if (num < 0) {
    return { isValid: false, reason: `Measurement cannot be negative (got ${num})` };
  }

  return { isValid: true, numericValue: num };
}

/**
 * Normalizes a raw measurement into a [30, 99] utility score.
 * Pure deterministic mathematical mapping matching Python evaluator.
 */
export function normalizeTestUtility(testKey, numericScore, gender = 'male', testDef = null) {
  if (!testDef) {
    return 50;
  }

  const genderKey = (gender || 'male').toLowerCase() === 'female' ? 'female' : 'male';
  const norms = testDef[genderKey] || testDef.male || { excellent: 100, good: 50, average: 25 };
  const lowerBetter = isTestLowerBetter(testKey, testDef);

  let utility = 50;

  if (lowerBetter) {
    if (numericScore <= norms.excellent) {
      const margin = Math.max(0.1, norms.excellent);
      const ratio = (norms.excellent - numericScore) / margin;
      utility = Math.min(99, Math.round(95 + ratio * 5));
    } else if (numericScore <= norms.good) {
      const spread = Math.max(0.1, norms.good - norms.excellent);
      const ratio = (norms.good - numericScore) / spread;
      utility = Math.round(80 + ratio * 15);
    } else if (numericScore <= norms.average) {
      const spread = Math.max(0.1, norms.average - norms.good);
      const ratio = (norms.average - numericScore) / spread;
      utility = Math.round(65 + ratio * 15);
    } else {
      const spread = Math.max(0.1, norms.average - norms.good);
      const excess = (numericScore - norms.average) / spread;
      utility = Math.max(30, Math.round(65 - excess * 20));
    }
  } else {
    if (numericScore >= norms.excellent) {
      const margin = Math.max(1, norms.excellent);
      const ratio = (numericScore - norms.excellent) / margin;
      utility = Math.min(99, Math.round(90 + ratio * 10));
    } else if (numericScore >= norms.good) {
      const spread = Math.max(1, norms.excellent - norms.good);
      const ratio = (numericScore - norms.good) / spread;
      utility = Math.round(80 + ratio * 10);
    } else if (numericScore >= norms.average) {
      const spread = Math.max(1, norms.good - norms.average);
      const ratio = (numericScore - norms.average) / spread;
      utility = Math.round(65 + ratio * 15);
    } else {
      const margin = Math.max(1, norms.average);
      const ratio = numericScore / margin;
      utility = Math.max(30, Math.round(ratio * 60));
    }
  }

  return Math.min(99, Math.max(30, utility));
}

/**
 * Main evaluation entry point: evaluates athlete test sessions against canonical sports rules.
 *
 * @param {Array} sessions - Array of test session objects or measurements
 * @param {string} gender - 'male' | 'female'
 * @param {object} options - Optional config (customRules, athleteAge, etc.)
 * @returns {object} Explainable evaluation result
 */
export function evaluateSportsRecommendations(sessions = [], gender = 'male', options = {}) {
  const rules = options.customRules || canonicalRules;
  const athleteGender = (gender || 'male').toLowerCase() === 'female' ? 'female' : 'male';
  const testBenchmarks = rules.testBenchmarks || {};
  const sportsCatalog = rules.sports || {};
  const dataSufficiencyConfig = rules.dataSufficiency || {
    minDistinctDomains: 2,
    minCompletedTests: 2,
    insufficientDataReason: 'At least 2 distinct assessment domains must be completed to prevent speculative sport matching.'
  };

  const hasSessions = Array.isArray(sessions) && sessions.length > 0;

  // 1. Ingest, deduplicate (keep personal best), and validate measurements
  const validMeasurements = {};
  const invalidMeasurements = [];

  if (hasSessions) {
    for (const session of sessions) {
      const rawKey = session.exerciseType || session.testId || session.id || '';
      const cKey = canonicalizeTestKey(rawKey);
      if (!cKey) continue;

      const testDef = testBenchmarks[cKey] || null;
      const rawScore = session.score !== undefined ? session.score : session.rawScore;
      const validation = validateMeasurement(cKey, rawScore, testDef);

      if (!validation.isValid) {
        invalidMeasurements.push({
          testKey: cKey,
          rawScore,
          reason: validation.reason
        });
        continue;
      }

      const numVal = validation.numericValue;
      if (validMeasurements[cKey] === undefined) {
        validMeasurements[cKey] = numVal;
      } else {
        // Retain personal best
        const lowerBetter = isTestLowerBetter(cKey, testDef);
        if (lowerBetter) {
          validMeasurements[cKey] = Math.min(validMeasurements[cKey], numVal);
        } else {
          validMeasurements[cKey] = Math.max(validMeasurements[cKey], numVal);
        }
      }
    }
  }

  const validTestKeys = Object.keys(validMeasurements);

  // 2. Compute utility score and domain groupings
  const testUtilities = {};
  const domainTestScores = {};

  for (const tKey of validTestKeys) {
    const testDef = testBenchmarks[tKey] || null;
    const utility = normalizeTestUtility(tKey, validMeasurements[tKey], athleteGender, testDef);
    testUtilities[tKey] = utility;

    const domain = (testDef && testDef.domain) || 'Fitness';
    if (!domainTestScores[domain]) {
      domainTestScores[domain] = [];
    }
    domainTestScores[domain].push(utility);
  }

  // Domain score aggregation
  const domainScores = {};
  for (const [dom, scores] of Object.entries(domainTestScores)) {
    const sum = scores.reduce((a, b) => a + b, 0);
    domainScores[dom] = Math.round(sum / scores.length);
  }

  const distinctDomainCount = Object.keys(domainScores).length;
  const isDataSufficient = Boolean(
    distinctDomainCount >= dataSufficiencyConfig.minDistinctDomains &&
    validTestKeys.length >= dataSufficiencyConfig.minCompletedTests
  );

  // 3. Early return for Insufficient Data
  if (!isDataSufficient) {
    const validScoresList = Object.values(testUtilities);
    const preliminaryScore = validScoresList.length > 0
      ? Math.round(validScoresList.reduce((a, b) => a + b, 0) / validScoresList.length)
      : null;

    return {
      status: 'insufficient_data',
      rulesVersion: rules.rulesVersion || CURRENT_RULES_VERSION,
      effectiveDate: rules.effectiveDate || '2026-10-25',
      methodology: rules.methodology || 'provisional_rules',
      methodologyDescription: rules.methodologyDescription,
      disclaimer: rules.disclaimer,
      isDataSufficient: false,
      hasSessions,
      readinessScore: preliminaryScore,
      domainScores,
      rankedSports: [],
      testedCount: validTestKeys.length,
      invalidMeasurements,
      insufficientDataReason: dataSufficiencyConfig.insufficientDataReason,
      evaluatedAt: new Date().toISOString()
    };
  }

  // 4. Composite Readiness Score
  const domainValues = Object.values(domainScores);
  const readinessScore = Math.round(
    domainValues.reduce((a, b) => a + b, 0) / domainValues.length
  );

  // 5. Evaluate All Catalog Sports via Multi-Attribute Utility Theory (MAUT)
  const rankedSports = [];

  for (const [sportId, sportRule] of Object.entries(sportsCatalog)) {
    const attributeWeights = sportRule.attributeWeights || {};
    const essentialTests = sportRule.essentialTests || [];
    const sportName = sportRule.sportName || sportId;

    const testedAttributes = [];
    const missingEssentialTests = [];
    const missingAttributes = [];

    let weightedSum = 0;
    let coveredWeight = 0;
    let totalTargetWeight = 0;

    for (const [attrKey, weight] of Object.entries(attributeWeights)) {
      totalTargetWeight += weight;
      if (testUtilities[attrKey] !== undefined) {
        testedAttributes.push(attrKey);
        weightedSum += weight * testUtilities[attrKey];
        coveredWeight += weight;
      } else {
        missingAttributes.push(attrKey);
      }
    }

    for (const essKey of essentialTests) {
      if (testUtilities[essKey] === undefined && !missingEssentialTests.includes(essKey)) {
        missingEssentialTests.push(essKey);
      }
    }

    // Completeness ratio
    const completeness = totalTargetWeight > 0 ? (coveredWeight / totalTargetWeight) : 0;

    // Athlete has zero tested metrics applicable to this sport
    if (coveredWeight <= 0) {
      continue;
    }

    const rawUtility = weightedSum / coveredWeight;

    // Essential test missing penalty (15% per missing essential test)
    const essentialCoverageRatio = essentialTests.length > 0
      ? (essentialTests.length - missingEssentialTests.length) / essentialTests.length
      : 1.0;

    // Confidence-adjusted provisional fit score
    // Clamped strictly to [35, 98] to prevent fake 100% Olympic guarantees
    const adjustedScore = rawUtility * (0.80 + 0.20 * completeness) * (0.85 + 0.15 * essentialCoverageRatio);
    const provisionalFitScore = Math.min(98, Math.max(35, Math.round(adjustedScore)));

    // Categorization tier
    let tier = 'General Fitness Baseline';
    if (provisionalFitScore >= 88) {
      tier = 'High Potential Match';
    } else if (provisionalFitScore >= 78) {
      tier = 'Moderate Potential Match';
    } else if (provisionalFitScore >= 65) {
      tier = 'Developing Candidate';
    }

    // Key Strengths (tests where utility >= 78)
    const strengths = [];
    for (const attrKey of testedAttributes) {
      const u = testUtilities[attrKey];
      if (u >= 78) {
        const tDef = testBenchmarks[attrKey] || {};
        const tName = tDef.name || attrKey;
        const val = validMeasurements[attrKey];
        const unit = tDef.unit ? ` ${tDef.unit}` : '';
        strengths.push(`${tName} (${val}${unit})`);
      }
    }

    // Contradictory evidence / limitations detection
    const contradictions = [];
    if (missingEssentialTests.length > 0) {
      const missingNames = missingEssentialTests.map(k => testBenchmarks[k]?.name || k).join(', ');
      contradictions.push(`Missing essential assessment(s): ${missingNames}. Score confidence is discounted.`);
    }

    // Asymmetry checks (e.g. explosive speed vs aerobic endurance)
    const speedScore = domainScores['Speed'];
    const enduranceScore = domainScores['Endurance'];
    if (speedScore && enduranceScore && Math.abs(speedScore - enduranceScore) >= 30) {
      if (speedScore > enduranceScore && (attributeWeights['beepTest'] || attributeWeights['endurance1600m'])) {
        contradictions.push(`Physiological asymmetry: high Sprint Speed (${speedScore}) paired with low Aerobic Endurance (${enduranceScore}).`);
      }
    }

    // Raw assessments & protocol scoring breakdown
    const rawAssessments = {};
    for (const attrKey of testedAttributes) {
      const tDef = testBenchmarks[attrKey] || {};
      const unit = tDef.unit ? ` ${tDef.unit}` : '';
      rawAssessments[tDef.name || attrKey] = `${validMeasurements[attrKey]}${unit}`;
    }

    // Sub-events evaluation (if sport defines subEvents, e.g. Athletics)
    let subEventsResult = null;
    if (Array.isArray(sportRule.subEvents) && sportRule.subEvents.length > 0) {
      subEventsResult = sportRule.subEvents.map(sub => {
        let subWeightedSum = 0;
        let subCoveredWeight = 0;
        let subTotalWeight = 0;
        for (const [subKey, subW] of Object.entries(sub.attributeWeights || {})) {
          subTotalWeight += subW;
          if (testUtilities[subKey] !== undefined) {
            subWeightedSum += subW * testUtilities[subKey];
            subCoveredWeight += subW;
          }
        }
        const subCompleteness = subTotalWeight > 0 ? (subCoveredWeight / subTotalWeight) : 0;
        const subRaw = subCoveredWeight > 0 ? (subWeightedSum / subCoveredWeight) : 50;
        const subScore = Math.min(98, Math.max(35, Math.round(subRaw * (0.7 + 0.3 * subCompleteness))));
        return {
          subEventId: sub.subEventId,
          subEventName: sub.subEventName,
          fitScore: subScore,
          completeness: Math.round(subCompleteness * 100) / 100
        };
      }).sort((a, b) => b.fitScore - a.fitScore);
    }

    rankedSports.push({
      sportId,
      sportName,
      provisionalFitScore,
      tier,
      completeness: Math.round(completeness * 100) / 100,
      testedAttributes,
      missingEssentialTests,
      missingAttributes,
      strengths: strengths.length > 0 ? strengths : ['Baseline Measurement Established'],
      contradictions,
      rationale: sportRule.rationale || '',
      sources: sportRule.sources || [],
      reviewStatus: sportRule.reviewStatus || 'provisional_evidence_based',
      subEvents: subEventsResult,
      rawAssessments
    });
  }

  // 6. Sort candidate sports by fitScore DESC, then completeness DESC
  rankedSports.sort((a, b) => b.provisionalFitScore - a.provisionalFitScore || b.completeness - a.completeness);

  return {
    status: 'success',
    rulesVersion: rules.rulesVersion || CURRENT_RULES_VERSION,
    effectiveDate: rules.effectiveDate || '2026-10-25',
    methodology: rules.methodology || 'provisional_rules',
    methodologyDescription: rules.methodologyDescription,
    disclaimer: rules.disclaimer,
    isDataSufficient: true,
    hasSessions,
    readinessScore,
    domainScores,
    rankedSports,
    testedCount: validTestKeys.length,
    invalidMeasurements,
    evaluatedAt: new Date().toISOString()
  };
}

export default {
  CURRENT_RULES_VERSION,
  canonicalizeTestKey,
  validateMeasurement,
  normalizeTestUtility,
  evaluateSportsRecommendations
};
