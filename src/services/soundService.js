// src/services/soundService.js
//
// Tiny helper around the local notification sounds. Every path is same-origin
// (public/sounds), so call/message sounds work with the network disabled.

import { CALL_RING_SOUND, MESSAGE_PING_SOUND } from '../config/sounds';

const play = (source, { loop = false, volume = 1 } = {}) => {
  try {
    const audio = new Audio(source);
    audio.loop = loop;
    audio.volume = volume;
    audio.play().catch(() => {
      // Autoplay policies can block this until the user interacts; callers that
      // care about it (incoming call) render a visual state instead.
    });
    return audio;
  } catch (error) {
    return null;
  }
};

export const soundService = {
  callRingSource: CALL_RING_SOUND,
  messagePingSource: MESSAGE_PING_SOUND,

  /** Play the short two-note message notification. */
  playMessagePing() {
    return play(MESSAGE_PING_SOUND, { volume: 0.9 });
  },

  /** Play the looping ringtone. The caller owns pause()/cleanup. */
  playCallRing() {
    return play(CALL_RING_SOUND, { loop: true, volume: 1 });
  },
};
