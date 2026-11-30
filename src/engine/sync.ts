import { getAuth, signInAnonymously } from 'firebase/auth';
import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { getFirebase, isFirebaseConfigured } from '../firebase';

export type SyncRecord = (id: string, recordJson: string) => void;

/** Best effort. Callers pass tokenised JSON that has passed a strict leak scan. */
export const firestoreSync: SyncRecord = (id, recordJson) => {
  if (!isFirebaseConfigured()) return;
  void (async () => {
    const { app, db } = getFirebase();
    const auth = getAuth(app);
    await auth.authStateReady();
    const user = auth.currentUser ?? (await signInAnonymously(auth)).user;
    await setDoc(doc(db, 'users', user.uid, 'records', id), {
      ...(JSON.parse(recordJson) as Record<string, unknown>),
      savedAt: serverTimestamp(),
    });
  })().catch(() => undefined);
};
