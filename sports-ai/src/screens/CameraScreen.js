import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  Camera,
  useCameraDevice,
  useCameraFormat,
  useCameraPermission,
} from 'react-native-vision-camera';
import {
  Delegate,
  RunningMode,
  usePoseDetection,
} from 'react-native-mediapipe-posedetection';

import SkeletonOverlay from '../components/SkeletonOverlay';
import {
  extractFirstPersonLandmarks,
  formatPoseFrame,
  resolveLandmarkRotationDeg,
  transformLandmarksToUpright,
} from '../pose/formatPoseFrame';
import {
  DEFAULT_MIN_KEYPOINT_CONFIDENCE,
  DEFAULT_TARGET_FPS,
  POSE_MODEL_FILE,
} from '../pose/poseConstants';
import colors from '../theme/colors';
import typography from '../theme/typography';
import { useExerciseTracker, normalizeExerciseType, isRepetitionTest } from '../assessment';
import { AssessmentController } from '../controllers/AssessmentController';
import { useAuth } from '../contexts/AuthContext';
import { normalizeVideoUri } from '../components/TrialVideoPreview';
import { generateAssessmentFeedback } from '../services/feedbackEngine.js';

/**
 * Live pose camera with MediaPipe Pose Landmarker & TCN Posture Assessment Pipeline.
 *
 * Callbacks (pass as props, or via route.params — see note below):
 *   onPoseDetected(poseFrame)  — throttled, feature-pipeline ready
 *   onNoPersonDetected()       — when no body / empty landmarks
 *
 * route.params may include: cameraPosition, minConfidence, targetFps, testName, testId, userId
 */
