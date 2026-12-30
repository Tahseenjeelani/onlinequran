// src/components/TeacherOnly/TeacherOnly.jsx
//
// Client-side guard for the teacher-only tools (items 2-4). Defense in depth:
// the authoritative checks live in firestore.rules and on the server endpoint,
// this only keeps the UI honest (and hides the tools from student accounts).

import React, { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import Header from '../Header/Header';
import { useSession } from '../../context/SessionContext';

const TeacherOnly = ({ children }) => {
  const { status, role } = useSession();
  const navigate = useNavigate();
  const isTeacher = status === 'authenticated' && role === 'teacher';

  useEffect(() => {
    if (status === 'authenticated' && role !== 'teacher') navigate('/', { replace: true });
    if (status === 'unauthenticated') navigate('/teacher-login', { replace: true });
  }, [status, role, navigate]);

  if (isTeacher) return children;

  return (
    <div className="min-h-screen flex flex-col">
      <Header showBackButton backUrl="/teacher-landing" />
      <main className="app-main flex-grow flex items-center justify-center px-4">
        <p className="text-white text-center">
          {status === 'loading'
            ? 'Checking your account…'
            : 'This area is available to the teacher account only.'}
        </p>
      </main>
    </div>
  );
};

export default TeacherOnly;
