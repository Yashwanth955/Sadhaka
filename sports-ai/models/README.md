# AI Sports Models Directory

This directory contains all posture assessment, movement classification, and biomechanical evaluation models for the Saadhaka platform, organized into dedicated format-specific subfolders.

---

## Folder Structure

```
aimodel3/models/
│
├── tflite/                     # TensorFlow Lite models (Android / iOS / react-native-fast-tflite)
│   ├── tcn_squats.tflite             # Squats full precision FP32 (389 KB)
│   ├── tcn_squats_quant.tflite       # Squats quantized INT8/FP16 (133 KB)
│   ├── tcn_pushups.tflite            # Push-ups full precision FP32 (389 KB)
│   ├── tcn_pushups_quant.tflite      # Push-ups quantized INT8/FP16 (133 KB)
│   ├── tcn_situps.tflite             # Sit-ups full precision FP32 (387 KB)
│   └── tcn_situps_quant.tflite       # Sit-ups quantized INT8/FP16 (132 KB)
│
├── onnx/                       # ONNX Runtime models (onnxruntime-react-native / Python / WebAssembly)
│   ├── tcn_squats.onnx + .data       # Squats ONNX model graph & weights
│   ├── tcn_pushups.onnx + .data      # Push-ups ONNX model graph & weights
│   └── tcn_situps.onnx + .data       # Sit-ups ONNX model graph & weights
│
├── pytorch/                    # Master PyTorch training checkpoints (.pth)
│   ├── tcn_squats.pth                # Squat TCN checkpoint (373 KB)
│   ├── tcn_pushups.pth               # Push-up TCN checkpoint (373 KB)
│   ├── tcn_lunges.pth                # Lunge TCN checkpoint (371 KB)
│   ├── tcn_situps.pth                # Sit-up TCN checkpoint (370 KB)
│   └── tcn_jumping_jacks.pth         # Jumping Jack TCN checkpoint (373 KB)
│
└── json/                       # Zero-dependency weights & normalization statistics
    ├── norm_stats.json               # Input feature mean & standard deviation vectors
    └── tcn_weights.json              # Extracted PyTorch tensors for pure JS / Expo Go execution
```

---

## Input / Output Specifications

| Model | Input Shape | Features ($F$) | Output Shape | Classes |
| :--- | :--- | :--- | :--- | :--- |
| **Squats** | `[1, 30, 8]` | 8 | `[1, 2]` | 0: `NEEDS_IMPROVEMENT`, 1: `GOOD` |
| **Pushups** | `[1, 30, 8]` | 8 | `[1, 2]` | 0: `NEEDS_IMPROVEMENT`, 1: `GOOD` |
| **Situps** | `[1, 30, 6]` | 6 | `[1, 2]` | 0: `NEEDS_IMPROVEMENT`, 1: `GOOD` |
| **Lunges** | `[1, 30, 7]` | 7 | `[1, 2]` | 0: `NEEDS_IMPROVEMENT`, 1: `GOOD` |
| **Jumping Jacks** | `[1, 30, 8]` | 8 | `[1, 2]` | 0: `NEEDS_IMPROVEMENT`, 1: `GOOD` |

---

# React Native Implementation & Rep Counting Guide

This guide details how to integrate the models and exact repetition-counting logic for **Squats**, **Pushups**, and **Situps** into React Native.

---

## 1. 13-Keypoint Extraction from MediaPipe Pose

MediaPipe Pose produces 33 normalized landmarks (`[0..32]`). Extract only the 13 essential joints:

| Joint Name | MediaPipe Index | Description |
| :--- | :--- | :--- |
| `NOSE` | **0** | Head reference point |
| `LEFT_SHOULDER` / `RIGHT_SHOULDER` | **11** / **12** | Shoulder endpoints |
| `LEFT_ELBOW` / `RIGHT_ELBOW` | **13** / **14** | Elbow vertices for push-ups |
| `LEFT_WRIST` / `RIGHT_WRIST` | **15** / **16** | Wrist endpoints for push-ups |
| `LEFT_HIP` / `RIGHT_HIP` | **23** / **24** | Hip joints & pelvis reference |
| `LEFT_KNEE` / `RIGHT_KNEE` | **25** / **26** | Knee vertices for squats & situps |
| `LEFT_ANKLE` / `RIGHT_ANKLE` | **27** / **28** | Ankle endpoints |

