/**
 * Deterministic Finite State Machine (FSM) Repetition Trackers
 * Saadhaka AI Biomechanical Assessment Pipeline
 *
 * Implements 4-state state machines for:
 *   - Squats (Knee angle lockout / depth / upward reversal)
 *   - Pushups (Elbow angle lockout / chest depth / spine collinearity)
 *   - Situps (Trunk flexion flat / ascending / vertical top / return)
 *
 * Includes shallow rep rejection, aborted repetition disposal,
 * feature buffer collection, and telemetry tracking.
 */

import {
  calculateAngle2D,
  calculateVectorAngle,
  calculateMidpoint,
  calculateDistance,
  MP_KEYPOINTS,
  detectBodyOrientation,
  getBestSideKeypoints,
  scalePointForAspect,
} from './geometry.js';
import {
  extractSquatFeatures,
  extractPushupFeatures,
  extractSitupFeatures,
  extractLungeFeatures,
  extractJumpingJackFeatures,
} from './featureExtractor.js';
import { SquatEngine } from '../services/squatEngine.js';
import { PushupEngine, evaluatePlankPosture } from '../services/pushupEngine.js';
import { StandingBroadJumpEngine } from '../services/broadJumpEngine.js';
import { VerticalJumpEngine } from '../services/verticalJumpEngine.js';
import { RunningGaitEngine } from '../services/runningGaitEngine.js';
import { ScalarEmaFilter } from './emaFilter.js';
import { getJointAngleEmaSettings } from './emaConfig.js';

export class FsmRepetitionTracker {
  /**
   * @param {'squats' | 'pushups' | 'situps' | string} exercise
   * @param {object} [options={}]
   * @param {boolean} [options.enableEma] Optional explicit override for EMA smoothing
   * @param {number} [options.alpha] Optional explicit override for EMA alpha
   */
  constructor(exercise = 'squats', options = {}) {
    this.exercise = exercise;
    this.state = exercise === 'situps' ? 'START' : 'READY';
    this.repCount = 0;
    this.validReps = 0;
    this.invalidReps = 0;

    // Rule-based biomechanical engine instances
    this.squatEngine = exercise === 'squats' ? new SquatEngine() : null;
    this.pushupEngine = exercise === 'pushups' ? new PushupEngine() : null;
    this.broadJumpEngine = exercise === 'standingLongJump' ? new StandingBroadJumpEngine() : null;
    this.verticalJumpEngine = exercise === 'verticalJump' ? new VerticalJumpEngine() : null;
    this.runningGaitEngine = (exercise === 'sprint' || exercise === 'runningGait' || exercise === 'thirtyMeterSprint' || exercise === 'fiftyMeterSprint') ? new RunningGaitEngine({ testType: exercise }) : null;

    // Repetition feature buffer
    this.repBuffer = [];

    // Repetition telemetry statistics
    this.telemetry = this._createFreshTelemetry();

    // Feedback
    this.currentAngle = 180;
    this.feedbackCue = this._getInitialCue();
    this.holdTimerStart = null;
    this.holdDurationSec = 0;
    this.properHoldMs = 0;
    this.properHoldSeconds = 0;
    this.lastPlankFrameTime = null;
    this.isPlankProper = false;

    // Configurable EMA Angle Smoother
    const emaSettings = getJointAngleEmaSettings(exercise);
    const enabled = options.enableEma !== undefined ? !!options.enableEma : emaSettings.enabled;
    const alpha = options.alpha !== undefined ? options.alpha : emaSettings.alpha;
    this.angleSmoother = new ScalarEmaFilter(alpha, {
      enabled,
    });
  }

  reset() {
    this.state = this.exercise === 'situps' ? 'START' : 'READY';
    this.repCount = 0;
    this.validReps = 0;
    this.invalidReps = 0;
    if (this.squatEngine) {
      this.squatEngine.reset();
    }
    if (this.pushupEngine) {
      this.pushupEngine.reset();
    }
    if (this.broadJumpEngine) {
      this.broadJumpEngine.reset();
    }
    if (this.verticalJumpEngine) {
      this.verticalJumpEngine.reset();
    }
    if (this.runningGaitEngine) {
      this.runningGaitEngine.reset();
    }
    this.repBuffer = [];
    this.telemetry = this._createFreshTelemetry();
    this.currentAngle = 180;
    this.feedbackCue = this._getInitialCue();
    this.holdTimerStart = null;
    this.holdDurationSec = 0;
    this.properHoldMs = 0;
    this.properHoldSeconds = 0;
    this.lastPlankFrameTime = null;
    this.isPlankProper = false;
    if (this.angleSmoother) {
      this.angleSmoother.reset();
    }
  }

  _getInitialCue() {
    switch (this.exercise) {
      case 'squats':
        return 'Stand upright in frame (Front or Side view) to begin squats.';
      case 'pushups':
        return 'Hold high plank lockout (Front or Side view) to begin push-ups.';
      case 'situps':
        return 'Lie flat on mat to begin sit-ups.';
      case 'partialCurlUp':
        return 'Lie on back, knees at 90°. Curl trunk to 30°.';
      case 'plank':
        return 'Assume forearm plank position. Keep body straight.';
      case 'lunges':
        return 'Step forward into lunge. Keep torso upright.';
      case 'jumping_jacks':
        return 'Stand with feet together. Jump with arms overhead.';
      case 'verticalJump':
        return 'Stand tall, crouch deeply, and jump as high as possible!';
      case 'standingLongJump':
        return 'Stand behind line, swing arms, and jump forward.';
      case 'singleLegBalance':
        return 'Lift one foot off ground and balance steadily.';
      case 'flexibilityTest':
        return 'Sit with legs extended, reach smoothly past toes.';
      case 'shoulderMobility':
        return 'Reach one arm over shoulder and one behind back.';
      case 'lateralMovement':
        return 'Bound laterally across the target lines.';
      case 'sprint':
        return 'Ready at start line. Sprint through camera finish line!';
      default:
        return 'Step into camera frame.';
    }
  }

  _createFreshTelemetry() {
    return {
      minKneeAngle: 180.0,
      maxTorsoAngle: 0.0,
      maxKneeDiff: 0.0,
      minElbowAngle: 180.0,
      minSpineAngle: 180.0,
      maxSpineAngle: 180.0,
      maxTrunkFlexion: 0.0,
      minTrunkFlexion: 180.0,
      maxCurlFlexion: 0.0,
      jumpDisplacementCm: 0.0,
      reachDisplacementCm: 0.0,
      holdDurationSec: 0,
      reachedBottom: false,
      frameCount: 0,
    };
  }

  /**
   * Ingests a new pose frame of 33 MediaPipe landmarks.
   *
   * @param {Array<{x: number, y: number}>} landmarks
   * @returns {{
   *   repCompleted: boolean,
   *   repRejected: boolean,
   *   repBuffer: number[][],
   *   repTelemetry: object,
   *   currentAngle: number,
   *   fsmState: string,
   *   feedbackCue: string,
   * }}
   */
  processFrame(landmarks, timestamp = Date.now(), frameDims = null) {
    if (!landmarks || landmarks.length < 29) {
      return {
        repCompleted: false,
        repRejected: false,
        repBuffer: [],
        repTelemetry: this.telemetry,
        currentAngle: this.currentAngle,
        fsmState: this.state,
        feedbackCue: 'Position full body inside camera frame.',
      };
    }

    switch (this.exercise) {
      case 'squats':
        return this._processSquatFrame(landmarks);
      case 'pushups':
        return this._processPushupFrame(landmarks);
      case 'situps':
        return this._processSitupFrame(landmarks);
      case 'partialCurlUp':
        return this._processPartialCurlUpFrame(landmarks);
      case 'plank':
        return this._processPlankFrame(landmarks, timestamp, frameDims);
      case 'lunges':
        return this._processLungeFrame(landmarks);
      case 'jumping_jacks':
        return this._processJumpingJackFrame(landmarks);
      case 'verticalJump':
        return this._processVerticalJumpFrame(landmarks, timestamp);
      case 'standingLongJump':
        return this._processStandingLongJumpFrame(landmarks, timestamp);
      case 'singleLegBalance':
        return this._processSingleLegBalanceFrame(landmarks);
      case 'flexibilityTest':
        return this._processFlexibilityFrame(landmarks);
      case 'shoulderMobility':
        return this._processShoulderMobilityFrame(landmarks);
      case 'lateralMovement':
        return this._processLateralMovementFrame(landmarks);
      case 'sprint':
      case 'runningGait':
      case 'thirtyMeterSprint':
      case 'fiftyMeterSprint':
        return this._processSprintFrame(landmarks, timestamp);
      default:
        return this._processSquatFrame(landmarks);
    }
  }

