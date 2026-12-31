import * as SQLite from 'expo-sqlite';
import { Platform } from 'react-native';
import testDefinitionsData from '../data/testDefinitionsData.json';
import sportsData from '../data/sportsData.json';

export const DB_NAME = 'sports_ai.db';

let dbInstance = null;

// In-Memory fallback store for Web environments
export const webStore = {
  testDefinitions: new Map(),
  sports: new Map(),
  sessions: [],
  users: new Map(),
  recommendations: new Map()
};

/**
 * Safely converts various timestamp formats (Date, Firestore Timestamp, ISO string, epoch number)
 * into a millisecond epoch number for accurate timestamp comparison.
 */
export const toMillis = (val) => {
  if (!val) return 0;
  if (typeof val === 'number') return val;
  if (typeof val.toMillis === 'function') return val.toMillis();
  if (typeof val.seconds === 'number') return val.seconds * 1000;
  if (typeof val === 'string') {
    const parsed = new Date(val).getTime();
    return isNaN(parsed) ? 0 : parsed;
  }
  if (val instanceof Date) return val.getTime();
  return 0;
};

/**
 * Initializes database connection and ensures tables exist.
 * On Native (iOS/Android): uses expo-sqlite native database with DB_NAME = 'sports_ai.db'.
 * On Web: uses in-memory Map store.
 */
export async function initDb() {
  if (Platform.OS === 'web') {
    if (webStore.testDefinitions.size === 0) {
      for (const [id, data] of Object.entries(testDefinitionsData)) {
        webStore.testDefinitions.set(id, { ...data, id, active: data.active !== false });
      }
      for (const [id, data] of Object.entries(sportsData)) {
        webStore.sports.set(id, { ...data, sportId: id, id });
      }
    }
    return null;
  }

  if (dbInstance) {
    return dbInstance;
  }

  try {
    const db = await SQLite.openDatabaseAsync(DB_NAME);
    dbInstance = db;
    await createTables(db);
    return dbInstance;
  } catch (error) {
    console.warn('[DatabaseModel] Native SQLite init error, falling back to in-memory store:', error);
    return null;
  }
}

export async function getDb() {
  return await initDb();
}

async function createTables(db) {
  const createTestDefinitionsTable = `
    CREATE TABLE IF NOT EXISTS testDefinitions (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      category TEXT NOT NULL,
      shortDescription TEXT,
      whyItMatters TEXT,
      instructions TEXT,
      fixedDuration INTEGER,
      detectionMethod TEXT,
      implementationStatus TEXT,
      statusNote TEXT,
      earlyTerminationRule TEXT,
      sourceReference TEXT,
      benchmarkExcellentMale REAL,
      benchmarkGoodMale REAL,
      benchmarkAverageMale REAL,
      benchmarkExcellentFemale REAL,
      benchmarkGoodFemale REAL,
      benchmarkAverageFemale REAL,
      benchmarkUnit TEXT,
      benchmarkDirection TEXT,
      active INTEGER DEFAULT 1,
      lastUpdated INTEGER DEFAULT 0
    );
  `;

  const createSportsTable = `
    CREATE TABLE IF NOT EXISTS sports (
      id TEXT PRIMARY KEY,
      sportName TEXT NOT NULL,
      hasSubEvents INTEGER DEFAULT 0,
      testIds TEXT,
      subEvents TEXT,
      lastUpdated INTEGER DEFAULT 0
    );
  `;

  const createSessionsTable = `
    CREATE TABLE IF NOT EXISTS sessions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      client_uuid TEXT UNIQUE,
      firebaseId TEXT,
      userId TEXT NOT NULL,
      exerciseType TEXT NOT NULL,
      repCount INTEGER DEFAULT 0,
      valid_reps INTEGER DEFAULT 0,
      invalid_reps INTEGER DEFAULT 0,
      score REAL DEFAULT 0,
      feedback TEXT,
      duration REAL DEFAULT 0,
      videoUri TEXT,
      videoUploadStatus TEXT DEFAULT 'none',
      videoUploadAttempts INTEGER DEFAULT 0,
      remoteVideoUri TEXT,
      client_metadata TEXT,
      telemetry_history TEXT,
      createdAt TEXT NOT NULL,
      syncStatus TEXT DEFAULT 'pending',
      syncAttempts INTEGER DEFAULT 0
    );
  `;

  const createUsersTable = `
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT,
      role TEXT DEFAULT 'athlete',
      gender TEXT DEFAULT 'male',
      age INTEGER DEFAULT NULL,
      dob TEXT,
      phone TEXT,
      location TEXT,
      state TEXT,
      bio TEXT,
      sportsInterests TEXT,
      primarySport TEXT DEFAULT 'Cricket',
      height REAL DEFAULT NULL,
      weight REAL DEFAULT NULL,
      readinessScore INTEGER DEFAULT 0,
      trainingStreak INTEGER DEFAULT 0,
      isGovVerified INTEGER DEFAULT 0,
      photoURL TEXT,
      lastUpdated INTEGER DEFAULT 0
    );
  `;

  const createRecommendationsTable = `
    CREATE TABLE IF NOT EXISTS recommendations (
      id TEXT PRIMARY KEY,
      userId TEXT NOT NULL,
      rulesVersion TEXT NOT NULL,
      methodology TEXT NOT NULL,
      inputDataHash TEXT,
      isDataSufficient INTEGER DEFAULT 0,
      readinessScore INTEGER,
      domainScores TEXT,
      rankedSports TEXT NOT NULL,
      invalidMeasurements TEXT,
      disclaimer TEXT,
      createdAt TEXT NOT NULL,
      syncStatus TEXT DEFAULT 'pending',
      syncAttempts INTEGER DEFAULT 0,
      syncedAt INTEGER
    );
  `;

  await db.execAsync(createTestDefinitionsTable);
  await db.execAsync(createSportsTable);
  await db.execAsync(createSessionsTable);
  await db.execAsync(createUsersTable);
  await db.execAsync(createRecommendationsTable);
  await migrateSessionsTable(db);
  await migrateUsersTable(db);
  await createIndexes(db);
}

