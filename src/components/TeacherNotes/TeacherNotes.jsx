// src/components/TeacherNotes/TeacherNotes.jsx
//
// Item 3: teacher-only daily progress notes, shown inside the teacher's file
// area (next to file sharing).
//
// Notes live in the teacherNotes collection and are readable/writable only by
// teachers (firestore.rules). The component additionally renders nothing for a
// student account - defense in depth, never the only protection.

import React, { useCallback, useEffect, useState } from 'react';
import { useSession } from '../../context/SessionContext';
import {
  TEACHER_NOTES_COLLECTION,
  teacherNotesService,
} from '../../services/teacherNotesService';
import { formatIsoDate, todayIsoDate } from '../../utils/dateUtils';
import styles from './TeacherNotes.module.css';

const TeacherNotes = ({ students = [] }) => {
  const { user, role } = useSession();
  const [studentId, setStudentId] = useState('');
  const [notes, setNotes] = useState([]);
  const [date, setDate] = useState(todayIsoDate());
  const [content, setContent] = useState('');
  const [editingId, setEditingId] = useState(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const loadNotes = useCallback(async id => {
    if (!id) {
      setNotes([]);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const list = await teacherNotesService.listForStudent(id);
      setNotes(list);
    } catch (loadError) {
      setError(`Could not load notes: ${loadError.message}`);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadNotes(studentId);
  }, [studentId, loadNotes]);

  if (role !== 'teacher') return null;

  const resetEditor = () => {
    setEditingId(null);
    setDate(todayIsoDate());
    setContent('');
  };

  const handleSubmit = async event => {
    event.preventDefault();
    if (!studentId) {
      setError('Select a student first.');
      return;
    }
    if (!content.trim()) {
      setError('Write the note before saving.');
      return;
    }

    setSaving(true);
    setError('');
    setNotice('');
    try {
      if (editingId) {
        await teacherNotesService.update(editingId, { date, content: content.trim() });
        setNotice('Note updated.');
      } else {
        await teacherNotesService.create({
          studentId,
          teacherId: user?.uid || '',
          date,
          content: content.trim(),
        });
        setNotice('Note saved.');
      }
      resetEditor();
      await loadNotes(studentId);
    } catch (saveError) {
      setError(`Could not save the note: ${saveError.message}`);
    } finally {
      setSaving(false);
    }
  };

  const startEditing = note => {
    setEditingId(note.id);
    setDate(note.date || todayIsoDate());
    setContent(note.content || '');
    setNotice('');
    setError('');
  };

  const handleDelete = async note => {
    if (typeof window !== 'undefined' && !window.confirm('Delete this note?')) return;
    setError('');
    setNotice('');
    try {
      await teacherNotesService.remove(note.id);
      if (editingId === note.id) resetEditor();
      await loadNotes(studentId);
      setNotice('Note deleted.');
    } catch (deleteError) {
      setError(`Could not delete the note: ${deleteError.message}`);
    }
  };

  const selectedStudent = students.find(student => student.id === studentId);

  return (
    <div className={styles.notes}>
      <div className={styles.header}>
        <h2 className={styles.title}>
          <i className="ri-sticky-note-line" aria-hidden="true"></i> Teacher notes
          <span className={styles.privateBadge}>teacher only</span>
        </h2>
        <p className={styles.hint}>
          Daily progress notes for one student, stored in <code>{TEACHER_NOTES_COLLECTION}</code>.
          Students cannot see this section.
        </p>
      </div>

      <label className={styles.field}>
        <span className={styles.label}>Student</span>
        <select
          className={styles.input}
          value={studentId}
          onChange={event => {
            setStudentId(event.target.value);
            resetEditor();
            setNotice('');
            setError('');
          }}
        >
          <option value="">Select a student…</option>
          {students.map(student => (
            <option key={student.id} value={student.id}>
              {student.name || student.id}
            </option>
          ))}
        </select>
      </label>

      {studentId && (
        <>
          <form className={styles.editor} onSubmit={handleSubmit}>
            <label className={styles.field}>
              <span className={styles.label}>Date</span>
              <input
                type="date"
                className={styles.input}
                value={date}
                onChange={event => setDate(event.target.value)}
              />
            </label>

            <label className={styles.field}>
              <span className={styles.label}>Note</span>
              <textarea
                className={`${styles.input} ${styles.textarea}`}
                rows={3}
                value={content}
                onChange={event => setContent(event.target.value)}
                placeholder={`Daily progress for ${selectedStudent?.name || 'this student'}…`}
              />
            </label>

            <div className={styles.actions}>
              <button type="submit" className={styles.primaryButton} disabled={saving}>
                {saving ? 'Saving…' : editingId ? 'Update note' : 'Save note'}
              </button>
              {editingId && (
                <button type="button" className={styles.secondaryButton} onClick={resetEditor} disabled={saving}>
                  Cancel edit
                </button>
              )}
            </div>
          </form>

          {error && <p className={styles.errorText} role="alert">{error}</p>}
          {notice && <p className={styles.noticeText} role="status">{notice}</p>}

          <div className={styles.list} aria-live="polite">
            {loading && <p className={styles.mutedText}>Loading notes…</p>}
            {!loading && notes.length === 0 && !error && (
              <p className={styles.mutedText}>No notes for this student yet.</p>
            )}
            {notes.map(note => (
              <article key={note.id} className={styles.noteCard}>
                <div className={styles.noteMeta}>
                  <span className={styles.noteDate}>
                    <i className="ri-calendar-line" aria-hidden="true"></i> {formatIsoDate(note.date)}
                  </span>
                  {note.updatedAt && note.updatedAt !== note.createdAt && (
                    <span className={styles.editedTag}>edited</span>
                  )}
                </div>
                <p className={styles.noteContent}>{note.content}</p>
                <div className={styles.noteActions}>
                  <button type="button" className={styles.linkButton} onClick={() => startEditing(note)}>
                    <i className="ri-edit-line" aria-hidden="true"></i> Edit
                  </button>
                  <button
                    type="button"
                    className={`${styles.linkButton} ${styles.dangerLink}`}
                    onClick={() => handleDelete(note)}
                  >
                    <i className="ri-delete-bin-line" aria-hidden="true"></i> Delete
                  </button>
                </div>
              </article>
            ))}
          </div>
        </>
      )}
    </div>
  );
};

export default TeacherNotes;
