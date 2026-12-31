/**
 * Exponential Moving Average (EMA) Configuration
 * Saadhaka AI Biomechanical Assessment Pipeline
 *
 * Configures smoothing behavior across the live assessment pipeline:
 * - Master switch: Allows complete bypass back to exact legacy baseline
 * - Per-pipeline switches and alphas
 * - Alpha range: (0, 1]
 *   * alpha -> 1.0 : high responsiveness, minimal smoothing (raw pass-through at 1.0)
 *   * alpha -> 0.0 : high noise rejection, increases phase lag at direction reversals
 */

export const EMA_CONFIG = {
  // Master switch to enable or disable all new EMA filters across the application
  // Default: false to ensure exact baseline reproduction and backwards-compatibility
  masterEnabled: false,

  pipelines: {
    // 1. Joint Angle Smoothing in FSM Repetition Tracker
    // Reduces frame-to-frame angular jitter on key exercise joints (knees, elbows, trunk, spine)
    // while preserving physiological lockout and peak reversal timing.
    fsmJointAngles: {
      enabled: true,
      defaultAlpha: 0.35,
      exerciseAlphas: {
        squats: 0.40,        // Fast knee descent/ascent tracking
        pushups: 0.35,       // Elbow flexion hysteresis
        lunges: 0.35,        // Lead knee 90° angle tracking
        situps: 0.30,        // Trunk flexion angular stability
        partialCurlUp: 0.30, // 30° curl angle stability
        jumping_jacks: 0.45, // Fast bilateral shoulder abduction
        plank: 0.25,         // Stable spine angle without sag/pike fluttering
        singleLegBalance: 0.25,
      },
    },

    // 2. Raw MediaPipe 33 Landmark Smoothing (Disabled by default)
    // Off by default to avoid double-smoothing with derived angles
    // and to preserve raw visual alignment with camera stream.
    rawLandmarks: {
      enabled: false,
      alpha: 0.50,
      minConfidence: 0.50,
    },

    // 3. TCN Input Features Smoothing (Disabled by default)
    // OFF by default to preserve exact training distribution of the deployed TCN model.
    // Marked EXPERIMENTAL: Enabling must be evaluated against the baseline test suite.
    tcnFeatures: {
      enabled: false,
      alpha: 0.35,
    },

    // 4. Prediction Probabilities Smoothing (Disabled by default)
    // TCN outputs are currently evaluated discretely per repetition rather than streamed continuously.
    predictionProbabilities: {
      enabled: false,
      alpha: 0.40,
    },
  },

  // Candidate alpha values for experimental sweeps and evaluation
  ALPHA_SWEEP_CANDIDATES: [0.20, 0.35, 0.50, 0.70],
};

/**
 * Helper to retrieve effective alpha for an exercise joint angle.
 *
 * @param {string} exercise
 * @returns {{ enabled: boolean, alpha: number }}
 */
export function getJointAngleEmaSettings(exercise) {
  if (!EMA_CONFIG.masterEnabled || !EMA_CONFIG.pipelines.fsmJointAngles.enabled) {
    return { enabled: false, alpha: 1.0 };
  }
  const cfg = EMA_CONFIG.pipelines.fsmJointAngles;
  const alpha = cfg.exerciseAlphas[exercise] ?? cfg.defaultAlpha;
  return { enabled: true, alpha };
}
