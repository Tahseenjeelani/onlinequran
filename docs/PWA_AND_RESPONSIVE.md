# PWA, install & responsive layout

This document describes the installability setup and the responsive/touch-target
conventions introduced in this change. Everything here is layout, styling,
service-worker and static-asset work — no business logic, Firestore, signaling
or call code was touched.

## 1. Web app manifest

`public/manifest.webmanifest` (replaces the unused CRA `public/manifest.json`):

| Field | Value |
| --- | --- |
| `id`, `start_url`, `scope` | `/` |
| `name` / `short_name` | `مدرسة العائشہ — Quran Academy` / `Quran Academy` |
| `display` | `standalone` (+ `display_override: standalone, minimal-ui`) |
| `theme_color` / `background_color` | `#0b3d3a` / `#072a28` (same teal as the UI) |
| `prefer_related_applications` | `false` |
| `icons` | `192x192` any, `512x512` any, `512x512` maskable, `180x180` apple-touch |

It is linked from `public/index.html` together with `theme-color`, the Apple
home-screen metas, `apple-touch-icon` and a PNG favicon. `firebase.json` serves
it as `application/manifest+json`.

### Icons

`tools/generate-icons.py` (standard library only — `zlib` + `struct`, 2×
supersampling) renders the teal-gradient tile with the gold crescent and star
into `public/icons/`:

```
python3 tools/generate-icons.py
```

* `icon-192.png`, `icon-512.png` — `purpose: any`
* `icon-512-maskable.png` — `purpose: maskable` (art kept inside the 80% safe zone)
* `apple-touch-icon.png` (180×180), `favicon-32.png` (32×32)

The generator is deterministic, so re-running it never produces noise in Git.
Chrome/Safari do **not** accept SVG-only icons, hence the PNG set.

## 2. Service worker

`src/service-worker.js` is the CRA workbox worker; `src/index.js` registers it
through `src/serviceWorkerRegistration.js` (production builds only) and it is
emitted as `/service-worker.js`, so its scope is `/` — the page is *controlled*,
which is one of Chrome's installability requirements.

| Route | Strategy | Cache |
| --- | --- | --- |
| precached build assets + `/index.html` | precache | workbox precache |
| navigation requests | app shell (`index.html`) | workbox precache |
| same-origin `*.png/jpg/svg/ico/webp/gif` | stale-while-revalidate | `images` |
| `/sounds/*` (ringtone, message ping) | cache-first | `sounds` |
| `/manifest.webmanifest` | cache-first | `manifest` |
| `cdn.tailwindcss.com` | stale-while-revalidate | `cdn-tailwind` |
| `cdn.jsdelivr.net` (remixicon) | stale-while-revalidate | `cdn-remixicon` |
| `fonts.googleapis.com`, `fonts.gstatic.com` | cache-first | `fonts` |

Hard guard: `isCacheableRequest()` rejects every non-GET request and every host
that talks to a live backend — `onrender.com` (Socket.IO/signaling),
`firebaseio.com`, `googleapis.com` (Auth/Firestore/Storage/FCM),
`identitytoolkit`, `securetoken`, `firebasestorage.app` and the Firebase SDK
chunks on `gstatic.com/firebasejs`. Socket.IO, Firebase Auth, Firestore and
Storage therefore behave exactly as before, online and offline.

FCM lives in `public/firebase-messaging-sw.js`, now registered on its own scope
(`/firebase-cloud-messaging-push-scope`) because two workers cannot share `/`.
`getToken()` receives that registration explicitly — see
`docs/NOTIFICATIONS_AND_OFFLINE.md` § "Service worker scope".

## 3. Install affordance

`src/components/InstallPrompt/InstallPrompt.jsx`, rendered in the global header:

* Only shows an **Install** button after the browser fires
  `beforeinstallprompt` (i.e. when the app is genuinely installable). The event
  is captured with `preventDefault()` so the browser's own mini-infobar does not
  nag, and replayed from the button's click handler.
* `appinstalled` (or already running in `standalone` display mode) removes the
  button, so it never comes back after installation.
* iOS has no `beforeinstallprompt`: a one-time, dismissible
  "Share → Add to Home Screen" hint is shown instead, remembered in
  `localStorage` (`quranIosInstallHintSeen`).
* Nothing is shown on a normal page load that is not installable.

## 4. Safe areas (standalone mode)

`public/index.html` already uses `viewport-fit=cover`, which means the iOS status
bar and the Android gesture bar can overlay the web view when the app is
installed. `src/styles/global.css` defines:

```css
:root { --safe-top: 0px; --safe-bottom: 0px; }
@media (display-mode: standalone) {
  :root {
    --safe-top: env(safe-area-inset-top, 0px);
    --safe-bottom: env(safe-area-inset-bottom, 0px);
  }
}
```

* `.app-main` / `.app-main--tall` replace the hard-coded `pt-[55px]` / `pt-20`
  page offsets and add `--safe-top`.
* The header pads itself with `--safe-top`, so the logo/install button/back arrow
  are never under the notch.
* Both panel layouts, the file viewers, the mobile tab bars and the call dock add
  the insets, so the tab bar sits above the home indicator and the composer is
  never clipped.

## 5. Responsive / touch-target conventions

Breakpoints used: **≤375px**, **~414px**, **768px** (tablet), **1024px** (panel
switch), **1440px** (wide desktop).

* Fixed minimum legible type — the sub-`0.5rem` labels in the teacher/student
  file rows, student list and message input were raised to `0.62–0.85rem`; the
  message composer is `0.8rem` (and 16px on phones so iOS does not zoom the page
  on focus).
* Every interactive control (file row share/delete, upload label, modal buttons,
  edit/delete icons, login submit, tab-bar items, back arrow) is at least
  **44×44px** on phones (`tap-target` utility in `global.css` plus per-component
  `@media (max-width: 767px)` rules).
* Modals get `p-3 sm:p-4` backdrops and `max-h-[90vh] overflow-y-auto` cards, so
  they never touch the screen edge or overflow a small viewport.
* Long file/student names truncate (`truncate`, `-webkit-line-clamp`) instead of
  pushing the row actions off screen; `html, body { overflow-x: hidden }` and
  `img/video/iframe/canvas { max-width: 100% }` remove accidental horizontal
  scrolling.
* The mobile tab bar is a single source of layout truth per panel
  (`--top-offset`, `--tabbar-height`), so the tab area, footer and content height
  cannot drift apart again.

## 6. Verifying

```bash
npm ci
npx react-scripts build          # emits build/service-worker.js + manifest + icons
CI=true npx react-scripts test --watchAll=false
npx firebase deploy --only hosting   # HTTPS is required for installability
```

Then in Chrome DevTools → **Application**: *Manifest* has no errors,
*Service workers* shows `/service-worker.js` as **activated and running** with
scope `/` and status *"Page is controlled"*, *Cache Storage* contains only static
assets, and the address bar offers the install icon. The full manual test matrix
(including offline launch, standalone layout and the "no live data is cached"
check) is in `docs/NOTIFICATIONS_AND_OFFLINE.md` → *Manual test plan*.
