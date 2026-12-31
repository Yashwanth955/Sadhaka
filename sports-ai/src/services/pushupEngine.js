/**
 * Pure Rule-Based Push-Up Assessment Engine & State Machine
 *
 * Implements deterministic finite-state-machine with hysteresis for counting
 * and judging push-up repetitions using MediaPipe Pose 33-landmark input.
 *
 * Eliminates false positives from:
 * 1. Standing/sitting arm movements (horizontal prone plank posture verification).
 * 2. Occluded far-side arm landmark collapse (visibility-based profile selection).
 * 3. Setup movements while getting onto the floor (WAIT_START lockout hold).
 * 4. High-frequency camera jitter or twitch (minimum duration and frame filters).
 *
 * Zero React / Native dependencies — runnable in frame processor via runOnJS,
 * background workers, unit tests, and Node.js.
 */

import { extractPushupFeatures } from '../assessment/featureExtractor.js';
import { evaluatePushupFeedback } from './pushupFeedback.js';
import { detectBodyOrientation, scalePointForAspect } from '../assessment/geometry.js';

// ═════════════════════════════════════════════════════════════════════════
// 1. CONFIGURATION & THRESHOLDS
// ═════════════════════════════════════════════════════════════════════════

export const PUSHUP_CONFIG = {
  // Angle thresholds (degrees)
  LOCKOUT_ANGLE: 138.0,         // High plank lockout elbow angle threshold (>= 138° is locked out)
  DESCENT_TRIGGER: 132.0,       // Descent triggers when elbow falls below 132° (6° hysteresis)
  TURN_ANGLE: 125.0,            // Depth required to register bottom turn [125°]
  DEPTH_FULL: 95.0,             // Full chest depth (<= 95°, upper arm parallel to floor)
  DEPTH_GOOD: 112.0,            // Good pushup depth threshold (95°-112°)
  DEPTH_MODERATE: 125.0,        // Moderate pushup depth (112°-125° accepted as correct)
  DEPTH_SHALLOW_CUTOFF: 125.0,  // Pushup reaching <= 125° is accepted as correct
  MIN_REP_ROM_DEG: 18.0,        // Ignore tiny wobbles/setup dips (< 18° ROM and > 125°)

  // Posture & Plank thresholds
  MAX_BODY_SLOPE: 65.0,         // Max allowable angle of Shoulder-to-Hip line with the horizontal ground
  MIN_SPINE_ANGLE: 145.0,       // Minimum allowable collinearity (prevents sag/pike passing as good)
  MAX_SPINE_ANGLE: 195.0,       // Maximum allowable collinearity (for 3D/signed callers)
  HIP_SAG_THRESHOLD: 0.11,      // Hip drop below shoulder-leg line (normalized Y downward)
  HIP_PIKE_THRESHOLD: -0.11,    // Hip rise above shoulder-leg line (normalized Y upward)

  // Timing thresholds (milliseconds)
  WAIT_PLANK_MS: 300,           // Stabilization hold before arming
  MIN_REP_MS: 300,              // Minimum rep duration (ms)
  MAX_REP_MS: 9000,             // Abort rep if single rep takes > 9000ms
  LOCKOUT_CONFIRM_FRAMES: 1,    // Confirm lockout immediately once hysteresis + MIN_REP_MS pass

  // Filter & Keypoint settings
  EMA_ALPHA: 0.50,              // Elbow angle Exponential Moving Average alpha (faster responsiveness)
  MIN_VISIBILITY: 0.15,         // Landmark detection confidence threshold
  REQUIRE_PROFILE_VIEW: true,   // Prevent front/back arm movements being counted
  MIN_PROFILE_CONFIDENCE: 0.30,
  MAX_PROFILE_LOST_FRAMES: 12,  // Tolerate brief pose-estimation jitter during a rep
};

// MediaPipe 33-Keypoint Index Map
export const MP_LANDMARKS = {
  NOSE: 0,
  LEFT_SHOULDER: 11,
  RIGHT_SHOULDER: 12,
  LEFT_ELBOW: 13,
  RIGHT_ELBOW: 14,
  LEFT_WRIST: 15,
  RIGHT_WRIST: 16,
  LEFT_HIP: 23,
  RIGHT_HIP: 24,
  LEFT_KNEE: 25,
  RIGHT_KNEE: 26,
  LEFT_ANKLE: 27,
  RIGHT_ANKLE: 28,
};

// ═════════════════════════════════════════════════════════════════════════
// 2. KINEMATIC GEOMETRY HELPERS
// ═════════════════════════════════════════════════════════════════════════

/**
 * Calculates scale-invariant angle at vertex B formed by line segments BA and BC.
 *
 * @param {{x: number, y: number, z?: number}} a Endpoint A
 * @param {{x: number, y: number, z?: number}} b Vertex B
 * @param {{x: number, y: number, z?: number}} c Endpoint C
 * @returns {number} Angle in degrees [0, 180]
 */
