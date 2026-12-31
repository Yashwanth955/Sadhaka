import { prepareNormalizedWindow } from '../assessment/featureExtractor.js';
import { runTcnPureJsInference } from '../assessment/tcnPureJsRunner.js';

function score(value, goodThreshold, acceptableThreshold) {
  if (value <= goodThreshold) return 2;
  if (value <= acceptableThreshold) return 1;
  return 0;
}

function statistics(buffer, featureIndex) {
  const values = buffer
    .map((frame) => Number(frame?.[featureIndex]))
    .filter((value) => Number.isFinite(value));

  if (values.length < 3) return null;

  const sorted = [...values].sort((a, b) => a - b);
  const sum = values.reduce((total, value) => total + value, 0);
  const mean = sum / values.length;
  const variance = values.reduce((total, value) => total + (value - mean) ** 2, 0) / values.length;

  return {
    min: sorted[0],
    max: sorted[sorted.length - 1],
    mean,
    median: sorted.length % 2 === 0
      ? (sorted[sorted.length / 2 - 1] + sorted[sorted.length / 2]) / 2
      : sorted[Math.floor(sorted.length / 2)],
    std: Math.sqrt(variance),
    range: sorted[sorted.length - 1] - sorted[0],
  };
}

/**
 * Mirrors the clearly visible arm onto an occluded far arm so side-profile
 * TCN inputs and rule checks are not poisoned by occluded-arm collapse.
 */
function sanitizeBufferForActiveSide(repBuffer, activeSide) {
  if (!Array.isArray(repBuffer) || (activeSide !== 'left' && activeSide !== 'right')) {
    return repBuffer;
  }
  const srcElbowIdx = activeSide === 'left' ? 1 : 0;
  const srcShoulderIdx = activeSide === 'left' ? 4 : 3;

  return repBuffer.map((frame) => {
    if (!Array.isArray(frame) || frame.length < 8) return frame;
    const copy = [...frame];
    const elbow = copy[srcElbowIdx];
    const shoulder = copy[srcShoulderIdx];
    copy[0] = elbow;
    copy[1] = elbow;
    copy[2] = 0.0;
    copy[3] = shoulder;
    copy[4] = shoulder;
    copy[7] = Math.min(copy[7], elbow);
    return copy;
  });
}

function getRuleAssessment(buffer, telemetry = {}) {
  const activeSide = telemetry.activeSide;
  const rightElbow = statistics(buffer, 0);
  const leftElbow = statistics(buffer, 1);
  const elbowDifference = statistics(buffer, 2);
  const trunk = statistics(buffer, 5);
  const hip = statistics(buffer, 6);

  if (!rightElbow || !leftElbow || !elbowDifference || !trunk || !hip) {
    return { score: 0, detail: {}, issues: ['Not enough movement data for form analysis.'] };
  }

  // Respect activeSide so a collapsed occluded far arm never fakes depth
  // or triggers false asymmetry warnings in side-profile recordings.
  const elbowDepth = activeSide === 'right'
    ? rightElbow.min
    : activeSide === 'left'
      ? leftElbow.min
      : Math.min(rightElbow.min, leftElbow.min);
  const effectiveDiff = (activeSide === 'right' || activeSide === 'left') ? 0.0 : elbowDifference.mean;
  const trunkDeviation = Math.abs(Math.abs(trunk.mean) - 90.0);
  const ruleScore = (
    score(elbowDepth, 95, 125) +
    score(effectiveDiff, 20, 35) +
    score(trunkDeviation, 5, 12) +
    score(hip.std, 14, 24)
  ) / 8;

  const issues = [];
  if (elbowDepth > 125) issues.push('Push-up too shallow! Lower chest closer to floor.');
  if (effectiveDiff > 35) issues.push('Balance both elbows and lower evenly.');
  if (trunkDeviation > 12) issues.push('Keep your body in a straight line.');
  if (hip.std > 24) issues.push('Keep your hips stable throughout the push-up.');

  return {
    score: ruleScore,
    detail: {
      elbowDepth,
      elbowDifference: effectiveDiff,
      trunkDeviation,
      hipStability: hip.std,
    },
    issues,
  };
}

/**
 * Applies the home-training push-up decision: TCN classification followed by
 * deterministic biomechanical rule vetoes for depth and spine alignment.
 */
export function evaluatePushupFeedback(repBuffer, telemetry = {}) {
  const activeSide = telemetry.activeSide;
  const cleanBuffer = sanitizeBufferForActiveSide(repBuffer, activeSide);
  const rule = getRuleAssessment(cleanBuffer, telemetry);
  const model = runTcnPureJsInference(
    'pushups',
    prepareNormalizedWindow(cleanBuffer, 'pushups')
  );

  // Use aspect-corrected minElbowAngle when supplied, falling back to buffer depth
  const measuredDepth = Number.isFinite(telemetry.minElbowAngle)
    ? Math.min(telemetry.minElbowAngle, rule.detail.elbowDepth ?? telemetry.minElbowAngle)
    : rule.detail.elbowDepth;

  const effectiveDepth = Number.isFinite(telemetry.minElbowAngle) && Number.isFinite(rule.detail.elbowDepth)
    ? (telemetry.minElbowAngle > 125 && rule.detail.elbowDepth <= 125 ? telemetry.minElbowAngle : measuredDepth)
    : measuredDepth;

  const criticalDepthFailure = effectiveDepth > 125;

  // The biomechanical gates are authoritative for the rep verdict. The TCN
  // remains useful as a confidence signal, but it must not reject a rep whose
  // measured depth, alignment, and stability are valid.
  let finalClass = rule.score >= 0.4 ? 1 : 0;
  let reason = finalClass === 1 ? 'rules_confirmed' : 'rule_veto';
  const issues = [...rule.issues];

  if (criticalDepthFailure) {
    finalClass = 0;
    reason = 'critical_veto';
    if (!issues.some((i) => i.toLowerCase().includes('shallow'))) {
      issues.unshift('Push-up too shallow! Lower chest closer to floor.');
    }
  } else if (finalClass === 1) {
    reason = model.predictedClass === 1 ? 'confirmed_good' : 'rules_override_model';
  }

  const minSpine = telemetry.minSpineAngle ?? 175;
  const maxSpine = telemetry.maxSpineAngle ?? 175;
  const hasPike = !!telemetry.hasHipPike || maxSpine > 195;
  const hasSag = !!telemetry.hasHipSag || (!hasPike && minSpine < 145);

  if (hasPike) {
    finalClass = 0;
    reason = 'critical_veto';
    issues.unshift('Hips piked too high. Keep a flat plank.');
  } else if (hasSag) {
    finalClass = 0;
    reason = 'critical_veto';
    issues.unshift('Core sagging. Tighten abs to maintain a straight plank line.');
  }

  if (finalClass === 0 && issues.length === 0) {
    issues.push('Form needs improvement. Maintain consistent pacing and control.');
  }

  const tier = finalClass === 1
    ? (effectiveDepth <= 95 ? 'FULL DEPTH'
      : effectiveDepth <= 112 ? 'GOOD' : 'MODERATE')
    : 'NEEDS IMPROVEMENT';

  return {
    correct: finalClass === 1,
    tier,
    issues,
    model,
    ruleScore: rule.score,
    ruleDetail: {
      ...rule.detail,
      elbowDepth: effectiveDepth,
    },
    rescoreReason: reason,
    coachingCue: finalClass === 1
      ? 'Great rep! Maintain steady control and a solid plank.'
      : issues[0],
  };
}
