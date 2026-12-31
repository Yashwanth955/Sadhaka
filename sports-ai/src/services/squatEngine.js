/**
 * Pure Rule-Based Squat Assessment Engine & State Machine
 *
 * Implements deterministic finite-state-machine with hysteresis for counting
 * and judging squat repetitions using MediaPipe Pose 33-landmark input.
 *
 * ═════════════════════════════════════════════════════════════════════════
 * FINAL DEPTH TIER BOUNDARIES (Minimum Knee Angle θ_knee):
 * ═════════════════════════════════════════════════════════════════════════
 *   • θ_knee <= 95.0°                  => 'Full depth'     (CORRECT)
 *   • 95.0° < θ_knee <= 108.0°         => 'Good depth'     (CORRECT - Parallel Femur)
 *   • 108.0° < θ_knee <= TURN_ANGLE    => 'Partial squat'  (INCORRECT - Above Parallel)
 *   • θ_knee > TURN_ANGLE (122.0°)     => 'Incomplete'     (Discarded / Not counted)
 * ═════════════════════════════════════════════════════════════════════════
 *
 * Zero React / Native dependencies — runnable in frame processor via runOnJS,
 * background workers, unit tests, and Node.js.
 */

// ═════════════════════════════════════════════════════════════════════════
// 1. CONFIGURATION & THRESHOLDS
// ═════════════════════════════════════════════════════════════════════════

/**
 * Master Squat Configuration Object
 */
export const SQUAT_CONFIG = {
  // Angle thresholds (degrees)
  START_ANGLE: 158.0,          // Standing lockout knee angle threshold (158° accommodates natural slight flexion)
  DESCENT_DELTA: 10.0,         // Trigger descent when knee falls below (START_ANGLE - DESCENT_DELTA) [148°]
  TURN_ANGLE: 122.0,           // Unified turnaround & incomplete gate: must reach <= 122° to register rep
  DEPTH_FULL: 95.0,            // Elite full depth threshold (femur below parallel)
  DEPTH_GOOD: 108.0,           // Good parallel depth threshold (100°-108° is parallel femur in side view)
  DEPTH_PARTIAL: 122.0,        // Derived directly from TURN_ANGLE (108°-122° is Partial squat)

  // Form check thresholds
  TORSO_MAX: 62.0,             // Maximum allowable torso lean from vertical (degrees)
  TORSO_LEAN_PERSIST_FRAMES: 6,// Consecutive frames > TORSO_MAX required to fail rep
  HEEL_LIFT_MAX_FRAC: 0.25,    // Max allowable heel rise as fraction of shin length (25%)
  HEEL_LIFT_PERSIST_FRAMES: 5, // Consecutive frames required to flag heel lift
  KNEE_OVER_TOE_MAX_FRAC: 0.20,// Knee forward displacement past foot index as fraction of shin
  KNEE_OVER_TOE_PERSIST_FRAMES: 5,
  MIN_PHASE_MS: 180,           // Minimum duration for descent or ascent phase (ms) - tempo check

  // Standing sanity & orientation checks
  MAX_STANDING_LEAN: 45.0,     // If median standing lean during WAIT_START > 45°, flag ORIENTATION_WARNING
  ROTATION: 0,                 // 0, 90, 180, 270 degrees clockwise landmark rotation

  // Hard fails vs coaching tips
  // HARD FAIL (rep becomes INCORRECT): 'depth', 'torso'
  // COACHING TIP (rep stays CORRECT, advice logged to tips): 'heel', 'tempo', 'knee_over_toe'
  hardFailRules: ['depth', 'torso'],

  // Timing thresholds (milliseconds)
  WAIT_START_MS: 500,          // Must hold standing lockout steadily for 500ms before counting begins
  MIN_REP_MS: 500,             // Reject rep if total duration < 500ms (noise / glitch)
  MAX_REP_MS: 8000,            // Abort rep if single rep takes > 8000ms (stall / rest)

  // Filter & Keypoint settings
  EMA_ALPHA: 0.4,              // Knee angle Exponential Moving Average alpha (0 < alpha <= 1)
  MIN_VISIBILITY: 0.5,         // Landmark detection confidence threshold
  USE_WORLD_LANDMARKS: false,  // If true, uses 3D worldLandmarks when available

  // Diagnostics
  debug: false,                // When true, logs JSON rep breakdown and decision path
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
  LEFT_HEEL: 29,
  RIGHT_HEEL: 30,
  LEFT_FOOT_INDEX: 31,
  RIGHT_FOOT_INDEX: 32,
};

// Module-level single-fire warning flags
let warnedMissingDimensionsOnce = false;
let warnedTimestampUnitsOnce = false;

// ═════════════════════════════════════════════════════════════════════════
// 2. KINEMATIC GEOMETRY & ANGLE HELPERS
// ═════════════════════════════════════════════════════════════════════════

/**
 * Calculates median value of an array of numbers.
 *
 * @param {number[]} numbers
 * @returns {number}
 */
export function computeMedian(numbers) {
  if (!numbers || numbers.length === 0) return 0.0;
  const valid = numbers.filter((n) => typeof n === 'number' && !isNaN(n));
  if (valid.length === 0) return 0.0;
  const sorted = [...valid].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 !== 0 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2.0;
}

/**
 * Rotates a 2D normalized landmark coordinate by clockwise rotation degrees.
 *
 * @param {{x: number, y: number, z?: number, visibility?: number}} lm
 * @param {number} rotationDeg 0, 90, 180, or 270
 * @returns {{x: number, y: number, z?: number, visibility?: number}}
 */
export function rotateLandmark(lm, rotationDeg = 0) {
  if (!lm || !rotationDeg) return lm;
  const x = lm.x;
  const y = lm.y;
  switch (rotationDeg) {
    case 90:
      return { ...lm, x: 1.0 - y, y: x };
    case 180:
      return { ...lm, x: 1.0 - x, y: 1.0 - y };
    case 270:
      return { ...lm, x: y, y: 1.0 - x };
    default:
      return lm;
  }
}

