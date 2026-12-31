import {
  createUserWithEmailAndPassword,
  GoogleAuthProvider,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  doc,
  onSnapshot,
  serverTimestamp,
  setDoc,
  writeBatch,
} from 'firebase/firestore';
import type { AppData } from '../domain/types';
import { CLIENT_ID, getFirebaseAuth, getFirestoreDb, isFirebaseConfigured } from './firebase';
import {
  appDataToCollections,
  COLLECTION_NAMES,
  normalizeAppData,
  stripUndefined,
  type CollectionName,
  type RawDisk,
} from './storage';

export interface CloudUser {
  uid: string;
  email: string | null;
  displayName: string | null;
}

export interface CloudSnapshotPayload {
  data: AppData;
  isEmpty: boolean;
  fromCache: boolean;
  hasPendingWrites: boolean;
}

function toCloudUser(user: User | null): CloudUser | null {
  if (!user) return null;
  return {
    uid: user.uid,
    email: user.email,
    displayName: user.displayName,
  };
}

export function translateAuthError(error: unknown): string {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code: unknown }).code)
      : '';

  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Adresse e-mail ou mot de passe incorrect.';
    case 'auth/invalid-email':
      return 'L’adresse e-mail semble invalide.';
    case 'auth/email-already-in-use':
      return 'Un compte existe déjà avec cette adresse e-mail.';
    case 'auth/weak-password':
      return 'Le mot de passe doit contenir au moins 6 caractères.';
    case 'auth/too-many-requests':
      return 'Trop de tentatives. Réessaie dans quelques minutes.';
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return 'Connexion Google annulée.';
    case 'auth/popup-blocked':
      return 'La fenêtre de connexion Google a été bloquée. Utilise l’e-mail et le mot de passe.';
    case 'auth/unauthorized-domain':
      return 'Ce domaine n’est pas encore autorisé dans Firebase Auth.';
    case 'auth/network-request-failed':
      return 'Impossible de joindre Firebase. Vérifie ta connexion.';
    case 'auth/user-disabled':
      return 'Ce compte a été désactivé.';
    case 'auth/operation-not-allowed':
      return 'Cette méthode de connexion n’est pas encore activée dans Firebase.';
    default:
      if (error instanceof Error && error.message) {
        return error.message;
      }
      return 'Impossible de te connecter pour le moment.';
  }
}

export function subscribeAuth(cb: (user: CloudUser | null) => void): () => void {
  if (!isFirebaseConfigured) {
    cb(null);
    return () => {};
  }
  const auth = getFirebaseAuth();
  return onAuthStateChanged(auth, (user) => cb(toCloudUser(user)));
}

export async function signInWithEmail(email: string, password: string): Promise<CloudUser> {
  const cred = await signInWithEmailAndPassword(getFirebaseAuth(), email.trim(), password);
  return toCloudUser(cred.user)!;
}

export async function signUpWithEmail(email: string, password: string): Promise<CloudUser> {
  const cred = await createUserWithEmailAndPassword(getFirebaseAuth(), email.trim(), password);
  return toCloudUser(cred.user)!;
}

export async function signInWithGoogle(): Promise<CloudUser> {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  const cred = await signInWithPopup(getFirebaseAuth(), provider);
  return toCloudUser(cred.user)!;
}

export async function sendPasswordReset(email: string): Promise<void> {
  await sendPasswordResetEmail(getFirebaseAuth(), email.trim());
}

export async function signOutCloud(): Promise<void> {
  if (!isFirebaseConfigured) return;
  await signOut(getFirebaseAuth());
}

function collectionDocRef(uid: string, name: CollectionName) {
  return doc(getFirestoreDb(), 'users', uid, 'collections', name);
}

function isKnownCollection(name: string): name is CollectionName {
  return (COLLECTION_NAMES as readonly string[]).includes(name);
}

export function subscribeCloudData(
  uid: string,
  today: string,
  onData: (payload: CloudSnapshotPayload) => void,
  onError: (err: Error) => void,
): () => void {
  const colRef = collection(getFirestoreDb(), 'users', uid, 'collections');
  return onSnapshot(
    colRef,
    { includeMetadataChanges: true },
    (snapshot) => {
      const raw: RawDisk = {};
      snapshot.forEach((docSnap) => {
        if (!isKnownCollection(docSnap.id)) return;
        const body = docSnap.data() as { schemaVersion?: number; value?: unknown } | undefined;
        if (body && 'value' in body) {
          raw[docSnap.id] = body.value;
        }
      });
      const normalized = normalizeAppData(raw, today);
      onData({
        data: normalized.data,
        isEmpty: normalized.isEmpty,
        fromCache: snapshot.metadata.fromCache,
        hasPendingWrites: snapshot.metadata.hasPendingWrites,
      });
    },
    (err) => {
      onError(err instanceof Error ? err : new Error(String(err)));
    },
  );
}

export async function saveCloudCollection(
  uid: string,
  name: CollectionName,
  value: unknown,
): Promise<void> {
  await setDoc(collectionDocRef(uid, name), {
    schemaVersion: 2,
    value: stripUndefined(value),
    updatedAt: serverTimestamp(),
    updatedBy: CLIENT_ID,
  });
}

export async function saveAllCloudCollections(uid: string, data: AppData): Promise<void> {
  const db = getFirestoreDb();
  const batch = writeBatch(db);
  const map = appDataToCollections(data);
  for (const name of COLLECTION_NAMES) {
    batch.set(collectionDocRef(uid, name), {
      schemaVersion: 2,
      value: stripUndefined(map[name]),
      updatedAt: serverTimestamp(),
      updatedBy: CLIENT_ID,
    });
  }
  await batch.commit();
}