export default function CameraScreen({ navigation, route, ...propCallbacks }) {
  const insets = useSafeAreaInsets();
  const { currentUser } = useAuth() || {};
  const params = route?.params ?? {};

  const onPoseDetected =
    propCallbacks.onPoseDetected ?? params.onPoseDetected ?? null;
  const onNoPersonDetected =
    propCallbacks.onNoPersonDetected ?? params.onNoPersonDetected ?? null;

  const [cameraPosition, setCameraPosition] = useState(params.cameraPosition ?? 'front');
  const minConfidence =
    params.minConfidence ?? DEFAULT_MIN_KEYPOINT_CONFIDENCE;
  const targetFps = params.targetFps ?? DEFAULT_TARGET_FPS;

  // Determine exercise type for TCN & FSM pipeline across all assessment tests
  const exerciseType = useMemo(() => {
    return normalizeExerciseType(params.testId || params.testName || 'squats');
  }, [params.testId, params.testName]);

  const testIdentifier = params.testId || params.testName || exerciseType;
  const isBroadJump = exerciseType === 'standingLongJump' || String(testIdentifier).toLowerCase().includes('broad') || String(testIdentifier).toLowerCase().includes('longjump');
  const isVerticalJump = exerciseType === 'verticalJump' || (String(testIdentifier).toLowerCase().includes('jump') && !isBroadJump);
  const isSprint = exerciseType === 'sprint' || String(testIdentifier).toLowerCase().includes('sprint') || String(testIdentifier).toLowerCase().includes('run');
  const isPlank = exerciseType === 'plank' || String(testIdentifier).toLowerCase().includes('plank');
  const isRepTest = isRepetitionTest(testIdentifier) && isRepetitionTest(exerciseType);

  // Forward manual or timed tests to ManualEntryTest if navigated directly to Camera
  useEffect(() => {
    const manualTestIds = [
      'heightTest', 'weightTest', 'bmiTest', 'medicineBallThrow',
      'beepTest', 'sixHundredMeterRun', 'endurance800m', 'endurance1600m', 'reactionTest'
    ];
    if (params.testId && manualTestIds.includes(params.testId) && navigation?.replace) {
      navigation.replace('ManualEntryTest', params);
    }
  }, [params.testId, navigation]);

  const { hasPermission, requestPermission } = useCameraPermission();
  const device = useCameraDevice(cameraPosition);
  // Cap camera streaming resolution to 720p to prevent 4K memory bus saturation on mobile GPUs
  const format = useCameraFormat(device, [
    { videoResolution: { width: 1280, height: 720 } },
    { fps: 30 },
  ]);

  const [poseFrame, setPoseFrame] = useState(null);
  const [personDetected, setPersonDetected] = useState(false);
  const [detectionError, setDetectionError] = useState(null);
  const [isActive, setIsActive] = useState(true);

  // Assessment workflow states: 'idle' | 'countdown' | 'running' | 'stopped'
  const [assessmentStatus, setAssessmentStatus] = useState('idle');
  const [countdownSeconds, setCountdownSeconds] = useState(3); // 3 or 5 second delay option
  const [currentCountdown, setCurrentCountdown] = useState(3);
  const countdownScaleAnim = useRef(new Animated.Value(1)).current;
  const countdownOpacityAnim = useRef(new Animated.Value(1)).current;

  // Live TCN Biomechanical Pipeline & FSM Repetition Tracker (active only while running)
  const {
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
    onPoseFrame: trackPoseFrame,
    reset: resetTracker,
    getSummary,
  } = useExerciseTracker(exerciseType, {
    enabled: isActive && assessmentStatus === 'running',
  });

  // Screen Flash on Rep Completion (Green for Correct, Red for Incorrect)
  const flashAnim = useRef(new Animated.Value(0)).current;
  const [flashColor, setFlashColor] = useState('transparent');

  const cameraRef = useRef(null);
  const isRecordingRef = useRef(false);
  const recordedVideoUriRef = useRef(null);
  const recordingDeferredRef = useRef(null);
  const [isFinishing, setIsFinishing] = useState(false);

  // Video recording lifecycle for trial capture (records only while running)
  useEffect(() => {
    let recTimer;
    if (isActive && assessmentStatus === 'running' && device && hasPermission) {
      recTimer = setTimeout(() => {
        try {
          if (
            cameraRef.current &&
            !isRecordingRef.current &&
            typeof cameraRef.current.startRecording === 'function'
          ) {
            isRecordingRef.current = true;

            // Prepare deferred promise so stopRecordingAndGetUri can await completion
            let resolveFn = null;
            const finishPromise = new Promise((resolve) => {
              resolveFn = resolve;
            });
            recordingDeferredRef.current = { resolve: resolveFn, promise: finishPromise };

            console.log('[CameraScreen] Starting vision camera recording...');
            cameraRef.current.startRecording({
              onRecordingFinished: (video) => {
                isRecordingRef.current = false;
                const rawPath = video?.path || video?.uri || null;
                const normalized = normalizeVideoUri(rawPath);
                console.log('[CameraScreen] onRecordingFinished resolved trial video:', normalized);
                recordedVideoUriRef.current = normalized;
                if (typeof recordingDeferredRef.current?.resolve === 'function') {
                  recordingDeferredRef.current.resolve(normalized);
                  recordingDeferredRef.current = null;
                }
              },
              onRecordingError: (err) => {
                isRecordingRef.current = false;
                console.log('[CameraScreen] Video recording error:', err?.message || err);
                if (typeof recordingDeferredRef.current?.resolve === 'function') {
                  recordingDeferredRef.current.resolve(null);
                  recordingDeferredRef.current = null;
                }
              },
            });
          }
        } catch (recErr) {
          isRecordingRef.current = false;
          console.log('[CameraScreen] startRecording note:', recErr?.message || recErr);
          if (typeof recordingDeferredRef.current?.resolve === 'function') {
            recordingDeferredRef.current.resolve(null);
            recordingDeferredRef.current = null;
          }
        }
      }, 500);
    }

    return () => {
      clearTimeout(recTimer);
      if (
        isRecordingRef.current &&
        cameraRef.current &&
        typeof cameraRef.current.stopRecording === 'function'
      ) {
        try {
          cameraRef.current.stopRecording();
        } catch (e) {}
        isRecordingRef.current = false;
      }
    };
  }, [isActive, assessmentStatus, device, hasPermission]);

  // Countdown timer loop with scale and opacity animations
  useEffect(() => {
    if (assessmentStatus !== 'countdown') return;

    countdownScaleAnim.setValue(0.3);
    countdownOpacityAnim.setValue(0.2);
    Animated.parallel([
      Animated.spring(countdownScaleAnim, {
        toValue: 1,
        friction: 5,
        tension: 40,
        useNativeDriver: true,
      }),
      Animated.timing(countdownOpacityAnim, {
        toValue: 1,
        duration: 250,
        useNativeDriver: true,
      }),
    ]).start();

    if (currentCountdown > 0) {
      const timer = setTimeout(() => {
        setCurrentCountdown((prev) => prev - 1);
      }, 1000);
      return () => clearTimeout(timer);
    } else {
      // Reached 0 ('GO!') -> transition to active assessment
      const timer = setTimeout(() => {
        resetTracker();
        setElapsedMs(0);
        setAssessmentStatus('running');
      }, 600);
      return () => clearTimeout(timer);
    }
  }, [assessmentStatus, currentCountdown, countdownScaleAnim, countdownOpacityAnim, resetTracker]);

  const stopRecordingAndGetUri = useCallback(async () => {
    if (!isRecordingRef.current) {
      return recordedVideoUriRef.current || null;
    }

    if (!cameraRef.current || typeof cameraRef.current.stopRecording !== 'function') {
      isRecordingRef.current = false;
      return recordedVideoUriRef.current || null;
    }

    try {
      console.log('[CameraScreen] Calling stopRecording on cameraRef...');
      const waitPromise = recordingDeferredRef.current?.promise;

      await cameraRef.current.stopRecording();

      if (waitPromise) {
        const resolvedUri = await Promise.race([
          waitPromise,
          new Promise((resolve) => setTimeout(() => resolve(recordedVideoUriRef.current || null), 3000)),
        ]);
        if (resolvedUri) {
          recordedVideoUriRef.current = resolvedUri;
        }
      } else {
        await new Promise((resolve) => setTimeout(resolve, 600));
      }

      isRecordingRef.current = false;
      return recordedVideoUriRef.current || null;
    } catch (stopErr) {
      console.log('[CameraScreen] stopRecording call note:', stopErr?.message || stopErr);
      isRecordingRef.current = false;
      return recordedVideoUriRef.current || null;
    }
  }, []);

  const handleStartCountdown = useCallback(() => {
    recordedVideoUriRef.current = null;
    resetTracker();
    setElapsedMs(0);
    setCurrentCountdown(countdownSeconds);
    setAssessmentStatus('countdown');
  }, [countdownSeconds, resetTracker]);

  const handleCancelCountdown = useCallback(() => {
    setAssessmentStatus('idle');
  }, []);

  const handleStopAssessment = useCallback(async () => {
    try {
      await stopRecordingAndGetUri();
    } catch (e) {}
    setAssessmentStatus('stopped');
  }, [stopRecordingAndGetUri]);

  const handleResumeAssessment = useCallback(() => {
    setAssessmentStatus('running');
  }, []);

  const handleRestartAssessment = useCallback(() => {
    recordedVideoUriRef.current = null;
    resetTracker();
    setElapsedMs(0);
    setAssessmentStatus('idle');
  }, [resetTracker]);

  useEffect(() => {
    if (lastRepResult && exerciseType !== 'plank') {
      const isCorrectRep = lastRepResult.correct;
      setFlashColor(isCorrectRep ? 'rgba(34, 197, 94, 0.35)' : 'rgba(239, 68, 68, 0.35)');
      flashAnim.setValue(1);
      Animated.timing(flashAnim, {
        toValue: 0,
        duration: 500,
        useNativeDriver: true,
      }).start();
    }
  }, [lastRepResult, flashAnim, exerciseType]);

  const isInMotion =
    fsmState === 'DESCENDING' ||
    fsmState === 'ASCENDING' ||
    fsmState === 'BOTTOM' ||
    fsmState === 'CROUCH_PROPULSION' ||
    fsmState === 'ECCENTRIC' ||
    fsmState === 'CONCENTRIC' ||
    fsmState === 'AIRBORNE' ||
    fsmState === 'RUNNING' ||
    fsmState === 'JUMPING_OUT' ||
    fsmState === 'OVERHEAD_PEAK' ||
    fsmState === 'RETURNING' ||
    fsmState === 'LANDING' ||
    fsmState === 'LANDING_STABILIZE';
  const isCorrect = assessmentStatus === 'running' && !isInMotion && (badgeText === 'CORRECT' || verdict === 'GOOD');
  const isIncorrect = assessmentStatus === 'running' && !isInMotion && (badgeText === 'INCORRECT' || verdict === 'NEEDS_IMPROVEMENT');

  const [elapsedMs, setElapsedMs] = useState(0);
  const elapsedMsRef = useRef(0);
  useEffect(() => {
    elapsedMsRef.current = elapsedMs;
  }, [elapsedMs]);
  useEffect(() => {
    if (!isActive || assessmentStatus !== 'running') return;
    const startTime = Date.now() - elapsedMsRef.current;
    const interval = setInterval(() => {
      setElapsedMs(Date.now() - startTime);
    }, 1000);
    return () => clearInterval(interval);
  }, [isActive, assessmentStatus]);

  const formatTime = (ms) => {
    const totalSeconds = Math.floor(ms / 1000);
    const m = Math.floor(totalSeconds / 60).toString().padStart(2, '0');
    const s = (totalSeconds % 60).toString().padStart(2, '0');
    return `${m}:${s}`;
  };

  const onPoseRef = useRef(onPoseDetected);
  const onNoneRef = useRef(onNoPersonDetected);
  useEffect(() => {
    onPoseRef.current = onPoseDetected;
  }, [onPoseDetected]);
  useEffect(() => {
    onNoneRef.current = onNoPersonDetected;
  }, [onNoPersonDetected]);

  // Live diagnostic overlay toggle (enabled by default in dev/release acceptance testing)
  const [showDiagnostics, setShowDiagnostics] = useState(
    process.env.EXPO_PUBLIC_SHOW_POSE_DIAGNOSTICS !== 'false'
  );
  const [diagSnapshot, setDiagSnapshot] = useState({
    fps: 0,
    frames: 0,
    landmarks: 0,
    avgConfPct: 0,
    rotDeg: 0,
    mirrored: false,
    headY: null,
    hipY: null,
    footY: null,
    frameW: 0,
    frameH: 0,
    lastErr: null,
    rawMissing: 0,
  });
  const diagStatsRef = useRef({
    frames: 0,
    rawMissing: 0,
    fpsWindowStart: Date.now(),
    fpsWindowFrames: 0,
    lastFlushMs: 0,
    lastErr: null,
    lastLogMs: 0,
  });

  // Keep latest callbacks/state in refs so usePoseDetection never re-registers stale closures
  const trackPoseRef = useRef(trackPoseFrame);
  const assessmentStatusRef = useRef(assessmentStatus);
  const deviceRef = useRef(device);
  const cameraPositionRef = useRef(cameraPosition);
  useEffect(() => { trackPoseRef.current = trackPoseFrame; }, [trackPoseFrame]);
  useEffect(() => { assessmentStatusRef.current = assessmentStatus; }, [assessmentStatus]);
  useEffect(() => { deviceRef.current = device; }, [device]);
  useEffect(() => { cameraPositionRef.current = cameraPosition; }, [cameraPosition]);

  // Avoid flooding consumers if parent re-renders every frame
  const lastNoneEmitRef = useRef(0);
  const lastDetectionRef = useRef(0);

  // Auto-clear overlay if no results received for 300ms
  useEffect(() => {
    if (!isActive) return;
    const interval = setInterval(() => {
      if (personDetected && Date.now() - lastDetectionRef.current > 300) {
        setPoseFrame(null);
        setPersonDetected(false);
        onNoneRef.current?.();
      }
    }, 150);
    return () => clearInterval(interval);
  }, [isActive, personDetected]);

  const handleResults = useCallback(
    (result, viewCoordinator) => {
      const stats = diagStatsRef.current;
      const now = Date.now();
      stats.frames += 1;
      stats.fpsWindowFrames += 1;

      try {
        const raw = extractFirstPersonLandmarks(result);
        if (!raw) {
          stats.rawMissing += 1;
          setPoseFrame(null);
          setPersonDetected(false);
          if (now - lastNoneEmitRef.current > 250) {
            lastNoneEmitRef.current = now;
            onNoneRef.current?.();
          }
          if (now - stats.lastFlushMs >= 300) {
            const elapsedWin = Math.max(1, now - stats.fpsWindowStart);
            setDiagSnapshot((prev) => ({
              ...prev,
              fps: Number(((stats.fpsWindowFrames * 1000) / elapsedWin).toFixed(1)),
              frames: stats.frames,
              landmarks: 0,
              rawMissing: stats.rawMissing,
            }));
            stats.lastFlushMs = now;
            if (elapsedWin >= 1000) {
              stats.fpsWindowStart = now;
              stats.fpsWindowFrames = 0;
            }
          }
          return;
        }

        const frameDims = viewCoordinator?.getFrameDims?.(result) ?? {
          width: result.inputImageWidth || 1,
          height: result.inputImageHeight || 1,
        };

        const rotDeg = resolveLandmarkRotationDeg(
          viewCoordinator,
          deviceRef.current?.sensorOrientation,
          'portrait'
        );
        const isMirrored = Boolean(
          viewCoordinator?.mirrored ?? (cameraPositionRef.current === 'front')
        );

        // Critical fix: transform raw sensor-space landmarks into upright portrait [0..1]
        // coordinates matching SkeletonOverlay so gravity/vertical/horizontal checks work on Android!
        const uprightLandmarks = transformLandmarksToUpright(raw, rotDeg, isMirrored);

        const frame = formatPoseFrame(raw, {
          viewCoordinator,
          frameDims,
          minConfidence,
          inferenceTime: result.inferenceTime,
        });

        if (!frame || !frame.personDetected) {
          setPoseFrame(null);
          setPersonDetected(false);
          onNoneRef.current?.();
          return;
        }

        setPoseFrame(frame);
        setPersonDetected(true);
        lastDetectionRef.current = now;
        onPoseRef.current?.(frame);

        // Ingest UPRIGHT landmarks into exercise engine only while assessment is active and running
        if (assessmentStatusRef.current === 'running') {
          if (uprightLandmarks && uprightLandmarks.length >= 29) {
            trackPoseRef.current(uprightLandmarks, frameDims);
          } else if (frame.keypoints && frame.keypoints.length >= 29) {
            trackPoseRef.current(frame.keypoints, frameDims);
          }
        }

        // Throttled diagnostic snapshot (max ~4 Hz) & sparse logcat trace (~1 Hz)
        const headLm = uprightLandmarks?.[0];
        const hipLm = uprightLandmarks?.[23];
        const footLm = uprightLandmarks?.[27];
        if (now - stats.lastFlushMs >= 250) {
          const elapsedWin = Math.max(1, now - stats.fpsWindowStart);
          const fps = Number(((stats.fpsWindowFrames * 1000) / elapsedWin).toFixed(1));
          stats.lastFlushMs = now;
          if (elapsedWin >= 1000) {
            stats.fpsWindowStart = now;
            stats.fpsWindowFrames = 0;
          }
          setDiagSnapshot({
            fps,
            frames: stats.frames,
            landmarks: raw.length,
            avgConfPct: Math.round((frame.averageConfidence ?? 0) * 100),
            rotDeg,
            mirrored: isMirrored,
            headY: headLm ? Number(headLm.y.toFixed(2)) : null,
            hipY: hipLm ? Number(hipLm.y.toFixed(2)) : null,
            footY: footLm ? Number(footLm.y.toFixed(2)) : null,
            frameW: Math.round(frameDims.width || 0),
            frameH: Math.round(frameDims.height || 0),
            lastErr: stats.lastErr,
            rawMissing: stats.rawMissing,
          });
        }
        if (now - stats.lastLogMs >= 1500) {
          stats.lastLogMs = now;
          console.log(
            `[POSE_DIAG] ex=${exerciseType} status=${assessmentStatusRef.current} lm=${raw.length} rot=${rotDeg} mir=${isMirrored} dims=${Math.round(frameDims.width)}x${Math.round(frameDims.height)} headY=${headLm?.y?.toFixed(2)} hipY=${hipLm?.y?.toFixed(2)} footY=${footLm?.y?.toFixed(2)} conf=${Math.round((frame.averageConfidence ?? 0) * 100)}%`
          );
        }
      } catch (err) {
        const msg = err?.message || String(err);
        stats.lastErr = msg;
        setDetectionError(`Pose error: ${msg}`);
        console.warn('[CameraScreen] handleResults error:', msg);
      }
    },
    [minConfidence, exerciseType]
  );

  const handleError = useCallback((error) => {
    const msg = error?.message || String(error || '');
    if (
      msg.toLowerCase().includes('model') ||
      msg.toLowerCase().includes('asset') ||
      msg.toLowerCase().includes('task') ||
      msg.toLowerCase().includes('not found')
    ) {
      setDetectionError('Pose AI model asset missing. Ensure pose_landmarker_lite.task is bundled.');
    } else {
      setDetectionError(msg || 'Pose detection failed');
    }
  }, []);

  const handleFinishTest = useCallback(async () => {
    if (isFinishing) return;
    setIsFinishing(true);

    try {
      const capturedVideoUri = await stopRecordingAndGetUri();
      setAssessmentStatus('stopped');

      const summary = getSummary ? getSummary() : null;
      const completedValidReps = Number(summary?.validReps ?? validReps) || 0;
      const completedInvalidReps = Number(summary?.invalidReps ?? invalidReps) || 0;
      const completedTotalReps = Number(summary?.totalReps)
        || completedValidReps + completedInvalidReps
        || Number(repCount)
        || 0;
      const durationSeconds = Math.round(elapsedMs / 1000);
      const score = isBroadJump
        ? (bestDistanceM > 0 ? bestDistanceM : 0)
        : isVerticalJump
        ? (bestHeightCm > 0 ? bestHeightCm : 0)
        : isSprint
        ? (sprintTimeSeconds > 0 ? sprintTimeSeconds : durationSeconds)
        : isPlank
        ? Math.floor(properHoldSeconds || 0)
        : completedValidReps;
      const feedbackResult = generateAssessmentFeedback({
        exercise: exerciseType,
        score,
        validReps: completedValidReps,
        invalidReps: completedInvalidReps,
        metadata: summary || {},
        lastRepResult,
      });
      const feedback = feedbackResult.summary;
      
      const videoUri = capturedVideoUri || recordedVideoUriRef.current || null;
      console.log('[CameraScreen] handleFinishTest attached videoUri:', videoUri);

      const resolvedUserId = params.userId || currentUser?.uid || 'guest:anonymous';
      const clientUuid = (typeof crypto !== 'undefined' && crypto.randomUUID)
        ? crypto.randomUUID()
        : `camera_${Date.now()}_${Math.random().toString(36).substring(2, 10)}`;

      const sessionPayload = {
        client_uuid: clientUuid,
        userId: resolvedUserId,
        exerciseType,
        testId: params.testId || exerciseType,
        testName: params.testName || exerciseType.toUpperCase(),
        repCount: isRepTest ? completedTotalReps : (isVerticalJump ? (completedValidReps + completedInvalidReps || (score > 0 ? 1 : 0)) : 0),
        score,
        feedback,
        duration: durationSeconds,
        validReps: isRepTest ? completedValidReps : (isVerticalJump ? (completedValidReps > 0 ? completedValidReps : (score > 0 ? 1 : 0)) : 0),
        invalidReps: isRepTest ? completedInvalidReps : 0,
        repHistory: (isRepTest || isVerticalJump) ? (summary?.repHistory || repHistory) : [],
        metadata: summary ? JSON.stringify(summary) : null,
        videoUri,
        videoUploadStatus: videoUri ? 'pending' : 'none',
        timestamp: Date.now(),
      };

      if (navigation?.replace) {
        navigation.replace('AssessmentResults', { session: sessionPayload });
      } else if (navigation?.navigate) {
        navigation.navigate('AssessmentResults', { session: sessionPayload });
      }

      // Persistence must not block the results screen on a device with a
      // slow SQLite open or unavailable network.
      AssessmentController.recordSession(sessionPayload).catch((dbErr) => {
        console.warn('[CameraScreen] Database save note:', dbErr);
      });
    } catch (err) {
      console.warn('[CameraScreen] Finish error:', err);
      if (navigation) navigation.goBack();
    } finally {
      setIsFinishing(false);
    }
  }, [
    isFinishing,
    stopRecordingAndGetUri,
    elapsedMs,
    exerciseType,
    bestDistanceM,
    bestHeightCm,
    sprintTimeSeconds,
    properHoldSeconds,
    validReps,
    repCount,
    invalidReps,
    repHistory,
    coachingCue,
    getSummary,
    params,
    currentUser,
    navigation,
  ]);

  const poseDetection = usePoseDetection(
    {
      onResults: handleResults,
      onError: handleError,
    },
    RunningMode.LIVE_STREAM,
    POSE_MODEL_FILE,
    {
      numPoses: 1,
      minPoseDetectionConfidence: 0.5,
      minPosePresenceConfidence: 0.5,
      minTrackingConfidence: 0.5,
      shouldOutputSegmentationMasks: false,
      delegate: Delegate.GPU,
      mirrorMode: cameraPosition === 'front' ? 'mirror-front-only' : 'none',
      fpsMode: targetFps || 18,
    }
  );

  useEffect(() => {
    if (device) {
      poseDetection.cameraDeviceChangeHandler(device);
    }
  }, [device, poseDetection]);

  useEffect(() => {
    poseDetection.resizeModeChangeHandler('cover');
  }, [poseDetection]);

  // Safely access camera view dimensions with fallbacks
  const overlaySize = useMemo(() => {
    if (!poseDetection?.cameraViewDimensions) {
      // Return reasonable fallbacks while waiting for camera initialization
      return { width: 0, height: 0 };
    }
    return poseDetection.cameraViewDimensions;
  }, [poseDetection]);

  const [statusLabel, setStatusLabel] = useState('Position full body in frame');
  const lastStatusUpdateRef = useRef(0);

  useEffect(() => {
    const now = Date.now();
    // Throttle top-bar text measurement updates to at most twice per second
    if (now - lastStatusUpdateRef.current < 500 && personDetected) {
      return;
    }
    lastStatusUpdateRef.current = now;

    if (detectionError) {
      setStatusLabel(detectionError);
    } else if (!personDetected) {
      setStatusLabel('No person detected — step into frame');
    } else {
      const low = poseFrame?.keypoints?.filter((k) => k.isLowConfidence).length ?? 0;
      if (low > 10) {
        setStatusLabel('Tracking weak — improve lighting / full body in view');
      } else {
        setStatusLabel(
          `Tracking · ${poseFrame?.visibleCount ?? 0}/33 joints · ${Math.round(
            (poseFrame?.averageConfidence ?? 0) * 100
          )}%`
        );
      }
    }
  }, [detectionError, personDetected, poseFrame]);

  if (!hasPermission) {
    return (
      <View style={[styles.center, { paddingTop: insets.top }]}>
        <MaterialIcons name="videocam-off" size={48} color={colors.darkTextSecondary} />
        <Text style={styles.permissionTitle}>Camera access needed</Text>
        <Text style={styles.permissionBody}>
          Sports AI uses the camera for on-device pose detection during assessments.
        </Text>
        <TouchableOpacity style={styles.primaryBtn} onPress={requestPermission}>
          <Text style={styles.primaryBtnText}>Allow camera</Text>
        </TouchableOpacity>
        {navigation ? (
          <TouchableOpacity onPress={() => navigation.goBack()} style={styles.linkBtn}>
            <Text style={styles.linkText}>Go back</Text>
          </TouchableOpacity>
        ) : null}
      </View>
    );
  }

  if (!device) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={colors.hudCyan} />
        <Text style={styles.permissionBody}>Starting camera…</Text>
      </View>
    );
  }

  return (
    <View style={styles.root}>
      <Camera
        ref={cameraRef}
        style={StyleSheet.absoluteFill}
        device={device}
        format={format}
        isActive={isActive}
        pixelFormat="rgb"
        resizeMode="cover"
        frameProcessor={poseDetection.frameProcessor}
        onLayout={poseDetection.cameraViewLayoutChangeHandler}
        onOutputOrientationChanged={poseDetection.cameraOrientationChangedHandler}
        photo={false}
        video={true}
        audio={false}
      />

      {/* Screen Flash on Rep Result */}
      <Animated.View
        pointerEvents="none"
        style={[
          StyleSheet.absoluteFill,
          {
            backgroundColor: flashColor,
            opacity: flashAnim,
            zIndex: 99,
          },
        ]}
      />

      {personDetected ? (
        <SkeletonOverlay
          keypoints={poseFrame?.keypoints}
          width={overlaySize.width}
          height={overlaySize.height}
          minConfidence={minConfidence}
          showLowConfidence
        />
      ) : null}

      {/* Top Header Bar */}
      <View style={[styles.topBar, { paddingTop: insets.top + 8 }]}>
        {navigation ? (
          <TouchableOpacity
            style={styles.iconBtn}
            onPress={() => navigation.goBack()}
            accessibilityLabel="Close camera"
          >
            <MaterialIcons name="close" size={24} color={colors.darkTextPrimary} />
          </TouchableOpacity>
        ) : (
          <View style={styles.iconBtn} />
        )}

        <View style={styles.titleBlock}>
          <View style={styles.titleRow}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1, marginRight: 6 }}>
              <Text style={styles.title} numberOfLines={1}>
                {params.testName || exerciseType.toUpperCase()}
              </Text>
              {personDetected && bodyOrientation?.label ? (
                <View style={[styles.orientPill, bodyOrientation.isSidewise && styles.orientPillSide]}>
                  <MaterialIcons
                    name={bodyOrientation.isSidewise ? 'switch-camera' : 'person'}
                    size={11}
                    color={bodyOrientation.isSidewise ? '#22C55E' : colors.hudCyan}
                  />
                  <Text style={[styles.orientPillText, bodyOrientation.isSidewise && { color: '#22C55E' }]}>
                    {bodyOrientation.label}
                  </Text>
                </View>
              ) : null}
            </View>
            <View
              style={[
                styles.timerPill,
                assessmentStatus === 'running' && styles.timerPillRunning,
                assessmentStatus === 'stopped' && styles.timerPillStopped,
              ]}
            >
              {assessmentStatus === 'running' ? (
                <View style={styles.recDot} />
              ) : (
                <MaterialIcons
                  name={assessmentStatus === 'stopped' ? 'pause-circle-filled' : 'timer'}
                  size={14}
                  color={assessmentStatus === 'stopped' ? '#F59E0B' : colors.hudCyan}
                />
              )}
              <Text
                style={[
                  styles.timerText,
                  assessmentStatus === 'running' && styles.timerTextRunning,
                  assessmentStatus === 'stopped' && { color: '#F59E0B' },
                ]}
              >
                {assessmentStatus === 'countdown' ? `STARTING: ${currentCountdown}s` : formatTime(elapsedMs)}
              </Text>
            </View>
          </View>
          <Text style={styles.subtitle} numberOfLines={1}>
            {assessmentStatus === 'idle'
              ? 'Stand in view · Select timer & press Start'
              : assessmentStatus === 'countdown'
              ? 'Get into starting position...'
              : assessmentStatus === 'stopped'
              ? 'Assessment stopped · Review or finish'
              : statusLabel}
          </Text>
        </View>

        <TouchableOpacity
          style={styles.iconBtn}
          onPress={() => setCameraPosition((p) => (p === 'front' ? 'back' : 'front'))}
          accessibilityLabel="Switch camera"
        >
          <MaterialIcons name="flip-camera-ios" size={24} color={colors.darkTextPrimary} />
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.iconBtn}
          onPress={() => setShowDiagnostics((v) => !v)}
          accessibilityLabel="Toggle diagnostics"
        >
          <MaterialIcons
            name="bug-report"
            size={20}
            color={showDiagnostics ? colors.hudCyan : colors.darkTextSecondary}
          />
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.iconBtn}
          onPress={() => setIsActive((v) => !v)}
          accessibilityLabel={isActive ? 'Pause' : 'Resume'}
        >
          <MaterialIcons
            name={isActive ? 'pause' : 'play-arrow'}
            size={24}
            color={colors.darkTextPrimary}
          />
        </TouchableOpacity>
      </View>

      {/* Live Telemetry HUD Cards (Visible when person is in view) */}
      {personDetected ? (
        <View style={[styles.hudContainer, { top: insets.top + 68 }]}>
          <View style={styles.metricCardsRow}>
            {/* 1. Counter / Distance / Height / Time / Proper Hold Card */}
            {isBroadJump ? (
              <View style={[styles.hudCard, styles.hudCardCorrect]}>
                <View style={styles.hudCardHeader}>
                  <MaterialIcons name="straighten" size={13} color="#06B6D4" />
                  <Text style={[styles.hudCardLabelCorrect, { color: '#06B6D4' }]}>DISTANCE</Text>
                </View>
                <Text style={[styles.hudCardNumberCorrect, { color: '#06B6D4', fontSize: 20 }]}>
                  {jumpDistanceMeters > 0 ? `${jumpDistanceMeters.toFixed(2)}m` : '--'}
                </Text>
              </View>
            ) : isVerticalJump ? (
              <View style={[styles.hudCard, styles.hudCardCorrect]}>
                <View style={styles.hudCardHeader}>
                  <MaterialIcons name="height" size={13} color="#06B6D4" />
                  <Text style={[styles.hudCardLabelCorrect, { color: '#06B6D4' }]}>HEIGHT</Text>
                </View>
                <Text style={[styles.hudCardNumberCorrect, { color: '#06B6D4', fontSize: 20 }]}>
                  {jumpHeightCm > 0 ? `${jumpHeightCm.toFixed(1)}cm` : '--'}
                </Text>
              </View>
            ) : isSprint ? (
              <View style={[styles.hudCard, styles.hudCardCorrect]}>
                <View style={styles.hudCardHeader}>
                  <MaterialIcons name="timer" size={13} color="#06B6D4" />
                  <Text style={[styles.hudCardLabelCorrect, { color: '#06B6D4' }]}>TIME</Text>
                </View>
                <Text style={[styles.hudCardNumberCorrect, { color: '#06B6D4', fontSize: 20 }]}>
                  {sprintTimeSeconds > 0 ? `${sprintTimeSeconds.toFixed(2)}s` : formatTime(elapsedMs)}
                </Text>
              </View>
            ) : isPlank ? (
              <View style={[styles.hudCard, styles.hudCardCorrect]}>
                <View style={styles.hudCardHeader}>
                  <MaterialIcons name="timer" size={13} color="#22C55E" />
                  <Text style={[styles.hudCardLabelCorrect, { color: '#22C55E' }]}>PROPER HOLD</Text>
                </View>
                <Text style={[styles.hudCardNumberCorrect, { color: '#22C55E', fontSize: 20 }]}>
                  {`${Math.floor(properHoldSeconds || 0)}s`}
                </Text>
              </View>
            ) : isRepTest ? (
              <View style={[styles.hudCard, styles.hudCardCorrect]}>
                <View style={styles.hudCardHeader}>
                  <MaterialIcons name="check-circle" size={13} color="#22C55E" />
                  <Text style={styles.hudCardLabelCorrect}>CORRECT</Text>
                </View>
                <Text style={styles.hudCardNumberCorrect}>{validReps}</Text>
              </View>
            ) : (
              <View style={[styles.hudCard, styles.hudCardCorrect]}>
                <View style={styles.hudCardHeader}>
                  <MaterialIcons name="timer" size={13} color="#06B6D4" />
                  <Text style={[styles.hudCardLabelCorrect, { color: '#06B6D4' }]}>ELAPSED</Text>
                </View>
                <Text style={[styles.hudCardNumberCorrect, { color: '#06B6D4', fontSize: 20 }]}>
                  {formatTime(elapsedMs)}
                </Text>
              </View>
            )}

            {/* 2. Incorrect Reps / Best Jump / Cadence / Alignment Card */}
            {isBroadJump ? (
              <View style={[styles.hudCard, styles.hudCardCorrect]}>
                <View style={styles.hudCardHeader}>
                  <MaterialIcons name="emoji-events" size={13} color="#F59E0B" />
                  <Text style={[styles.hudCardLabelCorrect, { color: '#F59E0B' }]}>BEST JUMP</Text>
                </View>
                <Text style={[styles.hudCardNumberCorrect, { color: '#F59E0B', fontSize: 20 }]}>
                  {bestDistanceM > 0 ? `${bestDistanceM.toFixed(2)}m` : '--'}
                </Text>
              </View>
            ) : isVerticalJump ? (
              <View style={[styles.hudCard, styles.hudCardCorrect]}>
                <View style={styles.hudCardHeader}>
                  <MaterialIcons name="emoji-events" size={13} color="#F59E0B" />
                  <Text style={[styles.hudCardLabelCorrect, { color: '#F59E0B' }]}>BEST JUMP</Text>
                </View>
                <Text style={[styles.hudCardNumberCorrect, { color: '#F59E0B', fontSize: 20 }]}>
                  {bestHeightCm > 0 ? `${bestHeightCm.toFixed(1)}cm` : '--'}
                </Text>
              </View>
            ) : isSprint ? (
              <View style={[styles.hudCard, styles.hudCardCorrect]}>
                <View style={styles.hudCardHeader}>
                  <MaterialIcons name="speed" size={13} color="#F59E0B" />
                  <Text style={[styles.hudCardLabelCorrect, { color: '#F59E0B' }]}>CADENCE</Text>
                </View>
                <Text style={[styles.hudCardNumberCorrect, { color: '#F59E0B', fontSize: 20 }]}>
                  {cadenceSpm > 0 ? `${cadenceSpm} SPM` : '--'}
                </Text>
              </View>
            ) : isPlank ? (
              <View style={[styles.hudCard, isProperHold ? styles.hudCardCorrect : styles.hudCardIncorrect]}>
                <View style={styles.hudCardHeader}>
                  <MaterialIcons
                    name={isProperHold ? "accessibility-new" : "warning"}
                    size={13}
                    color={isProperHold ? "#06B6D4" : (fsmState === 'SAG' || fsmState === 'PIKE' ? "#EF4444" : "#F59E0B")}
                  />
                  <Text style={[styles.hudCardLabelCorrect, { color: isProperHold ? "#06B6D4" : (fsmState === 'SAG' || fsmState === 'PIKE' ? "#EF4444" : "#F59E0B") }]}>
                    ALIGNMENT
                  </Text>
                </View>
                <Text style={[styles.hudCardNumberCorrect, { color: isProperHold ? "#06B6D4" : (fsmState === 'SAG' || fsmState === 'PIKE' ? "#EF4444" : "#F59E0B"), fontSize: 16 }]}>
                  {isProperHold ? 'PROPER' : (fsmState === 'SAG' ? 'SAG' : (fsmState === 'PIKE' ? 'PIKE' : 'PAUSED'))}
                </Text>
              </View>
            ) : isRepTest ? (
              <View style={[styles.hudCard, styles.hudCardIncorrect]}>
                <View style={styles.hudCardHeader}>
                  <MaterialIcons name="cancel" size={13} color="#EF4444" />
                  <Text style={styles.hudCardLabelIncorrect}>INCORRECT</Text>
                </View>
                <Text style={styles.hudCardNumberIncorrect}>{invalidReps}</Text>
              </View>
            ) : (
              <View style={[styles.hudCard, styles.hudCardCorrect]}>
                <View style={styles.hudCardHeader}>
                  <MaterialIcons name="insights" size={13} color="#F59E0B" />
                  <Text style={[styles.hudCardLabelCorrect, { color: '#F59E0B' }]}>STATUS</Text>
                </View>
                <Text style={[styles.hudCardNumberCorrect, { color: '#F59E0B', fontSize: 16 }]}>
                  ACTIVE
                </Text>
              </View>
            )}

            {/* 3. Form Status Badge Card (Correct / Incorrect / In Motion / Plank Status) */}
            <View style={styles.hudCard}>
              <Text style={styles.hudCardLabel}>STATUS</Text>
              {exerciseType === 'plank' ? (
                <View
                  style={[
                    styles.phaseBadge,
                    isProperHold
                      ? styles.phaseBadgeCorrect
                      : (fsmState === 'SAG' || fsmState === 'PIKE')
                      ? styles.phaseBadgeIncorrect
                      : styles.phaseBadgeNeutral,
                  ]}
                >
                  <MaterialIcons
                    name={
                      isProperHold
                        ? 'check-circle'
                        : (fsmState === 'SAG' || fsmState === 'PIKE')
                        ? 'warning'
                        : 'pause-circle'
                    }
                    size={14}
                    color={
                      isProperHold
                        ? '#22C55E'
                        : (fsmState === 'SAG' || fsmState === 'PIKE')
                        ? '#EF4444'
                        : colors.hudCyan
                    }
                  />
                  <Text
                    style={[
                      styles.phaseBadgeText,
                      {
                        color: isProperHold
                          ? '#22C55E'
                          : (fsmState === 'SAG' || fsmState === 'PIKE')
                          ? '#EF4444'
                          : colors.hudCyan,
                      },
                    ]}
                    numberOfLines={1}
                  >
                    {isProperHold
                      ? `HOLDING • ${Math.floor(properHoldSeconds || 0)}s`
                      : fsmState === 'SAG'
                      ? 'PAUSED • SAG'
                      : fsmState === 'PIKE'
                      ? 'PAUSED • PIKE'
                      : fsmState === 'ALIGN_BODY'
                      ? 'ALIGN BODY'
                      : 'READY'}
                  </Text>
                </View>
              ) : (
                <View
                  style={[
                    styles.phaseBadge,
                    isCorrect && styles.phaseBadgeCorrect,
                    isIncorrect && styles.phaseBadgeIncorrect,
                    !isCorrect && !isIncorrect && styles.phaseBadgeNeutral,
                  ]}
                >
                  <MaterialIcons
                    name={
                      isInMotion
                        ? 'fitness-center'
                        : isCorrect
                        ? 'check-circle'
                        : isIncorrect
                        ? 'cancel'
                        : 'accessibility-new'
                    }
                    size={14}
                    color={
                      isInMotion
                        ? colors.hudCyan
                        : isCorrect
                        ? '#22C55E'
                        : isIncorrect
                        ? '#EF4444'
                        : colors.hudCyan
                    }
                  />
                  <Text
                    style={[
                      styles.phaseBadgeText,
                      {
                        color: isInMotion
                          ? colors.hudCyan
                          : isCorrect
                          ? '#22C55E'
                          : isIncorrect
                          ? '#EF4444'
                          : colors.hudCyan,
                      },
                    ]}
                    numberOfLines={1}
                  >
                    {isInMotion
                      ? (fsmState === 'CROUCH_PROPULSION'
                          ? 'CROUCHING'
                          : fsmState === 'ECCENTRIC'
                          ? 'DIPPING'
                          : fsmState === 'CONCENTRIC'
                          ? 'PROPEL'
                          : fsmState === 'AIRBORNE'
                          ? 'IN FLIGHT'
                          : fsmState === 'RUNNING'
                          ? (footStrikeType ? `${footStrikeType}` : 'SPRINTING')
                          : fsmState === 'JUMPING_OUT'
                          ? 'JUMPING OUT'
                          : fsmState === 'OVERHEAD_PEAK'
                          ? 'PEAK REACHED'
                          : (fsmState === 'LANDING' || fsmState === 'LANDING_STABILIZE')
                          ? 'LANDING'
                          : 'IN MOTION')
                      : (isRepTest && isCorrect)
                      ? (tier ? `CORRECT • ${tier}` : 'CORRECT')
                      : (isRepTest && isIncorrect)
                      ? (tier ? `INCORRECT • ${tier}` : 'INCORRECT')
                      : 'READY'}
                  </Text>
                </View>
              )}
            </View>
          </View>
        </View>
      ) : null}

      {/* Throttled Assessment Diagnostics Overlay (4 Hz max, zero sensitive athlete info) */}
      {showDiagnostics ? (
        <View style={[styles.diagOverlay, { top: insets.top + 140 }]} pointerEvents="none">
          <Text style={styles.diagTitle}>DIAG · {params.testId || exerciseType} ({cameraPosition})</Text>
          <Text style={styles.diagLine}>FPS: {diagSnapshot.fps} | f={diagSnapshot.frames} | miss={diagSnapshot.rawMissing}</Text>
          <Text style={styles.diagLine}>LM: {diagSnapshot.landmarks}/33 | vis={diagSnapshot.avgConfPct}% | {diagSnapshot.frameW}x{diagSnapshot.frameH}</Text>
          <Text style={styles.diagLine}>Rot: {diagSnapshot.rotDeg}° | mir={diagSnapshot.mirrored ? 'Y' : 'N'} | {bodyOrientation?.label || '-'}</Text>
          <Text style={styles.diagLine}>Y H/P/F: {diagSnapshot.headY ?? '-'}/{diagSnapshot.hipY ?? '-'}/{diagSnapshot.footY ?? '-'}</Text>
          <Text style={styles.diagLine}>FSM: {fsmState} | ang={Math.round(currentAngle || 0)}° | {assessmentStatus}</Text>
          <Text style={styles.diagLine}>
            {isPlank
              ? `Hold: ${properHoldSeconds.toFixed(1)}s (${isProperHold ? 'PROPER' : 'PAUSED'})`
              : isVerticalJump
              ? `VJ: ${jumpHeightCm.toFixed(1)}cm (best ${bestHeightCm.toFixed(1)})`
              : `Reps: ${validReps} OK / ${invalidReps} BAD`}
          </Text>
          <Text style={styles.diagLine}>
            TCN: {lastRepResult?.modelStatus ? `${lastRepResult.modelStatus} (${lastRepResult.modelConfidence?.toFixed?.(2) ?? '-'})` : 'advisory'}
          </Text>
          {(diagSnapshot.lastErr || detectionError) ? (
            <Text style={styles.diagErr} numberOfLines={2}>ERR: {diagSnapshot.lastErr || detectionError}</Text>
          ) : null}
        </View>
      ) : null}

      {/* Live Biomechanical Depth & Movement Progress Bar */}
      {personDetected && ['squats', 'pushups', 'lunges', 'situps', 'partialCurlUp', 'jumping_jacks', 'plank', 'standingLongJump', 'verticalJump'].includes(exerciseType) ? (
        <View style={[styles.depthBarContainer, { top: insets.top + 140 }]}>
          <Text style={styles.depthBarTitle}>
            {['situps', 'partialCurlUp'].includes(exerciseType)
              ? 'FLEX'
              : exerciseType === 'jumping_jacks'
              ? 'SPREAD'
              : exerciseType === 'plank'
              ? 'ALIGN'
              : exerciseType === 'standingLongJump'
              ? 'CROUCH'
              : exerciseType === 'verticalJump'
              ? 'DIP'
              : 'DEPTH'}
          </Text>
          <View style={styles.depthBarTrack}>
            <View style={styles.depthBarTargetLine} />
            <View
              style={[
                styles.depthBarFill,
                {
                  height: `${Math.round(Math.min(Math.max(depthProgress || 0, 0), 1) * 100)}%`,
                  backgroundColor: depthColor || '#22C55E',
                },
              ]}
            />
          </View>
        </View>
      ) : null}

      {/* Centered Countdown HUD Modal */}
      {assessmentStatus === 'countdown' ? (
        <View style={styles.countdownBackdrop} pointerEvents="box-none">
          <View style={styles.countdownCard}>
            <Text style={styles.countdownHeader}>GET IN POSITION</Text>
            <Animated.View
              style={[
                styles.countdownRing,
                currentCountdown === 0 && styles.countdownRingGo,
                {
                  transform: [{ scale: countdownScaleAnim }],
                  opacity: countdownOpacityAnim,
                },
              ]}
            >
              <Text
                style={[
                  styles.countdownNumberText,
                  currentCountdown === 0 && styles.countdownGoText,
                ]}
              >
                {currentCountdown > 0 ? currentCountdown : 'GO!'}
              </Text>
            </Animated.View>
            <Text style={styles.countdownInstructionText}>
              {currentCountdown > 0
                ? `Assessment starts in ${currentCountdown} seconds`
                : 'Begin your assessment now!'}
            </Text>
            <TouchableOpacity
              style={styles.countdownCancelPill}
              onPress={handleCancelCountdown}
              activeOpacity={0.7}
            >
              <MaterialIcons name="close" size={16} color={colors.darkTextSecondary} />
              <Text style={styles.countdownCancelPillText}>Cancel</Text>
            </TouchableOpacity>
          </View>
        </View>
      ) : null}

      {/* Floating Action & Corrective Feedback Area at Bottom */}
      <View style={[styles.bottomControlArea, { paddingBottom: insets.bottom + 16 }]}>
        {/* Real-Time Corrective Coaching Feedback Pill */}
        <View
          style={[
            styles.feedbackPill,
            (exerciseType === 'plank' ? isProperHold : isCorrect) && styles.feedbackPillGood,
            (exerciseType === 'plank' ? (fsmState === 'SAG' || fsmState === 'PIKE') : isIncorrect) && styles.feedbackPillWarning,
          ]}
        >
          <MaterialIcons
            name={
              exerciseType === 'plank'
                ? (isProperHold ? 'check-circle' : (fsmState === 'SAG' || fsmState === 'PIKE' ? 'warning' : 'accessibility-new'))
                : (isCorrect
                  ? 'check-circle'
                  : isIncorrect
                  ? 'cancel'
                  : personDetected
                  ? 'lightbulb'
                  : 'accessibility-new')
            }
            size={22}
            color={
              exerciseType === 'plank'
                ? (isProperHold ? '#22C55E' : (fsmState === 'SAG' || fsmState === 'PIKE' ? '#EF4444' : colors.hudCyan))
                : (isCorrect
                  ? '#22C55E'
                  : isIncorrect
                  ? '#EF4444'
                  : personDetected
                  ? colors.hudCyan
                  : colors.amber)
            }
          />
          <Text style={styles.feedbackText} numberOfLines={2}>
            {coachingCue || (
              assessmentStatus === 'idle'
                ? (personDetected ? 'Full body in view. Select timer & press Start!' : 'Position full body inside camera frame.')
                : assessmentStatus === 'countdown'
                ? 'Prepare into starting posture.'
                : assessmentStatus === 'stopped'
                ? (isBroadJump
                    ? `Assessment paused. Best jump: ${bestDistanceM > 0 ? `${bestDistanceM.toFixed(2)}m` : '--'}.`
                    : isVerticalJump
                    ? `Assessment paused. Best height: ${bestHeightCm > 0 ? `${bestHeightCm.toFixed(1)}cm` : '--'}.`
                    : isSprint
                    ? `Assessment paused. Sprint time: ${sprintTimeSeconds > 0 ? `${sprintTimeSeconds.toFixed(2)}s` : `${(elapsedMs / 1000).toFixed(1)}s`}.`
                    : isPlank
                    ? `Assessment paused. Proper hold: ${Math.floor(properHoldSeconds || 0)}s.`
                    : isRepTest
                    ? `Assessment paused. Valid reps: ${validReps}.`
                    : 'Assessment paused. Press Finish to complete.')
                : (personDetected ? 'Assessment active. Maintain steady tempo.' : 'Position full body inside camera frame.')
            )}
          </Text>
        </View>

        {/* State-Based Action Controls */}
        {assessmentStatus === 'idle' ? (
          <View style={styles.idleControlsContainer}>
            {/* Timer Duration Selection (3 sec vs 5 sec) */}
            <View style={styles.timerSelectorContainer}>
              <Text style={styles.timerSelectorLabel}>START TIMER DELAY:</Text>
              <View style={styles.timerPillsRow}>
                <TouchableOpacity
                  style={[
                    styles.timerOptionPill,
                    countdownSeconds === 3 && styles.timerOptionPillActive,
                  ]}
                  onPress={() => setCountdownSeconds(3)}
                  activeOpacity={0.7}
                >
                  <MaterialIcons
                    name="timer"
                    size={16}
                    color={countdownSeconds === 3 ? colors.onPrimary : colors.hudCyan}
                  />
                  <Text
                    style={[
                      styles.timerOptionPillText,
                      countdownSeconds === 3 && styles.timerOptionPillTextActive,
                    ]}
                  >
                    3 Seconds
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[
                    styles.timerOptionPill,
                    countdownSeconds === 5 && styles.timerOptionPillActive,
                  ]}
                  onPress={() => setCountdownSeconds(5)}
                  activeOpacity={0.7}
                >
                  <MaterialIcons
                    name="timer"
                    size={16}
                    color={countdownSeconds === 5 ? colors.onPrimary : colors.hudCyan}
                  />
                  <Text
                    style={[
                      styles.timerOptionPillText,
                      countdownSeconds === 5 && styles.timerOptionPillTextActive,
                    ]}
                  >
                    5 Seconds
                  </Text>
                </TouchableOpacity>
              </View>
            </View>

            {/* Start Button */}
            <TouchableOpacity
              style={styles.startBtn}
              onPress={handleStartCountdown}
              activeOpacity={0.85}
            >
              <View style={styles.startBtnIconWrap}>
                <MaterialIcons name="play-arrow" size={26} color={colors.onPrimary} />
              </View>
              <Text style={styles.startBtnText}>
                Start Assessment ({countdownSeconds}s Countdown)
              </Text>
            </TouchableOpacity>
          </View>
        ) : assessmentStatus === 'running' ? (
          <View style={styles.runningControlsRow}>
            {/* Stop Assessment Button */}
            <TouchableOpacity
              style={styles.stopBtn}
              onPress={handleStopAssessment}
              activeOpacity={0.85}
            >
              <MaterialIcons name="stop" size={24} color="#FFFFFF" />
              <Text style={styles.stopBtnText}>Stop</Text>
            </TouchableOpacity>

            {/* Finish & View Results Button */}
            <TouchableOpacity
              style={[styles.finishInlineBtn, isFinishing && { opacity: 0.7 }]}
              onPress={handleFinishTest}
              disabled={isFinishing}
              activeOpacity={0.85}
            >
              {isFinishing ? (
                <ActivityIndicator size="small" color={colors.onPrimary} style={{ marginRight: 6 }} />
              ) : (
                <MaterialIcons name="check-circle" size={22} color={colors.onPrimary} />
              )}
              <Text style={styles.finishInlineBtnText}>
                {isFinishing ? 'Saving Trial...' : 'Finish & Results'}
              </Text>
            </TouchableOpacity>
          </View>
        ) : assessmentStatus === 'stopped' ? (
          <View style={styles.stoppedControlsContainer}>
            {/* Finish Primary Action */}
            <TouchableOpacity
              style={[styles.finishBtn, isFinishing && { opacity: 0.7 }]}
              onPress={handleFinishTest}
              disabled={isFinishing}
              activeOpacity={0.85}
            >
              {isFinishing ? (
                <ActivityIndicator size="small" color={colors.onPrimary} style={{ marginRight: 6 }} />
              ) : (
                <MaterialIcons name="check-circle" size={22} color={colors.onPrimary} />
              )}
              <Text style={styles.finishBtnText}>
                {isFinishing
                  ? 'Finalizing Trial Video...'
                  : (isBroadJump
                      ? `Finish & View Results (${bestDistanceM > 0 ? `${bestDistanceM.toFixed(2)}m` : 'Jump Completed'})`
                      : isVerticalJump
                      ? `Finish & View Results (${bestHeightCm > 0 ? `${bestHeightCm.toFixed(1)}cm` : 'Jump Completed'})`
                      : isSprint
                      ? `Finish & View Results (${sprintTimeSeconds > 0 ? `${sprintTimeSeconds.toFixed(2)}s` : `${(elapsedMs / 1000).toFixed(1)}s`})`
                      : isPlank
                      ? `Finish & View Results (${Math.floor(properHoldSeconds || 0)}s Hold)`
                      : isRepTest
                      ? `Finish & View Results (${validReps} Reps)`
                      : 'Finish & View Results')}
              </Text>
            </TouchableOpacity>

            {/* Secondary Action Row: Resume or Restart */}
            <View style={styles.stoppedSecondaryRow}>
              <TouchableOpacity
                style={styles.resumeBtn}
                onPress={handleResumeAssessment}
                activeOpacity={0.8}
              >
                <MaterialIcons name="play-arrow" size={20} color={colors.hudCyan} />
                <Text style={styles.resumeBtnText}>Resume</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.restartBtn}
                onPress={handleRestartAssessment}
                activeOpacity={0.8}
              >
                <MaterialIcons name="replay" size={20} color="#F59E0B" />
                <Text style={styles.restartBtnText}>Restart Test</Text>
              </TouchableOpacity>
            </View>
          </View>
        ) : (
          /* While in countdown, show cancel CTA */
          <TouchableOpacity
            style={styles.countdownCancelBarBtn}
            onPress={handleCancelCountdown}
            activeOpacity={0.85}
          >
            <MaterialIcons name="close" size={20} color={colors.darkTextPrimary} />
            <Text style={styles.countdownCancelBarText}>Cancel Countdown</Text>
          </TouchableOpacity>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.darkCanvas,
  },
  center: {
    flex: 1,
    backgroundColor: colors.darkCanvas,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
    gap: 12,
  },
  permissionTitle: {
    ...typography.headlineMd,
    color: colors.darkTextPrimary,
    textAlign: 'center',
    marginTop: 8,
  },
  permissionBody: {
    ...typography.bodyMd,
    color: colors.darkTextSecondary,
    textAlign: 'center',
  },
  primaryBtn: {
    marginTop: 16,
    backgroundColor: colors.primary,
    paddingHorizontal: 24,
    paddingVertical: 14,
    borderRadius: 12,
  },
  primaryBtnText: {
    ...typography.labelBold,
    color: colors.onPrimary,
  },
  linkBtn: { marginTop: 12, padding: 8 },
  linkText: { ...typography.bodyMd, color: colors.hudCyan },
  topBar: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    gap: 8,
    zIndex: 10,
  },
  iconBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.darkSurface,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.darkBorder,
  },
  titleBlock: {
    flex: 1,
    backgroundColor: colors.darkSurface,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: colors.darkBorder,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  title: {
    ...typography.labelBold,
    color: colors.darkTextPrimary,
    fontSize: 15,
  },
  timerPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(6, 182, 212, 0.15)',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 8,
  },
  orientPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: 'rgba(6, 182, 212, 0.12)',
    paddingHorizontal: 5,
    paddingVertical: 2,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: 'rgba(6, 182, 212, 0.3)',
  },
  orientPillSide: {
    backgroundColor: 'rgba(34, 197, 94, 0.12)',
    borderColor: 'rgba(34, 197, 94, 0.35)',
  },
  orientPillText: {
    ...typography.labelSm,
    fontSize: 10,
    fontWeight: '700',
    color: colors.hudCyan,
  },
  recDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#EF4444',
  },
  timerPillRunning: {
    backgroundColor: 'rgba(239, 68, 68, 0.18)',
    borderColor: 'rgba(239, 68, 68, 0.4)',
    borderWidth: 1,
  },
  timerPillStopped: {
    backgroundColor: 'rgba(245, 158, 11, 0.18)',
    borderColor: 'rgba(245, 158, 11, 0.4)',
    borderWidth: 1,
  },
  timerText: {
    ...typography.labelSm,
    color: colors.hudCyan,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  timerTextRunning: {
    color: '#EF4444',
  },
  subtitle: {
    ...typography.labelSm,
    color: colors.darkTextSecondary,
    fontSize: 11,
    marginTop: 2,
  },
  hudContainer: {
    position: 'absolute',
    left: 12,
    right: 12,
    zIndex: 9,
  },
  metricCardsRow: {
    flexDirection: 'row',
    gap: 8,
  },
  hudCard: {
    flex: 1,
    minWidth: 0,
    backgroundColor: colors.darkSurface,
    borderRadius: 12,
    paddingHorizontal: 8,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: colors.darkBorder,
  },
  hudCardLabel: {
    ...typography.labelSm,
    fontSize: 9,
    color: colors.darkTextSecondary,
    letterSpacing: 0.5,
    marginBottom: 4,
  },
  hudCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    marginBottom: 4,
    overflow: 'hidden',
  },
  hudCardCorrect: {
    borderColor: 'rgba(34, 197, 94, 0.45)',
    backgroundColor: 'rgba(15, 23, 42, 0.94)',
  },
  hudCardIncorrect: {
    borderColor: 'rgba(239, 68, 68, 0.45)',
    backgroundColor: 'rgba(15, 23, 42, 0.94)',
  },
  hudCardLabelCorrect: {
    ...typography.labelSm,
    fontSize: 9,
    color: '#22C55E',
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  hudCardLabelIncorrect: {
    ...typography.labelSm,
    fontSize: 9,
    color: '#EF4444',
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  hudCardNumberCorrect: {
    ...typography.headlineMd,
    fontSize: 24,
    fontWeight: '900',
    color: '#22C55E',
    fontVariant: ['tabular-nums'],
  },
  hudCardNumberIncorrect: {
    ...typography.headlineMd,
    fontSize: 24,
    fontWeight: '900',
    color: '#EF4444',
    fontVariant: ['tabular-nums'],
  },
  phaseBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderRadius: 8,
    alignSelf: 'flex-start',
    marginTop: 2,
    borderWidth: 1.5,
  },
  phaseBadgeCorrect: {
    borderColor: '#22C55E',
    backgroundColor: 'rgba(34, 197, 94, 0.22)',
  },
  phaseBadgeIncorrect: {
    borderColor: '#EF4444',
    backgroundColor: 'rgba(239, 68, 68, 0.22)',
  },
  phaseBadgeNeutral: {
    borderColor: '#06B6D4',
    backgroundColor: 'rgba(6, 182, 212, 0.18)',
  },
  phaseBadgeText: {
    ...typography.labelSm,
    fontWeight: '800',
    fontSize: 11,
    letterSpacing: 0.4,
  },
  bottomControlArea: {
    position: 'absolute',
    bottom: 0,
    left: 16,
    right: 16,
    gap: 12,
    zIndex: 10,
  },
  feedbackPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: colors.darkSurfaceElevated,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderWidth: 1.5,
    borderColor: colors.darkBorder,
  },
  feedbackPillGood: {
    borderColor: '#22C55E',
    backgroundColor: 'rgba(15, 23, 42, 0.95)',
  },
  feedbackPillWarning: {
    borderColor: '#F59E0B',
    backgroundColor: 'rgba(15, 23, 42, 0.95)',
  },
  feedbackText: {
    ...typography.labelSm,
    color: colors.darkTextPrimary,
    flex: 1,
    lineHeight: 18,
  },
  finishBtn: {
    backgroundColor: colors.primary,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 15,
    borderRadius: 14,
    gap: 8,
    shadowColor: colors.primary,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.35,
    shadowRadius: 8,
    elevation: 4,
  },
  finishBtnText: {
    ...typography.labelBold,
    color: colors.onPrimary,
    fontSize: 16,
  },
  // Idle controls & timer delay selector
  idleControlsContainer: {
    gap: 10,
  },
  timerSelectorContainer: {
    backgroundColor: 'rgba(15, 23, 42, 0.88)',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: colors.darkBorder,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  timerSelectorLabel: {
    ...typography.labelSm,
    fontSize: 10,
    fontWeight: '800',
    color: colors.darkTextSecondary,
    letterSpacing: 0.5,
  },
  timerPillsRow: {
    flexDirection: 'row',
    gap: 8,
  },
  timerOptionPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.12)',
  },
  timerOptionPillActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primaryLight,
  },
  timerOptionPillText: {
    ...typography.labelSm,
    color: colors.darkTextSecondary,
    fontWeight: '700',
    fontSize: 12,
  },
  timerOptionPillTextActive: {
    color: colors.onPrimary,
  },
  startBtn: {
    backgroundColor: '#10B981', // Energetic Emerald Green
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 15,
    borderRadius: 14,
    gap: 10,
    shadowColor: '#10B981',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.4,
    shadowRadius: 10,
    elevation: 5,
  },
  startBtnIconWrap: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(255, 255, 255, 0.25)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  startBtnText: {
    ...typography.labelBold,
    color: colors.onPrimary,
    fontSize: 16,
    letterSpacing: 0.3,
  },
  // Running controls
  runningControlsRow: {
    flexDirection: 'row',
    gap: 10,
  },
  stopBtn: {
    flex: 1,
    backgroundColor: '#EF4444', // Danger Crimson Red
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 15,
    borderRadius: 14,
    gap: 8,
    shadowColor: '#EF4444',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.4,
    shadowRadius: 8,
    elevation: 4,
  },
  stopBtnText: {
    ...typography.labelBold,
    color: '#FFFFFF',
    fontSize: 16,
  },
  finishInlineBtn: {
    flex: 1.3,
    backgroundColor: colors.primary,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 15,
    borderRadius: 14,
    gap: 8,
    shadowColor: colors.primary,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.35,
    shadowRadius: 8,
    elevation: 4,
  },
  finishInlineBtnText: {
    ...typography.labelBold,
    color: colors.onPrimary,
    fontSize: 15,
  },
  // Stopped controls
  stoppedControlsContainer: {
    gap: 10,
  },
  stoppedSecondaryRow: {
    flexDirection: 'row',
    gap: 10,
  },
  resumeBtn: {
    flex: 1,
    backgroundColor: 'rgba(6, 182, 212, 0.15)',
    borderWidth: 1.5,
    borderColor: colors.hudCyan,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 13,
    borderRadius: 12,
    gap: 6,
  },
  resumeBtnText: {
    ...typography.labelBold,
    color: colors.hudCyan,
    fontSize: 14,
  },
  restartBtn: {
    flex: 1,
    backgroundColor: 'rgba(245, 158, 11, 0.15)',
    borderWidth: 1.5,
    borderColor: '#F59E0B',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 13,
    borderRadius: 12,
    gap: 6,
  },
  restartBtnText: {
    ...typography.labelBold,
    color: '#F59E0B',
    fontSize: 14,
  },
  // Countdown HUD overlay
  countdownBackdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(11, 15, 25, 0.75)',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 100,
  },
  countdownCard: {
    width: 260,
    backgroundColor: 'rgba(15, 23, 42, 0.94)',
    borderRadius: 24,
    paddingVertical: 24,
    paddingHorizontal: 20,
    alignItems: 'center',
    borderWidth: 1.5,
    borderColor: 'rgba(6, 182, 212, 0.4)',
    shadowColor: colors.hudCyan,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.5,
    shadowRadius: 20,
    elevation: 10,
  },
  countdownHeader: {
    ...typography.labelBold,
    color: colors.hudCyan,
    fontSize: 13,
    letterSpacing: 1.5,
    marginBottom: 16,
  },
  countdownRing: {
    width: 110,
    height: 110,
    borderRadius: 55,
    backgroundColor: 'rgba(6, 182, 212, 0.15)',
    borderWidth: 3,
    borderColor: colors.hudCyan,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
    shadowColor: colors.hudCyan,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.8,
    shadowRadius: 15,
  },
  countdownRingGo: {
    backgroundColor: 'rgba(34, 197, 94, 0.2)',
    borderColor: '#22C55E',
    shadowColor: '#22C55E',
  },
  countdownNumberText: {
    ...typography.headlineMd,
    fontSize: 52,
    fontWeight: '900',
    color: colors.hudCyan,
  },
  countdownGoText: {
    fontSize: 38,
    color: '#22C55E',
    fontWeight: '900',
  },
  countdownInstructionText: {
    ...typography.labelSm,
    color: colors.darkTextPrimary,
    fontSize: 13,
    textAlign: 'center',
    marginBottom: 16,
  },
  countdownCancelPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 14,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
  },
  countdownCancelPillText: {
    ...typography.labelSm,
    color: colors.darkTextSecondary,
    fontSize: 11,
  },
  countdownCancelBarBtn: {
    backgroundColor: colors.darkSurfaceElevated,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 14,
    borderRadius: 14,
    gap: 8,
    borderWidth: 1,
    borderColor: colors.darkBorder,
  },
  countdownCancelBarText: {
    ...typography.labelBold,
    color: colors.darkTextPrimary,
    fontSize: 14,
  },
  depthBarContainer: {
    position: 'absolute',
    right: 14,
    alignItems: 'center',
    backgroundColor: 'rgba(15, 23, 42, 0.85)',
    paddingVertical: 10,
    paddingHorizontal: 8,
    borderRadius: 22,
    borderWidth: 1.5,
    borderColor: 'rgba(255, 255, 255, 0.18)',
    zIndex: 10,
  },
  depthBarTitle: {
    ...typography.labelSm,
    fontSize: 9,
    fontWeight: '800',
    color: colors.darkTextSecondary,
    marginBottom: 6,
    letterSpacing: 0.5,
  },
  depthBarTrack: {
    width: 10,
    height: 140,
    backgroundColor: 'rgba(255, 255, 255, 0.15)',
    borderRadius: 5,
    overflow: 'hidden',
    justifyContent: 'flex-end',
    position: 'relative',
  },
  depthBarTargetLine: {
    position: 'absolute',
    top: '20%', // 100° mark
    left: 0,
    right: 0,
    height: 2,
    backgroundColor: '#FFFFFF',
    zIndex: 2,
  },
  depthBarFill: {
    width: '100%',
    borderRadius: 5,
  },
  diagOverlay: {
    position: 'absolute',
    left: 10,
    backgroundColor: 'rgba(10, 15, 29, 0.84)',
    borderWidth: 1,
    borderColor: 'rgba(56, 189, 248, 0.45)',
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 6,
    maxWidth: 235,
    zIndex: 40,
  },
  diagTitle: {
    color: '#38BDF8',
    fontSize: 10,
    fontWeight: '800',
    marginBottom: 2,
  },
  diagLine: {
    color: '#E2E8F0',
    fontSize: 9,
    fontFamily: 'monospace',
    lineHeight: 12,
  },
  diagErr: {
    color: '#FCA5A5',
    fontSize: 9,
    fontWeight: '700',
    marginTop: 2,
  },
});
