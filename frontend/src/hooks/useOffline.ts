import { useEffect, useState } from 'react';
import { isOnline } from '../services/offlineOps';
import { getSyncStatus, subscribeSync } from '../services/sync';

export interface UseOfflineResult {
  online: boolean;
  pendingCount: number;
}

export function useOffline(): UseOfflineResult {
  const [state, setState] = useState({ online: isOnline(), pendingCount: getSyncStatus().pendingMutations });

  useEffect(() => {
    return subscribeSync(() => {
      const status = getSyncStatus();
      setState({ online: status.online, pendingCount: status.pendingMutations });
    });
  }, []);

  useEffect(() => {
    const on = () => setState(s => ({ ...s, online: true }));
    const off = () => setState(s => ({ ...s, online: false }));
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);

  return state;
}
