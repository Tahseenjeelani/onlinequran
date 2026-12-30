// src/pages/ManageUsers/ManageUsers.jsx
//
// Item 2: teacher-managed user creation.
//
// The teacher creates Firebase Auth accounts from the app (Admin SDK on the
// signaling server), the server writes users/{uid} with the chosen role, and the
// teacher gets a list of existing accounts with an enable/disable switch.
// Nothing here uses the client SDK to create users, so the teacher stays signed
// in.

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { collection, getDocs } from 'firebase/firestore';
import Header from '../../components/Header/Header';
import TeacherOnly from '../../components/TeacherOnly/TeacherOnly';
import { db } from '../../firebase';
import { useSession } from '../../context/SessionContext';
import { teacherAdminService } from '../../services/teacherAdminService';
import styles from './ManageUsers.module.css';

const EMPTY_FORM = { email: '', password: '', displayName: '', role: 'student', studentId: '' };

const randomPassword = () => {
  const bytes = new Uint8Array(12);
  if (typeof window !== 'undefined' && window.crypto?.getRandomValues) {
    window.crypto.getRandomValues(bytes);
  } else {
    for (let index = 0; index < bytes.length; index += 1) bytes[index] = Math.floor(Math.random() * 256);
  }
  return Array.from(bytes, byte => byte.toString(36).padStart(2, '0')).join('').slice(0, 14);
};

