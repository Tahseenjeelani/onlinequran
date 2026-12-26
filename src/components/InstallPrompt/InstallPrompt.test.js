import React from 'react';
import { render, screen, fireEvent, act } from '@testing-library/react';
import InstallPrompt from './InstallPrompt';

// jsdom has no matchMedia
beforeAll(() => {
  window.matchMedia = window.matchMedia || (query => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  }));
});

const fireInstallPrompt = () => {
  const event = new Event('beforeinstallprompt');
  event.preventDefault = jest.fn();
  event.prompt = jest.fn();
  event.userChoice = Promise.resolve({ outcome: 'accepted' });
  act(() => {
    window.dispatchEvent(event);
  });
  return event;
};

describe('InstallPrompt', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('renders nothing until the browser signals installability', () => {
    const { container } = render(<InstallPrompt />);
    expect(container).toBeEmptyDOMElement();
    expect(screen.queryByLabelText(/install app/i)).not.toBeInTheDocument();
  });

  it('shows the install button after beforeinstallprompt and replays the prompt on click', async () => {
    render(<InstallPrompt />);

    const event = fireInstallPrompt();
    expect(event.preventDefault).toHaveBeenCalled();

    const button = await screen.findByLabelText(/install app/i);
    await act(async () => {
      fireEvent.click(button);
      await Promise.resolve();
    });

    expect(event.prompt).toHaveBeenCalled();
    // the deferred event is single-use, so the button goes away
    expect(screen.queryByLabelText(/install app/i)).not.toBeInTheDocument();
  });

  it('hides the button once the app reports that it was installed', async () => {
    render(<InstallPrompt />);
    fireInstallPrompt();
    expect(await screen.findByLabelText(/install app/i)).toBeInTheDocument();

    act(() => {
      window.dispatchEvent(new Event('appinstalled'));
    });

    expect(screen.queryByLabelText(/install app/i)).not.toBeInTheDocument();
  });
});
