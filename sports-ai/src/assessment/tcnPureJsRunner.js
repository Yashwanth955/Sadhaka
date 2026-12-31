/**
 * Pure JavaScript TCN Forward Pass Runner
 * Saadhaka AI Biomechanical Assessment Pipeline
 *
 * Implements the exact PyTorch TCN forward pass:
 *   - 4 Temporal Blocks with causal 1D convolution (dilations: 1, 2, 4, 8)
 *   - GroupNorm(1, 64) -> LayerNorm across channel dimension
 *   - ReLU activation
 *   - Residual 1x1 Conv skip connections
 *   - Global Average Pooling across 30 time frames (mean(dim=2))
 *   - Linear classifier fc(64 -> 2)
 *   - Softmax probabilities [P(NEEDS_IMPROVEMENT), P(GOOD)]
 *
 * Runs universally in React Native, Expo Go, Node.js, and Web without native dependencies.
 */

let cachedWeights = null;

/**
 * Loads weights from models/json/tcn_weights.json
 */
export function getTcnWeights() {
  if (cachedWeights) return cachedWeights;

  try {
    // 1. Load bundled JSON weights in React Native Metro bundler
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    cachedWeights = require('../../models/json/tcn_weights.json');
    return cachedWeights;
  } catch (e) {
    return null;
  }
}

/**
 * Sets explicit weights tensor dictionary (useful for custom initialization or testing).
 * @param {object} weights
 */
export function setTcnWeights(weights) {
  cachedWeights = weights;
}

/**
 * Executes Causal 1D Convolution with causal left-padding.
 *
 * @param {Float32Array[]} inp [in_ch, T]
 * @param {number[][][]} weight [out_ch, in_ch, K]
 * @param {number[]} bias [out_ch]
 * @param {number} dilation Dilation factor (1, 2, 4, 8)
 * @returns {Float32Array[]} [out_ch, T]
 */
function causalConv1d(inp, weight, bias, dilation) {
  const outCh = weight.length;
  const inCh = weight[0].length;
  const K = weight[0][0].length;
  const T = inp[0].length;
  const out = Array.from({ length: outCh }, () => new Float32Array(T));

  for (let o = 0; o < outCh; o++) {
    const b = bias ? bias[o] : 0;
    const wO = weight[o];
    for (let t = 0; t < T; t++) {
      let sum = b;
      for (let i = 0; i < inCh; i++) {
        const inpI = inp[i];
        const wOi = wO[i];
        for (let k = 0; k < K; k++) {
          const inT = t - (K - 1 - k) * dilation;
          if (inT >= 0) {
            sum += inpI[inT] * wOi[k];
          }
        }
      }
      out[o][t] = sum;
    }
  }
  return out;
}

/**
 * Executes GroupNorm(1, C) across channels at each time step.
 *
 * @param {Float32Array[]} inp [C, T]
 * @param {number[]} gamma Scale parameter [C]
 * @param {number[]} beta Bias parameter [C]
 * @param {number} eps Small epsilon for numerical stability (1e-5)
 * @returns {Float32Array[]} [C, T]
 */
function groupNorm(inp, gamma, beta, eps = 1e-5) {
  const C = inp.length;
  const T = inp[0].length;
  const out = Array.from({ length: C }, () => new Float32Array(T));

  for (let t = 0; t < T; t++) {
    let mean = 0;
    for (let c = 0; c < C; c++) {
      mean += inp[c][t];
    }
    mean /= C;

    let variance = 0;
    for (let c = 0; c < C; c++) {
      const diff = inp[c][t] - mean;
      variance += diff * diff;
    }
    const invStd = 1.0 / Math.sqrt(variance / C + eps);

    for (let c = 0; c < C; c++) {
      out[c][t] = (inp[c][t] - mean) * invStd * gamma[c] + beta[c];
    }
  }
  return out;
}

/**
 * Executes 1x1 convolution for residual skip connections when inCh !== outCh.
 *
 * @param {Float32Array[]} inp [in_ch, T]
 * @param {number[][][]} weight [out_ch, in_ch, 1]
 * @param {number[]} bias [out_ch]
 * @returns {Float32Array[]} [out_ch, T]
 */
function conv1d1x1(inp, weight, bias) {
  const outCh = weight.length;
  const inCh = weight[0].length;
  const T = inp[0].length;
  const out = Array.from({ length: outCh }, () => new Float32Array(T));

  for (let o = 0; o < outCh; o++) {
    const b = bias ? bias[o] : 0;
    const wO = weight[o];
    for (let t = 0; t < T; t++) {
      let sum = b;
      for (let i = 0; i < inCh; i++) {
        sum += inp[i][t] * wO[i][0];
      }
      out[o][t] = sum;
    }
  }
  return out;
}

