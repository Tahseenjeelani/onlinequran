// src/components/CallNotification/CallNotification.jsx
//
// Incoming-call surface for students (item 2 + item 5).
//
// * Fixed, centred, above the messaging/file panels and the header, so it is
//   reachable on every breakpoint and on every mobile tab.
// * Big touch targets (Join / Leave are 52px+ tall, full width on phones).
// * Ringtone is a local file (public/sounds/call-ring.wav) - no external URL.
// * Mobile autoplay rules: if the browser blocks audio we still show an
//   animated "Ringing…" state and offer a "Play ringtone" retry, so the call is
//   never silent *and* invisible.

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { CALL_RING_SOUND } from '../../config/sounds';
import styles from './CallNotification.module.css';

const VIBRATION_PATTERN = [600, 400, 600, 400, 600];

const CallNotification = ({ call, onAnswer, onDecline, isJoining = false }) => {
  const audioRef = useRef(null);
  const vibrationRef = useRef(null);
  const [audioBlocked, setAudioBlocked] = useState(false);

  const startRingtone = useCallback(() => {
    try {
      if (!audioRef.current) {
        const audio = new Audio(CALL_RING_SOUND);
        audio.loop = true;
        audio.volume = 1;
        audioRef.current = audio;
      }
      const playResult = audioRef.current.play();
      if (playResult && typeof playResult.catch === 'function') {
        playResult
          .then(() => setAudioBlocked(false))
          .catch(() => {
            // Autoplay policy (mobile Safari/Chrome without a prior gesture).
            setAudioBlocked(true);
          });
      }
      return true;
    } catch (error) {
      setAudioBlocked(true);
      return false;
    }
  }, []);

  const stopRingtone = useCallback(() => {
    try {
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current.currentTime = 0;
      }
    } catch (error) {
      /* ignore */
    }
  }, []);

  const stopVibration = useCallback(() => {
    if (vibrationRef.current !== null) {
      clearInterval(vibrationRef.current);
      vibrationRef.current = null;
    }
    try {
      if (navigator.vibrate) navigator.vibrate(0);
    } catch (error) {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    if (isJoining) {
      stopRingtone();
      stopVibration();
      return undefined;
    }

    startRingtone();

    try {
      if (navigator.vibrate) navigator.vibrate(VIBRATION_PATTERN);
    } catch (error) {
      /* ignore */
    }
    if (typeof window !== 'undefined' && navigator.vibrate) {
      vibrationRef.current = window.setInterval(() => {
        try {
          navigator.vibrate(VIBRATION_PATTERN);
        } catch (error) {
          /* ignore */
        }
      }, 2000);
    }

    return () => {
      stopRingtone();
      stopVibration();
    };
  }, [isJoining, startRingtone, stopRingtone, stopVibration]);

  // A first tap anywhere on the card unlocks audio where autoplay was blocked.
  const handleCardPointerDown = () => {
    if (audioBlocked) startRingtone();
  };

  const callerLabel = call?.teacherName ? `${call.teacherName} is calling you` : 'Teacher is calling you';

  return (
    <div className={styles.notificationOverlay} role="alertdialog" aria-label="Incoming call">
      <div className={styles.notification} onPointerDown={handleCardPointerDown}>
        <div className={styles.ringingBadge}>
          <span className={styles.ringingDot}></span>
          Ringing
        </div>

        <div className={styles.notificationIcon} aria-hidden="true">📞</div>

        <div className={styles.notificationContent}>
          <h3 className={styles.title}>Incoming Call</h3>
          <p className={styles.subtitle}>{callerLabel}</p>
          {audioBlocked && !isJoining && (
            <button type="button" className={styles.soundHint} onClick={startRingtone} aria-label="Play ringtone">
              🔇 Ringtone blocked — tap to play
            </button>
          )}
        </div>

        <div className={styles.notificationActions}>
          <button
            type="button"
            className={styles.answerButton}
            onClick={onAnswer}
            disabled={isJoining}
          >
            {isJoining ? 'Joining…' : 'Join'}
          </button>
          <button
            type="button"
            className={styles.declineButton}
            onClick={onDecline}
            disabled={isJoining}
          >
            Leave
          </button>
        </div>
      </div>
    </div>
  );
};

export default CallNotification;
