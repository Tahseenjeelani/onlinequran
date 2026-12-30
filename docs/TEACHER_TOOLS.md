# Teacher tools

Four teacher-only features, all client-side/UI plus Firestore data model work.
Call signaling, the Socket.IO call handlers, WebRTC hooks, role guard, room state
and Join handshake are untouched; the new server code only adds REST endpoints to
the existing signaling process.

| Feature | Entry point | Data |
| --- | --- | --- |
| Scheduled Render keep-alive | automatic (`KeepAliveGate`) | — |
| Manage Users | Teacher landing → **Manage Users** (`/manage-users`) | Firebase Auth + `users/{uid}` |
| Teacher notes | Teacher landing → **Files Management** → **Notes** tab | `teacherNotes` |
| Result card | Teacher landing → **Result Cards** (`/result-cards`) | `resultCards` |

## 1. Teacher-bound keep-alive

`src/config/teachingSchedule.js`, `src/services/keepAliveService.js`,
`src/hooks/useKeepAlive.js`, `src/components/KeepAliveGate/KeepAliveGate.jsx`.

* **Window** — Monday-Friday, 11:00-18:00 Pakistan time (`Asia/Karachi`, UTC+5, no
  DST). Computed with `Intl.DateTimeFormat` so it does not depend on the device
  timezone, with a fixed UTC+5 fallback.
* **Interval** — a GET to `${REACT_APP_SIGNALING_SERVER}/health` every **12
  minutes** (Render's free tier sleeps after ~15 minutes without inbound
  traffic).
* **Runs only when** the signed-in account is a teacher
  (`users/{uid}.role === 'teacher'`), `document.visibilityState === 'visible'`,
  and the current time is inside the window.
* **Stops** on logout/session loss, on `visibilitychange` → hidden, and when the
  window ends (a 60-second re-check plus a guard on every tick).
* **Restarts** with one immediate ping when the page becomes visible again
  (`visibilitychange` / `pageshow`) inside the window, which also wakes a
  spun-down instance.
* **Never runs for students** — the effect returns early for any non-teacher role.
* Silent by design: no console output and no UI indicator; the ping uses
  `mode: 'no-cors'` and ignores the response. It is independent of the Socket.IO
  connection and there is only ever one pinger (module-level id).

Budget: 7 h/day × 5 days ≈ 35 h/week ≈ **150 instance-hours/month** against the
750-hour free allowance, instead of ~744 h for an always-on ping.

## 2. Manage Users

Server: `server/teacherAdmin.js`, mounted at `/api/teacher` from
`server/index.js` (the same Render service — no extra deployment).

| Endpoint | Purpose |
| --- | --- |
| `GET /api/teacher/users` | List accounts (email, display name, role, student profile, disabled) via Admin SDK `listUsers` + `users/{uid}` docs. |
| `POST /api/teacher/users` | Create the Auth user with **Admin SDK `createUser`**, then write `users/{uid}` = `{ role, email, displayName, studentId?, createdAt, updatedAt, createdBy }`. Rolls the Auth user back if the Firestore write fails. |
| `PATCH /api/teacher/users/:uid` | Enable/disable via Admin SDK `updateUser(uid, { disabled })`; the flag is mirrored into `users/{uid}`. A teacher cannot disable itself. |

Security:

* `requireTeacher` verifies the Firebase ID token (`Authorization: Bearer …`) and
  then re-reads `users/{uid}.role` from Firestore — payload identity is never
  trusted. Missing token → 401, non-teacher → 403.
* The **client** never creates users: the client SDK would sign the teacher out
  and is rate limited. Passwords are only sent to the server endpoint.
* Validation: email format, password ≥ 6 characters, role ∈ {student, teacher},
  optional `studentId` must exist.

Client: `src/services/teacherAdminService.js`,
`src/pages/ManageUsers/ManageUsers.jsx` (teacher-only, gated by `TeacherOnly` and
the server check).

Deployment: the Render service already runs with Firebase Admin credentials for
token verification, so the endpoints work as soon as this branch is deployed
(`GOOGLE_APPLICATION_CREDENTIALS` / `FIREBASE_PROJECT_ID` unchanged). `CLIENT_ORIGIN`
should stay set to the PWA origin so the browser can call the endpoint.

## 3. Teacher notes

