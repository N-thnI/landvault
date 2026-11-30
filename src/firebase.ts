import { initializeApp, type FirebaseApp } from 'firebase/app';
import { initializeAppCheck, ReCaptchaV3Provider } from 'firebase/app-check';
import { getAI, GoogleAIBackend, type AI } from 'firebase/ai';
import {
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  type Firestore,
} from 'firebase/firestore';

const env = import.meta.env;

export const CLOUD_MODEL: string = env.VITE_CLOUD_MODEL || 'gemini-3.5-flash-lite';

export interface FirebaseServices {
  app: FirebaseApp;
  ai: AI;
  db: Firestore;
}

let services: FirebaseServices | undefined;

/** False when .env.local is missing; the engine then runs local-only. */
export function isFirebaseConfigured(): boolean {
  return Boolean(env.VITE_FIREBASE_API_KEY && env.VITE_FIREBASE_PROJECT_ID && env.VITE_FIREBASE_APP_ID);
}

/** Lazy, so the app still loads with no config. App Check starts before any AI or Firestore use. */
export function getFirebase(): FirebaseServices {
  if (services) return services;
  if (!isFirebaseConfigured()) throw new Error('Firebase is not configured. Copy .env.example to .env.local.');

  const app = initializeApp({
    apiKey: env.VITE_FIREBASE_API_KEY,
    authDomain: env.VITE_FIREBASE_AUTH_DOMAIN,
    projectId: env.VITE_FIREBASE_PROJECT_ID,
    storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET,
    messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID,
    appId: env.VITE_FIREBASE_APP_ID,
  });

  if (env.VITE_RECAPTCHA_SITE_KEY) {
    if (env.DEV) {
      // Prints a debug token in the console to register under App Check > Manage debug tokens.
      (self as { FIREBASE_APPCHECK_DEBUG_TOKEN?: boolean }).FIREBASE_APPCHECK_DEBUG_TOKEN = true;
    }
    initializeAppCheck(app, {
      provider: new ReCaptchaV3Provider(env.VITE_RECAPTCHA_SITE_KEY),
      isTokenAutoRefreshEnabled: true,
    });
  }

  const db = initializeFirestore(app, {
    localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
  });
  services = { app, db, ai: getAI(app, { backend: new GoogleAIBackend() }) };
  return services;
}
