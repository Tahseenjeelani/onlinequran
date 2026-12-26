// src/context/SessionContext.js
//
// Client-side session bootstrap (item 3).
//
// Firebase Auth already restores the persisted user (browserLocalPersistence)
// on every page load. This provider turns that restored user into the small
// amount of profile data the panels need (role + student profile), and it keeps
// a last-known copy in localStorage so that:
//   * a slow Firestore read, an offline network or a sleeping signaling server
//     never pushes the user back to the login screen,
//   * reopening the app lands straight in the teacher/student panel.
//
// It does not change the Firebase Auth login flow - the login pages keep calling
// signInWithEmailAndPassword exactly as before.

import React, { createContext, useContext, useEffect, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { doc, getDoc } from 'firebase/firestore';
import { auth, db } from '../firebase';

export const ROLE_STORAGE_KEY = 'quranAccountRole';
export const TEACHER_NAME_STORAGE_KEY = 'quranTeacherUsername';
export const STUDENT_STORAGE_KEY = 'currentStudent';
export const LAST_ROUTE_STORAGE_PREFIX = 'quranLastRoute:';

export const readStoredStudent = () => {
  try {
    const raw = localStorage.getItem(STUDENT_STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch (error) {
    return null;
  }
};

export const storeStudent = student => {
  try {
    if (student) localStorage.setItem(STUDENT_STORAGE_KEY, JSON.stringify(student));
    else localStorage.removeItem(STUDENT_STORAGE_KEY);
  } catch (error) {
    /* storage may be full or unavailable - the session still works */
  }
};

export const defaultRouteForRole = role => {
  if (role === 'teacher') return '/teacher-panel';
  if (role === 'student') return '/student-panel';
  return '/';
};

export const readLastRoute = role => {
  try {
    return localStorage.getItem(`${LAST_ROUTE_STORAGE_PREFIX}${role}`) || null;
  } catch (error) {
    return null;
  }
};

/** Where a persisted session should land: last panel visited, else its default. */
export const resolveRestoreRoute = role => readLastRoute(role) || defaultRouteForRole(role);

const SessionContext = createContext({
  status: 'loading', // 'loading' | 'authenticated' | 'unauthenticated'
  user: null,
  role: null,
  student: null,
});

export const useSession = () => useContext(SessionContext);

const cachedRole = () => {
  try {
    return localStorage.getItem(ROLE_STORAGE_KEY);
  } catch (error) {
    return null;
  }
};

export const SessionProvider = ({ children }) => {
  const [session, setSession] = useState(() => ({
    status: 'loading',
    user: null,
    role: cachedRole(),
    student: readStoredStudent(),
  }));

  useEffect(() => {
    let cancelled = false;

    const unsubscribe = onAuthStateChanged(auth, async user => {
      if (cancelled) return;

      if (!user) {
        try {
          localStorage.removeItem(ROLE_STORAGE_KEY);
          localStorage.removeItem(STUDENT_STORAGE_KEY);
        } catch (error) {
          /* ignore */
        }
        setSession({ status: 'unauthenticated', user: null, role: null, student: null });
        return;
      }

      // Optimistically keep the previous role/student so the UI never flickers
      // back to a login screen while Firestore is being queried.
      setSession(previous => ({ ...previous, status: 'authenticated', user }));

      try {
        const userRecord = await getDoc(doc(db, 'users', user.uid));
        const role = userRecord.exists() ? userRecord.get('role') || null : cachedRole();

        let student = null;
        if (role === 'student') {
          const studentId = (userRecord.exists() && userRecord.get('studentId')) || user.uid;
          const studentRecord = await getDoc(doc(db, 'students', studentId));
          student = studentRecord.exists()
            ? { id: studentRecord.id, ...studentRecord.data() }
            : readStoredStudent();
          storeStudent(student);
        }

        try {
          if (role) localStorage.setItem(ROLE_STORAGE_KEY, role);
          if (role === 'teacher') localStorage.setItem(TEACHER_NAME_STORAGE_KEY, user.email || '');
        } catch (error) {
          /* ignore */
        }

        if (!cancelled) setSession({ status: 'authenticated', user, role, student });
      } catch (error) {
        // Offline / rules error: stay signed in with the last known profile.
        console.warn('[AUTH] Using cached session profile:', error.message);
        if (!cancelled) {
          setSession({
            status: 'authenticated',
            user,
            role: cachedRole(),
            student: readStoredStudent(),
          });
        }
      }
    });

    return () => {
      cancelled = true;
      if (typeof unsubscribe === 'function') unsubscribe();
    };
  }, []);

  return <SessionContext.Provider value={session}>{children}</SessionContext.Provider>;
};
