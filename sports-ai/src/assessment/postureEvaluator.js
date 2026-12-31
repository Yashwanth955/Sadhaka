/**
 * Posture Evaluator & Safety Veto Engine
 * Saadhaka AI Biomechanical Assessment Pipeline
 *
 * Implements:
 *   1. 30-Frame window preparation & normalization
 *   2. TCN model execution (via pure JS runner or native accelerator)
 *   3. Biomechanical Rule Safety Vetoes for Squats, Pushups, and Situps
 */

import { prepareNormalizedWindow } from './featureExtractor.js';
import { runTcnPureJsInference } from './tcnPureJsRunner.js';

/**
 * Evaluates a completed repetition using the TCN posture model and biomechanical safety rules.
 *
 * @param {string} exercise 'squats' | 'pushups' | 'situps'
 * @param {number[][]} repBuffer Array of kinematic feature vectors collected during the repetition
 * @param {{
 *   minKneeAngle?: number,
 *   maxTorsoAngle?: number,
 *   maxKneeDiff?: number,
 *   minElbowAngle?: number,
 *   minSpineAngle?: number,
 *   maxSpineAngle?: number,
 *   maxTrunkFlexion?: number,
 *   minTrunkFlexion?: number,
 * }} repTelemetry Biomechanical peak/valley statistics recorded throughout the repetition
 * @returns {Promise<{
 *   verdict: 'GOOD' | 'NEEDS_IMPROVEMENT',
 *   badgeText: string,
 *   badgeColor: string,
 *   coachingCue: string,
 *   probabilities: [number, number],
 *   confidence: number
 * }>}
 */