---

## 2. Core Kinematic Geometry Helpers (JavaScript)

```javascript
// 1. Scale-invariant 2D Angle at vertex B (in degrees)
export function calculateAngle2D(a, b, c) {
  if (!a || !b || !c) return 180.0;
  const ba = { x: a.x - b.x, y: a.y - b.y };
  const bc = { x: c.x - b.x, y: c.y - b.y };
  const dot = ba.x * bc.x + ba.y * bc.y;
  const norm = Math.sqrt(ba.x * ba.x + ba.y * ba.y) * Math.sqrt(bc.x * bc.x + bc.y * bc.y) + 1e-8;
  const cosine = Math.max(-1.0, Math.min(1.0, dot / norm));
  return (Math.acos(cosine) * 180.0) / Math.PI;
}

// 2. Vector angle relative to upward vertical (0, -1) in camera coordinates (Y down)
export function calculateVectorAngle(p1, p2) {
  if (!p1 || !p2) return 0.0;
  const vx = p2.x - p1.x;
  const vy = p2.y - p1.y;
  const norm = Math.sqrt(vx * vx + vy * vy) + 1e-8;
  const dot = -vy; // vx * 0 + vy * (-1)
  const cosine = Math.max(-1.0, Math.min(1.0, dot / norm));
  const angle = (Math.acos(cosine) * 180.0) / Math.PI;
  const sign = vx > 0 ? 1.0 : (vx < 0 ? -1.0 : 0.0);
  return sign * angle;
}

// 3. Midpoint
export function calculateMidpoint(p1, p2) {
  return { x: (p1.x + p2.x) / 2.0, y: (p1.y + p2.y) / 2.0 };
}
```

---

## 3. Repetition Counting Logic & Finite State Machines (FSM)

### A. Bodyweight Squats FSM

Tracks primary signal: $\min(\angle \text{Left Knee}, \angle \text{Right Knee})$.

```
  ┌──────────────┐     Knee < 145°     ┌────────────────┐
  │  1. READY    │ ─────────────────>  │  2. DESCENDING │
  └──────────────┘                     └───────┬────────┘
         ▲                                     │ Knee <= 115°
         │ Knee >= 145° (Complete)             ▼
  ┌──────┴───────┐     Knee >= 122°    ┌────────────────┐
  │ 4. ASCENDING │ <────────────────── │   3. BOTTOM    │
  └──────────────┘                     └────────────────┘
```

- **States & Transitions:**
  - `READY`: Athlete is standing tall (`kneeAngle >= 145.0°`).
  - `DESCENDING`: Triggered when `kneeAngle < 145.0°`. Frame buffer records kinematic feature vectors.
  - `BOTTOM`: Satisfied when `kneeAngle <= 115.0°` (thighs reach parallel).
  - `ASCENDING`: Triggered when athlete reverses and drives upward (`kneeAngle >= 122.0°`).
  - `LOCKOUT (REP COMPLETE)`: Completed when `kneeAngle >= 145.0°`.
- **Shallow / Incomplete Rep Rejection:**
  - If athlete reverses upward before reaching `122.0°` or aborts above `153.0°` with frame count $> 6$, the rep is flagged as `INCOMPLETE_REPETITION` and discarded without incrementing count.

---

### B. Push-Ups FSM

Tracks primary signal: $\min(\angle \text{Left Elbow}, \angle \text{Right Elbow})$.

```
  ┌──────────────┐     Elbow < 145°    ┌────────────────┐
  │  1. READY    │ ─────────────────>  │  2. DESCENDING │
  └──────────────┘                     └───────┬────────┘
         ▲                                     │ Elbow <= 95°
         │ Elbow >= 145° (Complete)            ▼
  ┌──────┴───────┐     Elbow >= 105°   ┌────────────────┐
  │ 4. ASCENDING │ <────────────────── │   3. BOTTOM    │
  └──────────────┘                     └────────────────┘
```

- **States & Transitions:**
  - `READY`: High plank lockout (`elbowAngle >= 145.0°`).
  - `DESCENDING`: Triggered when `elbowAngle < 145.0°`.
  - `BOTTOM`: Chest reaches floor (`elbowAngle <= 95.0°`).
  - `ASCENDING`: Reversal drive (`elbowAngle >= 105.0°`).
  - `LOCKOUT (REP COMPLETE)`: Full arms lockout (`elbowAngle >= 145.0°`).
