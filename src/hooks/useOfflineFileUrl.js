// src/hooks/useOfflineFileUrl.js
//
// React glue for the offline file cache (item 7).
//
// Opening a shared file:
//   1. cached?  -> build a blob: URL from IndexedDB, zero network requests.
//   2. missing? -> download once, store it, then open it from the stored blob.
//   3. failure? -> fall back to the remote URL so viewing never breaks.
//
// The blob URL is revoked on unmount / file change so long sessions do not leak.

import { useEffect, useState } from 'react';
import { getOfflineBlob, getSourceUrl, getCacheKey } from '../services/offlineFileCache';

const useOfflineFileUrl = file => {
  const [state, setState] = useState({ url: null, status: 'idle', fromCache: false });

  const cacheKey = getCacheKey(file);
  const sourceUrl = getSourceUrl(file);

  useEffect(() => {
    if (!file || (!file.id && !sourceUrl)) {
      setState({ url: null, status: 'idle', fromCache: false });
      return undefined;
    }

    let cancelled = false;
    let objectUrl = null;

    setState({ url: null, status: 'loading', fromCache: false });

    (async () => {
      const offline = await getOfflineBlob(file);
      if (cancelled) {
        if (offline && offline.blob) {
          /* nothing to revoke: the blob URL was never created */
        }
        return;
      }
      if (offline && offline.blob) {
        try {
          objectUrl = URL.createObjectURL(offline.blob);
          setState({ url: objectUrl, status: offline.fromCache ? 'cached' : 'downloaded', fromCache: true });
          return;
        } catch (error) {
          objectUrl = null;
        }
      }
      setState({ url: sourceUrl, status: 'remote', fromCache: false });
    })();

    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cacheKey, sourceUrl]);

  return state;
};

export default useOfflineFileUrl;