/**
 * Calculates scale-invariant angle at vertex B formed by line segments BA and BC.
 * Supports 2D (x, y) or 3D (x, y, z).
 *
 * @param {{x: number, y: number, z?: number}} a Endpoint A
 * @param {{x: number, y: number, z?: number}} b Vertex B
 * @param {{x: number, y: number, z?: number}} c Endpoint C
 * @param {boolean} use3D Whether to include Z coordinate
 * @returns {number} Angle in degrees [0, 180]
 */
export function calculateJointAngle(a, b, c, use3D = false) {
  if (!a || !b || !c) return 180.0;
  if (typeof a.x !== 'number' || typeof b.x !== 'number' || typeof c.x !== 'number') return 180.0;

  const bax = a.x - b.x;
  const bay = a.y - b.y;
  const baz = use3D && typeof a.z === 'number' && typeof b.z === 'number' ? a.z - b.z : 0.0;

  const bcx = c.x - b.x;
  const bcy = c.y - b.y;
  const bcz = use3D && typeof c.z === 'number' && typeof b.z === 'number' ? c.z - b.z : 0.0;

  const dot = bax * bcx + bay * bcy + baz * bcz;
  const normA = Math.sqrt(bax * bax + bay * bay + baz * baz);
  const normC = Math.sqrt(bcx * bcx + bcy * bcy + bcz * bcz);
  const normProduct = normA * normC;

  if (normProduct < 1e-8) return 180.0;

  const cosine = Math.max(-1.0, Math.min(1.0, dot / normProduct));
  return (Math.acos(cosine) * 180.0) / Math.PI;
}

/**
 * Calculates torso forward lean angle relative to the upward vertical vector (0, -1) in image space.
 *
 * In camera pixel space, +Y is downward, so upward vertical is (0, -1).
 * When shoulders are directly above hips, lean = 0°.
 * As torso hinges forward toward horizontal, lean increases toward 90°.
 * Uses atan2 to return an angle strictly within [0, 90°].
 *
 * @param {{x: number, y: number}} hip Pelvis / hip joint
 * @param {{x: number, y: number}} shoulder Shoulder joint
 * @returns {number} Torso tilt angle from vertical in degrees [0, 90]
 */
export function calculateTorsoLean(hip, shoulder) {
  if (!hip || !shoulder) return 0.0;
  if (typeof hip.x !== 'number' || typeof shoulder.x !== 'number') return 0.0;

  const dx = Math.abs(shoulder.x - hip.x);
  // In camera coordinates, hip.y > shoulder.y when standing upright
  const dy = hip.y - shoulder.y;

  const rad = Math.atan2(dx, Math.max(1e-5, dy));
  const deg = (rad * 180.0) / Math.PI;
  return Math.max(0.0, Math.min(90.0, deg));
}

/**
 * Calculates 2D Euclidean distance between two points.
 *
 * @param {{x: number, y: number}} p1
 * @param {{x: number, y: number}} p2
 * @returns {number}
 */
export function calculateDistance2D(p1, p2) {
  if (!p1 || !p2) return 0.0;
  const dx = p1.x - p2.x;
  const dy = p1.y - p2.y;
  return Math.sqrt(dx * dx + dy * dy);
}

// ═════════════════════════════════════════════════════════════════════════
// 3. EXPONENTIAL MOVING AVERAGE (EMA) FILTER
// ═════════════════════════════════════════════════════════════════════════

export class ExponentialSmoother {
  /**
   * @param {number} alpha Smoothing factor in (0, 1]
   */
  constructor(alpha = 0.4) {
    this.alpha = alpha;
    this.value = null;
  }

  update(raw) {
    if (typeof raw !== 'number' || isNaN(raw)) return this.value ?? 180.0;
    if (this.value === null) {
      this.value = raw;
    } else {
      this.value = this.alpha * raw + (1.0 - this.alpha) * this.value;
    }
    return this.value;
  }

  reset(initialValue = null) {
    this.value = initialValue;
  }
}

// ═════════════════════════════════════════════════════════════════════════
// 4. SQUAT REPETITION ENGINE & HYSTERESIS FINITE STATE MACHINE
// ═════════════════════════════════════════════════════════════════════════

export class SquatEngine {
  /**
   * @param {Partial<typeof SQUAT_CONFIG>} configOverrides
   */
  constructor(configOverrides = {}) {
    this.config = { ...SQUAT_CONFIG, ...configOverrides };
    // Synchronize DEPTH_PARTIAL with TURN_ANGLE
    if (typeof configOverrides.TURN_ANGLE === 'number') {
      this.config.DEPTH_PARTIAL = configOverrides.TURN_ANGLE;
    }
    this.smoother = new ExponentialSmoother(this.config.EMA_ALPHA);

    // Frame ring buffer for trace inspection (last 300 frames)
    this.frameTrace = [];

    // Timestamp unit tracking
    this.lastRawTimestamp = null;
    this.timestampScale = 1.0;

    this.reset();
  }

  /**
   * Updates configuration dynamically at runtime.
   *
   * @param {Partial<typeof SQUAT_CONFIG>} partialConfig
   * @returns {typeof SQUAT_CONFIG}
   */
  setConfig(partialConfig = {}) {
    this.config = { ...this.config, ...partialConfig };
    if (typeof partialConfig.EMA_ALPHA === 'number') {
      this.smoother.alpha = partialConfig.EMA_ALPHA;
    }
    if (typeof partialConfig.TURN_ANGLE === 'number' && typeof partialConfig.DEPTH_PARTIAL !== 'number') {
      this.config.DEPTH_PARTIAL = partialConfig.TURN_ANGLE;
    }
    return this.config;
  }

