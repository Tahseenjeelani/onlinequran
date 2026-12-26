import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { collection, query, where, onSnapshot, orderBy, limit, addDoc } from 'firebase/firestore';
import { db } from '../../../../firebase';
import StudentFileItem from '../StudentFileItem/StudentFileItem';
import MessageHistory from '../MessageHistory/MessageHistory';
import MessageInput from '../MessageInput/MessageInput';
import FileViewer from '../FileViewer/FileViewer';
import FooterTabs from './FooterTabs';
import { useCall } from '../../../../context/CallContext';
import { readStoredStudent, useSession } from '../../../../context/SessionContext';
import GlobalCallOverlay from '../../../../components/GlobalCallOverlay/GlobalCallOverlay';
import NotificationOptIn from '../../../../components/NotificationOptIn/NotificationOptIn';
import CallDock from '../../../../components/CallDock/CallDock';
import styles from './MobileTabs.module.css';

const MobileTabs = () => {
  const navigate = useNavigate();
  const session = useSession();
  const [activeTab, setActiveTab] = useState('conference');
  const [student, setStudent] = useState(() => readStoredStudent());
  const [files, setFiles] = useState([]);
  const [messages, setMessages] = useState([]);
  const [currentFile, setCurrentFile] = useState(null);
  const [isFileViewerFullscreen, setIsFileViewerFullscreen] = useState(false);

  // The incoming-call sheet is rendered once by StudentPanel, so it is visible
  // from every tab and never duplicated.
  const { incomingCall, targetId, endCurrentCall, initializeSocket, callState } = useCall();

  // Session persistence (item 3): reload restores the student from the
  // persisted Firebase session instead of showing the login screen.
  useEffect(() => {
    if (student) return;
    if (session.status === 'authenticated' && session.student) {
      setStudent(session.student);
      return;
    }
    if (session.status === 'unauthenticated') navigate('/student-login', { replace: true });
  }, [session, student, navigate]);

  useEffect(() => {
    if (!student) return undefined;

    initializeSocket();

    // Load files shared with this student
    const filesQuery = query(
      collection(db, 'files'),
      where('sharedWith', 'array-contains', student.id)
    );

    const unsubscribeFiles = onSnapshot(filesQuery, (snapshot) => {
      const filesData = snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      }));
      setFiles(filesData);
    });

    // Load messages for this student
    const conversationId = `teacher_${student.id}`;
    const messagesQuery = query(
      collection(db, 'messages'),
      where('conversationId', '==', conversationId),
      orderBy('timestamp', 'desc'),
      limit(20)
    );

    const unsubscribeMessages = onSnapshot(messagesQuery, (snapshot) => {
      const messagesData = snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      })).reverse();
      setMessages(messagesData);
    });

    return () => {
      unsubscribeFiles();
      unsubscribeMessages();
    };
  }, [student, initializeSocket]);

  // An incoming or running call always brings the Meeting tab forward; the dock
  // below keeps it reachable if the student browses away afterwards.
  useEffect(() => {
    if (incomingCall || targetId) setActiveTab('conference');
  }, [incomingCall, targetId]);

  const handleFileClick = (file) => {
    setCurrentFile(file);
    setActiveTab('fileViewer');
  };

  const handleSendMessage = async (text) => {
    if (!student || !text.trim()) return;

    try {
      const messageData = {
        text: text.trim(),
        sender: student.id,
        senderId: student.id,
        senderName: student.name,
        recipients: ['teacher'],
        isGroupMessage: false,
        conversationId: `teacher_${student.id}`,
        timestamp: new Date().toISOString(),
        type: 'text',
        status: 'sent',
        readBy: {},
        deliveredTo: []
      };

      await addDoc(collection(db, 'messages'), messageData);
    } catch (error) {
      console.error('Error sending message:', error);
    }
  };

  if (!student) {
    return (
      <div className={styles.loadingState}>
        <span className={styles.loadingSpinner}></span>
        Restoring your session…
      </div>
    );
  }

  // Fullscreen file viewer keeps a running call reachable.
  if (isFileViewerFullscreen && currentFile) {
    return (
      <div className={styles.fullscreenContainer}>
        <FileViewer
          file={currentFile}
          isFullscreen={true}
          isMobile={true}
          onClose={() => setIsFileViewerFullscreen(false)}
        />
        {targetId && (
          <div className={styles.floatingCall}>
            <GlobalCallOverlay />
          </div>
        )}
      </div>
    );
  }

  return (
    <div className={styles.mobileTabs}>
      {/* Conference Tab */}
      <div className={`${styles.mobileTab} ${activeTab === 'conference' ? styles.active : ''}`}>
        <div className={styles.panelSection}>
          <h2 className={styles.sectionTitle}>
            {targetId ? `Call ${callState}` : incomingCall ? 'Incoming call' : 'Live Session'}
          </h2>
          <div className={styles.conferenceAlerts}>
            <NotificationOptIn />
          </div>
          <div className={styles.mobileContent} style={{ padding: targetId || incomingCall ? '0' : '16px', display: 'flex', flexDirection: 'column' }}>
            {targetId ? (
              <div className={styles.callSurface}>
                <GlobalCallOverlay />
              </div>
            ) : (
              <div className={styles.idleSession}>
                <i className="ri-vidicon-2-line"></i>
                <p className={styles.idleText}>
                  {incomingCall
                    ? 'Answer the call to join your teacher.'
                    : 'Waiting for your teacher to start a session.'}
                </p>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Files Tab */}
      <div className={`${styles.mobileTab} ${activeTab === 'files' ? styles.active : ''}`}>
        <div className={styles.panelSection}>
          <h2 className={styles.sectionTitle}>Learning Materials</h2>
          <div className={styles.mobileContent}>
            <div className="space-y-2">
              {files.map(file => (
                <StudentFileItem
                  key={file.id}
                  file={file}
                  onClick={handleFileClick}
                />
              ))}
              {files.length === 0 && (
                <div className="flex items-center justify-center h-32">
                  <p className="text-gray-400 text-center">No files shared with you yet.</p>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Messages Tab */}
      <div className={`${styles.mobileTab} ${activeTab === 'messages' ? styles.active : ''}`}>
        <div className={styles.panelSection}>
          <h2 className={styles.sectionTitle}>Messages</h2>
          <div className={styles.mobileContent}>
            <div className={styles.messagesContainer}>
              <MessageHistory messages={messages} students={[student]} />
              <div className="mt-auto pt-2">
                <MessageInput onSend={handleSendMessage} isMobile={true} />
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* File Viewer Tab - 4th Tab */}
      <div className={`${styles.mobileTab} ${activeTab === 'fileViewer' ? styles.active : ''}`}>
        <div className={styles.panelSection}>
          <div className={styles.fileViewerHeader}>
            <h2 className={styles.sectionTitle}>
              {currentFile ? currentFile.name.replace(/\.[^/.]+$/, "") : 'File Viewer'}
            </h2>
            {currentFile && (
              <button
                type="button"
                className={styles.fullscreenButton}
                onClick={() => setIsFileViewerFullscreen(true)}
                title="Enter fullscreen"
                aria-label="Enter fullscreen"
              >
                <i className="ri-fullscreen-line"></i>
              </button>
            )}
          </div>
          <div className={styles.mobileContent}>
            {currentFile ? (
              <FileViewer
                file={currentFile}
                isMobile={true}
              />
            ) : (
              <div className="flex flex-col items-center justify-center h-full">
                <i className="ri-file-line text-4xl mb-2 text-gray-400"></i>
                <p className="text-gray-400 text-center">Select a file to view it here</p>
              </div>
            )}
          </div>
        </div>
      </div>

      <CallDock
        visible={!!targetId && activeTab !== 'conference'}
        callState={callState}
        onReturn={() => setActiveTab('conference')}
        onEnd={endCurrentCall}
        isStudent={true}
      />

      <FooterTabs
        activeTab={activeTab}
        setActiveTab={setActiveTab}
      />
    </div>
  );
};

export default MobileTabs;
