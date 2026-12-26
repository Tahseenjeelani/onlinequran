// src/components/SessionRedirect/SessionRedirect.jsx
//
// Two small routing behaviours, both purely client-side (item 3):
//
// 1. Remember the last panel a signed-in user was on, per role.
// 2. When the app is opened at "/" or on a login page while a persisted
//    Firebase session exists, go straight back to that panel. The teacher
//    therefore lands directly in the teacher panel without a login screen,
//    even after closing the browser or when the Render server was asleep.
//
// It renders nothing and never blocks rendering of the current route.

import { useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useSession, LAST_ROUTE_STORAGE_PREFIX, resolveRestoreRoute } from '../../context/SessionContext';

const LOGIN_OR_ROOT_PATHS = ['/', '/teacher-login', '/student-login'];

const rememberRoute = (role, pathname) => {
  try {
    localStorage.setItem(`${LAST_ROUTE_STORAGE_PREFIX}${role}`, pathname);
  } catch (error) {
    /* ignore quota errors */
  }
};

const SessionRedirect = () => {
  const { status, role } = useSession();
  const navigate = useNavigate();
  const { pathname } = useLocation();

  useEffect(() => {
    if (status !== 'authenticated' || !role) return;
    if (LOGIN_OR_ROOT_PATHS.includes(pathname)) {
      const target = resolveRestoreRoute(role);
      if (target && target !== pathname) navigate(target, { replace: true });
      return;
    }
    // Remember panel routes so a reload lands on the same screen.
    if (pathname.endsWith('-panel') || pathname.endsWith('-landing') || pathname.endsWith('-management')) {
      rememberRoute(role, pathname);
    }
  }, [status, role, pathname, navigate]);

  return null;
};

export default SessionRedirect;
