import { useEffect, useState } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { startSyncEngine } from '../services/sync';

export default function SyncEngine() {
  const { isAuthenticated } = useAuth();
  const [started, setStarted] = useState(false);

  useEffect(() => {
    if (!isAuthenticated || started) return;
    const stop = startSyncEngine();
    setStarted(true);
    return () => {
      stop();
      setStarted(false);
    };
  }, [isAuthenticated, started]);

  return null;
}
