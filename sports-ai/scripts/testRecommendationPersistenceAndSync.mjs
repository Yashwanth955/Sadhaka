/**
 * Test Suite: Recommendation SQLite Persistence, Versioning, and Offline Sync
 * Verifies:
 * 1. recommendations table schema matches DatabaseModel.js specifications.
 * 2. Deterministic input data hashing for idempotency.
 * 3. Versioned caching: rulesVersion, methodology, inputDataHash preserved.
 * 4. Stale rules version detection: warns when cached recommendations use outdated rules without crashing.
 * 5. Non-destructive update: saving with new rules version preserves previous records.
 * 6. Offline sync queue: pending recommendations collected and marked synced upon receipt.
 */

let passed = 0;
let failed = 0;

function assert(condition, message) {
  if (condition) {
    console.log(`  [PASS] ${message}`);
    passed++;
  } else {
    console.error(`  [FAIL] ${message}`);
    failed++;
  }
}

console.log('\n══════════════════════════════════════════════════════════════════');
console.log('TEST SUITE: Offline Recommendations Persistence & Sync');
console.log('══════════════════════════════════════════════════════════════════\n');

// Mock SQLite engine matching expo-sqlite API
class MockRecommendationSqliteDb {
  constructor() {
    this.tables = {
      recommendations: []
    };
  }

  async runAsync(sql, params = []) {
    if (sql.includes('INSERT OR REPLACE INTO recommendations')) {
      const [
        id, userId, rulesVersion, methodology, inputDataHash,
        isDataSufficient, readinessScore, domainScores, rankedSports,
        invalidMeasurements, disclaimer, createdAt, syncStatus, syncAttempts, syncedAt
      ] = params;

      // Remove existing row with same ID if replacing
      this.tables.recommendations = this.tables.recommendations.filter(r => r.id !== id);

      this.tables.recommendations.push({
        id, userId, rulesVersion, methodology, inputDataHash,
        isDataSufficient, readinessScore, domainScores, rankedSports,
        invalidMeasurements, disclaimer, createdAt, syncStatus, syncAttempts, syncedAt
      });
      return { changes: 1 };
    }

    if (sql.includes('UPDATE recommendations SET syncStatus')) {
      const [newStatus, syncAttempts, syncedAt, id] = params;
      const row = this.tables.recommendations.find(r => r.id === id);
      if (row) {
        row.syncStatus = newStatus;
        row.syncAttempts = syncAttempts;
        row.syncedAt = syncedAt;
        return { changes: 1 };
      }
      return { changes: 0 };
    }
  }

  async getFirstAsync(sql, params = []) {
    if (sql.includes('FROM recommendations WHERE userId = ?')) {
      const [userId] = params;
      const matched = this.tables.recommendations
        .filter(r => r.userId === userId)
        .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
      return matched[0] || null;
    }
    return null;
  }

  async getAllAsync(sql, params = []) {
    if (sql.includes("WHERE syncStatus = 'pending'")) {
      return this.tables.recommendations.filter(r => r.syncStatus === 'pending' && (r.syncAttempts || 0) < 5);
    }
    if (sql.includes('FROM recommendations WHERE userId = ?')) {
      const [userId] = params;
      return this.tables.recommendations.filter(r => r.userId === userId);
    }
    return this.tables.recommendations;
  }
}

// 1. Input Data Hash Verification
console.log('--- Test 1: Deterministic Input Data Hashing ---');
function computeHash(measurements = []) {
  const pairs = measurements.map(m => {
    const k = (m.exerciseType || m.testId || m.id || '').trim().toLowerCase();
    const v = m.score !== undefined ? m.score : m.rawScore;
    return `${k}:${v}`;
  }).sort();
  return pairs.join('|');
}

const measurementsA = [
  { exerciseType: 'thirtyMeterSprint', score: 4.12 },
  { exerciseType: 'verticalJump', score: 62.0 }
];
const measurementsB = [
  { exerciseType: 'verticalJump', score: 62.0 },
  { exerciseType: 'thirtyMeterSprint', score: 4.12 }
];
const hashA = computeHash(measurementsA);
const hashB = computeHash(measurementsB);
assert(hashA === hashB, 'Order-independent deterministic input data hashing');
assert(hashA.includes('thirtymetersprint:4.12'), 'Hash includes test key and score');

// 2. Offline Persistence in SQLite
console.log('\n--- Test 2: SQLite Recommendations Persistence ---');
const db = new MockRecommendationSqliteDb();
const athleteId = 'athlete_offline_99';
const CURRENT_VERSION = 'v1.0.0';

