// src/App.test.js
//
// Smoke test for the app shell: the app renders, the landing page is not hidden
// behind a login gate, and the old WebRTC debug panel is gone (item 1).
//
// Firebase and react-router-dom are mocked:
//  * react-router-dom v7 is ESM-only for the Jest 27 resolver that ships with
//    react-scripts 5,
//  * the real Firestore client starts a gRPC transport that crashes jsdom after
//    the test run.
// Browser behaviour (calls, persistence, push) is covered by the manual test
// plan in docs/NOTIFICATIONS_AND_OFFLINE.md.

import React from 'react';
import { render, screen } from '@testing-library/react';
import App from './App';

jest.mock('./firebase', () => ({ app: {}, auth: {}, db: {}, storage: {} }));

jest.mock('firebase/auth', () => ({
  getAuth: jest.fn(() => ({ currentUser: null, authStateReady: () => Promise.resolve() })),
  onAuthStateChanged: jest.fn(() => () => {}),
  setPersistence: jest.fn(() => Promise.resolve()),
  browserLocalPersistence: 'local',
  signOut: jest.fn(),
  signInWithEmailAndPassword: jest.fn(),
}));

jest.mock('firebase/firestore', () => ({
  getFirestore: jest.fn(() => ({})),
  doc: jest.fn(() => ({ id: 'mocked-doc' })),
  getDoc: jest.fn(() => Promise.resolve({ exists: () => false, data: () => ({}) })),
  getDocs: jest.fn(() => Promise.resolve({ docs: [], empty: true, size: 0 })),
  addDoc: jest.fn(() => Promise.resolve({ id: 'mocked-doc' })),
  updateDoc: jest.fn(() => Promise.resolve()),
  deleteDoc: jest.fn(() => Promise.resolve()),
  collection: jest.fn(() => ({})),
  query: jest.fn(() => ({})),
  where: jest.fn(() => ({})),
  orderBy: jest.fn(() => ({})),
  limit: jest.fn(() => ({})),
  onSnapshot: jest.fn(() => () => {}),
  arrayUnion: jest.fn(value => value),
  arrayRemove: jest.fn(value => value),
  serverTimestamp: jest.fn(() => 'server-timestamp'),
}));

jest.mock(
  'react-router-dom',
  () => ({
    BrowserRouter: ({ children }) => <>{children}</>,
    Routes: ({ children }) => <>{children}</>,
    Route: ({ element }) => element,
    Link: ({ children }) => <>{children}</>,
    useNavigate: () => jest.fn(),
    useLocation: () => ({ pathname: '/', search: '', hash: '' }),
  }),
  { virtual: true }
);

test('renders the landing page without any call debug panel', () => {
  render(<App />);

  expect(screen.getByText(/Learn Quran Online/i)).toBeInTheDocument();

  // Item 1: the on-screen debug log is gone for good.
  expect(screen.queryByText(/WebRTC Debug/i)).not.toBeInTheDocument();
  expect(screen.queryByText(/Socket Connected/i)).not.toBeInTheDocument();
  expect(screen.queryByText(/ICE Count/i)).not.toBeInTheDocument();
  expect(screen.queryByText(/Connection State/i)).not.toBeInTheDocument();
});
