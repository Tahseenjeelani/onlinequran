// src/services/keepAliveService.js
//
// Teacher-bound Render keep-alive (item 1).
//
// Render's free tier spins a service down after ~15 minutes without inbound
// traffic; the next request then pays a ~50s cold start. Instead of pinging
// around the clock (which burns the 750 free instance-hours/month), this service
// only pings while the *teacher* is actually available:
//
//   * teacher account signed in,
//   * page visible (document.visibilityState === 'visible'),
//   * inside the teaching window (Mon-Fri, 11:00-18:00 Pakistan time).
//
// The condition set lives in `useKeepAlive` and is injected through
// `setShouldPing`, so this module stays free of auth/React knowledge and is easy
// to unit test.
//
// Rules:
//  * exactly one pinger (module-level interval, idempotent start),
//  * silent: no console output, no UI indicator,
//  * `mode: 'no-cors'` + fire-and-forget so a CORS/404 response can never break
//    anything - the request still counts as inbound traffic for Render,
//  * completely independent from the Socket.IO connection.

import { HEALTH_CHECK_URL } from '../config/signaling';

// Shorter than Render's 15-minute idle threshold, so the instance never sleeps
// during teaching hours.
export const KEEP_ALIVE_INTERVAL_MS = 12 * 60 * 1000; // 12 minutes
// Re-evaluates the schedule while the tab stays open (leaving the window stops
// the pinger even if no visibility event fires).
export const SCHEDULE_CHECK_INTERVAL_MS = 60 * 1000;
const FIRST_PING_DELAY_MS = 800;

let intervalId = null;
let scheduleWatchId = null;
let firstPingTimeoutId = null;
let shouldPing = () => false;

const ping = () => {
  try {
    fetch(HEALTH_CHECK_URL, {
      method: 'GET',
      mode: 'no-cors',
      cache: 'no-store',
      credentials: 'omit',
      keepalive: true,
    }).catch(() => {});
  } catch (error) {
    /* never surface keep-alive failures */
  }
};

const clearTimers = () => {
  if (typeof window === 'undefined') return;
  if (firstPingTimeoutId !== null) {
    window.clearTimeout(firstPingTimeoutId);
    firstPingTimeoutId = null;
  }
  if (intervalId !== null) {
    window.clearInterval(intervalId);
    intervalId = null;
  }
};

const clearScheduleWatch = () => {
  if (typeof window === 'undefined') return;
  if (scheduleWatchId !== null) {
    window.clearInterval(scheduleWatchId);
    scheduleWatchId = null;
  }
};

// Re-checks the predicate before every ping so a tick that lands outside the
// window (or while the tab is hidden) can never keep the server awake.
const tick = () => {
  if (!shouldPing()) {
    clearTimers();
    return;
  }
  ping();
};

const enable = ({ immediate = false } = {}) => {
  if (typeof window === 'undefined') return;
  if (!shouldPing()) {
    clearTimers();
    return;
  }
  if (intervalId !== null) return; // already running

  if (immediate) {
    // Wake the instance right away when the teacher comes back / opens the app.
    ping();
  } else {
    firstPingTimeoutId = window.setTimeout(() => {
      firstPingTimeoutId = null;
      tick();
    }, FIRST_PING_DELAY_MS);
  }
  intervalId = window.setInterval(tick, KEEP_ALIVE_INTERVAL_MS);
};

const startScheduleWatch = () => {
  if (typeof window === 'undefined' || scheduleWatchId !== null) return;
  scheduleWatchId = window.setInterval(() => enable(), SCHEDULE_CHECK_INTERVAL_MS);
};

export const keepAliveService = {
  /** Installs the condition set (teacher + visible + teaching window). */
  setShouldPing(predicate) {
    shouldPing = typeof predicate === 'function' ? predicate : () => false;
  },

  /**
   * Starts pinging if (and only if) the predicate allows it. `immediate` sends
   * one ping right away - used when the page becomes visible again.
   */
  start({ immediate = true } = {}) {
    if (typeof window === 'undefined') return;
    enable({ immediate });
    startScheduleWatch();
  },

  /** Re-evaluates the predicate; starts, keeps or stops the pinger. */
  refresh({ immediate = false } = {}) {
    enable({ immediate });
  },

  stop() {
    shouldPing = () => false;
    clearTimers();
    clearScheduleWatch();
  },

  /** True while the 12-minute ping interval is scheduled (tests/debugging). */
  isRunning() {
    return intervalId !== null;
  },

  // Exposed for tests/manual poking only.
  pingNow: ping,
};
