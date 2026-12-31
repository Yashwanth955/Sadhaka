/**
 * Per-Frame Kinematic Feature Extractors & Window Normalization
 * Saadhaka AI Biomechanical Assessment Pipeline
 *
 * Implements the exact feature vectors from models/README.md:
 *   - Squats (8 features)
 *   - Pushups (8 features)
 *   - Situps (6 features)
 */

import {
  calculateAngle2D,
  calculateVectorAngle,
  calculateMidpoint,
  calculateDistance,
  MP_KEYPOINTS,
} from './geometry.js';
import { NORM_STATS } from './normStats.js';
import { EMA_CONFIG } from './emaConfig.js';
import { VectorEmaFilter } from './emaFilter.js';

/**
 * Extracts the 8-dimensional kinematic feature vector for Squats.
 *
 * Vector: [r_knee, l_knee, knee_diff, r_hip, l_hip, trunk_lean, pelvis_tilt, running_min_knee]
 *
 * @param {Array<{x: number, y: number}>} landmarks 33 MediaPipe pose landmarks
 * @param {number} runningMinKnee Current running minimum knee angle (default: 180.0)
 * @returns {number[]} 8-feature kinematic vector
 */
export function extractSquatFeatures(landmarks, runningMinKnee = 180.0) {
  if (!landmarks || landmarks.length < 29) {
    return [180.0, 180.0, 0.0, 180.0, 180.0, 0.0, 0.0, runningMinKnee];
  }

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
  const kneeDiff = Math.abs(rKneeAngle - lKneeAngle);

  const rHipAngle = calculateAngle2D(rSho, rHip, rKnee);
  const lHipAngle = calculateAngle2D(lSho, lHip, lKnee);

  const midHip = calculateMidpoint(rHip, lHip);
  const midSho = calculateMidpoint(rSho, lSho);
  const trunkLean = calculateVectorAngle(midHip, midSho);

  const pelvisTilt = ((rHip?.y ?? 0) - (lHip?.y ?? 0)) * 640;
  const meanKnee = (rKneeAngle + lKneeAngle) / 2.0;
  const minKnee = Math.min(runningMinKnee, meanKnee);

  return [
    rKneeAngle,
    lKneeAngle,
    kneeDiff,
    rHipAngle,
    lHipAngle,
    trunkLean,
    pelvisTilt,
    minKnee,
  ];
}

/**
 * Extracts the 8-dimensional kinematic feature vector for Pushups.
 *
 * Vector: [r_elbow, l_elbow, elbow_diff, r_shoulder, l_shoulder, trunk_lean, hip_height_norm, running_min_elbow]
 *
 * @param {Array<{x: number, y: number}>} landmarks 33 MediaPipe pose landmarks
 * @param {number} runningMinElbow Current running minimum elbow angle (default: 180.0)
 * @returns {number[]} 8-feature kinematic vector
 */
export function extractPushupFeatures(landmarks, runningMinElbow = 180.0) {
  if (!landmarks || landmarks.length < 25) {
    return [180.0, 180.0, 0.0, 90.0, 90.0, 0.0, 0.0, runningMinElbow];
  }

  const rSho = landmarks[MP_KEYPOINTS.RIGHT_SHOULDER];
  const rElb = landmarks[MP_KEYPOINTS.RIGHT_ELBOW];
  const rWri = landmarks[MP_KEYPOINTS.RIGHT_WRIST];

  const lSho = landmarks[MP_KEYPOINTS.LEFT_SHOULDER];
  const lElb = landmarks[MP_KEYPOINTS.LEFT_ELBOW];
  const lWri = landmarks[MP_KEYPOINTS.LEFT_WRIST];

  const rHip = landmarks[MP_KEYPOINTS.RIGHT_HIP];
  const lHip = landmarks[MP_KEYPOINTS.LEFT_HIP];

  const rElbowAngle = calculateAngle2D(rSho, rElb, rWri);
  const lElbowAngle = calculateAngle2D(lSho, lElb, lWri);
  const elbowDiff = Math.abs(rElbowAngle - lElbowAngle);

  const rShoulderAngle = calculateAngle2D(rHip, rSho, rElb);
  const lShoulderAngle = calculateAngle2D(lHip, lSho, lElb);

  const midSho = calculateMidpoint(rSho, lSho);
  const midHip = calculateMidpoint(rHip, lHip);
  const trunkLean = calculateVectorAngle(midSho, midHip);

  const hipHeightNorm = ((midHip?.y ?? 0) - (midSho?.y ?? 0)) * 640;
  const meanElbow = (rElbowAngle + lElbowAngle) / 2.0;
  const minElbow = Math.min(runningMinElbow, meanElbow);

  return [
    rElbowAngle,
    lElbowAngle,
    elbowDiff,
    rShoulderAngle,
    lShoulderAngle,
    trunkLean,
    hipHeightNorm,
    minElbow,
  ];
}

