/**
 * Standing Broad Jump (Long Jump) Assessment Engine
 * Ported & adapted from JumpResultRecognition and Saadhaka Biomechanical Engine.
 *
 * Implements:
 * 1. Takeoff baseline heel detection & ground level calibration
 * 2. Biomechanical FSM:
 *      WAIT_START -> TAKEOFF_READY -> CROUCH_PROPULSION -> AIRBORNE -> LANDING_STABILIZE -> LANDED
 * 3. Peak flight height tracking (detect_peak_frame_with_skip logic)
 * 4. Landing frame stabilization window (detect_landing_frame_with_window logic)
 * 5. Trailing heel extraction (IAAF / Eurofit rule: trailing heel closest to takeoff line)
 * 6. Quadratic polynomial regression distance correction from JumpResultRecognition calibration
 * 7. National benchmark scoring and real-time coaching feedback
 */

import { calculateAngle2D, calculateDistance, MP_KEYPOINTS } from '../assessment/geometry.js';

export const BROAD_JUMP_CONFIG = {
  // Biomechanical Angle Thresholds
  CROUCH_KNEE_ANGLE: 142.0,      // Knee flexion below 142° initiates crouch propulsion
  DEEP_CROUCH_KNEE_ANGLE: 110.0, // Optimal crouch depth before explosive extension
  TAKEOFF_HEEL_LIFT_DELTA: 0.035,// Heel Y rising above ground baseline signifies takeoff
  LANDING_HEEL_TOUCH_DELTA: 0.025,// Heel Y descending close to ground baseline
  
  // Landing Stabilization Window (from landing_frame_recognition.py)
  STABLE_FRAMES_REQUIRED: 4,     // Consecutive frames required to confirm floor contact
  STABLE_MAX_CHANGE_Y: 0.025,    // Max Y variation in window to declare landing stability (normalized)

  // Timing Thresholds
  WAIT_START_MS: 400,            // Duration to stabilize at takeoff line before allowing jump
  MIN_FLIGHT_MS: 150,            // Minimum airborne duration (rejection of foot slips)
  MAX_FLIGHT_MS: 1800,           // Maximum reasonable airborne duration for broad jump
  MIN_JUMP_DISTANCE_M: 0.35,     // Jumps under 35cm rejected as false steps

  // Standard Human Biometrics
  DEFAULT_ATHLETE_HEIGHT_M: 1.70, // Standard height in meters
  ANKLE_TO_EYE_HEIGHT_RATIO: 0.88,// Ankle-to-eye represents ~88% of total height

  // Polynomial Regression Calibration from JumpResultRecognition (train_data.csv)
  // MAE = 0.63 cm on empirical 50cm-300cm ground truth dataset:
  // d_cm = a * x^2 + b * x + c
  POLY_A: -0.000361764,
  POLY_B: 1.07447857,
  POLY_C: 8.18126511,

  // National Norms (in meters)
  NORMS: {
    male: {
      tier1: 2.20, // National Top Tier / Excellent
      tier2: 1.80, // State Benchmark / Good
      tier3: 1.40, // Average
    },
    female: {
      tier1: 1.80, // National Top Tier / Excellent
      tier2: 1.50, // State Benchmark / Good
      tier3: 1.20, // Average
    },
  },
};

export class StandingBroadJumpEngine {
  /**
   * @param {object} options
   * @param {'male' | 'female'} [options.gender='male']
   * @param {number} [options.userHeightMeters=1.70]
   */
  constructor(options = {}) {
    this.gender = options.gender || 'male';
    this.userHeightMeters = options.userHeightMeters || BROAD_JUMP_CONFIG.DEFAULT_ATHLETE_HEIGHT_M;
    this.reset();
  }