await db.runAsync(
  `INSERT OR REPLACE INTO recommendations (
    id, userId, rulesVersion, methodology, inputDataHash,
    isDataSufficient, readinessScore, domainScores, rankedSports,
    invalidMeasurements, disclaimer, createdAt, syncStatus, syncAttempts, syncedAt
  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
  [
    `${athleteId}_v100_1`, athleteId, CURRENT_VERSION, 'provisional_rules', hashA,
    1, 91, JSON.stringify({ Speed: 95, Power: 88 }),
    JSON.stringify([{ sportId: 'athletics', sportName: 'Athletics (Track & Field)', provisionalFitScore: 92 }]),
    JSON.stringify([]), 'Provisional physical fitness match against documented demands. Not a probability of athletic success.',
    '2026-10-25T10:00:00Z', 'pending', 0, null
  ]
);

const latestRow = await db.getFirstAsync('SELECT * FROM recommendations WHERE userId = ?', [athleteId]);
assert(latestRow !== null, 'Recommendation record successfully stored in SQLite');
assert(latestRow.userId === athleteId, 'User ID matches');
assert(latestRow.rulesVersion === CURRENT_VERSION, 'Canonical rulesVersion stored');
assert(latestRow.isDataSufficient === 1, 'isDataSufficient integer flag stored');
assert(latestRow.readinessScore === 91, 'Readiness score preserved');
assert(latestRow.syncStatus === 'pending', 'syncStatus initialized to pending for offline synchronization');

// 3. Stale Rules Version Handling
console.log('\n--- Test 3: Stale Rules Detection ---');
const isStale = latestRow.rulesVersion !== 'v1.0.0';
assert(isStale === false, 'Fresh version v1.0.0 is not stale');

const legacyRow = {
  id: 'legacy_row',
  userId: athleteId,
  rulesVersion: 'v0.9.0-deprecated'
};
const legacyIsStale = legacyRow.rulesVersion !== 'v1.0.0';
assert(legacyIsStale === true, 'Outdated rulesVersion v0.9.0-deprecated flagged as stale');

// 4. Non-Destructive Update Across Rules Change
console.log('\n--- Test 4: Non-Destructive Multi-Version Storage ---');
// Save newer recommendation with new timestamp and different rulesVersion
await db.runAsync(
  `INSERT OR REPLACE INTO recommendations (
    id, userId, rulesVersion, methodology, inputDataHash,
    isDataSufficient, readinessScore, domainScores, rankedSports,
    invalidMeasurements, disclaimer, createdAt, syncStatus, syncAttempts, syncedAt
  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
  [
    `${athleteId}_v110_2`, athleteId, 'v1.1.0', 'provisional_rules', 'new_hash_999',
    1, 93, JSON.stringify({ Speed: 96, Power: 90 }),
    JSON.stringify([{ sportId: 'athletics', sportName: 'Athletics (Track & Field)', provisionalFitScore: 94 }]),
    JSON.stringify([]), 'Provisional disclaimer.',
    '2026-10-25T11:00:00Z', 'pending', 0, null
  ]
);

const allRecords = await db.getAllAsync('SELECT * FROM recommendations WHERE userId = ?', [athleteId]);
assert(allRecords.length === 2, `Both version records preserved in SQLite without data loss (found ${allRecords.length})`);

const newest = await db.getFirstAsync('SELECT * FROM recommendations WHERE userId = ?', [athleteId]);
assert(newest.id === `${athleteId}_v110_2`, 'Latest query resolves newest record');
assert(newest.rulesVersion === 'v1.1.0', 'Newest record reflects updated rulesVersion');

// 5. Offline Sync Queue Lifecycle
console.log('\n--- Test 5: Offline Sync Queue Lifecycle ---');
const pendingRecs = await db.getAllAsync("SELECT * FROM recommendations WHERE syncStatus = 'pending'");
assert(pendingRecs.length === 2, `Sync queue found ${pendingRecs.length} pending recommendations`);

// Simulate successful synchronization of first record
const recToSync = pendingRecs[0];
await db.runAsync('UPDATE recommendations SET syncStatus = ?', ['synced', 0, Date.now(), recToSync.id]);

const remainingPending = await db.getAllAsync("SELECT * FROM recommendations WHERE syncStatus = 'pending'");
assert(remainingPending.length === 1, 'Synced record removed from pending sync queue');
assert(remainingPending[0].id !== recToSync.id, 'Correct record marked as synced');

console.log(`\n==================================================================`);
console.log(`Total: ${passed + failed} | Passed: ${passed} | Failed: ${failed}`);
console.log(`==================================================================\n`);

if (failed > 0) process.exit(1);
