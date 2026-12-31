import {
  POSE_LANDMARK_NAMES,
  DEFAULT_MIN_KEYPOINT_CONFIDENCE,
} from './poseConstants.js';

/**
 * Landmark confidence: prefer visibility, fall back to presence, else 0.
 */
export function landmarkConfidence(landmark) {
  if (!landmark) return 0;
  if (typeof landmark.visibility === 'number') return landmark.visibility;
  if (typeof landmark.presence === 'number') return landmark.presence;
  if (typeof landmark.confidence === 'number') return landmark.confidence;
  // Fallback: If valid numeric coordinates exist, the keypoint was successfully predicted
  if (typeof landmark.x === 'number' && typeof landmark.y === 'number' && !isNaN(landmark.x) && !isNaN(landmark.y)) {
    return 0.9;
  }
  return 0;
}

/**
 * Normalize a raw MediaPipe person (33 landmarks) into a pipeline-friendly frame.
 *
 * @param {Array<{x:number,y:number,z:number,visibility?:number,presence?:number}>} rawLandmarks
 * @param {object} [opts]
 * @param {import('react-native-mediapipe-posedetection').ViewCoordinator} [opts.viewCoordinator]
 * @param {{width:number,height:number}} [opts.frameDims]
 * @param {number} [opts.minConfidence]
 * @param {number} [opts.inferenceTime]
 * @returns {PoseFrame|null}
 *
 * @typedef {object} PoseKeypoint
 * @property {number} index
 * @property {string} name
 * @property {number} x          Normalized 0–1 (MediaPipe image space)
 * @property {number} y
 * @property {number} z
 * @property {number} confidence
 * @property {boolean} isLowConfidence
 * @property {number} [screenX]  Pixel coords in the camera preview (when VC provided)
 * @property {number} [screenY]
 *
 * @typedef {object} PoseFrame
 * @property {number} timestamp
 * @property {number} inferenceTimeMs
 * @property {PoseKeypoint[]} keypoints   Always length 33
 * @property {number} averageConfidence
 * @property {number} visibleCount        Keypoints above minConfidence
 * @property {boolean} personDetected
 */
export function formatPoseFrame(rawLandmarks, opts = {}) {
  if (!Array.isArray(rawLandmarks) || rawLandmarks.length < 33) {
    return null;
  }

  const minConfidence = opts.minConfidence ?? DEFAULT_MIN_KEYPOINT_CONFIDENCE;
  const vc = opts.viewCoordinator;
  const frameDims = opts.frameDims;

  const keypoints = [];
  let confidenceSum = 0;
  let visibleCount = 0;

  for (let i = 0; i < 33; i++) {
    const lm = rawLandmarks[i] || { x: 0, y: 0, z: 0 };
    const confidence = landmarkConfidence(lm);
    const isLowConfidence = confidence < minConfidence;

    if (!isLowConfidence) visibleCount += 1;
    confidenceSum += confidence;

    /** @type {PoseKeypoint} */
    const kp = {
      index: i,
      name: POSE_LANDMARK_NAMES[i],
      x: lm.x ?? 0,
      y: lm.y ?? 0,
      z: lm.z ?? 0,
      confidence,
      isLowConfidence,
    };

    if (vc && frameDims) {
      const screen = vc.convertPoint(frameDims, { x: kp.x, y: kp.y });
      kp.screenX = screen.x;
      kp.screenY = screen.y;
    }

    keypoints.push(kp);
  }

  return {
    timestamp: Date.now(),
    inferenceTimeMs: opts.inferenceTime ?? 0,
    keypoints,
    averageConfidence: confidenceSum / 33,
    visibleCount,
    personDetected: visibleCount > 0,
  };
}

/**
 * Rotates a normalized [0..1] MediaPipe landmark into upright display coordinates,
 * matching BaseViewCoordinator.rotateNormalizedPoint in react-native-mediapipe-posedetection.
 */
export function rotateLandmarkNormalized(point, rotationDeg = 0) {
  if (!point) return point;
  const r = ((Number(rotationDeg) % 360) + 360) % 360;
  if (r === 0) return point;
  if (r === 90) return { ...point, x: point.y, y: 1 - point.x };
  if (r === 180) return { ...point, x: 1 - point.x, y: 1 - point.y };
  if (r === 270) return { ...point, x: 1 - point.y, y: point.x };
  return point;
}

/**
 * Resolves the active MediaPipe -> upright display rotation (degrees) from ViewCoordinator.
 * Handles BaseViewCoordinator's compiled `rotation` / `orientation` fields safely.
 */
export function resolveLandmarkRotationDeg(viewCoordinator, fallbackSensorOrientation = null, outputOrientation = 'portrait') {
  const vcRot = Number(viewCoordinator?.rotation);
  if (Number.isFinite(vcRot)) {
    return vcRot;
  }
  const orientToDeg = (o) => {
    switch (o) {
      case 'landscape-left': return 90;
      case 'portrait-upside-down': return 180;
      case 'landscape-right': return 270;
      default: return 0;
    }
  };
  const rel = viewCoordinator?.orientation;
  if (rel) {
    switch (rel) {
      case 'landscape-left': return -90;
      case 'landscape-right': return 90;
      case 'portrait-upside-down': return 180;
      default: return 0;
    }
  }
  if (fallbackSensorOrientation) {
    const diff = ((orientToDeg(outputOrientation) - orientToDeg(fallbackSensorOrientation)) % 360 + 360) % 360;
    if (diff === 90) return -90;
    if (diff === 270) return 90;
    if (diff === 180) return 180;
  }
  return 0;
}

/**
 * Transforms raw MediaPipe sensor-space landmarks into upright portrait [0..1] coordinates
 * so all gravity/vertical/horizontal checks (Push-up plank, Plank hold, Vertical Jump baseline,
 * Squat torso lean) operate in the same upright orientation shown on screen.
 */
export function transformLandmarksToUpright(rawLandmarks, rotationDeg = 0, mirrored = false) {
  if (!Array.isArray(rawLandmarks)) return null;
  const r = ((Number(rotationDeg) % 360) + 360) % 360;
  if (r === 0 && !mirrored) {
    return rawLandmarks;
  }
  return rawLandmarks.map((lm) => {
    if (!lm) return lm;
    const rotated = rotateLandmarkNormalized(lm, r);
    const x = mirrored ? (1 - rotated.x) : rotated.x;
    return {
      ...lm,
      x,
      y: rotated.y,
    };
  });
}

/**
 * Pull the first detected person from a MediaPipe result bundle.
 * Handles both the typed `results[0].landmarks[0]` shape and a flat fallback.
 */
export function extractFirstPersonLandmarks(result) {
  if (!result) return null;

  const isLandmarkArray = (value) =>
    Array.isArray(value) &&
    value.length >= 33 &&
    typeof value[0]?.x === 'number' &&
    typeof value[0]?.y === 'number';

  // Native versions have emitted both `landmarks` and `results[0].landmarks`
  // as either a single 33-point array or an array of person arrays.
  const candidates = [
    result,
    result.landmarks,
    result.poseLandmarks,
    result.results?.[0],
    result.results?.[0]?.landmarks,
    result.results?.[0]?.poseLandmarks,
  ];

  for (const candidate of candidates) {
    if (isLandmarkArray(candidate)) {
      return candidate;
    }

    if (Array.isArray(candidate)) {
      const firstPerson = candidate.find(isLandmarkArray);
      if (firstPerson) {
        return firstPerson;
      }
    }
  }

  return null;
}
