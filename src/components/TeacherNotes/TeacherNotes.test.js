// src/components/TeacherNotes/TeacherNotes.test.js
//
// Items 3/5 verification on the client side: the notes section only renders for
// a teacher, and saving a note writes to the teacherNotes collection with the
// documented shape.

import React from 'react';
import { render, screen, fireEvent, act } from '@testing-library/react';
import TeacherNotes from './TeacherNotes';
import { teacherNotesService } from '../../services/teacherNotesService';

const mockSession = { status: 'authenticated', role: 'teacher', user: { uid: 'teacher-uid' } };

jest.mock('../../context/SessionContext', () => ({
  useSession: () => mockSession,
}));

jest.mock('../../services/teacherNotesService', () => ({
  TEACHER_NOTES_COLLECTION: 'teacherNotes',
  teacherNotesService: {
    listForStudent: jest.fn(() => Promise.resolve([])),
    create: jest.fn(() => Promise.resolve({ id: 'note-1' })),
    update: jest.fn(() => Promise.resolve()),
    remove: jest.fn(() => Promise.resolve()),
  },
}));

const students = [{ id: 'profile-1', name: 'Ali Khan' }];

describe('TeacherNotes', () => {
  beforeEach(() => {
    // CRA's Jest config resets mock implementations before every test.
    teacherNotesService.listForStudent.mockResolvedValue([]);
    teacherNotesService.create.mockResolvedValue({ id: 'note-1' });
    teacherNotesService.update.mockResolvedValue(undefined);
    teacherNotesService.remove.mockResolvedValue(undefined);
    mockSession.role = 'teacher';
  });

  test('is not rendered for a student account', () => {
    mockSession.role = 'student';
    const { container } = render(<TeacherNotes students={students} />);
    expect(container).toBeEmptyDOMElement();
    expect(teacherNotesService.listForStudent).not.toHaveBeenCalled();
  });

  test('renders for a teacher and saves a note for the selected student', async () => {
    mockSession.role = 'teacher';
    render(<TeacherNotes students={students} />);

    expect(screen.getByText(/Teacher notes/i)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Student'), { target: { value: 'profile-1' } });
    await act(async () => {
      await Promise.resolve();
    });

    fireEvent.change(screen.getByLabelText('Note'), { target: { value: 'Recited Surah Al-Baqarah 1-10.' } });
    await act(async () => {
      fireEvent.submit(screen.getByRole('button', { name: /Save note/i }));
      await Promise.resolve();
    });

    expect(teacherNotesService.create).toHaveBeenCalledTimes(1);
    expect(teacherNotesService.create).toHaveBeenCalledWith(
      expect.objectContaining({
        studentId: 'profile-1',
        teacherId: 'teacher-uid',
        content: 'Recited Surah Al-Baqarah 1-10.',
      })
    );
  });
});
