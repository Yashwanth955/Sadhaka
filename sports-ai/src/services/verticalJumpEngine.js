/**
 * Kinemotion Vertical Jump (Counter Movement Jump - CMJ) Assessment Engine
 * Ported & adapted from Kinemotion Biomechanical Kinematic Analysis System.
 *
 * Implements:
 * 1. Dual Perspective Support: Seamless operation from both Sidewise (Profile) & Frontal Views
 * 2. Precision standing lockout baseline & spatial height calibration with headroom tolerance
 * 3. 6-Phase Biomechanical FSM:
 *      WAIT_START -> STANDING -> ECCENTRIC (dip) -> AMORTIZATION (lowest point)
 *      -> CONCENTRIC (propulsion) -> AIRBORNE (flight) -> LANDED
 * 4. Trajectory Apex Displacement & Gold-Standard Flight-Time Physics:
 *      h_flight = (g * t_flight^2) / 8  [g = 9.81 m/s^2]
 *      h_disp = (y_standing - y_apex) * scale_meters
 * 5. Countermovement dip depth & eccentric/concentric phase durations
 * 6. Triple Extension Tracking (Ankle, Knee, Hip extension at takeoff)
 * 7. Sayers Explosive Power Equation (Watts):
 *      Peak Power = 60.7 * h_cm + 45.3 * mass_kg - 2055
 * 8. National Talent Identification Norms & real-time coaching feedback
 */

import {
  calculateAngle2D,
  detectBodyOrientation,
  getBestSideKeypoints,
  MP_KEYPOINTS,
} from '../assessment/geometry.js';

export const CMJ_CONFIG = {
  // Gravity constant (m/s^2)
  G: 9.81,

  // Biomechanical Angle & Movement Thresholds
  ECCENTRIC_DIP_DELTA_Y: 0.030,   // Hip Y descending > 3.0% of frame marks countermovement start
  KNEE_DIP_ANGLE: 152.0,          // Knee flexion below 152° confirms dip
  // MediaPipe foot landmarks often remain nearly stationary during takeoff.
  // Use the hip trajectory as the primary signal and keep a smaller foot
  // threshold as an additional confirmation when it is reliable.
  TAKEOFF_FOOT_LIFT_DELTA: 0.015, // Foot/Heel Y rising above ground baseline
  TAKEOFF_HIP_LIFT_DELTA: 0.020,  // Hip Y rising above standing baseline
  LANDING_FOOT_TOUCH_DELTA: 0.035,// Foot Y descending back to ground baseline
  
  // Stabilization Window
  STABLE_FRAMES_REQUIRED: 2,
  STABLE_MAX_CHANGE_Y: 0.030,
  MIN_STANDING_HEIGHT_NORM: 0.15,

  // Timing Thresholds (milliseconds)
  WAIT_START_MS: 350,             // Must stabilize upright before starting jump attempt
  MIN_FLIGHT_MS: 120,             // Minimum flight time (120ms corresponds to ~1.8cm jump; rejects foot slips)
  MAX_FLIGHT_MS: 1200,            // Maximum plausible human flight time (~175cm world record)

  // Physiological Validation Bounds (from Kinemotion validation_bounds.py)
  MIN_JUMP_HEIGHT_CM: 5.0,
  MAX_JUMP_HEIGHT_CM: 110.0,

  // Biometrics & Default Athlete Characteristics
  DEFAULT_ATHLETE_HEIGHT_M: 1.70,
  DEFAULT_ATHLETE_MASS_KG: 68.0,
  ANKLE_TO_EYE_RATIO: 0.88,

  // Triple Extension Thresholds (degrees)
  TRIPLE_EXT_KNEE_MIN: 158.0,
  TRIPLE_EXT_HIP_MIN: 158.0,
  TRIPLE_EXT_EXCELLENT: 168.0,

  // National Norms (Jump Height in cm)
  NORMS: {
    male: {
      tier1: 61.0, // National Top Tier / Excellent (24 inches)
      tier2: 45.7, // State Benchmark / Good (18 inches)
      tier3: 30.5, // Average (12 inches)
    },
    female: {
      tier1: 45.7, // National Top Tier / Excellent (18 inches)
      tier2: 38.1, // State Benchmark / Good (15 inches)
      tier3: 30.5, // Average (12 inches)
    },
  },
};

