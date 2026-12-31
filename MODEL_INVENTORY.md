# Sadhaka AI Models — Comprehensive Inventory and Verification Audit

**Generated Date**: 2026-10-16  
**Workspace**: `c:\project\Sports AI`  
**Primary App Project**: `sports-ai` (React Native 0.86.3, Expo SDK 57)  
**Model Aggregation Folder**: `sports-ai/test_models/` (and `aimodel/test_models/`)

---

## 1. Executive Summary

A comprehensive, non-destructive audit of the entire Sadhaka project workspace was performed. All model files, preprocessing configurations, state machines, and biomechanical modules were located, inspected, and verified against actual runtimes.

The architecture comprises a **Hybrid Vision & Biomechanical System**:
1. **Pose Landmarker**: MediaPipe Pose Landmarker Lite (`pose_landmarker_lite.task`) detecting 33 full-body landmarks (2D image coords + 3D world metric coords).
2. **Deep Learning Sequence Models**: Bidirectional/Multi-layer LSTMs for Squat and Push-up operating on 30 consecutive frames of 42 canonical features (14 joints $\times$ 3 coordinates, hip-centered, zero-mean unit-variance standardized). Available as `.keras` and `.tflite` formats.
3. **Kinematic & Posture Classifiers**: Random Forest models (`.joblib`) for Plank 3-class posture analysis (36 features) and Push-up repetition form analysis (9 features).
4. **Biomechanical Finite-State Machine (FSM) Engines**: Deterministic geometry-driven state machines with noise filtering, lockout hysteresis, and Khelo India / SAI benchmark scoring for all 11 assessment tests.

---

## 2. Model Inventory Registry

| Test / Exercise | Model Filename | Relative Path | File Size | Architecture / Format | Input Shape / Feature Count | Required Runtime | Preprocessing Config | Usability Status |
|---|---|---|---|---|---|---|---|---|
| **Squat** | `squat_lstm_best.keras` (also `lr_tune_5e-4_best.keras`) | `sports-ai/test_models/squat/squat_lstm_best.keras` | 531,334 B | 2-Layer LSTM (64, 32 units) + Dense | `(32, 30, 42)` (30 frames, 42 features) | Python Keras 3 / TensorFlow | `squat/preprocessing_config.json` | **Verified Usable** (Inference tested, $p=0.4978$) |
| **Squat** | `squat_lstm.tflite` | `sports-ai/test_models/squat/squat_lstm.tflite` | 327,104 B | TFLite Float32 Neural Network | Default `[32, 30, 42]`, resizable to `[1, 30, 42]` | TensorFlow Lite / LiteRT | `squat/preprocessing_config.json` | **Verified Usable** (TFLite interpreter tested) |
| **Push-up** | `pushup_lstm.keras` | `sports-ai/test_models/pushup/pushup_lstm.keras` | 287,329 B | Bidirectional LSTM (32 units) + Dense | `(None, 30, 42)` (30 frames, 42 features) | Python Keras 3 / TensorFlow | `pushup/preprocessing_config.json` | **Verified Usable** (Inference tested, $p=0.4940$) |
| **Push-up** | `pushup_lstm.tflite` | `sports-ai/test_models/pushup/pushup_lstm.tflite` | 265,276 B | TFLite Float32 Neural Network | `[1, 30, 42]` (Float32) $\to$ `[1, 1]` | TensorFlow Lite / LiteRT | `pushup/preprocessing_config.json` | **Verified Usable** (Inference tested, threshold 0.41) |
| **Push-up** | `pushup_lstm.tflite` (quantized) | `aimodel/sadhaka_phase5_pushup_lstm/pushup_lstm.tflite` | 49,712 B | TFLite Quantized | `[1, 30, 42]` | TensorFlow Lite / LiteRT | `pushup/preprocessing_config.json` | **Verified Usable** (Compact edge asset) |
| **Push-up** | `pushup_rf_classifier.joblib` | `sports-ai/test_models/pushup/pushup_rf_classifier.joblib` | 86,073 B | RandomForestClassifier ($n=50$, max_depth=4) | `(None, 9)` kinematic features | Python scikit-learn / joblib | `pushup_model_metadata.json` | **Verified Usable** (Tested, 9 features) |
| **Plank** | `plank_posture_rf.joblib` | `sports-ai/test_models/plank/plank_posture_rf.joblib` | 4,236,321 B | RandomForestClassifier ($n=100$, max_depth=10) | `(None, 36)` (18 keypoints $\times$ 2D coords) | Python scikit-learn / joblib | `plank_model_metadata.json` | **Verified Usable** (Tested, 3 classes: Sagging, Correct, Piked) |
| **Pose Detection** | `pose_landmarker_lite.task` | `sports-ai/assets/models/pose_landmarker_lite.task` & `sports-ai/test_models/mediapipe/` | 5,777,746 B | MediaPipe Vision Task Bundle | RGB frame (Cover mode) $\to$ 33 3D landmarks | React Native Vision Camera + MediaPipe native | None (Native MediaPipe) | **Verified Usable** (Mounted in CameraScreen) |
| **Multi-exercise** | `best_model.keras` | `sports-ai/test_models/fitpose_multitask/best_model.keras` | 2,176,577 B | Bidirectional LSTM | Discovered: `(None, 50, 99)` (Manifest claimed 30x66) | Python Keras 3 | `label_encoder.npy` | **Partial/Audit Discrepancy** (Input requires 50 frames $\times$ 99 features) |
| **Multi-exercise** | `lstm_model.keras` | `sports-ai/test_models/fitpose_multitask/lstm_model.keras` | 2,176,577 B | Checkpoint LSTM | `(None, 50, 99)` | Python Keras 3 | `label_encoder.npy` | **Secondary Checkpoint** |