export function calculateJointAngle(a, b, c) {
  if (!a || !b || !c) return 180.0;
  if (typeof a.x !== 'number' || typeof b.x !== 'number' || typeof c.x !== 'number') return 180.0;

  const bax = a.x - b.x;
  const bay = a.y - b.y;

  const bcx = c.x - b.x;
  const bcy = c.y - b.y;

  const dot = bax * bcx + bay * bcy;
  const normA = Math.sqrt(bax * bax + bay * bay);
  const normC = Math.sqrt(bcx * bcx + bcy * bcy);
  const normProduct = normA * normC;

  if (normProduct < 1e-8) return 180.0;

  const cosTheta = Math.max(-1.0, Math.min(1.0, dot / normProduct));
  return (Math.acos(cosTheta) * 180.0) / Math.PI;
}

function getValidLegPoint(ankle, knee, fallback) {
  const getVis = (lm) => (typeof lm?.visibility === 'number' ? lm.visibility : 1.0);
  const inBounds = (lm) =>
    lm &&
    typeof lm.x === 'number' &&
    typeof lm.y === 'number' &&
    lm.x >= 0.02 &&
    lm.x <= 0.98 &&
    lm.y >= 0.02 &&
    lm.y <= 0.98;

  if (inBounds(ankle) && getVis(ankle) > 0.35) return ankle;
  if (inBounds(knee) && getVis(knee) > 0.25) return knee;
  return fallback;
}

/**
 * Evaluates whether the body is in a horizontal prone plank position vs standing or sitting upright.
 *
 * In 2D camera coordinates (Y increases downwards from 0 to 1):
 * - Standing person: Torso is vertical (dy is large, dx is small), slope with horizontal is 75°-90°.
 * - Prone plank person: Torso is horizontal (dx is large, dy is small), slope with horizontal is <= 45°.
 *
 * @param {Array<{x: number, y: number, visibility?: number}>} landmarks
 * @param {{width?: number, height?: number} | null} [frameDims]
 * @returns {{ isPlank: boolean, isStanding: boolean, torsoSlopeDeg: number, verticalSpan: number, horizontalSpan: number, dyDeviation: number, isModified: boolean }}
 */
export function evaluatePlankPosture(landmarks, frameDims = null) {
  if (!landmarks || landmarks.length < 27) {
    return { isPlank: false, isStanding: true, torsoSlopeDeg: 90.0, verticalSpan: 1.0, horizontalSpan: 0.0, dyDeviation: 0.0, isModified: false };
  }

  const lSho = landmarks[MP_LANDMARKS.LEFT_SHOULDER];
  const rSho = landmarks[MP_LANDMARKS.RIGHT_SHOULDER];
  const lHip = landmarks[MP_LANDMARKS.LEFT_HIP];
  const rHip = landmarks[MP_LANDMARKS.RIGHT_HIP];
  const lAnk = landmarks[MP_LANDMARKS.LEFT_ANKLE];
  const rAnk = landmarks[MP_LANDMARKS.RIGHT_ANKLE];
  const lKne = landmarks[MP_LANDMARKS.LEFT_KNEE];
  const rKne = landmarks[MP_LANDMARKS.RIGHT_KNEE];

  const midSho = {
    x: ((lSho?.x ?? 0.5) + (rSho?.x ?? 0.5)) / 2.0,
    y: ((lSho?.y ?? 0.3) + (rSho?.y ?? 0.3)) / 2.0,
  };
  const midHip = {
    x: ((lHip?.x ?? 0.5) + (rHip?.x ?? 0.5)) / 2.0,
    y: ((lHip?.y ?? 0.6) + (rHip?.y ?? 0.6)) / 2.0,
  };

  // Aspect-corrected torso slope so portrait 9:16 video does not exaggerate vertical tilt
  const sSho = scalePointForAspect(midSho, frameDims);
  const sHip = scalePointForAspect(midHip, frameDims);
  const dxTorso = Math.abs(sHip.x - sSho.x);
  const dyTorso = Math.abs(sHip.y - sSho.y);
  const torsoSlopeDeg = (Math.atan2(dyTorso, Math.max(1e-4, dxTorso)) * 180.0) / Math.PI;

  // Validate left & right ankles individually to avoid averaging an off-screen ankle
  const rLeg = getValidLegPoint(rAnk, rKne, midHip);
  const lLeg = getValidLegPoint(lAnk, lKne, midHip);
  const midLeg = {
    x: (rLeg.x + lLeg.x) / 2.0,
    y: (rLeg.y + lLeg.y) / 2.0,
  };
  const midKne = {
    x: ((lKne?.x ?? midHip.x) + (rKne?.x ?? midHip.x)) / 2.0,
    y: ((lKne?.y ?? midHip.y + 0.1) + (rKne?.y ?? midHip.y + 0.1)) / 2.0,
  };

  const verticalSpan = midLeg.y - midSho.y;
  const horizontalSpan = Math.abs(midLeg.x - midSho.x);
  const rawDyTorso = Math.abs(midHip.y - midSho.y);

  // Signed vertical hip deviation from the shoulder-leg line (+ = sagging down, - = piked up)
  const dxSpan = midLeg.x - midSho.x;
  let dyDeviation = 0.0;
  if (Math.abs(dxSpan) > 0.10) {
    const t = Math.max(0.1, Math.min(0.9, (midHip.x - midSho.x) / dxSpan));
    const lineY = midSho.y + t * (midLeg.y - midSho.y);
    dyDeviation = midHip.y - lineY;
  }

  // Unmistakably standing upright:
  // Steep torso (> 60°), descending hip/leg chain, narrow horizontal spread
  const isStanding =
    torsoSlopeDeg > 60.0 &&
    verticalSpan > 0.35 &&
    horizontalSpan < 0.25 &&
    midHip.y > midSho.y + 0.10 &&
    (midLeg.y > midHip.y + 0.12 || midKne.y > midHip.y + 0.08);

  // Prone on floor / plank posture:
  // Accepts side-profile, diagonal (~45°), and low-angle front planks without
  // accepting standing-far-away or upright sitting poses.
  const isFrontPlank =
    rawDyTorso < 0.25 &&
    torsoSlopeDeg <= 55.0 &&
    (horizontalSpan > 0.08 || Math.abs(verticalSpan) < 0.30);
  const isSidePlank =
    torsoSlopeDeg <= 58.0 ||
    (horizontalSpan > 0.15 && horizontalSpan >= Math.abs(verticalSpan) * 0.45);

  const isPlank = !isStanding && (isSidePlank || isFrontPlank);

  // Check if modified push-up (knees bent on floor)
  const kneeDist = Math.abs(midKne.x - midSho.x);
  const isModified = isPlank && kneeDist > 0.20 && (midKne.y > midLeg.y - 0.05);

  return {
    isPlank,
    isStanding,
    torsoSlopeDeg,
    verticalSpan,
    horizontalSpan,
    dyDeviation,
    isModified,
  };
}

