// src/pages/StudentPanel/components/DesktopLayout/DesktopLayout.jsx
import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { collection, query, where, onSnapshot, orderBy, limit, addDoc } from 'firebase/firestore';
import { db } from '../../../../firebase';
import MessageInput from '../MessageInput/MessageInput';
import StudentFileItem from '../StudentFileItem/StudentFileItem';
import MessageHistory from '../MessageHistory/MessageHistory';
import FileViewer from '../FileViewer/FileViewer';
import { presenceService } from '../../../../services/presenceService';
import { useCall } from '../../../../context/CallContext';
import { readStoredStudent, useSession } from '../../../../context/SessionContext';
import GlobalCallOverlay from '../../../../components/GlobalCallOverlay/GlobalCallOverlay';
import NotificationOptIn from '../../../../components/NotificationOptIn/NotificationOptIn';
import styles from './DesktopLayout.module.css';

const DesktopLayout = () => {
  const navigate = useNavigate();
  const session = useSession();
  const [student, setStudent] = useState(() => readStoredStudent());
  const [files, setFiles] = useState([]);
  const [messages, setMessages] = useState([]);
  const [currentFile, setCurrentFile] = useState(null);
  const [isFileViewerFullscreen, setIsFileViewerFullscreen] = useState(false);

  // Global Call Context - the incoming-call sheet itself is rendered once by
  // StudentPanel (so it also shows while another tab is open).
  const { targetId, initializeSocket, callState } = useCall();

  // Session persistence (item 3): the persisted Firebase user restores the
  // student profile, so a reload never bounces back to the login screen.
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

    // Update online status
    presenceService.updateStudentStatus(student.id, 'online');

    // Register socket globally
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
      // Update offline status when leaving
      presenceService.updateStudentStatus(student.id, 'offline');
    };
  }, [student, initializeSocket]);

  const handleFileClick = (file) => {
    setCurrentFile(file);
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

  const toggleFileViewerFullscreen = () => {
    setIsFileViewerFullscreen(!isFileViewerFullscreen);
  };

  if (!student) {
    return (
      <div className={styles.loadingState}>
        <span className={styles.loadingSpinner}></span>
        Restoring your session…
      </div>
    );
  }

  return (
    <div className={`${styles.desktopLayout} ${isFileViewerFullscreen ? styles.fullscreen : ''}`}>
      {/* In a call, a fullscreen file viewer must not hide the call controls. */}
      {targetId && isFileViewerFullscreen && (
        <div className={styles.floatingCall}>
          <GlobalCallOverlay />
        </div>
      )}
      <div className={styles.liveSession}>
        <div className={styles.panelHeader}>
          <h2 className={styles.panelTitle}>Live Session</h2>
          <div className={styles.panelHeaderRight}>
            <NotificationOptIn />
            <div className={styles.panelSubtitle}>
              {targetId ? `Call ${callState}` : ''}
            </div>
          </div>
        </div>
        <div className={styles.panelContent} style={{ padding: targetId ? '0' : '20px', display: 'flex', flexDirection: 'column', minHeight: 0 }}>
          {targetId ? (
            <div className={styles.callSurface}>
              <GlobalCallOverlay />
            </div>
          ) : (
            <div className={styles.idleSession}>
              <p className={styles.idleText}>Waiting for your teacher to start a session.</p>
            </div>
          )}
        </div>
      </div>

      {/* Messages - Bottom Left */}
      <div className={styles.messages}>
        <div className={styles.panelHeader}>
          <h2 className={styles.panelTitle}>Messages</h2>
        </div>
        <div className={styles.panelContent}>
          <div className={styles.messageHistory}>
            <MessageHistory messages={messages} students={[student]} />
          </div>
          <MessageInput onSend={handleSendMessage} />
        </div>
      </div>

      {/* Learning Materials - Bottom Right */}
      <div className={styles.learningMaterials}>
        <div className={styles.panelHeader}>
          <h2 className={styles.panelTitle}>Learning Materials</h2>
        </div>
        <div className={styles.panelContent}>
          <div className={styles.filesGrid}>
            {files.map(file => (
              <StudentFileItem
                key={file.id}
                file={file}
                onClick={handleFileClick}
              />
            ))}
            {files.length === 0 && (
              <p className="text-gray-400 text-center py-8 col-span-6">No files shared with you yet.</p>
            )}
          </div>
        </div>
      </div>

      {/* File Viewer - Top Right */}
      <div className={styles.fileViewer}>
        <div className={styles.panelHeader}>
          <h2 className={styles.panelTitle}>
            {currentFile ? `File Viewer - ${currentFile.name.replace(/\.[^/.]+$/, "")}` : 'File Viewer'}
          </h2>
          {currentFile && (
            <button
              onClick={toggleFileViewerFullscreen}
              className={styles.fullscreenButton}
              title={isFileViewerFullscreen ? "Exit Fullscreen" : "Enter Fullscreen"}
            >
              <i className={`ri-${isFileViewerFullscreen ? 'shrink-screen' : 'fullscreen-line'}`}></i>
            </button>
          )}
        </div>
        <div className={styles.panelContent}>
          {currentFile ? (
            <FileViewer
              file={currentFile}
              isFullscreen={isFileViewerFullscreen}
              onClose={toggleFileViewerFullscreen}
            />
          ) : (
            <div className={styles.noFileSelected}>
              <i className="ri-file-line text-4xl mb-2 text-gray-400"></i>
              <p className="text-gray-400">Click on a file to view it here</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default DesktopLayout;