  /**
   * Returns up to the last 300 processed frames trace: { t, kneeAngle, torsoLean, heelRatio, phase }.
   *
   * @returns {Array<{t: number, kneeAngle: number, torsoLean: number, heelRatio: number, phase: string}>}
   */
  getDebugTrace() {
    return [...this.frameTrace];
  }

  /**
   * Resets engine to clean baseline.
   */
  reset() {
    this.phase = 'WAIT_START'; // 'WAIT_START' | 'STANDING' | 'DESCENDING' | 'BOTTOM' | 'ASCENDING'
    this.smoother.reset();

    // Repetition Counters
    this.totalReps = 0;
    this.correctReps = 0;
    this.incorrectReps = 0;
    this.repHistory = [];

    // Standing baseline collection (WAIT_START)
    this.standingStartTimeMs = null;
    this.standingHeelSamples = [];
    this.standingKneeOverToeSamples = [];
    this.standingLeanSamples = [];
    this.baselineHeel = null;
    this.baselineKneeOverToe = null;
    this.baselineStandingLean = null;
    this.orientationWarning = false;

    // Current rep tracking state
    this.repStartTimeMs = 0;
    this.bottomTimeMs = 0;
    this.minKneeAngle = 180.0;
    this.torsoLeanAtBottom = 0.0;
    this.maxTorsoLean = 0.0;
    this.maxHeelLift = 0.0;
    this.maxKneeForward = 0.0;

    // Persistence counters during rep
    this.consecutiveTorsoLeanFrames = 0;
    this.maxSustainedTorsoLeanFrames = 0;
    this.consecutiveHeelLiftFrames = 0;
    this.maxSustainedHeelLiftFrames = 0;
    this.consecutiveKneeOverToeFrames = 0;
    this.maxSustainedKneeOverToeFrames = 0;

    // Visibility counters
    this.repFramesCount = 0;
    this.goodFootVisFrames = 0;

    // Active body side for side-view tracking
    this.activeSide = null; // 'left' | 'right'
  }

  /**
   * Normalizes incoming timestamp to milliseconds and guards against seconds/nanoseconds.
   *
   * @param {number} timestamp
   * @returns {number} Timestamp in milliseconds
   */
  _normalizeTimestamp(timestamp) {
    if (typeof timestamp !== 'number' || isNaN(timestamp)) {
      return Date.now();
    }

    if (this.lastRawTimestamp !== null) {
      const delta = timestamp - this.lastRawTimestamp;
      if (delta > 0 && delta < 1.0) {
        // Delta < 1.0 ms strongly indicates seconds units (e.g. 0.033 s per frame)
        if (!warnedTimestampUnitsOnce) {
          warnedTimestampUnitsOnce = true;
          console.warn(
            `[SquatEngine] Timestamp delta (${delta.toFixed(4)}) is < 1ms. Timestamps appear to be in seconds; auto-normalizing to milliseconds.`
          );
        }
        this.timestampScale = 1000.0;
      } else if (delta > 1e6) {
        // Delta > 1,000,000 indicates nanoseconds
        if (!warnedTimestampUnitsOnce) {
          warnedTimestampUnitsOnce = true;
          console.warn(
            `[SquatEngine] Timestamp delta is > 1e6. Timestamps appear to be in nanoseconds; auto-normalizing to milliseconds.`
          );
        }
        this.timestampScale = 1e-6;
      }
    }

    this.lastRawTimestamp = timestamp;
    return Math.round(timestamp * this.timestampScale);
  }

  /**
   * Transforms raw landmarks into pixel space (or normalized fallback) with optional coordinate rotation.
   *
   * @param {Array<{x: number, y: number, z?: number, visibility?: number}>} landmarks
   * @param {{width: number, height: number} | null} dimensions
   * @returns {Array<{x: number, y: number, z?: number, visibility?: number}>}
   */
  _prepareJointCoordinates(landmarks, dimensions) {
    const rotation = this.config.ROTATION || 0;
    const hasDims =
      dimensions &&
      typeof dimensions.width === 'number' &&
      typeof dimensions.height === 'number' &&
      dimensions.width > 0 &&
      dimensions.height > 0;

    if (!hasDims && !warnedMissingDimensionsOnce) {
      warnedMissingDimensionsOnce = true;
      console.warn(
        '[SquatEngine] Frame width and height not provided; angles measured in normalized space may be distorted in portrait/landscape.'
      );
    }

    const baseW = hasDims ? dimensions.width : 1.0;
    const baseH = hasDims ? dimensions.height : 1.0;

    // When rotated 90° or 270°, frame width and height swap
    const rotW = rotation === 90 || rotation === 270 ? baseH : baseW;
    const rotH = rotation === 90 || rotation === 270 ? baseW : baseH;

    const prepared = new Array(landmarks.length);
    for (let i = 0; i < landmarks.length; i++) {
      const lm = landmarks[i];
      if (!lm) {
        prepared[i] = { x: 0, y: 0, z: 0, visibility: 0 };
        continue;
      }
      const rot = rotation ? rotateLandmark(lm, rotation) : lm;
      prepared[i] = {
        x: rot.x * rotW,
        y: rot.y * rotH,
        z: typeof rot.z === 'number' ? rot.z * rotW : 0,
        visibility: typeof rot.visibility === 'number' ? rot.visibility : 1.0,
      };
    }
    return prepared;
  }