/**
 * Exponential Moving Average (EMA) Angle Smoother.
 */
class AngleSmoother {
  constructor(alpha = PUSHUP_CONFIG.EMA_ALPHA) {
    this.alpha = alpha;
    this.value = null;
  }

  update(rawAngle) {
    if (typeof rawAngle !== 'number' || isNaN(rawAngle)) {
      return this.value ?? 180.0;
    }
    if (this.value === null) {
      this.value = rawAngle;
    } else {
      this.value = this.alpha * rawAngle + (1 - this.alpha) * this.value;
    }
    return this.value;
  }

  reset(initialValue = null) {
    this.value = initialValue;
  }
}

// ═════════════════════════════════════════════════════════════════════════
// 3. PUSH-UP ASSESSMENT ENGINE CLASS
// ═════════════════════════════════════════════════════════════════════════

export class PushupEngine {
  constructor(configOverrides = {}) {
    this.config = { ...PUSHUP_CONFIG, ...configOverrides };
    this.smoother = new AngleSmoother(this.config.EMA_ALPHA);
    this.reset();
  }

  /**
   * Resets all internal states, rep counters, and buffers.
   */
  reset() {
    this.phase = 'WAIT_START';
    this.totalReps = 0;
    this.correctReps = 0;
    this.incorrectReps = 0;

    // Running repetition metrics
    this.minAngleThisRep = 180.0;
    this.repStartAngle = 180.0;
    this.lockoutPeakAngle = 138.0;
    this.descentMotionStartMs = null;
    this.minSpineAngleThisRep = 180.0;
    this.maxSpineAngleThisRep = 180.0;
    this.hasHipSagThisRep = false;
    this.hasHipPikeThisRep = false;
    this.repFrameCount = 0;
    this.repStartTimeMs = null;
    this.reachedBottom = false;
    this.lockoutConfirmFrames = 0;
    this.repFeatureBuffer = [];

    // Plank stabilization timer
    this.plankHoldStartMs = null;
    this.plankFramesSeen = 0;
    this.prevElbowAngle = null;
    this.isPlankArmed = false;

    // Active side profile
    this.activeSide = 'right';

    // Frame debounce for non-plank transitions
    this.nonPlankFrames = 0;
    this.profileLostFrames = 0;

    // Form tracking
    this.liveIssues = [];
    this.repHistory = [];

    this.smoother.reset(null);
  }