  // ════════════════════════════════════════════════════════════════
  // 1. SQUATS FSM
  // ════════════════════════════════════════════════════════════════
  _processSquatFrame(landmarks) {
    const orientation = detectBodyOrientation(landmarks);
    const isSidewise = orientation.isSidewise;

    const rHip = landmarks[MP_KEYPOINTS.RIGHT_HIP];
    const rKnee = landmarks[MP_KEYPOINTS.RIGHT_KNEE];
    const rAnkle = landmarks[MP_KEYPOINTS.RIGHT_ANKLE];

    const lHip = landmarks[MP_KEYPOINTS.LEFT_HIP];
    const lKnee = landmarks[MP_KEYPOINTS.LEFT_KNEE];
    const lAnkle = landmarks[MP_KEYPOINTS.LEFT_ANKLE];

    const rSho = landmarks[MP_KEYPOINTS.RIGHT_SHOULDER];
    const lSho = landmarks[MP_KEYPOINTS.LEFT_SHOULDER];

    const rKneeAngle = calculateAngle2D(rHip, rKnee, rAnkle);
    const lKneeAngle = calculateAngle2D(lHip, lKnee, lAnkle);

    let rawKneeAngle;
    if (isSidewise) {
      const bestSide = getBestSideKeypoints(landmarks);
      rawKneeAngle = calculateAngle2D(bestSide.hip, bestSide.knee, bestSide.ankle);
    } else {
      rawKneeAngle = Math.min(rKneeAngle, lKneeAngle);
    }

    const liveKneeAngle = this.angleSmoother.update(rawKneeAngle);
    this.currentAngle = Math.round(liveKneeAngle);

    const midHip = calculateMidpoint(rHip, lHip);
    const midSho = calculateMidpoint(rSho, lSho);
    const trunkLean = Math.abs(calculateVectorAngle(midHip, midSho));
    const kneeDiff = Math.abs(rKneeAngle - lKneeAngle);

    // Extract per-frame 8-feature vector
    const feat = extractSquatFeatures(landmarks, this.telemetry.minKneeAngle);

    let repCompleted = false;
    let repRejected = false;
    let completedBuffer = [];
    let completedTelemetry = {};

    switch (this.state) {
      case 'READY':
        if (liveKneeAngle < 145.0) {
          this.state = 'DESCENDING';
          this.repBuffer = [feat];
          this.telemetry = this._createFreshTelemetry();
          this.telemetry.minKneeAngle = liveKneeAngle;
          this.telemetry.maxTorsoAngle = trunkLean;
          this.telemetry.maxKneeDiff = kneeDiff;
          this.telemetry.frameCount = 1;
          this.feedbackCue = 'Descending. Track knees over toes.';
        } else {
          this.feedbackCue = isSidewise
            ? 'Side view detected. Stand tall and begin squat descent.'
            : 'Standing tall. Begin your squat descent.';
        }
        break;

      case 'DESCENDING':
        this.repBuffer.push(feat);
        this.telemetry.frameCount++;
        this.telemetry.minKneeAngle = Math.min(this.telemetry.minKneeAngle, liveKneeAngle);
        this.telemetry.maxTorsoAngle = Math.max(this.telemetry.maxTorsoAngle, trunkLean);
        this.telemetry.maxKneeDiff = Math.max(this.telemetry.maxKneeDiff, kneeDiff);

        if (liveKneeAngle <= 118.0) {
          this.state = 'BOTTOM';
          this.telemetry.reachedBottom = true;
          this.feedbackCue = 'Parallel depth reached! Now drive upward.';
        } else if (liveKneeAngle >= 145.0 && this.telemetry.minKneeAngle > 125.0 && this.telemetry.frameCount > 6) {
          // Aborted shallow reversal without reaching depth -> reject without counting (consistent with SquatEngine)
          repRejected = true;
          this.state = 'READY';
          this.repBuffer = [];
          this.telemetry = this._createFreshTelemetry();
          this.feedbackCue = 'Squat too shallow — rep rejected. Squat deeper!';
        } else if (liveKneeAngle >= 120.0 && this.telemetry.minKneeAngle <= 125.0 && this.telemetry.frameCount > 5) {
          // Valid ascent after reaching at least 125°
          this.state = 'ASCENDING';
          this.feedbackCue = 'Ascending. Drive through mid-foot.';
        }
        break;

      case 'BOTTOM':
        this.repBuffer.push(feat);
        this.telemetry.frameCount++;
        this.telemetry.minKneeAngle = Math.min(this.telemetry.minKneeAngle, liveKneeAngle);
        this.telemetry.maxTorsoAngle = Math.max(this.telemetry.maxTorsoAngle, trunkLean);
        this.telemetry.maxKneeDiff = Math.max(this.telemetry.maxKneeDiff, kneeDiff);

        if (liveKneeAngle >= 120.0) {
          this.state = 'ASCENDING';
          this.feedbackCue = 'Ascending. Keep chest proud.';
        }
        break;

      case 'ASCENDING':
        this.repBuffer.push(feat);
        this.telemetry.frameCount++;
        this.telemetry.minKneeAngle = Math.min(this.telemetry.minKneeAngle, liveKneeAngle);
        this.telemetry.maxTorsoAngle = Math.max(this.telemetry.maxTorsoAngle, trunkLean);
        this.telemetry.maxKneeDiff = Math.max(this.telemetry.maxKneeDiff, kneeDiff);

        if (liveKneeAngle >= 145.0) {
          // REP COMPLETED
          repCompleted = true;
          this.repCount++;
          completedBuffer = [...this.repBuffer];
          completedTelemetry = { ...this.telemetry };

          // Reset FSM to READY
          this.state = 'READY';
          this.repBuffer = [];
          this.telemetry = this._createFreshTelemetry();
          this.feedbackCue = 'Squat rep completed!';
        }
        break;
    }

    const depthProgress = Math.max(0.0, Math.min(1.0, (160.0 - liveKneeAngle) / 65.0));

    return {
      repCompleted,
      repRejected,
      repBuffer: completedBuffer,
      repTelemetry: completedTelemetry,
      currentAngle: this.currentAngle,
      depthProgress,
      fsmState: this.state,
      feedbackCue: this.feedbackCue,
    };
  }

