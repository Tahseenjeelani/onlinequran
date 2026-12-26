// src/components/BackgroundNotificationBridge/BackgroundNotificationBridge.jsx
//
// Bridges call/message events to *system* notifications (item 6) while the app
// is open but not visible (tab hidden, phone screen off, app minimised).
//
// Two sources are wired here:
//  * Socket.IO / Firestore events detected by the running client (works today),
//  * FCM foreground messages (onMessage) - ready for when the server starts
//    sending, see the TODO in public/firebase-messaging-sw.js.
//
// Renders nothing and never blocks the UI.

import { useEffect } from 'react';
import { useCall } from '../../context/CallContext';
import messagingService from '../../services/messagingService';
import { soundService } from '../../services/soundService';

const BackgroundNotificationBridge = () => {
  const { incomingCall } = useCall();

  // Incoming call while the tab is hidden -> system notification (with sound on
  // the underlying device notification).
  useEffect(() => {
    if (!incomingCall) return;
    messagingService.notifyIncomingCall(incomingCall.teacherName || 'Your teacher');
  }, [incomingCall]);

  // FCM foreground handler: FCM does not show a notification for foreground
  // messages, so we do it ourselves (and play the local sounds).
  useEffect(() => {
    const detach = messagingService.listenForForegroundMessages(({ notification, data }) => {
      const type = data.type || 'message';
      soundService.playMessagePing();
      messagingService.showSystemNotification({
        title: notification.title || (type === 'call' ? 'Incoming call' : 'New message'),
        body: notification.body || 'You have a new notification.',
        tag: type === 'call' ? 'incoming-call' : 'new-message',
        data: { type, url: data.url || '/student-panel' },
      });
    });
    return () => {
      if (typeof detach === 'function') detach();
    };
  }, []);

  return null;
};

export default BackgroundNotificationBridge;
