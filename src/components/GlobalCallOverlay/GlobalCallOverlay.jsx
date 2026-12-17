import React, { useRef, useEffect, useState } from 'react';
import { useCall } from '../../context/CallContext';
import styles from './GlobalCallOverlay.module.css';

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

    if (!targetId) return null;

    return (
        <div className={`${styles.overlayContainer} ${isFullscreen ? styles.fullscreen : ''}`}>
            <button 
                onClick={() => setIsFullscreen(!isFullscreen)} 
                className={styles.expandBtn}
                title={isFullscreen ? "Exit Fullscreen" : "Enter Fullscreen"}
            >
                {isFullscreen ? '↙️' : '↗️'}
            </button>
            <div className={styles.callContent}>

                {/* Remote Video (Main) */}
                <div className={styles.remoteVideoContainer}>
                    <video
                        ref={remoteVideoRef}
                        autoPlay
                        playsInline
                        className={styles.remoteVideo}
                    />
                    {!remoteStream && (
                        <div className={styles.statusMessage}>
                            <p>{callState === 'ringing' ? 'Ringing…' : callState === 'connecting' || connectionStatus === 'connecting' ? 'Connecting…' : callState === 'connected' ? 'Connected' : callState === 'failed' || connectionStatus === 'failed' ? 'Connection failed' : callState === 'disconnected' || connectionStatus === 'disconnected' ? 'Connection interrupted' : 'Waiting for peer…'}</p>
                            {callState === 'ringing' || callState === 'connecting' ? <div className={styles.spinner}></div> : null}
                        </div>
                    )}
                    {remoteStream && (!remoteMediaState.audioEnabled || !remoteMediaState.videoEnabled) && (
                        <div className={styles.remoteMediaStatus}>
                            {!remoteMediaState.audioEnabled && <span>Peer muted</span>}
                            {!remoteMediaState.videoEnabled && <span>Peer video off</span>}
                        </div>
                    )}
                </div>

                {/* Local Video (PiP) */}
                <div className={styles.localVideoContainer}>
                    <video
                        ref={localVideoRef}
                        autoPlay
                        playsInline
                        muted
                        className={styles.localVideo}
                    />
                </div>

                {/* Controls Bar */}
                <div className={styles.controlsBar}>
                    <button
                        onClick={toggleAudio}
                        className={`${styles.controlBtn} ${!isAudioEnabled ? styles.disabled : ''}`}
                        title={isAudioEnabled ? "Mute" : "Unmute"}
                        aria-label={isAudioEnabled ? "Mute microphone" : "Unmute microphone"}
                        disabled={!localStream}
                    >
                        {isAudioEnabled ? '🎤' : '🔇'}
                    </button>

                    <button
                        onClick={toggleVideo}
                        className={`${styles.controlBtn} ${!isVideoEnabled ? styles.disabled : ''}`}
                        title={isVideoEnabled ? "Turn Off Video" : "Turn On Video"}
                        aria-label={isVideoEnabled ? "Turn video off" : "Turn video on"}
                        disabled={!localStream}
                    >
                        {isVideoEnabled ? '📷' : '📷🚫'}
                    </button>

                    {userRole !== 'student' && (
                        <button
                            onClick={isScreenSharing ? stopScreenShare : startScreenShare}
                            className={`${styles.controlBtn} ${isScreenSharing ? styles.active : ''}`}
                            title="Share Screen"
                        >
                            {isScreenSharing ? 'Stop Share' : '🖥️'}
                        </button>
                    )}

                    <button
                        onClick={endCurrentCall}
                        className={`${styles.controlBtn} ${styles.endCallBtn}`}
                        title={userRole === 'student' ? 'Leave call' : 'End call'}
                        aria-label={userRole === 'student' ? 'Leave call' : 'End call'}
                    >
                        📞
                    </button>
                </div>
            </div>
        </div>
    );
};

export default GlobalCallOverlay;
