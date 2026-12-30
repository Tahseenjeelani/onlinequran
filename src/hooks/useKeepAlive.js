// src/hooks/useKeepAlive.js
//
// Teacher-bound keep-alive (item 1).
//
// Pings the Render signaling server every 12 minutes, but only while ALL of the
// following hold:
//   * the signed-in account has role "teacher" (users/{uid}.role),
//   * the page is visible (document.visibilityState === 'visible'),
//   * the current Pakistan time is inside Mon-Fri 11:00-18:00.
//
// It stops on logout, on tab hide/minimise and when the teaching window ends,
// and it restarts (with one immediate ping) when the page becomes visible again
// inside the window. Student accounts never ping.
//
// Mounted once, inside SessionProvider, through <KeepAliveGate />.

import { useEffect } from 'react';
import { useSession } from '../context/SessionContext';
import { keepAliveService, SCHEDULE_CHECK_INTERVAL_MS } from '../services/keepAliveService';
import { isWithinTeachingWindow } from '../config/teachingSchedule';

const isPageVisible = () =>
  typeof document === 'undefined' ? true : document.visibilityState === 'visible';

const useKeepAlive = () => {
  const { status, role } = useSession();
  const isTeacher = status === 'authenticated' && role === 'teacher';

  useEffect(() => {
    // Students (and anonymous visitors) must never keep the server awake.
    if (!isTeacher) {
      keepAliveService.stop();
      return undefined;
    }

    keepAliveService.setShouldPing(
      () => isPageVisible() && isWithinTeachingWindow()
    );
    keepAliveService.start({ immediate: true });

    const handleVisibilityChange = () => {
      // Hidden -> stop. Visible again inside the window -> one immediate ping to
      // wake a spun-down instance, then the normal 12-minute cadence.
      keepAliveService.refresh({ immediate: isPageVisible() });
    };

    const handleResume = () => {
      if (isPageVisible()) keepAliveService.refresh({ immediate: true });
    };

    // A minute-level re-check catches "the clock left the teaching window" and
    // keeps the pinger in sync if the tab stayed open across days.
    const scheduleWatch = window.setInterval(() => {
      keepAliveService.refresh({ immediate: false });
    }, SCHEDULE_CHECK_INTERVAL_MS);

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('pageshow', handleResume);

    return () => {
      window.clearInterval(scheduleWatch);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('pageshow', handleResume);
      keepAliveService.stop();
    };
  }, [isTeacher]);
};

export default useKeepAlive;
