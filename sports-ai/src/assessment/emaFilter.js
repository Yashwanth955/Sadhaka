/**
 * Reusable Exponential Moving Average (EMA) Smoothing Utilities
 * Saadhaka AI Biomechanical Assessment Pipeline
 *
 * Implements:
 *   smoothed[t] = alpha * current[t] + (1 - alpha) * previousSmoothed
 *
 * Responsiveness & Noise Trade-offs:
 * - High alpha (e.g., 0.70): High responsiveness, minimal phase lag (~1 frame delay), lower noise rejection.
 * - Balanced alpha (e.g., 0.35 - 0.40): Optimal for human exercise tracking (~2-3 frame lag at 30 FPS, ~80ms),
 *   substantially suppresses optical jitter while preserving movement turnaround points (apex/lockout).
 * - Low alpha (e.g., 0.20): Heavy smoothing, high noise attenuation, but introduces noticeable phase delay (~5 frames, ~160ms),
 *   which may slightly blunt rapid peak velocities.
 */

/**
 * Validates and clamps alpha into (0, 1].
 *
 * @param {number} alpha
 * @param {number} fallback
 * @returns {number}
 */
export function clampAlpha(alpha, fallback = 0.35) {
  if (typeof alpha !== 'number' || !Number.isFinite(alpha) || alpha <= 0) {
    return fallback;
  }
  return Math.min(1.0, Math.max(1e-4, alpha));
}

/**
 * High-performance Scalar EMA Filter.
 * Zero-allocation in update loop.
 */
export class ScalarEmaFilter {
  /**
   * @param {number} [alpha=0.35] Smoothing factor in (0, 1]
   * @param {object} [options={}]
   * @param {boolean} [options.enabled=true] Enable/disable toggle (bypasses raw when false)
   * @param {number} [options.trackingLossGapMs=500] Maximum gap in ms before auto-reinitialization
   * @param {number|null} [options.fallback=null] Fallback value if updated with non-finite data before initialization
   */
  constructor(alpha = 0.35, options = {}) {
    this.alpha = clampAlpha(alpha);
    this.enabled = options.enabled ?? true;
    this.trackingLossGapMs = options.trackingLossGapMs ?? 500;
    this.fallback = options.fallback ?? null;

    this.value = null;
    this.initialized = false;
    this.lastTimestamp = null;
  }

  /**
   * Updates filter with a new raw measurement.
   *
   * @param {number} raw Current observation
   * @param {number|null} [timestamp=null] Timestamp in ms
   * @returns {number} Smoothed value (or raw if disabled, or previous valid value / fallback on invalid)
   */
  update(raw, timestamp = null) {
    // 0. Instant bypass when disabled (guarantees bit-exact legacy baseline)
    if (!this.enabled) {
      return raw;
    }

    // 1. Safe guard against missing or non-finite values (NaN, null, undefined, Infinity)
    if (typeof raw !== 'number' || !Number.isFinite(raw)) {
      return this.value ?? this.fallback ?? 0;
    }

    // 2. Tracking loss or athlete switch detection: reinitialize if timestamp delta exceeds gap
    if (timestamp !== null && this.lastTimestamp !== null) {
      const deltaMs = timestamp - this.lastTimestamp;
      if (deltaMs > this.trackingLossGapMs || deltaMs < 0) {
        this.reset();
      }
    }

    // 3. First valid observation initialization
    if (!this.initialized || this.value === null) {
      this.value = raw;
      this.initialized = true;
    } else {
      // 4. EMA recurrence formula
      this.value = this.alpha * raw + (1.0 - this.alpha) * this.value;
    }

    if (timestamp !== null) {
      this.lastTimestamp = timestamp;
    }

    return this.value;
  }

  /**
   * Resets filter state between assessments or athletes.
   *
   * @param {number|null} [initialValue=null]
   */
  reset(initialValue = null) {
    this.value = typeof initialValue === 'number' && Number.isFinite(initialValue) ? initialValue : null;
    this.initialized = this.value !== null;
    this.lastTimestamp = null;
  }

  /**
   * Dynamically adjusts alpha parameter.
   * @param {number} newAlpha
   */
  setAlpha(newAlpha) {
    this.alpha = clampAlpha(newAlpha, this.alpha);
  }

  /**
   * Enable or disable smoothing.
   * @param {boolean} flag
   */
  setEnabled(flag) {
    this.enabled = !!flag;
  }

  /**
   * Returns current smoothed value.
   * @returns {number|null}
   */
  getValue() {
    return this.value;
  }
}

/**
 * Multi-dimensional Vector EMA Filter for fixed-dimension numeric arrays (e.g., TCN feature vectors).
 * Uses a pre-allocated Float64Array to eliminate per-frame garbage collection pressure.
 */
export class VectorEmaFilter {
  /**
   * @param {number} dimension Dimension of the vector
   * @param {number} [alpha=0.35]
   * @param {object} [options={}]
   * @param {boolean} [options.enabled=true]
   */
  constructor(dimension, alpha = 0.35, options = {}) {
    this.dim = Math.max(1, Math.floor(dimension));
    this.alpha = clampAlpha(alpha);
    this.enabled = options.enabled ?? true;
    this.trackingLossGapMs = options.trackingLossGapMs ?? 500;

    this.buffer = new Float64Array(this.dim);
    this.initialized = false;
    this.lastTimestamp = null;
  }