  /**
   * Evaluates best body side (left vs right) based on keypoint visibility.
   *
   * @param {Array<{x: number, y: number, z?: number, visibility?: number}>} landmarks Prepared pixel points
   * @returns {{
   *   side: 'left' | 'right',
   *   avgVis: number,
   *   hasMinVisibility: boolean,
   *   joints: {
   *     shoulder: object,
   *     hip: object,
   *     knee: object,
   *     ankle: object,
   *     heel: object,
   *     footIndex: object
   *   }
   * }}
   */
  _extractBestSideJoints(landmarks) {
    const lSho = landmarks[MP_LANDMARKS.LEFT_SHOULDER];
    const lHip = landmarks[MP_LANDMARKS.LEFT_HIP];
    const lKne = landmarks[MP_LANDMARKS.LEFT_KNEE];
    const lAnk = landmarks[MP_LANDMARKS.LEFT_ANKLE];
    const lHel = landmarks[MP_LANDMARKS.LEFT_HEEL];
    const lFoo = landmarks[MP_LANDMARKS.LEFT_FOOT_INDEX];

    const rSho = landmarks[MP_LANDMARKS.RIGHT_SHOULDER];
    const rHip = landmarks[MP_LANDMARKS.RIGHT_HIP];
    const rKne = landmarks[MP_LANDMARKS.RIGHT_KNEE];
    const rAnk = landmarks[MP_LANDMARKS.RIGHT_ANKLE];
    const rHel = landmarks[MP_LANDMARKS.RIGHT_HEEL];
    const rFoo = landmarks[MP_LANDMARKS.RIGHT_FOOT_INDEX];

    const getVis = (lm) => (typeof lm?.visibility === 'number' ? lm.visibility : 1.0);

    const lVis = (getVis(lSho) + getVis(lHip) + getVis(lKne) + getVis(lAnk)) / 4.0;
    const rVis = (getVis(rSho) + getVis(rHip) + getVis(rKne) + getVis(rAnk)) / 4.0;

    const useLeft = lVis >= rVis;
    const chosenSide = useLeft ? 'left' : 'right';
    const joints = useLeft
      ? { shoulder: lSho, hip: lHip, knee: lKne, ankle: lAnk, heel: lHel, footIndex: lFoo }
      : { shoulder: rSho, hip: rHip, knee: rKne, ankle: rAnk, heel: rHel, footIndex: rFoo };

    const minVis = Math.min(
      getVis(joints.shoulder),
      getVis(joints.hip),
      getVis(joints.knee),
      getVis(joints.ankle)
    );

    const shoulderWidth = Math.hypot((lSho?.x ?? 0) - (rSho?.x ?? 0), (lSho?.y ?? 0) - (rSho?.y ?? 0));
    const midSho = { x: ((lSho?.x ?? 0) + (rSho?.x ?? 0)) / 2, y: ((lSho?.y ?? 0) + (rSho?.y ?? 0)) / 2 };
    const midHip = { x: ((lHip?.x ?? 0) + (rHip?.x ?? 0)) / 2, y: ((lHip?.y ?? 0) + (rHip?.y ?? 0)) / 2 };
    const torsoHeight = Math.max(1.0, Math.hypot(midSho.x - midHip.x, midSho.y - midHip.y));
    const isSidewise = (shoulderWidth / torsoHeight) < 0.40 || Math.abs(lVis - rVis) > 0.25;

    return {
      side: chosenSide,
      isSidewise,
      avgVis: useLeft ? lVis : rVis,
      hasMinVisibility: minVis >= this.config.MIN_VISIBILITY,
      joints,
    };
  }

