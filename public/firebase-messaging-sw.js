/* eslint-disable no-restricted-globals */
/*
 * public/firebase-messaging-sw.js
 *
 * Single root-scope service worker for the PWA (item 6):
 *   1. receives FCM background messages and shows a system notification,
 *   2. focuses/opens the app when a notification is tapped,
 *   3. keeps the local notification sounds in a cache so rings/pings work
 *      offline (item 5).
 *
 * Why a single worker: two service workers cannot share the "/" scope, so the
 * FCM worker owns the root scope and the (unregistered) CRA workbox worker in
 * src/service-worker.js stays unused. Do not register both.
 *
 * SERVER-SIDE TODO (item 6): the app is ready to receive, but nothing sends yet.
 * The send trigger belongs with the messaging/call logic on the server, which
 * this task must not modify. When a teacher starts a call or sends a message,
 * the server should call the FCM HTTP v1 API with the student's device token
 * (stored from messagingService.getFcmToken()). Payload shape used by the
 * client: { notification: { title, body }, data: { type: 'call'|'message', url } }.
 * See docs/NOTIFICATIONS_AND_OFFLINE.md.
 */

importScripts('https://www.gstatic.com/firebasejs/11.10.0/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/11.10.0/firebase-messaging-compat.js');

// Same public web config as src/firebase.js (safe to ship - it is public data).
firebase.initializeApp({
  apiKey: 'AIzaSyDxzYDYSksX-zIzDE8eS34gG-Reugx71LU',
  authDomain: 'quranpwa.firebaseapp.com',
  projectId: 'quranpwa',
  storageBucket: 'quranpwa.firebasestorage.app',
  messagingSenderId: '385785159434',
  appId: '1:385785159434:web:9ea70ad6568f5d5e96e4f3',
});

const DEFAULT_TITLE = 'Quran Academy';
const SOUNDS_CACHE = 'quran-sounds-v1';
const SOUND_PATHS = ['/sounds/call-ring.wav', '/sounds/message-ping.wav'];

// Some browsers (or embedded webviews) do not support push at all; in that case
// messaging() throws and the worker still handles its other duties (offline
// sounds, activation/claims).
let messaging = null;
try {
  messaging = firebase.messaging();
} catch (error) {
  messaging = null;
}

// ---------------------------------------------------------------- background
const handleBackgroundMessage = payload => {
  const notification = payload.notification || {};
  const data = payload.data || {};
  const isCall = data.type === 'call';
  const title = notification.title || (isCall ? 'Incoming call' : 'New message');
  const body = notification.body || (isCall ? 'Your teacher is calling you.' : 'You have a new message.');

  return self.registration.showNotification(title, {
    body,
    icon: data.icon || '/icons/icon-192.png',
    badge: '/icons/favicon-32.png',
    tag: data.tag || (isCall ? 'incoming-call' : 'new-message'),
    renotify: true,
    requireInteraction: isCall,
    vibrate: isCall ? [400, 200, 400, 200, 400] : [150, 100, 150],
    data: {
      url: data.url || '/student-panel',
      type: data.type || 'message',
    },
  });
};

if (messaging) {
  messaging.onBackgroundMessage(handleBackgroundMessage);
}

// -------------------------------------------------------------------- clicks
self.addEventListener('notificationclick', event => {
  event.notification.close();
  const targetUrl = (event.notification.data && event.notification.data.url) || '/';

  event.waitUntil(
    (async () => {
      const absoluteTarget = new URL(targetUrl, self.location.origin).href;
      const clientList = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      for (const client of clientList) {
        if (client.url.startsWith(self.location.origin)) {
          if ('navigate' in client) {
            try {
              await client.navigate(absoluteTarget);
            } catch (error) {
              /* older browsers */
            }
          }
          if ('focus' in client) return client.focus();
        }
      }
      if (self.clients.openWindow) return self.clients.openWindow(absoluteTarget);
      return undefined;
    })()
  );
});

// --------------------------------------------------- offline notification sounds
self.addEventListener('install', event => {
  event.waitUntil(
    (async () => {
      try {
        const cache = await caches.open(SOUNDS_CACHE);
        await cache.addAll(SOUND_PATHS);
      } catch (error) {
        /* sounds are also re-cached lazily by the fetch handler */
      }
      await self.skipWaiting();
    })()
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    (async () => {
      const cacheNames = await caches.keys();
      await Promise.all(
        cacheNames.filter(name => name.startsWith('quran-sounds-') && name !== SOUNDS_CACHE).map(name => caches.delete(name))
      );
      await self.clients.claim();
    })()
  );
});

self.addEventListener('fetch', event => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (!url.pathname.startsWith('/sounds/')) return;

  event.respondWith(
    (async () => {
      const cache = await caches.open(SOUNDS_CACHE);
      const cached = await cache.match(request);
      if (cached) return cached;
      try {
        const response = await fetch(request);
        if (response && response.ok) cache.put(request, response.clone());
        return response;
      } catch (error) {
        return cached || Response.error();
      }
    })()
  );
});

self.addEventListener('message', event => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});