/**
 * Extracts the 6-dimensional kinematic feature vector for Situps.
 *
 * Vector: [trunk_flexion, shoulder_hip_dist, pelvis_tilt, r_hip, l_hip, rise_progress]
 *
 * @param {Array<{x: number, y: number}>} landmarks 33 MediaPipe pose landmarks
 * @param {number} riseProgress Current normalized progress of torso ascent [0, 1] (default: 0.5)
 * @returns {number[]} 6-feature kinematic vector
 */
export function extractSitupFeatures(landmarks, riseProgress = 0.5) {
  if (!landmarks || landmarks.length < 27) {
    return [0.0, 100.0, 0.0, 90.0, 90.0, riseProgress];
  }

  const rSho = landmarks[MP_KEYPOINTS.RIGHT_SHOULDER];
  const lSho = landmarks[MP_KEYPOINTS.LEFT_SHOULDER];

  const rHip = landmarks[MP_KEYPOINTS.RIGHT_HIP];
  const lHip = landmarks[MP_KEYPOINTS.LEFT_HIP];

  const rKnee = landmarks[MP_KEYPOINTS.RIGHT_KNEE];
  const lKnee = landmarks[MP_KEYPOINTS.LEFT_KNEE];

  const midHip = calculateMidpoint(rHip, lHip);
  const midSho = calculateMidpoint(rSho, lSho);
  const trunkFlexion = calculateVectorAngle(midHip, midSho);

  const shoulderHipDist = calculateDistance(midSho, midHip, 640);
  const pelvisTilt = ((rHip?.y ?? 0) - (lHip?.y ?? 0)) * 640;

  const rHipAngle = calculateAngle2D(rSho, rHip, rKnee);
  const lHipAngle = calculateAngle2D(lSho, lHip, lKnee);

  return [
    trunkFlexion,
    shoulderHipDist,
    pelvisTilt,
    rHipAngle,
    lHipAngle,
    riseProgress,
  ];
}

/**
 * Extracts the 7-dimensional kinematic feature vector for Lunges.
 *
 * Vector: [r_knee, l_knee, knee_diff, running_min_knee, trunk_lean, pelvis_tilt, ankle_dist]
 *
 * @param {Array<{x: number, y: number}>} landmarks 33 MediaPipe pose landmarks
 * @param {number} runningMinKnee Current running minimum knee angle
 * @returns {number[]} 7-feature kinematic vector
 */
export function extractLungeFeatures(landmarks, runningMinKnee = 180.0) {
  if (!landmarks || landmarks.length < 29) {
    return [180.0, 180.0, 0.0, runningMinKnee, 0.0, 0.0, 100.0];
  }

  const rHip = landmarks[MP_KEYPOINTS.RIGHT_HIP];
  const rKnee = landmarks[MP_KEYPOINTS.RIGHT_KNEE];
  const rAnk = landmarks[MP_KEYPOINTS.RIGHT_ANKLE];

  const lHip = landmarks[MP_KEYPOINTS.LEFT_HIP];
  const lKnee = landmarks[MP_KEYPOINTS.LEFT_KNEE];
  const lAnk = landmarks[MP_KEYPOINTS.LEFT_ANKLE];

  const rSho = landmarks[MP_KEYPOINTS.RIGHT_SHOULDER];
  const lSho = landmarks[MP_KEYPOINTS.LEFT_SHOULDER];

  const rKneeAngle = calculateAngle2D(rHip, rKnee, rAnk);
  const lKneeAngle = calculateAngle2D(lHip, lKnee, lAnk);
  const kneeDiff = Math.abs(rKneeAngle - lKneeAngle);

  const midHip = calculateMidpoint(rHip, lHip);
  const midSho = calculateMidpoint(rSho, lSho);
  const trunkLean = calculateVectorAngle(midHip, midSho);

  const pelvisTilt = ((rHip?.y ?? 0) - (lHip?.y ?? 0)) * 640;
  const ankleDist = calculateDistance(rAnk, lAnk, 640);
  const minKnee = Math.min(runningMinKnee, Math.min(rKneeAngle, lKneeAngle));

  return [
    rKneeAngle,
    lKneeAngle,
    kneeDiff,
    minKnee,
    trunkLean,
    pelvisTilt,
    ankleDist,
  ];
}