  /**
   * Primary frame ingestion method called per camera pose frame.
   *
   * @param {Array<{x: number, y: number, z?: number, visibility?: number}>} landmarks 33 MediaPipe pose landmarks
   * @param {number} timestampMs Frame timestamp in milliseconds (or raw units)
   * @param {{width: number, height: number} | null} dimensions Camera preview pixel width and height
   * @returns {{
   *   status: 'NO_PERSON' | 'READY' | 'TRACKING' | 'ORIENTATION_WARNING',
   *   phase: string,
   *   kneeAngle: number,
   *   rawKneeAngle: number,
   *   minAngleThisRep: number,
   *   totalReps: number,
   *   correctReps: number,
   *   incorrectReps: number,
   *   liveIssues: string[],
   *   repResult: object | null,
   *   message: string,
   *   depthProgress: number,
   *   depthColor: 'green' | 'yellow' | 'red',
   *   feedback: string,
   * }}
   */
  update(landmarks, timestampMs = Date.now(), dimensions = null) {
    const normTimestampMs = this._normalizeTimestamp(timestampMs);

    // 1. Guard against empty landmarks
    if (!landmarks || landmarks.length < 33) {
      return this._buildFrameOutput('NO_PERSON', 180.0, 180.0, [], null, 'Move into frame', 0.0);
    }

    // 2. Convert landmarks to pixel space & handle coordinate rotation
    const pixelLandmarks = this._prepareJointCoordinates(landmarks, dimensions);

    // 3. Select optimal profile side and verify joint visibility
    const sideData = this._extractBestSideJoints(pixelLandmarks);
    this.activeSide = sideData.side;

    if (!sideData.hasMinVisibility) {
      return this._buildFrameOutput(
        'NO_PERSON',
        this.smoother.value ?? 180.0,
        180.0,
        [],
        null,
        'Move into frame',
        0.0
      );
    }

    const { shoulder, hip, knee, ankle, heel, footIndex } = sideData.joints;

    // 4. Compute kinematic angles in pixel space
    const rawKneeAngle = calculateJointAngle(hip, knee, ankle, this.config.USE_WORLD_LANDMARKS);
    const smoothedKneeAngle = this.smoother.update(rawKneeAngle);
    const torsoLean = calculateTorsoLean(hip, shoulder);
    const shinLength = Math.max(1.0, calculateDistance2D(knee, ankle));

    // Dynamic Heel elevation ratio: r = (footIndex.y - heel.y) / shinLength
    const heelRatio = (heel && footIndex) ? (footIndex.y - heel.y) / shinLength : 0.0;
    const facingSign = (footIndex && ankle && (footIndex.x - ankle.x) >= 0) ? 1 : -1;
    const kneeOverToeRatio = (knee && footIndex)
      ? ((knee.x - footIndex.x) * facingSign) / shinLength
      : 0.0;

    // Record to frame ring buffer for inspection
    this.frameTrace.push({
      t: normTimestampMs,
      kneeAngle: Math.round(smoothedKneeAngle * 10) / 10,
      torsoLean: Math.round(torsoLean * 10) / 10,
      heelRatio: Math.round(heelRatio * 1000) / 1000,
      phase: this.phase,
    });
    if (this.frameTrace.length > 300) {
      this.frameTrace.shift();
    }

    // Live form feedback cues
    const liveIssues = [];
    if (!this.orientationWarning && torsoLean > this.config.TORSO_MAX) {
      liveIssues.push('Keep your chest up');
    }

    let repResult = null;
    let message = '';

    // ═══════════════════════════════════════════════════════════════════════
    // 5. HYSTERESIS FINITE STATE MACHINE
    // ═══════════════════════════════════════════════════════════════════════
    switch (this.phase) {
      // -------------------------------------------------------------------
      // PHASE 0: WAIT_START (Standing Lockout Hold & Baseline Calibration)
      // -------------------------------------------------------------------
      case 'WAIT_START': {
        const isStandingLockout = smoothedKneeAngle >= this.config.START_ANGLE;

        if (isStandingLockout) {
          if (this.standingStartTimeMs === null) {
            this.standingStartTimeMs = normTimestampMs;
            this.standingHeelSamples = [];
            this.standingKneeOverToeSamples = [];
            this.standingLeanSamples = [];
          }

          // Sample standing baselines
          this.standingHeelSamples.push(heelRatio);
          this.standingKneeOverToeSamples.push(kneeOverToeRatio);
          this.standingLeanSamples.push(torsoLean);

          const elapsedLockout = normTimestampMs - this.standingStartTimeMs;
          if (elapsedLockout >= this.config.WAIT_START_MS) {
            // Establish athlete's personal baselines
            this.baselineHeel = computeMedian(this.standingHeelSamples);
            this.baselineKneeOverToe = computeMedian(this.standingKneeOverToeSamples);
            this.baselineStandingLean = computeMedian(this.standingLeanSamples);

            // Sanity check: Standing lean > 45° indicates misoriented / tilted camera
            if (this.baselineStandingLean > this.config.MAX_STANDING_LEAN) {
              this.orientationWarning = true;
              console.warn(
                `[SquatEngine] Camera orientation warning: median standing torso lean is ${this.baselineStandingLean.toFixed(1)}° (> ${this.config.MAX_STANDING_LEAN}°). Hold the phone upright.`
              );
            } else {
              this.orientationWarning = false;
            }

            this.phase = 'STANDING';
            message = 'Ready! Begin your squat.';
          } else {
            message = 'Hold standing lockout steadily…';
          }
        } else {
          // Standing hold broken before threshold
          this.standingStartTimeMs = null;
          message = 'Stand upright facing camera or side view to begin.';
        }
        break;
      }

      // -------------------------------------------------------------------
      // PHASE 1: STANDING (Lockout Armed for Next Rep)
      // -------------------------------------------------------------------
      case 'STANDING': {
        this.minKneeAngle = smoothedKneeAngle;
        this.maxTorsoLean = torsoLean;
        this.torsoLeanAtBottom = torsoLean;
        this.maxHeelLift = 0.0;
        this.maxKneeForward = 0.0;
        this.consecutiveTorsoLeanFrames = 0;
        this.maxSustainedTorsoLeanFrames = 0;
        this.consecutiveHeelLiftFrames = 0;
        this.maxSustainedHeelLiftFrames = 0;
        this.consecutiveKneeOverToeFrames = 0;
        this.maxSustainedKneeOverToeFrames = 0;
        this.repFramesCount = 0;
        this.goodFootVisFrames = 0;

        const descentThreshold = this.config.START_ANGLE - this.config.DESCENT_DELTA;
        if (smoothedKneeAngle < descentThreshold) {
          this.phase = 'DESCENDING';
          this.repStartTimeMs = normTimestampMs;
          this.bottomTimeMs = normTimestampMs;
          message = 'Squatting down…';
        } else {
          message = 'Ready! Begin your squat.';
        }
        break;
      }

      // -------------------------------------------------------------------
      // PHASE 2: DESCENDING (Hinging at Hips & Knees)
      // -------------------------------------------------------------------
      case 'DESCENDING': {
        this.repFramesCount++;
        this._trackRepPersistence(sideData.joints, torsoLean, heelRatio, kneeOverToeRatio);

        if (smoothedKneeAngle <= this.minKneeAngle) {
          this.minKneeAngle = smoothedKneeAngle;
          this.bottomTimeMs = normTimestampMs;
          this.torsoLeanAtBottom = torsoLean;
        }
        this.maxTorsoLean = Math.max(this.maxTorsoLean, torsoLean);
        message = 'Squatting down…';

        // Check for rep timeout
        if (normTimestampMs - this.repStartTimeMs > this.config.MAX_REP_MS) {
          this.phase = 'STANDING';
          message = 'Rep timed out — reset standing';
          break;
        }

        // Check if athlete reached turnaround depth
        if (smoothedKneeAngle <= this.config.TURN_ANGLE) {
          this.phase = 'BOTTOM';
          message = 'Target depth reached! Drive upward.';
        } else if (smoothedKneeAngle >= this.config.START_ANGLE) {
          // Reversed before reaching TURN_ANGLE (e.g. shallow 140° dip) -> Discard as Incomplete per protocol
          message = 'Squat incomplete — descend further to register a rep!';
          this.phase = 'STANDING';
        }
        break;
      }

      // -------------------------------------------------------------------
      // PHASE 3: BOTTOM (Depth Achieved)
      // -------------------------------------------------------------------
      case 'BOTTOM': {
        this.repFramesCount++;
        this._trackRepPersistence(sideData.joints, torsoLean, heelRatio, kneeOverToeRatio);

        if (smoothedKneeAngle <= this.minKneeAngle) {
          this.minKneeAngle = smoothedKneeAngle;
          this.bottomTimeMs = normTimestampMs;
          this.torsoLeanAtBottom = torsoLean;
        }
        this.maxTorsoLean = Math.max(this.maxTorsoLean, torsoLean);
        message = 'Drive upward through midfoot!';

        if (normTimestampMs - this.repStartTimeMs > this.config.MAX_REP_MS) {
          this.phase = 'STANDING';
          message = 'Rep timed out — reset standing';
          break;
        }

        // Ascending trigger: angle rises above bottom by 5° or crosses turnaround margin
        if (smoothedKneeAngle > this.minKneeAngle + 5.0 && smoothedKneeAngle >= this.config.TURN_ANGLE - 5.0) {
          this.phase = 'ASCENDING';
          message = 'Driving upward…';
        }
        break;
      }

      // -------------------------------------------------------------------
      // PHASE 4: ASCENDING (Extending Hips & Knees Back to Lockout)
      // -------------------------------------------------------------------
      case 'ASCENDING': {
        this.repFramesCount++;
        this._trackRepPersistence(sideData.joints, torsoLean, heelRatio, kneeOverToeRatio);
        this.maxTorsoLean = Math.max(this.maxTorsoLean, torsoLean);
        message = 'Driving upward…';

        if (normTimestampMs - this.repStartTimeMs > this.config.MAX_REP_MS) {
          this.phase = 'STANDING';
          message = 'Rep timed out — reset standing';
          break;
        }

        // Rep completes when athlete returns to standing lockout
        if (smoothedKneeAngle >= this.config.START_ANGLE || rawKneeAngle >= this.config.START_ANGLE) {
          const ascentEndTimeMs = normTimestampMs;
          const descentMs = Math.max(0, this.bottomTimeMs - this.repStartTimeMs);
          const ascentMs = Math.max(0, ascentEndTimeMs - this.bottomTimeMs);
          const totalDurationMs = descentMs + ascentMs;

          // Reject noise glitch reps shorter than MIN_REP_MS
          if (totalDurationMs < this.config.MIN_REP_MS) {
            this.phase = 'STANDING';
            message = 'Movement too fast — rep discarded';
            break;
          }

          // Evaluate the completed repetition
          repResult = this._evaluateRepetition({
            repNumber: this.totalReps + 1,
            minKneeAngle: this.minKneeAngle,
            torsoLeanAtBottom: this.torsoLeanAtBottom,
            maxTorsoLean: this.maxTorsoLean,
            durationMs: totalDurationMs,
            descentMs,
            ascentMs,
            maxHeelLift: this.maxHeelLift,
            maxKneeForward: this.maxKneeForward,
            timestamp: normTimestampMs,
          });

          this.totalReps++;
          if (repResult.correct) {
            this.correctReps++;
            message = `Rep ${this.totalReps} CORRECT! (${repResult.tier})`;
          } else {
            this.incorrectReps++;
            message = `Rep ${this.totalReps} INCORRECT (${repResult.issues[0] || 'Form issue'})`;
          }

          this.repHistory.push(repResult);
          this.phase = 'STANDING';
        }
        break;
      }
    }

    const currentStatus = this.orientationWarning
      ? 'ORIENTATION_WARNING'
      : this.phase === 'WAIT_START'
      ? 'READY'
      : 'TRACKING';

    if (this.orientationWarning) {
      message = 'Camera angle looks wrong: hold the phone upright and film from the side';
    }

    return this._buildFrameOutput(
      currentStatus,
      smoothedKneeAngle,
      rawKneeAngle,
      liveIssues,
      repResult,
      message,
      torsoLean
    );
  }

