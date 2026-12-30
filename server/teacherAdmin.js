// server/teacherAdmin.js
//
// Teacher-only account management endpoints (item 2).
//
// Firebase Admin SDK `createUser()` is the supported way to create accounts
// programmatically: it is not rate limited like the client SDK and it never
// signs the calling teacher out (the client SDK would).
//
// The router is deliberately isolated from the Socket.IO signaling code: it only
// reads/writes the `users` (role) collection and the Auth directory, and every
// route is gated behind `requireTeacher`, which verifies the caller's Firebase
// ID token and then re-reads `users/{uid}.role` from Firestore. Payload identity
// is never trusted.
//
// Mounted by server/index.js at /api/teacher. Dependencies are injected so the
// endpoints can be unit tested without Firebase credentials.

const express = require('express');

const VALID_ROLES = ['student', 'teacher'];
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MIN_PASSWORD_LENGTH = 6;

const asString = value => (typeof value === 'string' ? value.trim() : '');

const errorBody = error => ({ ok: false, error });

const authErrorMessage = error => {
    switch (error?.code) {
        case 'auth/email-already-exists':
            return 'An account with this email already exists.';
        case 'auth/invalid-email':
            return 'The email address is not valid.';
        case 'auth/invalid-password':
            return `The password must be at least ${MIN_PASSWORD_LENGTH} characters.`;
        case 'auth/insufficient-permission':
        case 'auth/internal-error':
            return 'The server could not reach Firebase Authentication. Check the Admin credentials.';
        default:
            return error?.message || 'Unexpected error while creating the account.';
    }
};

