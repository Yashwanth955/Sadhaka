/**
 * Isolated Automated Integration Test: Offline Storage, Reconnection Sync,
 * Duplicate Prevention, Account Switching & Multi-Device History Retrieval (>100 rows).
 * Runs against an ephemeral uvicorn backend (passed via TEST_BACKEND_URL env var).
 */
import assert from 'node:assert/strict';
import crypto from 'node:crypto';

const BASE = process.env.TEST_BACKEND_URL || 'http://127.0.0.1:8001/api/v1';

// In-memory mock mirroring mobile SQLite schema + user-scoped upsert semantics
class LocalDbSim {
  constructor() { this.rows = []; this.nextId = 1; }
  insertOffline(userId, clientUuid, testId, score, syncStatus = 'pending') {
    if (this.rows.some(r => r.client_uuid === clientUuid)) return null;
    const row = { id: this.nextId++, client_uuid: clientUuid, firebaseId: null, userId, testId, score, syncStatus, syncAttempts: 0 };
    this.rows.push(row);
    return row;
  }
  getPendingFor(userId) {
    return this.rows.filter(r => r.userId === userId && r.syncStatus === 'pending');
  }
  markSynced(localId, remoteId) {
    const r = this.rows.find(x => x.id === localId);
    if (r) { r.firebaseId = remoteId; r.syncStatus = 'synced'; }
  }
  // Mirrors patched pullRemoteSessions() user-scoped upsert preserving pending rows
  upsertRemote(userId, remoteRows) {
    let inserted = 0;
    let preservedPending = 0;
    for (const rem of remoteRows) {
      const clientKey = rem.client_session_id ? String(rem.client_session_id) : null;
      const existing = this.rows.find(
        r => r.userId === userId && (r.firebaseId === rem.id || (clientKey && r.client_uuid === clientKey))
      );
      if (!existing) {
        this.rows.push({
          id: this.nextId++,
          client_uuid: clientKey || `remote_${rem.id}`,
          firebaseId: rem.id,
          userId,
          testId: rem.test_id,
          score: rem.raw_score,
          syncStatus: 'synced',
          syncAttempts: 0,
        });
        inserted++;
      } else if (existing.syncStatus === 'pending') {
        preservedPending++;
      } else {
        existing.firebaseId = existing.firebaseId || rem.id;
      }
    }
    return { inserted, preservedPending };
  }
}

async function run() {
  const userA = `sync_ath_a_${crypto.randomBytes(3).toString('hex')}`;
  const userB = `sync_ath_b_${crypto.randomBytes(3).toString('hex')}`;
  const hdrA = { 'Content-Type': 'application/json', 'X-Dev-User-Id': userA };
  const hdrB = { 'Content-Type': 'application/json', 'X-Dev-User-Id': userB };

  let passed = 0;
  const check = async (name, fn) => {
    await fn();
    console.log(`  [PASS] ${name}`);
    passed++;
  };

  console.log('================================================================');
  console.log('OFFLINE SYNC & MULTI-DEVICE HISTORY INTEGRATION SUITE');
  console.log('================================================================');

  const deviceA = new LocalDbSim();
  const deviceB = new LocalDbSim();
  const sharedUuid = `uuid_${crypto.randomUUID()}`;

  await check('1. Offline assessment persists locally with pending status & stable UUID', async () => {
    const r = deviceA.insertOffline(userA, sharedUuid, 'pushups', 32);
    assert.ok(r);
    assert.equal(r.syncStatus, 'pending');
    assert.equal(deviceA.getPendingFor(userA).length, 1);
  });

  await check('2. Account switching: User B sees zero pending records belonging to User A', async () => {
    assert.equal(deviceA.getPendingFor(userB).length, 0);
  });

  let remoteId = null;
  await check('3. Reconnection sync uploads User A record and backend confirms 201', async () => {
    const p = deviceA.getPendingFor(userA)[0];
    const res = await fetch(`${BASE}/assessments/sessions`, {
      method: 'POST',
      headers: hdrA,
      body: JSON.stringify({ testId: p.testId, score: p.score, clientSessionId: p.client_uuid, duration: 60 }),
    });
    assert.equal(res.status, 201);
    const body = await res.json();
    remoteId = body.id;
    deviceA.markSynced(p.id, remoteId);
    assert.equal(deviceA.getPendingFor(userA).length, 0);
  });

  await check('4. Duplicate retry with identical client_uuid returns 200 idempotently', async () => {
    const res = await fetch(`${BASE}/assessments/sessions`, {
      method: 'POST',
      headers: hdrA,
      body: JSON.stringify({ testId: 'pushups', score: 32, clientSessionId: sharedUuid, duration: 60 }),
    });
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.id, remoteId);
    assert.equal(body.is_duplicate, true);
  });

  await check('5. Multi-device >100 session pagination (105 remote sessions uploaded)', async () => {
    for (let i = 0; i < 104; i++) {
      const res = await fetch(`${BASE}/assessments/sessions`, {
        method: 'POST',
        headers: hdrA,
        body: JSON.stringify({ testId: 'squats', score: 15 + (i % 10), clientSessionId: `pg_${userA}_${i}`, duration: 30 }),
      });
      assert.equal(res.status, 201);
    }
    const pulled = [];
    let offset = 0;
    while (offset < 2000) {
      const r = await fetch(`${BASE}/assessments/sessions?limit=100&offset=${offset}`, { headers: hdrA });
      assert.equal(r.status, 200);
      const batch = await r.json();
      if (!batch.length) break;
      pulled.push(...batch);
      if (batch.length < 100) break;
      offset += batch.length;
    }
    assert.equal(pulled.length, 105);
    const res1 = deviceB.upsertRemote(userA, pulled);
    assert.equal(res1.inserted, 105);
    // Repeated pull creates ZERO duplicates
    const res2 = deviceB.upsertRemote(userA, pulled);
    assert.equal(res2.inserted, 0);
  });

  await check('6. Unsynchronized local pending record preserved across remote history pull', async () => {
    const localOnly = deviceB.insertOffline(userA, `local_unsynced_${crypto.randomUUID()}`, 'plank', 90);
    const r = await fetch(`${BASE}/assessments/sessions?limit=100&offset=0`, { headers: hdrA });
    const batch = await r.json();
    deviceB.upsertRemote(userA, batch);
    assert.equal(deviceB.getPendingFor(userA).length, 1);
    assert.equal(deviceB.getPendingFor(userA)[0].id, localOnly.id);
  });

  await check('7. Cross-account isolation: User B cannot view User A history', async () => {
    const r = await fetch(`${BASE}/assessments/sessions?limit=100&offset=0`, { headers: hdrB });
    assert.equal(r.status, 200);
    const list = await r.json();
    assert.equal(list.length, 0);
    const direct = await fetch(`${BASE}/assessments/sessions/${remoteId}`, { headers: hdrB });
    assert.equal(direct.status, 403);
  });

  console.log('================================================================');
  console.log(`MULTI-DEVICE SYNC RESULTS: ${passed} / ${passed} PASSED (0 failures)`);
  console.log('================================================================');
}

run().catch((err) => {
  console.error('SYNC INTEGRATION FAILED:', err);
  process.exit(1);
});
