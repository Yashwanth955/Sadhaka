/**
 * Zero-dependency Jest-compatible ESM runner for src/services/broadJumpEngine.test.js
 * Avoids pulling conflicting Jest/Babel dependencies into Expo 57 / React 19.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const testFile = path.resolve('src/services/broadJumpEngine.test.js');
const testDir = path.dirname(testFile);

let beforeEachFn = null;
const tests = [];
let currentSuite = '';

globalThis.describe = (name, fn) => {
  currentSuite = name;
  fn();
};
globalThis.beforeEach = (fn) => {
  beforeEachFn = fn;
};
globalThis.test = (name, fn) => {
  tests.push({ suite: currentSuite, name, fn });
};
globalThis.it = globalThis.test;
globalThis.expect = (actual) => ({
  toBe: (expected) => assert.strictEqual(actual, expected),
  toEqual: (expected) => assert.deepStrictEqual(actual, expected),
  toBeDefined: () => assert.notStrictEqual(actual, undefined),
  toBeNull: () => assert.strictEqual(actual, null),
  toBeGreaterThan: (expected) => assert.ok(actual > expected, `Expected ${actual} > ${expected}`),
  toContain: (substr) => assert.ok(String(actual).includes(substr), `Expected "${actual}" to contain "${substr}"`),
  not: {
    toBeNull: () => assert.notStrictEqual(actual, null),
    toBe: (expected) => assert.notStrictEqual(actual, expected),
  },
});

// Rewrite relative import so dynamic eval resolves cleanly from scripts/
const src = fs.readFileSync(testFile, 'utf8').replace(
  "'./broadJumpEngine.js'",
  JSON.stringify(pathToFileURL(path.join(testDir, 'broadJumpEngine.js')).href)
);

const dataUrl = `data:text/javascript;base64,${Buffer.from(src, 'utf8').toString('base64')}`;
await import(dataUrl);

console.log('================================================================');
console.log('STANDING BROAD JUMP ENGINE — TEST SUITE (broadJumpEngine.test.js)');
console.log('================================================================');

let passed = 0;
let failed = 0;
for (const t of tests) {
  try {
    if (beforeEachFn) await beforeEachFn();
    await t.fn();
    console.log(`  [PASS] ${t.suite}: ${t.name}`);
    passed++;
  } catch (err) {
    console.error(`  [FAIL] ${t.suite}: ${t.name}`);
    console.error(`         ${err.message}`);
    failed++;
  }
}

console.log('================================================================');
console.log(`RESULTS: ${passed} / ${tests.length} tests PASSED (${failed} failures)`);
console.log('================================================================');
if (failed > 0) process.exit(1);