  /**
   * Tracks persistence counters for torso lean, heel lift, and knee-over-toe during a rep.
   */
  _trackRepPersistence(joints, torsoLean, heelRatio, kneeOverToeRatio) {
    const { shoulder, hip, heel, footIndex } = joints;
    const hasGoodTorsoVis = (shoulder?.visibility ?? 1) >= 0.5 && (hip?.visibility ?? 1) >= 0.5;
    const hasGoodFootVis = (heel?.visibility ?? 1) >= 0.5 && (footIndex?.visibility ?? 1) >= 0.5;

    if (hasGoodFootVis) {
      this.goodFootVisFrames++;
    }

    // 1. Torso lean persistence
    if (hasGoodTorsoVis && torsoLean > this.config.TORSO_MAX) {
      this.consecutiveTorsoLeanFrames++;
      this.maxSustainedTorsoLeanFrames = Math.max(
        this.maxSustainedTorsoLeanFrames,
        this.consecutiveTorsoLeanFrames
      );
    } else if (hasGoodTorsoVis) {
      this.consecutiveTorsoLeanFrames = 0;
    }

    // 2. Heel lift persistence relative to personal baseline
    const baselineHeel = this.baselineHeel ?? 0.0;
    const heelLift = heelRatio - baselineHeel;
    this.maxHeelLift = Math.max(this.maxHeelLift, heelLift);

    if (hasGoodFootVis && heelLift > this.config.HEEL_LIFT_MAX_FRAC) {
      this.consecutiveHeelLiftFrames++;
      this.maxSustainedHeelLiftFrames = Math.max(
        this.maxSustainedHeelLiftFrames,
        this.consecutiveHeelLiftFrames
      );
    } else if (hasGoodFootVis) {
      this.consecutiveHeelLiftFrames = 0;
    }

    // 3. Knee over toe persistence relative to personal baseline
    const baselineKnee = this.baselineKneeOverToe ?? 0.0;
    const kneeForward = kneeOverToeRatio - baselineKnee;
    this.maxKneeForward = Math.max(this.maxKneeForward, kneeForward);

    if (kneeForward > this.config.KNEE_OVER_TOE_MAX_FRAC) {
      this.consecutiveKneeOverToeFrames++;
      this.maxSustainedKneeOverToeFrames = Math.max(
        this.maxSustainedKneeOverToeFrames,
        this.consecutiveKneeOverToeFrames
      );
    } else {
      this.consecutiveKneeOverToeFrames = 0;
    }
  }

