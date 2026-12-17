import React, { useEffect } from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { CallProvider, useCall } from './CallContext';
import CallNotification from '../components/CallNotification/CallNotification';
import GlobalCallOverlay from '../components/GlobalCallOverlay/GlobalCallOverlay';
import { socketService } from '../services/socketService';

jest.mock('../services/socketService', () => {
  const listeners = new Map();
  const emitted = [];
  let connectCalls = 0;
  const socketService = {
    connect: async () => { connectCalls += 1; return { connected: true }; },
    emit: (event, payload, ack) => {
      emitted.push({ event, payload });
      if (typeof ack === 'function') ack({ allowed: true, state: 'connecting', roomId: 'call:teacher-uid' });
    },
    on: (event, callback) => {
      if (!listeners.has(event)) listeners.set(event, new Set());
      listeners.get(event).add(callback);
    },
    off: (event, callback) => listeners.get(event)?.delete(callback),
    getInstance: () => ({ connected: true }),
    __trigger(event, payload) { listeners.get(event)?.forEach(callback => callback(payload)); },
    __emitted: emitted,
    __connectCalls: () => connectCalls,
    __reset() {
      listeners.clear();
      emitted.length = 0;
      connectCalls = 0;
    },
  };
  return { socketService };
});

let lastPeerConnection;
let mediaTracks;
let mediaStream;

class MockPeerConnection {
  constructor(configuration) {
    this.configuration = configuration;
    this.connectionState = 'new';
    this.iceConnectionState = 'new';
    this.signalingState = 'stable';
    this.addedTracks = [];
    this.senders = [];
    lastPeerConnection = this;
  }
  addTrack(track, stream) {
    this.addedTracks.push({ track, stream });
    return { track, replaceTrack: jest.fn() };
  }
  async createAnswer() { return { type: 'answer', sdp: 'mock-answer' }; }
  async setRemoteDescription(description) { this.remoteDescription = description; }
  async setLocalDescription(description) { this.localDescription = description; }
  getSenders() { return this.senders; }
  close() { this.connectionState = 'closed'; }
}

const StudentCallHarness = () => {
  const call = useCall();
  useEffect(() => { call.initializeSocket(); }, [call.initializeSocket]);
  return (
    <main>
      <output data-testid="call-state">{call.callState}</output>
      <output data-testid="call-role">{call.userRole}</output>
      {call.targetId ? <GlobalCallOverlay /> : call.incomingCall ? (
        <CallNotification
          call={call.incomingCall}
          onAnswer={call.answerIncomingCall}
          onDecline={call.declineIncomingCall}
          isJoining={call.callState === 'connecting'}
        />
      ) : null}
    </main>
  );
};

describe('student call UI and WebRTC wiring', () => {
  beforeEach(() => {
    socketService.__reset();
    lastPeerConnection = null;
    mediaTracks = [
      { kind: 'audio', enabled: true, stop: jest.fn() },
      { kind: 'video', enabled: true, stop: jest.fn() },
    ];
    mediaStream = {
      getTracks: () => mediaTracks,
      getAudioTracks: () => [mediaTracks[0]],
      getVideoTracks: () => [mediaTracks[1]],
    };
    Object.defineProperty(global.navigator, 'mediaDevices', {
      configurable: true,
      value: { getUserMedia: jest.fn(async () => mediaStream) },
    });
    global.RTCPeerConnection = MockPeerConnection;
    global.RTCSessionDescription = class RTCSessionDescription { constructor(value) { Object.assign(this, value); } };
    global.RTCIceCandidate = class RTCIceCandidate { constructor(value) { Object.assign(this, value); } };
    global.Audio = jest.fn(() => ({ play: jest.fn(() => Promise.resolve()), pause: jest.fn() }));
  });

  afterEach(() => {
    delete global.RTCPeerConnection;
    delete global.RTCSessionDescription;
    delete global.RTCIceCandidate;
    delete global.Audio;
  });

  test('follows server call states and wires Join, Mute, Video toggle, and Leave without student initiation', async () => {
    render(<CallProvider><StudentCallHarness /></CallProvider>);
    await waitFor(() => expect(socketService.__connectCalls()).toBe(1));

    act(() => socketService.__trigger('socket-ready', { uid: 'student-uid', role: 'student' }));
    await waitFor(() => expect(screen.getByTestId('call-role')).toHaveTextContent('student'));
    act(() => socketService.__trigger('incoming-call', {
      teacherId: 'teacher-uid', roomId: 'call:teacher-uid', state: 'ringing',
    }));
    expect(screen.getByTestId('call-state')).toHaveTextContent('ringing');
    expect(screen.getByRole('button', { name: 'Join' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /start call/i })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Join' }));
    expect(screen.getByTestId('call-state')).toHaveTextContent('connecting');
    expect(socketService.__emitted).toContainEqual({
      event: 'join-call', payload: { teacherId: 'teacher-uid' },
    });
    expect(screen.queryByRole('button', { name: 'Join' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Mute microphone' })).toBeDisabled();

    act(() => socketService.__trigger('call-state', { state: 'connecting', roomId: 'call:teacher-uid' }));
    act(() => socketService.__trigger('call-joined', { roomId: 'call:teacher-uid', teacherId: 'teacher-uid' }));
    act(() => socketService.__trigger('offer', { type: 'offer', sdp: 'mock-offer' }));
    await waitFor(() => expect(lastPeerConnection?.localDescription?.type).toBe('answer'));
    expect(lastPeerConnection.configuration.iceServers).toHaveLength(2);
    expect(socketService.__emitted).toContainEqual({
      event: 'answer', payload: { answer: { type: 'answer', sdp: 'mock-answer' } },
    });

    fireEvent.click(screen.getByRole('button', { name: 'Mute microphone' }));
    expect(mediaTracks[0].enabled).toBe(false);
    expect(socketService.__emitted).toContainEqual({
      event: 'media-state', payload: { audioEnabled: false, videoEnabled: true },
    });

    fireEvent.click(screen.getByRole('button', { name: 'Turn video off' }));
    expect(mediaTracks[1].enabled).toBe(false);
    expect(socketService.__emitted).toContainEqual({
      event: 'media-state', payload: { audioEnabled: false, videoEnabled: false },
    });
    expect(screen.queryByRole('button', { name: /share screen/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /start call/i })).not.toBeInTheDocument();

    act(() => {
      lastPeerConnection.connectionState = 'connected';
      lastPeerConnection.onconnectionstatechange();
      socketService.__trigger('call-state', { state: 'connected', roomId: 'call:teacher-uid' });
    });
    expect(screen.getByTestId('call-state')).toHaveTextContent('connected');

    fireEvent.click(screen.getByRole('button', { name: 'Leave call' }));
    expect(socketService.__emitted).toContainEqual({ event: 'leave-call', payload: undefined });
    expect(screen.getByTestId('call-state')).toHaveTextContent('ended');
  });
});