async function migrateUsersTable(db) {
  try {
    const info = await db.getAllAsync(`PRAGMA table_info(users);`);
    const existing = new Set((info || []).map(c => c.name.toLowerCase()));
    const cols = [
      { name: 'role', def: "TEXT DEFAULT 'athlete'" },
      { name: 'dob', def: 'TEXT' },
      { name: 'phone', def: 'TEXT' },
      { name: 'location', def: 'TEXT' },
      { name: 'state', def: 'TEXT' },
      { name: 'bio', def: 'TEXT' },
      { name: 'sportsInterests', def: 'TEXT' },
      { name: 'isGovVerified', def: 'INTEGER DEFAULT 0' },
    ];
    for (const col of cols) {
      if (!existing.has(col.name.toLowerCase())) {
        try {
          await db.execAsync(`ALTER TABLE users ADD COLUMN ${col.name} ${col.def};`);
        } catch (e) {}
      }
    }
  } catch (err) {
    console.warn('[DatabaseModel] migrateUsersTable error:', err?.message || err);
  }
}

async function createIndexes(db) {
  const statements = [
    `CREATE UNIQUE INDEX IF NOT EXISTS idx_sessions_client_uuid ON sessions(client_uuid) WHERE client_uuid IS NOT NULL;`,
    `CREATE INDEX IF NOT EXISTS idx_sessions_user_sync ON sessions(userId, syncStatus);`,
    `CREATE INDEX IF NOT EXISTS idx_sessions_user_created ON sessions(userId, createdAt DESC);`,
    `CREATE INDEX IF NOT EXISTS idx_sessions_user_firebase ON sessions(userId, firebaseId);`,
    `CREATE INDEX IF NOT EXISTS idx_recommendations_user_created ON recommendations(userId, createdAt DESC);`,
    `CREATE UNIQUE INDEX IF NOT EXISTS idx_recommendations_dedup ON recommendations(userId, inputDataHash, rulesVersion) WHERE inputDataHash IS NOT NULL;`,
  ];
  for (const sql of statements) {
    try {
      await db.execAsync(sql);
    } catch (e) {
      // Ignore if pre-existing duplicate rows prevent unique index creation
    }
  }
}

/**
 * Backward-compatible migration for existing SQLite databases.
 * Dynamically queries PRAGMA table_info to ensure new telemetry, video, and client_uuid columns
 * exist without dropping or resetting previous assessment records.
 */
async function migrateSessionsTable(db) {
  try {
    const tableInfo = await db.getAllAsync(`PRAGMA table_info(sessions);`);
    const existingColumns = new Set((tableInfo || []).map(col => col.name.toLowerCase()));

    const missingColumns = [
      { name: 'client_uuid', def: 'TEXT' },
      { name: 'videoUri', def: 'TEXT' },
      { name: 'videoUploadStatus', def: "TEXT DEFAULT 'none'" },
      { name: 'videoUploadAttempts', def: 'INTEGER DEFAULT 0' },
      { name: 'remoteVideoUri', def: 'TEXT' },
      { name: 'client_metadata', def: 'TEXT' },
      { name: 'valid_reps', def: 'INTEGER DEFAULT 0' },
      { name: 'invalid_reps', def: 'INTEGER DEFAULT 0' },
      { name: 'telemetry_history', def: 'TEXT' },
    ];

    for (const col of missingColumns) {
      if (!existingColumns.has(col.name.toLowerCase())) {
        try {
          await db.execAsync(`ALTER TABLE sessions ADD COLUMN ${col.name} ${col.def};`);
          console.log(`[DatabaseModel] Successfully migrated sessions table: added ${col.name}`);
        } catch (colErr) {
          console.warn(`[DatabaseModel] Migration notice for column ${col.name}:`, colErr?.message || colErr);
        }
      }
    }

    // Backfill any legacy sessions that have null client_uuid
    try {
      await db.execAsync(`UPDATE sessions SET client_uuid = 'legacy-' || id WHERE client_uuid IS NULL;`);
    } catch (backfillErr) {
      // Ignore if column already uniquely indexed
    }
  } catch (err) {
    console.warn('[DatabaseModel] migrateSessionsTable error:', err?.message || err);
  }
}