* UI: `src/components/TeacherNotes/TeacherNotes.jsx`, mounted in
  `src/pages/FileManagement/FileManagement.jsx` behind a **Files | Notes** tab
  switch (the teacher's file area). It is not rendered for student accounts.
* Data: `src/services/teacherNotesService.js` → `teacherNotes/{noteId}`:
  `studentId`, `teacherId`, `date` (`YYYY-MM-DD`), `content`, `createdAt`,
  `updatedAt`.
* Picker: the existing `students` collection; notes are filtered by student and
  listed newest-first (sorted client-side, so no composite index is needed).
* Notes can be created, edited and deleted by the teacher.
* Access: see the rules section — students get no read access at all, not even to
  notes about themselves.

## 4. Result card

* UI: `src/pages/ResultCards/ResultCards.jsx` (teacher-only route
  `/result-cards`), linked from the teacher landing page.
* Fields: editable heading (defaults to `Nazra Test - <date>`), date, and rows of
  `{ studentName, studentId, marks, remarks }` with add-row / remove-row. Student
  names are suggested from the `students` collection but free text is allowed.
* Save → `resultCards/{cardId}` with `title`, `date`, `teacherId`, `rows`,
  `createdAt`, `updatedAt`. Saved cards are listed below the editor and can be
  loaded back, updated or deleted.
* Print / PDF: **Print / PDF** calls `window.print()`; `@media print` in
  `ResultCards.module.css` hides the buttons and saved list and prints the card as
  a clean white sheet (choose "Save as PDF" in the print dialog).

## 5. Firestore rules

`firestore.rules` (repo root) contains the full reference rule set. The new
blocks are:

```js
function isTeacher() {
  return request.auth != null &&
    get(/databases/$(database)/documents/users/$(request.auth.uid)).data.role == 'teacher';
}

match /teacherNotes/{doc} {
  allow read, write: if isTeacher();
}

match /resultCards/{doc} {
  allow read, write: if isTeacher();
}
```

Messaging, file sharing, student profiles and call documents keep the behaviour
they already had.

Applying them: paste the helper + the two blocks into the project's console rules
(Firestore → Rules), or review the whole `firestore.rules` file and deploy it
with `firebase deploy --only firestore:rules` (the file is wired in
`firebase.json` under `firestore.rules`). Deploying the file replaces the current
console rules, so review the whole file first.

## Test plan

| # | Test | How |
| --- | --- | --- |
| a | Keep-alive during teaching hours | Signed in as the teacher, Mon-Fri 11:00-18:00 PKT, keep the tab visible: Network tab shows a `/health` request at once and then every 12 minutes. Render stays awake (no cold start when a call starts). |
| b | Stop on logout / close | Sign out (or close the tab): no further `/health` requests; the Render service spins down after ~15 minutes. |
| c | Students never ping | Signed in as a student: no `/health` request at all, at any hour. Also verify a teacher outside the window (before 11:00, after 18:00, weekend) sends none. |
| d | Create a student user | Teacher → Manage Users → fill email/password/name, role Student → **Create account**. The account appears in the list and in Firebase Authentication, and `users/{uid}` has `role: "student"` (plus `studentId` when a profile matched). Sign in with it on the student login page. |
| e | Non-teacher calls the endpoint | With a student ID token: `curl -H "Authorization: Bearer <student-token>" https://onlinequran.onrender.com/api/teacher/users` → `403 {"ok":false,"error":"Only teachers can manage accounts."}`. Without a token → 401. |
| f | Notes are teacher-only | Teacher: Files Management → Notes → select a student → save a note (appears in the list, editable/deletable). Student account: the Notes tab/section is not rendered, and a direct read of `teacherNotes` in the console (as the student) is denied. |
| g | Result card round-trip | Teacher → Result Cards → heading + date + a few rows with marks/remarks → **Save result card** → reload the page → the card is in *Saved result cards* → **Load** restores it → **Print / PDF** produces a clean sheet. |
| h | Students cannot read the new collections | In the browser console as a student: `getDocs(collection(db,'teacherNotes'))` and `getDocs(collection(db,'resultCards'))` both fail with `permission-denied`. |
| i | Messaging / file sharing unchanged | Send messages both ways, upload a file, share it, verify the student sees it and the file opens. |

Server tests: `npm --prefix server test` (node:test). Client tests:
`CI=true npx react-scripts test --watchAll=false`.
