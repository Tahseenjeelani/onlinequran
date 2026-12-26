// src/components/CallNotification/CallNotification.test.js
import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import CallNotification from './CallNotification';
import { CALL_RING_SOUND } from '../../config/sounds';

describe('incoming call notification', () => {
  let playMock;

  beforeEach(() => {
    playMock = jest.fn(() => Promise.resolve());
    global.Audio = jest.fn(() => ({
      loop: false,
      volume: 1,
      currentTime: 0,
      play: playMock,
      pause: jest.fn(),
    }));
  });

  afterEach(() => {
    delete global.Audio;
  });

  test('rings with the bundled local sound file, never an external URL', () => {
    render(<CallNotification call={{ teacherId: 'teacher-1' }} onAnswer={() => {}} onDecline={() => {}} />);

    expect(CALL_RING_SOUND).toMatch(/^\/sounds\/call-ring\./);
    expect(CALL_RING_SOUND).not.toMatch(/^https?:/);
    expect(global.Audio).toHaveBeenCalledWith(CALL_RING_SOUND);
    expect(playMock).toHaveBeenCalled();
  });

  test('keeps a large tappable Join/Leave pair and reports the answer', () => {
    const onAnswer = jest.fn();
    const onDecline = jest.fn();
    render(<CallNotification call={{ teacherId: 'teacher-1' }} onAnswer={onAnswer} onDecline={onDecline} />);

    fireEvent.click(screen.getByRole('button', { name: 'Join' }));
    expect(onAnswer).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: 'Leave' }));
    expect(onDecline).toHaveBeenCalledTimes(1);
  });

  test('shows a visual ringing state and a retry when autoplay is blocked', async () => {
    playMock.mockImplementation(() => Promise.reject(new Error('NotAllowedError')));

    render(<CallNotification call={{ teacherId: 'teacher-1' }} onAnswer={() => {}} onDecline={() => {}} />);

    expect(screen.getByText('Ringing')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Play ringtone' })).toBeInTheDocument());

    playMock.mockImplementation(() => Promise.resolve());
    fireEvent.click(screen.getByRole('button', { name: 'Play ringtone' }));
    expect(playMock).toHaveBeenCalledTimes(2);
  });
});
