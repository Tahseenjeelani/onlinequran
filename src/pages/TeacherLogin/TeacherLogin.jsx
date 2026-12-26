import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { doc, getDoc } from 'firebase/firestore';
import { onAuthStateChanged, signInWithEmailAndPassword, signOut } from 'firebase/auth';
import { auth, db } from '../../firebase';
import { resolveRestoreRoute } from '../../context/SessionContext';
import Header from '../../components/Header/Header';
import LoginForm from '../../components/LoginForm/LoginForm';
import styles from './TeacherLogin.module.css';

const TeacherLogin = () => {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => onAuthStateChanged(auth, async user => {
    if (!user) return;
    try {
      const userRecord = await getDoc(doc(db, 'users', user.uid));
      // Already signed in (persisted session): skip the login screen entirely and
      // go back to the panel the teacher used last.
      if (userRecord.exists() && userRecord.get('role') === 'teacher') {
        navigate(resolveRestoreRoute('teacher'), { replace: true });
      }
    } catch (authError) {
      console.error('[AUTH] Unable to load teacher role:', authError);
    }
  }), [navigate]);

  const handleLogin = async (email, password) => {
    setLoading(true);
    setError('');
    try {
      const credential = await signInWithEmailAndPassword(auth, email, password);
      const userRecord = await getDoc(doc(db, 'users', credential.user.uid));
      if (!userRecord.exists() || userRecord.get('role') !== 'teacher') {
        await signOut(auth);
        throw new Error('This account is not registered as a teacher.');
      }
      localStorage.setItem('quranTeacherUsername', credential.user.email || email);
      navigate('/teacher-landing');
    } catch (loginError) {
      console.error('[AUTH] Teacher login failed:', loginError);
      setError(loginError.message === 'This account is not registered as a teacher.'
        ? loginError.message
        : 'Unable to sign in. Check your email and password.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col">
      <Header />
      <main className="app-main flex-grow">
        <section className={styles.heroSection}>
          <div className={`${styles.heroContent} container mx-auto px-4 py-10 sm:py-16`}>
            <h1 className="mb-4 text-heading">Teacher Login</h1>
            <LoginForm onSubmit={handleLogin} loading={loading} />
            {error && <p role="alert" className="text-red-400 mt-4 text-center">{error}</p>}
            <p className="text-white text-opacity-70 mt-6 text-note">
              Sign in using the Firebase Authentication account assigned to your teacher role.
            </p>
          </div>
        </section>
      </main>
    </div>
  );
};

export default TeacherLogin;
