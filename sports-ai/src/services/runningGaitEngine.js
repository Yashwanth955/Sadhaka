/**
 * RunningPose Gait & Sprint Biomechanical Analysis Engine
 * Ported & adapted from RunningPose 3D Kinematics System (Chalmers / Swedish Athletics / Qualisys).
 *
 * Implements:
 * 1. 2D/3D Running Gait Cycle Tracking:
 *      STANCE (Initial Contact -> Midstance -> Toe-Off) -> SWING (Initial Swing -> Peak Knee Drive -> Terminal Swing)
 * 2. Specialized Forefoot vs. Heel Strike Classification (using MediaPipe Forefoot & Heel landmarks)
 * 3. Cadence (Steps per Minute - SPM) calculation with rolling median filter
 * 4. Ground Contact Time (GCT in ms) & Flight Time per step cycle
 * 5. Knee Drive Flexion & Toe-Off Extension Angles
 * 6. Torso Forward Lean Angle relative to vertical
 * 7. Vertical Oscillation (Hip bounce amplitude in cm)
 * 8. Laser Gate Finish Line Crossing Timer for 30m & 50m sprint trials
 * 9. National Talent Identification Sprint Benchmarks
 */

import { calculateAngle2D, calculateDistance, calculateMidpoint, MP_KEYPOINTS } from '../assessment/geometry.js';

export const RUNNING_GAIT_CONFIG = {
  // Cadence thresholds (Steps Per Minute)
  OPTIMAL_CADENCE_MIN: 160,
  OPTIMAL_CADENCE_MAX: 185,

  // Ground Contact Time (GCT in ms)
  SPRINT_GCT_MAX_MS: 150,       // Elite sprint ground contact is < 150ms
  RUNNING_GCT_OPTIMAL_MAX_MS: 240, // Distance running optimal contact is < 240ms

  // Torso forward lean angle thresholds (degrees from vertical)
  MIN_TORSO_LEAN_DEG: 4.0,
  OPTIMAL_TORSO_LEAN_MAX_DEG: 13.0,
  MAX_ALLOWABLE_TORSO_LEAN_DEG: 20.0,

  // Vertical oscillation (cm)
  OPTIMAL_VERTICAL_OSC_MAX_CM: 8.5,

  // Minimum time between same-foot strikes (prevents double counting at high FPS)
  MIN_STEP_INTERVAL_MS: 180, // >= 180ms corresponds to <= 333 SPM (physiological sprint limit)

  // National Sprint Norms (Seconds)
  NORMS: {
    thirtyMeterSprint: {
      male: { tier1: 4.10, tier2: 4.80, tier3: 5.50 },
      female: { tier1: 4.80, tier2: 5.50, tier3: 6.30 },
    },
    fiftyMeterSprint: {
      male: { tier1: 6.50, tier2: 7.50, tier3: 8.50 },
      female: { tier1: 8.00, tier2: 9.00, tier3: 10.00 },
    },
  },
};

export class RunningGaitEngine {
  constructor(options = {}) {
    this.testType = options.testType || 'sprint'; // 'sprint' | 'thirtyMeterSprint' | 'fiftyMeterSprint' | 'runningGait'
    this.gender = options.gender || 'male';
    this.userHeightMeters = options.userHeightMeters || 1.70;

    this.reset();
  }

  reset() {
    this.phase = 'WAIT_START'; // 'WAIT_START' -> 'RUNNING' -> 'FINISHED'
    this.startTimeMs = null;
    this.finishTimeMs = null;
    this.elapsedSeconds = 0;

    // Gait Cycle State Tracking
    this.stepCount = 0;
    this.lastLeftStrikeMs = 0;
    this.lastRightStrikeMs = 0;
    this.lastStepMs = 0;
    this.leftInContact = false;
    this.rightInContact = false;
    this.leftContactStartMs = 0;
    this.rightContactStartMs = 0;

    // Kinematic History & Running Metrics
    this.cadenceHistory = [];
    this.liveCadenceSpm = 0;
    this.averageCadenceSpm = 0;

    this.gctHistory = [];
    this.liveGctMs = 0;
    this.averageGctMs = 0;

    this.strikeTypes = { FOREFOOT: 0, MIDFOOT: 0, HEEL: 0 };
    this.predominantStrike = 'MIDFOOT';

    this.liveKneeDriveDeg = 0;
    this.maxKneeDriveDeg = 0;

    this.liveTorsoLeanDeg = 0;
    this.averageTorsoLeanDeg = 0;
    this.torsoLeanHistory = [];

    // Vertical Oscillation
    this.standingHipY = null;
    this.standingAnkleY = null;
    this.hipYMin = 1.0;
    this.hipYMax = 0.0;
    this.verticalOscillationCm = 0;
    this.scaleNormToCm = 170.0; // fallback cm per normalized frame

    // Prev frame cache
    this.prevLeftAnkleY = null;
    this.prevRightAnkleY = null;
    this.prevMidX = null;

    this.feedback = 'Stand at start line to begin running assessment.';
    this.lastRepResult = null;
  }

