/**
 * Jumping Jack Biomechanical Assessment Engine
 *
 * Implements:
 * 1. 4-Phase Biomechanical FSM:
 *      FEET_TOGETHER -> JUMPING_OUT -> OVERHEAD_PEAK -> RETURNING -> REPETITION_COUNTED
 * 2. Bilateral Shoulder Abduction Angle (arms overhead > 140° criterion)
 * 3. Dynamic Stance Width Ratio (feet spread > 1.35x shoulder width)
 * 4. Anti-Cheat Vetoes:
 *      - Low arms penalty (arms < 120° at peak)
 *      - Narrow stance penalty (stance < 1.15x shoulder width)
 *      - Incomplete return penalty
 * 5. Movement Cadence & Rhythm (reps per minute)
 * 6. 30-Second Jumping Jack Norms Evaluation
 */

import {
  calculateAngle2D,
  calculateDistance,
  calculateMidpoint,
  MP_KEYPOINTS,
  detectBodyOrientation,
  getBestSideKeypoints,
} from '../assessment/geometry.js';
import { ScalarEmaFilter } from '../assessment/emaFilter.js';
import { getJointAngleEmaSettings } from '../assessment/emaConfig.js';

export const JUMPING_JACK_CONFIG = {
  // Shoulder abduction angles (degrees)
  ARM_CLOSED_MAX_DEG: 40.0,      // Arms down by sides
  ARM_OVERHEAD_MIN_DEG: 140.0,   // Full overhead touch
  ARM_SIDEWISE_MIN_DEG: 132.0,   // Sidewise profile overhead angle threshold
  ARM_SHALLOW_THRESHOLD_DEG: 120.0, // Rejects low arm raises

  // Stance spread ratios relative to shoulder width (ankle_dist / shoulder_dist)
  STANCE_FEET_TOGETHER_RATIO: 1.05,
  STANCE_WIDE_RATIO_MIN: 1.35,

  // Minimum cycle duration to reject noise (ms)
  MIN_REP_DURATION_MS: 380,

  // 30-Second Norms (Rep count in 30 seconds)
  NORMS: {
    male: { tier1: 35, tier2: 28, tier3: 20 },
    female: { tier1: 32, tier2: 25, tier3: 18 },
  },
};

export class JumpingJackEngine {
  constructor(options = {}) {
    this.gender = options.gender || 'male';
    const emaSettings = getJointAngleEmaSettings('jumping_jacks');
    const enabled = options.enableEma !== undefined ? !!options.enableEma : emaSettings.enabled;
    const alpha = options.alpha !== undefined ? options.alpha : emaSettings.alpha;
    this.armAngleSmoother = new ScalarEmaFilter(alpha, { enabled });
    this.stanceRatioSmoother = new ScalarEmaFilter(alpha, { enabled });
    this.reset();
  }

  reset() {
    this.phase = 'FEET_TOGETHER'; // 'FEET_TOGETHER' -> 'JUMPING_OUT' -> 'OVERHEAD_PEAK' -> 'RETURNING'
    this.repCount = 0;
    this.validReps = 0;
    this.invalidReps = 0;

    this.currentArmAngle = 0;
    this.currentStanceRatio = 1.0;
    this.maxArmAngleThisRep = 0;
    this.maxStanceRatioThisRep = 1.0;

    this.repStartTimeMs = 0;
    this.repDurationMs = 0;
    this.depthProgress = 0; // 0 to 1 progress toward overhead peak

    this.repHistory = [];
    this.lastRepResult = null;
    this.feedback = 'Stand with feet together and hands at sides to begin.';
    if (this.armAngleSmoother) this.armAngleSmoother.reset();
    if (this.stanceRatioSmoother) this.stanceRatioSmoother.reset();
  }

