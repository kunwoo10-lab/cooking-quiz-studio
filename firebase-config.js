/**
 * Cooking Quiz Studio — Firebase Configuration (Separate File for Safe Solo Fallback).
 *
 * Leave all fields empty to run 100% offline/standalone in Solo Mode + Question Studio
 * (with optional local demo preview inside the Classroom lobby).
 *
 * To enable real multi-device classroom cooperative rooms across tablets/PCs,
 * follow the beginner guide in `FIREBASE_SETUP.md` and paste your Spark project values below.
 */

export const FIREBASE_SDK_VERSION = '10.14.1';

export const FIREBASE_CONFIG = {
  apiKey: '',
  authDomain: '',
  databaseURL: '',
  projectId: '',
  storageBucket: '',
  messagingSenderId: '',
  appId: '',
};

function isRealValue(val) {
  if (typeof val !== 'string') return false;
  const trimmed = val.trim();
  if (!trimmed) return false;
  if (/^(YOUR_|REPLACE_|EXAMPLE_)/i.test(trimmed)) return false;
  return true;
}

/**
 * Returns true only when minimum required Firebase Realtime Database fields are configured.
 * When false, zero Firebase SDK scripts are downloaded or invoked.
 */
export function isFirebaseConfigured(config = FIREBASE_CONFIG) {
  if (!config || typeof config !== 'object') return false;
  if (!isRealValue(config.apiKey)) return false;
  if (!isRealValue(config.projectId)) return false;
  if (!isRealValue(config.databaseURL)) return false;
  if (!/^https:\/\/.+/i.test(config.databaseURL.trim())) return false;
  if (!isRealValue(config.appId)) return false;
  return true;
}