  /**
   * Extracts joints with highest confidence to eliminate occluded arm noise.
   * Uses aspect-corrected coordinates when frameDims are provided.
   */
  _extractBestSideJoints(landmarks, frameDims = null) {
    const sc = (lm) => scalePointForAspect(lm, frameDims);
    const rSho = landmarks[MP_LANDMARKS.RIGHT_SHOULDER];
    const rElb = landmarks[MP_LANDMARKS.RIGHT_ELBOW];
    const rWri = landmarks[MP_LANDMARKS.RIGHT_WRIST];
    const rHip = landmarks[MP_LANDMARKS.RIGHT_HIP];
    const rAnk = landmarks[MP_LANDMARKS.RIGHT_ANKLE];
    const rKne = landmarks[MP_LANDMARKS.RIGHT_KNEE];

    const lSho = landmarks[MP_LANDMARKS.LEFT_SHOULDER];
    const lElb = landmarks[MP_LANDMARKS.LEFT_ELBOW];
    const lWri = landmarks[MP_LANDMARKS.LEFT_WRIST];
    const lHip = landmarks[MP_LANDMARKS.LEFT_HIP];
    const lAnk = landmarks[MP_LANDMARKS.LEFT_ANKLE];
    const lKne = landmarks[MP_LANDMARKS.LEFT_KNEE];

    const getVis = (lm) => (typeof lm?.visibility === 'number' ? lm.visibility : 1.0);

    const rArmVis = (getVis(rSho) + getVis(rElb) + getVis(rWri)) / 3.0;
    const lArmVis = (getVis(lSho) + getVis(lElb) + getVis(lWri)) / 3.0;

    const rElbowAngle = calculateJointAngle(sc(rSho), sc(rElb), sc(rWri));
    const lElbowAngle = calculateJointAngle(sc(lSho), sc(lElb), sc(lWri));

    // Spine collinearity (Shoulder-Hip-Ankle or Shoulder-Hip-Knee), validated per side
    const rLeg = getValidLegPoint(rAnk, rKne, rHip);
    const lLeg = getValidLegPoint(lAnk, lKne, lHip);
    const rSpine = calculateJointAngle(sc(rSho), sc(rHip), sc(rLeg));
    const lSpine = calculateJointAngle(sc(lSho), sc(lHip), sc(lLeg));

    let chosenSide = 'right';
    let chosenElbow = rElbowAngle;
    let chosenSpine = rSpine;

    if (lArmVis > rArmVis + 0.15) {
      chosenSide = 'left';
      chosenElbow = lElbowAngle;
      chosenSpine = lSpine;
    } else if (rArmVis > lArmVis + 0.15) {
      chosenSide = 'right';
      chosenElbow = rElbowAngle;
      chosenSpine = rSpine;
    } else {
      // Both arms visible
      if (Math.abs(rElbowAngle - lElbowAngle) > 40.0) {
        // Asymmetry / occlusion collapse: pick the higher visibility arm
        if (rArmVis >= lArmVis) {
          chosenSide = 'right';
          chosenElbow = rElbowAngle;
          chosenSpine = rSpine;
        } else {
          chosenSide = 'left';
          chosenElbow = lElbowAngle;
          chosenSpine = lSpine;
        }
      } else {
        // Both arms consistent: take bilateral average
        chosenSide = 'both';
        chosenElbow = (rElbowAngle + lElbowAngle) / 2.0;
        chosenSpine = (rSpine + lSpine) / 2.0;
      }
    }

    return {
      side: chosenSide,
      elbowAngle: chosenElbow,
      spineAngle: chosenSpine,
      rElbowAngle,
      lElbowAngle,
      hasMinVisibility: Math.max(rArmVis, lArmVis) >= this.config.MIN_VISIBILITY,
    };
  }

  /**
   * Resets in-progress repetition telemetry without changing counters.
   */
  _resetRepState() {
    this.minAngleThisRep = 180.0;
    this.repStartAngle = 180.0;
    this.minSpineAngleThisRep = 180.0;
    this.maxSpineAngleThisRep = 180.0;
    this.hasHipSagThisRep = false;
    this.hasHipPikeThisRep = false;
    this.repFrameCount = 0;
    this.repStartTimeMs = null;
    this.reachedBottom = false;
    this.lockoutConfirmFrames = 0;
    this.repFeatureBuffer = [];
  }