const createTeacherAdminRouter = ({ auth, db, roleCollection = 'users', studentCollection = 'students' }) => {
    if (!auth || !db) throw new Error('createTeacherAdminRouter requires the Admin auth and firestore instances');

    const router = express.Router();

    // ---- teacher guard -----------------------------------------------------
    const requireTeacher = async (req, res, next) => {
        try {
            const header = req.headers.authorization || '';
            const match = /^Bearer\s+(.+)$/i.exec(header);
            if (!match) return res.status(401).json(errorBody('Sign in as a teacher to use this endpoint.'));

            let claims;
            try {
                claims = await auth.verifyIdToken(match[1]);
            } catch (error) {
                return res.status(401).json(errorBody('The session has expired. Sign in again.'));
            }

            const userRecord = await db.collection(roleCollection).doc(claims.uid).get();
            const role = userRecord.exists ? userRecord.get('role') : null;
            if (role !== 'teacher') {
                return res.status(403).json(errorBody('Only teachers can manage accounts.'));
            }

            req.caller = { uid: claims.uid, role };
            return next();
        } catch (error) {
            console.error('[TEACHER-ADMIN] Authorization check failed:', error.message);
            return res.status(403).json(errorBody('Only teachers can manage accounts.'));
        }
    };

    // ---- helpers -----------------------------------------------------------
    /** Existing students/{profileId} document ID for a new student account. */
    const resolveStudentProfileId = async (requestedStudentId, email) => {
        if (requestedStudentId) {
            const profile = await db.collection(studentCollection).doc(requestedStudentId).get();
            return profile.exists ? requestedStudentId : null;
        }
        // Best effort: match the login email (or its local part) to the
        // username stored on an existing student profile.
        const candidates = [email, email.split('@')[0]].filter(Boolean);
        for (const candidate of candidates) {
            // eslint-disable-next-line no-await-in-loop
            const snapshot = await db.collection(studentCollection).where('username', '==', candidate).limit(1).get();
            if (!snapshot.empty) return snapshot.docs[0].id;
        }
        return null;
    };

    const serializeUser = (record, roleDoc) => ({
        uid: record.uid,
        email: record.email || null,
        displayName: record.displayName || null,
        disabled: Boolean(record.disabled),
        role: roleDoc?.role || null,
        studentId: roleDoc?.studentId || null,
        createdAt: record.metadata?.creationTime || null,
        lastSignIn: record.metadata?.lastSignInTime || null,
    });

    // ---- GET /api/teacher/users -------------------------------------------
    // Teacher-only list of accounts: email, display name, role, disabled flag.
    router.get('/users', requireTeacher, async (req, res) => {
        try {
            const listing = await auth.listUsers(1000);
            const records = listing?.users || [];

            const roleDocs = new Map();
            if (records.length && typeof db.getAll === 'function') {
                const refs = records.map(record => db.collection(roleCollection).doc(record.uid));
                const snapshots = await db.getAll(...refs);
                snapshots.forEach(snapshot => {
                    if (snapshot.exists) roleDocs.set(snapshot.id, snapshot.data());
                });
            }

            return res.json({
                ok: true,
                users: records
                    .map(record => serializeUser(record, roleDocs.get(record.uid)))
                    .sort((a, b) => String(a.email || '').localeCompare(String(b.email || ''))),
            });
        } catch (error) {
            console.error('[TEACHER-ADMIN] Listing users failed:', error.message);
            return res.status(500).json(errorBody('Could not load the user list.'));
        }
    });

    // ---- POST /api/teacher/users ------------------------------------------
    // Creates the Auth user, writes users/{uid} with the selected role, and
    // rolls the Auth user back if the Firestore write fails.
    router.post('/users', requireTeacher, async (req, res) => {
        const body = req.body || {};
        const email = asString(body.email).toLowerCase();
        const password = typeof body.password === 'string' ? body.password : '';
        const displayName = asString(body.displayName);
        const role = asString(body.role) || 'student';
        const requestedStudentId = asString(body.studentId);

        if (!EMAIL_PATTERN.test(email)) {
            return res.status(400).json(errorBody('Enter a valid email address.'));
        }
        if (password.length < MIN_PASSWORD_LENGTH) {
            return res.status(400).json(errorBody(`The temporary password must be at least ${MIN_PASSWORD_LENGTH} characters.`));
        }
        if (!VALID_ROLES.includes(role)) {
            return res.status(400).json(errorBody('Role must be "student" or "teacher".'));
        }

        let studentProfileId = null;
        if (role === 'student') {
            try {
                studentProfileId = await resolveStudentProfileId(requestedStudentId, email);
            } catch (error) {
                console.error('[TEACHER-ADMIN] Student profile lookup failed:', error.message);
                return res.status(500).json(errorBody('Could not read the student profiles.'));
            }
            if (requestedStudentId && !studentProfileId) {
                return res.status(400).json(errorBody('The selected student profile no longer exists.'));
            }
        }

        let createdUser = null;
        try {
            createdUser = await auth.createUser({
                email,
                password,
                displayName: displayName || undefined,
                emailVerified: false,
                disabled: false,
            });

            const now = new Date().toISOString();
            const roleDoc = {
                role,
                email,
                displayName: displayName || null,
                createdAt: now,
                updatedAt: now,
                createdBy: req.caller.uid,
            };
            if (studentProfileId) roleDoc.studentId = studentProfileId;

            await db.collection(roleCollection).doc(createdUser.uid).set(roleDoc);

            return res.status(201).json({
                ok: true,
                uid: createdUser.uid,
                user: serializeUser(createdUser, roleDoc),
            });
        } catch (error) {
            // Never leave a half-created account behind: no Auth user without a
            // role document (the socket guard and the UI both need the role).
            if (createdUser?.uid) {
                try {
                    await auth.deleteUser(createdUser.uid);
                } catch (cleanupError) {
                    console.error('[TEACHER-ADMIN] Rollback failed for', createdUser.uid, cleanupError.message);
                }
            }
            console.error('[TEACHER-ADMIN] Creating user failed:', error.message);
            return res
                .status(error?.code === 'auth/email-already-exists' ? 409 : 500)
                .json(errorBody(authErrorMessage(error)));
        }
    });

    // ---- PATCH /api/teacher/users/:uid ------------------------------------
    // Enable/disable an account (Admin SDK updateUser).
    router.patch('/users/:uid', requireTeacher, async (req, res) => {
        const { uid } = req.params;
        const { disabled } = req.body || {};

        if (typeof disabled !== 'boolean') {
            return res.status(400).json(errorBody('`disabled` must be true or false.'));
        }
        if (uid === req.caller.uid) {
            return res.status(400).json(errorBody('You cannot disable your own teacher account.'));
        }

        try {
            const updated = await auth.updateUser(uid, { disabled });

            // Mirror the flag into the role document for the in-app list.
            const roleRef = db.collection(roleCollection).doc(uid);
            const roleSnapshot = await roleRef.get();
            if (roleSnapshot.exists) {
                await roleRef.update({ disabled, updatedAt: new Date().toISOString() });
            }

            return res.json({ ok: true, user: { uid: updated.uid, disabled: Boolean(updated.disabled) } });
        } catch (error) {
            if (error?.code === 'auth/user-not-found') {
                return res.status(404).json(errorBody('That account no longer exists.'));
            }
            console.error('[TEACHER-ADMIN] Updating user failed:', error.message);
            return res.status(500).json(errorBody(authErrorMessage(error)));
        }
    });

    return router;
};

module.exports = { createTeacherAdminRouter, MIN_PASSWORD_LENGTH, VALID_ROLES };