  // ════════════════════════════════════════════════════════════════
  // 2. PUSHUPS FSM
  // ════════════════════════════════════════════════════════════════
  _processPushupFrame(landmarks) {
    const rSho = landmarks[MP_KEYPOINTS.RIGHT_SHOULDER];
    const rElb = landmarks[MP_KEYPOINTS.RIGHT_ELBOW];
    const rWri = landmarks[MP_KEYPOINTS.RIGHT_WRIST];

    const lSho = landmarks[MP_KEYPOINTS.LEFT_SHOULDER];
    const lElb = landmarks[MP_KEYPOINTS.LEFT_ELBOW];
    const lWri = landmarks[MP_KEYPOINTS.LEFT_WRIST];

    const rHip = landmarks[MP_KEYPOINTS.RIGHT_HIP];
    const lHip = landmarks[MP_KEYPOINTS.LEFT_HIP];
    const rAnk = landmarks[MP_KEYPOINTS.RIGHT_ANKLE];
    const lAnk = landmarks[MP_KEYPOINTS.LEFT_ANKLE];
    const rKne = landmarks[MP_KEYPOINTS.RIGHT_KNEE];
    const lKne = landmarks[MP_KEYPOINTS.LEFT_KNEE];

    const rArmVis = ((rSho?.visibility ?? 1) + (rElb?.visibility ?? 1) + (rWri?.visibility ?? 1)) / 3.0;
    const lArmVis = ((lSho?.visibility ?? 1) + (lElb?.visibility ?? 1) + (lWri?.visibility ?? 1)) / 3.0;

    const rElbowAngle = calculateAngle2D(rSho, rElb, rWri);
    const lElbowAngle = calculateAngle2D(lSho, lElb, lWri);

    // Profile arm selection: Do NOT use Math.min which picks occluded jitter!
    let liveElbowAngle;
    if (lArmVis > rArmVis + 0.15) {
      liveElbowAngle = lElbowAngle;
    } else if (rArmVis > lArmVis + 0.15) {
      liveElbowAngle = rElbowAngle;
    } else if (Math.abs(rElbowAngle - lElbowAngle) > 40.0) {
      liveElbowAngle = rArmVis >= lArmVis ? rElbowAngle : lElbowAngle;
    } else {
      liveElbowAngle = (rElbowAngle + lElbowAngle) / 2.0;
    }
    liveElbowAngle = this.angleSmoother.update(liveElbowAngle);
    this.currentAngle = Math.round(liveElbowAngle);

    // Spine collinearity (Shoulder-Hip-Ankle or Shoulder-Hip-Knee)
    const rSpineAnk = calculateAngle2D(rSho, rHip, rAnk);
    const lSpineAnk = calculateAngle2D(lSho, lHip, lAnk);
    const rSpineKne = calculateAngle2D(rSho, rHip, rKne);
    const lSpineKne = calculateAngle2D(lSho, lHip, lKne);

    const rSpine = (rAnk?.visibility ?? 1) > 0.45 ? rSpineAnk : rSpineKne;
    const lSpine = (lAnk?.visibility ?? 1) > 0.45 ? lSpineAnk : lSpineKne;
    const spineAngle = (rSpine + lSpine) / 2.0;

    // Check horizontal prone plank posture
    const posture = evaluatePlankPosture(landmarks);

    // If athlete is standing upright, freeze in READY and reject reps
    if (!posture.isPlank && posture.isStanding) {
      this.state = 'READY';
      this.repBuffer = [];
      this.telemetry = this._createFreshTelemetry();
      this.feedbackCue = 'Assume horizontal plank position on the floor to begin.';
      return {
        repCompleted: false,
        repRejected: false,
        repBuffer: [],
        repTelemetry: {
          ...this.telemetry,
          isPlank: false,
          isStanding: true,
        },
        currentAngle: this.currentAngle,
        fsmState: 'READY',
        feedbackCue: this.feedbackCue,
      };
    }

    const feat = extractPushupFeatures(landmarks, this.telemetry.minElbowAngle);

    let repCompleted = false;
    let repRejected = false;
    let completedBuffer = [];
    let completedTelemetry = {};

    switch (this.state) {
      case 'READY':
        if (liveElbowAngle < 138.0) {
          this.state = 'DESCENDING';
          this.repBuffer = [feat];
          this.telemetry = this._createFreshTelemetry();
          this.telemetry.minElbowAngle = liveElbowAngle;
          this.telemetry.minSpineAngle = spineAngle;
          this.telemetry.maxSpineAngle = spineAngle;
          this.telemetry.frameCount = 1;
          this.feedbackCue = 'Lowering chest towards the floor.';
        } else {
          this.feedbackCue = 'Hold high plank lockout to begin.';
        }
        break;

      case 'DESCENDING':
        this.repBuffer.push(feat);
        this.telemetry.frameCount++;
        this.telemetry.minElbowAngle = Math.min(this.telemetry.minElbowAngle, liveElbowAngle);
        this.telemetry.minSpineAngle = Math.min(this.telemetry.minSpineAngle, spineAngle);
        this.telemetry.maxSpineAngle = Math.max(this.telemetry.maxSpineAngle, spineAngle);

        if (liveElbowAngle <= 105.0) {
          this.state = 'BOTTOM';
          this.telemetry.reachedBottom = true;
          this.feedbackCue = 'Target chest depth reached! Push the floor away.';
        } else if (liveElbowAngle >= 135.0 && this.telemetry.minElbowAngle > 122.0 && this.telemetry.frameCount > 4) {
          // Aborted shallow push-up: returned to lockout without reaching depth -> count as INVALID REP
          repCompleted = true;
          this.repCount++;
          this.invalidReps++;
          completedBuffer = [...this.repBuffer];
          completedTelemetry = {
            ...this.telemetry,
            isShallow: true,
            isInvalidRep: true,
            badgeText: 'INCORRECT',
            verdict: 'NEEDS_IMPROVEMENT',
            isPlank: posture.isPlank,
            isStanding: posture.isStanding,
          };
          this.state = 'READY';
          this.repBuffer = [];
          this.telemetry = this._createFreshTelemetry();
          this.feedbackCue = 'Push-up incomplete — counted as invalid rep!';
        } else if (liveElbowAngle >= 118.0 && this.telemetry.minElbowAngle <= 122.0 && this.telemetry.frameCount > 3) {
          // Valid ascent after reaching at least 122°
          this.state = 'ASCENDING';
          this.feedbackCue = 'Pushing back up.';
        }
        break;

      case 'BOTTOM':
        this.repBuffer.push(feat);
        this.telemetry.frameCount++;
        this.telemetry.minElbowAngle = Math.min(this.telemetry.minElbowAngle, liveElbowAngle);
        this.telemetry.minSpineAngle = Math.min(this.telemetry.minSpineAngle, spineAngle);
        this.telemetry.maxSpineAngle = Math.max(this.telemetry.maxSpineAngle, spineAngle);

        if (liveElbowAngle >= 118.0) {
          this.state = 'ASCENDING';
          this.feedbackCue = 'Ascending. Keep hips in line with shoulders.';
        }
        break;

      case 'ASCENDING':
        this.repBuffer.push(feat);
        this.telemetry.frameCount++;
        this.telemetry.minElbowAngle = Math.min(this.telemetry.minElbowAngle, liveElbowAngle);
        this.telemetry.minSpineAngle = Math.min(this.telemetry.minSpineAngle, spineAngle);
        this.telemetry.maxSpineAngle = Math.max(this.telemetry.maxSpineAngle, spineAngle);

        if (liveElbowAngle >= 135.0) {
          // REP COMPLETED
          repCompleted = true;
          this.repCount++;
          completedBuffer = [...this.repBuffer];
          completedTelemetry = {
            ...this.telemetry,
            isPlank: posture.isPlank,
            isStanding: posture.isStanding,
          };

          this.state = 'READY';
          this.repBuffer = [];
          this.telemetry = this._createFreshTelemetry();
          this.feedbackCue = 'Push-up rep completed!';
        }
        break;
    }

    const depthProgress = Math.max(0.0, Math.min(1.0, (155.0 - liveElbowAngle) / 65.0));

    return {
      repCompleted,
      repRejected,
      repBuffer: completedBuffer,
      repTelemetry: completedTelemetry,
      currentAngle: this.currentAngle,
      depthProgress,
      fsmState: this.state,
      feedbackCue: this.feedbackCue,
    };
  }

