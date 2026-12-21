require('dotenv').config();
const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const cors = require('cors');
const admin = require('firebase-admin');

if (!admin.apps.length) {
    // Use Application Default Credentials (recommended) or GOOGLE_APPLICATION_CREDENTIALS.
    const creds = process.env.GOOGLE_APPLICATION_CREDENTIALS;
    let credential;

    if (creds && creds.trim().startsWith('{')) {
        // Render: env var contains JSON content
        const serviceAccount = JSON.parse(creds);
        credential = admin.credential.cert(serviceAccount);
    } else {
        // Local: env var is a file path, or ADC is available
        credential = admin.credential.applicationDefault();
    }


    const creds = process.env.GOOGLE_APPLICATION_CREDENTIALS;
    let credential;

    if (creds && creds.trim().startsWith('{')) {
        // Render / cloud: env var holds the service account JSON content
        const serviceAccount = JSON.parse(creds);
        credential = admin.credential.cert(serviceAccount);
    } else {
        // Local: env var is a file path, or Application Default Credentials are available
        credential = admin.credential.applicationDefault();
    }

    admin.initializeApp({
        credential,
        projectId: process.env.FIREBASE_PROJECT_ID || 'quranpwa',
    });
}
const db = admin.firestore();
const auth = admin.auth();
const ROLE_COLLECTION = process.env.AUTH_USER_COLLECTION || 'users';

const app = express();
app.use(cors());
const server = http.createServer(app);
const io = new Server(server, {
    cors: { origin: process.env.CLIENT_ORIGIN || '*', methods: ['GET', 'POST'] }
});
const PORT = process.env.PORT || 5000;

// The role is loaded from Firestore only after verifying a Firebase ID token.
// Never accept userId/role supplied in a Socket.IO event as identity.
io.use(async (socket, next) => {
    try {
        const idToken = socket.handshake.auth?.idToken;
        if (!idToken) return next(new Error('authentication required'));
        const claims = await auth.verifyIdToken(idToken);
        const userDoc = await db.collection(ROLE_COLLECTION).doc(claims.uid).get();
        const role = userDoc.exists ? userDoc.get('role') : null;
        if (!['teacher', 'student'].includes(role)) return next(new Error('role not found'));
        socket.data.uid = claims.uid;
        socket.data.role = role;
        next();
    } catch (error) {
        console.error('[AUTH] Socket authentication failed:', error.message);
        next(new Error('authentication failed'));
    }
});

// One active teacher-keyed call room at a time; peer signaling is always routed
// to the opposite participant's authenticated socket id, never a payload target.
const callsByTeacher = new Map();
const callsBySocket = new Map();
const emitCallState = (call, state) => {
    call.state = state;
    io.to(call.teacherSocketId).emit('call-state', { state, roomId: call.roomId });
    if (call.studentSocketId) io.to(call.studentSocketId).emit('call-state', { state, roomId: call.roomId });
};
const endRoom = (call, reason = 'ended') => {
    if (!call) return;
    io.to(call.teacherSocketId).emit('call-ended', { reason });
    if (call.studentSocketId) io.to(call.studentSocketId).emit('call-ended', { reason });
    callsByTeacher.delete(call.teacherId);
    callsBySocket.delete(call.teacherSocketId);
    if (call.studentSocketId) callsBySocket.delete(call.studentSocketId);
    if (call.ringTimer) clearTimeout(call.ringTimer);
    call.state = 'ended';
};
const rejectInitiation = (socket, ack) => {
    const response = { allowed: false, reason: 'students cannot initiate calls' };
    console.warn(`[CALL] Rejected call-initiate from student ${socket.data.uid} (${socket.id})`);
    if (typeof ack === 'function') ack(response);
    socket.emit('call-rejected', response);
};

