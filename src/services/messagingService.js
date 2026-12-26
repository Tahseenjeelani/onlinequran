// src/services/messagingService.js
//
// Firebase Cloud Messaging (item 6) - client side only.
//
// What this file does
//  * registers public/firebase-messaging-sw.js (root scope) - the service worker
//    that renders notifications while the app is in the background,
//  * exposes a user-gesture permission request (never on first page load),
//  * fetches an FCM token when REACT_APP_FCM_VAPID_KEY is configured,
//  * forwards foreground messages (onMessage) to the app,
//  * can raise a *system* notification from the client itself - used when an
//    incoming call or message is detected while the tab is hidden. That path
//    works today; the FCM path needs the server-side send trigger, which lives
//    in the messaging logic we must not touch (see docs/NOTIFICATIONS_AND_OFFLINE.md).
//
// iOS: web push only works after the PWA is installed to the home screen
// (Safari 16.4+). Without installation Notification/permission APIs are missing
// and every function here degrades to a no-op.

import { app } from '../firebase';

const SERVICE_WORKER_URL = '/firebase-messaging-sw.js';

// The app-shell worker (src/service-worker.js -> /service-worker.js) owns the
// "/" scope, and two workers cannot share a scope. FCM therefore registers its
// worker on its own scope - the pattern recommended by the Firebase docs - and
// getToken() below receives that registration explicitly.
const MESSAGING_SW_SCOPE = '/firebase-cloud-messaging-push-scope';

// VAPID public key from Firebase console > Project settings > Cloud Messaging >
// Web configuration > "Web Push certificates". Read from the environment so no
// secret is committed; see .env.example.
const VAPID_KEY = process.env.REACT_APP_FCM_VAPID_KEY || '';

let registrationPromise = null;
let messagingPromise = null;
let tokenPromise = null;
let foregroundUnsubscribe = null;

const hasServiceWorker = () => typeof navigator !== 'undefined' && 'serviceWorker' in navigator;

const hasNotificationApi = () => typeof Notification !== 'undefined';

export const getNotificationPermission = () => (hasNotificationApi() ? Notification.permission : 'unsupported');

/** Register the FCM service worker once (also used for local notifications). */
export const registerMessagingServiceWorker = () => {
  if (!hasServiceWorker()) return Promise.resolve(null);
  if (!registrationPromise) {
    registrationPromise = navigator.serviceWorker
      .register(SERVICE_WORKER_URL, { scope: MESSAGING_SW_SCOPE })
      .then(registration => {
        // Ask the SW to take over straight away so notifications work on the
        // very first session, not only after the next reload.
        if (registration.waiting) registration.waiting.postMessage({ type: 'SKIP_WAITING' });
        return registration;
      })
      .catch(error => {
        console.warn('[PUSH] Service worker registration failed:', error.message);
        registrationPromise = null;
        return null;
      });
  }
  return registrationPromise;
};

const getMessagingInstance = () => {
  if (messagingPromise) return messagingPromise;
  messagingPromise = (async () => {
    if (!hasServiceWorker() || !hasNotificationApi()) return null;
    const { isSupported, getMessaging } = await import('firebase/messaging');
    if (!(await isSupported())) return null;
    return getMessaging(app);
  })().catch(error => {
    console.warn('[PUSH] Messaging is not available:', error.message);
    messagingPromise = null;
    return null;
  });
  return messagingPromise;
};

/**
 * Ask for notification permission. Call this from a user gesture (a button in
 * the call panel / settings), never automatically on load.
 */
export const requestNotificationPermission = async () => {
  if (!hasNotificationApi()) return 'unsupported';
  if (Notification.permission === 'granted') return 'granted';
  if (Notification.permission === 'denied') return 'denied';
  try {
    return await Notification.requestPermission();
  } catch (error) {
    return 'denied';
  }
};

/** Fetch (and cache) the FCM registration token for this device. */
export const getFcmToken = () => {
  if (tokenPromise) return tokenPromise;
  tokenPromise = (async () => {
    if (!VAPID_KEY) {
      console.info('[PUSH] REACT_APP_FCM_VAPID_KEY is not configured; skipping FCM token registration.');
      return null;
    }
    if (getNotificationPermission() !== 'granted') return null;
    const messaging = await getMessagingInstance();
    if (!messaging) return null;
    const registration = await registerMessagingServiceWorker();
    const { getToken } = await import('firebase/messaging');
    try {
      return await getToken(messaging, {
        vapidKey: VAPID_KEY,
        ...(registration ? { serviceWorkerRegistration: registration } : {}),
      });
    } catch (error) {
      console.warn('[PUSH] Unable to obtain an FCM token:', error.message);
      tokenPromise = null;
      return null;
    }
  })();
  return tokenPromise;
};

/**
 * Foreground FCM handler. FCM messages do not raise a notification on their
 * own, so we show one through the service worker.
 */
export const listenForForegroundMessages = handler => {
  if (foregroundUnsubscribe) return foregroundUnsubscribe;
  let cancelled = false;
  (async () => {
    const messaging = await getMessagingInstance();
    if (!messaging || cancelled) return;
    const { onMessage } = await import('firebase/messaging');
    foregroundUnsubscribe = onMessage(messaging, payload => {
      const notification = payload.notification || {};
      const data = payload.data || {};
      if (typeof handler === 'function') handler({ notification, data, payload });
    });
  })();
  return () => {
    cancelled = true;
    if (foregroundUnsubscribe) {
      foregroundUnsubscribe();
      foregroundUnsubscribe = null;
    }
  };
};

/**
 * Show a system notification (title/body/icon) through the service worker.
 * Falls back to the Notification constructor where a registration is missing.
 */
export const showSystemNotification = async ({ title, body, tag, data, icon, url } = {}) => {
  if (getNotificationPermission() !== 'granted') return false;

  const options = {
    body: body || '',
    icon: icon || '/icons/icon-192.png',
    badge: '/icons/favicon-32.png',
    tag: tag || 'quran-app',
    renotify: true,
    data: { ...(data || {}), url: url || data?.url || '/' },
    vibrate: [200, 100, 200],
  };

  try {
    const registration = await registerMessagingServiceWorker();
    if (registration?.showNotification) {
      await registration.showNotification(title || 'Quran Academy', options);
      return true;
    }
  } catch (error) {
    /* fall through to the constructor */
  }

  try {
    // eslint-disable-next-line no-new
    new Notification(title || 'Quran Academy', options);
    return true;
  } catch (error) {
    return false;
  }
};

export const notifyIncomingCall = from => {
  if (document.visibilityState === 'visible') return Promise.resolve(false);
  return showSystemNotification({
    title: 'Incoming call',
    body: `${from || 'Your teacher'} is calling you. Tap to join.`,
    tag: 'incoming-call',
    url: '/student-panel',
  });
};

export const notifyNewMessage = ({ from, text } = {}) => {
  if (document.visibilityState === 'visible') return Promise.resolve(false);
  return showSystemNotification({
    title: from ? `New message from ${from}` : 'New message',
    body: text || 'You have a new message.',
    tag: 'new-message',
    url: '/student-panel',
  });
};

/** One-shot bootstrap used by the app shell. */
export const initializeMessaging = async () => {
  await registerMessagingServiceWorker();
  if (getNotificationPermission() === 'granted') await getFcmToken();
};

export const messagingService = {
  VAPID_KEY,
  registerMessagingServiceWorker,
  requestNotificationPermission,
  getNotificationPermission,
  getFcmToken,
  listenForForegroundMessages,
  showSystemNotification,
  notifyIncomingCall,
  notifyNewMessage,
  initializeMessaging,
};

export default messagingService;