  // ════════════════════════════════════════════════════════════════
  // 3. SITUPS FSM
  // ════════════════════════════════════════════════════════════════
  _processSitupFrame(landmarks) {
    const orientation = detectBodyOrientation(landmarks);
    const isSidewise = orientation.isSidewise;

    const rSho = landmarks[MP_KEYPOINTS.RIGHT_SHOULDER];
    const lSho = landmarks[MP_KEYPOINTS.LEFT_SHOULDER];
    const rHip = landmarks[MP_KEYPOINTS.RIGHT_HIP];
    const lHip = landmarks[MP_KEYPOINTS.LEFT_HIP];

    let rawTrunkFlexion;
    if (isSidewise) {
      const bestSide = getBestSideKeypoints(landmarks);
      rawTrunkFlexion = Math.abs(calculateVectorAngle(bestSide.hip, bestSide.shoulder));
    } else {
      const midHip = calculateMidpoint(rHip, lHip);
      const midSho = calculateMidpoint(rSho, lSho);
      rawTrunkFlexion = Math.abs(calculateVectorAngle(midHip, midSho));
    }

    const trunkFlexion = this.angleSmoother.update(rawTrunkFlexion);
    this.currentAngle = Math.round(trunkFlexion);

    // Normalized rise progress between flat (20°) and upright (60°)
    const riseProgress = Math.max(0.0, Math.min(1.0, (trunkFlexion - 20.0) / 40.0));
    const feat = extractSitupFeatures(landmarks, riseProgress);

    let repCompleted = false;
    let repRejected = false;
    let completedBuffer = [];
    let completedTelemetry = {};

    switch (this.state) {
      case 'START':
        if (trunkFlexion > 28.0) {
          this.state = 'ASCENDING';
          this.repBuffer = [feat];
          this.telemetry = this._createFreshTelemetry();
          this.telemetry.maxTrunkFlexion = trunkFlexion;
          this.telemetry.minTrunkFlexion = trunkFlexion;
          this.telemetry.frameCount = 1;
          this.feedbackCue = 'Curling torso upward.';
        } else {
          this.feedbackCue = isSidewise
            ? 'Side view detected. Lie flat on mat to start sit-up.'
            : 'Lie flat on mat to start sit-up.';
        }
        break;

      case 'ASCENDING':
        this.repBuffer.push(feat);
        this.telemetry.frameCount++;
        this.telemetry.maxTrunkFlexion = Math.max(this.telemetry.maxTrunkFlexion, trunkFlexion);
        this.telemetry.minTrunkFlexion = Math.min(this.telemetry.minTrunkFlexion, trunkFlexion);

        if (trunkFlexion >= 55.0) {
          this.state = 'TOP_VERTICAL';
          this.telemetry.reachedBottom = true; // signifies top reached
          this.feedbackCue = 'Upright position reached! Lower slowly back to mat.';
        } else if (trunkFlexion <= 22.0 && this.telemetry.frameCount > 6) {
          // Aborted situp (fell back before reaching top) -> count as INVALID REP
          repCompleted = true;
          this.repCount++;
          this.invalidReps++;
          completedBuffer = [...this.repBuffer];
          completedTelemetry = {
            ...this.telemetry,
            isShallow: true,
            isInvalidRep: true,
            badgeText: 'INCORRECT',
            verdict: 'NEEDS_IMPROVEMENT',
          };
          this.state = 'START';
          this.repBuffer = [];
          this.telemetry = this._createFreshTelemetry();
          this.feedbackCue = 'Incomplete sit-up — counted as invalid rep!';
        }
        break;

      case 'TOP_VERTICAL':
        this.repBuffer.push(feat);
        this.telemetry.frameCount++;
        this.telemetry.maxTrunkFlexion = Math.max(this.telemetry.maxTrunkFlexion, trunkFlexion);

        if (trunkFlexion < 48.0) {
          this.state = 'DESCENDING';
          this.feedbackCue = 'Lowering shoulders back to mat.';
        }
        break;

      case 'DESCENDING':
        this.repBuffer.push(feat);
        this.telemetry.frameCount++;
        this.telemetry.minTrunkFlexion = Math.min(this.telemetry.minTrunkFlexion, trunkFlexion);

        if (trunkFlexion <= 25.0) {
          // REP COMPLETED
          repCompleted = true;
          this.repCount++;
          completedBuffer = [...this.repBuffer];
          completedTelemetry = { ...this.telemetry };

          this.state = 'START';
          this.repBuffer = [];
          this.telemetry = this._createFreshTelemetry();
          this.feedbackCue = 'Sit-up rep completed!';
        }
        break;
    }

    return {
      repCompleted,
      repRejected,
      repBuffer: completedBuffer,
      repTelemetry: completedTelemetry,
      currentAngle: this.currentAngle,
      depthProgress: riseProgress,
      fsmState: this.state,
      feedbackCue: this.feedbackCue,
    };
  }

  // ════════════════════════════════════════════════════════════════
  // 4. PARTIAL CURL-UP FSM (30° Trunk Flexion & 90° Knees)
  // ════════════════════════════════════════════════════════════════
  _processPartialCurlUpFrame(landmarks) {
    const orientation = detectBodyOrientation(landmarks);
    const isSidewise = orientation.isSidewise;

    const rSho = landmarks[MP_KEYPOINTS.RIGHT_SHOULDER];
    const lSho = landmarks[MP_KEYPOINTS.LEFT_SHOULDER];
    const rHip = landmarks[MP_KEYPOINTS.RIGHT_HIP];
    const lHip = landmarks[MP_KEYPOINTS.LEFT_HIP];
    const rKnee = landmarks[MP_KEYPOINTS.RIGHT_KNEE];
    const lKnee = landmarks[MP_KEYPOINTS.LEFT_KNEE];
    const rAnk = landmarks[MP_KEYPOINTS.RIGHT_ANKLE];
    const lAnk = landmarks[MP_KEYPOINTS.LEFT_ANKLE];

    let rawTrunkFlexion;
    let meanKneeAngle;
    if (isSidewise) {
      const bestSide = getBestSideKeypoints(landmarks);
      rawTrunkFlexion = Math.abs(calculateVectorAngle(bestSide.hip, bestSide.shoulder));
      meanKneeAngle = calculateAngle2D(bestSide.hip, bestSide.knee, bestSide.ankle);
    } else {
      const midHip = calculateMidpoint(rHip, lHip);
      const midSho = calculateMidpoint(rSho, lSho);
      rawTrunkFlexion = Math.abs(calculateVectorAngle(midHip, midSho));
      const rKneeAngle = calculateAngle2D(rHip, rKnee, rAnk);
      const lKneeAngle = calculateAngle2D(lHip, lKnee, lAnk);
      meanKneeAngle = (rKneeAngle + lKneeAngle) / 2.0;
    }

    const trunkFlexion = this.angleSmoother.update(rawTrunkFlexion);
    this.currentAngle = Math.round(trunkFlexion);

    let repCompleted = false;
    let repRejected = false;
    let completedBuffer = [];
    let completedTelemetry = {};

    switch (this.state) {
      case 'READY':
      case 'START':
        if (trunkFlexion > 18.0) {
          this.state = 'CURLING';
          this.telemetry = this._createFreshTelemetry();
          this.telemetry.maxCurlFlexion = trunkFlexion;
          this.telemetry.frameCount = 1;
          this.feedbackCue = 'Curling trunk smoothly towards 30°. Keep knees at 90°.';
        } else {
          this.feedbackCue = isSidewise
            ? 'Side view detected. Lying flat. Ensure knees are bent at ~90°.'
            : 'Lying flat. Ensure knees are bent at ~90°.';
        }
        break;

      case 'CURLING':
        this.telemetry.frameCount++;
        this.telemetry.maxCurlFlexion = Math.max(this.telemetry.maxCurlFlexion, trunkFlexion);

        if (trunkFlexion >= 28.0) {
          this.state = 'HOLD_TOP';
          this.telemetry.reachedBottom = true;
          this.feedbackCue = '30° target trunk flexion reached! Lower smoothly back.';
        } else if (trunkFlexion <= 12.0 && this.telemetry.frameCount > 6) {
          // Aborted curl-up -> count as INVALID REP
          repCompleted = true;
          this.repCount++;
          this.invalidReps++;
          completedBuffer = [...this.repBuffer];
          completedTelemetry = {
            ...this.telemetry,
            maxTrunkFlexion: this.telemetry.maxCurlFlexion,
            isShallow: true,
            isInvalidRep: true,
            badgeText: 'INCORRECT',
            verdict: 'NEEDS_IMPROVEMENT',
          };
          this.state = 'START';
          this.repBuffer = [];
          this.telemetry = this._createFreshTelemetry();
          this.feedbackCue = 'Curl-up too shallow — counted as invalid rep!';
        }
        break;

      case 'HOLD_TOP':
        this.telemetry.frameCount++;
        this.telemetry.maxCurlFlexion = Math.max(this.telemetry.maxCurlFlexion, trunkFlexion);

        if (trunkFlexion < 24.0) {
          this.state = 'LOWERING';
          this.feedbackCue = 'Lowering shoulders back to mat.';
        }
        break;

      case 'LOWERING':
        this.telemetry.frameCount++;
        if (trunkFlexion <= 15.0) {
          repCompleted = true;
          this.repCount++;
          completedTelemetry = {
            ...this.telemetry,
            maxTrunkFlexion: this.telemetry.maxCurlFlexion,
            meanKneeAngle,
          };
          this.state = 'START';
          this.telemetry = this._createFreshTelemetry();
          this.feedbackCue = 'Partial curl-up rep completed!';
        }
        break;
    }

    const curlProgress = Math.max(0.0, Math.min(1.0, (trunkFlexion - 12.0) / 16.0));

    return {
      repCompleted,
      repRejected,
      repBuffer: completedBuffer,
      repTelemetry: completedTelemetry,
      currentAngle: this.currentAngle,
      depthProgress: curlProgress,
      fsmState: this.state,
      feedbackCue: this.feedbackCue,
    };
  }

