/**
 * Firebase Auth Verification Script
 * Validates:
 * 1. .env credentials for Firebase
 * 2. Identity Toolkit API reachability and key validity
 * 3. Firebase Client SDK initialization
 * 4. Error handling and live server response
 */

import { initializeApp } from 'firebase/app';
import { 
  getAuth, 
  signInWithEmailAndPassword, 
  createUserWithEmailAndPassword,
  fetchSignInMethodsForEmail
} from 'firebase/auth';
import fs from 'fs';
import path from 'path';

console.log('================================================================');
console.log('SPORTS AI FIREBASE AUTH VERIFICATION');
console.log('================================================================');

// 1. Read .env file directly if process.env is empty
let envConfig = {};
try {
  const envPath = path.resolve(process.cwd(), '.env');
  if (fs.existsSync(envPath)) {
    const raw = fs.readFileSync(envPath, 'utf-8');
    raw.split('\n').forEach(line => {
      const trimmed = line.trim();
      if (trimmed && !trimmed.startsWith('#')) {
        const [k, ...v] = trimmed.split('=');
        if (k) envConfig[k.trim()] = v.join('=').trim();
      }
    });
  }
} catch (e) {
  console.warn('Could not read .env:', e.message);
}

const firebaseConfig = {
  apiKey: process.env.EXPO_PUBLIC_FIREBASE_API_KEY || envConfig.EXPO_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN || envConfig.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID || envConfig.EXPO_PUBLIC_FIREBASE_PROJECT_ID,
  storageBucket: process.env.EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET || envConfig.EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID || envConfig.EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.EXPO_PUBLIC_FIREBASE_APP_ID || envConfig.EXPO_PUBLIC_FIREBASE_APP_ID,
  measurementId: process.env.EXPO_PUBLIC_FIREBASE_MEASUREMENT_ID || envConfig.EXPO_PUBLIC_FIREBASE_MEASUREMENT_ID,
};

console.log('\n[1] Checking Config:');
console.log('  Project ID:      ', firebaseConfig.projectId);
console.log('  Auth Domain:     ', firebaseConfig.authDomain);
console.log('  API Key:         ', firebaseConfig.apiKey ? `${firebaseConfig.apiKey.substring(0, 8)}...` : 'MISSING');
console.log('  App ID:          ', firebaseConfig.appId ? `${firebaseConfig.appId.substring(0, 14)}...` : 'MISSING');

if (!firebaseConfig.apiKey || firebaseConfig.apiKey.includes('mock')) {
  console.error('  FAIL: API Key is missing or using mock values.');
  process.exit(1);
} else {
  console.log('  PASS: Firebase config parameters present.');
}

// 2. Direct Google Identity Toolkit REST API probe
console.log('\n[2] Testing Google Identity Toolkit REST API endpoint...');
try {
  const url = `https://identitytoolkit.googleapis.com/v1/accounts:createAuthUri?key=${firebaseConfig.apiKey}`;
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      identifier: 'probe_test_connectivity@sadhaka.com',
      continueUri: `https://${firebaseConfig.authDomain}`
    })
  });
  const data = await response.json();
  if (response.ok && data.sessionId) {
    console.log('  PASS: Google Identity Toolkit is reachable and returned session ID:', data.sessionId);
  } else if (data.error) {
    console.error('  FAIL: Google Identity Toolkit returned error:', data.error);
  }
} catch (err) {
  console.error('  FAIL: Network fetch error to Google Identity Toolkit:', err.message);
}

// 3. Test Firebase Client JS SDK
console.log('\n[3] Initializing Firebase Client SDK...');
const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
console.log('  PASS: Firebase App and Auth initialized successfully.');

// 4. Test live Auth probe using SDK
console.log('\n[4] Testing Authentication query via Firebase Client SDK...');
try {
  // Test sign in with an invalid test credential to see if Google responds
  await signInWithEmailAndPassword(auth, 'probe_test_nonexistent@sadhaka.com', 'DummyPass123!');
  console.log('  PASS: Authentication call completed.');
} catch (error) {
  // auth/invalid-credential or auth/user-not-found confirms communication with Firebase Auth server
  const liveServerCodes = [
    'auth/invalid-credential', 
    'auth/user-not-found', 
    'auth/wrong-password',
    'auth/invalid-email',
    'auth/invalid-login-credentials'
  ];
  if (liveServerCodes.includes(error.code)) {
    console.log(`  PASS: Firebase Auth server responded as expected (${error.code}).`);
    console.log(`        Server message: "${error.message}"`);
  } else {
    console.error(`  FAIL/WARNING: Unexpected error from Firebase Auth:`, error.code, error.message);
  }
}

// 5. Test test-account creation and cleanup (optional live test)
console.log('\n[5] Testing Sign-Up / Account Creation in Firebase Auth...');
const testEmail = `test_auth_probe_${Date.now()}@sadhaka-test.com`;
const testPassword = 'TestPassword123!';
try {
  const userCredential = await createUserWithEmailAndPassword(auth, testEmail, testPassword);
  console.log('  PASS: Successfully created test user in live Firebase Auth!');
  console.log('        User UID:', userCredential.user.uid);
  console.log('        Email:   ', userCredential.user.email);
  
  // Clean up by deleting the test user
  await userCredential.user.delete();
  console.log('  PASS: Successfully cleaned up (deleted) test user from live Firebase Auth.');
} catch (error) {
  if (error.code === 'auth/operation-not-allowed') {
    console.log('  NOTICE: Email/Password sign-up is not enabled in Firebase Console.');
    console.log('          (Go to Firebase Console -> Authentication -> Sign-in method -> Email/Password to enable it)');
  } else {
    console.log('  Notice/Response:', error.code, error.message);
  }
}

console.log('\n================================================================');
console.log('VERIFICATION COMPLETE');
console.log('================================================================\n');
