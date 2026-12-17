import { useEffect, useRef, useState, useCallback } from 'react';
import { socketService } from '../services/socketService';

const PEER_CONFIGURATION = {
    iceServers: [
        { urls: 'stun:stun.l.google.com:19302' },
        { urls: 'stun:stun2.l.google.com:19302' },
    ],
};

export const useWebRTC = (targetId, isInitiator = false, updateDebug, userRole) => {
    const [localStream, setLocalStream] = useState(null);
    const [remoteStream, setRemoteStream] = useState(null);
    const [isCallActive, setIsCallActive] = useState(false);
    const [isAudioEnabled, setIsAudioEnabled] = useState(true);
    const [isVideoEnabled, setIsVideoEnabled] = useState(true);
    const [isScreenSharing, setIsScreenSharing] = useState(false);
    const [connectionStatus, setConnectionStatus] = useState('disconnected');
    const [remoteMediaState, setRemoteMediaState] = useState({ audioEnabled: true, videoEnabled: true });
    const peerConnection = useRef(null);
    const localStreamRef = useRef(null);
    const iceCandidateQueue = useRef([]);

    const setStatus = useCallback((status) => {
        setConnectionStatus(status);
        updateDebug?.({ connectionState: status });
    }, [updateDebug]);

    const flushIceCandidateQueue = useCallback(async () => {
        while (iceCandidateQueue.current.length && peerConnection.current?.remoteDescription) {
            const candidate = iceCandidateQueue.current.shift();
            try { await peerConnection.current.addIceCandidate(new RTCIceCandidate(candidate)); }
            catch (error) { console.error('[CALL] Failed to add queued ICE candidate:', error); }
        }
    }, []);

    const createPeerConnection = useCallback(() => {
        if (peerConnection.current) return peerConnection.current;
        console.info('[CALL] Creating RTCPeerConnection with public STUN servers.');
        const pc = new RTCPeerConnection(PEER_CONFIGURATION);
        peerConnection.current = pc;
        setStatus('connecting');
        pc.onicecandidate = ({ candidate }) => {
            if (!candidate) return;
            console.debug('[CALL] Local ICE candidate gathered.');
            updateDebug?.({ iceCount: previous => previous + 1 });
            socketService.emit('ice-candidate', candidate);
        };
        pc.ontrack = ({ streams, track }) => {
            console.info('[CALL] Remote track received:', track.kind);
            let stream = streams?.[0];
            if (!stream) {
                stream = new MediaStream();
                stream.addTrack(track);
            }
            setRemoteStream(stream);
        };
        pc.oniceconnectionstatechange = () => {
            const state = pc.iceConnectionState;
            console.info('[CALL] iceConnectionState:', state);
            if (state === 'connected' || state === 'completed') setStatus('connected');
            if (state === 'failed') setStatus('failed');
            if (state === 'disconnected') setStatus('disconnected');
        };
        pc.onconnectionstatechange = () => {
            const state = pc.connectionState;
            console.info('[CALL] connectionState:', state);
            if (state === 'connected') {
                setStatus('connected');
                updateDebug?.({ callState: 'connected' });
                socketService.emit('peer-call-state', { state: 'connected' });
            } else if (state === 'failed' || state === 'disconnected') {
                setStatus(state);
                socketService.emit('peer-call-state', { state });
            } else if (state === 'connecting') setStatus('connecting');
        };
        pc.onsignalingstatechange = () => console.info('[CALL] signalingState:', pc.signalingState);
        pc.onicecandidateerror = event => console.error('[CALL] ICE candidate error:', event.errorCode, event.errorText, event.url);
        return pc;
    }, [setStatus, updateDebug]);

    const startLocalStream = useCallback(async () => {
        if (localStreamRef.current) return localStreamRef.current;
        if (!navigator.mediaDevices?.getUserMedia) throw new Error('Camera/microphone access requires HTTPS or localhost.');
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: true });
        localStreamRef.current = stream;
        setLocalStream(stream);
        return stream;
    }, []);

    const startCall = useCallback(async () => {
        if (!targetId || userRole !== 'teacher') throw new Error('Only the teacher in an active call can create an offer.');
        try {
            const stream = await startLocalStream();
            const pc = createPeerConnection();
            stream.getTracks().forEach(track => pc.addTrack(track, stream));
            const offer = await pc.createOffer();
            await pc.setLocalDescription(offer);
            socketService.emit('offer', { offer });
            updateDebug?.({ callState: 'connecting', offerSent: true });
            setIsCallActive(true);
        } catch (error) {
            console.error('[CALL] Offer creation/signaling failed:', error);
            throw error;
        }
    }, [targetId, userRole, startLocalStream, createPeerConnection, updateDebug]);

    const answerCall = useCallback(async (offer) => {
        if (!targetId || userRole !== 'student') return;
        try {
            const stream = await startLocalStream();
            const pc = createPeerConnection();
            stream.getTracks().forEach(track => pc.addTrack(track, stream));
            await pc.setRemoteDescription(new RTCSessionDescription(offer));
            await flushIceCandidateQueue();
            const answer = await pc.createAnswer();
            await pc.setLocalDescription(answer);
            socketService.emit('answer', { answer });
            updateDebug?.({ callState: 'connecting', answerSent: true });
            setIsCallActive(true);
        } catch (error) {
            console.error('[CALL] Answer creation/signaling failed:', error);
            setStatus('failed');
            socketService.emit('leave-call');
        }
    }, [targetId, userRole, startLocalStream, createPeerConnection, flushIceCandidateQueue, updateDebug, setStatus]);

    const handleIceCandidate = useCallback(async (candidate) => {
        if (!candidate) return;
        if (!peerConnection.current?.remoteDescription) {
            iceCandidateQueue.current.push(candidate);
            return;
        }
        try { await peerConnection.current.addIceCandidate(new RTCIceCandidate(candidate)); }
        catch (error) { console.error('[CALL] Failed to add remote ICE candidate:', error); }
    }, []);

    const handleAnswer = useCallback(async (answer) => {
        try {
            if (!peerConnection.current) throw new Error('Received answer without a peer connection.');
            await peerConnection.current.setRemoteDescription(new RTCSessionDescription(answer));
            updateDebug?.({ answerReceived: true });
            await flushIceCandidateQueue();
        } catch (error) { console.error('[CALL] Failed to apply answer:', error); }
    }, [flushIceCandidateQueue, updateDebug]);

    const endCall = useCallback((emitSocket = true) => {
        console.info('[CALL] Closing peer connection.');
        if (emitSocket) socketService.emit(userRole === 'student' ? 'leave-call' : 'end-call');
        localStreamRef.current?.getTracks().forEach(track => track.stop());
        localStreamRef.current = null;
        setLocalStream(null);
        setRemoteStream(null);
        setIsCallActive(false);
        setIsAudioEnabled(true);
        setIsVideoEnabled(true);
        setRemoteMediaState({ audioEnabled: true, videoEnabled: true });
        iceCandidateQueue.current = [];
        peerConnection.current?.close();
        peerConnection.current = null;
        setStatus('disconnected');
        updateDebug?.({ callState: 'ended', offerSent: false, offerReceived: false, answerSent: false, answerReceived: false, iceCount: 0 });
    }, [userRole, setStatus, updateDebug]);

    const toggleAudio = useCallback(() => {
        const track = localStreamRef.current?.getAudioTracks()[0];
        if (!track) return;
        track.enabled = !track.enabled;
        setIsAudioEnabled(track.enabled);
        socketService.emit('media-state', { audioEnabled: track.enabled, videoEnabled: isVideoEnabled });
    }, [isVideoEnabled]);
    const toggleVideo = useCallback(() => {
        const track = localStreamRef.current?.getVideoTracks()[0];
        if (!track) return;
        track.enabled = !track.enabled;
        setIsVideoEnabled(track.enabled);
        socketService.emit('media-state', { audioEnabled: isAudioEnabled, videoEnabled: track.enabled });
    }, [isAudioEnabled]);

    const startScreenShare = useCallback(async () => {
        try {
            const screenStream = await navigator.mediaDevices.getDisplayMedia({ video: true });
            const screenTrack = screenStream.getVideoTracks()[0];
            const videoSender = peerConnection.current?.getSenders().find(sender => sender.track?.kind === 'video');
            if (videoSender) {
                await videoSender.replaceTrack(screenTrack);
                setIsScreenSharing(true);
                screenTrack.onended = () => { videoSender.replaceTrack(localStreamRef.current?.getVideoTracks()[0] || null); setIsScreenSharing(false); };
            }
        } catch (error) { console.error('[CALL] Screen sharing failed:', error); }
    }, []);
    const stopScreenShare = useCallback(async () => {
        const videoTrack = localStreamRef.current?.getVideoTracks()[0];
        const videoSender = peerConnection.current?.getSenders().find(sender => sender.track?.kind === 'video');
        if (videoSender && videoTrack) await videoSender.replaceTrack(videoTrack);
        setIsScreenSharing(false);
    }, []);

    useEffect(() => {
        const onOffer = offer => {
            if (userRole !== 'student') return;
            updateDebug?.({ offerReceived: true });
            answerCall(offer);
        };
        const onAnswer = answer => { if (userRole === 'teacher') handleAnswer(answer); };
        const onIce = candidate => handleIceCandidate(candidate);
        const onMediaState = state => setRemoteMediaState(state);
        socketService.on('offer', onOffer);
        socketService.on('answer', onAnswer);
        socketService.on('ice-candidate', onIce);
        socketService.on('media-state', onMediaState);
        return () => {
            socketService.off('offer', onOffer);
            socketService.off('answer', onAnswer);
            socketService.off('ice-candidate', onIce);
            socketService.off('media-state', onMediaState);
        };
    }, [userRole, answerCall, handleAnswer, handleIceCandidate, updateDebug]);

    return { localStream, remoteStream, endCall, isCallActive, connectionStatus, isAudioEnabled, isVideoEnabled, isScreenSharing, remoteMediaState, toggleAudio, toggleVideo, startScreenShare, stopScreenShare, startCall };
};
