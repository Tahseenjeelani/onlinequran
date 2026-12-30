// src/components/KeepAliveGate/KeepAliveGate.jsx
//
// Mounts the teacher-bound keep-alive inside SessionProvider (the hook needs the
// resolved role) and renders nothing.

import useKeepAlive from '../../hooks/useKeepAlive';

const KeepAliveGate = () => {
  useKeepAlive();
  return null;
};

export default KeepAliveGate;
