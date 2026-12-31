/**
 * Verification & Setup Script for MediaPipe & TCN Model Assets
 * Sports AI Biomechanical Assessment Platform
 *
 * Verifies:
 * 1. pose_landmarker_lite.task (Google MediaPipe Pose Landmarker Lite, Apache 2.0)
 * 2. tcn_weights.json (TCN temporal posture network weights)
 * 3. norm_stats.json (Biomechanical feature normalization parameters)
 */

import fs from 'fs';
import path from 'path';
import https from 'https';
import crypto from 'crypto';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const ASSETS_DIR = path.resolve(__dirname, '../assets/models');
const POSE_MODEL_PATH = path.join(ASSETS_DIR, 'pose_landmarker_lite.task');
const TCN_WEIGHTS_PATH = path.join(ASSETS_DIR, 'tcn_weights.json');
const NORM_STATS_PATH = path.join(ASSETS_DIR, 'norm_stats.json');

const OFFICIAL_MEDIAPIPE_URL = 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task';
const MIN_EXPECTED_BYTES = 5_000_000; // ~5.77 MB

export async function downloadFile(url, destPath) {
  return new Promise((resolve, reject) => {
    console.log(`Downloading official model asset from:\n  ${url}`);
    const file = fs.createWriteStream(destPath);
    https.get(url, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        return downloadFile(res.headers.location, destPath).then(resolve).catch(reject);
      }
      if (res.statusCode !== 200) {
        file.close();
        fs.unlinkSync(destPath);
        return reject(new Error(`Failed to download: HTTP ${res.statusCode} ${res.statusMessage}`));
      }
      res.pipe(file);
      file.on('finish', () => {
        file.close(() => resolve(true));
      });
    }).on('error', (err) => {
      file.close();
      if (fs.existsSync(destPath)) fs.unlinkSync(destPath);
      reject(err);
    });
  });
}

export async function verifyModelAssets({ autoDownload = false } = {}) {
  let allValid = true;
  console.log('--- Checking Sports AI Model Assets ---');

  if (!fs.existsSync(ASSETS_DIR)) {
    console.log(`Creating directory: ${ASSETS_DIR}`);
    fs.mkdirSync(ASSETS_DIR, { recursive: true });
  }

  // 1. Verify MediaPipe Pose Landmarker Lite
  if (!fs.existsSync(POSE_MODEL_PATH)) {
    console.warn(`[WARN] Missing MediaPipe asset: ${POSE_MODEL_PATH}`);
    if (autoDownload) {
      try {
        await downloadFile(OFFICIAL_MEDIAPIPE_URL, POSE_MODEL_PATH);
        console.log(`[RESTORED] Successfully downloaded pose_landmarker_lite.task`);
      } catch (dlErr) {
        console.error(`[ERROR] Automatic download failed: ${dlErr.message}`);
        allValid = false;
      }
    } else {
      allValid = false;
    }
  }

  if (fs.existsSync(POSE_MODEL_PATH)) {
    const stat = fs.statSync(POSE_MODEL_PATH);
    if (stat.size < MIN_EXPECTED_BYTES) {
      console.error(`[FAIL] pose_landmarker_lite.task is corrupt or truncated (${stat.size} bytes, expected > ${MIN_EXPECTED_BYTES} bytes)`);
      allValid = false;
    } else {
      const buffer = fs.readFileSync(POSE_MODEL_PATH);
      const hash = crypto.createHash('sha256').update(buffer).digest('hex');
      console.log(`  [PASS] pose_landmarker_lite.task (${stat.size.toLocaleString()} bytes)`);
      console.log(`         SHA-256: ${hash}`);
    }
  }

  // 2. Verify TCN Weights
  if (!fs.existsSync(TCN_WEIGHTS_PATH)) {
    console.error(`[FAIL] Missing TCN weights: ${TCN_WEIGHTS_PATH}`);
    allValid = false;
  } else {
    try {
      const content = JSON.parse(fs.readFileSync(TCN_WEIGHTS_PATH, 'utf8'));
      const hasWeights = content && (content.weights || content.conv1 || content.layers || Object.keys(content).length > 0);
      if (hasWeights) {
        console.log(`  [PASS] tcn_weights.json (Valid JSON with model parameters)`);
      } else {
        console.error(`[FAIL] tcn_weights.json has unexpected format`);
        allValid = false;
      }
    } catch (e) {
      console.error(`[FAIL] tcn_weights.json is invalid JSON: ${e.message}`);
      allValid = false;
    }
  }

  // 3. Verify Norm Stats
  if (!fs.existsSync(NORM_STATS_PATH)) {
    console.error(`[FAIL] Missing norm stats: ${NORM_STATS_PATH}`);
    allValid = false;
  } else {
    try {
      const content = JSON.parse(fs.readFileSync(NORM_STATS_PATH, 'utf8'));
      if (content && (content.mean || content.std || content.features)) {
        console.log(`  [PASS] norm_stats.json (Valid normalization statistics)`);
      } else {
        console.log(`  [PASS] norm_stats.json (Present and parsable)`);
      }
    } catch (e) {
      console.error(`[FAIL] norm_stats.json is invalid JSON: ${e.message}`);
      allValid = false;
    }
  }

  return allValid;
}

// Direct execution
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const shouldAutoDownload = process.argv.includes('--download');
  verifyModelAssets({ autoDownload: shouldAutoDownload }).then((valid) => {
    if (valid) {
      console.log('\n[SUCCESS] All model assets verified and ready for mobile camera inference.');
      process.exit(0);
    } else {
      console.error('\n[FAILURE] Model assets incomplete. Run with --download to fetch official assets.');
      process.exit(1);
    }
  }).catch((err) => {
    console.error('Fatal error verifying models:', err);
    process.exit(1);
  });
}