- **Plank Collinearity Monitoring:**
  - Evaluates $\angle \text{Shoulder-Hip-Ankle}$ continuously throughout the repetition (target $150^\circ - 195^\circ$).

---

### C. Full Sit-Ups FSM

Tracks primary signal: `trunk_flexion` (Shoulder-to-Hip vertical angle).

```
  ┌──────────────┐     Trunk > 28°     ┌────────────────┐
  │   1. START   │ ─────────────────>  │  2. ASCENDING  │
  └──────────────┘                     └───────┬────────┘
         ▲                                     │ Trunk >= 55°
         │ Trunk <= 25° (Complete)             ▼
  ┌──────┴───────┐     Trunk Drops     ┌────────────────┐
  │ 4. DESCENDING│ <────────────────── │ 3. TOP VERTICAL│
  └──────────────┘                     └────────────────┘
```

- **States & Transitions:**
  - `START`: Supine flat on mat (`trunkFlexion <= 25.0°`).
  - `ASCENDING`: Torso curls and raises upward (`trunkFlexion > 28.0°`).
  - `TOP_VERTICAL`: Torso sits upright (`trunkFlexion >= 55.0°`).
  - `DESCENDING`: Athlete lowers back towards mat.
  - `COMPLETED`: Shoulders return to floor (`trunkFlexion <= 25.0°`).

---

## 4. Per-Frame Feature Vector Extractors

### A. Squats (8 Features):
```javascript
export function extractSquatFeatures(landmarks, runningMinKnee = 180.0) {
  const rHip = landmarks[24], rKnee = landmarks[26], rAnkle = landmarks[28];
  const lHip = landmarks[23], lKnee = landmarks[25], lAnkle = landmarks[27];
  const rSho = landmarks[12], lSho = landmarks[11];

  const rKneeAngle = calculateAngle2D(rHip, rKnee, rAnkle);
  const lKneeAngle = calculateAngle2D(lHip, lKnee, lAnkle);
  const kneeDiff = Math.abs(rKneeAngle - lKneeAngle);

  const rHipAngle = calculateAngle2D(rSho, rHip, rKnee);
  const lHipAngle = calculateAngle2D(lSho, lHip, lKnee);

  const midHip = calculateMidpoint(rHip, lHip);
  const midSho = calculateMidpoint(rSho, lSho);
  const trunkLean = calculateVectorAngle(midHip, midSho);

  const pelvisTilt = (rHip.y - lHip.y) * 640; // pixel-scale offset
  const minKnee = Math.min(runningMinKnee, (rKneeAngle + lKneeAngle) / 2.0);

  return [rKneeAngle, lKneeAngle, kneeDiff, rHipAngle, lHipAngle, trunkLean, pelvisTilt, minKnee];
}
```

### B. Pushups (8 Features):
```javascript
export function extractPushupFeatures(landmarks, runningMinElbow = 180.0) {
  const rSho = landmarks[12], rElb = landmarks[14], rWri = landmarks[16];
  const lSho = landmarks[11], lElb = landmarks[13], lWri = landmarks[15];
  const rHip = landmarks[24], lHip = landmarks[23];

  const rElbowAngle = calculateAngle2D(rSho, rElb, rWri);
  const lElbowAngle = calculateAngle2D(lSho, lElb, lWri);
  const elbowDiff = Math.abs(rElbowAngle - lElbowAngle);

  const rShoulderAngle = calculateAngle2D(rHip, rSho, rElb);
  const lShoulderAngle = calculateAngle2D(lHip, lSho, lElb);

  const midSho = calculateMidpoint(rSho, lSho);
  const midHip = calculateMidpoint(rHip, lHip);
  const trunkLean = calculateVectorAngle(midSho, midHip);

  const hipHeightNorm = (midHip.y - midSho.y) * 640;
  const minElbow = Math.min(runningMinElbow, (rElbowAngle + lElbowAngle) / 2.0);

  return [rElbowAngle, lElbowAngle, elbowDiff, rShoulderAngle, lShoulderAngle, trunkLean, hipHeightNorm, minElbow];
}
```