---

## 3. Discovered vs Expected Asset Comparison

| Expected Filename (from prompt) | Actual Discovered Filename | Path in Project | Differences & Notes |
|---|---|---|---|
| `lr_tune_5e-4_best.keras` | `squat_lstm_best.keras` & `lr_tune_5e-4_best.keras` | `sports-ai/test_models/squat/squat_lstm_best.keras` & `aimodel/models/squat_lstm_optimization/lr_tune_5e-4_best.keras` | Identical file size (531,334 bytes). Copied as `squat_lstm_best.keras` in `test_models`. |
| `squat_lstm.tflite` | `squat_lstm.tflite` | `sports-ai/test_models/squat/squat_lstm.tflite` | Present and verified (327,104 bytes). Default batch dimension 32, dynamically resizable to batch 1. |
| `pushup_lstm.keras` | `pushup_lstm.keras` | `sports-ai/test_models/pushup/pushup_lstm.keras` | Present and verified (287,329 bytes). |
| `pushup_lstm.tflite` | `pushup_lstm.tflite` | `sports-ai/test_models/pushup/pushup_lstm.tflite` | Present and verified (265,276 bytes float32; also 49,712 bytes quantized in `sadhaka_phase5_pushup_lstm`). |
| `pushup_rf_classifier.joblib` | `pushup_rf_classifier.joblib` | `sports-ai/test_models/pushup/pushup_rf_classifier.joblib` | Present and verified (86,073 bytes). 9 kinematic features. |
| `plank_posture_rf.joblib` | `plank_posture_rf.joblib` | `sports-ai/test_models/plank/plank_posture_rf.joblib` | Present and verified (4,236,321 bytes). 36 normalized keypoint features. |
| Additional 8 Tests | Modules in `aimodel/sadhaka_phase4_other_tests/modules/` | `modules/*.py` (10 files) | Biomechanical deterministic FSMs, calibration, and Khelo India scoring engines. |

---

## 4. Verification and Empirical Test Results

