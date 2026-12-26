import React, { useState } from 'react';
import styles from './LoginForm.module.css';

// Teacher login uses Firebase Authentication; a display name alone is not an identity.
const LoginForm = ({ onSubmit, loading = false }) => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  const handleSubmit = (event) => {
    event.preventDefault();
    if (email.trim() && password) onSubmit(email.trim(), password);
  };

  return (
    <div className={styles.loginForm}>
      <form onSubmit={handleSubmit} className="space-y-6">
        <div>
          <input
            type="email"
            id="teacher-email"
            name="email"
            required
            autoComplete="username"
            value={email}
            onChange={event => setEmail(event.target.value)}
            className={`${styles.formInput} text-input`}
            placeholder="Teacher email"
          />
        </div>
        <div>
          <input
            type="password"
            id="teacher-password"
            name="password"
            required
            autoComplete="current-password"
            value={password}
            onChange={event => setPassword(event.target.value)}
            className={`${styles.formInput} text-input`}
            placeholder="Password"
          />
        </div>
        <button type="submit" disabled={loading} className={`${styles.submitButton} w-full text-white bg-gradient-to-r from-teal-400 via-teal-500 to-teal-600 shadow-lg font-medium rounded-lg px-5 py-2 text-center transition-all disabled:opacity-50`}>
          {loading ? 'Signing in…' : 'Sign in'}
        </button>
      </form>
    </div>
  );
};

export default LoginForm;
