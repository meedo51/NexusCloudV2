import { useEffect } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { startSyncEngine } from '../services/sync';

export default function SyncEngine() {
  const { isAuthenticated } = useAuth();

  useEffect(() => {
    if (!isAuthenticated) return;
    const stop = startSyncEngine();
    return () => {
      stop();
    };
  }, [isAuthenticated]);

  return null;
}