  // ════════════════════════════════════════════════════════════════
  // 5. PLANK HOLD & SPINE ALIGNMENT
  // ════════════════════════════════════════════════════════════════
  _processPlankFrame(landmarks, timestamp = Date.now(), frameDims = null) {
    const orientation = detectBodyOrientation(landmarks, frameDims);
    const isSidewise = orientation.isSidewise;
    const sc = (lm) => scalePointForAspect(lm, frameDims);

    const rSho = landmarks[MP_KEYPOINTS.RIGHT_SHOULDER];
    const lSho = landmarks[MP_KEYPOINTS.LEFT_SHOULDER];
    const rHip = landmarks[MP_KEYPOINTS.RIGHT_HIP];
    const lHip = landmarks[MP_KEYPOINTS.LEFT_HIP];
    const rAnk = landmarks[MP_KEYPOINTS.RIGHT_ANKLE];
    const lAnk = landmarks[MP_KEYPOINTS.LEFT_ANKLE];
    const rKne = landmarks[MP_KEYPOINTS.RIGHT_KNEE];
    const lKne = landmarks[MP_KEYPOINTS.LEFT_KNEE];

    const getVis = (lm) => (typeof lm?.visibility === 'number' ? lm.visibility : 1.0);
    const isLegPointValid = (lm) =>
      lm &&
      typeof lm.x === 'number' &&
      typeof lm.y === 'number' &&
      getVis(lm) > 0.35 &&
      lm.x >= 0.03 &&
      lm.x <= 0.97 &&
      lm.y >= 0.03 &&
      lm.y <= 0.97;

    const rLeg = isLegPointValid(rAnk) ? rAnk : (isLegPointValid(rKne) ? rKne : rHip);
    const lLeg = isLegPointValid(lAnk) ? lAnk : (isLegPointValid(lKne) ? lKne : lHip);

    let rawSpineAngle;
    if (isSidewise) {
      const bestSide = getBestSideKeypoints(landmarks);
      const legPt = isLegPointValid(bestSide.ankle)
        ? bestSide.ankle
        : (isLegPointValid(bestSide.knee) ? bestSide.knee : bestSide.hip);
      rawSpineAngle = calculateAngle2D(sc(bestSide.shoulder), sc(bestSide.hip), sc(legPt));
    } else {
      const rSpine = calculateAngle2D(sc(rSho), sc(rHip), sc(rLeg));
      const lSpine = calculateAngle2D(sc(lSho), sc(lHip), sc(lLeg));
      rawSpineAngle = (rSpine + lSpine) / 2.0;
    }

    const spineAngle = this.angleSmoother.update(rawSpineAngle);
    this.currentAngle = Math.round(spineAngle);

    // Evaluate global prone horizontal posture vs standing upright
    const posture = evaluatePlankPosture(landmarks, frameDims);
    const isHorizPlank = !!(posture && posture.isPlank);

    // Check vertical hip deviation using validated per-side leg points
    // (never average off-screen/low-visibility ankles into the alignment line).
    const shoX = ((rSho?.x ?? 0.5) + (lSho?.x ?? 0.5)) / 2.0;
    const shoY = ((rSho?.y ?? 0.3) + (lSho?.y ?? 0.3)) / 2.0;
    const hipX = ((rHip?.x ?? 0.5) + (lHip?.x ?? 0.5)) / 2.0;
    const hipY = ((rHip?.y ?? 0.6) + (lHip?.y ?? 0.6)) / 2.0;
    const legX = ((rLeg?.x ?? hipX) + (lLeg?.x ?? hipX)) / 2.0;
    const legY = ((rLeg?.y ?? hipY) + (lLeg?.y ?? hipY)) / 2.0;

    const dxSpan = legX - shoX;
    let dyDeviation = 0;
    if (Math.abs(dxSpan) > 0.10) {
      const t = Math.max(0.1, Math.min(0.9, (hipX - shoX) / dxSpan));
      const lineY = shoY + t * (legY - shoY);
      dyDeviation = hipY - lineY; // In screen space (y increases downward): + is sagging toward floor, - is piking toward ceiling
    }

    // Determine if form is proper:
    // Prone on floor, spine angle >= 140°, and hips not sagging (dyDeviation > 0.10) or piking (dyDeviation < -0.10)
    const isPike = dyDeviation < -0.10 || (spineAngle < 140.0 && dyDeviation < -0.04);
    const isSag = dyDeviation > 0.10 || (spineAngle < 140.0 && dyDeviation >= 0.04);
    const isProperHold = isHorizPlank && spineAngle >= 140.0 && !isPike && !isSag;

    const now = typeof timestamp === 'number' ? timestamp : Date.now();
    // Delta time in milliseconds (capped at 500ms to prevent jumps on backgrounding/lag)
    const dt = this.lastPlankFrameTime ? Math.min(Math.max(0, now - this.lastPlankFrameTime), 500) : 0;
    this.lastPlankFrameTime = now;

    if (isProperHold) {
      this.properHoldMs += dt;
      this.isPlankProper = true;
      this.state = 'HOLDING';
    } else {
      this.isPlankProper = false;
      if (!isHorizPlank) {
        this.state = 'ALIGN_BODY';
      } else if (isPike) {
        this.state = 'PIKE';
      } else if (isSag) {
        this.state = 'SAG';
      } else {
        this.state = 'ADJUST';
      }
    }

    this.properHoldSeconds = this.properHoldMs / 1000.0;
    this.holdDurationSec = Math.floor(this.properHoldSeconds);
    this.repCount = this.holdDurationSec; // Hold seconds as score
    this.validReps = this.holdDurationSec;
    this.invalidReps = 0;

    if (isProperHold) {
      this.feedbackCue = `Proper hold: ${this.holdDurationSec}s · Straight spine alignment.`;
    } else if (this.state === 'ALIGN_BODY') {
      this.feedbackCue = isSidewise
        ? 'Side view detected. Get into forearm plank position on floor to begin.'
        : 'Get into forearm plank position on floor to begin.';
    } else if (this.state === 'SAG') {
      this.feedbackCue = 'Hips sagging! Tighten core & lift hips to resume timer.';
    } else if (this.state === 'PIKE') {
      this.feedbackCue = 'Hips piked too high! Lower hips into flat line to resume timer.';
    } else {
      this.feedbackCue = 'Lock in straight plank line to start timer.';
    }

    const spineAlignment = isProperHold
      ? Math.max(0.0, Math.min(1.0, 1.0 - Math.abs(180.0 - spineAngle) / 30.0))
      : 0.1;

    return {
      repCompleted: false,
      repRejected: false,
      repBuffer: [],
      repTelemetry: {
        spineAngle,
        holdDurationSec: this.holdDurationSec,
        properHoldSeconds: this.properHoldSeconds,
        properHoldMs: this.properHoldMs,
        isProperHold,
        isSidewise,
        postureVerdict: isProperHold ? 'PROPER' : this.state,
      },
      currentAngle: this.currentAngle,
      depthProgress: spineAlignment,
      fsmState: isProperHold ? 'PROPER' : this.state,
      feedbackCue: this.feedbackCue,
      isProperHold,
      properHoldSeconds: this.properHoldSeconds,
      holdDurationSec: this.holdDurationSec,
    };
  }