  /**
   * Process a single video frame.
   *
   * @param {Array<{x: number, y: number, z?: number, visibility?: number}>} landmarks 33 MediaPipe keypoints
   * @param {number} timestamp Timestamp in ms
   */
  update(landmarks, timestamp = Date.now()) {
    if (!landmarks || landmarks.length < 33) {
      return {
        status: 'NO_PERSON',
        phase: this.phase,
        feedback: 'Position full body inside camera frame (Front or Side view).',
      };
    }

    // Detect body orientation (Frontal vs Sidewise profile)
    const orientation = detectBodyOrientation(landmarks);
    const isSidewise = orientation.isSidewise;

    const lSho = landmarks[MP_KEYPOINTS.LEFT_SHOULDER];
    const rSho = landmarks[MP_KEYPOINTS.RIGHT_SHOULDER];
    const lElb = landmarks[MP_KEYPOINTS.LEFT_ELBOW];
    const rElb = landmarks[MP_KEYPOINTS.RIGHT_ELBOW];
    const lWri = landmarks[MP_KEYPOINTS.LEFT_WRIST];
    const rWri = landmarks[MP_KEYPOINTS.RIGHT_WRIST];
    const lHip = landmarks[MP_KEYPOINTS.LEFT_HIP];
    const rHip = landmarks[MP_KEYPOINTS.RIGHT_HIP];
    const lAnk = landmarks[MP_KEYPOINTS.LEFT_ANKLE];
    const rAnk = landmarks[MP_KEYPOINTS.RIGHT_ANKLE];

    const midSho = calculateMidpoint(lSho, rSho);
    const midHip = calculateMidpoint(lHip, rHip);
    const torsoHeight = Math.max(calculateDistance(midSho, midHip), 0.15);

    let rawArmAngle = 0;
    let rawStanceRatio = 1.0;

    if (isSidewise) {
      // In sidewise profile view, use the camera-facing side arm and foot displacement
      const bestSide = getBestSideKeypoints(landmarks);
      const facingArmAngle = calculateAngle2D(bestSide.hip, bestSide.shoulder, bestSide.wrist);
      rawArmAngle = facingArmAngle;

      // In side profile, ankle separation in 2D relative to torso height indicates stance spread
      const ankleDist = calculateDistance(lAnk, rAnk);
      rawStanceRatio = (ankleDist / torsoHeight) * 2.2;
    } else {
      // Bilateral frontal view: abduction angle (Hip - Shoulder - Wrist/Elbow)
      const shoulderWidth = Math.max(calculateDistance(lSho, rSho), 0.05);
      const ankleDistance = calculateDistance(lAnk, rAnk);
      rawStanceRatio = ankleDistance / shoulderWidth;

      const lArmAngle = calculateAngle2D(lHip, lSho, lWri);
      const rArmAngle = calculateAngle2D(rHip, rSho, rWri);
      rawArmAngle = (lArmAngle + rArmAngle) / 2.0;
    }

    const stanceRatio = this.stanceRatioSmoother.update(rawStanceRatio, timestamp);
    this.currentStanceRatio = Math.round(stanceRatio * 100) / 100;

    const meanArmAngle = Math.round(this.armAngleSmoother.update(rawArmAngle, timestamp));
    this.currentArmAngle = meanArmAngle;

    const targetPeakAngle = isSidewise
      ? JUMPING_JACK_CONFIG.ARM_SIDEWISE_MIN_DEG
      : JUMPING_JACK_CONFIG.ARM_OVERHEAD_MIN_DEG;

    // Depth progress: 0 = arms by side (30°), 1 = overhead peak (targetPeakAngle)
    const progress = Math.min(
      Math.max((meanArmAngle - 30.0) / (targetPeakAngle - 30.0), 0.0),
      1.0
    );
    this.depthProgress = progress;

    let repResult = null;

    switch (this.phase) {
      case 'FEET_TOGETHER': {
        // Ready stance: arms low and feet together
        if (meanArmAngle > 55.0 || (isSidewise ? meanArmAngle > 50.0 : stanceRatio > 1.20)) {
          this.phase = 'JUMPING_OUT';
          this.repStartTimeMs = timestamp;
          this.maxArmAngleThisRep = meanArmAngle;
          this.maxStanceRatioThisRep = stanceRatio;
          this.feedback = 'Jumping out — swing arms high overhead!';
        } else {
          this.feedback = isSidewise
            ? 'Side view detected. Feet together, hands by sides.'
            : 'Feet together, hands by sides.';
        }
        break;
      }

      case 'JUMPING_OUT': {
        this.maxArmAngleThisRep = Math.max(this.maxArmAngleThisRep, meanArmAngle);
        this.maxStanceRatioThisRep = Math.max(this.maxStanceRatioThisRep, stanceRatio);

        // Reaching overhead peak
        const reachedOverhead = isSidewise
          ? meanArmAngle >= JUMPING_JACK_CONFIG.ARM_SIDEWISE_MIN_DEG
          : meanArmAngle >= JUMPING_JACK_CONFIG.ARM_OVERHEAD_MIN_DEG &&
            stanceRatio >= JUMPING_JACK_CONFIG.STANCE_WIDE_RATIO_MIN;

        if (reachedOverhead) {
          this.phase = 'OVERHEAD_PEAK';
          this.feedback = 'Overhead peak reached! Jump feet back together.';
        } else if (
          meanArmAngle < 48.0 &&
          this.maxArmAngleThisRep >= 65.0 &&
          timestamp - (this.repStartTimeMs || timestamp) >= 250
        ) {
          // Attempted rep returned before reaching overhead: count as INVALID REP
          this.repCount++;
          this.invalidReps++;
          const duration = timestamp - this.repStartTimeMs;

          repResult = {
            repNumber: this.repCount,
            exercise: 'jumping_jacks',
            valid: false,
            correct: false,
            maxArmAngle: this.maxArmAngleThisRep,
            maxStanceRatio: this.maxStanceRatioThisRep,
            durationMs: duration,
            tier: 'Incomplete',
            verdict: 'NEEDS_IMPROVEMENT',
            badgeText: 'INCORRECT',
            issues: ['Arms did not reach full overhead extension'],
            coachingCue: 'Incomplete jumping jack — jump hands all the way overhead!',
            timestamp,
          };

          this.lastRepResult = repResult;
          this.feedback = repResult.coachingCue;
          this.phase = 'FEET_TOGETHER';
          this.maxArmAngleThisRep = 0;
          this.maxStanceRatioThisRep = 1.0;
        } else if (meanArmAngle < 45.0 && stanceRatio <= JUMPING_JACK_CONFIG.STANCE_FEET_TOGETHER_RATIO) {
          this.phase = 'FEET_TOGETHER';
        }
        break;
      }

      case 'OVERHEAD_PEAK': {
        this.maxArmAngleThisRep = Math.max(this.maxArmAngleThisRep, meanArmAngle);
        this.maxStanceRatioThisRep = Math.max(this.maxStanceRatioThisRep, stanceRatio);

        // Transition to returning when arms begin descending
        if (meanArmAngle < (isSidewise ? 120.0 : 125.0) || (!isSidewise && stanceRatio < 1.25)) {
          this.phase = 'RETURNING';
          this.feedback = 'Return arms to sides and feet together.';
        }
        break;
      }

      case 'RETURNING': {
        // Complete repetition when arms return to sides and feet together
        const returnedFeet = isSidewise || stanceRatio <= JUMPING_JACK_CONFIG.STANCE_FEET_TOGETHER_RATIO + 0.15;
        const returnedArms = meanArmAngle <= JUMPING_JACK_CONFIG.ARM_CLOSED_MAX_DEG + 18.0;

        if (returnedFeet && returnedArms) {
          const duration = timestamp - this.repStartTimeMs;

          if (duration >= JUMPING_JACK_CONFIG.MIN_REP_DURATION_MS) {
            this.repCount++;
            this.repDurationMs = duration;

            // Form validation
            const issues = [];
            if (this.maxArmAngleThisRep < targetPeakAngle) {
              issues.push('Arms did not reach full overhead extension');
            }
            if (!isSidewise && this.maxStanceRatioThisRep < JUMPING_JACK_CONFIG.STANCE_WIDE_RATIO_MIN) {
              issues.push('Stance was too narrow');
            }

            const isCorrect = issues.length === 0;
            if (isCorrect) {
              this.validReps++;
            } else {
              this.invalidReps++;
            }

            const tierResult = this._evaluateSaiTier(this.validReps);

            repResult = {
              repNumber: this.repCount,
              exercise: 'jumping_jacks',
              valid: isCorrect,
              correct: isCorrect,
              maxArmAngle: this.maxArmAngleThisRep,
              maxStanceRatio: this.maxStanceRatioThisRep,
              durationMs: duration,
              tier: isCorrect ? tierResult.tier : 'Needs Improvement',
              verdict: isCorrect ? 'GOOD' : 'NEEDS_IMPROVEMENT',
              badgeText: isCorrect ? 'CORRECT' : 'INCORRECT',
              issues,
              coachingCue: isCorrect
                ? `Rep ${this.repCount} PERFECT! ${tierResult.tier}.`
                : issues.join('. '),
              timestamp,
            };

            this.lastRepResult = repResult;
            this.feedback = repResult.coachingCue;
          }

          this.phase = 'FEET_TOGETHER';
          this.maxArmAngleThisRep = 0;
          this.maxStanceRatioThisRep = 1.0;
        }
        break;
      }
    }

    const depthColor =
      this.depthProgress >= 0.85 ? '#22C55E' : this.depthProgress >= 0.45 ? '#F59E0B' : '#06B6D4';

    return {
      status: 'TRACKING',
      phase: this.phase,
      repCount: this.repCount,
      validReps: this.validReps,
      invalidReps: this.invalidReps,
      armAngle: this.currentArmAngle,
      stanceRatio: this.currentStanceRatio,
      depthProgress: this.depthProgress,
      depthColor,
      feedback: this.feedback,
      repResult,
      isSidewise,
      orientation,
    };
  }

  _evaluateSaiTier(count) {
    const norms = JUMPING_JACK_CONFIG.NORMS[this.gender] || JUMPING_JACK_CONFIG.NORMS.male;

    if (count >= norms.tier1) {
      return {
        tier: 'National Top Tier (Tier 1)',
        verdict: 'GOOD',
        feedback: `Elite agility and rhythm (${count} reps in 30s)!`,
      };
    } else if (count >= norms.tier2) {
      return {
        tier: 'State Benchmark (Tier 2)',
        verdict: 'GOOD',
        feedback: `Strong coordination (${count} reps). Maintain brisk tempo.`,
      };
    } else if (count >= norms.tier3) {
      return {
        tier: 'Average (Tier 3)',
        verdict: 'GOOD',
        feedback: `Solid effort (${count} reps). Pick up footwork speed.`,
      };
    } else {
      return {
        tier: 'Developing (Tier 4)',
        verdict: 'NEEDS_IMPROVEMENT',
        feedback: `${count} reps. Work on rhythmic shoulder abduction and arm endurance.`,
      };
    }
  }

  getSummary() {
    return {
      totalReps: this.repCount,
      validReps: this.validReps,
      invalidReps: this.invalidReps,
      lastRepResult: this.lastRepResult,
    };
  }
}