### 4.1 Python Unit Test Suites
1. **`TestSadhakaPhase4AllModules`**:
   - Location: `aimodel/sadhaka_phase4_other_tests/test_all_modules.py`
   - Tests Run: **21 tests**
   - Errors: **0**
   - Failures: **0**
   - Status: **PASSED (100%)**
   - Tests verified: Push-up (correct rep, depth error, incomplete rep, hip sag, consecutive reps), Plank (valid hold, hip sag, collapse termination), Partial Curl-Up (valid rep, feet lifting), Sit-Up (valid ROM, incomplete return), Single-Leg Balance (stance leg detection, hold duration), Lateral Movement (turnarounds), Vertical Jump (flight time formula), Standing Broad Jump (calibrated distance), Sit & Reach (knee extension), Shoulder Mobility (reach gap), Session Reset.

2. **`TestSquatStateMachine`**:
   - Location: `aimodel/squat_hybrid_prototype/test_state_machine.py`
   - Tests Run: **4 tests**
   - Errors: **0**
   - Failures: **0**
   - Status: **PASSED (100%)**
   - Tests verified: 3D joint angle calculation, complete valid repetition, incomplete repetition rejection, tracking loss recovery.

3. **`TestPushupLSTM`**:
   - Location: `aimodel/sadhaka_phase5_pushup_lstm/test_pushup_lstm.py`
   - Tests Run: **20 tests**
   - Errors: **0**
   - Failures: **0**
   - Status: **PASSED (100%)**
   - Tests verified: Model input/output shapes, 42-feature standardization, zero-mean unit-variance, repetition counting, incomplete attempts, lockout hysteresis, tracking loss, error detection, scoring, feedback, schema validation, session reset.

### 4.2 Model Loading & Inference Checks

| Asset | Verification Method | Result | Notes |
|---|---|---|---|
| `pushup_lstm.keras` | Keras 3 `load_model` + `predict` on zero sequence `(1, 30, 42)` | **PASS** | Output: probability `0.4940` (threshold `0.41`) |
| `pushup_lstm.tflite` | TF Lite `Interpreter` allocate tensors + invoke | **PASS** | Output: probability `0.4940` |
| `pushup_rf_classifier.joblib` | `joblib.load` + `predict` on `(1, 9)` | **PASS** | Output: class `0` |
| `squat_lstm_best.keras` | Keras 3 `load_model` + `predict` on `(1, 30, 42)` | **PASS** | Output: probability `0.4978` (threshold `0.50`) |
| `squat_lstm.tflite` | TF Lite `Interpreter` allocate + invoke | **PASS** | Output: probability `0.4978` |
| `plank_posture_rf.joblib` | `joblib.load` + `predict` on `(1, 36)` | **PASS** | Output: class `0` (Classes: 0=Sagging, 1=Correct, 2=Piked) |
| `fitpose_multitask/best_model.keras` | Keras 3 `load_model` | **AUDIT NOTE** | Model requires input shape `(None, 50, 99)`. The 30x66 shape mentioned in earlier manifest was outdated. |

---

## 5. Runtime and Platform Dependencies

### Mobile App (`sports-ai`)
- Framework: React Native 0.86.3, Expo SDK 57 (~57.0.26)
- Camera: `react-native-vision-camera` ^4.7.3
- Pose Detection: `react-native-mediapipe-posedetection` ^0.2.0
- Navigation: `@react-navigation/native-stack` ^7.1.0
- Storage: `expo-sqlite` ~57.0.3, `@react-native-async-storage/async-storage` ^2.0.0
- Remote Sync: `firebase` ^12.19.0 (Firestore)

### Local / Remote Assessment Service (Python)
- Python Version: 3.14.8
- Key Libraries: TensorFlow 2.22.0rc0, Keras-nightly 3.16.0, scikit-learn 1.9.1, joblib 1.6.0, mediapipe 0.10.33, numpy 2.5.4, pandas 3.0.6, opencv-python 4.9.0.80
- Server Protocol: Python standard library `http.server` (zero additional dependencies required) or FastAPI/Flask