### C. Situps (6 Features):
```javascript
export function extractSitupFeatures(landmarks, riseProgress = 0.5) {
  const rSho = landmarks[12], lSho = landmarks[11];
  const rHip = landmarks[24], lHip = landmarks[23];
  const rKnee = landmarks[26], lKnee = landmarks[25];

  const midHip = calculateMidpoint(rHip, lHip);
  const midSho = calculateMidpoint(rSho, lSho);
  const trunkFlexion = calculateVectorAngle(midHip, midSho);

  const dx = (midSho.x - midHip.x) * 640;
  const dy = (midSho.y - midHip.y) * 640;
  const shoulderHipDist = Math.sqrt(dx * dx + dy * dy);

  const pelvisTilt = (rHip.y - lHip.y) * 640;
  const rHipAngle = calculateAngle2D(rSho, rHip, rKnee);
  const lHipAngle = calculateAngle2D(lSho, lHip, lKnee);

  return [trunkFlexion, shoulderHipDist, pelvisTilt, rHipAngle, lHipAngle, riseProgress];
}
```

---

## 5. Temporal Windowing & Normalization

When a rep completes ($T$ frames collected in repetition buffer):

```javascript
import normStats from './json/norm_stats.json';

export function prepareNormalizedWindow(repBuffer, exercise = 'squats') {
  const stats = normStats[exercise];
  const F = stats.F;
  const T = repBuffer.length;
  let rawWindow;

  if (T === 0) {
    rawWindow = Array.from({ length: 30 }, () => new Array(F).fill(0));
  } else if (T < 30) {
    // Zero-pad front
    const pad = Array.from({ length: 30 - T }, () => new Array(F).fill(0));
    rawWindow = [...pad, ...repBuffer];
  } else {
    // Slice last 30 frames
    rawWindow = repBuffer.slice(T - 30);
  }

  // Standardization: (x - mean) / std
  return rawWindow.map((frame) =>
    frame.map((val, j) => (val - stats.mean[j]) / (stats.std[j] || 1.0))
  );
}
```

---

## 6. Model Execution & Biomechanical Safety Vetoes

### Running Inference in React Native:

```javascript
// Option 1: Fast TFLite (Bare React Native / EAS Dev Client)
import { useTensorflowModel } from 'react-native-fast-tflite';

// Option 2: Pure JS Forward Pass (Expo Go / Web / Universal)
import { runTcnPureJsInference } from '../src/assessment/tcnPureJsRunner.js';

export async function judgeRepetition(exercise, repBuffer, repTelemetry) {
  const normWindow = prepareNormalizedWindow(repBuffer, exercise);

  // 1. Run TCN Model (returns logits & probabilities)
  const modelRes = runTcnPureJsInference(exercise, normWindow);
  let finalClass = modelRes.predictedClass; // 1 = GOOD, 0 = NEEDS_IMPROVEMENT

  // 2. Enforce Physical Rule Safety Vetoes
  let coachingCue = 'Great rep! Perfect form.';
  let badgeLabel = 'GOOD';
  let badgeColor = '#22C55E';

  if (exercise === 'squats') {
    if (repTelemetry.minKneeAngle > 120.0) {
      finalClass = 0; // VETO
      badgeLabel = 'SHALLOW SQUAT';
      coachingCue = 'Squat deeper — thighs must reach parallel to ground.';
    } else if (repTelemetry.maxTorsoAngle > 48.0) {
      finalClass = 0; // VETO
      badgeLabel = 'EXCESSIVE LEAN';
      coachingCue = 'Keep your back upright. Avoid excessive forward lean.';
    } else if (repTelemetry.maxKneeDiff > 25.0) {
      badgeLabel = 'UNEVEN KNEES';
      coachingCue = 'Balance left and right knees evenly.';
    }
  } else if (exercise === 'pushups') {
    if (repTelemetry.minElbowAngle > 105.0) {
      finalClass = 0; // VETO
      badgeLabel = 'SHALLOW PUSHUP';
      coachingCue = 'Push-up too shallow! Lower your chest closer to floor.';
    } else if (repTelemetry.minSpineAngle < 150.0) {
      finalClass = 0; // VETO
      badgeLabel = 'HIP SAG';
      coachingCue = 'Core sagging. Tighten abs to maintain a straight plank line.';
    } else if (repTelemetry.minSpineAngle > 195.0) {
      finalClass = 0; // VETO
      badgeLabel = 'HIP PIKE';
      coachingCue = 'Hips piked too high. Lower into a flat plank.';
    }
  } else if (exercise === 'situps') {
    if (repTelemetry.maxTrunkFlexion < 55.0) {
      finalClass = 0; // VETO
      badgeLabel = 'INCOMPLETE ASCENT';
      coachingCue = 'Sit all the way upright — bring chest to knees.';
    }
  }

  if (finalClass === 0 && badgeColor === '#22C55E') {
    badgeColor = '#F59E0B';
  }

  return {
    verdict: finalClass === 1 ? 'GOOD' : 'NEEDS_IMPROVEMENT',
    badgeText: badgeLabel,
    badgeColor,
    coachingCue,
    probabilities: modelRes.probabilities,
    confidence: modelRes.confidence,
  };
}
```

