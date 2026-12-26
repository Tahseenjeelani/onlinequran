// src/services/keepAliveService.js
//
// Render keep-alive (item 4).
//
// Render's free tier spins a service down after ~15 minutes without inbound
// traffic, and the first request after that pays a ~50s cold start. While the
// app is open we send one tiny request every 5 minutes so the signaling server
// stays warm.
//
// Rules:
//  * exactly one pinger (module-level interval, idempotent start/stop),
//  * no console output and no UI indicator,
//  * `mode: 'no-cors'` + fire-and-forget so a CORS/route response can never
//    break anything; the request still counts as inbound traffic for Render,
//  * completely independent from the Socket.IO connection.

import { HEALTH_CHECK_URL } from '../config/signaling';

export const KEEP_ALIVE_INTERVAL_MS = 5 * 60 * 1000; // 5 minutes
const FIRST_PING_DELAY_MS = 1500;

let intervalId = null;
let firstPingTimeoutId = null;

const ping = () => {
  try {
    // A plain GET is enough; we deliberately ignore the outcome.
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

export const keepAliveService = {
  start() {
    if (typeof window === 'undefined' || intervalId !== null) return;
    // Warm the instance as soon as the app mounts...
    firstPingTimeoutId = window.setTimeout(ping, FIRST_PING_DELAY_MS);
    // ...then keep it warm while the app stays open.
    intervalId = window.setInterval(ping, KEEP_ALIVE_INTERVAL_MS);
  },

  stop() {
    if (typeof window === 'undefined') return;
    if (firstPingTimeoutId !== null) {
      window.clearTimeout(firstPingTimeoutId);
      firstPingTimeoutId = null;
    }
    if (intervalId !== null) {
      window.clearInterval(intervalId);
      intervalId = null;
    }
  },

  // Exposed for tests/manual poking only.
  pingNow: ping,
};