  // ════════════════════════════════════════════════════════════════
  // 6. LUNGES FSM
  // ════════════════════════════════════════════════════════════════
  _processLungeFrame(landmarks) {
    const orientation = detectBodyOrientation(landmarks);
    const isSidewise = orientation.isSidewise;

    const rHip = landmarks[MP_KEYPOINTS.RIGHT_HIP];
    const rKnee = landmarks[MP_KEYPOINTS.RIGHT_KNEE];
    const rAnk = landmarks[MP_KEYPOINTS.RIGHT_ANKLE];
    const lHip = landmarks[MP_KEYPOINTS.LEFT_HIP];
    const lKnee = landmarks[MP_KEYPOINTS.LEFT_KNEE];
    const lAnk = landmarks[MP_KEYPOINTS.LEFT_ANKLE];

    const rKneeAngle = calculateAngle2D(rHip, rKnee, rAnk);
    const lKneeAngle = calculateAngle2D(lHip, lKnee, lAnk);
    const rVis = Math.min(rHip?.visibility ?? 1, rKnee?.visibility ?? 1, rAnk?.visibility ?? 1);
    const lVis = Math.min(lHip?.visibility ?? 1, lKnee?.visibility ?? 1, lAnk?.visibility ?? 1);
    // In lunges, either leg can be the lead bending leg; pick whichever visible leg bends deeper
    let rawLeadKnee;
    if (rVis >= 0.4 && lVis >= 0.4) {
      rawLeadKnee = Math.min(rKneeAngle, lKneeAngle);
    } else if (rVis >= 0.4) {
      rawLeadKnee = rKneeAngle;
    } else if (lVis >= 0.4) {
      rawLeadKnee = lKneeAngle;
    } else {
      const bestSide = getBestSideKeypoints(landmarks);
      rawLeadKnee = calculateAngle2D(bestSide.hip, bestSide.knee, bestSide.ankle);
    }
    const leadKnee = this.angleSmoother.update(rawLeadKnee);
    this.currentAngle = Math.round(leadKnee);

    const feat = extractLungeFeatures(landmarks, this.telemetry.minKneeAngle);

    let repCompleted = false;
    let repRejected = false;
    let completedBuffer = [];
    let completedTelemetry = {};

    switch (this.state) {
      case 'READY':
      case 'START':
        if (leadKnee < 145.0) {
          this.state = 'DESCENDING';
          this.repBuffer = [feat];
          this.telemetry = this._createFreshTelemetry();
          this.telemetry.minKneeAngle = leadKnee;
          this.telemetry.frameCount = 1;
          this.feedbackCue = 'Stepping into lunge. Lower back knee smoothly.';
        } else {
          this.feedbackCue = isSidewise
            ? 'Side view detected. Stand tall. Step forward into lunge.'
            : 'Stand tall. Step forward into lunge.';
        }
        break;

      case 'DESCENDING':
        this.repBuffer.push(feat);
        this.telemetry.frameCount++;
        this.telemetry.minKneeAngle = Math.min(this.telemetry.minKneeAngle, leadKnee);

        if (leadKnee <= 118.0) {
          this.state = 'BOTTOM';
          this.telemetry.reachedBottom = true;
          this.feedbackCue = 'Lunge depth achieved (90°)! Drive off front heel.';
        } else if (leadKnee >= 145.0 && this.telemetry.minKneeAngle > 120.0 && this.telemetry.frameCount >= 2) {
          // Aborted shallow lunge: reversed to lockout before reaching depth -> reject without counting
          repRejected = true;
          this.state = 'READY';
          this.repBuffer = [];
          this.telemetry = this._createFreshTelemetry();
          this.feedbackCue = 'Lunge too shallow — rep rejected!';
        } else if (leadKnee >= 125.0 && this.telemetry.frameCount > 4) {
          this.state = 'ASCENDING';
        }
        break;

      case 'BOTTOM':
        this.repBuffer.push(feat);
        this.telemetry.frameCount++;
        this.telemetry.minKneeAngle = Math.min(this.telemetry.minKneeAngle, leadKnee);

        if (leadKnee >= 125.0) {
          this.state = 'ASCENDING';
          this.feedbackCue = 'Pushing back to starting position.';
        }
        break;

      case 'ASCENDING':
        this.repBuffer.push(feat);
        this.telemetry.frameCount++;

        if (leadKnee >= 145.0) {
          if (this.telemetry.reachedBottom && this.telemetry.frameCount >= 3) {
            repCompleted = true;
            this.repCount++;
            completedBuffer = [...this.repBuffer];
            completedTelemetry = { ...this.telemetry };
            this.state = 'READY';
            this.repBuffer = [];
            this.telemetry = this._createFreshTelemetry();
            this.feedbackCue = 'Lunge repetition completed!';
          } else {
            // Did not reach bottom depth -> count as INVALID REP
            repCompleted = true;
            this.repCount++;
            this.invalidReps++;
            completedBuffer = [...this.repBuffer];
            completedTelemetry = {
              ...this.telemetry,
              isShallow: true,
              isInvalidRep: true,
              badgeText: 'INCORRECT',
              verdict: 'NEEDS_IMPROVEMENT',
            };
            this.state = 'READY';
            this.repBuffer = [];
            this.telemetry = this._createFreshTelemetry();
            this.feedbackCue = 'Lunge incomplete — counted as invalid rep!';
          }
        }
        break;
    }

    const depthProgress = Math.max(0.0, Math.min(1.0, (155.0 - leadKnee) / 65.0));

    return {
      repCompleted,
      repRejected,
      repBuffer: completedBuffer,
      repTelemetry: completedTelemetry,
      currentAngle: this.currentAngle,
      depthProgress,
      fsmState: this.state,
      feedbackCue: this.feedbackCue,
    };
  }

