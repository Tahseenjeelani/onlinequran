// src/services/keepAliveService.test.js
import { keepAliveService, KEEP_ALIVE_INTERVAL_MS } from './keepAliveService';
import { HEALTH_CHECK_URL } from '../config/signaling';

describe('render keep-alive', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    global.fetch = jest.fn(() => Promise.resolve({ ok: true }));
  });

  afterEach(() => {
    keepAliveService.stop();
    jest.useRealTimers();
    delete global.fetch;
  });

  test('pings the signaling server once on start and then every 5 minutes', () => {
    expect(KEEP_ALIVE_INTERVAL_MS).toBe(5 * 60 * 1000);

    keepAliveService.start();
    jest.advanceTimersByTime(2000);
    expect(global.fetch).toHaveBeenCalledTimes(1);
    expect(global.fetch.mock.calls[0][0]).toBe(HEALTH_CHECK_URL);
    expect(global.fetch.mock.calls[0][1]).toMatchObject({ method: 'GET', mode: 'no-cors' });

    jest.advanceTimersByTime(KEEP_ALIVE_INTERVAL_MS);
    expect(global.fetch).toHaveBeenCalledTimes(2);

    // A 10 minute idle period with the app open => keep-alive traffic twice more.
    jest.advanceTimersByTime(KEEP_ALIVE_INTERVAL_MS * 2);
    expect(global.fetch).toHaveBeenCalledTimes(4);
  });

  test('is a no-op when started twice and stops cleanly', () => {
    keepAliveService.start();
    keepAliveService.start();
    jest.advanceTimersByTime(2000);
    expect(global.fetch).toHaveBeenCalledTimes(1);

    keepAliveService.stop();
    jest.advanceTimersByTime(KEEP_ALIVE_INTERVAL_MS * 2);
    expect(global.fetch).toHaveBeenCalledTimes(1);
  });

  test('never throws when the ping fails', () => {
    global.fetch = jest.fn(() => Promise.reject(new Error('offline')));
    keepAliveService.start();
    expect(() => jest.advanceTimersByTime(2000)).not.toThrow();
  });
});
