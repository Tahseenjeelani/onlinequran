// src/services/offlineFileCache.js
//
// Download-once / open-from-local file cache (item 7).
//
// Shared files come either from Firebase Storage (file.url) or from the app's
// own /files folder (file.path). Both are cached as binary blobs in IndexedDB,
// which survives reloads, app restarts and being offline. Cache API alone would
// also work, but IndexedDB handles binary data far better and lets us evict by
// LRU without touching the service-worker caches.
//
// This module is read/cache only. It never writes to Firestore and never
// changes the upload or sharing flow.

const DB_NAME = 'quran-offline-files';
const DB_VERSION = 1;
const STORE = 'files';

export const MAX_CACHED_FILES = 40;
export const MAX_CACHE_BYTES = 80 * 1024 * 1024; // 80 MB

let dbPromise = null;

const openDatabase = () => {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is not available in this browser'));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(STORE)) {
        const store = database.createObjectStore(STORE, { keyPath: 'key' });
        store.createIndex('lastUsedAt', 'lastUsedAt', { unique: false });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('Unable to open the offline file cache'));
  }).catch(error => {
    dbPromise = null;
    throw error;
  });
  return dbPromise;
};

const withStore = async (mode, run) => {
  const database = await openDatabase();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(STORE, mode);
    const store = transaction.objectStore(STORE);
    let result;
    try {
      result = run(store);
    } catch (error) {
      reject(error);
      return;
    }
    transaction.oncomplete = () => resolve(result);
    transaction.onerror = () => reject(transaction.error);
    transaction.onabort = () => reject(transaction.error);
  });
};

const promisify = request =>
  new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

/** Stable cache key for a file document (id first, then path/url). */
export const getCacheKey = file => {
  if (!file) return null;
  if (file.id) return `file:${file.id}`;
  if (file.path) return `path:${file.path}`;
  if (file.url) return `url:${file.url}`;
  return null;
};

/** The URL the file can be downloaded from (same-origin path or Firebase URL). */
export const getSourceUrl = file => (file && (file.path || file.url)) || null;

const guessMimeType = file => {
  if (file && file.type && typeof file.type === 'string' && file.type.includes('/')) return file.type;
  const name = (file && file.name) || '';
  const extension = name.split('.').pop().toLowerCase();
  if (extension === 'pdf') return 'application/pdf';
  if (extension === 'png') return 'image/png';
  if (extension === 'jpg' || extension === 'jpeg') return 'image/jpeg';
  if (extension === 'webp') return 'image/webp';
  if (extension === 'gif') return 'image/gif';
  if (extension === 'txt') return 'text/plain';
  return 'application/octet-stream';
};

export const readCacheRecord = async key => {
  if (!key) return null;
  try {
    const record = await withStore('readonly', store => promisify(store.get(key)));
    return record || null;
  } catch (error) {
    return null;
  }
};

/** Is this file already available offline? */
export const isFileAvailableOffline = async file => {
  const record = await readCacheRecord(getCacheKey(file));
  return !!record && !!record.blob;
};

const touchRecord = async key => {
  try {
    const record = await readCacheRecord(key);
    if (!record) return;
    record.lastUsedAt = Date.now();
    await withStore('readwrite', store => promisify(store.put(record)));
  } catch (error) {
    /* best effort */
  }
};

/** Evict oldest files until the cache is inside its limits. */
const enforceLimits = async incomingBytes => {
  try {
    const records = (await withStore('readonly', store => promisify(store.getAll()))) || [];
    let totalBytes = records.reduce((sum, record) => sum + (record.size || 0), 0) + (incomingBytes || 0);
    const ordered = [...records].sort((a, b) => (a.lastUsedAt || 0) - (b.lastUsedAt || 0));
    let count = records.length + 1;
    while (ordered.length && (count > MAX_CACHED_FILES || totalBytes > MAX_CACHE_BYTES)) {
      const victim = ordered.shift();
      await withStore('readwrite', store => promisify(store.delete(victim.key)));
      totalBytes -= victim.size || 0;
      count -= 1;
    }
  } catch (error) {
    /* if eviction fails we simply keep the previous entries */
  }
};

const downloadFile = async file => {
  const sourceUrl = getSourceUrl(file);
  if (!sourceUrl) throw new Error('File has no download URL');
  const response = await fetch(sourceUrl, { mode: 'cors', credentials: 'omit' });
  if (!response.ok) throw new Error(`Download failed (${response.status})`);
  return response.blob();
};

/**
 * Download the file once and keep it locally.
 * Returns the cached record, or null when the file cannot be cached (offline
 * first visit, CORS, storage full...). Callers fall back to the remote URL.
 */
export const cacheFile = async file => {
  const key = getCacheKey(file);
  if (!key) return null;
  const existing = await readCacheRecord(key);
  if (existing && existing.blob) {
    await touchRecord(key);
    return existing;
  }
  try {
    const blob = await downloadFile(file);
    const record = {
      key,
      fileId: file.id || null,
      name: file.name || 'file',
      type: guessMimeType(file),
      size: blob.size,
      blob,
      sourceUrl: getSourceUrl(file),
      cachedAt: Date.now(),
      lastUsedAt: Date.now(),
    };
    await enforceLimits(blob.size);
    await withStore('readwrite', store => promisify(store.put(record)));
    return record;
  } catch (error) {
    return null;
  }
};

/**
 * Core "download-once, open-from-local" entry point.
 *
 * Returns { blob, fromCache } when the file is (or becomes) available offline,
 * or null when it must be loaded straight from the network.
 */
export const getOfflineBlob = async file => {
  const key = getCacheKey(file);
  if (!key) return null;
  const record = await readCacheRecord(key);
  if (record && record.blob) {
    touchRecord(key); // fire and forget LRU update
    return { blob: record.blob, fromCache: true };
  }
  const stored = await cacheFile(file);
  return stored && stored.blob ? { blob: stored.blob, fromCache: false } : null;
};

export const removeCachedFile = async file => {
  const key = getCacheKey(file);
  if (!key) return false;
  try {
    await withStore('readwrite', store => promisify(store.delete(key)));
    return true;
  } catch (error) {
    return false;
  }
};

export const clearOfflineCache = async () => {
  try {
    await withStore('readwrite', store => promisify(store.clear()));
    return true;
  } catch (error) {
    return false;
  }
};

export const getCacheStats = async () => {
  try {
    const records = (await withStore('readonly', store => promisify(store.getAll()))) || [];
    return {
      count: records.length,
      bytes: records.reduce((sum, record) => sum + (record.size || 0), 0),
    };
  } catch (error) {
    return { count: 0, bytes: 0 };
  }
};