export class VerticalJumpEngine {
  /**
   * @param {object} options
   * @param {'male' | 'female'} [options.gender='male']
   * @param {number} [options.userHeightMeters=1.70]
   * @param {number} [options.userMassKg=68.0]
   */
  constructor(options = {}) {
    this.gender = options.gender || 'male';
    this.userHeightMeters = options.userHeightMeters || CMJ_CONFIG.DEFAULT_ATHLETE_HEIGHT_M;
    this.userMassKg = options.userMassKg || CMJ_CONFIG.DEFAULT_ATHLETE_MASS_KG;
    this.reset();
  }

  reset() {
    this.phase = 'WAIT_START';
    this.totalJumps = 0;
    this.bestJumpHeightCm = 0;
    this.bestJumpHeightM = 0;
    this.bestPeakPowerWatts = 0;

    // Baseline & calibration
    this.standingStartTime = null;
    this.scaleNormToMeters = null;
    this.standingHipY = null;
    this.standingFootY = null;
    this.standingSpan = null;

    // Movement tracking
    this.countermovementStartTime = null;
    this.propulsionStartTime = null;
    this.lowestDipHipY = null;
    this.lowestDipKneeAngle = 180.0;
    this.takeoffTime = null;
    this.takeoffLandmarks = null;
    this.takeoffAngles = null;
    this.peakFlightHipY = 1.0;
    this.peakFlightFootY = 1.0;
    this.landingWindow = [];
    this.frameCount = 0;

    // Orientation state
    this.isSidewise = false;
    this.facingSide = 'both';

    // Live telemetry
    this.currentKneeAngle = 180.0;
    this.liveJumpHeightCm = 0;
    this.liveJumpHeightM = 0;
    this.liveDepthProgress = 0;
    this.coachingFeedback = 'Stand tall in front of camera to set baseline.';
    this.lastRepResult = null;
  }

