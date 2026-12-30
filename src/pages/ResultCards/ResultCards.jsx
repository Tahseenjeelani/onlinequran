// src/pages/ResultCards/ResultCards.jsx
//
// Item 4: routine Nazra test result cards (teacher-only).
//
// Deliberately simple: an editable heading, a date, and rows of
// { student name, obtained marks, remarks }. Saved cards are loaded back into
// the editor and can be printed / saved as PDF via the browser.

import React, { useCallback, useEffect, useState } from 'react';
import { collection, getDocs } from 'firebase/firestore';
import Header from '../../components/Header/Header';
import TeacherOnly from '../../components/TeacherOnly/TeacherOnly';
import { db } from '../../firebase';
import { useSession } from '../../context/SessionContext';
import {
  RESULT_CARDS_COLLECTION,
  defaultCardTitle,
  emptyRow,
  formatCardDate,
  resultCardService,
  todayIsoDate,
} from '../../services/resultCardService';
import styles from './ResultCards.module.css';

const ResultCardsContent = () => {
  const { user } = useSession();
  const [cards, setCards] = useState([]);
  const [students, setStudents] = useState([]);
  const [title, setTitle] = useState(() => defaultCardTitle(todayIsoDate()));
  const [date, setDate] = useState(todayIsoDate());
  const [rows, setRows] = useState([emptyRow(), emptyRow()]);
  const [editingId, setEditingId] = useState(null);
  const [saving, setSaving] = useState(false);
  const [loadingCards, setLoadingCards] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const loadCards = useCallback(async () => {
    setLoadingCards(true);
    try {
      const list = await resultCardService.list();
      setCards(list);
      setError('');
    } catch (loadError) {
      setError(`Could not load saved result cards: ${loadError.message}`);
    } finally {
      setLoadingCards(false);
    }
  }, []);

  useEffect(() => {
    loadCards();
  }, [loadCards]);

  // Student names are offered as suggestions; free text is still allowed.
  useEffect(() => {
    let cancelled = false;
    const loadStudents = async () => {
      try {
        const snapshot = await getDocs(collection(db, 'students'));
        if (cancelled) return;
        setStudents(snapshot.docs.map(item => ({ id: item.id, name: item.data().name || item.id })));
      } catch (loadError) {
        /* suggestions are optional */
      }
    };
    loadStudents();
    return () => {
      cancelled = true;
    };
  }, []);

  const resetEditor = () => {
    setEditingId(null);
    setTitle(defaultCardTitle(todayIsoDate()));
    setDate(todayIsoDate());
    setRows([emptyRow(), emptyRow()]);
    setNotice('');
    setError('');
  };

  const updateRow = (index, field, value) => {
    setRows(previous =>
      previous.map((row, rowIndex) => (rowIndex === index ? { ...row, [field]: value } : row))
    );
  };

  const addRow = () => setRows(previous => [...previous, emptyRow()]);

  const removeRow = index =>
    setRows(previous =>
      previous.length === 1 ? [emptyRow()] : previous.filter((_, rowIndex) => rowIndex !== index)
    );

  const handleSave = async event => {
    event.preventDefault();
    if (!title.trim()) {
      setError('Give the result card a heading.');
      return;
    }
    setSaving(true);
    setError('');
    setNotice('');
    try {
      if (editingId) {
        await resultCardService.update(editingId, { title: title.trim(), date, rows });
        setNotice('Result card updated.');
      } else {
        const created = await resultCardService.create({
          title: title.trim(),
          date,
          teacherId: user?.uid || '',
          rows,
        });
        // Keep the saved card in the editor (and switch to update mode) so it can
        // be printed right away and saved again without creating a duplicate.
        setEditingId(created.id);
        setNotice('Result card saved.');
      }
      await loadCards();
    } catch (saveError) {
      setError(`Could not save the result card: ${saveError.message}`);
    } finally {
      setSaving(false);
    }
  };

  const loadCard = card => {
    setEditingId(card.id);
    setTitle(card.title);
    setDate(card.date || todayIsoDate());
    setRows(card.rows.length ? card.rows.map(row => ({ ...row })) : [emptyRow()]);
    setNotice(`Loaded “${card.title}”.`);
    setError('');
    if (typeof window !== 'undefined') window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const deleteCard = async card => {
    if (typeof window !== 'undefined' && !window.confirm(`Delete “${card.title}”?`)) return;
    try {
      await resultCardService.remove(card.id);
      if (editingId === card.id) resetEditor();
      await loadCards();
      setNotice('Result card deleted.');
    } catch (deleteError) {
      setError(`Could not delete the result card: ${deleteError.message}`);
    }
  };

  const handlePrint = () => {
    if (typeof window !== 'undefined') window.print();
  };

  return (
    <div className="min-h-screen flex flex-col">
      <Header showBackButton backUrl="/teacher-landing" title="Result Card" />
      <main className="flex-grow app-main app-main--tall pb-8 px-3 sm:px-4">
        <div className={`${styles.page} mx-auto w-full`}>
          <div className={styles.pageHeader}>
            <div>
              <h1 className={styles.heading}>Nazra Test Result Card</h1>
              <p className={styles.subheading}>
                Heading, student names, obtained marks and remarks — saved in{' '}
                <code>{RESULT_CARDS_COLLECTION}</code> and visible to the teacher only.
              </p>
            </div>
            <div className={`${styles.headerActions} ${styles.noPrint}`}>
              <button type="button" className={styles.secondaryButton} onClick={handlePrint}>
                <i className="ri-printer-line" aria-hidden="true"></i> Print / PDF
              </button>
              <button type="button" className={styles.secondaryButton} onClick={resetEditor}>
                <i className="ri-add-line" aria-hidden="true"></i> New card
              </button>
            </div>
          </div>

          {error && <p className={styles.errorText} role="alert">{error}</p>}
          {notice && <p className={styles.noticeText} role="status">{notice}</p>}

          <section className={styles.printArea} aria-labelledby="result-card-heading">
            <form onSubmit={handleSave}>
              <div className={styles.cardHead}>
                <label className={`${styles.field} ${styles.titleField}`}>
                  <span className={styles.label}>Heading</span>
                  <input
                    type="text"
                    className={styles.input}
                    value={title}
                    onChange={event => setTitle(event.target.value)}
                    placeholder="Nazra Test — 26 Dec 2026"
                    aria-label="Result card heading"
                  />
                </label>
                <label className={styles.field}>
                  <span className={styles.label}>Date</span>
                  <input
                    type="date"
                    className={styles.input}
                    value={date}
                    onChange={event => setDate(event.target.value)}
                  />
                </label>
              </div>

              <div className={styles.tableWrapper}>
                <table className={styles.table}>
                  <thead>
                    <tr>
                      <th scope="col">#</th>
                      <th scope="col">Student name</th>
                      <th scope="col">Obtained marks</th>
                      <th scope="col">Remarks</th>
                      <th scope="col" className={styles.noPrint}><span className="sr-only">Row actions</span></th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((row, index) => (
                      <tr key={`row-${index}`}>
                        <td className={styles.rowNumber}>{index + 1}</td>
                        <td>
                          <input
                            type="text"
                            list="result-card-students"
                            className={styles.input}
                            value={row.studentName}
                            onChange={event => {
                              const name = event.target.value;
                              const match = students.find(student => student.name === name);
                              setRows(previous =>
                                previous.map((item, rowIndex) =>
                                  rowIndex === index
                                    ? { ...item, studentName: name, studentId: match ? match.id : item.studentId }
                                    : item
                                )
                              );
                            }}
                            placeholder="Student name"
                            aria-label={`Student name, row ${index + 1}`}
                          />
                        </td>
                        <td>
                          <input
                            type="number"
                            inputMode="decimal"
                            min="0"
                            step="0.5"
                            className={`${styles.input} ${styles.marksInput}`}
                            value={row.marks}
                            onChange={event => updateRow(index, 'marks', event.target.value)}
                            placeholder="—"
                            aria-label={`Obtained marks, row ${index + 1}`}
                          />
                        </td>
                        <td>
                          <input
                            type="text"
                            className={styles.input}
                            value={row.remarks}
                            onChange={event => updateRow(index, 'remarks', event.target.value)}
                            placeholder="Remarks"
                            aria-label={`Remarks, row ${index + 1}`}
                          />
                        </td>
                        <td className={styles.noPrint}>
                          <button
                            type="button"
                            className={styles.iconButton}
                            onClick={() => removeRow(index)}
                            aria-label={`Remove row ${index + 1}`}
                          >
                            <i className="ri-close-line" aria-hidden="true"></i>
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <datalist id="result-card-students">
                {students.map(student => (
                  <option key={student.id} value={student.name} />
                ))}
              </datalist>

              <div className={`${styles.actions} ${styles.noPrint}`}>
                <button type="button" className={styles.secondaryButton} onClick={addRow}>
                  <i className="ri-add-line" aria-hidden="true"></i> Add row
                </button>
                <button type="submit" className={styles.primaryButton} disabled={saving}>
                  {saving ? 'Saving…' : editingId ? 'Update result card' : 'Save result card'}
                </button>
                {editingId && (
                  <button type="button" className={styles.secondaryButton} onClick={resetEditor}>
                    Cancel edit
                  </button>
                )}
              </div>

              <p className={styles.printMeta}>
                Teacher: {user?.email || '—'} · {formatCardDate(date)}
              </p>
            </form>
          </section>

          <section className={`${styles.savedSection} ${styles.noPrint}`} aria-labelledby="saved-cards-heading">
            <div className={styles.savedHeader}>
              <h2 id="saved-cards-heading" className={styles.panelTitle}>Saved result cards</h2>
              <button type="button" className={styles.ghostButton} onClick={loadCards} disabled={loadingCards}>
                <i className="ri-refresh-line" aria-hidden="true"></i>
                {loadingCards ? 'Loading…' : 'Refresh'}
              </button>
            </div>

            {!loadingCards && cards.length === 0 && (
              <p className={styles.mutedText}>No result cards saved yet.</p>
            )}

            <ul className={styles.savedList}>
              {cards.map(card => (
                <li key={card.id} className={styles.savedItem}>
                  <div className={styles.savedInfo}>
                    <span className={styles.savedTitle}>{card.title}</span>
                    <span className={styles.savedMeta}>
                      {formatCardDate(card.date)} · {card.rows.length} student{card.rows.length === 1 ? '' : 's'}
                    </span>
                  </div>
                  <div className={styles.savedActions}>
                    <button type="button" className={styles.linkButton} onClick={() => loadCard(card)}>
                      <i className="ri-folder-open-line" aria-hidden="true"></i> Load
                    </button>
                    <button
                      type="button"
                      className={`${styles.linkButton} ${styles.dangerLink}`}
                      onClick={() => deleteCard(card)}
                    >
                      <i className="ri-delete-bin-line" aria-hidden="true"></i> Delete
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        </div>
      </main>
    </div>
  );
};

const ResultCards = () => (
  <TeacherOnly>
    <ResultCardsContent />
  </TeacherOnly>
);

export default ResultCards;
