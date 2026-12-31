/**
 * React Native Hook: useExerciseTracker
 * Saadhaka AI Biomechanical Assessment Pipeline
 *
 * Connects MediaPipe Pose detection stream to:
 *   1. Repetition Finite State Machine (FSM)
 *   2. Asynchronous TCN Posture Model Evaluator + Biomechanical Safety Rules
 *   3. Live Real-Time Telemetry HUD: { repCount, currentAngle, verdict, badgeText, badgeColor, coachingCue }
 */

import { useState, useRef, useCallback, useEffect } from 'react';
import { FsmRepetitionTracker } from './fsmRepetitionTracker.js';
import { judgeRepetition } from './postureEvaluator.js';
import { SquatEngine } from '../services/squatEngine.js';
import { PushupEngine } from '../services/pushupEngine.js';
import { StandingBroadJumpEngine } from '../services/broadJumpEngine.js';
import { VerticalJumpEngine } from '../services/verticalJumpEngine.js';
import { RunningGaitEngine } from '../services/runningGaitEngine.js';
import { JumpingJackEngine } from '../services/jumpingJackEngine.js';
import { LandmarkEmaFilter } from './emaFilter.js';
import { EMA_CONFIG } from './emaConfig.js';
import { detectBodyOrientation } from './geometry.js';

export function normalizeExerciseType(raw) {
  if (!raw) return 'squats';
  const str = String(raw).toLowerCase().replace(/[-_\s]+/g, '');
  // Manual anthropometric / endurance / reaction assessments
  if (str.includes('height') || str.includes('weight') || str.includes('bmi')) return 'manual_anthro';
  if (str.includes('medicineball')) return 'manual_medicine_ball';
  if (str.includes('beep')) return 'timer_beep_test';
  if (str.includes('600m') || str.includes('sixhundred') || str.includes('800m') || str.includes('1600m') || str.includes('endurance')) return 'timer_endurance';
  if (str.includes('reaction')) return 'timer_reaction';

  if (str.includes('push')) return 'pushups';
  if (str.includes('curl') || str.includes('partialcurl')) return 'partialCurlUp';
  if (str.includes('situp')) return 'situps';
  if (str.includes('plank')) return 'plank';
  if (str.includes('lunge')) return 'lunges';
  if (str.includes('jack')) return 'jumping_jacks';
  if (str.includes('vertical') || str.includes('vjump')) return 'verticalJump';
  if (str.includes('broad') || str.includes('longjump')) return 'standingLongJump';
  if (str.includes('balance') || str.includes('flamingo') || str.includes('stork')) return 'singleLegBalance';
  if (str.includes('reach') || str.includes('flexibility')) return 'flexibilityTest';
  if (str.includes('shoulder')) return 'shoulderMobility';
  if (str.includes('lateral') || str.includes('shuttle') || str.includes('agility')) return 'lateralMovement';
  if (str.includes('sprint') || str.includes('dash') || str.includes('speed') || str.includes('running') || str.includes('gait') || str.includes('run')) return 'sprint';
  if (str.includes('squat')) return 'squats';
  return 'squats';
}

export function isRepetitionTest(raw) {
  if (!raw || typeof raw !== 'string') return false;
  const str = String(raw).toLowerCase().replace(/[-_\s]+/g, '');

  // Jumping jacks check before broad/vertical jump exclusions
  if (str.includes('jack')) return true;

  // Definite exclusions: speed, running, jumps, core holds, flexibility, agility, balance, timers
  if (
    str.includes('sprint') ||
    str.includes('dash') ||
    str.includes('speed') ||
    str.includes('running') ||
    str.includes('run') ||
    str.includes('gait') ||
    str.includes('jump') ||
    str.includes('plank') ||
    str.includes('shuttle') ||
    str.includes('lateral') ||
    str.includes('agility') ||
    str.includes('balance') ||
    str.includes('flamingo') ||
    str.includes('stork') ||
    str.includes('reach') ||
    str.includes('flexibility') ||
    str.includes('shoulder') ||
    str.includes('mobility') ||
    str.includes('reaction') ||
    str.includes('beep') ||
    str.includes('endurance') ||
    str.includes('600m') ||
    str.includes('800m') ||
    str.includes('1600m') ||
    str.includes('throw') ||
    str.includes('medicine') ||
    str.includes('height') ||
    str.includes('weight') ||
    str.includes('bmi')
  ) {
    return false;
  }

  // Definite inclusions: true bodyweight repetitions
  return (
    str.includes('pushup') ||
    str.includes('squat') ||
    str.includes('situp') ||
    str.includes('curlup') ||
    str.includes('partialcurl') ||
    str.includes('lunge')
  );
}