  // ════════════════════════════════════════════════════════════════
  // 7. JUMPING JACKS FSM
  // ════════════════════════════════════════════════════════════════
  _processJumpingJackFrame(landmarks) {
    const orientation = detectBodyOrientation(landmarks);
    const isSidewise = orientation.isSidewise;

    const rWri = landmarks[MP_KEYPOINTS.RIGHT_WRIST];
    const lWri = landmarks[MP_KEYPOINTS.LEFT_WRIST];
    const rAnk = landmarks[MP_KEYPOINTS.RIGHT_ANKLE];
    const lAnk = landmarks[MP_KEYPOINTS.LEFT_ANKLE];
    const rSho = landmarks[MP_KEYPOINTS.RIGHT_SHOULDER];
    const lSho = landmarks[MP_KEYPOINTS.LEFT_SHOULDER];
    const rHip = landmarks[MP_KEYPOINTS.RIGHT_HIP];
    const lHip = landmarks[MP_KEYPOINTS.LEFT_HIP];

    let armElevation;
    let stanceMetric;

    if (isSidewise) {
      const bestSide = getBestSideKeypoints(landmarks);
      armElevation = calculateAngle2D(bestSide.hip, bestSide.shoulder, bestSide.wrist);
      const rawAnkleDist = calculateDistance(rAnk, lAnk, 640);
      stanceMetric = this.angleSmoother.update(rawAnkleDist);
    } else {
      const rArmAngle = calculateAngle2D(rHip, rSho, rWri);
      const lArmAngle = calculateAngle2D(lHip, lSho, lWri);
      armElevation = (rArmAngle + lArmAngle) / 2.0;
      const rawAnkleDist = calculateDistance(rAnk, lAnk, 640);
      stanceMetric = this.angleSmoother.update(rawAnkleDist);
    }

    this.currentAngle = Math.round(armElevation);
    const feat = extractJumpingJackFeatures(landmarks);

    let repCompleted = false;
    let repRejected = false;
    let completedBuffer = [];
    let completedTelemetry = {};

    switch (this.state) {
      case 'READY':
      case 'START':
        if (armElevation > 55.0 || stanceMetric > 100.0) {
          this.state = 'JUMPING_OUT';
          this.repBuffer = [feat];
          this.telemetry = this._createFreshTelemetry();
          this.telemetry.frameCount = 1;
          this.feedbackCue = 'Jumping out — bring arms overhead!';
        } else {
          this.feedbackCue = isSidewise
            ? 'Side view detected. Stand with feet together, arms at sides.'
            : 'Feet together, arms at sides.';
        }
        break;

      case 'JUMPING_OUT':
        this.repBuffer.push(feat);
        this.telemetry.frameCount++;

        // Arms reach overhead peak
        if (armElevation >= (isSidewise ? 132.0 : 138.0)) {
          this.state = 'OVERHEAD_PEAK';
          this.telemetry.reachedBottom = true;
          this.feedbackCue = 'Overhead peak reached! Return feet together.';
        } else if (armElevation < 48.0 && this.telemetry.frameCount >= 5) {
          // Closed arms before reaching overhead -> count as INVALID REP
          repCompleted = true;
          this.repCount++;
          this.invalidReps++;
          completedBuffer = [...this.repBuffer];
          completedTelemetry = {
            ...this.telemetry,
            isShallow: true,
            isInvalidRep: true,
            badgeText: 'INCORRECT',
            verdict: 'NEEDS_IMPROVEMENT',
          };
          this.state = 'READY';
          this.repBuffer = [];
          this.telemetry = this._createFreshTelemetry();
          this.feedbackCue = 'Incomplete jumping jack — counted as invalid rep!';
        }
        break;

      case 'OVERHEAD_PEAK':
      case 'RETURNING':
        this.repBuffer.push(feat);
        this.telemetry.frameCount++;

        if (armElevation <= 50.0) {
          if (this.telemetry.reachedBottom && this.telemetry.frameCount >= 3) {
            repCompleted = true;
            this.repCount++;
            completedBuffer = [...this.repBuffer];
            completedTelemetry = { ...this.telemetry };
            this.state = 'READY';
            this.repBuffer = [];
            this.telemetry = this._createFreshTelemetry();
            this.feedbackCue = 'Jumping jack completed!';
          } else {
            // Did not reach peak -> count as INVALID REP
            repCompleted = true;
            this.repCount++;
            this.invalidReps++;
            completedBuffer = [...this.repBuffer];
            completedTelemetry = {
              ...this.telemetry,
              isShallow: true,
              isInvalidRep: true,
              badgeText: 'INCORRECT',
              verdict: 'NEEDS_IMPROVEMENT',
            };
            this.state = 'READY';
            this.repBuffer = [];
            this.telemetry = this._createFreshTelemetry();
            this.feedbackCue = 'Incomplete jumping jack — counted as invalid rep!';
          }
        }
        break;
    }

    const ankleDist = stanceMetric;
    const wristDist = calculateDistance(rWri, lWri, 640);
    const depthProgress = Math.max(0.0, Math.min(1.0, Math.max((ankleDist - 70.0) / 70.0, (wristDist - 120.0) / 120.0)));

    return {
      repCompleted,
      repRejected,
      repBuffer: completedBuffer,
      repTelemetry: completedTelemetry,
      currentAngle: this.currentAngle,
      depthProgress,
      fsmState: this.state,
      feedbackCue: this.feedbackCue,
    };
  }

  // ════════════════════════════════════════════════════════════════
  // 8. VERTICAL JUMP (Kinemotion CMJ Engine: Flight-Time Physics)
  // ════════════════════════════════════════════════════════════════
  _processVerticalJumpFrame(landmarks, timestamp = Date.now()) {
    if (!this.verticalJumpEngine) {
      this.verticalJumpEngine = new VerticalJumpEngine();
    }

    const telemetry = this.verticalJumpEngine.update(landmarks, timestamp);

    let repCompleted = false;
    let completedTelemetry = {};

    this.state = telemetry.phase;
    this.currentAngle = telemetry.jumpHeightCm > 0 ? telemetry.jumpHeightCm : telemetry.kneeAngle;
    this.feedbackCue = telemetry.feedback;

    if (telemetry.repResult) {
      repCompleted = true;
      this.repCount = telemetry.jumpHeightCm;
      if (telemetry.repResult.correct) {
        this.validReps++;
      } else {
        this.invalidReps++;
      }
      completedTelemetry = {
        ...telemetry.repResult,
        jumpHeightCm: telemetry.jumpHeightCm,
        jumpHeightMeters: telemetry.jumpHeightM,
      };
      this.telemetry.jumpHeightCm = telemetry.jumpHeightCm;
    }

    return {
      repCompleted,
      repRejected: false,
      repBuffer: [],
      repTelemetry: completedTelemetry,
      currentAngle: this.currentAngle,
      depthProgress: telemetry.depthProgress,
      fsmState: this.state,
      feedbackCue: this.feedbackCue,
      jumpHeightCm: telemetry.jumpHeightCm,
      bestHeightCm: telemetry.bestHeightCm,
      flightTimeMs: telemetry.flightTimeMs,
      peakPowerWatts: telemetry.peakPowerWatts,
      isSidewise: telemetry.isSidewise,
      orientation: telemetry.isSidewise ? `Side View (${telemetry.facingSide})` : 'Front View',
    };
  }

