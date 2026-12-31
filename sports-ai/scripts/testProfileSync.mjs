import assert from 'assert';
import fs from 'fs';

// Verify profileSync.js pure contract functions and source invariants without RN runtime deps.
const src = fs.readFileSync(new URL('../src/services/profileSync.js', import.meta.url), 'utf8');

// Extract pure functions dynamically by stripping RN/firebase imports
const pureBody = src
  .replace(/^import .*$/gm, '')
  .replace(/export async function (?:markProfileDirty|clearProfileDirty|syncUserProfile)[\s\S]*$/m, '');

const mod = await import(`data:text/javascript;base64,${Buffer.from(pureBody).toString('base64')}`);

const {
  SERVER_AUTHORITATIVE_FIELDS,
  EDITABLE_SYNC_FIELDS,
  buildFirestoreEditablePayload,
  buildBackendProfilePayload,
  mapServerProfileToLocal,
} = mod;

// 1. Protected fields never leak into client -> backend PATCH payload
for (const field of ['role', 'status', 'email', 'id', 'uid', 'isGovVerified', 'createdAt']) {
  assert.ok(SERVER_AUTHORITATIVE_FIELDS.includes(field), `Missing authoritative field: ${field}`);
}

const payload = buildBackendProfilePayload(
  {
    id: 'attacker-id',
    uid: 'attacker-uid',
    email: 'evil@example.com',
    role: 'admin',
    status: 'active',
    isGovVerified: true,
    fullName: '  Aarav Sharma  ',
    gender: 'male',
    age: '18',
    dob: '2008-01-02',
    phone: '+91-98100-00001',
    location: 'Delhi',
    primarySport: 'Athletics',
    sportsInterests: '100m, long jump',
    height: '175.5',
    weight: 68,
  },
  '2026-12-23T10:00:00.000Z'
);

assert.strictEqual(payload.full_name, 'Aarav Sharma');
assert.strictEqual(payload.age, 18);
assert.strictEqual(payload.height_cm, 175.5);
assert.strictEqual(payload.weight_kg, 68);
assert.strictEqual(payload.primary_sport, 'Athletics');
assert.strictEqual(payload.client_updated_at, '2026-12-23T10:00:00.000Z');
assert.strictEqual('role' in payload, false, 'role must NEVER be in PATCH payload');
assert.strictEqual('status' in payload, false, 'status must NEVER be in PATCH payload');
assert.strictEqual('email' in payload, false, 'email must NEVER be in PATCH payload');
assert.strictEqual('id' in payload, false, 'id must NEVER be in PATCH payload');
assert.strictEqual('isGovVerified' in payload, false, 'isGovVerified must NEVER be in PATCH payload');

// 2. Invalid out-of-range biometrics are filtered out
const badPayload = buildBackendProfilePayload({ age: 200, height: 10, weight: 999 });
assert.strictEqual('age' in badPayload, false, 'Invalid age excluded');
assert.strictEqual('height_cm' in badPayload, false, 'Invalid height excluded');
assert.strictEqual('weight_kg' in badPayload, false, 'Invalid weight excluded');

// 3. Server-to-local mapping preserves authoritative server fields
const mapped = mapServerProfileToLocal({
  id: 'u-123',
  email: 'a@sadhaka.demo',
  role: 'athlete',
  status: 'active',
  full_name: 'Aarav Sharma',
  height_cm: 176,
  weight_kg: 69,
  updated_at: '2026-12-23T10:05:00Z',
});
assert.strictEqual(mapped.id, 'u-123');
assert.strictEqual(mapped.role, 'athlete');
assert.strictEqual(mapped.height, 176);
assert.strictEqual(mapped.weight, 69);
assert.strictEqual(mapped.updatedAt, '2026-12-23T10:05:00Z');

// 4. Firestore editable mirror strips protected fields
const fsPayload = buildFirestoreEditablePayload({
  role: 'admin',
  status: 'suspended',
  email: 'evil@example.com',
  isGovVerified: true,
  fullName: 'Aarav',
  primarySport: 'Hockey',
  height: 175,
});
assert.strictEqual(fsPayload.fullName, 'Aarav');
assert.strictEqual(fsPayload.primarySport, 'Hockey');
assert.strictEqual(fsPayload.height, 175);
assert.strictEqual('role' in fsPayload, false);
assert.strictEqual('status' in fsPayload, false);
assert.strictEqual('email' in fsPayload, false);
assert.strictEqual('isGovVerified' in fsPayload, false);

// 5. Static invariants for concurrency lock, account-scoped dirty flags, Firestore retry, and guest guard
assert.ok(src.includes('let isProfileSyncing = false;'), 'Mutex lock missing');
assert.ok(src.includes('@sadhaka_profile_dirty:'), 'Account-scoped dirty key prefix missing');
assert.ok(src.includes('@sadhaka_firestore_profile_dirty:'), 'Account-scoped Firestore dirty key prefix missing');
assert.ok(src.includes("startsWith('guest:')"), 'Guest guard missing');
assert.ok(src.includes('account_switched'), 'Account-switch guard missing');
assert.ok(EDITABLE_SYNC_FIELDS.includes('fullName') && EDITABLE_SYNC_FIELDS.includes('primarySport'));

console.log('PASS: profileSync contract tests (5/5 groups passed)');
