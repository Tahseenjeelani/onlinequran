# Signaling server deployment and call verification

## Identity/role requirements

The signaling endpoint verifies Firebase Authentication ID tokens; it never trusts a `role` or user ID sent in a Socket.IO event. Configure Firebase Admin credentials on the server using Application Default Credentials (or `GOOGLE_APPLICATION_CREDENTIALS` pointing at a service-account JSON file). Never commit that key.

Each Firebase Auth UID must have a Firestore document at `users/{uid}` with `role: "teacher"` or `role: "student"`. For a student whose existing `students/{studentId}` profile ID is not the Firebase UID, set `studentId` in `users/{uid}` to that profile document ID. Teacher-selected profile IDs are resolved against this mapping. `AUTH_USER_COLLECTION` may override `users` if the role records live in another collection.

Existing accounts created by the former username/password-in-Firestore flow must be migrated to Firebase Authentication and linked to a role record. The login forms now use Firebase email/password authentication and verify this record. The Socket.IO server deliberately rejects sessions without a valid ID token or a valid database role.

## Teacher-only account endpoints

The same Render service exposes three REST endpoints under `/api/teacher` (plus
`GET /health` for the client keep-alive). They are implemented in
`teacherAdmin.js` and use the Firebase Admin SDK that is already initialized for
call authentication. They do not touch the Socket.IO call logic.

| Endpoint | Body | Result |
| --- | --- | --- |
| `GET /api/teacher/users` | — | `{ ok, users: [{ uid, email, displayName, role, studentId, disabled, createdAt, lastSignIn }] }` |
| `POST /api/teacher/users` | `{ email, password, displayName?, role?: 'student'\|'teacher', studentId? }` | `201 { ok, uid, user }` — Admin SDK `createUser`, then `users/{uid}` role document |
| `PATCH /api/teacher/users/:uid` | `{ disabled: boolean }` | `{ ok, user: { uid, disabled } }` — Admin SDK `updateUser(uid, { disabled })` |

Every route requires `Authorization: Bearer <Firebase ID token>`; the token is
verified with `verifyIdToken` and the caller must have
`users/{uid}.role === 'teacher'` (re-read from Firestore on every request).
Missing/invalid token → 401, non-teacher → 403.

Notes:

* Accounts are never created from the browser: the client SDK would sign the
  teacher out. The temporary password is sent only to this endpoint.
* If the Firestore role write fails after `createUser`, the Auth user is deleted
  again so no account exists without a role.
* Students optionally get `studentId` (an existing `students/{profileId}`), taken
  from the request or matched by `username` = email / email local part.
* Required environment: the same Admin credentials as the signaling service
  (`GOOGLE_APPLICATION_CREDENTIALS` or Application Default Credentials), plus
  `FIREBASE_PROJECT_ID`/`AUTH_USER_COLLECTION` if they differ from the defaults.
* `cors()` is already permissive, so the PWA origin can call these endpoints.

## Local startup

Local configuration lives in two gitignored files (copy the committed templates if setting up a fresh clone):

- `server/.env` (template: `server/.env.example`) — sets `GOOGLE_APPLICATION_CREDENTIALS` and `PORT` (loaded automatically by `dotenv`).
- `.env` at the repo root (template: `.env.example`) — sets `REACT_APP_SIGNALING_SERVER=http://localhost:5000`.

`.env` files are gitignored so credentials stay local; only the `.env.example` templates are committed.

Start the signaling server and client in two separate terminals with no manual environment variables:

```bash
npm --prefix server start
npm start
```

For production deployments, set `PORT` as needed and set `CLIENT_ORIGIN` to the deployed PWA origin (development default remains permissive for local testing). Set `REACT_APP_SIGNALING_SERVER` in the PWA build to the HTTPS signaling server URL. Browser camera/microphone access also requires HTTPS (localhost is allowed for development).

## Call protocol / test plan

1. **Server-side student initiation rejection:** connect with a student Firebase ID token; emit `call-initiate` with any student ID and assert the ack and `call-rejected` both contain `{ allowed: false, reason: 'students cannot initiate calls' }`. Confirm the server log contains `Rejected call-initiate from student`. Repeat for the `call-request` alias. A client-supplied `role: "teacher"` has no effect because it is never read.
2. **Teacher-to-student end-to-end:** sign in using separate teacher and student Firebase Auth accounts, with corresponding `users/{uid}.role` docs. Keep the student panel connected and teacher selects that student's profile, clicks Start Session; assert room state `ringing`, student gets Join, then the server adds both authenticated sockets to the teacher-keyed room. Verify offer → answer → ICE candidate logs target the opposite participant socket IDs and both peers reach `connectionState: connected`.
3. **Media controls:** student clicks mute and video toggle. Verify tracks' `enabled` states change and the teacher receives `media-state` showing the new audio/video flags. Student's visible controls are Join before admission and Mute, Video toggle, Leave during the call; there is no initiate control. Student end uses `leave-call`; teacher can terminate with `end-call`.
4. **State changes:** assert ringing → connecting on Join → connected on peer connection success. Exercise camera permission denial, a peer disconnect, and a rejected Join; these must produce a visible failed/disconnected/ended state instead of an indefinite Connecting state.
5. **Regression:** verify direct messaging, file sharing, and file viewing on teacher and student panels; their data/UI code was not changed. Only the four call socket initialization lines were updated to stop sending client-asserted identity.

## NAT limitation

The peer connection uses Google's free public STUN servers (`stun:stun.l.google.com:19302`, `stun:stun2.l.google.com:19302`). STUN alone cannot guarantee a path through symmetric NAT or restrictive firewalls. If real network tests show persistent ICE `failed` between such networks, optionally deploy a self-hosted Coturn TURN relay and add its ICE URL/credentials from protected server configuration. No paid calling service is included.