/**
 * Extracts the 8-dimensional kinematic feature vector for Jumping Jacks.
 *
 * Vector: [wrist_dist, ankle_dist, r_arm_angle, l_arm_angle, arm_symmetry, r_leg_angle, l_leg_angle, leg_symmetry]
 *
 * @param {Array<{x: number, y: number}>} landmarks 33 MediaPipe pose landmarks
 * @returns {number[]} 8-feature kinematic vector
 */
export function extractJumpingJackFeatures(landmarks) {
  if (!landmarks || landmarks.length < 29) {
    return [50.0, 50.0, 180.0, 180.0, 0.0, 180.0, 180.0, 0.0];
  }

  const rWri = landmarks[MP_KEYPOINTS.RIGHT_WRIST];
  const lWri = landmarks[MP_KEYPOINTS.LEFT_WRIST];
  const rElb = landmarks[MP_KEYPOINTS.RIGHT_ELBOW];
  const lElb = landmarks[MP_KEYPOINTS.LEFT_ELBOW];
  const rSho = landmarks[MP_KEYPOINTS.RIGHT_SHOULDER];
  const lSho = landmarks[MP_KEYPOINTS.LEFT_SHOULDER];

  const rHip = landmarks[MP_KEYPOINTS.RIGHT_HIP];
  const lHip = landmarks[MP_KEYPOINTS.LEFT_HIP];
  const rKnee = landmarks[MP_KEYPOINTS.RIGHT_KNEE];
  const lKnee = landmarks[MP_KEYPOINTS.LEFT_KNEE];
  const rAnk = landmarks[MP_KEYPOINTS.RIGHT_ANKLE];
  const lAnk = landmarks[MP_KEYPOINTS.LEFT_ANKLE];

  const wristDist = calculateDistance(rWri, lWri, 640);
  const ankleDist = calculateDistance(rAnk, lAnk, 640);

  const rArmAngle = calculateAngle2D(rSho, rElb, rWri);
  const lArmAngle = calculateAngle2D(lSho, lElb, lWri);
  const armSymmetry = Math.abs(rArmAngle - lArmAngle);

  const rLegAngle = calculateAngle2D(rHip, rKnee, rAnk);
  const lLegAngle = calculateAngle2D(lHip, lKnee, lAnk);
  const legSymmetry = Math.abs(rLegAngle - lLegAngle);

  return [
    wristDist,
    ankleDist,
    rArmAngle,
    lArmAngle,
    armSymmetry,
    rLegAngle,
    lLegAngle,
    legSymmetry,
  ];
}

/**
 * Prepares and normalizes a temporal window of frames for TCN model ingestion.
 *
 * Padding / Windowing Rules:
 *   - If T === 0: Creates 30 frames filled with zeros.
 *   - If T < 30: Zero-pads (30 - T) frames in front.
 *   - If T >= 30: Slices the last 30 frames.
 *   - Standardization: (x[t, j] - mean[j]) / std[j]
 *
 * @param {number[][]} repBuffer Array of kinematic feature vectors collected during the repetition
 * @param {string} exercise 'squats' | 'pushups' | 'situps' | 'lunges' | 'jumping_jacks'
 * @returns {number[][]} 30 x F normalized 2D array
 */
export function prepareNormalizedWindow(repBuffer, exercise = 'squats') {
  const stats = NORM_STATS[exercise] || NORM_STATS.squats;
  const F = stats.F;
  const T = repBuffer?.length || 0;
  let rawWindow;

  if (T === 0) {
    rawWindow = Array.from({ length: 30 }, () => new Array(F).fill(0));
  } else if (T < 30) {
    const pad = Array.from({ length: 30 - T }, () => new Array(F).fill(0));
    rawWindow = [...pad, ...repBuffer];
  } else {
    rawWindow = repBuffer.slice(T - 30);
  }

  // Optional experimental TCN input feature EMA smoothing (disabled by default)
  let windowToNormalize = rawWindow;
  if (EMA_CONFIG.masterEnabled && EMA_CONFIG.pipelines.tcnFeatures?.enabled && T > 0) {
    const filter = new VectorEmaFilter(F, EMA_CONFIG.pipelines.tcnFeatures.alpha);
    windowToNormalize = rawWindow.map((frame) => filter.update(frame));
  }

  // Standardize: (X[t, j] - mean[j]) / std[j]
  return windowToNormalize.map((frame) =>
    frame.map((val, j) => {
      const mean = stats.mean[j] ?? 0;
      const std = stats.std[j] || 1.0;
      return (val - mean) / std;
    })
  );
}
