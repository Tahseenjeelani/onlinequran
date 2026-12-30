// server/test/teacher-admin.test.js
//
// Item 2 verification: the teacher-only account endpoints on the signaling
// server. The real index.js is loaded with a mocked firebase-admin (same
// harness as call-signaling.test.js), so the mounting path, the JSON body
// parser and the router are all exercised over HTTP.

const assert = require('node:assert/strict');
const { once } = require('node:events');
const { test } = require('node:test');
const Module = require('node:module');

const TEACHER_TOKEN = 'teacher-token';
const STUDENT_TOKEN = 'student-token';

const makeFakeFirebase = () => {
    const users = new Map([
        ['teacher-uid', { role: 'teacher', email: 'teacher@example.com' }],
        ['student-uid', { role: 'student' }],
    ]);
    const students = new Map([['profile-1', { username: 'ali.khan' }]]);
    const writes = [];
    const authCalls = { createUser: [], deleteUser: [], updateUser: [] };
    const state = { failRoleWrite: false };

    const makeDocRef = (collection, id, store) => ({
        id,
        async get() {
            const record = store.get(id);
            return { id, exists: !!record, get: field => record?.[field], data: () => record };
        },
        async set(data) {
            if (collection === 'users' && state.failRoleWrite) throw new Error('firestore unavailable');
            store.set(id, { ...data });
            writes.push({ collection, id, data });
        },
        async update(data) {
            store.set(id, { ...(store.get(id) || {}), ...data });
            writes.push({ collection, id, data });
        },
    });

    const db = {
        collection(name) {
            const store = name === 'students' ? students : users;
            return {
                doc: id => makeDocRef(name, id, store),
                where(field, _operator, value) {
                    return {
                        limit() {
                            return {
                                get: async () => {
                                    const matches = [...store.entries()].filter(([, record]) => record[field] === value);
                                    return {
                                        empty: matches.length === 0,
                                        docs: matches.map(([id, record]) => ({
                                            id,
                                            get: key => record[key],
                                            data: () => record,
                                        })),
                                    };
                                },
                            };
                        },
                    };
                },
            };
        },
        async getAll(...refs) {
            return Promise.all(refs.map(ref => ref.get()));
        },
    };

    const auth = {
        async verifyIdToken(token) {
            if (token === TEACHER_TOKEN) return { uid: 'teacher-uid' };
            if (token === STUDENT_TOKEN) return { uid: 'student-uid' };
            throw Object.assign(new Error('invalid token'), { code: 'auth/argument-error' });
        },
        async createUser(payload) {
            authCalls.createUser.push(payload);
            if (payload.email === 'taken@example.com') {
                throw Object.assign(new Error('email exists'), { code: 'auth/email-already-exists' });
            }
            return {
                uid: 'new-user-uid',
                email: payload.email,
                displayName: payload.displayName || null,
                disabled: false,
                metadata: { creationTime: '2026-12-26T00:00:00.000Z', lastSignInTime: null },
            };
        },
        async deleteUser(uid) {
            authCalls.deleteUser.push(uid);
        },
        async updateUser(uid, payload) {
            authCalls.updateUser.push({ uid, payload });
            return { uid, disabled: payload.disabled };
        },
        async listUsers() {
            return {
                users: [
                    { uid: 'teacher-uid', email: 'teacher@example.com', displayName: 'Teacher', disabled: false, metadata: {} },
                    { uid: 'student-uid', email: 'student@example.com', displayName: 'Student', disabled: true, metadata: {} },
                ],
            };
        },
    };

    const admin = {
        apps: [],
        credential: { applicationDefault: () => ({ mocked: true }) },
        initializeApp() { this.apps.push({}); },
        firestore: () => db,
        auth: () => auth,
    };

    return { admin, auth, db, authCalls, writes, state, users };
};

const loadServerWithMockedAdmin = admin => {
    const originalLoad = Module._load;
    Module._load = function (request, parent, isMain) {
        if (request === 'firebase-admin') return admin;
        return originalLoad.call(this, request, parent, isMain);
    };
    try {
        delete require.cache[require.resolve('../index')];
        return require('../index');
    } finally {
        Module._load = originalLoad;
    }
};

const startServer = async (t, fake) => {
    const instance = loadServerWithMockedAdmin(fake.admin);
    t.after(async () => {
        await new Promise(resolve => instance.io.close(resolve));
    });
    instance.server.listen(0, '127.0.0.1');
    await once(instance.server, 'listening');
    return `http://127.0.0.1:${instance.server.address().port}`;
};