  reset() {
    this.phase = 'WAIT_START';
    this.totalJumps = 0;
    this.bestDistanceCm = 0;
    this.bestDistanceM = 0;

    // Baseline & calibration
    this.standingStartTime = null;
    this.scaleNormToMeters = null;
    this.takeoffHeelPos = null; // { x, y }
    this.takeoffBaselineY = null;
    this.jumpDirection = 1; // +1 = jumping to the right (+X), -1 = jumping to the left (-X)

    // In-flight tracking
    this.takeoffTime = null;
    this.peakFlightY = 1.0;
    this.landingWindow = []; // Sliding deque of recent foot Y coordinates [{ frameIdx, y, heelX }]
    this.frameCount = 0;

    // Telemetry state
    this.currentKneeAngle = 180.0;
    this.minKneeAngle = 180.0;
    this.liveDistanceCm = 0;
    this.liveDistanceM = 0;
    this.coachingFeedback = 'Stand behind the takeoff line facing the jumping direction.';
    this.lastRepResult = null;
  }

  /**
   * Ingests a new pose frame of 33 MediaPipe landmarks.
   *
   * @param {Array<{x: number, y: number, visibility?: number}>} landmarks
   * @param {number} timestamp Date.now() or frame timestamp in ms
   * @param {{width: number, height: number}} [frameDims]
   * @returns {object} Telemetry output for live HUD & controller
   */
  update(landmarks, timestamp = Date.now(), frameDims = null) {
    this.frameCount++;

    if (!landmarks || landmarks.length < 31) {
      return {
        status: 'NO_PERSON',
        phase: this.phase,
        kneeAngle: 180,
        jumpDistanceCm: this.liveDistanceCm,
        jumpDistanceMeters: this.liveDistanceM,
        bestDistanceCm: this.bestDistanceCm,
        bestDistanceM: this.bestDistanceM,
        totalJumps: this.totalJumps,
        depthProgress: 0,
        depthColor: '#06B6D4',
        feedback: 'Position full body inside camera frame (Side Profile).',
        repResult: null,
      };
    }

    // Extract lower limb and body landmarks
    const lHeel = landmarks[MP_KEYPOINTS.LEFT_HEEL] || landmarks[MP_KEYPOINTS.LEFT_ANKLE];
    const rHeel = landmarks[MP_KEYPOINTS.RIGHT_HEEL] || landmarks[MP_KEYPOINTS.RIGHT_ANKLE];
    const lAnkle = landmarks[MP_KEYPOINTS.LEFT_ANKLE];
    const rAnkle = landmarks[MP_KEYPOINTS.RIGHT_ANKLE];
    const lKnee = landmarks[MP_KEYPOINTS.LEFT_KNEE];
    const rKnee = landmarks[MP_KEYPOINTS.RIGHT_KNEE];
    const lHip = landmarks[MP_KEYPOINTS.LEFT_HIP];
    const rHip = landmarks[MP_KEYPOINTS.RIGHT_HIP];
    const lEye = landmarks[MP_KEYPOINTS.LEFT_EYE] || landmarks[MP_KEYPOINTS.NOSE];
    const rEye = landmarks[MP_KEYPOINTS.RIGHT_EYE] || landmarks[MP_KEYPOINTS.NOSE];

    // Bilateral knee angles
    const lKneeAngle = calculateAngle2D(lHip, lKnee, lAnkle);
    const rKneeAngle = calculateAngle2D(rHip, rKnee, rAnkle);
    const meanKnee = Math.round((lKneeAngle + rKneeAngle) / 2.0);
    this.currentKneeAngle = meanKnee;

    // Bilateral heel & ankle positions
    const midHeelX = (lHeel.x + rHeel.x) / 2.0;
    const midHeelY = (lHeel.y + rHeel.y) / 2.0;
    const lowestHeelY = Math.max(lHeel.y, rHeel.y);
    const midAnkleY = (lAnkle.y + rAnkle.y) / 2.0;
    const midEyeY = (lEye.y + rEye.y) / 2.0;

    let repResult = null;
    let depthProgress = 0;
    let depthColor = '#06B6D4';

    // ─────────────────────────────────────────────────────────────
    // STATE MACHINE TRANSITIONS
    // ─────────────────────────────────────────────────────────────
    switch (this.phase) {
      case 'WAIT_START': {
        // Calibrate standing scale from ankle to eye
        const standingHeightNorm = Math.abs(midAnkleY - midEyeY);
        if (standingHeightNorm > 0.35 && meanKnee > 150.0) {
          if (!this.standingStartTime) {
            this.standingStartTime = timestamp;
          } else if (timestamp - this.standingStartTime >= BROAD_JUMP_CONFIG.WAIT_START_MS) {
            // Establish calibration: eye-to-ankle = userHeight * 0.88
            const effectiveBodyHeightM = this.userHeightMeters * BROAD_JUMP_CONFIG.ANKLE_TO_EYE_HEIGHT_RATIO;
            this.scaleNormToMeters = effectiveBodyHeightM / standingHeightNorm;

            // Determine initial takeoff foot coordinates
            // Trailing heel is closest to edge of frame
            this.takeoffBaselineY = lowestHeelY;
            this.takeoffHeelPos = {
              x: Math.min(lHeel.x, rHeel.x),
              y: lowestHeelY,
            };

            this.phase = 'TAKEOFF_READY';
            this.coachingFeedback = 'Takeoff line set. Crouch down and leap forward with maximum explosive drive!';
          }
        } else {
          this.standingStartTime = null;
          this.coachingFeedback = 'Stand upright behind the takeoff line to calibrate.';
        }
        break;
      }

      case 'TAKEOFF_READY': {
        // Allow updating takeoff baseline while stationary
        if (meanKnee > 155.0) {
          this.takeoffBaselineY = 0.9 * this.takeoffBaselineY + 0.1 * lowestHeelY;
          this.takeoffHeelPos = {
            x: Math.min(lHeel.x, rHeel.x),
            y: lowestHeelY,
          };
        }

        // Crouch initiated
        if (meanKnee < BROAD_JUMP_CONFIG.CROUCH_KNEE_ANGLE) {
          this.phase = 'CROUCH_PROPULSION';
          this.minKneeAngle = meanKnee;
          depthProgress = Math.max(0, Math.min(1, (BROAD_JUMP_CONFIG.CROUCH_KNEE_ANGLE - meanKnee) / 40.0));
          depthColor = depthProgress >= 0.75 ? '#22C55E' : '#F59E0B';
          this.coachingFeedback = 'Deep crouch! Swing arms back and explode forward!';
        } else {
          this.coachingFeedback = 'Ready! Crouch deeply and drive forward with both legs.';
        }
        break;
      }

      case 'CROUCH_PROPULSION': {
        if (meanKnee < this.minKneeAngle) {
          this.minKneeAngle = meanKnee;
        }

        depthProgress = Math.max(0, Math.min(1, (BROAD_JUMP_CONFIG.CROUCH_KNEE_ANGLE - meanKnee) / 40.0));
        depthColor = depthProgress >= 0.75 ? '#22C55E' : '#F59E0B';

        // Check if athlete took off: both heels lift above ground baseline
        const heelLift = this.takeoffBaselineY - lowestHeelY;
        if (heelLift > BROAD_JUMP_CONFIG.TAKEOFF_HEEL_LIFT_DELTA && meanKnee > this.minKneeAngle + 10.0) {
          this.phase = 'AIRBORNE';
          this.takeoffTime = timestamp;
          this.peakFlightY = lowestHeelY;
          this.landingWindow = [];

          // Determine jump direction based on horizontal movement
          const dx = midHeelX - this.takeoffHeelPos.x;
          this.jumpDirection = dx >= 0 ? 1 : -1;

          this.coachingFeedback = 'Airborne! Extending hips for maximum distance.';
        } else if (meanKnee > 160.0 && this.minKneeAngle > 130.0) {
          // Stood back up without jumping: return to ready
          this.phase = 'TAKEOFF_READY';
          this.coachingFeedback = 'Stand behind line. Crouch and explode forward when ready.';
        }
        break;
      }

      case 'AIRBORNE': {
        depthProgress = 1.0;
        depthColor = '#22C55E';

        // Track peak flight elevation (lowest Y coordinate in screen space)
        if (lowestHeelY < this.peakFlightY) {
          this.peakFlightY = lowestHeelY;
        }

        // Live approximate distance in flight
        const liveDispNorm = Math.abs(midHeelX - this.takeoffHeelPos.x);
        const liveMeters = this._calculatePhysicalDistance(liveDispNorm);
        this.liveDistanceM = Math.round(liveMeters * 100) / 100;
        this.liveDistanceCm = Math.round(liveMeters * 100);

        // Detect descent close to ground level
        const distFromGround = Math.abs(lowestHeelY - this.takeoffBaselineY);
        const isDescending = lowestHeelY > this.peakFlightY + 0.03;

        if (isDescending && distFromGround < BROAD_JUMP_CONFIG.LANDING_HEEL_TOUCH_DELTA * 2) {
          this.phase = 'LANDING_STABILIZE';
          this.landingWindow = [{
            frameIdx: this.frameCount,
            y: lowestHeelY,
            lHeelX: lHeel.x,
            rHeelX: rHeel.x,
          }];
          this.coachingFeedback = 'Landing... detecting trailing heel contact.';
        }
        break;
      }

      case 'LANDING_STABILIZE': {
        depthProgress = 1.0;
        depthColor = '#22C55E';

        this.landingWindow.push({
          frameIdx: this.frameCount,
          y: lowestHeelY,
          lHeelX: lHeel.x,
          rHeelX: rHeel.x,
        });

        // Keep sliding window of recent frames (detect_landing_frame_with_window logic)
        if (this.landingWindow.length > BROAD_JUMP_CONFIG.STABLE_FRAMES_REQUIRED) {
          this.landingWindow.shift();
        }

        if (this.landingWindow.length >= BROAD_JUMP_CONFIG.STABLE_FRAMES_REQUIRED) {
          const yValues = this.landingWindow.map(f => f.y);
          const maxY = Math.max(...yValues);
          const minY = Math.min(...yValues);
          const deltaY = maxY - minY;

          // Stable contact detected!
          if (deltaY <= BROAD_JUMP_CONFIG.STABLE_MAX_CHANGE_Y || lowestHeelY >= this.takeoffBaselineY - 0.01) {
            const flightDurationMs = this.takeoffTime ? (timestamp - this.takeoffTime) : 400;

            if (flightDurationMs >= BROAD_JUMP_CONFIG.MIN_FLIGHT_MS) {
              // OFFICIAL IAAF / EUROFIT TRAILING HEEL CALCULATION:
              // The landing distance is measured to the heel closest to the takeoff line.
              const trailingLandingX = this.jumpDirection === 1
                ? Math.min(lHeel.x, rHeel.x)
                : Math.max(lHeel.x, rHeel.x);

              const rawHorizontalDispNorm = Math.abs(trailingLandingX - this.takeoffHeelPos.x);
              const finalDistanceM = this._calculatePhysicalDistance(rawHorizontalDispNorm);

              if (finalDistanceM >= BROAD_JUMP_CONFIG.MIN_JUMP_DISTANCE_M) {
                this.phase = 'LANDED';
                this.totalJumps++;

                const finalCm = Math.round(finalDistanceM * 100);
                this.liveDistanceM = Math.round(finalDistanceM * 100) / 100;
                this.liveDistanceCm = finalCm;

                if (finalCm > this.bestDistanceCm) {
                  this.bestDistanceCm = finalCm;
                  this.bestDistanceM = this.liveDistanceM;
                }

                // Evaluate National Tier
                const tierResult = this._evaluateSaiTier(this.liveDistanceM);

                repResult = {
                  repNumber: this.totalJumps,
                  exercise: 'standingLongJump',
                  jumpDistanceCm: finalCm,
                  jumpDistanceMeters: this.liveDistanceM,
                  bestDistanceM: this.bestDistanceM,
                  tier: tierResult.tier,
                  verdict: tierResult.verdict,
                  valid: true,
                  correct: tierResult.verdict === 'GOOD',
                  flightDurationMs,
                  minKneeAngle: this.minKneeAngle,
                  timestamp,
                  coachingCue: tierResult.feedback,
                  issues: tierResult.verdict === 'GOOD' ? [] : [tierResult.tier],
                };

                this.lastRepResult = repResult;
                this.coachingFeedback = `Jump ${this.totalJumps}: ${this.liveDistanceM}m (${finalCm} cm)! ${tierResult.tier} performance.`;
              } else {
                // Short step / foul
                this.phase = 'TAKEOFF_READY';
                this.coachingFeedback = 'Jump too short. Step behind line and explode forward!';
              }
            } else {
              this.phase = 'TAKEOFF_READY';
            }
          }
        }
        break;
      }

      case 'LANDED': {
        // Hold result on screen until athlete steps back to starting line
        const distFromTakeoff = Math.abs(midHeelX - this.takeoffHeelPos.x);
        if (distFromTakeoff < 0.15 && meanKnee > 155.0) {
          this.phase = 'TAKEOFF_READY';
          this.coachingFeedback = 'Ready for next jump attempt. Crouch and explode forward!';
        }
        break;
      }
    }

    return {
      status: 'TRACKING',
      phase: this.phase,
      kneeAngle: meanKnee,
      jumpDistanceCm: this.liveDistanceCm,
      jumpDistanceMeters: this.liveDistanceM,
      bestDistanceCm: this.bestDistanceCm,
      bestDistanceM: this.bestDistanceM,
      totalJumps: this.totalJumps,
      depthProgress,
      depthColor,
      feedback: this.coachingFeedback,
      repResult,
    };
  }

