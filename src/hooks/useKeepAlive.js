// src/hooks/useKeepAlive.js
//
// Starts the 5-minute Render keep-alive ping when the app mounts and clears the
// interval when it unmounts (item 4). Mounted once from App.js.

import { useEffect } from 'react';
import { keepAliveService } from '../services/keepAliveService';

const useKeepAlive = () => {
  useEffect(() => {
    keepAliveService.start();
    return () => keepAliveService.stop();
  }, []);
};

export default useKeepAlive;
