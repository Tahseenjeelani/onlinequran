import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { auth } from '../firebase';
import { useWebRTC } from '../hooks/useWebRTC';
import { socketService } from '../services/socketService';

// How often the client checks that the signaling socket is still authenticated.
// A sleeping Render instance or a flaky mobile network drops the socket; the
// client re-auths with the persisted Firebase ID token without a new login.
const RECONNECT_CHECK_INTERVAL_MS = 20000;

const CallContext = createContext();
export const useCall = () => useContext(CallContext);

export const CallProvider = ({ children }) => {
    const [targetId, setTargetId] = useState(null);
    const [userRole, setUserRole] = useState(null);
    const [isInitiator, setIsInitiator] = useState(false);
    const [incomingCall, setIncomingCall] = useState(null);
    const [callState, setCallState] = useState('ended');
    const [debugState, setDebugState] = useState({ socketConnected: false, offerSent: false, offerReceived: false, answerSent: false, answerReceived: false, iceCount: 0, connectionState: 'disconnected', callState: 'ended' });

    const updateDebug = useCallback((updates) => setDebugState(previous => {
        const next = { ...previous };
        Object.entries(updates).forEach(([key, value]) => { next[key] = typeof value === 'function' ? value(previous[key]) : value; });
        return next;
    }), []);
    const setCallStatus = useCallback((state) => {
        setCallState(state);
        updateDebug({ callState: state });
    }, [updateDebug]);

    const webRTC = useWebRTC(targetId, isInitiator, updateDebug, userRole);
    const startWebRTCCall = webRTC.startCall;
    const closeWebRTCCall = webRTC.endCall;
    const endCurrentCall = useCallback(() => {
        closeWebRTCCall(true);
        setTargetId(null);
        setIsInitiator(false);
        setIncomingCall(null);
        setCallStatus('ended');
    }, [closeWebRTCCall, setCallStatus]);

    useEffect(() => {
        const checkSocket = setInterval(() => {
            const connected = !!socketService.getInstance()?.connected;
            setDebugState(previous => previous.socketConnected === connected ? previous : { ...previous, socketConnected: connected });
        }, 500);
        const onReady = ({ role }) => setUserRole(role);
        const onIncomingCall = (call) => {
            if (userRole && userRole !== 'student') return;
            setIncomingCall(call);
            setCallStatus('ringing');
        };
        const onCallState = ({ state }) => setCallStatus(state);
        const onCallJoined = async () => {
            setIncomingCall(null);
            setCallStatus('connecting');
            if (isInitiator && userRole === 'teacher') {
                try { await startWebRTCCall(); }
                catch (error) { console.error('[CALL] Failed to create/send offer:', error); endCurrentCall(); }
            }
        };
        const onCallEnded = ({ reason } = {}) => {
            closeWebRTCCall(false);
            setIncomingCall(null);
            setTargetId(null);
            setIsInitiator(false);
            console.info('[CALL] Call ended:', reason || 'ended');
            setCallStatus('ended');
        };
        const onCallRejected = ({ reason }) => {
            console.warn('[CALL] Initiation rejected:', reason);
            setCallStatus('ended');
            setTargetId(null);
            setIsInitiator(false);
        };
        const onJoinRejected = ({ reason }) => {
            console.warn('[CALL] Join rejected:', reason);
            setCallStatus('ended');
            setIncomingCall(null);
            setTargetId(null);
        };
        socketService.on('socket-ready', onReady);
        socketService.on('incoming-call', onIncomingCall);
        socketService.on('call-state', onCallState);
        socketService.on('call-joined', onCallJoined);
        socketService.on('call-ended', onCallEnded);
        socketService.on('call-rejected', onCallRejected);
        socketService.on('join-rejected', onJoinRejected);
        return () => {
            clearInterval(checkSocket);
            socketService.off('socket-ready', onReady);
            socketService.off('incoming-call', onIncomingCall);
            socketService.off('call-state', onCallState);
            socketService.off('call-joined', onCallJoined);
            socketService.off('call-ended', onCallEnded);
            socketService.off('call-rejected', onCallRejected);
            socketService.off('join-rejected', onJoinRejected);
        };
    }, [isInitiator, userRole, startWebRTCCall, closeWebRTCCall, endCurrentCall, setCallStatus]);

    const initializeSocket = useCallback(async () => {
        try {
            await socketService.connect();
            updateDebug({ socketConnected: true });
        } catch (error) {
            updateDebug({ socketConnected: false });
            console.error('[CALL] Signaling authentication/connection failed:', error.message);
        }
    }, [updateDebug]);

    // Session / connection resilience (item 3). After a reload, a lost network
    // or a Render cold start the client silently re-authenticates the signaling
    // socket with the persisted Firebase ID token - no login screen involved.
    // Existing socket behaviour (events, room state, Join handshake) is untouched.
    useEffect(() => {
        let cancelled = false;
        const ensureConnection = async () => {
            if (cancelled) return;
            if (!auth?.currentUser) return;
            const socket = socketService.getInstance?.();
            if (socket?.connected) return;
            // `active` means Socket.IO is already retrying on its own.
            if (socket?.active) return;
            await initializeSocket();
        };
        ensureConnection();
        const interval = setInterval(ensureConnection, RECONNECT_CHECK_INTERVAL_MS);
        const onVisibilityChange = () => {
            if (document.visibilityState === 'visible') ensureConnection();
        };
        document.addEventListener('visibilitychange', onVisibilityChange);
        window.addEventListener('online', ensureConnection);
        return () => {
            cancelled = true;
            clearInterval(interval);
            document.removeEventListener('visibilitychange', onVisibilityChange);
            window.removeEventListener('online', ensureConnection);
        };
    }, [initializeSocket]);

    const initiateCall = useCallback((studentId) => {
        if (userRole !== 'teacher') {
            console.warn('[CALL] Only an authenticated teacher may initiate.');
            return;
        }
        setTargetId(studentId);
        setIsInitiator(true);
        setCallStatus('ringing');
        socketService.emit('call-initiate', { studentId }, (result) => {
            if (!result?.allowed) {
                console.warn('[CALL] Call request rejected:', result?.reason);
                setTargetId(null);
                setIsInitiator(false);
                setCallStatus('ended');
            }
        });
    }, [userRole, setCallStatus]);

    const answerIncomingCall = useCallback(() => {
        if (!incomingCall || userRole !== 'student') return;
        setTargetId(incomingCall.teacherId);
        setIsInitiator(false);
        setCallStatus('connecting');
        socketService.emit('join-call', { teacherId: incomingCall.teacherId }, (result) => {
            if (!result?.allowed) {
                console.warn('[CALL] Unable to join:', result?.reason);
                setTargetId(null);
                setCallStatus('ended');
            }
        });
    }, [incomingCall, userRole, setCallStatus]);

    const declineIncomingCall = useCallback(() => {
        if (incomingCall) socketService.emit('decline-call', { teacherId: incomingCall.teacherId });
        setIncomingCall(null);
        setCallStatus('ended');
    }, [incomingCall, setCallStatus]);

    const value = {
        ...webRTC, initiateCall, answerIncomingCall, declineIncomingCall,
        endCurrentCall, initializeSocket, targetId, userRole, incomingCall,
        callState, debugState
    };
    return <CallContext.Provider value={value}>{children}</CallContext.Provider>;
};