  /**
   * Primary frame ingestion method called per camera pose frame.
   *
   * @param {Array<{x: number, y: number, z?: number, visibility?: number}>} landmarks 33 MediaPipe pose landmarks
   * @param {number} timestampMs Monotonic frame timestamp in milliseconds
   * @param {{width?: number, height?: number} | null} [frameDims] Optional camera frame dimensions for portrait aspect correction
   */
  update(landmarks, timestampMs = Date.now(), frameDims = null) {
    // 1. Guard against empty landmarks
    if (!landmarks || landmarks.length < 27) {
      return this._buildFrameOutput(
        'NO_PERSON',
        180.0,
        180.0,
        [],
        null,
        'Position full body inside camera frame.'
      );
    }

    // 2. Posture verification first so clearly horizontal prone athletes
    //    at a slightly oblique camera angle are still tracked accurately.
    const posture = evaluatePlankPosture(landmarks, frameDims);
    const orientation = detectBodyOrientation(landmarks, frameDims);
    const profileValid =
      orientation.isSidewise &&
      orientation.confidence >= this.config.MIN_PROFILE_CONFIDENCE;
    const isActiveRep =
      this.phase === 'DESCENDING' ||
      this.phase === 'BOTTOM' ||
      this.phase === 'ASCENDING';

    if (this.config.REQUIRE_PROFILE_VIEW && !profileValid) {
      this.profileLostFrames++;

      // Keep active rep alive through brief orientation jitter, never letting
      // sustained standing/frontal arm movements count as push-ups.
      if (isActiveRep && this.profileLostFrames <= this.config.MAX_PROFILE_LOST_FRAMES) {
        this.liveIssues = ['Keep a clear side profile'];
      } else {
        this.isPlankArmed = false;
        this.plankHoldStartMs = null;
        this.phase = 'WAIT_START';
        this._resetRepState();
        return this._buildFrameOutput(
          'NOT_IN_PLANK',
          this.smoother.value ?? 180.0,
          180.0,
          ['Side profile required'],
          null,
          'Turn sideways to the camera so one shoulder, elbow, hip, knee, and ankle are clearly visible.'
        );
      }
    } else {
      this.profileLostFrames = 0;
    }

    if (!posture.isPlank) {
      if (isActiveRep) {
        this.nonPlankFrames++;
        // If mid-rep, allow up to 15 consecutive glitch frames (~500ms) before aborting
        if (this.nonPlankFrames < 15) {
          // Allow transient glitch during rep
        } else {
          this.isPlankArmed = false;
          this.plankHoldStartMs = null;
          this.phase = 'WAIT_START';
          this._resetRepState();
          const cue = posture.isStanding
            ? 'Assume horizontal plank position on the floor to begin.'
            : 'Align body in a straight horizontal plank on the floor.';

          return this._buildFrameOutput(
            'NOT_IN_PLANK',
            this.smoother.value ?? 180.0,
            180.0,
            ['Not in horizontal plank'],
            null,
            cue
          );
        }
      } else {
        this.isPlankArmed = false;
        this.plankHoldStartMs = null;
        this.phase = 'WAIT_START';
        this._resetRepState();
        const cue = posture.isStanding
          ? 'Assume horizontal plank position on the floor to begin.'
          : 'Align body in a straight horizontal plank on the floor.';

        return this._buildFrameOutput(
          'NOT_IN_PLANK',
          this.smoother.value ?? 180.0,
          180.0,
          ['Not in horizontal plank'],
          null,
          cue
        );
      }
    } else {
      this.nonPlankFrames = 0;
    }

    // 3. Extract best profile joints (aspect-corrected) and filter occluded jitter
    const sideData = this._extractBestSideJoints(landmarks, frameDims);
    this.activeSide = sideData.side;

    if (!sideData.hasMinVisibility) {
      return this._buildFrameOutput(
        'NO_PERSON',
        this.smoother.value ?? 180.0,
        180.0,
        [],
        null,
        'Arms occluded — adjust camera angle.'
      );
    }

    const rawElbowAngle = sideData.elbowAngle;
    const smoothedElbowAngle = this.smoother.update(rawElbowAngle);
    const spineAngle = sideData.spineAngle;

    // In 2D camera space, joint angle is always <= 180°. Use signed vertical hip
    // deviation from the shoulder-leg line to distinguish SAG (+dy) vs PIKE (-dy).
    const isHipSag =
      posture.dyDeviation > this.config.HIP_SAG_THRESHOLD ||
      (spineAngle < this.config.MIN_SPINE_ANGLE && posture.dyDeviation >= 0);
    const isHipPike =
      posture.dyDeviation < this.config.HIP_PIKE_THRESHOLD ||
      (spineAngle < this.config.MIN_SPINE_ANGLE && posture.dyDeviation < -0.02);

    // Live form issues detected on the current frame
    const liveIssues = [];
    if (isHipPike) {
      liveIssues.push('Hips piked — keep flat plank');
    } else if (isHipSag) {
      liveIssues.push('Core sagging — tighten abs');
    }

    // Abort stalled reps (> MAX_REP_MS) so state machine never freezes mid-rep
    if (
      isActiveRep &&
      this.repStartTimeMs !== null &&
      timestampMs - this.repStartTimeMs > this.config.MAX_REP_MS
    ) {
      this.phase = 'WAIT_START';
      this._resetRepState();
      return this._buildFrameOutput(
        'TRACKING',
        smoothedElbowAngle,
        rawElbowAngle,
        liveIssues,
        null,
        'Rep timed out — reset to high plank lockout.'
      );
    }

    let repResult = null;
    let feedback = '';

    // ═══════════════════════════════════════════════════════════════════════
    // FINITE STATE MACHINE (Hysteresis & Timing)
    // ═══════════════════════════════════════════════════════════════════════
    switch (this.phase) {
      // -------------------------------------------------------------------
      // PHASE 0: WAIT_START (Plank Lockout Hold Verification)
      // -------------------------------------------------------------------
      case 'WAIT_START': {
        const isLockout = smoothedElbowAngle >= this.config.LOCKOUT_ANGLE || rawElbowAngle >= this.config.LOCKOUT_ANGLE;
        const isSpineSolid = !isHipSag && !isHipPike;
        const isActivelyDescending =
          this.plankFramesSeen >= 1 &&
          this.prevElbowAngle !== null &&
          rawElbowAngle < this.prevElbowAngle;

        this.plankFramesSeen++;
        this.prevElbowAngle = rawElbowAngle;

        if (isLockout) {
          this.lockoutPeakAngle = Math.max(this.lockoutPeakAngle, smoothedElbowAngle, rawElbowAngle);
        }

        // Auto-start descent only when already in floor plank and actively lowering
        if (smoothedElbowAngle < this.config.DESCENT_TRIGGER && isActivelyDescending && posture.isPlank && !posture.isStanding) {
          const startPeak = Math.max(this.lockoutPeakAngle, rawElbowAngle, smoothedElbowAngle);
          this.phase = 'DESCENDING';
          this.isPlankArmed = true;
          this.plankHoldStartMs = null;
          this._resetRepState();
          this.repStartTimeMs = timestampMs;
          this.repStartAngle = startPeak;
          this.repFrameCount = 1;
          this.minAngleThisRep = smoothedElbowAngle;
          this.minSpineAngleThisRep = spineAngle;
          this.maxSpineAngleThisRep = spineAngle;
          this.hasHipSagThisRep = isHipSag;
          this.hasHipPikeThisRep = isHipPike;
          this.repFeatureBuffer = [extractPushupFeatures(landmarks, this.minAngleThisRep)];
          feedback = 'Lowering chest towards the floor.';
          break;
        }

        if (isLockout && isSpineSolid) {
          if (this.plankHoldStartMs === null) {
            this.plankHoldStartMs = timestampMs;
          }
          const holdMs = timestampMs - this.plankHoldStartMs;
          if (holdMs >= this.config.WAIT_PLANK_MS) {
            this.phase = 'READY';
            this.isPlankArmed = true;
            this.plankHoldStartMs = null;
            feedback = 'Ready! Lower chest towards the floor.';
          } else {
            feedback = 'Hold high plank lockout...';
          }
        } else {
          this.plankHoldStartMs = null;
          if (!isLockout) {
            feedback = 'Lock out arms straight in high plank to begin.';
          } else {
            feedback = 'Straighten body line — avoid sagging or piking.';
          }
        }
        break;
      }

      // -------------------------------------------------------------------
      // PHASE 1: READY (High Plank Lockout — Armed for Rep)
      // -------------------------------------------------------------------
      case 'READY': {
        const priorPeak = Math.max(this.lockoutPeakAngle, this.config.LOCKOUT_ANGLE);
        const priorDescentMs = this.descentMotionStartMs;
        this._resetRepState();

        if (smoothedElbowAngle < this.config.DESCENT_TRIGGER) {
          // Descent initiated!
          this.phase = 'DESCENDING';
          this.repStartTimeMs = priorDescentMs ?? timestampMs;
          this.repStartAngle = priorPeak;
          this.lockoutPeakAngle = this.config.LOCKOUT_ANGLE;
          this.descentMotionStartMs = null;
          this.repFrameCount = 1;
          this.minAngleThisRep = smoothedElbowAngle;
          this.minSpineAngleThisRep = spineAngle;
          this.maxSpineAngleThisRep = spineAngle;
          this.hasHipSagThisRep = isHipSag;
          this.hasHipPikeThisRep = isHipPike;
          this.repFeatureBuffer = [extractPushupFeatures(landmarks, this.minAngleThisRep)];
          feedback = 'Lowering chest towards the floor.';
        } else {
          if (smoothedElbowAngle >= priorPeak - 4.0) {
            this.lockoutPeakAngle = Math.max(priorPeak, smoothedElbowAngle, rawElbowAngle);
            this.descentMotionStartMs = null;
          } else if (priorDescentMs === null) {
            this.lockoutPeakAngle = priorPeak;
            this.descentMotionStartMs = timestampMs;
          } else {
            this.lockoutPeakAngle = priorPeak;
            this.descentMotionStartMs = priorDescentMs;
          }
          feedback = 'Ready! Lower chest to begin rep.';
        }
        break;
      }

      // -------------------------------------------------------------------
      // PHASE 2: DESCENDING (Chest Travel Towards Floor)
      // -------------------------------------------------------------------
      case 'DESCENDING': {
        this.repFrameCount++;
        this.minAngleThisRep = Math.min(this.minAngleThisRep, smoothedElbowAngle);
        this.minSpineAngleThisRep = Math.min(this.minSpineAngleThisRep, spineAngle);
        this.maxSpineAngleThisRep = Math.max(this.maxSpineAngleThisRep, spineAngle);
        if (isHipSag) this.hasHipSagThisRep = true;
        if (isHipPike) this.hasHipPikeThisRep = true;
        this.repFeatureBuffer.push(extractPushupFeatures(landmarks, this.minAngleThisRep));

        if (smoothedElbowAngle <= this.config.DEPTH_FULL) {
          // Target chest depth reached!
          this.phase = 'BOTTOM';
          this.reachedBottom = true;
          feedback = 'Target depth reached! Push floor away.';
        } else if (
          smoothedElbowAngle >= this.config.DESCENT_TRIGGER &&
          this.minAngleThisRep > this.config.DEPTH_SHALLOW_CUTOFF &&
          this.repFrameCount >= 5
        ) {
          const romDeg = this.repStartAngle - this.minAngleThisRep;
          if (romDeg < this.config.MIN_REP_ROM_DEG) {
            // Tiny arm wobble / setup shift — ignore without counting a false rep!
            this._resetRepState();
            this.phase = 'READY';
            feedback = 'Lower chest fully to start a push-up.';
          } else {
            // Shallow attempt returning upward — require confirmed lockout to finish rep
            this.phase = 'ASCENDING';
            this.lockoutConfirmFrames = 0;
            feedback = 'Push back to full lockout to complete the rep.';
          }
        } else if (
          (smoothedElbowAngle >= this.config.TURN_ANGLE || smoothedElbowAngle > this.minAngleThisRep + 5.0) &&
          this.minAngleThisRep <= this.config.TURN_ANGLE &&
          this.repFrameCount >= 3
        ) {
          // Ascending after achieving valid depth
          this.phase = 'ASCENDING';
          this.lockoutConfirmFrames = 0;
          feedback = 'Pushing back up. Maintain straight plank.';
        } else {
          feedback = 'Lower chest closer to floor...';
        }
        break;
      }

      // -------------------------------------------------------------------
      // PHASE 3: BOTTOM (Depth Achieved)
      // -------------------------------------------------------------------
      case 'BOTTOM': {
        this.repFrameCount++;
        this.minAngleThisRep = Math.min(this.minAngleThisRep, smoothedElbowAngle);
        this.minSpineAngleThisRep = Math.min(this.minSpineAngleThisRep, spineAngle);
        this.maxSpineAngleThisRep = Math.max(this.maxSpineAngleThisRep, spineAngle);
        if (isHipSag) this.hasHipSagThisRep = true;
        if (isHipPike) this.hasHipPikeThisRep = true;
        this.repFeatureBuffer.push(extractPushupFeatures(landmarks, this.minAngleThisRep));

        if (smoothedElbowAngle >= this.config.TURN_ANGLE || smoothedElbowAngle > this.minAngleThisRep + 5.0) {
          this.phase = 'ASCENDING';
          this.lockoutConfirmFrames = 0;
          feedback = 'Driving up! Keep hips aligned with shoulders.';
        } else {
          feedback = 'Good depth! Now push up strongly.';
        }
        break;
      }

      // -------------------------------------------------------------------
      // PHASE 4: ASCENDING (Pushing Back Up to Lockout)
      // -------------------------------------------------------------------
      case 'ASCENDING': {
        this.repFrameCount++;
        this.minAngleThisRep = Math.min(this.minAngleThisRep, smoothedElbowAngle);
        this.minSpineAngleThisRep = Math.min(this.minSpineAngleThisRep, spineAngle);
        this.maxSpineAngleThisRep = Math.max(this.maxSpineAngleThisRep, spineAngle);
        if (isHipSag) this.hasHipSagThisRep = true;
        if (isHipPike) this.hasHipPikeThisRep = true;
        this.repFeatureBuffer.push(extractPushupFeatures(landmarks, this.minAngleThisRep));

        const isLockoutReached =
          smoothedElbowAngle >= this.config.LOCKOUT_ANGLE ||
          rawElbowAngle >= this.config.LOCKOUT_ANGLE;

        if (isLockoutReached) {
          this.lockoutConfirmFrames++;
        } else {
          this.lockoutConfirmFrames = 0;
        }

        if (this.lockoutConfirmFrames >= this.config.LOCKOUT_CONFIRM_FRAMES) {
          // Rep Cycle Complete!
          const durationMs = this.repStartTimeMs ? timestampMs - this.repStartTimeMs : 600;
          const romDeg = this.repStartAngle - this.minAngleThisRep;

          // Reject extreme noise flicker (< MIN_REP_MS, < 3 frames, or tiny wobble)
          if (
            durationMs < this.config.MIN_REP_MS ||
            this.repFrameCount < 3 ||
            (this.minAngleThisRep > this.config.DEPTH_SHALLOW_CUTOFF && romDeg < this.config.MIN_REP_ROM_DEG)
          ) {
            this._resetRepState();
            this.phase = 'READY';
            feedback = 'Repeat with steady control.';
            break;
          }

          const evaluation = evaluatePushupFeedback(this.repFeatureBuffer, {
            minSpineAngle: this.minSpineAngleThisRep,
            maxSpineAngle: this.maxSpineAngleThisRep,
            hasHipSag: this.hasHipSagThisRep,
            hasHipPike: this.hasHipPikeThisRep,
            activeSide: this.activeSide,
            minElbowAngle: this.minAngleThisRep,
          });
          const isCorrect = evaluation.correct;
          const tier = evaluation.tier;
          const issues = evaluation.issues;
          this.totalReps++;
          if (isCorrect) {
            this.correctReps++;
            feedback = `Rep ${this.totalReps} CORRECT! ${tier} chest depth.`;
          } else {
            this.incorrectReps++;
            feedback = issues[0] || 'Rep incomplete — check form.';
          }

          repResult = this._createRepResult(isCorrect, tier, timestampMs, issues, evaluation);
          this._resetRepState();
          this.phase = 'READY';
        } else {
          feedback = 'Ascending to full lockout...';
        }
        break;
      }
    }

    return this._buildFrameOutput(
      'TRACKING',
      smoothedElbowAngle,
      rawElbowAngle,
      liveIssues,
      repResult,
      feedback
    );
  }