  /**
   * Converts normalized coordinate displacement to physical meters
   * utilizing the polynomial calibration model from JumpResultRecognition.
   *
   * @param {number} dispNorm Normalized horizontal displacement [0, 1]
   * @returns {number} Distance in physical meters
   */
  _calculatePhysicalDistance(dispNorm) {
    if (!this.scaleNormToMeters || this.scaleNormToMeters <= 0) {
      // Fallback scale based on standard 1.70m height
      this.scaleNormToMeters = 2.45;
    }

    // 1. Initial linear physical conversion from camera calibration
    const rawLinearMeters = dispNorm * this.scaleNormToMeters;
    const rawLinearCm = rawLinearMeters * 100.0;

    if (rawLinearCm <= 5.0) {
      return rawLinearMeters;
    }

    // 2. Polynomial Perspective Correction from JumpResultRecognition (train_data.csv)
    // Formula: y = a*x^2 + b*x (fitted empirical curve adjusted for zero-origin)
    // Compensates for wide-angle camera parallax & lens foreshortening
    const { POLY_A, POLY_B } = BROAD_JUMP_CONFIG;
    let correctedCm = POLY_A * Math.pow(rawLinearCm, 2) + POLY_B * rawLinearCm;

    // Boundary sanity check (clamp negative or extreme values)
    if (correctedCm < 0) {
      correctedCm = rawLinearCm;
    }

    return Math.max(0.1, correctedCm / 100.0);
  }

