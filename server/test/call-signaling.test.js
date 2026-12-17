const assert = require('node:assert/strict');
const { once } = require('node:events');
const { test } = require('node:test');
const { io: createClient } = require('socket.io-client');
const Module = require('node:module');

const waitForEvent = (socket, event, timeoutMs = 3000) => new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
        socket.off(event, handler);
        reject(new Error(`Timed out waiting for ${event}`));
    }, timeoutMs);
    const handler = payload => {
        clearTimeout(timer);
        resolve(payload);
    };
    socket.once(event, handler);
});

const emitWithAck = (socket, event, payload) => new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Timed out waiting for ${event} acknowledgement`)), 3000);
    socket.emit(event, payload, response => {
        clearTimeout(timer);
        resolve(response);
    });
});

const makeFakeFirebase = () => {
    const users = new Map([
        ['teacher-uid', { role: 'teacher' }],
        ['student-uid', { role: 'student' }],
    ]);
    const db = {
        collection(name) {
            assert.equal(name, 'users');
            return {
                doc(uid) {
                    return {
                        get: async () => {
                            const record = users.get(uid);
                            return { exists: !!record, get: field => record?.[field] };
                        },
                    };
                },
                where(field, _operator, value) {
                    return {
                        limit() {
                            return {
                                get: async () => ({
                                    empty: ![...users.entries()].some(([, record]) => record[field] === value),
                                    docs: [...users.entries()]
                                        .filter(([, record]) => record[field] === value)
                                        .map(([id, record]) => ({ id, get: key => record[key] })),
                                }),
                            };
                        },
                    };
                },
            };
        },
    };
    const auth = {
        verifyIdToken: async token => {
            if (!users.has(token)) throw new Error('invalid mocked token');
            return { uid: token };
        },
    };
    const admin = {
        apps: [],
        credential: { applicationDefault: () => ({ mocked: true }) },
        initializeApp() { this.apps.push({}); },
        firestore: () => db,
        auth: () => auth,
    };
    return { admin, auth, db };
};

const loadSignalingServerWithMockedAdmin = admin => {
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

const connect = async (url, token) => {
    const socket = createClient(url, { auth: { idToken: token }, reconnection: false, timeout: 3000 });
    await new Promise((resolve, reject) => {
        socket.once('connect', resolve);
        socket.once('connect_error', reject);
    });
    return socket;
};

test('authenticated one-to-one call protocol guards roles, sequences Join, relays signals, and cleans up', async t => {
    const fakeFirebase = makeFakeFirebase();
    const signaling = loadSignalingServerWithMockedAdmin(fakeFirebase.admin);
    t.after(async () => {
        await new Promise(resolve => signaling.io.close(resolve));
    });
    signaling.server.listen(0, '127.0.0.1');
    await once(signaling.server, 'listening');
    const url = `http://127.0.0.1:${signaling.server.address().port}`;
    const student = await connect(url, 'student-uid');
    const teacher = await connect(url, 'teacher-uid');
    t.after(() => {
        student.disconnect();
        teacher.disconnect();
    });

    const rejectedEvent = waitForEvent(student, 'call-rejected');
    const rejectedAck = await emitWithAck(student, 'call-initiate', {
        studentId: 'student-uid', role: 'teacher', userId: 'teacher-uid',
    });
    assert.deepEqual(rejectedAck, { allowed: false, reason: 'students cannot initiate calls' });
    assert.deepEqual(await rejectedEvent, rejectedAck);

    const incomingCallEvent = waitForEvent(student, 'incoming-call');
    const ringingEvent = waitForEvent(teacher, 'call-state');
    const created = await emitWithAck(teacher, 'call-initiate', { studentId: 'student-uid' });
    assert.deepEqual(created, { allowed: true, roomId: 'call:teacher-uid', state: 'ringing' });
    assert.deepEqual(await ringingEvent, { state: 'ringing', roomId: 'call:teacher-uid' });
    assert.deepEqual(await incomingCallEvent, {
        teacherId: 'teacher-uid', roomId: 'call:teacher-uid', state: 'ringing',
    });

    // A premature offer is not forwarded. The student must join first.
    let prematureOfferCount = 0;
    student.on('offer', () => { prematureOfferCount += 1; });
    teacher.emit('offer', { offer: { type: 'offer', sdp: 'before-join' } });
    await new Promise(resolve => setTimeout(resolve, 25));
    assert.equal(prematureOfferCount, 0);

    const teacherJoined = waitForEvent(teacher, 'call-joined');
    const joinedState = waitForEvent(student, 'call-state');
    const joined = await emitWithAck(student, 'join-call', { teacherId: 'teacher-uid' });
    assert.deepEqual(joined, { allowed: true, roomId: 'call:teacher-uid', state: 'connecting' });
    assert.equal((await teacherJoined).studentId, 'student-uid');
    assert.equal((await joinedState).state, 'connecting');

    const offerReceived = waitForEvent(student, 'offer');
    teacher.emit('offer', { offer: { type: 'offer', sdp: 'teacher-offer' } });
    assert.deepEqual(await offerReceived, { type: 'offer', sdp: 'teacher-offer' });

    const answerReceived = waitForEvent(teacher, 'answer');
    student.emit('answer', { answer: { type: 'answer', sdp: 'student-answer' } });
    assert.deepEqual(await answerReceived, { type: 'answer', sdp: 'student-answer' });

    const teacherIceReceived = waitForEvent(student, 'ice-candidate');
    teacher.emit('ice-candidate', { candidate: 'teacher-candidate', sdpMid: '0' });
    assert.deepEqual(await teacherIceReceived, { candidate: 'teacher-candidate', sdpMid: '0' });

    const studentIceReceived = waitForEvent(teacher, 'ice-candidate');
    student.emit('ice-candidate', { candidate: 'student-candidate', sdpMid: '0' });
    assert.deepEqual(await studentIceReceived, { candidate: 'student-candidate', sdpMid: '0' });

    const ended = waitForEvent(teacher, 'call-ended');
    student.disconnect();
    assert.deepEqual(await ended, { reason: 'participant-disconnected' });
    // If the room remained in the teacher map this would reject as already active.
    assert.deepEqual(await emitWithAck(teacher, 'call-initiate', { studentId: 'student-uid' }), {
        allowed: false, reason: 'student is offline',
    });
});
