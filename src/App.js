// src/App.js
import React, { useEffect } from 'react';
import { BrowserRouter as Router, Routes, Route } from 'react-router-dom';
import './styles/global.css';
import Home from './pages/Home/Home';
import StudentLogin from './pages/StudentLogin/StudentLogin';
import TeacherLogin from './pages/TeacherLogin/TeacherLogin';
import TeacherLanding from './pages/TeacherLanding/TeacherLanding';
import TeacherPanel from './pages/TeacherPanel/TeacherPanel';
import StudentPanel from './pages/StudentPanel/StudentPanel';
import StudentManagement from './pages/StudentManagement/StudentManagement';
import FileManagement from './pages/FileManagement/FileManagement';
import ManageUsers from './pages/ManageUsers/ManageUsers';
import ResultCards from './pages/ResultCards/ResultCards';

import { SessionProvider } from './context/SessionContext';
import { CallProvider } from './context/CallContext';
import SessionRedirect from './components/SessionRedirect/SessionRedirect';
import BackgroundNotificationBridge from './components/BackgroundNotificationBridge/BackgroundNotificationBridge';
import KeepAliveGate from './components/KeepAliveGate/KeepAliveGate';
import messagingService from './services/messagingService';

function App() {
  // Register the FCM service worker early (no permission prompt here - that is
  // a user gesture inside the call panel) and attach the foreground handler.
  useEffect(() => {
    messagingService.initializeMessaging();
  }, []);

  // Initialize preloaded files in localStorage
  useEffect(() => {
    const preloadedFiles = [
      { name: '6-Kalmay.pdf', path: '/files/6-Kalmay.pdf' },
      { name: 'Ayatul-Kursi-With-Urdu-and-English-Translation.jpg', path: '/files/Ayatul-Kursi-With-Urdu-and-English-Translation.jpg' },
      { name: 'dua-e-qunoot Eng.jpg', path: '/files/dua-e-qunoot Eng.jpg' },
      { name: 'dua-e-qunoot Urdu.jpg', path: '/files/dua-e-qunoot Urdu.jpg' },
      { name: 'Eman-e-Mufassal.jpg', path: '/files/Eman-e-Mufassal.jpg' },
      { name: 'Eman-e-Mujmal.jpg', path: '/files/Eman-e-Mujmal.jpg' }
    ];

    // Store in localStorage for easy access
    localStorage.setItem('preloaded_files', JSON.stringify(preloadedFiles));
  }, []);

  return (
    <SessionProvider>
      <CallProvider>
        <Router>
          {/* Restores the last panel for a persisted session (no login screen). */}
          <SessionRedirect />
          {/* System notifications for calls/messages while the tab is hidden. */}
          <BackgroundNotificationBridge />
          {/* Teacher-bound Render keep-alive: 12-min ping only while the teacher
              is visible during Mon-Fri 11:00-18:00 PKT (never for students). */}
          <KeepAliveGate />
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/student-login" element={<StudentLogin />} />
            <Route path="/teacher-login" element={<TeacherLogin />} />
            <Route path="/teacher-landing" element={<TeacherLanding />} />
            <Route path="/teacher-panel" element={<TeacherPanel />} />
            <Route path="/student-panel" element={<StudentPanel />} />
            <Route path="/student-management" element={<StudentManagement />} />
            <Route path="/file-management" element={<FileManagement />} />
            <Route path="/manage-users" element={<ManageUsers />} />
            <Route path="/result-cards" element={<ResultCards />} />
          </Routes>
        </Router>
      </CallProvider>
    </SessionProvider>
  );
}

export default App;