  /**
   * Evaluates jump distance against National Talent Identification Norms.
   *
   * @param {number} distanceMeters Distance in meters
   * @returns {{ tier: string, verdict: string, feedback: string }}
   */
  _evaluateSaiTier(distanceMeters) {
    const norms = BROAD_JUMP_CONFIG.NORMS[this.gender] || BROAD_JUMP_CONFIG.NORMS.male;

    if (distanceMeters >= norms.tier1) {
      return {
        tier: 'National Top Tier (Tier 1)',
        verdict: 'GOOD',
        feedback: `Elite broad jump (${distanceMeters}m)! Exceeds national benchmark cutoff.`,
      };
    } else if (distanceMeters >= norms.tier2) {
      return {
        tier: 'State Benchmark (Tier 2)',
        verdict: 'GOOD',
        feedback: `Strong horizontal power (${distanceMeters}m). Drive arms further forward for Tier 1.`,
      };
    } else if (distanceMeters >= norms.tier3) {
      return {
        tier: 'Average (Tier 3)',
        verdict: 'GOOD',
        feedback: `Solid effort (${distanceMeters}m). Crouch deeper and extend hips forcefully at takeoff.`,
      };
    } else {
      return {
        tier: 'Developing (Tier 4)',
        verdict: 'NEEDS_IMPROVEMENT',
        feedback: `Distance: ${distanceMeters}m. Focus on explosive bilateral jump mechanics and forward arm swing.`,
      };
    }
  }

  /**
   * Returns session summary metadata for assessment records.
   */
  getSummary() {
    return {
      totalJumps: this.totalJumps,
      bestDistanceM: this.bestDistanceM,
      bestDistanceCm: this.bestDistanceCm,
      lastRepResult: this.lastRepResult,
    };
  }
}
