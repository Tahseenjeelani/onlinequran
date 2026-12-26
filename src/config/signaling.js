// src/config/signaling.js
//
// Single source of truth for the URL of the Socket.IO signaling server that
// runs on Render. `socketService` keeps using REACT_APP_SIGNALING_SERVER with
// the same fallbacks it always had - this module only provides the value for
// the client-side keep-alive ping (item 4) and the health endpoint name.
//
// IMPORTANT: do not change the Render URL wiring here - it mirrors .env.

const trimTrailingSlash = value => value.replace(/\/+$/, '');

// Same env var the socket connection uses. The Render fallback is only used
// when the variable is missing (e.g. a local build without .env).
export const SIGNALING_SERVER_URL = trimTrailingSlash(
  process.env.REACT_APP_SIGNALING_SERVER || 'https://onlinequran.onrender.com'
);

// Any inbound HTTP request keeps a free Render instance awake, so a GET to
// /health (Express answers 404 when it does not exist, which still counts as
// traffic) is enough.
export const HEALTH_CHECK_URL = `${SIGNALING_SERVER_URL}/health`;