const request = (baseUrl, path, { method = 'GET', token, body } = {}) =>
    fetch(`${baseUrl}${path}`, {
        method,
        headers: {
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
            ...(body ? { 'Content-Type': 'application/json' } : {}),
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
    });

test('health endpoint answers for the client keep-alive', async t => {
    const fake = makeFakeFirebase();
    const baseUrl = await startServer(t, fake);

    const response = await request(baseUrl, '/health');
    assert.equal(response.status, 200);
    assert.equal((await response.json()).ok, true);
});

test('account endpoints reject anonymous and student callers', async t => {
    const fake = makeFakeFirebase();
    const baseUrl = await startServer(t, fake);

    const anonymous = await request(baseUrl, '/api/teacher/users');
    assert.equal(anonymous.status, 401);

    const student = await request(baseUrl, '/api/teacher/users', { token: STUDENT_TOKEN });
    assert.equal(student.status, 403);
    assert.match((await student.json()).error, /Only teachers/i);

    const badToken = await request(baseUrl, '/api/teacher/users', { token: 'nope' });
    assert.equal(badToken.status, 401);

    // Nothing was created for any of the rejected callers.
    assert.equal(fake.authCalls.createUser.length, 0);
});

test('teacher creates a student account with a role document and mapped profile id', async t => {
    const fake = makeFakeFirebase();
    const baseUrl = await startServer(t, fake);

    const response = await request(baseUrl, '/api/teacher/users', {
        method: 'POST',
        token: TEACHER_TOKEN,
        body: {
            email: 'ali.khan@example.com',
            password: 'secret123',
            displayName: 'Ali Khan',
            role: 'student',
        },
    });

    assert.equal(response.status, 201);
    const payload = await response.json();
    assert.equal(payload.ok, true);
    assert.equal(payload.uid, 'new-user-uid');
    assert.equal(payload.user.role, 'student');
    assert.equal(payload.user.studentId, 'profile-1');

    // Admin SDK createUser (never the client SDK) with the temporary password.
    assert.equal(fake.authCalls.createUser.length, 1);
    assert.deepEqual(fake.authCalls.createUser[0], {
        email: 'ali.khan@example.com',
        password: 'secret123',
        displayName: 'Ali Khan',
        emailVerified: false,
        disabled: false,
    });

    const roleWrite = fake.writes.find(write => write.collection === 'users' && write.id === 'new-user-uid');
    assert.ok(roleWrite, 'users/{uid} document written');
    assert.equal(roleWrite.data.role, 'student');
    assert.equal(roleWrite.data.studentId, 'profile-1');
    assert.equal(roleWrite.data.createdBy, 'teacher-uid');
});

test('teacher can create another teacher account', async t => {
    const fake = makeFakeFirebase();
    const baseUrl = await startServer(t, fake);

    const response = await request(baseUrl, '/api/teacher/users', {
        method: 'POST',
        token: TEACHER_TOKEN,
        body: { email: 'second.teacher@example.com', password: 'secret123', role: 'teacher' },
    });

    assert.equal(response.status, 201);
    const roleWrite = fake.writes.find(write => write.id === 'new-user-uid');
    assert.equal(roleWrite.data.role, 'teacher');
    assert.equal(roleWrite.data.studentId, undefined);
});

test('invalid payloads are rejected before touching Firebase Auth', async t => {
    const fake = makeFakeFirebase();
    const baseUrl = await startServer(t, fake);

    const badEmail = await request(baseUrl, '/api/teacher/users', {
        method: 'POST', token: TEACHER_TOKEN, body: { email: 'not-an-email', password: 'secret123' },
    });
    assert.equal(badEmail.status, 400);

    const shortPassword = await request(baseUrl, '/api/teacher/users', {
        method: 'POST', token: TEACHER_TOKEN, body: { email: 'ok@example.com', password: '123' },
    });
    assert.equal(shortPassword.status, 400);

    const badRole = await request(baseUrl, '/api/teacher/users', {
        method: 'POST', token: TEACHER_TOKEN, body: { email: 'ok@example.com', password: 'secret123', role: 'admin' },
    });
    assert.equal(badRole.status, 400);

    assert.equal(fake.authCalls.createUser.length, 0);
});

test('a duplicate email surfaces as a conflict', async t => {
    const fake = makeFakeFirebase();
    const baseUrl = await startServer(t, fake);

    const response = await request(baseUrl, '/api/teacher/users', {
        method: 'POST', token: TEACHER_TOKEN, body: { email: 'taken@example.com', password: 'secret123' },
    });

    assert.equal(response.status, 409);
    assert.match((await response.json()).error, /already exists/i);
});

test('the created Auth user is rolled back when the role document cannot be written', async t => {
    const fake = makeFakeFirebase();
    fake.state.failRoleWrite = true;
    const baseUrl = await startServer(t, fake);

    const response = await request(baseUrl, '/api/teacher/users', {
        method: 'POST', token: TEACHER_TOKEN, body: { email: 'rollback@example.com', password: 'secret123' },
    });

    assert.equal(response.status, 500);
    assert.deepEqual(fake.authCalls.deleteUser, ['new-user-uid']);
});

test('teacher lists accounts with their roles', async t => {
    const fake = makeFakeFirebase();
    const baseUrl = await startServer(t, fake);

    const response = await request(baseUrl, '/api/teacher/users', { token: TEACHER_TOKEN });
    assert.equal(response.status, 200);

    const { users } = await response.json();
    const teacher = users.find(user => user.uid === 'teacher-uid');
    const student = users.find(user => user.uid === 'student-uid');
    assert.equal(teacher.role, 'teacher');
    assert.equal(student.role, 'student');
    assert.equal(student.disabled, true);
});

test('teacher can disable and enable an account, but not itself', async t => {
    const fake = makeFakeFirebase();
    const baseUrl = await startServer(t, fake);

    const disabled = await request(baseUrl, '/api/teacher/users/student-uid', {
        method: 'PATCH', token: TEACHER_TOKEN, body: { disabled: true },
    });
    assert.equal(disabled.status, 200);
    assert.deepEqual(fake.authCalls.updateUser[0], { uid: 'student-uid', payload: { disabled: true } });
    assert.equal(fake.users.get('student-uid').disabled, true);

    const enabled = await request(baseUrl, '/api/teacher/users/student-uid', {
        method: 'PATCH', token: TEACHER_TOKEN, body: { disabled: false },
    });
    assert.equal(enabled.status, 200);
    assert.equal(fake.users.get('student-uid').disabled, false);

    const self = await request(baseUrl, '/api/teacher/users/teacher-uid', {
        method: 'PATCH', token: TEACHER_TOKEN, body: { disabled: true },
    });
    assert.equal(self.status, 400);

    const badBody = await request(baseUrl, '/api/teacher/users/student-uid', {
        method: 'PATCH', token: TEACHER_TOKEN, body: { disabled: 'yes' },
    });
    assert.equal(badBody.status, 400);
});