io.on('connection', (socket) => {
    const { uid, role } = socket.data;
    socket.join(`user:${uid}`);
    console.log(`[SOCKET] authenticated ${uid} (${role}) socket=${socket.id}`);
    socket.emit('socket-ready', { uid, role });

    const initiateCall = async ({ studentId } = {}, ack) => {
        if (role === 'student') return rejectInitiation(socket, ack);
        if (role !== 'teacher' || !studentId || studentId === uid) {
            if (typeof ack === 'function') ack({ allowed: false, reason: 'invalid call request' });
            return;
        }
        if (callsByTeacher.has(uid)) {
            if (typeof ack === 'function') ack({ allowed: false, reason: 'teacher already has an active call' });
            return;
        }
        try {
            let studentAuthUid = studentId;
            let studentDoc = await db.collection(ROLE_COLLECTION).doc(studentId).get();
            if (!studentDoc.exists || studentDoc.get('role') !== 'student') {
                const mappedUsers = await db.collection(ROLE_COLLECTION)
                    .where('studentId', '==', studentId)
                    .limit(1).get();
                if (mappedUsers.empty || mappedUsers.docs[0].get('role') !== 'student') {
                    if (typeof ack === 'function') ack({ allowed: false, reason: 'student not found' });
                    return;
                }
                studentDoc = mappedUsers.docs[0];
                studentAuthUid = studentDoc.id;
            }
            const sockets = await io.in(`user:${studentAuthUid}`).fetchSockets();
            const studentSocket = sockets.find(candidate => candidate.data.role === 'student');
            if (!studentSocket) {
                if (typeof ack === 'function') ack({ allowed: false, reason: 'student is offline' });
                return;
            }
            const roomId = `call:${uid}`;
            const call = {
                roomId, teacherId: uid, studentId: studentAuthUid,
                teacherSocketId: socket.id, studentSocketId: null,
                state: 'ringing'
            };
            call.ringTimer = setTimeout(() => {
                if (call.state === 'ringing') endRoom(call, 'no-answer');
            }, Number(process.env.CALL_RING_TIMEOUT_MS) || 60000);
            callsByTeacher.set(uid, call);
            callsBySocket.set(socket.id, call);
            io.to(studentSocket.id).emit('incoming-call', { teacherId: uid, roomId, state: call.state });
            socket.emit('call-state', { state: call.state, roomId });
            console.log(`[CALL] room=${roomId} state=ringing teacher=${socket.id} student=${studentSocket.id}`);
            if (typeof ack === 'function') ack({ allowed: true, roomId, state: call.state });
        } catch (error) {
            console.error('[CALL] Failed to initiate call:', error);
            if (typeof ack === 'function') ack({ allowed: false, reason: 'server error' });
        }
    };
    socket.on('call-initiate', initiateCall);
    socket.on('call-request', initiateCall); // Alias retained and guarded identically.

    socket.on('join-call', async ({ teacherId } = {}, ack) => {
        const call = callsByTeacher.get(teacherId);
        if (role !== 'student' || !call || call.studentId !== uid || call.state !== 'ringing') {
            if (typeof ack === 'function') ack({ allowed: false, reason: 'no ringing call for this student' });
            socket.emit('join-rejected', { reason: 'no ringing call for this student' });
            return;
        }
        call.studentSocketId = socket.id;
        if (call.ringTimer) clearTimeout(call.ringTimer);
        callsBySocket.set(socket.id, call);
        socket.join(call.roomId);
        const teacherSocket = io.sockets.sockets.get(call.teacherSocketId);
        if (teacherSocket) teacherSocket.join(call.roomId);
        emitCallState(call, 'connecting');
        io.to(call.teacherSocketId).emit('call-joined', { roomId: call.roomId, studentId: uid });
        socket.emit('call-joined', { roomId: call.roomId, teacherId });
        console.log(`[CALL] room=${call.roomId} student joined socket=${socket.id}`);
        if (typeof ack === 'function') ack({ allowed: true, roomId: call.roomId, state: call.state });
    });

    const relay = (event, allowedRole) => (payload = {}) => {
        const call = callsBySocket.get(socket.id);
        if (!call || call.state === 'ended' || (allowedRole && role !== allowedRole)) {
            console.warn(`[CALL] blocked ${event} from ${uid} (${role})`);
            return;
        }
        const targetSocketId = socket.id === call.teacherSocketId ? call.studentSocketId : call.teacherSocketId;
        if (!targetSocketId) return;
        console.log(`[CALL] ${event} room=${call.roomId} ${socket.id} -> ${targetSocketId}`);
        io.to(targetSocketId).emit(event, payload[event] || payload);
    };
    socket.on('offer', relay('offer', 'teacher'));
    socket.on('answer', relay('answer', 'student'));
    socket.on('ice-candidate', relay('ice-candidate'));
    socket.on('media-state', relay('media-state'));
    socket.on('peer-call-state', ({ state } = {}) => {
        const call = callsBySocket.get(socket.id);
        if (!call || !['connected', 'failed', 'disconnected'].includes(state)) return;
        emitCallState(call, state);
    });

    socket.on('end-call', () => {
        const call = callsBySocket.get(socket.id);
        if (call && socket.id === call.teacherSocketId) endRoom(call, 'teacher-ended');
    });
    socket.on('leave-call', () => {
        const call = callsBySocket.get(socket.id);
        if (!call || role !== 'student' || socket.id !== call.studentSocketId) return;
        io.to(call.teacherSocketId).emit('student-left');
        endRoom(call, 'student-left');
    });
    socket.on('decline-call', ({ teacherId } = {}) => {
        const call = callsByTeacher.get(teacherId);
        if (role === 'student' && call?.studentId === uid && call.state === 'ringing') endRoom(call, 'student-declined');
    });

    socket.on('disconnect', (reason) => {
        console.log(`[SOCKET] disconnected ${uid} (${role}) reason=${reason}`);
        const call = callsBySocket.get(socket.id);
        if (call) endRoom(call, 'participant-disconnected');
    });
});

if (require.main === module) {
    server.listen(PORT, '0.0.0.0', () => console.log(`Signaling server running on port ${PORT}`));
}

module.exports = { app, server, io };
