// src/config/sounds.js
//
// Local, self-hosted notification sounds (item 5).
// They live in public/sounds and are therefore served from the same origin as
// the PWA - no request ever goes to an external URL, and they keep working
// offline (the messaging service worker also caches them cache-first).

const publicUrl = process.env.PUBLIC_URL || '';

export const CALL_RING_SOUND = `${publicUrl}/sounds/call-ring.wav`;
export const MESSAGE_PING_SOUND = `${publicUrl}/sounds/message-ping.wav`;