export function getDefaultCue(exercise) {
  switch (exercise) {
    case 'pushups':
      return 'Hold high plank lockout to begin.';
    case 'situps':
      return 'Lie flat on mat to start sit-up.';
    case 'partialCurlUp':
      return 'Knees bent at 90°, fingers on tape line.';
    case 'plank':
      return 'Lock straight forearm plank line.';
    case 'lunges':
      return 'Stand upright. Step forward into lunge.';
    case 'jumping_jacks':
      return 'Feet together, hands by sides to begin.';
    case 'verticalJump':
      return 'Stand tall in front of camera to set baseline.';
    case 'standingLongJump':
      return 'Stand behind take-off line.';
    case 'singleLegBalance':
      return 'Stand tall on preferred leg.';
    case 'flexibilityTest':
      return 'Sit with legs extended straight against box.';
    case 'shoulderMobility':
      return 'Stand upright in side profile.';
    case 'lateralMovement':
      return 'Stand in athletic ready stance.';
    case 'sprint':
      return 'Ready at start line.';
    case 'squats':
    default:
      return 'Stand tall. Begin your squat descent.';
  }
}

export function useExerciseTracker(exerciseType = 'squats', options = {}) {
  const { onRepComplete, enabled = true } = options;

  // Normalized exercise name
  const exercise = normalizeExerciseType(exerciseType);

  // Live HUD States
  const [repCount, setRepCount] = useState(0);
  const [validReps, setValidReps] = useState(0);
  const [invalidReps, setInvalidReps] = useState(0);
  const [currentAngle, setCurrentAngle] = useState(180);
  const [minAngleThisRep, setMinAngleThisRep] = useState(180);
  const [depthProgress, setDepthProgress] = useState(0);
  const [depthColor, setDepthColor] = useState('#22C55E');
  const [tier, setTier] = useState(null);
  const [lastRepResult, setLastRepResult] = useState(null);
  const [verdict, setVerdict] = useState(null);
  const [badgeText, setBadgeText] = useState('READY');
  const [badgeColor, setBadgeColor] = useState('#06B6D4'); // cyan theme
  const [coachingCue, setCoachingCue] = useState(getDefaultCue(exercise));
  const [fsmState, setFsmState] = useState(exercise === 'situps' ? 'START' : 'READY');
  const [isTracking, setIsTracking] = useState(false);
  const [repHistory, setRepHistory] = useState([]);
  const [jumpDistanceMeters, setJumpDistanceMeters] = useState(0);
  const [bestDistanceM, setBestDistanceM] = useState(0);
  const [jumpHeightCm, setJumpHeightCm] = useState(0);
  const [bestHeightCm, setBestHeightCm] = useState(0);
  const [flightTimeMs, setFlightTimeMs] = useState(0);
  const [peakPowerWatts, setPeakPowerWatts] = useState(0);

  // Running & Sprint Gait states (RunningPose)
  const [cadenceSpm, setCadenceSpm] = useState(0);
  const [groundContactTimeMs, setGroundContactTimeMs] = useState(0);
  const [sprintTimeSeconds, setSprintTimeSeconds] = useState(0);
  const [footStrikeType, setFootStrikeType] = useState('MIDFOOT');
  const [torsoLeanDeg, setTorsoLeanDeg] = useState(0);

  // Plank proper hold states
  const [properHoldSeconds, setProperHoldSeconds] = useState(0);
  const [isProperHold, setIsProperHold] = useState(false);

  // Body orientation states (Frontal vs Sidewise profile)
  const [bodyOrientation, setBodyOrientation] = useState({
    isSidewise: false,
    isFrontwise: true,
    facingSide: 'both',
    label: 'Front View',
  });

  // Tracker instance refs
  const trackerRef = useRef(null);
  const squatEngineRef = useRef(null);
  const pushupEngineRef = useRef(null);
  const broadJumpEngineRef = useRef(null);
  const verticalJumpEngineRef = useRef(null);
  const runningGaitEngineRef = useRef(null);
  const jumpingJackEngineRef = useRef(null);
  const landmarkSmootherRef = useRef(null);
  if (!landmarkSmootherRef.current) {
    landmarkSmootherRef.current = new LandmarkEmaFilter(
      EMA_CONFIG.pipelines.rawLandmarks.alpha,
      {
        enabled: EMA_CONFIG.masterEnabled && EMA_CONFIG.pipelines.rawLandmarks.enabled,
        minConfidence: EMA_CONFIG.pipelines.rawLandmarks.minConfidence,
      }
    );
  }

  // Initialize tracker on mount or when exercise changes
  useEffect(() => {
    if (exercise === 'squats') {
      squatEngineRef.current = new SquatEngine();
      pushupEngineRef.current = null;
      broadJumpEngineRef.current = null;
      verticalJumpEngineRef.current = null;
      trackerRef.current = null;
    } else if (exercise === 'pushups') {
      pushupEngineRef.current = new PushupEngine();
      squatEngineRef.current = null;
      broadJumpEngineRef.current = null;
      verticalJumpEngineRef.current = null;
      trackerRef.current = null;
    } else if (exercise === 'standingLongJump') {
      broadJumpEngineRef.current = new StandingBroadJumpEngine();
      squatEngineRef.current = null;
      pushupEngineRef.current = null;
      verticalJumpEngineRef.current = null;
      trackerRef.current = null;
    } else if (exercise === 'verticalJump') {
      verticalJumpEngineRef.current = new VerticalJumpEngine();
      squatEngineRef.current = null;
      pushupEngineRef.current = null;
      broadJumpEngineRef.current = null;
      runningGaitEngineRef.current = null;
      jumpingJackEngineRef.current = null;
      trackerRef.current = null;
    } else if (exercise === 'sprint' || exercise === 'runningGait' || exercise === 'thirtyMeterSprint' || exercise === 'fiftyMeterSprint') {
      runningGaitEngineRef.current = new RunningGaitEngine({ testType: exercise });
      squatEngineRef.current = null;
      pushupEngineRef.current = null;
      broadJumpEngineRef.current = null;
      verticalJumpEngineRef.current = null;
      jumpingJackEngineRef.current = null;
      trackerRef.current = null;
    } else if (exercise === 'jumping_jacks') {
      jumpingJackEngineRef.current = new JumpingJackEngine();
      squatEngineRef.current = null;
      pushupEngineRef.current = null;
      broadJumpEngineRef.current = null;
      verticalJumpEngineRef.current = null;
      runningGaitEngineRef.current = null;
      trackerRef.current = null;
    } else {
      trackerRef.current = new FsmRepetitionTracker(exercise);
      squatEngineRef.current = null;
      pushupEngineRef.current = null;
      broadJumpEngineRef.current = null;
      verticalJumpEngineRef.current = null;
      runningGaitEngineRef.current = null;
      jumpingJackEngineRef.current = null;
    }
    setRepCount(0);
    setValidReps(0);
    setInvalidReps(0);
    setCurrentAngle(180);
    setMinAngleThisRep(180);
    setDepthProgress(0);
    setDepthColor('#22C55E');
    setTier(null);
    setLastRepResult(null);
    setVerdict(null);
    setBadgeText('READY');
    setBadgeColor('#06B6D4');
    setFsmState(exercise === 'situps' ? 'START' : 'READY');
    setRepHistory([]);
    setJumpDistanceMeters(0);
    setBestDistanceM(0);
    setJumpHeightCm(0);
    setBestHeightCm(0);
    setFlightTimeMs(0);
    setPeakPowerWatts(0);
    setCadenceSpm(0);
    setGroundContactTimeMs(0);
    setSprintTimeSeconds(0);
    setFootStrikeType('MIDFOOT');
    setTorsoLeanDeg(0);
    setProperHoldSeconds(0);
    setIsProperHold(false);
  }, [exercise]);

  // Reset function
  const reset = useCallback(() => {
    if (exercise === 'squats') {
      if (squatEngineRef.current) {
        squatEngineRef.current.reset();
      } else {
        squatEngineRef.current = new SquatEngine();
      }
    } else if (exercise === 'pushups') {
      if (pushupEngineRef.current) {
        pushupEngineRef.current.reset();
      } else {
        pushupEngineRef.current = new PushupEngine();
      }
    } else if (exercise === 'standingLongJump') {
      if (broadJumpEngineRef.current) {
        broadJumpEngineRef.current.reset();
      } else {
        broadJumpEngineRef.current = new StandingBroadJumpEngine();
      }
    } else if (exercise === 'verticalJump') {
      if (verticalJumpEngineRef.current) {
        verticalJumpEngineRef.current.reset();
      } else {
        verticalJumpEngineRef.current = new VerticalJumpEngine();
      }
    } else if (exercise === 'sprint' || exercise === 'runningGait' || exercise === 'thirtyMeterSprint' || exercise === 'fiftyMeterSprint') {
      if (runningGaitEngineRef.current) {
        runningGaitEngineRef.current.reset();
      } else {
        runningGaitEngineRef.current = new RunningGaitEngine({ testType: exercise });
      }
    } else if (exercise === 'jumping_jacks') {
      if (jumpingJackEngineRef.current) {
        jumpingJackEngineRef.current.reset();
      } else {
        jumpingJackEngineRef.current = new JumpingJackEngine();
      }
    } else if (trackerRef.current) {
      trackerRef.current.reset();
    }
    setRepCount(0);
    setValidReps(0);
    setInvalidReps(0);
    setCurrentAngle(180);
    setMinAngleThisRep(180);
    setDepthProgress(0);
    setDepthColor('#22C55E');
    setTier(null);
    setLastRepResult(null);
    setVerdict(null);
    setBadgeText('READY');
    setBadgeColor('#06B6D4');
    setFsmState(exercise === 'situps' ? 'START' : 'READY');
    setRepHistory([]);
    setJumpDistanceMeters(0);
    setBestDistanceM(0);
    setJumpHeightCm(0);
    setBestHeightCm(0);
    setFlightTimeMs(0);
    setPeakPowerWatts(0);
    setCadenceSpm(0);
    setGroundContactTimeMs(0);
    setSprintTimeSeconds(0);
    setFootStrikeType('MIDFOOT');
    setTorsoLeanDeg(0);
    setProperHoldSeconds(0);
    setIsProperHold(false);
    setCoachingCue(getDefaultCue(exercise));
    if (landmarkSmootherRef.current) {
      landmarkSmootherRef.current.reset();
    }
  }, [exercise]);

  /**
   * Primary frame ingestion callback called by camera on each pose frame.
   * Accepts either raw 33 landmarks array or formatted poseFrame object.
   */
  const onPoseFrame = useCallback(
    (poseData, dimensions = null) => {
      if (!enabled) return;

      // Unpack landmarks if passed as frame object
      const rawLandmarks = Array.isArray(poseData)
        ? poseData
        : poseData?.keypoints || poseData?.landmarks || null;

      const landmarks = (EMA_CONFIG.masterEnabled && EMA_CONFIG.pipelines.rawLandmarks.enabled && landmarkSmootherRef.current)
        ? landmarkSmootherRef.current.update(rawLandmarks, Date.now())
        : rawLandmarks;

      const frameDims =
        dimensions ||
        (poseData?.frameDims?.width && poseData?.frameDims?.height ? poseData.frameDims : null) ||
        (poseData?.width && poseData?.height ? { width: poseData.width, height: poseData.height } : null);

      if (!landmarks || landmarks.length < 29) {
        setIsTracking(false);
        return;
      }

      // Detect body orientation (Frontal vs Sidewise profile) across all camera-based tests
      const orientation = detectBodyOrientation(landmarks, frameDims);
      setBodyOrientation({
        isSidewise: orientation.isSidewise,
        isFrontwise: orientation.isFrontwise,
        facingSide: orientation.facingSide,
        label: orientation.isSidewise
          ? (orientation.facingSide === 'left' ? 'Side View (Left)' : (orientation.facingSide === 'right' ? 'Side View (Right)' : 'Side View'))
          : 'Front View',
      });

      // ─────────────────────────────────────────────────────────────
      // SQUATS: PURE RULE-BASED FSM WITH HYSTERESIS & SQUAT ENGINE
      // ─────────────────────────────────────────────────────────────
      if (exercise === 'squats') {
        if (!squatEngineRef.current) {
          squatEngineRef.current = new SquatEngine();
        }

        const telemetry = squatEngineRef.current.update(landmarks, Date.now(), frameDims);

        if (telemetry.status === 'NO_PERSON') {
          setIsTracking(false);
          setCoachingCue(telemetry.message || 'Move into frame (Side view)');
          return;
        }

        setIsTracking(true);
        setCurrentAngle(telemetry.kneeAngle);
        setMinAngleThisRep(telemetry.minAngleThisRep);
        setFsmState(telemetry.phase);
        setDepthProgress(telemetry.depthProgress);
        setDepthColor(telemetry.depthColor);
        setCoachingCue(telemetry.feedback);

        // Rep completed on this frame!
        if (telemetry.repResult) {
          const res = telemetry.repResult;
          setRepCount(telemetry.totalReps);
          setValidReps(telemetry.correctReps);
          setInvalidReps(telemetry.incorrectReps);
          setLastRepResult(res);
          setTier(res.tier);

          const isGood = res.correct;
          setVerdict(isGood ? 'GOOD' : 'NEEDS_IMPROVEMENT');
          setBadgeText(isGood ? 'CORRECT' : 'INCORRECT');
          setBadgeColor(isGood ? '#22C55E' : '#EF4444');

          const repReport = {
            repIndex: res.repNumber,
            exercise: 'squats',
            valid: res.valid,
            correct: res.correct,
            tier: res.tier,
            verdict: isGood ? 'GOOD' : 'NEEDS_IMPROVEMENT',
            badgeText: isGood ? 'CORRECT' : 'INCORRECT',
            minKneeAngle: res.minKneeAngle,
            maxTorsoLean: res.maxTorsoLean,
            durationMs: res.durationMs,
            issues: res.issues,
            coachingCue: res.issues.length > 0 ? res.issues.join('. ') : `${res.tier} squat!`,
            timestamp: res.timestamp,
          };

          setRepHistory((prev) => [...prev, repReport]);
          onRepComplete?.(repReport);
        }
        return;
      }

      // ─────────────────────────────────────────────────────────────
      // PUSHUPS: HIGH-PRECISION RULE ENGINE & PLANK VERIFICATION
      // ─────────────────────────────────────────────────────────────
      if (exercise === 'pushups') {
        if (!pushupEngineRef.current) {
          pushupEngineRef.current = new PushupEngine();
        }

        const telemetry = pushupEngineRef.current.update(landmarks, Date.now(), frameDims);

        if (telemetry.status === 'NO_PERSON') {
          setIsTracking(false);
          setCoachingCue(telemetry.feedback || 'Position full body inside camera frame');
          return;
        }

        if (telemetry.status === 'NOT_IN_PLANK') {
          setIsTracking(true);
          setCurrentAngle(telemetry.elbowAngle);
          setMinAngleThisRep(telemetry.minAngleThisRep);
          setFsmState('WAIT_START');
          setDepthProgress(0);
          setDepthColor('#06B6D4');
          setCoachingCue(telemetry.feedback);
          return;
        }

        setIsTracking(true);
        setCurrentAngle(telemetry.elbowAngle);
        setMinAngleThisRep(telemetry.minAngleThisRep);
        setFsmState(telemetry.phase);
        setDepthProgress(telemetry.depthProgress);
        setDepthColor(telemetry.depthColor);
        setCoachingCue(telemetry.feedback);

        // Rep completed on this frame!
        if (telemetry.repResult) {
          const res = telemetry.repResult;
          setRepCount(telemetry.totalReps);
          setValidReps(telemetry.correctReps);
          setInvalidReps(telemetry.incorrectReps);
          setLastRepResult(res);
          setTier(res.tier);

          const isGood = res.correct;
          setVerdict(isGood ? 'GOOD' : 'NEEDS_IMPROVEMENT');
          setBadgeText(isGood ? 'CORRECT' : 'INCORRECT');
          setBadgeColor(isGood ? '#22C55E' : '#EF4444');

          const repReport = {
            repIndex: res.repNumber,
            exercise: 'pushups',
            valid: res.valid,
            correct: res.correct,
            tier: res.tier,
            verdict: isGood ? 'GOOD' : 'NEEDS_IMPROVEMENT',
            badgeText: isGood ? 'CORRECT' : 'INCORRECT',
            minElbowAngle: res.minElbowAngle,
            minSpineAngle: res.minSpineAngle,
            maxSpineAngle: res.maxSpineAngle,
            durationMs: res.durationMs,
            issues: res.issues,
            ruleScore: res.ruleScore,
            ruleDetail: res.ruleDetail,
            modelProbabilities: res.modelProbabilities,
            modelConfidence: res.modelConfidence,
            rescoreReason: res.rescoreReason,
            coachingCue: res.coachingCue || (res.issues.length > 0
              ? res.issues.join('. ')
              : `Rep ${res.repNumber} CORRECT! ${res.tier} push-up.`),
            timestamp: res.timestamp,
          };

          setRepHistory((prev) => [...prev, repReport]);
          onRepComplete?.(repReport);
        }
        return;
      }

      // ─────────────────────────────────────────────────────────────
      // STANDING LONG JUMP: DEDICATED BROAD JUMP ENGINE
      // ─────────────────────────────────────────────────────────────
      if (exercise === 'standingLongJump') {
        if (!broadJumpEngineRef.current) {
          broadJumpEngineRef.current = new StandingBroadJumpEngine();
        }

        const telemetry = broadJumpEngineRef.current.update(landmarks, Date.now(), frameDims);

        if (telemetry.status === 'NO_PERSON') {
          setIsTracking(false);
          setCoachingCue(telemetry.feedback || 'Position full body inside camera frame (Side view)');
          return;
        }

        setIsTracking(true);
        setCurrentAngle(telemetry.jumpDistanceCm > 0 ? telemetry.jumpDistanceCm : telemetry.kneeAngle);
        setMinAngleThisRep(telemetry.kneeAngle);
        setFsmState(telemetry.phase);
        setDepthProgress(telemetry.depthProgress);
        setDepthColor(telemetry.depthColor);
        setCoachingCue(telemetry.feedback);
        setJumpDistanceMeters(telemetry.jumpDistanceMeters);
        setBestDistanceM(telemetry.bestDistanceM);

        if (telemetry.jumpDistanceCm > 0) {
          setRepCount(telemetry.jumpDistanceCm);
        }

        if (telemetry.repResult) {
          const res = telemetry.repResult;
          setRepCount(res.jumpDistanceCm);
          setValidReps(0);
          setLastRepResult(res);
          setTier(res.tier);

          const isGood = res.correct;
          setVerdict(isGood ? 'GOOD' : 'NEEDS_IMPROVEMENT');
          setBadgeText(isGood ? 'CORRECT' : 'NEEDS WORK');
          setBadgeColor(isGood ? '#22C55E' : '#EF4444');

          const repReport = {
            repIndex: res.repNumber,
            exercise: 'standingLongJump',
            valid: res.valid,
            correct: res.correct,
            tier: res.tier,
            verdict: isGood ? 'GOOD' : 'NEEDS_IMPROVEMENT',
            badgeText: isGood ? 'CORRECT' : 'NEEDS WORK',
            jumpDistanceCm: res.jumpDistanceCm,
            jumpDistanceMeters: res.jumpDistanceMeters,
            bestDistanceM: res.bestDistanceM,
            minKneeAngle: res.minKneeAngle,
            durationMs: res.flightDurationMs,
            issues: res.issues,
            coachingCue: res.coachingCue,
            timestamp: res.timestamp,
          };

          setRepHistory((prev) => [...prev, repReport]);
          onRepComplete?.(repReport);
        }
        return;
      }

      // ─────────────────────────────────────────────────────────────
      // VERTICAL JUMP: DEDICATED KINEMOTION CMJ VERTICAL JUMP ENGINE
      // ─────────────────────────────────────────────────────────────
      if (exercise === 'verticalJump') {
        if (!verticalJumpEngineRef.current) {
          verticalJumpEngineRef.current = new VerticalJumpEngine();
        }

        const telemetry = verticalJumpEngineRef.current.update(landmarks, Date.now(), frameDims);

        if (telemetry.status === 'NO_PERSON') {
          setIsTracking(false);
          setCoachingCue(telemetry.feedback || 'Position full body inside camera frame (Side or Front view)');
          return;
        }

        setIsTracking(true);
        setCurrentAngle(telemetry.jumpHeightCm > 0 ? telemetry.jumpHeightCm : Math.round(telemetry.kneeAngle));
        setMinAngleThisRep(Math.round(telemetry.kneeAngle));
        setFsmState(telemetry.phase);
        setDepthProgress(telemetry.depthProgress);
        setDepthColor(telemetry.depthColor);
        setCoachingCue(telemetry.feedback);
        setJumpHeightCm(telemetry.jumpHeightCm);
        setBestHeightCm(telemetry.bestHeightCm);
        setFlightTimeMs(telemetry.flightTimeMs);
        setPeakPowerWatts(telemetry.peakPowerWatts);

        if (telemetry.jumpHeightCm > 0) {
          setJumpHeightCm(telemetry.jumpHeightCm);
          setBestHeightCm(telemetry.bestHeightCm);
        }

        if (telemetry.repResult) {
          const res = telemetry.repResult;
          setRepCount(res.repNumber || 1);
          setValidReps((prev) => (res.valid ? prev + 1 : prev));
          setInvalidReps((prev) => (!res.valid ? prev + 1 : prev));
          setLastRepResult(res);
          setTier(res.tier);

          const isGood = res.correct;
          setVerdict(isGood ? 'GOOD' : 'NEEDS_IMPROVEMENT');
          setBadgeText(isGood ? 'CORRECT' : 'NEEDS WORK');
          setBadgeColor(isGood ? '#22C55E' : '#EF4444');

          const repReport = {
            repIndex: res.repNumber,
            exercise: 'verticalJump',
            valid: res.valid,
            correct: res.correct,
            tier: res.tier,
            verdict: isGood ? 'GOOD' : 'NEEDS_IMPROVEMENT',
            badgeText: isGood ? 'CORRECT' : 'NEEDS WORK',
            jumpHeightCm: res.jumpHeightCm,
            bestHeightCm: res.bestHeightCm,
            flightTimeMs: res.flightTimeMs,
            peakPowerWatts: res.peakPowerWatts,
            countermovementDepthCm: res.countermovementDepthCm,
            tripleExtension: res.tripleExtension,
            issues: res.issues,
            coachingCue: res.coachingCue,
            timestamp: res.timestamp,
          };

          setRepHistory((prev) => [...prev, repReport]);
          onRepComplete?.(repReport);
        }
        return;
      }

      // ─────────────────────────────────────────────────────────────
      // RUNNING & SPRINTS: DEDICATED RUNNINGPOSE GAIT ENGINE
      // ─────────────────────────────────────────────────────────────
      if (exercise === 'sprint' || exercise === 'runningGait' || exercise === 'thirtyMeterSprint' || exercise === 'fiftyMeterSprint') {
        if (!runningGaitEngineRef.current) {
          runningGaitEngineRef.current = new RunningGaitEngine({ testType: exercise });
        }

        const telemetry = runningGaitEngineRef.current.update(landmarks, Date.now(), frameDims);

        if (telemetry.status === 'NO_PERSON') {
          setIsTracking(false);
          setCoachingCue(telemetry.feedback || 'Position full body inside camera frame (Side view)');
          return;
        }

        setIsTracking(true);
        setCurrentAngle(telemetry.cadenceSpm > 0 ? telemetry.cadenceSpm : Math.round(telemetry.sprintTimeSeconds * 10));
        setMinAngleThisRep(telemetry.kneeDriveDeg || 0);
        setFsmState(telemetry.phase);
        setCoachingCue(telemetry.feedback);
        setCadenceSpm(telemetry.cadenceSpm);
        setGroundContactTimeMs(telemetry.gctMs);
        setSprintTimeSeconds(telemetry.sprintTimeSeconds);
        setFootStrikeType(telemetry.footStrikeType);
        setTorsoLeanDeg(telemetry.torsoLeanDeg);

        if (telemetry.sprintTimeSeconds > 0) {
          setRepCount(telemetry.sprintTimeSeconds);
        }

        if (telemetry.repResult) {
          const res = telemetry.repResult;
          setRepCount(res.sprintTimeSeconds);
          setValidReps(0);
          setLastRepResult(res);
          setTier(res.tier);

          const isGood = res.correct;
          setVerdict(isGood ? 'GOOD' : 'NEEDS_IMPROVEMENT');
          setBadgeText(isGood ? 'CORRECT' : 'NEEDS WORK');
          setBadgeColor(isGood ? '#22C55E' : '#EF4444');

          const repReport = {
            repIndex: 1,
            exercise: 'sprint',
            valid: res.valid,
            correct: res.correct,
            tier: res.tier,
            verdict: isGood ? 'GOOD' : 'NEEDS_IMPROVEMENT',
            badgeText: isGood ? 'CORRECT' : 'NEEDS WORK',
            sprintTimeSeconds: res.sprintTimeSeconds,
            averageCadenceSpm: res.averageCadenceSpm,
            averageGctMs: res.averageGctMs,
            predominantStrike: res.predominantStrike,
            averageTorsoLeanDeg: res.averageTorsoLeanDeg,
            maxKneeDriveDeg: res.maxKneeDriveDeg,
            verticalOscillationCm: res.verticalOscillationCm,
            coachingCue: res.coachingCue,
            timestamp: res.timestamp,
          };

          setRepHistory((prev) => [...prev, repReport]);
          onRepComplete?.(repReport);
        }
        return;
      }

      // ─────────────────────────────────────────────────────────────
      // JUMPING JACKS: DEDICATED BIOMECHANICAL JUMPING JACK ENGINE
      // ─────────────────────────────────────────────────────────────
      if (exercise === 'jumping_jacks') {
        if (!jumpingJackEngineRef.current) {
          jumpingJackEngineRef.current = new JumpingJackEngine();
        }

        const telemetry = jumpingJackEngineRef.current.update(landmarks, Date.now());

        if (telemetry.status === 'NO_PERSON') {
          setIsTracking(false);
          setCoachingCue(telemetry.feedback || 'Position full body facing camera');
          return;
        }

        setIsTracking(true);
        setCurrentAngle(telemetry.armAngle);
        setMinAngleThisRep(telemetry.armAngle);
        setFsmState(telemetry.phase);
        setDepthProgress(telemetry.depthProgress);
        setDepthColor(telemetry.depthColor);
        setCoachingCue(telemetry.feedback);
        setRepCount(telemetry.repCount);
        setValidReps(telemetry.validReps);
        setInvalidReps(telemetry.invalidReps);

        if (telemetry.repResult) {
          const res = telemetry.repResult;
          setLastRepResult(res);
          setTier(res.tier);

          const isGood = res.correct;
          setVerdict(isGood ? 'GOOD' : 'NEEDS_IMPROVEMENT');
          setBadgeText(isGood ? 'CORRECT' : 'INCORRECT');
          setBadgeColor(isGood ? '#22C55E' : '#EF4444');

          const repReport = {
            repIndex: res.repNumber,
            exercise: 'jumping_jacks',
            valid: res.valid,
            correct: res.correct,
            tier: res.tier,
            verdict: isGood ? 'GOOD' : 'NEEDS_IMPROVEMENT',
            badgeText: isGood ? 'CORRECT' : 'INCORRECT',
            durationMs: res.durationMs,
            issues: res.issues,
            coachingCue: res.coachingCue,
            timestamp: res.timestamp,
          };

          setRepHistory((prev) => [...prev, repReport]);
          onRepComplete?.(repReport);
        }
        return;
      }

      // ─────────────────────────────────────────────────────────────
      // OTHER EXERCISES: FSM + TCN EVALUATOR
      // ─────────────────────────────────────────────────────────────
      if (!trackerRef.current) return;
      setIsTracking(true);

      const fsmResult = trackerRef.current.processFrame(landmarks, Date.now(), frameDims);

      setCurrentAngle(fsmResult.currentAngle);
      setFsmState(fsmResult.fsmState);

      const progress = fsmResult.depthProgress ?? 0;
      setDepthProgress(progress);
      setDepthColor(
        progress >= 0.9
          ? '#22C55E'
          : progress >= 0.45
            ? '#F59E0B'
            : '#06B6D4'
      );

      if (fsmResult.feedbackCue) {
        setCoachingCue(fsmResult.feedbackCue);
      }

      // Plank hold processing: count proper hold seconds and update form state
      if (exercise === 'plank') {
        const properSec = fsmResult.properHoldSeconds ?? 0;
        const holdingProper = !!fsmResult.isProperHold;
        const secInt = Math.floor(properSec);
        setProperHoldSeconds(properSec);
        setIsProperHold(holdingProper);
        setRepCount(secInt);
        setValidReps(secInt);
        setInvalidReps(0);

        if (holdingProper) {
          setBadgeText(`HOLDING • ${secInt}s`);
          setBadgeColor('#22C55E');
          setVerdict('GOOD');
        } else if (fsmResult.fsmState === 'SAG') {
          setBadgeText('HIPS SAGGING');
          setBadgeColor('#EF4444');
          setVerdict('NEEDS_IMPROVEMENT');
        } else if (fsmResult.fsmState === 'PIKE') {
          setBadgeText('HIPS PIKED');
          setBadgeColor('#EF4444');
          setVerdict('NEEDS_IMPROVEMENT');
        } else if (fsmResult.fsmState === 'ALIGN_BODY') {
          setBadgeText('ALIGN BODY');
          setBadgeColor('#F59E0B');
          setVerdict(null);
        } else {
          setBadgeText(secInt > 0 ? `PAUSED • ${secInt}s` : 'READY');
          setBadgeColor('#06B6D4');
          setVerdict(null);
        }
        return;
      }

      if (fsmResult.repCompleted) {
        const currentCount = trackerRef.current.repCount;
        setRepCount(currentCount);

        setBadgeText('ANALYZING...');
        setBadgeColor('#06B6D4');

        judgeRepetition(exercise, fsmResult.repBuffer, fsmResult.repTelemetry)
          .then((evaluation) => {
            const isGood = evaluation.verdict === 'GOOD';

            if (isGood) {
              setValidReps((v) => v + 1);
              setVerdict('GOOD');
              setBadgeText('CORRECT');
              setBadgeColor('#22C55E');
            } else {
              setInvalidReps((i) => i + 1);
              setVerdict('NEEDS_IMPROVEMENT');
              setBadgeText(evaluation.badgeText || 'INCORRECT');
              setBadgeColor(evaluation.badgeColor || '#EF4444');
            }

            setCoachingCue(evaluation.coachingCue);
            setTier(isGood ? 'Standard' : 'Needs Work');
            setLastRepResult({
              repNumber: currentCount,
              correct: isGood,
              valid: isGood,
              tier: isGood ? 'Standard' : 'Needs Work',
              issues: isGood ? [] : [evaluation.badgeText],
            });

            const repReport = {
              repIndex: currentCount,
              exercise,
              valid: isGood,
              correct: isGood,
              verdict: isGood ? 'GOOD' : 'NEEDS_IMPROVEMENT',
              badgeText: isGood ? 'CORRECT' : evaluation.badgeText || 'INCORRECT',
              coachingCue: evaluation.coachingCue,
              confidence: evaluation.confidence,
              telemetry: fsmResult.repTelemetry,
              timestamp: Date.now(),
            };

            setRepHistory((prev) => [...prev, repReport]);
            onRepComplete?.(repReport);
          })
          .catch((err) => {
            console.warn('[useExerciseTracker] Evaluation error:', err);
            setInvalidReps((i) => i + 1);
            setVerdict('NEEDS_IMPROVEMENT');
            setBadgeText('EVAL ERROR');
            setBadgeColor('#EF4444');
            setCoachingCue(`Evaluation failed: ${err?.message || 'Unknown error'}`);
            setLastRepResult({
              repNumber: currentCount,
              correct: false,
              valid: false,
              tier: 'Evaluation Error',
              issues: [err?.message || 'Posture evaluator failed'],
            });
          });
      } else if (fsmResult.repRejected) {
        let nextCount = 0;
        setRepCount((c) => { nextCount = c + 1; return nextCount; });
        setInvalidReps((i) => i + 1);
        setVerdict('NEEDS_IMPROVEMENT');
        setBadgeText('INCORRECT');
        setBadgeColor('#EF4444');
        if (fsmResult.feedbackCue) {
          setCoachingCue(fsmResult.feedbackCue);
        }
        const repReport = {
          repIndex: nextCount,
          exercise,
          valid: false,
          correct: false,
          tier: 'Incomplete',
          verdict: 'NEEDS_IMPROVEMENT',
          badgeText: 'INCORRECT',
          coachingCue: fsmResult.feedbackCue || 'Incomplete rep',
          issues: [fsmResult.feedbackCue || 'Incomplete rep'],
          timestamp: Date.now(),
        };
        setLastRepResult(repReport);
        setRepHistory((prev) => [...prev, repReport]);
        onRepComplete?.(repReport);
      }
    },
    [enabled, exercise, onRepComplete]
  );

  return {
    repCount,
    validReps,
    invalidReps,
    currentAngle,
    minAngleThisRep,
    depthProgress,
    depthColor,
    tier,
    lastRepResult,
    verdict,
    badgeText,
    badgeColor,
    coachingCue,
    fsmState,
    isTracking,
    repHistory,
    jumpDistanceMeters,
    bestDistanceM,
    jumpHeightCm,
    bestHeightCm,
    flightTimeMs,
    peakPowerWatts,
    cadenceSpm,
    groundContactTimeMs,
    sprintTimeSeconds,
    footStrikeType,
    torsoLeanDeg,
    properHoldSeconds,
    isProperHold,
    bodyOrientation,
    onPoseFrame,
    reset,
    getSummary: () => {
      if (exercise === 'plank' && trackerRef.current) {
        return {
          properHoldSeconds: trackerRef.current.properHoldSeconds || 0,
          score: Math.floor(trackerRef.current.properHoldSeconds || 0),
          spineAngle: trackerRef.current.currentAngle,
        };
      }
      if (exercise === 'sprint' && runningGaitEngineRef.current) {
        return runningGaitEngineRef.current.getSummary();
      }
      if (exercise === 'jumping_jacks' && jumpingJackEngineRef.current) {
        return jumpingJackEngineRef.current.getSummary();
      }
      if (exercise === 'verticalJump' && verticalJumpEngineRef.current) {
        return verticalJumpEngineRef.current.getSummary();
      }
      if (exercise === 'standingLongJump' && broadJumpEngineRef.current) {
        return broadJumpEngineRef.current.getSummary();
      }
      if (exercise === 'pushups' && pushupEngineRef.current) {
        return pushupEngineRef.current.getSummary();
      }
      if (exercise === 'squats' && squatEngineRef.current) {
        return squatEngineRef.current.getSummary();
      }
      return null;
    },
  };
}

export default useExerciseTracker;
