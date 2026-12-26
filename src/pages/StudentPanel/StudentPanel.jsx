// src/pages/StudentPanel/StudentPanel.jsx
import React, { useState, useEffect } from 'react';
import Header from '../../components/Header/Header';
import DesktopLayout from './components/DesktopLayout/DesktopLayout';
import MobileTabs from './components/MobileTabs/MobileTabs';
import CallNotification from '../../components/CallNotification/CallNotification';
import { presenceService } from '../../services/presenceService';
import { useCall } from '../../context/CallContext';
import { readStoredStudent } from '../../context/SessionContext';

const StudentPanel = () => {
  const [isDesktop, setIsDesktop] = useState(window.innerWidth >= 1024);

  // The incoming-call sheet is rendered here, once, so it is identical on
  // desktop and mobile and visible from *any* tab (messages, files, viewer).
  // It is never rendered by the layouts, which removes the previous duplicate
  // rendering and the "no notification unless you are on the Meeting tab" bug.
  const { incomingCall, answerIncomingCall, declineIncomingCall, callState } = useCall();

  useEffect(() => {
    const handleResize = () => {
      setIsDesktop(window.innerWidth >= 1024);
    };

    window.addEventListener('resize', handleResize);

    // Update student online status
    const currentStudent = readStoredStudent();
    if (currentStudent) {
      presenceService.updateStudentStatus(currentStudent.id, 'online');
    }

    return () => {
      window.removeEventListener('resize', handleResize);
      // Update student offline status when leaving
      if (currentStudent) {
        presenceService.updateStudentStatus(currentStudent.id, 'offline');
      }
    };
  }, []);

  return (
    <div className="min-h-screen flex flex-col">
      <Header />
      <main className="flex-grow">
        {isDesktop ? (
          <DesktopLayout />
        ) : (
          <MobileTabs />
        )}
      </main>

      {incomingCall && (
        <CallNotification
          call={incomingCall}
          onAnswer={answerIncomingCall}
          onDecline={declineIncomingCall}
          isJoining={callState === 'connecting'}
        />
      )}
    </div>
  );
};

export default StudentPanel;
