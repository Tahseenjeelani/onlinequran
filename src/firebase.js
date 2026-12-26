// src/firebase.js
import { initializeApp } from 'firebase/app';
import { getFirestore } from 'firebase/firestore';
import { getStorage } from 'firebase/storage';
import { getAnalytics } from "firebase/analytics";
import { getAuth, setPersistence, browserLocalPersistence } from 'firebase/auth';

const firebaseConfig = {
  apiKey: "AIzaSyDxzYDYSksX-zIzDE8eS34gG-Reugx71LU",
  authDomain: "quranpwa.firebaseapp.com",
  projectId: "quranpwa",
  storageBucket: "quranpwa.firebasestorage.app",
  messagingSenderId: "385785159434",
  appId: "1:385785159434:web:9ea70ad6568f5d5e96e4f3",
  measurementId: "G-36CEN2ZX7K"
};

const app = initializeApp(firebaseConfig);
const db = getFirestore(app);
const storage = getStorage(app);
const analytics = getAnalytics(app);
const auth = getAuth(app);

// Session persistence (item 3): keep the signed-in user across page reloads,
// browser restarts and signaling-server cold starts. `browserLocalPersistence`
// is the web default, but it is set explicitly so the behaviour never depends
// on a browser/SDK default. The session is only dropped on an explicit signOut.
export const authPersistenceReady = setPersistence(auth, browserLocalPersistence).catch(error => {
  console.error('[AUTH] Unable to enable persistent login:', error);
  return null;
});

export { app, auth, db, storage };
