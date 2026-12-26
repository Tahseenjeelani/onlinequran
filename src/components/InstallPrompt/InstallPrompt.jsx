// src/components/InstallPrompt/InstallPrompt.jsx
//
// PWA install affordance (item 6).
//
// * Chrome/Edge/Android fire `beforeinstallprompt` only when the app is actually
//   installable. We capture that event (calling preventDefault() so the mini
//   infobar does not appear), then show a small "Install" button in the global
//   header. Nothing is shown while the browser has not signalled installability,
//   so the prompt never nags on every page load.
// * Clicking the button replays the deferred prompt and hides the button once
//   the app is installed (`appinstalled`) or already running standalone.
// * iOS Safari has no `beforeinstallprompt`; there we show a one-time
//   "Share → Add to Home Screen" hint, remembered in localStorage.

import React, { useCallback, useEffect, useState } from 'react';
import styles from './InstallPrompt.module.css';

const IOS_HINT_STORAGE_KEY = 'quranIosInstallHintSeen';

const isRunningStandalone = () => {
  if (typeof window === 'undefined') return false;
  const mediaStandalone = typeof window.matchMedia === 'function'
    ? window.matchMedia('(display-mode: standalone)').matches
    : false;
  return mediaStandalone || window.navigator.standalone === true;
};

const isIosDevice = () => {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  const iosLike = /iPad|iPhone|iPod/.test(ua);
  // iPadOS 13+ reports itself as a Mac; the touch check disambiguates.
  const iPadOs = /Macintosh/.test(ua) && (navigator.maxTouchPoints || 0) > 1;
  return iosLike || iPadOs;
};

const InstallPrompt = () => {
  const [deferredPrompt, setDeferredPrompt] = useState(null);
  const [installed, setInstalled] = useState(() => isRunningStandalone());
  const [showIosHint, setShowIosHint] = useState(false);

  useEffect(() => {
    const handleBeforeInstallPrompt = event => {
      // Keep the event so we can trigger the prompt from a user gesture.
      event.preventDefault();
      setDeferredPrompt(event);
    };
    const handleInstalled = () => {
      setInstalled(true);
      setDeferredPrompt(null);
      setShowIosHint(false);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleInstalled);
    };
  }, []);

  useEffect(() => {
    if (installed || !isIosDevice()) return;
    try {
      if (localStorage.getItem(IOS_HINT_STORAGE_KEY) === '1') return;
    } catch (error) {
      /* private mode: the hint is simply shown again next visit */
    }
    setShowIosHint(true);
  }, [installed]);

  const handleInstallClick = useCallback(async () => {
    if (!deferredPrompt) return;
    // The deferred event can only be used once: drop it right away so the
    // button disappears and cannot be replayed.
    const promptEvent = deferredPrompt;
    setDeferredPrompt(null);
    try {
      promptEvent.prompt();
      await promptEvent.userChoice; // 'accepted' | 'dismissed'
    } catch (error) {
      /* the user dismissed it or the browser refused - nothing to do */
    }
  }, [deferredPrompt]);

  const dismissIosHint = () => {
    setShowIosHint(false);
    try {
      localStorage.setItem(IOS_HINT_STORAGE_KEY, '1');
    } catch (error) {
      /* ignore */
    }
  };

  return (
    <>
      {!installed && deferredPrompt && (
        <button
          type="button"
          className={styles.installButton}
          onClick={handleInstallClick}
          title="Install this app on your device"
          aria-label="Install app"
        >
          <i className="ri-download-2-line" aria-hidden="true"></i>
          <span className={styles.installLabel}>Install</span>
        </button>
      )}

      {showIosHint && (
        <div className={styles.iosHint} role="status">
          <span className={styles.iosIcon} aria-hidden="true">📲</span>
          <span className={styles.iosText}>
            Install: tap <strong>Share</strong> → <strong>Add to Home Screen</strong>
          </span>
          <button
            type="button"
            className={styles.iosDismiss}
            onClick={dismissIosHint}
            aria-label="Dismiss install hint"
          >
            ✕
          </button>
        </div>
      )}
    </>
  );
};

export default InstallPrompt;
