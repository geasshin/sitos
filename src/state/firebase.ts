import { initializeApp, type FirebaseApp } from 'firebase/app';
import {
  browserLocalPersistence,
  getAuth,
  setPersistence,
  type Auth,
} from 'firebase/auth';
import {
  getFirestore,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  type Firestore,
} from 'firebase/firestore';

export interface FirebaseWebConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  storageBucket?: string;
  messagingSenderId?: string;
  appId: string;
}

const RUNTIME_CONFIG_KEY = 'sitos.firebaseConfig';

function isValidConfig(cfg: Partial<FirebaseWebConfig> | null | undefined): cfg is FirebaseWebConfig {
  return Boolean(
    cfg &&
      typeof cfg.apiKey === 'string' &&
      cfg.apiKey.trim() &&
      typeof cfg.authDomain === 'string' &&
      cfg.authDomain.trim() &&
      typeof cfg.projectId === 'string' &&
      cfg.projectId.trim() &&
      typeof cfg.appId === 'string' &&
      cfg.appId.trim(),
  );
}

/**
 * Parse une configuration Firebase Web collée par l'utilisateur :
 * accepte aussi bien du JSON strict que le snippet JS `const firebaseConfig = { apiKey: "...", ... };`
 * copié depuis la Console Firebase.
 */
export function parseFirebaseConfigInput(raw: string): FirebaseWebConfig | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const tryParseJson = (text: string): Partial<FirebaseWebConfig> | null => {
    try {
      const parsed = JSON.parse(text) as unknown;
      return parsed && typeof parsed === 'object' ? (parsed as Partial<FirebaseWebConfig>) : null;
    } catch {
      return null;
    }
  };

  let candidate = tryParseJson(trimmed);
  if (!candidate) {
    // Extrait le bloc {...} si un snippet JS a été collé
    const start = trimmed.indexOf('{');
    const end = trimmed.lastIndexOf('}');
    if (start !== -1 && end > start) {
      const block = trimmed.slice(start, end + 1);
      candidate = tryParseJson(block);
      if (!candidate) {
        // Cite les clés JS non quotées (`apiKey:` -> `"apiKey":`) et retire les virgules finales
        const normalized = block
          .replace(/\/\/[^\n]*/g, '')
          .replace(/\/\*[\s\S]*?\*\//g, '')
          .replace(/([{,]\s*)([a-zA-Z0-9_]+)\s*:/g, '$1"$2":')
          .replace(/'([^']*)'/g, '"$1"')
          .replace(/,\s*([}\]])/g, '$1');
        candidate = tryParseJson(normalized);
      }
    }
  }

  if (!isValidConfig(candidate)) return null;
  return {
    apiKey: candidate.apiKey.trim(),
    authDomain: candidate.authDomain.trim(),
    projectId: candidate.projectId.trim(),
    storageBucket: typeof candidate.storageBucket === 'string' ? candidate.storageBucket.trim() : '',
    messagingSenderId:
      typeof candidate.messagingSenderId === 'string' ? candidate.messagingSenderId.trim() : '',
    appId: candidate.appId.trim(),
  };
}

function readEnvConfig(): FirebaseWebConfig | null {
  const envCfg: Partial<FirebaseWebConfig> = {
    apiKey: import.meta.env.VITE_FIREBASE_API_KEY?.trim() ?? '',
    authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN?.trim() ?? '',
    projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID?.trim() ?? '',
    storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET?.trim() ?? '',
    messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID?.trim() ?? '',
    appId: import.meta.env.VITE_FIREBASE_APP_ID?.trim() ?? '',
  };
  return isValidConfig(envCfg) ? envCfg : null;
}

function readRuntimeConfig(): FirebaseWebConfig | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(RUNTIME_CONFIG_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<FirebaseWebConfig>;
    return isValidConfig(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export function saveRuntimeFirebaseConfig(config: FirebaseWebConfig): void {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(RUNTIME_CONFIG_KEY, JSON.stringify(config));
  window.location.reload();
}

export function clearRuntimeFirebaseConfig(): void {
  if (typeof window === 'undefined') return;
  window.localStorage.removeItem(RUNTIME_CONFIG_KEY);
  window.location.reload();
}

const envConfig = readEnvConfig();
const runtimeConfig = envConfig ? null : readRuntimeConfig();
const firebaseConfig = envConfig ?? runtimeConfig;

export const isFirebaseConfigured = Boolean(firebaseConfig);
export const isRuntimeFirebaseConfig = Boolean(!envConfig && runtimeConfig);

function makeClientId(): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID().slice(0, 12);
    }
  } catch {
    // Fallback ci-dessous
  }
  return `c-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`.slice(0, 12);
}

export const CLIENT_ID = makeClientId();

let appInstance: FirebaseApp | null = null;
let authInstance: Auth | null = null;
let dbInstance: Firestore | null = null;

function ensureApp(): FirebaseApp {
  if (!firebaseConfig) {
    throw new Error('Firebase n’est pas configuré dans cet environnement.');
  }
  if (!appInstance) {
    appInstance = initializeApp(firebaseConfig);
  }
  return appInstance;
}

export function getFirebaseAuth(): Auth {
  if (!authInstance) {
    const auth = getAuth(ensureApp());
    void setPersistence(auth, browserLocalPersistence).catch(() => {
      // Certaines webviews/modes privés limitent le stockage persistant
    });
    authInstance = auth;
  }
  return authInstance;
}

export function getFirestoreDb(): Firestore {
  if (!dbInstance) {
    const app = ensureApp();
    try {
      dbInstance = initializeFirestore(app, {
        localCache: persistentLocalCache({
          tabManager: persistentMultipleTabManager(),
        }),
      });
    } catch {
      try {
        dbInstance = initializeFirestore(app, {
          localCache: persistentLocalCache(),
        });
      } catch {
        dbInstance = getFirestore(app);
      }
    }
  }
  return dbInstance;
}

export const firebaseProjectId = firebaseConfig?.projectId ?? '';