/**
 * Runs pure JS forward pass of the TCN model on a normalized [30 x F] window.
 *
 * @param {string} exercise 'squats' | 'pushups' | 'situps'
 * @param {number[][]} normWindow 30 x F normalized feature window
 * @returns {{
 *   logits: [number, number],
 *   probabilities: [number, number],
 *   predictedClass: number, // 0: NEEDS_IMPROVEMENT, 1: GOOD
 *   confidence: number
 * }}
 */
export function runTcnPureJsInference(exercise, normWindow) {
  const allWeights = getTcnWeights();
  const w = allWeights ? allWeights[exercise] : null;

  if (!w || !normWindow || normWindow.length === 0) {
    // Explicit unavailable status — never spoof high neural confidence when weights are missing
    return {
      logits: [0.0, 0.0],
      probabilities: [0.5, 0.5],
      predictedClass: 0,
      confidence: 0.0,
      isFallback: true,
      status: 'weights_unavailable',
    };
  }

  const F = normWindow[0].length;
  const T = normWindow.length; // 30

  // Transpose from [T, F] to [F, T]
  let x = Array.from({ length: F }, (_, c) => {
    const arr = new Float32Array(T);
    for (let t = 0; t < T; t++) {
      arr[t] = normWindow[t][c] ?? 0.0;
    }
    return arr;
  });

  // 4 Temporal Convolutional Blocks
  for (let b = 0; b < 4; b++) {
    const dilation = 1 << b; // 1, 2, 4, 8
    const prefix = `tcn.${b}.`;

    // 1. First Causal Conv
    let net = causalConv1d(
      x,
      w[`${prefix}net.0.conv.weight`],
      w[`${prefix}net.0.conv.bias`],
      dilation
    );

    // 2. First GroupNorm
    net = groupNorm(net, w[`${prefix}net.1.weight`], w[`${prefix}net.1.bias`]);

    // 3. ReLU
    for (let c = 0; c < net.length; c++) {
      for (let t = 0; t < T; t++) {
        if (net[c][t] < 0) net[c][t] = 0;
      }
    }

    // 4. Second Causal Conv
    net = causalConv1d(
      net,
      w[`${prefix}net.4.conv.weight`],
      w[`${prefix}net.4.conv.bias`],
      dilation
    );

    // 5. Second GroupNorm
    net = groupNorm(net, w[`${prefix}net.5.weight`], w[`${prefix}net.5.bias`]);

    // 6. Skip connection
    let skip;
    if (w[`${prefix}skip.weight`]) {
      skip = conv1d1x1(x, w[`${prefix}skip.weight`], w[`${prefix}skip.bias`]);
    } else {
      skip = x; // nn.Identity()
    }

    // 7. Residual addition & ReLU: out = ReLU(net + skip)
    const outCh = net.length;
    x = Array.from({ length: outCh }, () => new Float32Array(T));
    for (let c = 0; c < outCh; c++) {
      for (let t = 0; t < T; t++) {
        const val = net[c][t] + skip[c][t];
        x[c][t] = val > 0 ? val : 0;
      }
    }
  }

  // Global Average Pooling over time (T=30) -> [64]
  const hidden = x.length; // 64
  const pooled = new Float32Array(hidden);
  for (let c = 0; c < hidden; c++) {
    let sum = 0;
    for (let t = 0; t < T; t++) {
      sum += x[c][t];
    }
    pooled[c] = sum / T;
  }

  // Linear FC Layer: [2, 64] -> [2]
  const fcW = w['fc.weight'];
  const fcB = w['fc.bias'];

  let logit0 = fcB[0];
  let logit1 = fcB[1];
  for (let i = 0; i < hidden; i++) {
    logit0 += pooled[i] * fcW[0][i];
    logit1 += pooled[i] * fcW[1][i];
  }

  const logits = [logit0, logit1];

  // Softmax
  const maxL = Math.max(logit0, logit1);
  const exp0 = Math.exp(logit0 - maxL);
  const exp1 = Math.exp(logit1 - maxL);
  const sumExp = exp0 + exp1;

  const probs = [exp0 / sumExp, exp1 / sumExp];
  const predictedClass = probs[1] >= 0.5 ? 1 : 0;

  return {
    logits,
    probabilities: probs,
    predictedClass,
    confidence: probs[predictedClass],
  };
}