  // ════════════════════════════════════════════════════════════════
  // 9. STANDING LONG JUMP (Takeoff -> Landing Distance cm)
  // ════════════════════════════════════════════════════════════════
  _processStandingLongJumpFrame(landmarks, timestamp = Date.now()) {
    if (!this.broadJumpEngine) {
      this.broadJumpEngine = new StandingBroadJumpEngine();
    }

    const telemetry = this.broadJumpEngine.update(landmarks, timestamp);

    let repCompleted = false;
    let completedTelemetry = {};

    this.state = telemetry.phase;
    this.currentAngle = telemetry.jumpDistanceCm > 0 ? telemetry.jumpDistanceCm : telemetry.kneeAngle;
    this.feedbackCue = telemetry.feedback;

    if (telemetry.repResult) {
      repCompleted = true;
      this.repCount = telemetry.jumpDistanceCm;
      if (telemetry.repResult.correct) {
        this.validReps++;
      } else {
        this.invalidReps++;
      }
      completedTelemetry = {
        ...telemetry.repResult,
        jumpDistanceCm: telemetry.jumpDistanceCm,
        jumpDistanceMeters: telemetry.jumpDistanceMeters,
      };
      this.telemetry.jumpDisplacementCm = telemetry.jumpDistanceCm;
    }

    return {
      repCompleted,
      repRejected: false,
      repBuffer: [],
      repTelemetry: completedTelemetry,
      currentAngle: this.currentAngle,
      depthProgress: telemetry.depthProgress,
      fsmState: this.state,
      feedbackCue: this.feedbackCue,
    };
  }

  // ════════════════════════════════════════════════════════════════
  // 10. SINGLE-LEG BALANCE (Flamingo Stance Hold & Sway)
  // ════════════════════════════════════════════════════════════════
  _processSingleLegBalanceFrame(landmarks) {
    const rAnk = landmarks[MP_KEYPOINTS.RIGHT_ANKLE];
    const lAnk = landmarks[MP_KEYPOINTS.LEFT_ANKLE];
    const ankleDiffY = Math.abs(rAnk.y - lAnk.y);

    const isOneFootUp = ankleDiffY > 0.08;
    const now = Date.now();

    if (isOneFootUp) {
      if (!this.holdTimerStart) {
        this.holdTimerStart = now;
        this.state = 'BALANCING';
      }
      this.holdDurationSec = Math.floor((now - this.holdTimerStart) / 1000);
      this.repCount = this.holdDurationSec;
      this.currentAngle = Math.round(ankleDiffY * 100);
      this.feedbackCue = `Balancing steadily · ${this.holdDurationSec}s · Maintain core focus.`;
    } else {
      this.holdTimerStart = null;
      this.state = 'FOOT_DOWN';
      this.feedbackCue = 'Lift one foot off floor to start balance timer.';
    }

    return {
      repCompleted: false,
      repRejected: false,
      repBuffer: [],
      repTelemetry: { holdDurationSec: this.holdDurationSec },
      currentAngle: this.currentAngle,
      fsmState: this.state,
      feedbackCue: this.feedbackCue,
    };
  }

  // ════════════════════════════════════════════════════════════════
  // 11. SIT & REACH (Flexibility past toes cm)
  // ════════════════════════════════════════════════════════════════
  _processFlexibilityFrame(landmarks) {
    const rWri = landmarks[MP_KEYPOINTS.RIGHT_WRIST];
    const rAnk = landmarks[MP_KEYPOINTS.RIGHT_ANKLE];
    const reachDisplacement = (rWri.x - rAnk.x);
    const reachCm = Math.round(reachDisplacement * 100);
    this.currentAngle = reachCm;
    this.repCount = Math.max(0, reachCm + 15);

    this.feedbackCue = `Sit & Reach: ${reachCm > 0 ? '+' : ''}${reachCm} cm past toes. Keep knees locked!`;

    return {
      repCompleted: false,
      repRejected: false,
      repBuffer: [],
      repTelemetry: { reachCm },
      currentAngle: this.currentAngle,
      fsmState: 'STRETCH',
      feedbackCue: this.feedbackCue,
    };
  }

  // ════════════════════════════════════════════════════════════════
  // 12. SHOULDER MOBILITY (Fingertip overlap behind back cm)
  // ════════════════════════════════════════════════════════════════
  _processShoulderMobilityFrame(landmarks) {
    const rWri = landmarks[MP_KEYPOINTS.RIGHT_WRIST];
    const lWri = landmarks[MP_KEYPOINTS.LEFT_WRIST];
    const distPx = calculateDistance(rWri, lWri, 640);
    const gapCm = Math.round(distPx * 0.15);
    this.currentAngle = gapCm;

    this.feedbackCue = `Fingertip separation: ${gapCm} cm. Reach arms closer behind back.`;

    return {
      repCompleted: false,
      repRejected: false,
      repBuffer: [],
      repTelemetry: { gapCm },
      currentAngle: this.currentAngle,
      fsmState: 'REACH',
      feedbackCue: this.feedbackCue,
    };
  }

  // ════════════════════════════════════════════════════════════════
  // 13. LATERAL MOVEMENT (Bounding Line Crossings)
  // ════════════════════════════════════════════════════════════════
  _processLateralMovementFrame(landmarks) {
    const rAnk = landmarks[MP_KEYPOINTS.RIGHT_ANKLE];
    const lAnk = landmarks[MP_KEYPOINTS.LEFT_ANKLE];
    const midX = (rAnk.x + lAnk.x) / 2.0;

    let repCompleted = false;
    let completedTelemetry = {};

    if (midX < 0.40 && this.state !== 'LEFT') {
      this.state = 'LEFT';
      this.repCount++;
      repCompleted = true;
      this.feedbackCue = 'Left boundary crossed! Now spring right.';
    } else if (midX > 0.60 && this.state !== 'RIGHT') {
      this.state = 'RIGHT';
      this.repCount++;
      repCompleted = true;
      this.feedbackCue = 'Right boundary crossed! Push back left.';
    }

    return {
      repCompleted,
      repRejected: false,
      repBuffer: [],
      repTelemetry: { touches: this.repCount },
      currentAngle: Math.round(midX * 100),
      fsmState: this.state,
      feedbackCue: this.feedbackCue,
    };
  }

  _processSprintFrame(landmarks, timestamp = Date.now()) {
    if (!this.runningGaitEngine) {
      this.runningGaitEngine = new RunningGaitEngine({ testType: this.exercise });
    }

    const telemetry = this.runningGaitEngine.update(landmarks, timestamp);

    let repCompleted = false;
    let completedTelemetry = {};

    this.state = telemetry.phase;
    this.currentAngle = telemetry.cadenceSpm > 0 ? telemetry.cadenceSpm : Math.round(telemetry.sprintTimeSeconds * 10);
    this.feedbackCue = telemetry.feedback;

    if (telemetry.repResult) {
      repCompleted = true;
      this.repCount = telemetry.sprintTimeSeconds;
      if (telemetry.repResult.correct) {
        this.validReps++;
      } else {
        this.invalidReps++;
      }
      completedTelemetry = {
        ...telemetry.repResult,
        cadenceSpm: telemetry.cadenceSpm,
        gctMs: telemetry.gctMs,
      };
      this.telemetry = { ...this.telemetry, ...completedTelemetry };
    }

    return {
      repCompleted,
      repRejected: false,
      repBuffer: [],
      repTelemetry: completedTelemetry,
      currentAngle: this.currentAngle,
      fsmState: this.state,
      feedbackCue: this.feedbackCue,
      runningTelemetry: telemetry,
    };
  }

  /**
   * Resets all internal counters and FSM state.
   */
  reset() {
    this.state = this.exercise === 'situps' ? 'START' : 'READY';
    this.repCount = 0;
    this.validReps = 0;
    this.invalidReps = 0;
    this.repBuffer = [];
    this.telemetry = this._createFreshTelemetry();
    this.feedbackCue = this._getInitialCue();
    if (this.squatEngine) this.squatEngine.reset();
    if (this.pushupEngine) this.pushupEngine.reset();
    if (this.broadJumpEngine) this.broadJumpEngine.reset();
    if (this.verticalJumpEngine) this.verticalJumpEngine.reset();
    if (this.runningGaitEngine) this.runningGaitEngine.reset();
  }
}
