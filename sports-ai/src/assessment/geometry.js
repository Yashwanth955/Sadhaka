/**
 * Kinematic Geometry & Keypoint Helpers
 * Saadhaka AI Biomechanical Assessment Pipeline
 *
 * Implements 2D scale-invariant joint angle calculation, upward vertical vector angles,
 * midpoints, and Euclidean distances following MediaPipe Pose 33-landmark schema.
 */

// Anatomical Keypoints required for Biomechanical Assessment
export const MP_KEYPOINTS = {
  NOSE: 0,
  LEFT_EYE: 2,
  RIGHT_EYE: 5,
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

/**
 * Scale-invariant 2D Angle at vertex B in degrees.
 * Uses the dot product formula:
 *   ba = a - b, bc = c - b
 *   cos(theta) = (ba . bc) / (||ba|| * ||bc||)
 *
 * @param {{x: number, y: number}} a Endpoint 1
 * @param {{x: number, y: number}} b Vertex
 * @param {{x: number, y: number}} c Endpoint 2
 * @returns {number} Angle in degrees [0, 180] (defaults to 180.0 if any point is null/undefined)
 */
export function calculateAngle2D(a, b, c) {
  if (!a || !b || !c) return 180.0;
  if (typeof a.x !== 'number' || typeof b.x !== 'number' || typeof c.x !== 'number') return 180.0;

  const bax = a.x - b.x;
  const bay = a.y - b.y;
  const bcx = c.x - b.x;
  const bcy = c.y - b.y;

  const normA = Math.sqrt(bax * bax + bay * bay);
  const normB = Math.sqrt(bcx * bcx + bcy * bcy);
  const normProduct = normA * normB;
  if (normProduct < 1e-8) return 180.0;

  const dot = bax * bcx + bay * bcy;
  const cosine = Math.max(-1.0, Math.min(1.0, dot / normProduct));
  return (Math.acos(cosine) * 180.0) / Math.PI;
}

/**
 * Angle of vector (p2 - p1) relative to upward vertical (0, -1) in camera coordinates (Y down).
 * Returns signed angle in degrees.
 *
 * @param {{x: number, y: number}} p1 Origin point
 * @param {{x: number, y: number}} p2 Target point
 * @returns {number} Signed angle in degrees [-180, 180]
 */
export function calculateVectorAngle(p1, p2) {
  if (!p1 || !p2) return 0.0;
  if (typeof p1.x !== 'number' || typeof p2.x !== 'number') return 0.0;

  const vx = p2.x - p1.x;
  const vy = p2.y - p1.y;
  const norm = Math.sqrt(vx * vx + vy * vy);
  if (norm < 1e-8) return 0.0;

  const dot = -vy; // vx * 0 + vy * (-1)
  const cosine = Math.max(-1.0, Math.min(1.0, dot / norm));
  const angle = (Math.acos(cosine) * 180.0) / Math.PI;
  const sign = vx > 0 ? 1.0 : (vx < 0 ? -1.0 : 0.0);
  return sign * angle;
}

/**
 * Midpoint between two 2D points.
 *
 * @param {{x: number, y: number}} p1
 * @param {{x: number, y: number}} p2
 * @returns {{x: number, y: number}}
 */
export function calculateMidpoint(p1, p2) {
  if (!p1 && !p2) return { x: 0, y: 0 };
  if (!p1) return { x: p2.x, y: p2.y };
  if (!p2) return { x: p1.x, y: p1.y };
  return {
    x: (p1.x + p2.x) / 2.0,
    y: (p1.y + p2.y) / 2.0,
  };
}

/**
 * Scaled Euclidean distance between two points.
 *
 * @param {{x: number, y: number}} p1
 * @param {{x: number, y: number}} p2
 * @param {number} scale Image dimension multiplier (default: 640)
 * @returns {number} Distance in pixel units
 */
export function calculateDistance(p1, p2, scale = 640) {
  if (!p1 || !p2) return 0.0;
  const dx = (p1.x - p2.x) * scale;
  const dy = (p1.y - p2.y) * scale;
  return Math.sqrt(dx * dx + dy * dy);
}

/**
 * Converts a normalized [0..1] landmark into aspect-ratio-corrected coordinates
 * so joint angles and slopes are accurate on portrait and landscape cameras.
 *
 * @param {{x: number, y: number, z?: number, visibility?: number}} lm
 * @param {{width?: number, height?: number} | null} frameDims
 * @returns {{x: number, y: number, z?: number, visibility?: number}}
 */
export function scalePointForAspect(lm, frameDims = null) {
  if (!lm) return lm;
  const w = Number(frameDims?.width);
  const h = Number(frameDims?.height);
  if (!Number.isFinite(w) || !Number.isFinite(h) || w <= 1 || h <= 1) {
    return lm;
  }
  const maxDim = Math.max(w, h);
  return {
    ...lm,
    x: lm.x * (w / maxDim),
    y: lm.y * (h / maxDim),
  };
}

/**
 * Determines whether the athlete is positioned sidewise (profile/sagittal plane)
 * or frontwise (frontal/coronal plane) to the camera.
 *
 * @param {Array<{x: number, y: number, z?: number, visibility?: number}>} landmarks
 * @param {{width?: number, height?: number} | null} [frameDims]
 * @returns {{
 *   isSidewise: boolean,
 *   isFrontwise: boolean,
 *   facingSide: 'left' | 'right' | 'both',
 *   orientationRatio: number,
 *   shoulderRatio: number,
 *   hipRatio: number,
 *   confidence: number
 * }}
 */
export function detectBodyOrientation(landmarks, frameDims = null) {
  if (!landmarks || landmarks.length < 25) {
    return {
      isSidewise: false,
      isFrontwise: true,
      facingSide: 'both',
      orientationRatio: 1.0,
      shoulderRatio: 1.0,
      hipRatio: 1.0,
      confidence: 0.0,
    };
  }

  const lShoRaw = landmarks[MP_KEYPOINTS.LEFT_SHOULDER];
  const rShoRaw = landmarks[MP_KEYPOINTS.RIGHT_SHOULDER];
  const lHipRaw = landmarks[MP_KEYPOINTS.LEFT_HIP];
  const rHipRaw = landmarks[MP_KEYPOINTS.RIGHT_HIP];

  if (!lShoRaw || !rShoRaw || !lHipRaw || !rHipRaw) {
    return {
      isSidewise: false,
      isFrontwise: true,
      facingSide: 'both',
      orientationRatio: 1.0,
      shoulderRatio: 1.0,
      hipRatio: 1.0,
      confidence: 0.0,
    };
  }

  const lSho = scalePointForAspect(lShoRaw, frameDims);
  const rSho = scalePointForAspect(rShoRaw, frameDims);
  const lHip = scalePointForAspect(lHipRaw, frameDims);
  const rHip = scalePointForAspect(rHipRaw, frameDims);

  const shoulderWidth = Math.hypot(lSho.x - rSho.x, lSho.y - rSho.y);
  const hipWidth = Math.hypot(lHip.x - rHip.x, lHip.y - rHip.y);

  const midSho = { x: (lSho.x + rSho.x) / 2.0, y: (lSho.y + rSho.y) / 2.0 };
  const midHip = { x: (lHip.x + rHip.x) / 2.0, y: (lHip.y + rHip.y) / 2.0 };
  const torsoHeight = Math.max(0.08, Math.hypot(midSho.x - midHip.x, midSho.y - midHip.y));

  const shoulderRatio = shoulderWidth / torsoHeight;
  const hipRatio = hipWidth / torsoHeight;
  const orientationRatio = Math.min(shoulderRatio, hipRatio);

  const getVis = (lm) => (typeof lm?.visibility === 'number' ? lm.visibility : 1.0);
  const lVis = (getVis(lShoRaw) + getVis(lHipRaw)) / 2.0;
  const rVis = (getVis(rShoRaw) + getVis(rHipRaw)) / 2.0;

  // In profile/sidewise orientation, projected shoulder or hip width collapses significantly
  const isSidewise = shoulderRatio < 0.45 || hipRatio < 0.40 || Math.abs(lVis - rVis) > 0.30;
  const isFrontwise = !isSidewise;

  let facingSide = 'both';
  if (isSidewise) {
    if (rVis > lVis + 0.06 || (typeof rShoRaw.z === 'number' && typeof lShoRaw.z === 'number' && rShoRaw.z < lShoRaw.z - 0.04)) {
      facingSide = 'right';
    } else {
      facingSide = 'left';
    }
  }

  const confidence = isSidewise
    ? Math.min(1.0, Math.max(0.3, (0.52 - orientationRatio) / 0.38))
    : Math.min(1.0, Math.max(0.3, (orientationRatio - 0.38) / 0.45));

  return {
    isSidewise,
    isFrontwise,
    facingSide,
    orientationRatio,
    shoulderRatio,
    hipRatio,
    confidence,
  };
}

/**
 * Extracts joints for the optimal camera-facing side (profile or frontal).
 *
 * @param {Array<{x: number, y: number, z?: number, visibility?: number}>} landmarks
 * @returns {object} Selected keypoints for the active side
 */
export function getBestSideKeypoints(landmarks) {
  const orient = detectBodyOrientation(landmarks);
  const getVis = (idx) => (typeof landmarks[idx]?.visibility === 'number' ? landmarks[idx].visibility : 1.0);

  const lVis = (getVis(MP_KEYPOINTS.LEFT_SHOULDER) + getVis(MP_KEYPOINTS.LEFT_HIP) + getVis(MP_KEYPOINTS.LEFT_KNEE)) / 3.0;
  const rVis = (getVis(MP_KEYPOINTS.RIGHT_SHOULDER) + getVis(MP_KEYPOINTS.RIGHT_HIP) + getVis(MP_KEYPOINTS.RIGHT_KNEE)) / 3.0;

  const useLeft = orient.facingSide === 'left' || (orient.facingSide === 'both' && lVis >= rVis);
  const prefix = useLeft ? 'LEFT' : 'RIGHT';
  const oppPrefix = useLeft ? 'RIGHT' : 'LEFT';

  return {
    side: useLeft ? 'left' : 'right',
    isSidewise: orient.isSidewise,
    isFrontwise: orient.isFrontwise,
    facingSide: orient.facingSide,
    orientationRatio: orient.orientationRatio,
    shoulder: landmarks[MP_KEYPOINTS[`${prefix}_SHOULDER`]],
    elbow: landmarks[MP_KEYPOINTS[`${prefix}_ELBOW`]],
    wrist: landmarks[MP_KEYPOINTS[`${prefix}_WRIST`]],
    hip: landmarks[MP_KEYPOINTS[`${prefix}_HIP`]],
    knee: landmarks[MP_KEYPOINTS[`${prefix}_KNEE`]],
    ankle: landmarks[MP_KEYPOINTS[`${prefix}_ANKLE`]],
    heel: landmarks[MP_KEYPOINTS[`${prefix}_HEEL`]],
    footIndex: landmarks[MP_KEYPOINTS[`${prefix}_FOOT_INDEX`]],
    opposite: {
      shoulder: landmarks[MP_KEYPOINTS[`${oppPrefix}_SHOULDER`]],
      elbow: landmarks[MP_KEYPOINTS[`${oppPrefix}_ELBOW`]],
      wrist: landmarks[MP_KEYPOINTS[`${oppPrefix}_WRIST`]],
      hip: landmarks[MP_KEYPOINTS[`${oppPrefix}_HIP`]],
      knee: landmarks[MP_KEYPOINTS[`${oppPrefix}_KNEE`]],
      ankle: landmarks[MP_KEYPOINTS[`${oppPrefix}_ANKLE`]],
      heel: landmarks[MP_KEYPOINTS[`${oppPrefix}_HEEL`]],
      footIndex: landmarks[MP_KEYPOINTS[`${oppPrefix}_FOOT_INDEX`]],
    },
  };
}