---

## 7. Real-Time React Native Component / Hook Example

```jsx
import React, { useState, useRef, useCallback } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { extractSquatFeatures } from './features';
import { judgeRepetition } from './inference';

export function useExerciseTracker(exercise = 'squats') {
  const [repCount, setRepCount] = useState(0);
  const [feedback, setFeedback] = useState('Stand in frame to begin');
  const [badge, setBadge] = useState({ text: 'READY', color: '#6B7280' });
  const [currentAngle, setCurrentAngle] = useState(180);

  // FSM State Tracking
  const stateRef = useRef('READY');
  const repBufferRef = useRef([]);
  const minAngleRef = useRef(180.0);

  const onPoseFrame = useCallback((landmarks) => {
    if (!landmarks || landmarks.length < 33) return;

    // 1. Calculate live primary angle (e.g., knee for squats)
    const rKnee = calculateAngle2D(landmarks[24], landmarks[26], landmarks[28]);
    const lKnee = calculateAngle2D(landmarks[23], landmarks[25], landmarks[27]);
    const liveKneeAngle = Math.min(rKnee, lKnee);
    setCurrentAngle(Math.round(liveKneeAngle));

    // 2. Extract feature vector and record into buffer
    const feat = extractSquatFeatures(landmarks, minAngleRef.current);

    // 3. Finite State Machine Transitions
    switch (stateRef.current) {
      case 'READY':
        if (liveKneeAngle < 145.0) {
          stateRef.current = 'DESCENDING';
          repBufferRef.current = [feat];
          minAngleRef.current = liveKneeAngle;
          setFeedback('Descending. Keep knees tracking over toes.');
        }
        break;

      case 'DESCENDING':
        repBufferRef.current.push(feat);
        minAngleRef.current = Math.min(minAngleRef.current, liveKneeAngle);

        if (liveKneeAngle <= 115.0) {
          stateRef.current = 'BOTTOM';
          setFeedback('Great depth reached! Now drive up.');
        } else if (liveKneeAngle >= 122.0 && repBufferRef.current.length > 6) {
          stateRef.current = 'ASCENDING';
        }
        break;

      case 'BOTTOM':
        repBufferRef.current.push(feat);
        minAngleRef.current = Math.min(minAngleRef.current, liveKneeAngle);
        if (liveKneeAngle >= 122.0) {
          stateRef.current = 'ASCENDING';
          setFeedback('Ascending. Drive through heels.');
        }
        break;

      case 'ASCENDING':
        repBufferRef.current.push(feat);
        if (liveKneeAngle >= 145.0) {
          // REPETITION COMPLETE!
          const bufferSnapshot = [...repBufferRef.current];
          const minKneeAchieved = minAngleRef.current;

          // Reset FSM
          stateRef.current = 'READY';
          repBufferRef.current = [];
          minAngleRef.current = 180.0;
          setRepCount((c) => c + 1);

          // Asynchronous Model + Rule Judging
          judgeRepetition('squats', bufferSnapshot, { minKneeAngle: minKneeAchieved })
            .then((res) => {
              setFeedback(res.coachingCue);
              setBadge({ text: res.badgeText, color: res.badgeColor });
            });
        }
        break;
    }
  }, []);

  return { repCount, feedback, badge, currentAngle, onPoseFrame };
}
```
