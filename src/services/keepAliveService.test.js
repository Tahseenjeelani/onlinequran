import { keepAliveService, KEEP_ALIVE_INTERVAL_MS } from './keepAliveService';
import { HEALTH_CHECK_URL } from '../config/signaling';

// Monday 2026-12-28, 11:30 PKT (06:30 UTC) - inside the teaching window.
const MONDAY_1130_PKT = new Date('2026-12-28T06:30:00Z');

describe('teacher-bound render keep-alive', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(MONDAY_1130_PKT);
    global.fetch = jest.fn(() => Promise.resolve({ ok: true }));
  });

  afterEach(() => {
    keepAliveService.stop();
    jest.useRealTimers();
    delete global.fetch;
  });

  test('pings every 12 minutes (under Render 15-minute spin-down)', () => {
    expect(KEEP_ALIVE_INTERVAL_MS).toBe(12 * 60 * 1000);

    keepAliveService.setShouldPing(() => true);
    keepAliveService.start(); // immediate ping wakes a spun-down instance

    expect(global.fetch).toHaveBeenCalledTimes(1);
    expect(global.fetch.mock.calls[0][0]).toBe(HEALTH_CHECK_URL);
    expect(global.fetch.mock.calls[0][1]).toMatchObject({ method: 'GET', mode: 'no-cors' });

    jest.advanceTimersByTime(KEEP_ALIVE_INTERVAL_MS);
    expect(global.fetch).toHaveBeenCalledTimes(2);

    jest.advanceTimersByTime(KEEP_ALIVE_INTERVAL_MS);
    expect(global.fetch).toHaveBeenCalledTimes(3);
    expect(keepAliveService.isRunning()).toBe(true);
  });

  test('never pings while the predicate is false (student, hidden tab, off-hours)', () => {
    keepAliveService.setShouldPing(() => false);
    keepAliveService.start();

    jest.advanceTimersByTime(KEEP_ALIVE_INTERVAL_MS * 3);
    expect(global.fetch).not.toHaveBeenCalled();
    expect(keepAliveService.isRunning()).toBe(false);
  });

  test('stops as soon as the page is hidden or the teaching window closes', () => {
    let allowed = true;
    keepAliveService.setShouldPing(() => allowed);
    keepAliveService.start();
    expect(global.fetch).toHaveBeenCalledTimes(1);

    // Tab hidden / 18:00 reached.
    allowed = false;
    keepAliveService.refresh();
    expect(keepAliveService.isRunning()).toBe(false);

    jest.advanceTimersByTime(KEEP_ALIVE_INTERVAL_MS * 2);
    expect(global.fetch).toHaveBeenCalledTimes(1);
  });

  test('a tick that lands outside the window does not ping and clears itself', () => {
    let allowed = true;
    keepAliveService.setShouldPing(() => allowed);
    keepAliveService.start();
    expect(global.fetch).toHaveBeenCalledTimes(1);

    allowed = false; // e.g. the clock crossed 18:00 between re-checks
    jest.advanceTimersByTime(KEEP_ALIVE_INTERVAL_MS);
    expect(global.fetch).toHaveBeenCalledTimes(1);
    expect(keepAliveService.isRunning()).toBe(false);
  });

  test('refresh({ immediate: true }) wakes the server as soon as the tab is visible again', () => {
    let allowed = false;
    keepAliveService.setShouldPing(() => allowed);
    keepAliveService.start();
    expect(global.fetch).not.toHaveBeenCalled();

    allowed = true;
    keepAliveService.refresh({ immediate: true });
    expect(global.fetch).toHaveBeenCalledTimes(1);
    expect(keepAliveService.isRunning()).toBe(true);
  });

  test('stop() ends the pinger and forgets the predicate', () => {
    keepAliveService.setShouldPing(() => true);
    keepAliveService.start();
    expect(global.fetch).toHaveBeenCalledTimes(1);

    keepAliveService.stop();
    jest.advanceTimersByTime(KEEP_ALIVE_INTERVAL_MS * 2);
    expect(global.fetch).toHaveBeenCalledTimes(1);
    expect(keepAliveService.isRunning()).toBe(false);
  });

  test('a delayed first ping is used when immediate is disabled', () => {
    keepAliveService.setShouldPing(() => true);
    keepAliveService.start({ immediate: false });
    expect(global.fetch).not.toHaveBeenCalled();

    jest.advanceTimersByTime(1000);
    expect(global.fetch).toHaveBeenCalledTimes(1);
  });

  test('never throws when the ping fails', () => {
    global.fetch = jest.fn(() => Promise.reject(new Error('offline')));
    keepAliveService.setShouldPing(() => true);
    keepAliveService.start();
    expect(() => jest.advanceTimersByTime(1000)).not.toThrow();
  });
});
