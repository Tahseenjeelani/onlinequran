// src/components/GlobalCallOverlay/GlobalCallOverlay.test.js
import React from 'react';
import { render, screen } from '@testing-library/react';
import GlobalCallOverlay from './GlobalCallOverlay';
import { useCall } from '../../context/CallContext';

jest.mock('../../context/CallContext', () => ({ useCall: jest.fn() }));

const baseCall = {
  localStream: null,
  remoteStream: null,
  endCurrentCall: jest.fn(),
  toggleAudio: jest.fn(),
  toggleVideo: jest.fn(),
  startScreenShare: jest.fn(),
  stopScreenShare: jest.fn(),
  isAudioEnabled: true,
  isVideoEnabled: true,
  isScreenSharing: false,
  connectionStatus: 'connecting',
  targetId: 'peer-1',
  userRole: 'student',
  callState: 'connecting',
  remoteMediaState: { audioEnabled: true, videoEnabled: true },
};

describe('call overlay', () => {
  test('renders nothing while no call is active', () => {
    useCall.mockReturnValue({ ...baseCall, targetId: null });
    const { container } = render(<GlobalCallOverlay />);
    expect(container).toBeEmptyDOMElement();
  });

  test('student gets mute, video and leave only', () => {
    useCall.mockReturnValue({ ...baseCall });
    render(<GlobalCallOverlay />);

    expect(screen.getByRole('button', { name: 'Mute microphone' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Turn video off' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Leave call' })).toBeInTheDocument();
    // Students can never initiate or share their screen.
    expect(screen.queryByRole('button', { name: /share screen/i })).not.toBeInTheDocument();
    expect(screen.queryByText(/start session/i)).not.toBeInTheDocument();
  });

  test('teacher gets Share screen only once the call is live', () => {
    useCall.mockReturnValue({ ...baseCall, userRole: 'teacher', callState: 'ringing', connectionStatus: 'disconnected' });
    const { rerender } = render(<GlobalCallOverlay />);
    expect(screen.queryByRole('button', { name: /share screen/i })).not.toBeInTheDocument();

    useCall.mockReturnValue({ ...baseCall, userRole: 'teacher', connectionStatus: 'connected', callState: 'connected' });
    rerender(<GlobalCallOverlay />);
    expect(screen.getByRole('button', { name: 'Share screen' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'End call' })).toBeInTheDocument();
  });

  test('shows the call state without any debug information', () => {
    useCall.mockReturnValue({ ...baseCall, callState: 'ringing', connectionStatus: 'disconnected' });
    render(<GlobalCallOverlay />);

    // Both the state badge and the centred status show the state.
    expect(screen.getAllByText('Ringing…').length).toBeGreaterThan(0);
    expect(screen.queryByText(/webrtc debug/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/offer sent/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/ice count/i)).not.toBeInTheDocument();
  });
});