const ManageUsersContent = () => {
  const { user } = useSession();
  const [form, setForm] = useState(EMPTY_FORM);
  const [showPassword, setShowPassword] = useState(false);
  const [creating, setCreating] = useState(false);
  const [notice, setNotice] = useState(null);
  const [formError, setFormError] = useState('');
  const [users, setUsers] = useState([]);
  const [usersLoading, setUsersLoading] = useState(true);
  const [usersError, setUsersError] = useState('');
  const [studentProfiles, setStudentProfiles] = useState([]);
  const [busyUid, setBusyUid] = useState(null);

  const loadUsers = useCallback(async () => {
    setUsersLoading(true);
    setUsersError('');
    try {
      const list = await teacherAdminService.listUsers();
      setUsers(list);
    } catch (error) {
      setUsersError(error.message);
    } finally {
      setUsersLoading(false);
    }
  }, []);

  useEffect(() => {
    loadUsers();
  }, [loadUsers]);

  // Optional: link the new student account to an existing students/{profileId}.
  useEffect(() => {
    let cancelled = false;
    const loadProfiles = async () => {
      try {
        const snapshot = await getDocs(collection(db, 'students'));
        if (cancelled) return;
        setStudentProfiles(
          snapshot.docs.map(item => ({ id: item.id, name: item.data().name || item.id }))
        );
      } catch (error) {
        /* the profile link is optional - ignore read failures */
      }
    };
    loadProfiles();
    return () => {
      cancelled = true;
    };
  }, []);

  const studentsById = useMemo(
    () => new Map(studentProfiles.map(profile => [profile.id, profile.name])),
    [studentProfiles]
  );

  const handleChange = event => {
    const { name, value } = event.target;
    setForm(previous => ({ ...previous, [name]: value }));
  };

  const handleSubmit = async event => {
    event.preventDefault();
    setCreating(true);
    setFormError('');
    setNotice(null);

    try {
      const result = await teacherAdminService.createUser({
        email: form.email.trim(),
        password: form.password,
        displayName: form.displayName.trim(),
        role: form.role,
        studentId: form.role === 'student' ? form.studentId : '',
      });
      setNotice({
        type: 'success',
        message: `Created ${result.user?.email || form.email} (${result.user?.role}) with uid ${result.uid}.`,
      });
      setForm(EMPTY_FORM);
      setShowPassword(false);
      await loadUsers();
    } catch (error) {
      setFormError(error.message);
    } finally {
      setCreating(false);
    }
  };

  const toggleDisabled = async account => {
    setBusyUid(account.uid);
    setUsersError('');
    setNotice(null);
    try {
      await teacherAdminService.setUserDisabled(account.uid, !account.disabled);
      setUsers(previous =>
        previous.map(item => (item.uid === account.uid ? { ...item, disabled: !item.disabled } : item))
      );
      setNotice({
        type: 'success',
        message: `${account.email || account.uid} is now ${account.disabled ? 'enabled' : 'disabled'}.`,
      });
    } catch (error) {
      setUsersError(error.message);
    } finally {
      setBusyUid(null);
    }
  };

  return (
    <div className="min-h-screen flex flex-col">
      <Header showBackButton backUrl="/teacher-landing" title="Manage Users" />
      <main className="flex-grow app-main app-main--tall pb-8 px-3 sm:px-4">
        <div className={`${styles.page} mx-auto w-full`}>
          <h1 className={styles.heading}>Manage Users</h1>
          <p className={styles.subheading}>
            Accounts are created with the Firebase Admin SDK on the signaling server; the role is
            stored in <code>users/{'{uid}'}</code>. Students can sign in immediately with the
            temporary password you set here.
          </p>

          {notice && (
            <div className={`${styles.banner} ${notice.type === 'success' ? styles.bannerSuccess : styles.bannerError}`} role="status">
              {notice.message}
            </div>
          )}

          <section className={`${styles.panelSection} p-4 sm:p-5`} aria-labelledby="create-user-heading">
            <h2 id="create-user-heading" className={styles.panelTitle}>Create account</h2>
            <form onSubmit={handleSubmit} className={styles.form}>
              <label className={styles.field}>
                <span className={styles.label}>Email address</span>
                <input
                  type="email"
                  name="email"
                  value={form.email}
                  onChange={handleChange}
                  required
                  autoComplete="off"
                  placeholder="student@example.com"
                  className={styles.input}
                />
              </label>

              <label className={styles.field}>
                <span className={styles.label}>Temporary password</span>
                <div className={styles.passwordRow}>
                  <input
                    type={showPassword ? 'text' : 'password'}
                    name="password"
                    value={form.password}
                    onChange={handleChange}
                    required
                    minLength={6}
                    autoComplete="new-password"
                    placeholder="At least 6 characters"
                    className={styles.input}
                  />
                  <button
                    type="button"
                    className={styles.ghostButton}
                    onClick={() => setShowPassword(value => !value)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                  >
                    <i className={showPassword ? 'ri-eye-off-line' : 'ri-eye-line'} aria-hidden="true"></i>
                  </button>
                  <button
                    type="button"
                    className={styles.ghostButton}
                    onClick={() => {
                      setForm(previous => ({ ...previous, password: randomPassword() }));
                      setShowPassword(true);
                    }}
                  >
                    Generate
                  </button>
                </div>
              </label>

              <label className={styles.field}>
                <span className={styles.label}>Display name</span>
                <input
                  type="text"
                  name="displayName"
                  value={form.displayName}
                  onChange={handleChange}
                  placeholder="Ali Khan"
                  className={styles.input}
                />
              </label>

              <label className={styles.field}>
                <span className={styles.label}>Role</span>
                <select name="role" value={form.role} onChange={handleChange} className={styles.input}>
                  <option value="student">Student</option>
                  <option value="teacher">Teacher</option>
                </select>
              </label>

              {form.role === 'student' && (
                <label className={styles.field}>
                  <span className={styles.label}>Link existing student profile (optional)</span>
                  <select name="studentId" value={form.studentId} onChange={handleChange} className={styles.input}>
                    <option value="">Match automatically by username / email</option>
                    {studentProfiles.map(profile => (
                      <option key={profile.id} value={profile.id}>
                        {profile.name}
                      </option>
                    ))}
                  </select>
                </label>
              )}

              {formError && (
                <p className={styles.errorText} role="alert">{formError}</p>
              )}

              <div className={styles.actions}>
                <button type="submit" className={styles.primaryButton} disabled={creating}>
                  {creating ? 'Creating…' : 'Create account'}
                </button>
                <button
                  type="button"
                  className={styles.secondaryButton}
                  onClick={() => {
                    setForm(EMPTY_FORM);
                    setFormError('');
                    setNotice(null);
                  }}
                  disabled={creating}
                >
                  Clear
                </button>
              </div>
            </form>
          </section>

          <section className={`${styles.panelSection} p-4 sm:p-5`} aria-labelledby="user-list-heading">
            <div className={styles.panelHeader}>
              <h2 id="user-list-heading" className={styles.panelTitle}>Existing accounts</h2>
              <button type="button" className={styles.ghostButton} onClick={loadUsers} disabled={usersLoading}>
                <i className="ri-refresh-line" aria-hidden="true"></i>
                {usersLoading ? 'Loading…' : 'Refresh'}
              </button>
            </div>

            {usersError && <p className={styles.errorText} role="alert">{usersError}</p>}

            {!usersError && usersLoading && users.length === 0 && (
              <p className={styles.mutedText}>Loading accounts…</p>
            )}

            {!usersLoading && users.length === 0 && !usersError && (
              <p className={styles.mutedText}>No accounts found.</p>
            )}

            {users.length > 0 && (
              <div className={styles.tableWrapper}>
                <table className={styles.table}>
                  <thead>
                    <tr>
                      <th scope="col">Email</th>
                      <th scope="col">Display name</th>
                      <th scope="col">Role</th>
                      <th scope="col">Student profile</th>
                      <th scope="col">Status</th>
                      <th scope="col"><span className="sr-only">Actions</span></th>
                    </tr>
                  </thead>
                  <tbody>
                    {users.map(account => (
                      <tr key={account.uid}>
                        <td data-label="Email">{account.email || '—'}</td>
                        <td data-label="Display name">{account.displayName || '—'}</td>
                        <td data-label="Role">
                          <span className={`${styles.roleChip} ${account.role === 'teacher' ? styles.roleTeacher : styles.roleStudent}`}>
                            {account.role || 'no role doc'}
                          </span>
                        </td>
                        <td data-label="Student profile">
                          {account.studentId ? studentsById.get(account.studentId) || account.studentId : '—'}
                        </td>
                        <td data-label="Status">
                          <span className={account.disabled ? styles.statusOff : styles.statusOn}>
                            {account.disabled ? 'Disabled' : 'Active'}
                          </span>
                        </td>
                        <td data-label="Actions">
                          <button
                            type="button"
                            className={styles.ghostButton}
                            onClick={() => toggleDisabled(account)}
                            disabled={busyUid === account.uid || account.uid === user?.uid}
                            title={account.uid === user?.uid ? 'You cannot disable your own account' : undefined}
                          >
                            {busyUid === account.uid
                              ? 'Saving…'
                              : account.disabled ? 'Enable' : 'Disable'}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      </main>
    </div>
  );
};

const ManageUsers = () => (
  <TeacherOnly>
    <ManageUsersContent />
  </TeacherOnly>
);

export default ManageUsers;
