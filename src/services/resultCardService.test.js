// src/services/resultCardService.test.js
//
// Item 4 helpers: default heading, row compaction and normalisation of loaded
// documents (teacher-only collection).

import {
  compactRows,
  defaultCardTitle,
  formatCardDate,
  normalizeCard,
} from './resultCardService';

describe('result card helpers', () => {
  test('builds the default heading from the date', () => {
    expect(defaultCardTitle('2026-12-26')).toBe('Nazra Test - 26 Dec 2026');
    expect(defaultCardTitle('')).toBe('Nazra Test');
    expect(formatCardDate('2026-12-26')).toBe('26 Dec 2026');
    expect(formatCardDate('not-a-date')).toBe('not-a-date');
  });

  test('drops blank rows and trims the rest', () => {
    const rows = [
      { studentName: '  Ali Khan ', marks: ' 18 ', remarks: ' Good tajweed ' },
      { studentName: '', marks: '', remarks: '' },
      { studentName: 'Fatima', marks: 20, remarks: '' },
    ];

    expect(compactRows(rows)).toEqual([
      { studentName: 'Ali Khan', studentId: '', marks: '18', remarks: 'Good tajweed' },
      { studentName: 'Fatima', studentId: '', marks: '20', remarks: '' },
    ]);
  });

  test('normalises a Firestore document without losing rows', () => {
    const card = normalizeCard('card-1', {
      title: 'Nazra Test - 26 Dec 2026',
      date: '2026-12-26',
      teacherId: 'teacher-uid',
      rows: [{ studentName: 'Ali Khan', marks: 18, remarks: 'Good' }],
      createdAt: 'created',
      updatedAt: 'updated',
    });

    expect(card).toMatchObject({
      id: 'card-1',
      title: 'Nazra Test - 26 Dec 2026',
      date: '2026-12-26',
      teacherId: 'teacher-uid',
      rows: [{ studentName: 'Ali Khan', studentId: '', marks: '18', remarks: 'Good' }],
    });
  });
});