  /**
   * Constructs the structured rep result object.
   */
  _createRepResult(correct, tier, timestamp, issues, evaluation = null) {
    const finalEvaluation = evaluation || evaluatePushupFeedback(this.repFeatureBuffer, {
      minSpineAngle: this.minSpineAngleThisRep,
      maxSpineAngle: this.maxSpineAngleThisRep,
      hasHipSag: this.hasHipSagThisRep,
      hasHipPike: this.hasHipPikeThisRep,
      activeSide: this.activeSide,
      minElbowAngle: this.minAngleThisRep,
    });
    const durationMs = this.repStartTimeMs ? timestamp - this.repStartTimeMs : 800;
    const result = {
      repNumber: this.totalReps,
      valid: finalEvaluation.correct,
      correct: finalEvaluation.correct,
      tier: finalEvaluation.tier,
      minElbowAngle: Math.round(this.minAngleThisRep),
      minSpineAngle: Math.round(this.minSpineAngleThisRep),
      maxSpineAngle: Math.round(this.maxSpineAngleThisRep),
      durationMs,
      issues: finalEvaluation.issues,
      ruleScore: finalEvaluation.ruleScore,
      ruleDetail: finalEvaluation.ruleDetail,
      modelProbabilities: finalEvaluation.model?.probabilities,
      modelConfidence: finalEvaluation.model?.confidence,
      rescoreReason: finalEvaluation.rescoreReason,
      coachingCue: finalEvaluation.coachingCue,
      timestamp,
    };
    this.repHistory.push(result);
    return result;
  }

