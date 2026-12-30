// src/services/teacherAdminService.js
//
// Client side of the teacher-only account endpoints (item 2).
//
// Accounts are created on the signaling server with the Firebase Admin SDK
// (`createUser`). The client SDK is deliberately NOT used for this: it would sign
// the teacher out (and is rate limited).
//
// Every call sends the teacher's Firebase ID token in the Authorization header;
// the server verifies the token and re-checks users/{uid}.role === 'teacher'.

import { auth } from '../firebase';
import { SIGNALING_SERVER_URL } from '../config/signaling';

const TEACHER_API = `${SIGNALING_SERVER_URL}/api/teacher`;

const authHeaders = async () => {
  const currentUser = auth && auth.currentUser;
  if (!currentUser) throw new Error('Your session expired. Sign in as a teacher again.');
  const idToken = await currentUser.getIdToken();
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${idToken}`,
  };
};

const readResponse = async response => {
  let body = null;
  try {
    body = await response.json();
  } catch (error) {
    /* non-JSON error page */
  }
  if (!response.ok || body?.ok === false) {
    throw new Error(body?.error || `Request failed (${response.status}).`);
  }
  return body;
};

export const teacherAdminService = {
  /** Existing accounts + their role document (teacher-only). */
  async listUsers() {
    const response = await fetch(`${TEACHER_API}/users`, {
      method: 'GET',
      headers: await authHeaders(),
      cache: 'no-store',
    });
    const body = await readResponse(response);
    return body.users || [];
  },

  /**
   * Creates the Firebase Auth account and the users/{uid} role document.
   * @param {{email: string, password: string, displayName?: string, role?: 'student'|'teacher', studentId?: string}} payload
   */
  async createUser(payload) {
    const response = await fetch(`${TEACHER_API}/users`, {
      method: 'POST',
      headers: await authHeaders(),
      body: JSON.stringify(payload),
    });
    return readResponse(response);
  },

  /** Enable/disable an account (Admin SDK updateUser). */
  async setUserDisabled(uid, disabled) {
    const response = await fetch(`${TEACHER_API}/users/${encodeURIComponent(uid)}`, {
      method: 'PATCH',
      headers: await authHeaders(),
      body: JSON.stringify({ disabled: Boolean(disabled) }),
    });
    return readResponse(response);
  },
};

export default teacherAdminService;
