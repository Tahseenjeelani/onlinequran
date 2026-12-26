// src/components/GlobalCallOverlay/GlobalCallOverlay.jsx
//
// The one call surface used by both roles and both layouts (item 2).
//
// Teacher: Start Session lives in the panel; once a call exists this overlay
//          offers mute / camera / Share Screen (only while the call is live) /
//          End Call.
// Student: after joining - Mute, Video toggle, Leave. No way to start a call.
//
// Layout is responsive (see the CSS module): the remote video keeps its aspect
// ratio, the local PiP shrinks on phones, the control bar never clips, and the
// fullscreen mode uses dvh + safe-area insets so portrait <-> landscape
// rotation never hides the controls.

import React, { useRef, useEffect, useState } from 'react';
import { useCall } from '../../context/CallContext';
import styles from './GlobalCallOverlay.module.css';

const STATE_LABELS = {
  ringing: 'Ringing…',
  connecting: 'Connecting…',
  connected: 'Connected',
  failed: 'Connection failed',
  disconnected: 'Connection interrupted',
  ended: 'Call ended',
};

const GlobalCallOverlay = () => {
    const {
        localStream,
        remoteStream,
        endCurrentCall,
        toggleAudio,
        toggleVideo,
        startScreenShare,
        stopScreenShare,
        isAudioEnabled,
        isVideoEnabled,
        isScreenSharing,
        connectionStatus,
        targetId,
        userRole,
        callState,
        remoteMediaState
    } = useCall();

    const localVideoRef = useRef(null);
    const remoteVideoRef = useRef(null);
    const [isFullscreen, setIsFullscreen] = useState(false);

    useEffect(() => {
        if (localVideoRef.current && localStream) {
            localVideoRef.current.srcObject = localStream;
        }
    }, [localStream]);

    useEffect(() => {
        if (remoteVideoRef.current && remoteStream) {
            remoteVideoRef.current.srcObject = remoteStream;
        }
    }, [remoteStream]);

    // Close fullscreen with Escape on desktop.
    useEffect(() => {
        if (!isFullscreen) return undefined;
        const onKeyDown = event => { if (event.key === 'Escape') setIsFullscreen(false); };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [isFullscreen]);

    if (!targetId) return null;

    const isLive = ['connecting', 'connected'].includes(callState) || ['connecting', 'connected'].includes(connectionStatus);
    const isTeacher = userRole !== 'student';
    const stateLabel = STATE_LABELS[callState] || (remoteStream ? 'Connected' : 'Waiting for peer…');
    const isStudent = userRole === 'student';

    return (
        <div className={`${styles.overlayContainer} ${isFullscreen ? styles.fullscreen : ''}`}>
            <div className={styles.callContent}>
                {/* Remote video (main) */}
                <div className={styles.remoteVideoContainer}>
                    <video
                        ref={remoteVideoRef}
                        autoPlay
                        playsInline
                        className={styles.remoteVideo}
                    />

                    {!remoteStream && (
                        <div className={styles.statusMessage}>
                            <p className={styles.statusText}>{stateLabel}</p>
                            {['ringing', 'connecting'].includes(callState) && <div className={styles.spinner}></div>}
                        </div>
                    )}

                    {remoteStream && (!remoteMediaState.audioEnabled || !remoteMediaState.videoEnabled) && (
                        <div className={styles.remoteMediaStatus}>
                            {!remoteMediaState.audioEnabled && <span>Peer muted</span>}
                            {!remoteMediaState.videoEnabled && <span>Peer video off</span>}
                        </div>
                    )}
                </div>

                {/* Local video (PiP) */}
                <div className={styles.localVideoContainer}>
                    <video
                        ref={localVideoRef}
                        autoPlay
                        playsInline
                        muted
                        className={styles.localVideo}
                    />
                </div>

                {/* Top bar: call state + fullscreen */}
                <div className={styles.topBar}>
                    <span className={`${styles.stateBadge} ${isLive ? styles.stateBadgeLive : ''}`}>
                        <span className={styles.stateDot}></span>
                        {stateLabel}
                    </span>
                    <button
                        type="button"
                        onClick={() => setIsFullscreen(value => !value)}
                        className={styles.expandBtn}
                        title={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
                        aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
                    >
                        {isFullscreen ? '↙' : '↗'}
                    </button>
                </div>

                {/* Controls bar */}
                <div className={styles.controlsBar}>
                    <button
                        type="button"
                        onClick={toggleAudio}
                        className={`${styles.controlBtn} ${!isAudioEnabled ? styles.disabled : ''}`}
                        title={isAudioEnabled ? 'Mute' : 'Unmute'}
                        aria-label={isAudioEnabled ? 'Mute microphone' : 'Unmute microphone'}
                        disabled={!localStream}
                    >
                        {isAudioEnabled ? '🎤' : '🔇'}
                    </button>

                    <button
                        type="button"
                        onClick={toggleVideo}
                        className={`${styles.controlBtn} ${!isVideoEnabled ? styles.disabled : ''}`}
                        title={isVideoEnabled ? 'Turn Off Video' : 'Turn On Video'}
                        aria-label={isVideoEnabled ? 'Turn video off' : 'Turn video on'}
                        disabled={!localStream}
                    >
                        {isVideoEnabled ? '📷' : '📷🚫'}
                    </button>

                    {isTeacher && isLive && (
                        <button
                            type="button"
                            onClick={isScreenSharing ? stopScreenShare : startScreenShare}
                            className={`${styles.controlBtn} ${isScreenSharing ? styles.active : ''}`}
                            title={isScreenSharing ? 'Stop screen share' : 'Share screen'}
                            aria-label={isScreenSharing ? 'Stop screen share' : 'Share screen'}
                        >
                            {isScreenSharing ? '⏹' : '🖥️'}
                        </button>
                    )}

                    <button
                        type="button"
                        onClick={endCurrentCall}
                        className={`${styles.controlBtn} ${styles.endCallBtn}`}
                        title={isStudent ? 'Leave call' : 'End call'}
                        aria-label={isStudent ? 'Leave call' : 'End call'}
                    >
                        📞
                    </button>
                </div>
            </div>
        </div>
    );
};

export default GlobalCallOverlay;