export async function judgeRepetition(exercise, repBuffer, repTelemetry = {}) {
  // 1. Prepare standardized 30-frame temporal tensor window
  const normWindow = prepareNormalizedWindow(repBuffer, exercise);

  // 2. Run TCN model inference
  const modelRes = runTcnPureJsInference(exercise, normWindow);
  let finalClass = modelRes.predictedClass; // 1 = GOOD, 0 = NEEDS_IMPROVEMENT

  let coachingCue = 'Great rep! Perfect form.';
  let badgeLabel = 'GOOD';
  let badgeColor = '#22C55E';

  // 3. Enforce Physical Rule Safety Vetoes & Kinematic Upgrades
  if (repTelemetry.isInvalidRep || repTelemetry.isShallow) {
    finalClass = 0;
    badgeLabel = repTelemetry.badgeText || 'INCORRECT';
    badgeColor = '#EF4444';
    coachingCue = repTelemetry.coachingCue || 'Rep incomplete or shallow — check form and depth.';
  } else if (exercise === 'squats') {
    const minKnee = repTelemetry.minKneeAngle ?? 180.0;
    const maxTorso = repTelemetry.maxTorsoAngle ?? 0.0;
    const maxKneeDiff = repTelemetry.maxKneeDiff ?? 0.0;

    if (minKnee > 125.0) {
      finalClass = 0; // VETO: Shallow squat
      badgeLabel = 'SHALLOW SQUAT';
      coachingCue = 'Squat deeper — thighs must reach parallel to ground.';
    } else if (maxTorso > 60.0) {
      finalClass = 0; // VETO: Excessive forward torso lean
      badgeLabel = 'EXCESSIVE LEAN';
      coachingCue = 'Keep your back upright. Avoid excessive forward lean.';
    } else {
      // Kinematic Upgrade: Valid full-depth parallel squat with upright posture
      finalClass = 1;
      badgeLabel = 'GOOD';
      badgeColor = '#22C55E';
      coachingCue = maxKneeDiff > 35.0
        ? 'Good rep! Work on balancing left and right knee travel.'
        : 'Great rep! Perfect depth and upright posture.';
    }
  } else if (exercise === 'pushups') {
    const minElbow = repTelemetry.minElbowAngle ?? 180.0;
    const minSpine = repTelemetry.minSpineAngle ?? 175.0;
    const maxSpine = repTelemetry.maxSpineAngle ?? 175.0;
    const isPlank = repTelemetry.isPlank ?? true;
    const isStanding = repTelemetry.isStanding ?? false;

    if (!isPlank && isStanding) {
      finalClass = 0; // VETO: Standing upright
      badgeLabel = 'NOT IN PLANK';
      coachingCue = 'Assume horizontal plank position on the floor to perform push-ups.';
    } else if (minElbow > 122.0) {
      finalClass = 0; // VETO: Shallow pushup
      badgeLabel = 'SHALLOW PUSHUP';
      coachingCue = 'Push-up too shallow! Lower your chest closer to floor.';
    } else if (minSpine < 145.0) {
      finalClass = 0; // VETO: Hip sag (aligned with pushupFeedback.js)
      badgeLabel = 'HIP SAG';
      coachingCue = 'Core sagging. Tighten abs to maintain a straight plank line.';
    } else if (maxSpine > 195.0) {
      finalClass = 0; // VETO: Hip pike (aligned with pushupFeedback.js)
      badgeLabel = 'HIP PIKE';
      coachingCue = 'Hips piked too high. Lower into a flat plank.';
    } else {
      // Kinematic Upgrade: Valid pushup depth and solid plank alignment
      finalClass = 1;
      badgeLabel = minElbow <= 95.0 ? 'EXCELLENT' : (minElbow <= 112.0 ? 'GOOD' : 'MODERATE');
      badgeColor = '#22C55E';
      coachingCue = minElbow <= 112.0
        ? 'Great rep! Excellent chest depth and solid plank.'
        : 'Good rep! Maintain steady control.';
    }
  } else if (exercise === 'situps') {
    const maxFlexion = repTelemetry.maxTrunkFlexion ?? 0.0;

    if (maxFlexion < 55.0) {
      finalClass = 0; // VETO: Incomplete ascent
      badgeLabel = 'INCOMPLETE ASCENT';
      coachingCue = 'Sit all the way upright — bring chest to knees.';
    } else {
      // Kinematic Upgrade: Full upright ascent achieved
      finalClass = 1;
      badgeLabel = 'GOOD';
      badgeColor = '#22C55E';
      coachingCue = 'Great rep! Full sit-up range of motion.';
    }
  } else if (exercise === 'lunges') {
    const minKnee = repTelemetry.minKneeAngle ?? 180.0;
    if (minKnee > 115.0) {
      finalClass = 0;
      badgeLabel = 'SHALLOW LUNGE';
      coachingCue = 'Lunge deeper — front knee should reach 90 degrees.';
    } else {
      finalClass = 1;
      badgeLabel = 'GOOD';
      badgeColor = '#22C55E';
      coachingCue = 'Great lunge! Solid depth and knee stability.';
    }
  } else if (exercise === 'jumping_jacks') {
    const maxArm = repTelemetry.maxArmAngle ?? 0.0;
    if (maxArm < 120.0) {
      finalClass = 0;
      badgeLabel = 'LOW ARMS';
      coachingCue = 'Raise hands all the way overhead on each jump.';
    } else {
      finalClass = 1;
      badgeLabel = 'GOOD';
      badgeColor = '#22C55E';
      coachingCue = 'Great rhythm! Full extension on jumping jack.';
    }
  } else if (exercise === 'partialCurlUp') {
    const maxFlexion = repTelemetry.maxTrunkFlexion ?? 0.0;
    if (maxFlexion < 18.0) {
      finalClass = 0;
      badgeLabel = 'INCOMPLETE CURL';
      coachingCue = 'Slide fingers full 6 inches along tape line.';
    } else {
      finalClass = 1;
      badgeLabel = 'GOOD';
      badgeColor = '#22C55E';
      coachingCue = 'Strict curl-up! Great abdominal contraction.';
    }
  } else if (exercise === 'plank') {
    const minSpine = repTelemetry.minSpineAngle ?? 175.0;
    if (minSpine < 110.0) {
      finalClass = 0;
      badgeLabel = 'HIP SAG';
      coachingCue = 'Keep your back and hips aligned in a straight plank line.';
    } else {
      finalClass = 1;
      badgeLabel = 'SOLID PLANK';
      badgeColor = '#22C55E';
      coachingCue = 'Locked-in plank! Strong core engagement.';
    }
  } else {
    // Default valid assessment for athletic battery tests (jumps, sprints, mobility, balance)
    finalClass = 1;
    badgeLabel = 'COMPLETED';
    badgeColor = '#22C55E';
    coachingCue = 'Trial completed and recorded.';
  }

  // Assign red error color if classification is NEEDS_IMPROVEMENT
  if (finalClass === 0) {
    badgeColor = '#EF4444';
    if (badgeLabel === 'GOOD') {
      badgeLabel = 'NEEDS IMPROVEMENT';
      coachingCue = 'Form needs improvement. Maintain consistent pacing and control.';
    }
  }

  return {
    verdict: finalClass === 1 ? 'GOOD' : 'NEEDS_IMPROVEMENT',
    badgeText: badgeLabel,
    badgeColor,
    coachingCue,
    probabilities: modelRes.probabilities,
    confidence: modelRes.confidence,
    modelClass: modelRes.predictedClass,
    modelStatus: modelRes.status || 'ok',
    isRuleOverride: modelRes.predictedClass !== finalClass,
  };
}