  /**
   * Updates vector filter in-place.
   *
   * @param {ArrayLike<number>} rawArray Input feature array
   * @param {number|null} [timestamp=null]
   * @returns {number[]} Smoothed array (or copy of rawArray if disabled)
   */
  update(rawArray, timestamp = null) {
    if (!rawArray || rawArray.length < this.dim) {
      return Array.from(this.buffer);
    }

    if (!this.enabled) {
      return Array.from(rawArray);
    }

    if (timestamp !== null && this.lastTimestamp !== null) {
      const deltaMs = timestamp - this.lastTimestamp;
      if (deltaMs > this.trackingLossGapMs || deltaMs < 0) {
        this.reset();
      }
    }

    if (!this.initialized) {
      for (let i = 0; i < this.dim; i++) {
        const v = rawArray[i];
        this.buffer[i] = typeof v === 'number' && Number.isFinite(v) ? v : 0.0;
      }
      this.initialized = true;
    } else {
      const a = this.alpha;
      const oneMinusA = 1.0 - a;
      for (let i = 0; i < this.dim; i++) {
        const v = rawArray[i];
        if (typeof v === 'number' && Number.isFinite(v)) {
          this.buffer[i] = a * v + oneMinusA * this.buffer[i];
        }
      }
    }

    if (timestamp !== null) {
      this.lastTimestamp = timestamp;
    }

    // Return standard array for consumer compatibility
    const out = new Array(this.dim);
    for (let i = 0; i < this.dim; i++) {
      out[i] = this.buffer[i];
    }
    return out;
  }

  /**
   * Resets vector filter buffer to zeros.
   */
  reset() {
    this.buffer.fill(0);
    this.initialized = false;
    this.lastTimestamp = null;
  }

  setAlpha(newAlpha) {
    this.alpha = clampAlpha(newAlpha, this.alpha);
  }

  setEnabled(flag) {
    this.enabled = !!flag;
  }
}

/**
 * MediaPipe 33-Landmark Pose EMA Filter.
 * Smooths normalized 2D coordinates (x, y) while preserving landmark visibility,
 * confidence values, and structural indices.
 * Reuses internal object references to minimize allocations in the camera frame loop.
 */
export class LandmarkEmaFilter {
  /**
   * @param {number} [alpha=0.50]
   * @param {object} [options={}]
   * @param {boolean} [options.enabled=true]
   */
  constructor(alpha = 0.50, options = {}) {
    this.alpha = clampAlpha(alpha, 0.50);
    this.enabled = options.enabled ?? true;
    this.minConfidence = options.minConfidence ?? 0.40;
    this.trackingLossGapMs = options.trackingLossGapMs ?? 500;

    // Pre-allocated landmark cache
    this.buffer = Array.from({ length: 33 }, (_, i) => ({
      x: 0,
      y: 0,
      z: 0,
      visibility: 0,
      confidence: 0,
      index: i,
    }));

    this.initialized = false;
    this.lastTimestamp = null;
  }

  /**
   * Updates landmark coordinates with EMA smoothing.
   *
   * @param {Array<{x: number, y: number, z?: number, visibility?: number, confidence?: number}>} landmarks
   * @param {number|null} [timestamp=null]
   * @returns {Array<{x: number, y: number, z?: number, visibility?: number, confidence?: number}>}
   */
  update(landmarks, timestamp = null) {
    if (!landmarks || landmarks.length < 29) {
      return landmarks;
    }

    if (!this.enabled) {
      return landmarks;
    }

    if (timestamp !== null && this.lastTimestamp !== null) {
      const deltaMs = timestamp - this.lastTimestamp;
      if (deltaMs > this.trackingLossGapMs || deltaMs < 0) {
        this.reset();
      }
    }

    const n = Math.min(landmarks.length, 33);
    const a = this.alpha;
    const oneMinusA = 1.0 - a;

    if (!this.initialized) {
      for (let i = 0; i < n; i++) {
        const raw = landmarks[i];
        const dest = this.buffer[i];
        dest.x = Number.isFinite(raw.x) ? raw.x : 0;
        dest.y = Number.isFinite(raw.y) ? raw.y : 0;
        dest.z = Number.isFinite(raw.z) ? raw.z : 0;
        dest.visibility = raw.visibility ?? 1.0;
        dest.confidence = raw.confidence ?? raw.visibility ?? 1.0;
      }
      this.initialized = true;
    } else {
      for (let i = 0; i < n; i++) {
        const raw = landmarks[i];
        const dest = this.buffer[i];
        const conf = raw.confidence ?? raw.visibility ?? 1.0;

        // Only smooth if observation has acceptable confidence
        if (conf >= this.minConfidence && Number.isFinite(raw.x) && Number.isFinite(raw.y)) {
          dest.x = a * raw.x + oneMinusA * dest.x;
          dest.y = a * raw.y + oneMinusA * dest.y;
          if (Number.isFinite(raw.z)) {
            dest.z = a * raw.z + oneMinusA * (dest.z || 0);
          }
        } else if (Number.isFinite(raw.x) && Number.isFinite(raw.y)) {
          // Low confidence: keep smoothed value or follow weakly
          dest.x = 0.1 * raw.x + 0.9 * dest.x;
          dest.y = 0.1 * raw.y + 0.9 * dest.y;
        }

        dest.visibility = raw.visibility ?? dest.visibility;
        dest.confidence = conf;
      }
    }

    if (timestamp !== null) {
      this.lastTimestamp = timestamp;
    }

    return this.buffer;
  }

  /**
   * Resets landmark filter cache.
   */
  reset() {
    this.initialized = false;
    this.lastTimestamp = null;
    for (let i = 0; i < 33; i++) {
      this.buffer[i].x = 0;
      this.buffer[i].y = 0;
      this.buffer[i].z = 0;
      this.buffer[i].visibility = 0;
      this.buffer[i].confidence = 0;
    }
  }

  setAlpha(newAlpha) {
    this.alpha = clampAlpha(newAlpha, this.alpha);
  }

  setEnabled(flag) {
    this.enabled = !!flag;
  }
}
