// src/components/NotificationOptIn/NotificationOptIn.jsx
//
// Permission opt-in for background notifications (item 6).
//
// Browsers require a user gesture, so this button is rendered inside the call
// panel (teacher + student) instead of asking on page load. Once granted we
// register the FCM token; the service worker then shows system notifications
// for calls/messages while the app is in the background.

import React, { useState } from 'react';
import messagingService from '../../services/messagingService';
import styles from './NotificationOptIn.module.css';

const NotificationOptIn = () => {
  const [permission, setPermission] = useState(messagingService.getNotificationPermission());
  const [busy, setBusy] = useState(false);

  if (permission === 'unsupported') return null;

  const handleEnable = async () => {
    setBusy(true);
    try {
      const result = await messagingService.requestNotificationPermission();
      setPermission(result);
      if (result === 'granted') {
        await messagingService.initializeMessaging();
        await messagingService.getFcmToken();
      }
    } finally {
      setBusy(false);
    }
  };

  if (permission === 'granted') {
    return (
      <span className={styles.granted} title="Background call and message notifications are enabled">
        🔔 Alerts on
      </span>
    );
  }

  if (permission === 'denied') {
    return (
      <span className={styles.blocked} title="Notifications are blocked for this site in the browser settings">
        🔕 Alerts blocked
      </span>
    );
  }

  return (
    <button
      type="button"
      className={styles.enable}
      onClick={handleEnable}
      disabled={busy}
      title="Enable background notifications for calls and messages"
    >
      {busy ? 'Enabling…' : '🔔 Enable alerts'}
    </button>
  );
};

export default NotificationOptIn;