  /**
   * Biomechanically evaluates a completed repetition.
   */
  _evaluateRepetition(data) {
    const issues = []; // Hard fails (makes rep INCORRECT)
    const tips = [];   // Coaching tips (rep stays CORRECT)
    let tier = 'Incomplete';
    let correct = true;

    const applyRule = (ruleKey, message) => {
      const isHardFail = Array.isArray(this.config.hardFailRules) && this.config.hardFailRules.includes(ruleKey);
      if (isHardFail) {
        issues.push(message);
        correct = false;
      } else {
        tips.push(message);
      }
    };

    // 1. Depth classification from minimum knee angle
    if (data.minKneeAngle <= this.config.DEPTH_FULL) {
      tier = 'Full depth';
    } else if (data.minKneeAngle <= this.config.DEPTH_GOOD) {
      tier = 'Good depth';
    } else if (data.minKneeAngle <= this.config.TURN_ANGLE) {
      tier = 'Partial squat';
      applyRule('depth', 'Go lower');
    } else {
      tier = 'Incomplete';
      applyRule('depth', 'Squat deeper to parallel');
    }

    // 2. Torso lean check (Sustained lean or bottom lean)
    // Skipped if orientation warning is active
    if (!this.orientationWarning) {
      const isSustainedLean = this.maxSustainedTorsoLeanFrames >= this.config.TORSO_LEAN_PERSIST_FRAMES;
      const isBottomLean = data.torsoLeanAtBottom > this.config.TORSO_MAX;
      if (isSustainedLean || isBottomLean) {
        applyRule('torso', 'Keep your chest up');
      }
    }

    // 3. Tempo control check
    if (data.descentMs < this.config.MIN_PHASE_MS || data.ascentMs < this.config.MIN_PHASE_MS) {
      applyRule('tempo', 'Control the movement');
    }

    // 4. Heel lift check (Skipped if foot visibility < 50% across rep)
    const footVisFraction = this.repFramesCount > 0 ? this.goodFootVisFrames / this.repFramesCount : 0.0;
    if (footVisFraction >= 0.5) {
      if (this.maxSustainedHeelLiftFrames >= this.config.HEEL_LIFT_PERSIST_FRAMES) {
        applyRule('heel', 'Keep your heels down');
      }
    }

    // 5. Knee over toe check
    if (this.maxSustainedKneeOverToeFrames >= this.config.KNEE_OVER_TOE_PERSIST_FRAMES) {
      applyRule('knee_over_toe', 'Sit back into your hips');
    }

    const repResult = {
      repNumber: data.repNumber,
      valid: true,
      correct,
      tier,
      issues,
      tips,
      minKneeAngle: Math.round(data.minKneeAngle * 10) / 10,
      torsoLeanAtBottom: Math.round(data.torsoLeanAtBottom * 10) / 10,
      heelLiftMax: Math.round(data.maxHeelLift * 100) / 100,
      descentMs: data.descentMs,
      ascentMs: data.ascentMs,
      durationMs: data.durationMs,
      timestamp: data.timestamp,
    };

    // 6. Optional Debug Logging
    if (this.config.debug) {
      const decisionPath = issues.length > 0 ? `FAILED_RULES: ${issues.join('; ')}` : 'PASSED_ALL_HARD_RULES';
      const debugPayload = {
        repNumber: repResult.repNumber,
        minKneeAngle: repResult.minKneeAngle,
        torsoLeanAtBottom: repResult.torsoLeanAtBottom,
        maxSustainedLeanFrames: this.maxSustainedTorsoLeanFrames,
        heelLiftMax: repResult.heelLiftMax,
        kneeOverToeMax: Math.round(this.maxKneeForward * 100) / 100,
        descentMs: repResult.descentMs,
        ascentMs: repResult.ascentMs,
        correct: repResult.correct,
        issues: repResult.issues,
        tips: repResult.tips,
        standingBaseline: {
          heel: this.baselineHeel !== null ? Math.round(this.baselineHeel * 1000) / 1000 : null,
          kneeOverToe: this.baselineKneeOverToe !== null ? Math.round(this.baselineKneeOverToe * 1000) / 1000 : null,
          torsoLean: this.baselineStandingLean !== null ? Math.round(this.baselineStandingLean * 10) / 10 : null,
        },
        decisionPath,
      };
      console.log(`[SquatEngine DEBUG] ${JSON.stringify(debugPayload)}`);
    }

    return repResult;
  }

  /**
   * Assembles standardized frame telemetry payload.
   */
  _buildFrameOutput(status, smoothedAngle, rawAngle, liveIssues, repResult, message, torsoLean) {
    const minAngle = this.phase === 'STANDING' || this.phase === 'WAIT_START'
      ? smoothedAngle
      : this.minKneeAngle;

    // 0 to 1 progress toward DEPTH_GOOD (108°)
    const startA = this.config.START_ANGLE;
    const targetA = this.config.DEPTH_GOOD;
    let depthProgress = 0.0;
    if (minAngle <= targetA) {
      depthProgress = 1.0;
    } else if (minAngle >= startA) {
      depthProgress = 0.0;
    } else {
      depthProgress = (startA - minAngle) / (startA - targetA);
    }
    depthProgress = Math.max(0.0, Math.min(1.0, depthProgress));

    // Dynamic depth color state
    let depthColor = 'red';
    if (smoothedAngle <= this.config.DEPTH_GOOD) {
      depthColor = 'green';
    } else if (smoothedAngle <= this.config.TURN_ANGLE) {
      depthColor = 'yellow';
    }

    // Prioritized feedback string: NO_PERSON > live form issue > depth message
    let feedback = message;
    if (status === 'NO_PERSON') {
      feedback = 'Move into frame';
    } else if (status === 'ORIENTATION_WARNING') {
      feedback = 'Camera angle looks wrong: hold the phone upright and film from the side';
    } else if (liveIssues.length > 0) {
      feedback = liveIssues[0];
    }

    return {
      status,
      phase: this.phase,
      kneeAngle: Math.round(smoothedAngle * 10) / 10,
      rawKneeAngle: Math.round(rawAngle * 10) / 10,
      minAngleThisRep: Math.round(minAngle * 10) / 10,
      torsoLean: Math.round((torsoLean ?? 0.0) * 10) / 10,
      totalReps: this.totalReps,
      correctReps: this.correctReps,
      incorrectReps: this.incorrectReps,
      liveIssues,
      repResult,
      message,
      depthProgress: Math.round(depthProgress * 100) / 100,
      depthColor,
      feedback,
    };
  }

