/**
 * API Configuration for FastAPI Backend Service.
 * Safely resolves base URL across React Native (iOS/Android/Web) and CLI test runners.
 */

let Platform = { OS: 'web' };
try {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  Platform = require('react-native').Platform;
} catch {
  Platform = { OS: process.env.REACT_NATIVE_PLATFORM || 'web' };
}

/**
 * Resolves the backend base URL for a given platform and optional env override.
 */
export function resolveBackendBaseUrl(platform = Platform?.OS, envUrl = process.env.EXPO_PUBLIC_BACKEND_API_URL) {
  if (envUrl && typeof envUrl === 'string' && envUrl.trim().length > 0) {
    return envUrl.trim().replace(/\/+$/, '');
  }

  // Android emulator loopback to host development machine
  if (platform === 'android') {
    return 'http://10.0.2.2:8000/api/v1';
  }

  // iOS simulator, desktop web, and default local dev
  return 'http://localhost:8000/api/v1';
}

/**
 * Returns the active FastAPI backend base URL.
 */
export function getBackendBaseUrl() {
  return resolveBackendBaseUrl(Platform?.OS, process.env.EXPO_PUBLIC_BACKEND_API_URL);
}
