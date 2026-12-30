# Calls, notifications and offline support — client notes

This document describes the client-side behaviour added on top of the existing
(and unchanged) Socket.IO signaling server, role guard, room state, Join
handshake, WebRTC signaling and messaging/file-sharing data flows.

Nothing here modifies the server in `server/` or the Firestore write/upload
paths.

---

## 1. Call debug panel removed

* `src/components/CallDebugLog/` is deleted and no longer rendered from
  `src/App.js`.
* All `console.log` / `console.info` / `console.error` diagnostics in
  `CallContext`, `useWebRTC` and `socketService` are untouched — use the browser
  console for debugging.
* The internal `debugState` tracked by `CallProvider` is still maintained (it
  costs nothing and keeps the existing instrumentation intact) but is not shown
  anywhere on screen.
* `src/App.test.js` asserts that no "WebRTC Debug" / "Socket Connected" /
  "ICE Count" text is rendered.

## 2. Call UI (all breakpoints, both roles)

| Role | Idle | Ringing | Connecting | Connected | Leaving |
| --- | --- | --- | --- | --- | --- |
| Teacher | "Start Session" (disabled until a student is selected) | state badge "Ringing…" | spinner + "Connecting…" | remote video + PiP + mute/camera/Share Screen | "End call" |
| Student | "Waiting for your teacher…" (no initiate control) | fixed incoming-call sheet with local ringtone, Join / Leave | spinner + "Connecting…" | remote video + PiP + mute/camera | "Leave call" |

Key points:

* `GlobalCallOverlay` is the only call surface. It is responsive (clamp-based
  sizing, `dvh` fullscreen, safe-area insets, landscape rules for phones ≤ 480px
  tall, wide-desktop rules at ≥ 1440px) and it never clips the control bar.
* Screen sharing is teacher-only **and** only exposed while the call is live
  (`connecting` / `connected`).
* `CallNotification` is a fixed, high-z-index sheet (z-index 1200 > mobile tab
  bar 1000 > header 50) with 52px+ touch targets. It is rendered **once**, at
  `StudentPanel`, so it appears on every tab and on both layouts (no duplicates
  and no "notification only on the Meeting tab" bug).
* Local PiP shrinks to 78px on ≤375px screens; the control bar stays inside the
  viewport in portrait and landscape.
* `CallDock` (mobile only) keeps the call reachable after switching to the
  Messages/Files tab: "Return" brings the Meeting tab back, "Leave"/"End" hangs
  up.
* If a fullscreen file viewer is open during a call, the call floats above it
  (`.floatingCall`) so the controls are never lost.

## 3. Session persistence (no re-login)

* `src/firebase.js` calls `setPersistence(auth, browserLocalPersistence)`
  explicitly, so the session survives reloads, browser restarts and Render cold
  starts until an explicit sign-out.
* `src/services/socketService.js` now awaits `auth.authStateReady()` before
  reading `currentUser`. After a reload Firebase restores the session
  asynchronously; without the wait the very first connect looked unauthenticated.
  The Socket.IO `auth` callback is unchanged and still hands the server a fresh
  ID token on every (re)connect attempt.
* `src/context/SessionContext.js` resolves the role/student profile from
  Firestore and caches it (`quranAccountRole`, `currentStudent`,
  `quranTeacherUsername`). If Firestore is unreachable it keeps the cached
  profile instead of bouncing to the login page.
* `src/components/SessionRedirect/SessionRedirect.jsx` remembers the last panel
  per role and sends an already-authenticated user from `/`, `/teacher-login` or
  `/student-login` straight back to it (teacher default: `/teacher-panel`).
* `CallContext` adds a 20s reconnection watchdog (plus `online` /
  `visibilitychange` triggers) that re-runs `socketService.connect()` when the
  socket is down and not already retrying. No signaling logic changed.
* The student panels no longer redirect to `/student-login` while the session is
  still restoring — they show "Restoring your session…" instead.

## 4. Render keep-alive (teacher-bound, scheduled)

Updated: the keep-alive is now teacher-only and limited to teaching hours, so the
free Render instance can spin down outside them. Full details in
`docs/TEACHER_TOOLS.md`; in short:

* `src/services/keepAliveService.js` sends a GET to
  `${REACT_APP_SIGNALING_SERVER || 'https://onlinequran.onrender.com'}/health`
  every **12 minutes** (under Render's 15-minute idle threshold).
* It only runs when the signed-in account is a **teacher**
  (`users/{uid}.role === 'teacher'`), the page is **visible**, and the current
  **Pakistan time is Monday-Friday 11:00-18:00**.
* It stops on logout, on `visibilitychange` to hidden, and when the window ends;
  it restarts with one immediate ping when the page becomes visible again inside
  the window. Student accounts never ping.
* `mode: 'no-cors'`, response ignored, failures swallowed: no console noise, no
  UI, no interaction with the Socket.IO connection.
* A single interval guarded by a module-level id, so React StrictMode double
  mounting cannot create two pingers. Started/stopped from `useKeepAlive()`,
  mounted once through `KeepAliveGate` inside `SessionProvider`.
* 35 hours/week (~150 instance-hours/month) instead of ~744, and a sleeping
  instance is still handled gracefully by item 3.

## 5. Local sounds

* `public/sounds/call-ring.wav` (4.5s ring-ring loop) and
  `public/sounds/message-ping.wav` (0.5s two-note ping) are generated
  assets checked into the repo — no external URL is requested for a call or a
  message. WAV (16-bit PCM, 22.05 kHz mono) is used because it is lossless,
  universally decodable and needs no encoder at build time.
* Referenced through `src/config/sounds.js` (`/sounds/...`), so they are
  same-origin and copied into `build/sounds/` by `react-scripts build`.
* `public/firebase-messaging-sw.js` caches both files (`quran-sounds-v1`,
  cache-first) so they also play with the network disabled.
* Autoplay: if the browser blocks playback, `CallNotification` still shows the
  animated "Ringing" state, vibrates where supported and offers a "tap to play"
  retry.

## 6. Background notifications (FCM)

Client is ready:

* `public/firebase-messaging-sw.js` — root-scope service worker, imported
  `firebase-messaging-compat`, `onBackgroundMessage` → `showNotification`
  (title/body/icon/badge/tag/vibrate, `requireInteraction` for calls),
  `notificationclick` → focus the existing window or `clients.openWindow(...)`.
* `src/services/messagingService.js` — `registerMessagingServiceWorker()`,
  `requestNotificationPermission()` (called only from a user gesture),
  `getFcmToken()` (uses `REACT_APP_FCM_VAPID_KEY`),
  `listenForForegroundMessages()` (`onMessage`), `showSystemNotification()`,
  `notifyIncomingCall()`, `notifyNewMessage()`.
* `src/components/NotificationOptIn/NotificationOptIn.jsx` — the "🔔 Enable
  alerts" button in the teacher and student call panels is the permission
  trigger (never on first page load).
* `src/components/BackgroundNotificationBridge/BackgroundNotificationBridge.jsx`
  — when an incoming call arrives while the tab is hidden, the client raises a
  system notification itself, and FCM foreground messages are surfaced as
  notifications + the local message ping.

### Setup steps (one-time, Firebase console)

1. Firebase console → Project settings → **Cloud Messaging** → *Web Push
   certificates* → **Generate key pair**. Copy the public key.
2. Put it in `.env` (or the hosting build environment) as
   `REACT_APP_FCM_VAPID_KEY=...` and rebuild. Without the key everything still
   works locally; the client just logs one info line and skips token
   registration.
3. Firebase Hosting already serves HTTPS, which web push requires.

### TODO — server-side send trigger (out of scope here)

The client can receive, but nothing sends yet. The send trigger belongs to the
call/messaging logic that this change must not touch. When a teacher starts a
call or sends a message, the server should:

1. store the device token produced by `messagingService.getFcmToken()`
   (e.g. on the student document), and
2. call the FCM HTTP v1 API with
   `{ notification: { title, body }, data: { type: 'call' | 'message', url } }`.

The service worker already understands that payload shape (see the TODO block at
the top of `public/firebase-messaging-sw.js`).

### iOS limitation

Web push on iOS requires iOS 16.4+ **and** the PWA installed to the home screen.
In mobile Safari (not installed) `Notification`/`ServiceWorkerRegistration` are
unavailable; every helper degrades to a no-op and the in-app `CallNotification`
sheet with its local ringtone remains the fallback.

## 7. Offline file caching

* `src/services/offlineFileCache.js` — IndexedDB (`quran-offline-files`, store
  `files`) storing the binary blob, name, MIME type, size, source URL and
  `cachedAt`/`lastUsedAt` timestamps.
  * `getOfflineBlob(file)` = download-once / open-from-local: cached → blob from
    IndexedDB; missing → download, store, return.
  * LRU eviction: max 40 files or 80 MB.
  * Keys: `file:<firestoreId>` first, then `path:<path>`, then `url:<url>`.
  * Graceful degradation: no IndexedDB, CORS failure, quota exceeded → returns
    `null` and the viewer falls back to the remote URL.
* `src/hooks/useOfflineFileUrl.js` — creates an object URL from the cached blob,
  revokes it on unmount, reports `status` (`loading | cached | downloaded |
  remote | idle`).
* Both `FileViewer` components (teacher + student) use it and show an
  "Available offline" / "Saved offline" badge plus an "Open" link. No Firestore
  read/write or upload code was touched.
* The previous pseudo-cache in the student mobile tabs (writing a
  `local_file_*` **metadata** entry to localStorage without ever storing the
  bytes) was removed — it reported files as cached while they were not.

## Service worker scope (important)

Two workers are registered, on **two different scopes** — two workers can never
share one scope:

| Worker | Registered from | Scope | Owns |
| --- | --- | --- | --- |
| `src/service-worker.js` → `/service-worker.js` | `src/index.js` → `serviceWorkerRegistration.register()` (production builds only) | `/` | App shell + static assets: precached HTML/JS/CSS, same-origin images and `/sounds/`, `/manifest.webmanifest`, plus the static CDN assets the shell needs offline (Tailwind runtime, Remixicon, Google Fonts). **Never** caches Socket.IO/signaling, Firebase Auth, Firestore or Storage — `isCacheableRequest()` in the worker is a hard guard, on top of the explicit routes. |
| `public/firebase-messaging-sw.js` | `src/services/messagingService.js` → `registerMessagingServiceWorker()` | `/firebase-cloud-messaging-push-scope` | FCM background messages, notification clicks, offline sound cache. |

Because the app-shell worker owns `/`, it is the worker that puts the page in
the *controlled* state Chrome requires for installability. The FCM worker is
passed to `getToken({ serviceWorkerRegistration })` explicitly (that is the
scope/registration pattern recommended by the Firebase docs), so push keeps
working exactly as before.

`firebase.json` sends `Service-Worker-Allowed: /` and `Cache-Control: no-cache`
for both worker files, and `Content-Type: application/manifest+json` for the
manifest.

---

## Manual test plan

| # | Test | How |
| --- | --- | --- |
| a | Call works on mobile small + desktop | Chrome DevTools device mode 375×667 and ≥1024px: teacher starts the session, student answers. Check mute, camera, Share Screen (teacher, only while live), End/Leave, PiP visible, no clipped buttons. Repeat in landscape 667×375. |
| b | No login required after reload | Log in as teacher, open `/teacher-panel`, reload (F5). You stay on the panel and the call can be started immediately. Close and reopen the browser, open the site → teacher panel. |
| c | Render stays awake (teacher, teaching hours) | Signed in as the teacher during Mon-Fri 11:00-18:00 PKT, idle for 15+ minutes, then start a call: no cold-start delay. Network tab shows a `/health` request every 12 minutes (filter `health`). Signed in as a student, or outside the window, no `/health` request is made. |
| d | Local ringtone without network | DevTools → Network → Offline (or airplane mode) after the first load. Have the teacher call the student: the ringtone plays from `/sounds/call-ring.wav` and no request goes to `actions.google.com`. |
| e | Background notification with the tab hidden | Grant notifications via the "🔔 Enable alerts" button, then switch tabs/app. Teacher calls: a system notification appears; clicking focuses the app. (With FCM token configured, server-sent pushes use the same path.) |
| f | Shared file opens offline | Open a shared file once while online (badge changes to "Saved offline"), go offline (DevTools Offline), open it again: it renders from IndexedDB with no network request. |
| g | Messaging / file sharing unchanged | Send teacher→student and student→teacher messages, share/unshare a file, verify realtime updates still work. |
| h | No debug panel | In idle, ringing, connecting, connected and ended states: no black "WebRTC Debug" box, no status overlay other than the intended call state badge. |
| i | Installability | Deploy to Firebase Hosting over HTTPS, open in Chrome/Edge → Application → Manifest: name, short_name, 192/512/maskable icons and `start_url: /` are detected with no errors; DevTools shows *"Page is controlled by a service worker"* (`/service-worker.js`, scope `/`); the install icon appears in the address bar. |
| j | Install prompt | Fresh profile, no install banner/button until the browser fires `beforeinstallprompt`; then a small "Install" button (icon only on phones) appears in the header. Clicking it opens the native install dialog; after installing it disappears and does not come back. |
| k | No offline caching of live data | With the app open, DevTools → Network → Offline: Socket.IO reconnects/errors gracefully, Firebase calls fail as before, and no `googleapis.com`/`onrender.com` response is served from a cache (check Application → Cache Storage). |
| l | Offline launch | Load the app once online, then go offline and reload: the shell + login screen render (fonts/Tailwind served from cache), and the service worker is still controlling the page. |
| m | iOS hint | In Mobile Safari (not installed), the "Share → Add to Home Screen" hint appears once and stays dismissed after reload. Installed on iOS 16.4+, it does not appear. |
| n | Standalone layout | Launch the installed app on a device with a notch/gesture bar: the header logo, back arrow, panel tab bars and message input are not under the status bar or home indicator, and there is no clipped control or horizontal scroll. |