  /**
   * Returns comprehensive summary statistics for the completed session.
   */
  getSummary() {
    const totalReps = this.totalReps;
    const correctReps = this.correctReps;
    const incorrectReps = this.incorrectReps;
    const accuracyPercent = totalReps > 0 ? Math.round((correctReps / totalReps) * 100) : 0;

    let bestMinKneeAngle = null;
    let sumMinKneeAngle = 0;
    let sumDuration = 0;
    const issueCounts = {};

    for (const rep of this.repHistory) {
      if (bestMinKneeAngle === null || rep.minKneeAngle < bestMinKneeAngle) {
        bestMinKneeAngle = rep.minKneeAngle;
      }
      sumMinKneeAngle += rep.minKneeAngle;
      sumDuration += rep.durationMs;

      for (const iss of rep.issues) {
        issueCounts[iss] = (issueCounts[iss] || 0) + 1;
      }
    }

    let mostCommonIssue = null;
    let maxIssueCount = 0;
    for (const [issue, count] of Object.entries(issueCounts)) {
      if (count > maxIssueCount) {
        maxIssueCount = count;
        mostCommonIssue = issue;
      }
    }

    return {
      totalReps,
      correctReps,
      incorrectReps,
      accuracyPercent,
      bestMinKneeAngle: bestMinKneeAngle ?? 180.0,
      avgMinKneeAngle: totalReps > 0 ? Math.round((sumMinKneeAngle / totalReps) * 10) / 10 : 180.0,
      avgRepDurationMs: totalReps > 0 ? Math.round(sumDuration / totalReps) : 0,
      mostCommonIssue,
      score: correctReps,
      reps: [...this.repHistory],
    };
  }
}

// ═════════════════════════════════════════════════════════════════════════
// 5. ATHLETE CALIBRATION HELPER
// ═════════════════════════════════════════════════════════════════════════

/**
 * Calibration Helper: Collects trial reps or stream to establish athlete's
 * personalized anatomical baselines and recommended config.
 */
export class SquatCalibrator {
  constructor() {
    this.standingAngles = [];
    this.bottomAngles = [];
    this.standingTorsoLeans = [];
    this.heelBaselines = [];
    this.repsCompleted = 0;
  }

  /**
   * Ingests a completed trial repetition to calibrate personalized thresholds.
   *
   * @param {number} standingKneeAngle Measured standing angle
   * @param {number} minKneeAngle Reached bottom angle
   * @param {number} standingTorsoLean Standing torso lean angle
   * @param {number} heelBaseline Heel-to-shin ratio baseline
   */
  recordTrialRep(standingKneeAngle, minKneeAngle, standingTorsoLean = 10.0, heelBaseline = 0.0) {
    this.standingAngles.push(standingKneeAngle);
    this.bottomAngles.push(minKneeAngle);
    this.standingTorsoLeans.push(standingTorsoLean);
    this.heelBaselines.push(heelBaseline);
    this.repsCompleted++;

    if (this.repsCompleted >= 3) {
      return this.computeCalibratedConfig();
    }
    return null;
  }

  /**
   * Computes personalized threshold config recommendations.
   */
  computeCalibratedConfig() {
    const avgStanding = computeMedian(this.standingAngles);
    const avgBottom = computeMedian(this.bottomAngles);
    const avgLean = computeMedian(this.standingTorsoLeans);
    const avgHeel = computeMedian(this.heelBaselines);

    return {
      typicalStandingKneeAngle: Math.round(avgStanding * 10) / 10,
      typicalBottomKneeAngle: Math.round(avgBottom * 10) / 10,
      standingTorsoLean: Math.round(avgLean * 10) / 10,
      heelBaseline: Math.round(avgHeel * 1000) / 1000,
      suggestedConfig: {
        START_ANGLE: Math.round(avgStanding - 10.0),
        TURN_ANGLE: Math.round(avgBottom + 20.0),
        DEPTH_GOOD: Math.round(avgBottom + 8.0),
        DEPTH_FULL: Math.round(avgBottom),
      },
    };
  }
}

/**
 * Functional stream calibration helper.
 *
 * @param {Array<{landmarks: Array<{x: number, y: number, z?: number, visibility?: number}>, timestampMs: number}>} landmarksStream
 * @param {{width: number, height: number} | null} dimensions
 * @returns {object}
 */
export function calibrate(landmarksStream, dimensions = null) {
  const engine = new SquatEngine({ WAIT_START_MS: 300, MIN_REP_MS: 300 });
  const calibrator = new SquatCalibrator();

  let lastRepNumber = 0;
  for (const frame of landmarksStream) {
    const out = engine.update(frame.landmarks, frame.timestampMs, dimensions);
    if (out.repResult && out.repResult.repNumber !== lastRepNumber) {
      lastRepNumber = out.repResult.repNumber;
      const res = calibrator.recordTrialRep(
        engine.config.START_ANGLE,
        out.repResult.minKneeAngle,
        engine.baselineStandingLean ?? 10.0,
        engine.baselineHeel ?? 0.0
      );
      if (res) return res;
    }
  }

  return calibrator.computeCalibratedConfig();
}
