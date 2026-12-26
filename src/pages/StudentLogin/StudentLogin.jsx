import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { doc, getDoc } from 'firebase/firestore';
import { signInWithEmailAndPassword, signOut } from 'firebase/auth';
import { auth, db } from '../../firebase';
import Header from '../../components/Header/Header';
import styles from './StudentLogin.module.css';

const StudentLogin = () => {
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleLogin = async event => {
    event.preventDefault();
    setLoading(true);
    setError('');
    try {
      const credential = await signInWithEmailAndPassword(auth, email.trim(), password);
      const userRecord = await getDoc(doc(db, 'users', credential.user.uid));
      if (!userRecord.exists() || userRecord.get('role') !== 'student') {
        await signOut(auth);
        throw new Error('This account is not registered as a student.');
      }
      const studentId = userRecord.get('studentId') || credential.user.uid;
      const studentDoc = await getDoc(doc(db, 'students', studentId));
      if (!studentDoc.exists()) {
        await signOut(auth);
        throw new Error('Student profile not found. Ask your teacher to link your account.');
      }
      localStorage.setItem('currentStudent', JSON.stringify({ id: studentDoc.id, ...studentDoc.data() }));
      navigate('/student-panel');
    } catch (loginError) {
      console.error('[AUTH] Student login failed:', loginError);
      setError(loginError.code ? 'Unable to sign in. Check your email and password.' : loginError.message);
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
            <h1 className="mb-6 text-heading">Student Login</h1>
            <form onSubmit={handleLogin} className="max-w-md mx-auto">
              <div className="mb-4">
                <input
                  type="email"
                  autoComplete="username"
                  value={email}
                  onChange={event => setEmail(event.target.value)}
                  className="w-full p-3 min-h-[48px] rounded bg-black bg-opacity-50 text-white border border-gray-600"
                  placeholder="Email"
                  required
                />
              </div>
              <div className="mb-6">
                <input
                  type="password"
                  autoComplete="current-password"
                  value={password}
                  onChange={event => setPassword(event.target.value)}
                  className="w-full p-3 min-h-[48px] rounded bg-black bg-opacity-50 text-white border border-gray-600"
                  placeholder="Password"
                  required
                />
              </div>
              {error && <div role="alert" className="mb-4 text-red-400 text-sm">{error}</div>}
              <button
                type="submit"
                disabled={loading}
                className="w-full min-h-[48px] bg-amber-600 hover:bg-amber-700 text-white py-3 px-6 rounded-lg transition-colors disabled:opacity-50"
              >
                {loading ? 'Signing in…' : 'Sign in'}
              </button>
            </form>
            <p className="text-white text-opacity-70 mt-6 text-note">
              Sign in using the Firebase Authentication account linked to your student profile.
            </p>
          </div>
        </section>
      </main>
    </div>
  );
};

export default StudentLogin;
