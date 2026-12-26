// src/components/CallDock/CallDock.jsx
//
// Small floating bar shown on mobile when a call is running but the user has
// switched to another tab (students browsing files, teacher reading messages).
// Without it the call controls would be unreachable until the user guessed that
// they had to go back to the Meeting tab.
//
// Renders nothing on desktop (the call panel is always on screen there).

import React from 'react';
import styles from './CallDock.module.css';

const CallDock = ({ visible, callState, onReturn, onEnd, isStudent = false }) => {
  if (!visible) return null;

  return (
    <div className={styles.dock} role="status" aria-live="polite">
      <span className={styles.label}>
        <span className={styles.dot}></span>
        In call{callState ? ` · ${callState}` : ''}
      </span>
      <div className={styles.actions}>
        <button type="button" className={styles.returnButton} onClick={onReturn}>
          Return
        </button>
        <button
          type="button"
          className={styles.endButton}
          onClick={onEnd}
          aria-label={isStudent ? 'Leave call' : 'End call'}
        >
          {isStudent ? 'Leave' : 'End'}
        </button>
      </div>
    </div>
  );
};

export default CallDock;
