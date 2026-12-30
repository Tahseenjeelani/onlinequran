// src/services/resultCardService.js
//
// Routine Nazra test result cards (item 4).
//
// Firestore layout:
//   resultCards/{cardId}
//     title      - editable heading, e.g. "Nazra Test - 26 Dec 2026"
//     date       - "YYYY-MM-DD"
//     teacherId  - auth uid of the teacher
//     rows       - [{ studentName, studentId, marks, remarks }]
//     createdAt / updatedAt - ISO strings
//
// Teacher-only: students can neither read nor write this collection (see
// firestore.rules). The card is intentionally simple - heading, names, obtained
// marks, remarks - with no grading/aggregation logic.

import { db } from '../firebase';
import { formatIsoDate, todayIsoDate } from '../utils/dateUtils';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocs,
  updateDoc,
} from 'firebase/firestore';

export const RESULT_CARDS_COLLECTION = 'resultCards';

export const emptyRow = () => ({ studentName: '', studentId: '', marks: '', remarks: '' });

export const formatCardDate = formatIsoDate;
export { todayIsoDate };

export const defaultCardTitle = (isoDate = '') =>
  isoDate ? `Nazra Test - ${formatCardDate(isoDate)}` : 'Nazra Test';

export const normalizeCard = (id, data = {}) => ({
  id,
  title: data.title || '',
  date: data.date || '',
  teacherId: data.teacherId || '',
  rows: Array.isArray(data.rows)
    ? data.rows.map(row => ({
        studentName: row?.studentName || '',
        studentId: row?.studentId || '',
        marks: row?.marks === 0 || row?.marks ? String(row.marks) : '',
        remarks: row?.remarks || '',
      }))
    : [],
  createdAt: data.createdAt || '',
  updatedAt: data.updatedAt || '',
});

/** Rows that actually contain something (blank rows are not persisted). */
export const compactRows = rows =>
  (rows || [])
    .map(row => ({
      studentName: (row.studentName || '').trim(),
      studentId: row.studentId || '',
      marks: row.marks === '' || row.marks === null || row.marks === undefined ? '' : String(row.marks).trim(),
      remarks: (row.remarks || '').trim(),
    }))
    .filter(row => row.studentName || row.marks !== '' || row.remarks);

const getCards = async () => {
  const snapshot = await getDocs(collection(db, RESULT_CARDS_COLLECTION));
  return snapshot.docs
    .map(item => normalizeCard(item.id, item.data()))
    .sort((a, b) => String(b.date).localeCompare(String(a.date)) || String(b.createdAt).localeCompare(String(a.createdAt)));
};

export const resultCardService = {
  list: getCards,

  async create({ title, date, teacherId, rows }) {
    const now = new Date().toISOString();
    const payload = {
      title,
      date,
      teacherId,
      rows: compactRows(rows),
      createdAt: now,
      updatedAt: now,
    };
    const created = await addDoc(collection(db, RESULT_CARDS_COLLECTION), payload);
    return normalizeCard(created.id, payload);
  },

  async update(cardId, { title, date, rows }) {
    const payload = {
      title,
      date,
      rows: compactRows(rows),
      updatedAt: new Date().toISOString(),
    };
    await updateDoc(doc(db, RESULT_CARDS_COLLECTION, cardId), payload);
    return { ...payload };
  },

  async remove(cardId) {
    await deleteDoc(doc(db, RESULT_CARDS_COLLECTION, cardId));
  },
};

export default resultCardService;