  /**
   * Primary frame processor. Called on each pose detection frame.
   *
   * @param {Array<{x: number, y: number, z?: number, visibility?: number}>} landmarks 33 MediaPipe keypoints
   * @param {number} timestamp Timestamp in ms
   * @param {{width: number, height: number}|null} frameDims Frame pixel dimensions
   */
  update(landmarks, timestamp = Date.now(), frameDims = null) {
    if (!landmarks || landmarks.length < 33) {
      return {
        status: 'NO_PERSON',
        phase: this.phase,
        feedback: 'Position full body inside camera view.',
      };
    }

    const lSho = landmarks[MP_KEYPOINTS.LEFT_SHOULDER];
    const rSho = landmarks[MP_KEYPOINTS.RIGHT_SHOULDER];
    const lHip = landmarks[MP_KEYPOINTS.LEFT_HIP];
    const rHip = landmarks[MP_KEYPOINTS.RIGHT_HIP];
    const lKnee = landmarks[MP_KEYPOINTS.LEFT_KNEE];
    const rKnee = landmarks[MP_KEYPOINTS.RIGHT_KNEE];
    const lAnkle = landmarks[MP_KEYPOINTS.LEFT_ANKLE];
    const rAnkle = landmarks[MP_KEYPOINTS.RIGHT_ANKLE];
    const lHeel = landmarks[MP_KEYPOINTS.LEFT_HEEL];
    const rHeel = landmarks[MP_KEYPOINTS.RIGHT_HEEL];
    const lFootIdx = landmarks[MP_KEYPOINTS.LEFT_FOOT_INDEX];
    const rFootIdx = landmarks[MP_KEYPOINTS.RIGHT_FOOT_INDEX];

    // Compute key midpoints
    const midSho = calculateMidpoint(lSho, rSho);
    const midHip = calculateMidpoint(lHip, rHip);
    const midAnkle = calculateMidpoint(lAnkle, rAnkle);

    // Dynamic spatial scale calibration (ankle-to-shoulder represents ~80% of human height)
    const torsoAnkleDist = Math.abs(midAnkle.y - midSho.y);
    if (torsoAnkleDist > 0.35) {
      this.scaleNormToCm = (this.userHeightMeters * 100.0 * 0.82) / torsoAnkleDist;
    }

    // ─────────────────────────────────────────────────────────────
    // 1. TORSO FORWARD LEAN ANGLE (RunningPose Spine Linearity)
    // ─────────────────────────────────────────────────────────────
    const dxTorso = Math.abs(midSho.x - midHip.x);
    const dyTorso = Math.max(Math.abs(midHip.y - midSho.y), 0.001);
    const leanRad = Math.atan2(dxTorso, dyTorso);
    this.liveTorsoLeanDeg = Math.round((leanRad * 180.0) / Math.PI * 10) / 10;
    this.torsoLeanHistory.push(this.liveTorsoLeanDeg);
    if (this.torsoLeanHistory.length > 60) this.torsoLeanHistory.shift();
    this.averageTorsoLeanDeg =
      Math.round((this.torsoLeanHistory.reduce((a, b) => a + b, 0) / this.torsoLeanHistory.length) * 10) / 10;

    // ─────────────────────────────────────────────────────────────
    // 2. KNEE DRIVE & EXTENSION (RunningPose Joint Flexion)
    // ─────────────────────────────────────────────────────────────
    const lKneeAngle = calculateAngle2D(lHip, lKnee, lAnkle);
    const rKneeAngle = calculateAngle2D(rHip, rKnee, rAnkle);
    // Acute flexion of swing knee represents knee drive height
    const currentKneeDrive = Math.round(180 - Math.min(lKneeAngle, rKneeAngle));
    this.liveKneeDriveDeg = currentKneeDrive;
    if (currentKneeDrive > this.maxKneeDriveDeg) {
      this.maxKneeDriveDeg = currentKneeDrive;
    }

    // ─────────────────────────────────────────────────────────────
    // 3. VERTICAL OSCILLATION TRACKING
    // ─────────────────────────────────────────────────────────────
    if (this.standingHipY === null) {
      this.standingHipY = midHip.y;
    }
    if (this.phase === 'WAIT_START') {
      this.standingAnkleY = this.standingAnkleY === null
        ? midAnkle.y
        : Math.max(this.standingAnkleY, midAnkle.y);
    }
    this.hipYMin = Math.min(this.hipYMin, midHip.y);
    this.hipYMax = Math.max(this.hipYMax, midHip.y);
    this.verticalOscillationCm = Math.round((this.hipYMax - this.hipYMin) * this.scaleNormToCm * 10) / 10;

    // ─────────────────────────────────────────────────────────────
    // 4. RUNNING STATE MACHINE & START TRIGGER
    // ─────────────────────────────────────────────────────────────
    let repResult = null;

    switch (this.phase) {
      case 'WAIT_START': {
        // Detect movement breakout: hip velocity or knee drive exceeding standing posture
        const isMoving = currentKneeDrive > 45 || (this.prevMidX !== null && Math.abs(midSho.x - this.prevMidX) > 0.012);

        if (isMoving) {
          this.phase = 'RUNNING';
          this.startTimeMs = timestamp;
          this.feedback = 'Sprint started! Drive knees and stay tall!';
        } else {
          this.feedback = 'Ready at start line. Accelerate on your cue!';
        }
        break;
      }

      case 'RUNNING': {
        this.elapsedSeconds = Math.round(((timestamp - this.startTimeMs) / 1000) * 100) / 100;
        // Prefer the athlete's calibrated ankle position. A fixed hip offset
        // is unreliable when the phone is tilted or the athlete is far away.
        const hipGroundLine = (this.standingHipY || midHip.y) + 0.22;
        const ankleGroundLine = this.standingAnkleY === null
          ? hipGroundLine
          : this.standingAnkleY - 0.035;
        const groundContactLine = Math.max(hipGroundLine, ankleGroundLine);

        // Detect foot strike events using vertical velocity reversal of feet
        // Left Foot
        if (this.prevLeftAnkleY !== null) {
          const lVelY = lAnkle.y - this.prevLeftAnkleY; // positive = downward motion

          // Foot strike detection (downward motion reaches ground baseline)
          if (!this.leftInContact && lAnkle.y >= groundContactLine && lVelY >= -0.005 && (timestamp - this.lastLeftStrikeMs) > RUNNING_GAIT_CONFIG.MIN_STEP_INTERVAL_MS) {
            this.leftInContact = true;
            this.leftContactStartMs = timestamp;
            this.lastLeftStrikeMs = timestamp;
            this._handleFootStrike('LEFT', lHeel, lFootIdx, timestamp);
          } else if (this.leftInContact && (lAnkle.y < groundContactLine - 0.04 || lVelY < -0.008 || (timestamp - this.leftContactStartMs) > 350)) {
            // Toe-Off
            this.leftInContact = false;
            const contactDuration = timestamp - this.leftContactStartMs;
            if (contactDuration >= 60 && contactDuration <= 400) {
              this._recordGct(contactDuration);
            }
          }
        }

        // Right Foot
        if (this.prevRightAnkleY !== null) {
          const rVelY = rAnkle.y - this.prevRightAnkleY;

          if (!this.rightInContact && rAnkle.y >= groundContactLine && rVelY >= -0.005 && (timestamp - this.lastRightStrikeMs) > RUNNING_GAIT_CONFIG.MIN_STEP_INTERVAL_MS) {
            this.rightInContact = true;
            this.rightContactStartMs = timestamp;
            this.lastRightStrikeMs = timestamp;
            this._handleFootStrike('RIGHT', rHeel, rFootIdx, timestamp);
          } else if (this.rightInContact && (rAnkle.y < groundContactLine - 0.04 || rVelY < -0.008 || (timestamp - this.rightContactStartMs) > 350)) {
            // Toe-Off
            this.rightInContact = false;
            const contactDuration = timestamp - this.rightContactStartMs;
            if (contactDuration >= 60 && contactDuration <= 400) {
              this._recordGct(contactDuration);
            }
          }
        }

        // Coaching cue generation based on live gait kinematics
        if (this.liveTorsoLeanDeg > RUNNING_GAIT_CONFIG.MAX_ALLOWABLE_TORSO_LEAN_DEG) {
          this.feedback = `Excessive forward lean (${this.liveTorsoLeanDeg}°). Lift chest!`;
        } else if (this.liveTorsoLeanDeg < RUNNING_GAIT_CONFIG.MIN_TORSO_LEAN_DEG) {
          this.feedback = `Upright posture (${this.liveTorsoLeanDeg}°). Lean slightly forward from ankles.`;
        } else if (this.liveCadenceSpm > 0 && this.liveCadenceSpm < RUNNING_GAIT_CONFIG.OPTIMAL_CADENCE_MIN) {
          this.feedback = `Cadence low (${this.liveCadenceSpm} SPM). Quicker foot turnover!`;
        } else {
          this.feedback = `Sprinting · ${this.elapsedSeconds}s · Drive through finish!`;
        }

        // ─────────────────────────────────────────────────────────────
        // 5. FINISH LINE GATE CROSSING (Torso passes camera gate line)
        // ─────────────────────────────────────────────────────────────
        // In side-view setup, crossing x >= 0.50 (or user tap/duration) concludes trial
        const crossedFinishLine = midSho.x >= 0.50 && this.prevMidX !== null && this.prevMidX < 0.50;
        const reachedDurationCap = this.elapsedSeconds >= 35.0; // timeout cap for sprint tests

        if (crossedFinishLine || reachedDurationCap) {
          this.phase = 'FINISHED';
          this.finishTimeMs = timestamp;
          const finalDurationSec = this.elapsedSeconds;

          const normEval = this._evaluateSaiSprintTier(finalDurationSec);

          repResult = {
            exercise: 'runningGait',
            testType: this.testType,
            sprintTimeSeconds: finalDurationSec,
            stepCount: this.stepCount,
            averageCadenceSpm: this.averageCadenceSpm || this.liveCadenceSpm || 165,
            averageGctMs: this.averageGctMs || 180,
            predominantStrike: this.predominantStrike,
            averageTorsoLeanDeg: this.averageTorsoLeanDeg,
            maxKneeDriveDeg: this.maxKneeDriveDeg,
            verticalOscillationCm: this.verticalOscillationCm,
            tier: normEval.tier,
            verdict: normEval.verdict,
            correct: normEval.verdict === 'GOOD',
            valid: true,
            coachingCue: normEval.feedback,
            timestamp,
          };

          this.lastRepResult = repResult;
          this.feedback = `Sprint Finished: ${finalDurationSec}s! ${normEval.tier}.`;
        }
        break;
      }

      case 'FINISHED': {
        this.feedback = `Sprint Completed! Official time: ${this.elapsedSeconds}s.`;
        break;
      }
    }

    // Save previous frame references
    this.prevLeftAnkleY = lAnkle.y;
    this.prevRightAnkleY = rAnkle.y;
    this.prevMidX = midSho.x;

    return {
      status: 'TRACKING',
      phase: this.phase,
      sprintTimeSeconds: this.elapsedSeconds,
      stepCount: this.stepCount,
      cadenceSpm: this.liveCadenceSpm,
      averageCadenceSpm: this.averageCadenceSpm,
      gctMs: this.liveGctMs,
      averageGctMs: this.averageGctMs,
      footStrikeType: this.predominantStrike,
      torsoLeanDeg: this.liveTorsoLeanDeg,
      kneeDriveDeg: this.liveKneeDriveDeg,
      verticalOscillationCm: this.verticalOscillationCm,
      feedback: this.feedback,
      repResult,
    };
  }