  /**
   * Helper to format consistent output telemetry per frame.
   */
  _buildFrameOutput(status, smoothedAngle, rawAngle, liveIssues, repResult, feedback) {
    // Progress towards 90° target chest depth:
    // 145° lockout = 0%, 90° depth = 100%
    const depthProgress = Math.min(
      1.0,
      Math.max(0.0, (145.0 - smoothedAngle) / (145.0 - 90.0))
    );

    let depthColor = '#06B6D4'; // cyan
    if (smoothedAngle <= this.config.DEPTH_FULL) {
      depthColor = '#22C55E'; // green
    } else if (smoothedAngle <= this.config.DEPTH_GOOD) {
      depthColor = '#22C55E'; // green
    } else if (smoothedAngle <= this.config.DEPTH_SHALLOW_CUTOFF) {
      depthColor = '#EAB308'; // yellow
    }

    return {
      status,
      phase: this.phase,
      elbowAngle: Math.round(smoothedAngle),
      rawElbowAngle: Math.round(rawAngle),
      minAngleThisRep: Math.round(this.minAngleThisRep),
      totalReps: this.totalReps,
      correctReps: this.correctReps,
      incorrectReps: this.incorrectReps,
      liveIssues,
      repResult,
      depthProgress,
      depthColor,
      feedback,
    };
  }

  getSummary() {
    return {
      totalReps: this.totalReps,
      validReps: this.correctReps,
      invalidReps: this.incorrectReps,
      correctReps: this.correctReps,
      incorrectReps: this.incorrectReps,
      phase: this.phase,
      repHistory: [...this.repHistory],
    };
  }
}
