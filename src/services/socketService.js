import { io } from 'socket.io-client';
import { getAuth } from 'firebase/auth';
import { app } from '../firebase';

const SOCKET_URL = process.env.REACT_APP_SIGNALING_SERVER || window.location.origin;

class SocketService {
    constructor() {
        this.socket = null;
        this.connecting = null;
        this.listeners = new Map();
    }

    async connect() {
        if (this.socket?.connected) return this.socket;
        if (this.connecting) return this.connecting;
        this.connecting = (async () => {
            // Firebase restores the persisted session asynchronously right after
            // a reload. Wait for that first, otherwise a reload (or a memory
            // wake-up) looks like "no user" for a few hundred milliseconds and
            // the socket never authenticates.
            const auth = getAuth(app);
            if (typeof auth.authStateReady === 'function') await auth.authStateReady();
            const user = auth.currentUser;
            if (!user) throw new Error('Sign in with Firebase Authentication before starting or joining calls.');
            await user.getIdToken();
            const resolveAuth = async callback => {
                try {
                    const activeUser = getAuth(app).currentUser;
                    if (!activeUser) return callback({});
                    callback({ idToken: await activeUser.getIdToken() });
                } catch (error) {
                    console.error('[CALL] Failed to refresh Firebase ID token:', error);
                    callback({});
                }
            };
            if (!this.socket) {
                this.socket = io(SOCKET_URL, {
                    autoConnect: false,
                    auth: resolveAuth,
                    transports: ['websocket', 'polling']
                });
                // If WebSocket-first fails (e.g. a network that only allows polling),
                // revert to the default polling-first order and let Socket.IO retry.
                this.socket.on('connect_error', () => {
                    if (this.socket && this.socket.io?.opts) {
                        this.socket.io.opts.transports = ['polling', 'websocket'];
                    }
                });
                this.listeners.forEach((callbacks, event) => callbacks.forEach(callback => this.socket.on(event, callback)));
            } else {
                this.socket.auth = resolveAuth;
            }
            this.socket.connect();
            await new Promise((resolve, reject) => {
                const timeout = setTimeout(() => reject(new Error('Signaling server connection timed out.')), 60000);
                this.socket.once('connect', () => { clearTimeout(timeout); resolve(); });
                this.socket.once('connect_error', error => { clearTimeout(timeout); reject(error); });
            });
            return this.socket;
        })().finally(() => { this.connecting = null; });
        return this.connecting;
    }

    disconnect() {
        if (this.socket) {
            this.socket.disconnect();
            this.socket = null;
        }
    }

    emit(event, data, ack) {
        if (this.socket?.connected) this.socket.emit(event, data, ack);
        else if (typeof ack === 'function') ack({ allowed: false, reason: 'signaling socket is not connected' });
    }

    on(event, callback) {
        if (!this.listeners.has(event)) this.listeners.set(event, new Set());
        this.listeners.get(event).add(callback);
        if (this.socket) this.socket.on(event, callback);
    }

    off(event, callback) {
        this.listeners.get(event)?.delete(callback);
        if (this.socket && callback) this.socket.off(event, callback);
        else if (this.socket) this.socket.off(event);
    }

    getInstance() {
        return this.socket;
    }
}

export const socketService = new SocketService();