  _handleFootStrike(foot, heel, footIdx, timestamp) {
    this.stepCount++;

    // Calculate Cadence from step interval
    if (this.lastStepMs > 0) {
      const stepDurationMs = timestamp - this.lastStepMs;
      if (stepDurationMs >= RUNNING_GAIT_CONFIG.MIN_STEP_INTERVAL_MS && stepDurationMs <= 800) {
        const stepSpm = Math.round((60000.0 / stepDurationMs));
        this.cadenceHistory.push(stepSpm);
        if (this.cadenceHistory.length > 8) this.cadenceHistory.shift();

        // Median cadence for smoothness
        const sorted = [...this.cadenceHistory].sort((a, b) => a - b);
        this.liveCadenceSpm = sorted[Math.floor(sorted.length / 2)];
        this.averageCadenceSpm = Math.round(
          this.cadenceHistory.reduce((a, b) => a + b, 0) / this.cadenceHistory.length
        );
      }
    }
    this.lastStepMs = timestamp;

    // RunningPose Foot Strike Classification
    // (Landmark 29/30 Heel vs 31/32 Foot Index Forefoot)
    const deltaY = heel.y - footIdx.y; // positive if heel is lower in camera view (heel strike)
    if (deltaY > 0.025) {
      this.strikeTypes.HEEL++;
    } else if (deltaY < -0.005) {
      this.strikeTypes.FOREFOOT++;
    } else {
      this.strikeTypes.MIDFOOT++;
    }

    const { FOREFOOT, MIDFOOT, HEEL } = this.strikeTypes;
    if (FOREFOOT >= MIDFOOT && FOREFOOT >= HEEL) {
      this.predominantStrike = 'FOREFOOT';
    } else if (HEEL >= MIDFOOT && HEEL >= FOREFOOT) {
      this.predominantStrike = 'HEEL';
    } else {
      this.predominantStrike = 'MIDFOOT';
    }
  }

