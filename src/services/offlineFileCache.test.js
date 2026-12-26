// src/services/offlineFileCache.test.js
//
// jsdom has no IndexedDB, which is exactly the "cache unavailable" environment:
// every helper must degrade gracefully and let the viewer fall back to the
// remote URL instead of throwing.

import {
  getCacheKey,
  getSourceUrl,
  getOfflineBlob,
  isFileAvailableOffline,
  getCacheStats,
  MAX_CACHED_FILES,
} from './offlineFileCache';

describe('offline file cache', () => {
  beforeEach(() => {
    global.fetch = jest.fn(() =>
      Promise.resolve({ ok: true, blob: () => Promise.resolve(new Blob(['cached-bytes'])) })
    );
  });

  afterEach(() => {
    delete global.fetch;
  });

  test('keys files by id, then by path, then by url', () => {
    expect(getCacheKey({ id: 'doc-1', name: 'a.pdf', url: 'https://example.com/a.pdf' })).toBe('file:doc-1');
    expect(getCacheKey({ name: 'a.pdf', path: '/files/a.pdf' })).toBe('path:/files/a.pdf');
    expect(getCacheKey({ name: 'a.pdf', url: 'https://example.com/a.pdf' })).toBe('url:https://example.com/a.pdf');
    expect(getCacheKey(null)).toBeNull();
  });

  test('prefers the bundled path over a remote URL', () => {
    expect(getSourceUrl({ path: '/files/a.pdf', url: 'https://example.com/a.pdf' })).toBe('/files/a.pdf');
    expect(getSourceUrl({ url: 'https://example.com/a.pdf' })).toBe('https://example.com/a.pdf');
  });

  test('limits are bounded so old files are evicted', () => {
    expect(MAX_CACHED_FILES).toBeGreaterThan(0);
    expect(MAX_CACHED_FILES).toBeLessThanOrEqual(100);
  });

  test('degrades gracefully when IndexedDB is unavailable', async () => {
    const file = { id: 'doc-1', name: 'a.pdf', url: 'https://example.com/a.pdf' };

    await expect(isFileAvailableOffline(file)).resolves.toBe(false);
    await expect(getOfflineBlob(file)).resolves.toBeNull();
    await expect(getCacheStats()).resolves.toEqual({ count: 0, bytes: 0 });

    // The download was attempted once, then abandoned without throwing.
    expect(global.fetch).toHaveBeenCalledTimes(1);
  });
});