  /**
   * Ingests a new pose frame of 33 MediaPipe landmarks.
   * Supports both Sidewise View and Frontal View.
   *
   * @param {Array<{x: number, y: number, z?: number, visibility?: number}>} landmarks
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
        kneeAngle: this.currentKneeAngle,
        jumpHeightCm: this.liveJumpHeightCm,
        jumpHeightM: this.liveJumpHeightM,
        bestHeightCm: this.bestJumpHeightCm,
        bestHeightM: this.bestJumpHeightM,
        flightTimeMs: 0,
        peakPowerWatts: this.bestPeakPowerWatts,
        totalJumps: this.totalJumps,
        depthProgress: 0,
        depthColor: '#06B6D4',
        feedback: 'Position full body inside camera frame (Side or Front View).',
        repResult: null,
      };
    }

    // ─────────────────────────────────────────────────────────────
    // 1. ORIENTATION DETECTION & ADAPTIVE KEYPOINT SELECTION
    // ─────────────────────────────────────────────────────────────
    const orientation = detectBodyOrientation(landmarks, frameDims);
    const isSidewise = orientation.isSidewise;
    this.isSidewise = isSidewise;
    this.facingSide = orientation.facingSide;

    const getVis = (lm) => (typeof lm?.visibility === 'number' ? lm.visibility : 1.0);

    const lSho = landmarks[MP_KEYPOINTS.LEFT_SHOULDER];
    const rSho = landmarks[MP_KEYPOINTS.RIGHT_SHOULDER];
    const lHip = landmarks[MP_KEYPOINTS.LEFT_HIP];
    const rHip = landmarks[MP_KEYPOINTS.RIGHT_HIP];
    const lKnee = landmarks[MP_KEYPOINTS.LEFT_KNEE];
    const rKnee = landmarks[MP_KEYPOINTS.RIGHT_KNEE];
    const lAnkle = landmarks[MP_KEYPOINTS.LEFT_ANKLE];
    const rAnkle = landmarks[MP_KEYPOINTS.RIGHT_ANKLE];
    const lHeel = landmarks[MP_KEYPOINTS.LEFT_HEEL] || lAnkle;
    const rHeel = landmarks[MP_KEYPOINTS.RIGHT_HEEL] || rAnkle;
    const lToe = landmarks[MP_KEYPOINTS.LEFT_FOOT_INDEX] || lAnkle;
    const rToe = landmarks[MP_KEYPOINTS.RIGHT_FOOT_INDEX] || rAnkle;
    const nose = landmarks[MP_KEYPOINTS.NOSE];
    const lEye = landmarks[MP_KEYPOINTS.LEFT_EYE] || nose;
    const rEye = landmarks[MP_KEYPOINTS.RIGHT_EYE] || nose;

    let primaryKneeAngle = 180.0;
    let primaryHipAngle = 180.0;
    let primaryAnkleAngle = 180.0;
    let primaryHipY = 0.5;
    let primaryFootY = 0.9;
    let primaryHeadY = 0.2;

    if (isSidewise) {
      // SIDEWISE VIEW: Isolate the camera-facing side to prevent occluded leg distortion
      const bestSide = getBestSideKeypoints(landmarks);
      const bHip = bestSide.hip || (orientation.facingSide === 'right' ? rHip : lHip);
      const bKnee = bestSide.knee || (orientation.facingSide === 'right' ? rKnee : lKnee);
      const bAnkle = bestSide.ankle || (orientation.facingSide === 'right' ? rAnkle : lAnkle);
      const bHeel = bestSide.heel || (orientation.facingSide === 'right' ? rHeel : lHeel);
      const bToe = bestSide.footIndex || (orientation.facingSide === 'right' ? rToe : lToe);
      const bSho = bestSide.shoulder || (orientation.facingSide === 'right' ? rSho : lSho);
      const bEye = (orientation.facingSide === 'right' ? rEye : lEye) || nose;

      primaryKneeAngle = calculateAngle2D(bHip, bKnee, bAnkle);
      primaryHipAngle = calculateAngle2D(bSho, bHip, bKnee);
      primaryAnkleAngle = calculateAngle2D(bKnee, bAnkle, bToe || bHeel);

      primaryHipY = bHip.y;
      primaryFootY = Math.max(bHeel.y, bAnkle.y, bToe.y);
      primaryHeadY = bEye ? bEye.y : (nose ? nose.y : bSho.y - 0.12);
    } else {
      // FRONTAL VIEW: Weight bilateral limbs by visibility to eliminate occluded keypoint noise
      const lKneeAngle = calculateAngle2D(lHip, lKnee, lAnkle);
      const rKneeAngle = calculateAngle2D(rHip, rKnee, rAnkle);
      const lHipAngle = calculateAngle2D(lSho, lHip, lKnee);
      const rHipAngle = calculateAngle2D(rSho, rHip, rKnee);
      const lAnkleAngle = calculateAngle2D(lKnee, lAnkle, lToe);
      const rAnkleAngle = calculateAngle2D(rKnee, rAnkle, rToe);

      const lVis = (getVis(lHip) + getVis(lKnee) + getVis(lAnkle)) / 3.0;
      const rVis = (getVis(rHip) + getVis(rKnee) + getVis(rAnkle)) / 3.0;

      if (lVis > 0.4 && rVis > 0.4) {
        primaryKneeAngle = Math.round((lKneeAngle + rKneeAngle) / 2.0);
        primaryHipAngle = Math.round((lHipAngle + rHipAngle) / 2.0);
        primaryAnkleAngle = Math.round((lAnkleAngle + rAnkleAngle) / 2.0);
      } else if (lVis >= rVis) {
        primaryKneeAngle = Math.round(lKneeAngle);
        primaryHipAngle = Math.round(lHipAngle);
        primaryAnkleAngle = Math.round(lAnkleAngle);
      } else {
        primaryKneeAngle = Math.round(rKneeAngle);
        primaryHipAngle = Math.round(rHipAngle);
        primaryAnkleAngle = Math.round(rAnkleAngle);
      }

      primaryHipY = (lHip.y + rHip.y) / 2.0;
      primaryFootY = Math.max(lHeel.y, rHeel.y, lAnkle.y, rAnkle.y);
      primaryHeadY = (lEye.y + rEye.y) / 2.0;
    }

    this.currentKneeAngle = Math.round(primaryKneeAngle);

    let repResult = null;
    let depthProgress = 0;
    let depthColor = '#06B6D4';

    // ─────────────────────────────────────────────────────────────
    // 2. FINITE STATE MACHINE (Kinemotion CMJ Trajectory & Flight)
    // ─────────────────────────────────────────────────────────────
    switch (this.phase) {
      case 'WAIT_START': {
        const standingHeightNorm = Math.abs(primaryFootY - primaryHeadY);
        // Keep enough headroom while allowing the recommended camera distance.
        const isStandingStraight = primaryKneeAngle > 150.0;
        const isFullBodyVisible = standingHeightNorm > CMJ_CONFIG.MIN_STANDING_HEIGHT_NORM;

        if (isStandingStraight && isFullBodyVisible) {
          if (!this.standingStartTime) {
            this.standingStartTime = timestamp;
          } else if (timestamp - this.standingStartTime >= CMJ_CONFIG.WAIT_START_MS) {
            const effectiveBodyHeightM = this.userHeightMeters * CMJ_CONFIG.ANKLE_TO_EYE_RATIO;
            this.scaleNormToMeters = effectiveBodyHeightM / standingHeightNorm;
            this.standingHipY = primaryHipY;
            this.standingFootY = primaryFootY;
            this.standingSpan = standingHeightNorm;

            this.phase = 'STANDING';
            this.coachingFeedback = isSidewise
              ? 'Baseline calibrated (Side View)! Dip and explode vertically!'
              : 'Baseline calibrated! Dip and explode vertically!';
          }
        } else {
          this.standingStartTime = null;
          this.coachingFeedback = isSidewise
            ? 'Stand tall in side view with your full body visible.'
            : 'Stand tall with your full body visible to set the baseline.';
        }
        break;
      }

      case 'STANDING': {
        // While standing still, gently refine standing baseline
        if (primaryKneeAngle > 158.0) {
          this.standingHipY = 0.90 * this.standingHipY + 0.10 * primaryHipY;
          this.standingFootY = 0.90 * this.standingFootY + 0.10 * primaryFootY;
        }

        // Detect initiation of countermovement dip (eccentric phase)
        const dipDepthY = primaryHipY - this.standingHipY;
        if (dipDepthY > CMJ_CONFIG.ECCENTRIC_DIP_DELTA_Y || primaryKneeAngle < CMJ_CONFIG.KNEE_DIP_ANGLE) {
          this.phase = 'ECCENTRIC';
          this.countermovementStartTime = timestamp;
          this.lowestDipHipY = primaryHipY;
          this.lowestDipKneeAngle = primaryKneeAngle;
          depthProgress = Math.max(0, Math.min(1, (160.0 - primaryKneeAngle) / 60.0));
          depthColor = depthProgress >= 0.65 ? '#22C55E' : '#F59E0B';
          this.coachingFeedback = 'Deep countermovement dip! Drive upward with full power!';
        } else {
          this.coachingFeedback = isSidewise
            ? 'Ready (Side View)! Dip quickly and explode upward!'
            : 'Ready! Dip quickly and explode upward with maximum force!';
        }
        break;
      }

      case 'ECCENTRIC': {
        // Track lowest point (amortization / turnaround)
        if (primaryHipY > this.lowestDipHipY) {
          this.lowestDipHipY = primaryHipY;
          this.lowestDipKneeAngle = primaryKneeAngle;
        }

        // Calculate dip depth progress (optimal countermovement is 90-110° knee angle)
        depthProgress = Math.max(0, Math.min(1, (160.0 - primaryKneeAngle) / 60.0));
        depthColor = depthProgress >= 0.65 ? '#22C55E' : '#F59E0B';
        this.liveDepthProgress = depthProgress;

        // Upward reversal detected (transition to concentric propulsion)
        if (primaryHipY < this.lowestDipHipY - 0.015 && primaryKneeAngle > this.lowestDipKneeAngle + 6.0) {
          this.phase = 'CONCENTRIC';
          this.propulsionStartTime = timestamp;
          this.coachingFeedback = 'Explosive concentric drive! Push through the floor!';
        }
        break;
      }

      case 'CONCENTRIC': {
        depthProgress = 1.0;
        depthColor = '#22C55E';

        // Check for takeoff: feet leave floor baseline OR hips ascend above standing level
        const footLift = this.standingFootY - primaryFootY;
        const hipLift = this.standingHipY - primaryHipY;

        const clearTakeoff = hipLift > CMJ_CONFIG.TAKEOFF_HIP_LIFT_DELTA
          && primaryKneeAngle > 150.0;
        const footTakeoff = footLift > CMJ_CONFIG.TAKEOFF_FOOT_LIFT_DELTA
          && hipLift > 0.010;

        if (clearTakeoff || footTakeoff) {
          this.phase = 'AIRBORNE';
          this.takeoffTime = timestamp;
          this.peakFlightHipY = primaryHipY;
          this.peakFlightFootY = primaryFootY;
          this.landingWindow = [];

          // Snapshot triple extension at takeoff
          this.takeoffAngles = {
            knee: Math.round(primaryKneeAngle),
            hip: Math.round(primaryHipAngle),
            ankle: Math.round(primaryAnkleAngle),
          };

          this.coachingFeedback = 'Airborne! Reaching peak vertical height.';
        }
        break;
      }

      case 'AIRBORNE': {
        depthProgress = 1.0;
        depthColor = '#22C55E';

        // Track apex (lowest Y coordinates in screen space = highest elevation)
        if (primaryHipY < this.peakFlightHipY) {
          this.peakFlightHipY = primaryHipY;
        }
        if (primaryFootY < this.peakFlightFootY) {
          this.peakFlightFootY = primaryFootY;
        }

        // Live real-time height estimation from apex trajectory displacement
        const hipDispNorm = Math.max(0, this.standingHipY - this.peakFlightHipY);
        const footDispNorm = Math.max(0, this.standingFootY - this.peakFlightFootY);
        const liveDispNorm = Math.max(hipDispNorm, footDispNorm * 0.85);
        const liveDispM = liveDispNorm * (this.scaleNormToMeters || 2.45);
        this.liveJumpHeightCm = Math.round(liveDispM * 100);
        this.liveJumpHeightM = Math.round(liveDispM * 100) / 100;

        // Detect descent toward ground plane
        const currentFlightMs = timestamp - this.takeoffTime;
        const isDescending = primaryHipY > this.peakFlightHipY + 0.02 || primaryFootY > this.peakFlightFootY + 0.02;
        const footNearGround = primaryFootY >= this.standingFootY - CMJ_CONFIG.LANDING_FOOT_TOUCH_DELTA;
        const hipNearStanding = primaryHipY >= this.standingHipY - 0.035;

        // Prevent premature landing: athlete must have been airborne for minimum threshold (~100ms)
        if (currentFlightMs >= 100 && isDescending && (footNearGround || hipNearStanding || (currentFlightMs >= 200 && primaryFootY >= this.standingFootY - 0.045))) {
          this.phase = 'LANDING_STABILIZE';
          this.landingWindow = [{
            frameIdx: this.frameCount,
            footY: primaryFootY,
            hipY: primaryHipY,
            t: timestamp,
          }];
          this.coachingFeedback = 'Landing detected... calculating vertical height and explosive power.';
        }
        break;
      }

      case 'LANDING_STABILIZE': {
        depthProgress = 1.0;
        depthColor = '#22C55E';

        this.landingWindow.push({
          frameIdx: this.frameCount,
          footY: primaryFootY,
          hipY: primaryHipY,
          t: timestamp,
        });

        if (this.landingWindow.length > CMJ_CONFIG.STABLE_FRAMES_REQUIRED) {
          this.landingWindow.shift();
        }

        if (this.landingWindow.length >= CMJ_CONFIG.STABLE_FRAMES_REQUIRED) {
          const yValues = this.landingWindow.map(f => f.footY);
          const maxY = Math.max(...yValues);
          const minY = Math.min(...yValues);
          const deltaY = maxY - minY;

          // Stable floor contact confirmed
          if (deltaY <= CMJ_CONFIG.STABLE_MAX_CHANGE_Y || primaryFootY >= this.standingFootY - 0.020) {
            const flightTimeMs = this.takeoffTime ? (timestamp - this.takeoffTime) : 350;

            // ═══════════════════════════════════════════════════════════
            // DUAL-VERIFIED HEIGHT CALCULATION:
            // 1) Physical Trajectory Apex Displacement (un-occluded, immune to 30fps drop)
            // 2) Gold-Standard Flight-Time Kinematics (h = g * t^2 / 8)
            // ═══════════════════════════════════════════════════════════
            const apexHipDispNorm = Math.max(0, this.standingHipY - this.peakFlightHipY);
            const apexFootDispNorm = Math.max(0, this.standingFootY - this.peakFlightFootY);
            const primaryDispNorm = Math.max(apexHipDispNorm, apexFootDispNorm * 0.85);
            const heightFromDispM = primaryDispNorm * (this.scaleNormToMeters || 2.45);
            const heightFromDispCm = heightFromDispM * 100.0;

            const flightTimeSec = flightTimeMs / 1000.0;
            const hasValidFlightTime = flightTimeMs >= CMJ_CONFIG.MIN_FLIGHT_MS && flightTimeMs <= CMJ_CONFIG.MAX_FLIGHT_MS;
            const heightFromFlightTimeM = hasValidFlightTime
              ? (CMJ_CONFIG.G * Math.pow(flightTimeSec, 2)) / 8.0
              : 0;
            const heightFromFlightTimeCm = heightFromFlightTimeM * 100.0;

            // Robust Fused Height:
            let finalHeightCm = 0;
            if (heightFromDispCm >= 4.0 && heightFromFlightTimeCm >= 4.0) {
              // Both metrics captured the jump cleanly -> fuse displacement and flight-time
              finalHeightCm = 0.60 * heightFromDispCm + 0.40 * heightFromFlightTimeCm;
            } else if (heightFromDispCm >= 4.0) {
              finalHeightCm = heightFromDispCm;
            } else if (heightFromFlightTimeCm >= 4.0) {
              finalHeightCm = heightFromFlightTimeCm;
            }

            finalHeightCm = Math.round(Math.max(CMJ_CONFIG.MIN_JUMP_HEIGHT_CM, Math.min(CMJ_CONFIG.MAX_JUMP_HEIGHT_CM, finalHeightCm)) * 10) / 10;
            const finalHeightM = Math.round((finalHeightCm / 100.0) * 100) / 100;

            if (finalHeightCm >= CMJ_CONFIG.MIN_JUMP_HEIGHT_CM) {
              // Countermovement depth (dip depth in cm)
              const dipDepthNorm = Math.max(0, (this.lowestDipHipY || this.standingHipY) - this.standingHipY);
              const dipDepthCm = Math.round(dipDepthNorm * (this.scaleNormToMeters || 2.45) * 100);

              // ═══════════════════════════════════════════════════════════
              // SAYERS EXPLOSIVE POWER CALCULATION (WATTS)
              // Peak Power = 60.7 * h_cm + 45.3 * mass_kg - 2055
              // ═══════════════════════════════════════════════════════════
              const peakPowerWatts = Math.round(60.7 * finalHeightCm + 45.3 * this.userMassKg - 2055);

              // ═══════════════════════════════════════════════════════════
              // TRIPLE EXTENSION EVALUATION (Ankle, Knee, Hip at takeoff)
              // ═══════════════════════════════════════════════════════════
              const ext = this.takeoffAngles || { knee: Math.round(primaryKneeAngle), hip: Math.round(primaryHipAngle), ankle: Math.round(primaryAnkleAngle) };
              const isTripleExtComplete = ext.knee >= CMJ_CONFIG.TRIPLE_EXT_KNEE_MIN && ext.hip >= CMJ_CONFIG.TRIPLE_EXT_HIP_MIN;
              const extRating = isTripleExtComplete ? 'Full Triple Extension' : 'Partial Extension';

              this.phase = 'LANDED';
              this.totalJumps++;
              this.liveJumpHeightCm = finalHeightCm;
              this.liveJumpHeightM = finalHeightM;

              if (finalHeightCm > this.bestJumpHeightCm) {
                this.bestJumpHeightCm = finalHeightCm;
                this.bestJumpHeightM = finalHeightM;
                this.bestPeakPowerWatts = peakPowerWatts;
              }

              // Evaluate National Norm Tier
              const tierResult = this._evaluateSaiTier(finalHeightCm);

              const issues = [];
              if (!isTripleExtComplete) {
                issues.push('Incomplete triple extension at takeoff');
              }
              if (dipDepthCm < 15) {
                issues.push('Shallow countermovement dip');
              }

              repResult = {
                repNumber: this.totalJumps,
                exercise: 'verticalJump',
                jumpHeightCm: finalHeightCm,
                jumpHeightMeters: finalHeightM,
                bestHeightCm: this.bestJumpHeightCm,
                bestHeightM: this.bestJumpHeightM,
                flightTimeMs: Math.round(flightTimeMs),
                countermovementDepthCm: dipDepthCm,
                peakPowerWatts,
                tripleExtension: {
                  kneeAngle: ext.knee,
                  hipAngle: ext.hip,
                  ankleAngle: ext.ankle,
                  rating: extRating,
                },
                tier: tierResult.tier,
                verdict: tierResult.verdict,
                valid: true,
                correct: tierResult.verdict === 'GOOD',
                issues,
                coachingCue: `${tierResult.feedback} ${isTripleExtComplete ? 'Superb triple extension!' : 'Focus on driving hips forward at takeoff.'}`,
                timestamp,
                orientation: isSidewise ? `Side View (${this.facingSide})` : 'Front View',
              };

              this.lastRepResult = repResult;
              this.coachingFeedback = `Jump ${this.totalJumps}: ${finalHeightCm} cm (${isSidewise ? 'Side View' : 'Front View'})! ${tierResult.tier}.`;
            } else {
              this.phase = 'STANDING';
              this.coachingFeedback = 'Jump too brief. Crouch and explode upward!';
            }
          }
        }
        break;
      }

      case 'LANDED': {
        // Return to standing baseline when athlete resets
        const distFromStanding = Math.abs(primaryHipY - this.standingHipY);
        if (distFromStanding < 0.06 && primaryKneeAngle > 152.0) {
          this.phase = 'STANDING';
          this.coachingFeedback = isSidewise
            ? 'Ready for next attempt (Side View)! Crouch and explode upward!'
            : 'Ready for next attempt! Crouch and explode upward!';
        }
        break;
      }
    }

    return {
      status: 'TRACKING',
      phase: this.phase,
      kneeAngle: this.currentKneeAngle,
      jumpHeightCm: this.liveJumpHeightCm,
      jumpHeightM: this.liveJumpHeightM,
      bestHeightCm: this.bestJumpHeightCm,
      bestHeightM: this.bestJumpHeightM,
      flightTimeMs: this.lastRepResult ? this.lastRepResult.flightTimeMs : 0,
      peakPowerWatts: this.bestPeakPowerWatts,
      totalJumps: this.totalJumps,
      depthProgress,
      depthColor,
      feedback: this.coachingFeedback,
      repResult,
      isSidewise,
      facingSide: this.facingSide,
    };
  }

  /**
   * Evaluates jump height in cm against National Talent Identification Norms.
   *
   * @param {number} heightCm Jump height in cm
   * @returns {{ tier: string, verdict: string, feedback: string }}
   */
  _evaluateSaiTier(heightCm) {
    const norms = CMJ_CONFIG.NORMS[this.gender] || CMJ_CONFIG.NORMS.male;

    if (heightCm >= norms.tier1) {
      return {
        tier: 'National Top Tier (Tier 1)',
        verdict: 'GOOD',
        feedback: `Elite vertical jump (${heightCm} cm)! Meets national high-performance standards.`,
      };
    } else if (heightCm >= norms.tier2) {
      return {
        tier: 'State Benchmark (Tier 2)',
        verdict: 'GOOD',
        feedback: `Strong explosive leg power (${heightCm} cm). Drive arms aggressively for Tier 1.`,
      };
    } else if (heightCm >= norms.tier3) {
      return {
        tier: 'Average (Tier 3)',
        verdict: 'GOOD',
        feedback: `Solid effort (${heightCm} cm). Deepen countermovement dip to build more propulsive elastic energy.`,
      };
    } else {
      return {
        tier: 'Developing (Tier 4)',
        verdict: 'NEEDS_IMPROVEMENT',
        feedback: `Jump: ${heightCm} cm. Incorporate squat jumps, plyometrics, and arm swing timing.`,
      };
    }
  }

  /**
   * Returns session summary metadata for assessment records.
   */
  getSummary() {
    return {
      totalJumps: this.totalJumps,
      jumpHeightCm: this.bestJumpHeightCm,
      bestJumpHeightCm: this.bestJumpHeightCm,
      bestJumpHeightM: this.bestJumpHeightM,
      peakPowerWatts: this.bestPeakPowerWatts,
      bestPeakPowerWatts: this.bestPeakPowerWatts,
      flightTimeMs: this.lastRepResult ? this.lastRepResult.flightTimeMs : 0,
      countermovementDepthCm: this.lastRepResult ? this.lastRepResult.countermovementDepthCm : 0,
      tripleExtension: this.lastRepResult ? this.lastRepResult.tripleExtension : null,
      lastRepResult: this.lastRepResult,
      isSidewise: this.isSidewise,
      facingSide: this.facingSide,
    };
  }
}