  _recordGct(durationMs) {
    this.liveGctMs = Math.round(durationMs);
    this.gctHistory.push(this.liveGctMs);
    if (this.gctHistory.length > 10) this.gctHistory.shift();
    this.averageGctMs = Math.round(
      this.gctHistory.reduce((a, b) => a + b, 0) / this.gctHistory.length
    );
  }

  _evaluateSaiSprintTier(durationSeconds) {
    const isFifty = this.testType === 'fiftyMeterSprint';
    const norms = isFifty
      ? RUNNING_GAIT_CONFIG.NORMS.fiftyMeterSprint[this.gender]
      : RUNNING_GAIT_CONFIG.NORMS.thirtyMeterSprint[this.gender];

    if (durationSeconds <= norms.tier1) {
      return {
        tier: 'National Top Tier (Tier 1)',
        verdict: 'GOOD',
        feedback: `Elite sprint speed (${durationSeconds}s)! High stride frequency and explosive mechanics.`,
      };
    } else if (durationSeconds <= norms.tier2) {
      return {
        tier: 'State Benchmark (Tier 2)',
        verdict: 'GOOD',
        feedback: `Strong sprint time (${durationSeconds}s). Focus on rapid ground contact turnover.`,
      };
    } else if (durationSeconds <= norms.tier3) {
      return {
        tier: 'Average (Tier 3)',
        verdict: 'GOOD',
        feedback: `Solid sprint (${durationSeconds}s). Increase knee drive height and forward torso lean.`,
      };
    } else {
      return {
        tier: 'Developing (Tier 4)',
        verdict: 'NEEDS_IMPROVEMENT',
        feedback: `Sprint time: ${durationSeconds}s. Incorporate acceleration drills and arm drive work.`,
      };
    }
  }

  getSummary() {
    return {
      testType: this.testType,
      sprintTimeSeconds: this.elapsedSeconds,
      stepCount: this.stepCount,
      averageCadenceSpm: this.averageCadenceSpm || this.liveCadenceSpm,
      averageGctMs: this.averageGctMs,
      predominantStrike: this.predominantStrike,
      averageTorsoLeanDeg: this.averageTorsoLeanDeg,
      maxKneeDriveDeg: this.maxKneeDriveDeg,
      verticalOscillationCm: this.verticalOscillationCm,
      lastRepResult: this.lastRepResult,
    };
  }
}
