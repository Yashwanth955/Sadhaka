/**
 * MVC Model: RecommendationModel
 * Manages SQLite persistence, versioned caching, and offline-first synchronization
 * for sports talent identification recommendations.
 */

import { Platform } from 'react-native';
import { initDb, webStore } from './DatabaseModel.js';
import { CURRENT_RULES_VERSION } from '../services/recommendationEngine.js';

/**
 * Computes deterministic input data hash for deduplication.
 */
export function computeInputDataHash(measurements = []) {
  if (!Array.isArray(measurements) || measurements.length === 0) {
    return 'empty_00000000';
  }
  const pairs = measurements.map(m => {
    const k = (m.exerciseType || m.testId || m.id || '').trim().toLowerCase();
    const v = m.score !== undefined ? m.score : m.rawScore;
    return `${k}:${v}`;
  }).sort();
  return pairs.join('|');
}

/**
 * Persists an explainable recommendation result to local SQLite or in-memory web store.
 * Explicitly preserves historical records across rules version updates (does not silently overwrite).
 */
export async function saveLocalRecommendation(recData = {}) {
  await initDb();

  const userId = recData.userId || 'anonymous';
  const rulesVersion = recData.rulesVersion || CURRENT_RULES_VERSION;
  const methodology = recData.methodology || 'provisional_rules';
  const inputDataHash = recData.inputDataHash || computeInputDataHash(recData.rawMeasurements || []);
  const id = recData.id || `${userId}_${rulesVersion}_${Date.now()}`;
  const isDataSufficient = Boolean(recData.isDataSufficient);
  const readinessScore = typeof recData.readinessScore === 'number' ? recData.readinessScore : null;
  const domainScoresJson = JSON.stringify(recData.domainScores || {});
  const rankedSportsJson = JSON.stringify(recData.rankedSports || []);
  const invalidMeasurementsJson = JSON.stringify(recData.invalidMeasurements || []);
  const disclaimer = recData.disclaimer || '';
  const createdAt = recData.createdAt || new Date().toISOString();
  const syncStatus = recData.syncStatus || 'pending';
  const syncAttempts = recData.syncAttempts || 0;
  const syncedAt = recData.syncedAt || null;

  if (Platform.OS === 'web') {
    // Deduplicate by (userId, inputDataHash, rulesVersion)
    for (const [existingId, existingRec] of webStore.recommendations.entries()) {
      if (
        existingRec.userId === userId &&
        existingRec.inputDataHash === inputDataHash &&
        existingRec.rulesVersion === rulesVersion
      ) {
        return existingRec;
      }
    }
    const record = {
      id,
      userId,
      rulesVersion,
      methodology,
      inputDataHash,
      isDataSufficient,
      readinessScore,
      domainScores: recData.domainScores || {},
      rankedSports: recData.rankedSports || [],
      invalidMeasurements: recData.invalidMeasurements || [],
      disclaimer,
      createdAt,
      syncStatus,
      syncAttempts,
      syncedAt
    };
    webStore.recommendations.set(id, record);
    return record;
  }

  const db = await initDb();
  if (!db) return null;

  // Deduplicate by (userId, inputDataHash, rulesVersion)
  const existing = await db.getFirstAsync(
    `SELECT id, userId, rulesVersion, inputDataHash, syncStatus FROM recommendations
     WHERE userId = ? AND inputDataHash = ? AND rulesVersion = ? LIMIT 1;`,
    [userId, inputDataHash, rulesVersion]
  );
  if (existing) {
    return existing;
  }

  // Insert distinct versioned record
  await db.runAsync(
    `INSERT OR REPLACE INTO recommendations (
      id, userId, rulesVersion, methodology, inputDataHash,
      isDataSufficient, readinessScore, domainScores, rankedSports,
      invalidMeasurements, disclaimer, createdAt, syncStatus, syncAttempts, syncedAt
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
    [
      id, userId, rulesVersion, methodology, inputDataHash,
      isDataSufficient ? 1 : 0, readinessScore, domainScoresJson, rankedSportsJson,
      invalidMeasurementsJson, disclaimer, createdAt, syncStatus, syncAttempts, syncedAt
    ]
  );

  return { id, userId, rulesVersion, inputDataHash, syncStatus };
}

/**
 * Retrieves the latest cached recommendation for an athlete.
 * Flags if the recommendation was evaluated against a stale rules version.
 */
export async function getLatestLocalRecommendation(userId) {
  await initDb();

  if (Platform.OS === 'web') {
    const userRecs = Array.from(webStore.recommendations.values())
      .filter(r => r.userId === userId)
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

    if (userRecs.length === 0) return null;
    const latest = userRecs[0];
    return {
      ...latest,
      isStaleRules: latest.rulesVersion !== CURRENT_RULES_VERSION
    };
  }

  const db = await initDb();
  if (!db) return null;

  const row = await db.getFirstAsync(
    `SELECT * FROM recommendations WHERE userId = ? ORDER BY createdAt DESC LIMIT 1;`,
    [userId]
  );

  if (!row) return null;

  let domainScores = {};
  let rankedSports = [];
  let invalidMeasurements = [];

  try { domainScores = JSON.parse(row.domainScores || '{}'); } catch (e) {}
  try { rankedSports = JSON.parse(row.rankedSports || '[]'); } catch (e) {}
  try { invalidMeasurements = JSON.parse(row.invalidMeasurements || '[]'); } catch (e) {}

  return {
    id: row.id,
    userId: row.userId,
    rulesVersion: row.rulesVersion,
    methodology: row.methodology,
    inputDataHash: row.inputDataHash,
    isDataSufficient: Boolean(row.isDataSufficient),
    readinessScore: row.readinessScore,
    domainScores,
    rankedSports,
    invalidMeasurements,
    disclaimer: row.disclaimer,
    createdAt: row.createdAt,
    syncStatus: row.syncStatus,
    syncAttempts: row.syncAttempts,
    syncedAt: row.syncedAt,
    isStaleRules: row.rulesVersion !== CURRENT_RULES_VERSION
  };
}

/**
 * Retrieves pending recommendations waiting to be pushed to the backend sync endpoint, strictly scoped to userId.
 */
export async function getPendingRecommendations(userId) {
  if (!userId) return [];
  await initDb();

  if (Platform.OS === 'web') {
    return Array.from(webStore.recommendations.values())
      .filter(r => r.syncStatus === 'pending' && (r.syncAttempts || 0) < 5 && r.userId === userId);
  }

  const db = await initDb();
  if (!db) return [];

  const rows = await db.getAllAsync(
    `SELECT * FROM recommendations WHERE syncStatus = 'pending' AND syncAttempts < 5 AND userId = ? ORDER BY createdAt ASC;`,
    [userId]
  );

  return rows.map(row => {
    let domainScores = {};
    let rankedSports = [];
    let invalidMeasurements = [];
    try { domainScores = JSON.parse(row.domainScores || '{}'); } catch (e) {}
    try { rankedSports = JSON.parse(row.rankedSports || '[]'); } catch (e) {}
    try { invalidMeasurements = JSON.parse(row.invalidMeasurements || '[]'); } catch (e) {}

    return {
      id: row.id,
      userId: row.userId,
      rulesVersion: row.rulesVersion,
      methodology: row.methodology,
      inputDataHash: row.inputDataHash,
      isDataSufficient: Boolean(row.isDataSufficient),
      readinessScore: row.readinessScore,
      domainScores,
      rankedSports,
      invalidMeasurements,
      disclaimer: row.disclaimer,
      createdAt: row.createdAt,
      syncStatus: row.syncStatus,
      syncAttempts: row.syncAttempts
    };
  });
}

/**
 * Updates synchronization status for an ingested recommendation record.
 */
export async function updateRecommendationSyncStatus(id, newStatus, syncAttempts = 0, syncedAt = Date.now()) {
  await initDb();

  if (Platform.OS === 'web') {
    const existing = webStore.recommendations.get(id);
    if (existing) {
      existing.syncStatus = newStatus;
      existing.syncAttempts = syncAttempts;
      existing.syncedAt = syncedAt;
      webStore.recommendations.set(id, existing);
    }
    return;
  }

  const db = await initDb();
  if (!db) return;

  await db.runAsync(
    `UPDATE recommendations SET syncStatus = ?, syncAttempts = ?, syncedAt = ? WHERE id = ?;`,
    [newStatus, syncAttempts, syncedAt, id]
  );
}

export default {
  computeInputDataHash,
  saveLocalRecommendation,
  getLatestLocalRecommendation,
  getPendingRecommendations,
  updateRecommendationSyncStatus
};
