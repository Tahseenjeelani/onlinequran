// src/services/teacherNotesService.js
//
// Teacher-only progress notes (item 3).
//
// Firestore layout:
//   teacherNotes/{noteId}
//     studentId  - students/{profileId} document ID
//     teacherId  - auth uid of the teacher who wrote it
//     date       - "YYYY-MM-DD" (the day the note is about)
//     content    - free text (daily progress)
//     createdAt / updatedAt - ISO strings
//
// Students can never read this collection: the rules in firestore.rules only
// allow `isTeacher()` to read or write it.

import { db } from '../firebase';
import { todayIsoDate } from '../utils/dateUtils';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocs,
  query,
  updateDoc,
  where,
} from 'firebase/firestore';

export const TEACHER_NOTES_COLLECTION = 'teacherNotes';

export { todayIsoDate };

export const normalizeNote = (id, data = {}) => ({
  id,
  studentId: data.studentId || '',
  teacherId: data.teacherId || '',
  date: data.date || '',
  content: data.content || '',
  createdAt: data.createdAt || '',
  updatedAt: data.updatedAt || '',
});

const sortNotes = notes =>
  [...notes].sort((a, b) => {
    if (a.date !== b.date) return b.date.localeCompare(a.date);
    return String(b.createdAt).localeCompare(String(a.createdAt));
  });

export const teacherNotesService = {
  /**
   * Notes for one student, newest first. Sorted client-side so no composite
   * index (studentId + date) has to be created in the console.
   */
  async listForStudent(studentId) {
    if (!studentId) return [];
    const snapshot = await getDocs(
      query(collection(db, TEACHER_NOTES_COLLECTION), where('studentId', '==', studentId))
    );
    return sortNotes(snapshot.docs.map(item => normalizeNote(item.id, item.data())));
  },

  async create({ studentId, teacherId, date, content }) {
    const now = new Date().toISOString();
    const payload = {
      studentId,
      teacherId,
      date: date || todayIsoDate(),
      content,
      createdAt: now,
      updatedAt: now,
    };
    const created = await addDoc(collection(db, TEACHER_NOTES_COLLECTION), payload);
    return normalizeNote(created.id, payload);
  },

  async update(noteId, { date, content }) {
    await updateDoc(doc(db, TEACHER_NOTES_COLLECTION, noteId), {
      date,
      content,
      updatedAt: new Date().toISOString(),
    });
  },

  async remove(noteId) {
    await deleteDoc(doc(db, TEACHER_NOTES_COLLECTION, noteId));
  },
};

export default teacherNotesService;
