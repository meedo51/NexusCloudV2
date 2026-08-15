import { useState, useEffect, useCallback } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, type CachedFile } from '../services/db';
import { getSyncStatus, subscribeSync, syncNow, type SyncStatus } from '../services/sync';

export interface UseSyncResult {
  online: boolean;
  syncing: boolean;
  pendingMutations: number;
  pendingUploads: number;
  pendingConflicts: number;
  pendingCount: number;
  lastSyncedAt: string | null;
  lastError: string | null;
  pendingFiles: CachedFile[];
  triggerSync: () => Promise<void>;
}

export function useSync(): UseSyncResult {
  const [status, setStatus] = useState<SyncStatus>(getSyncStatus());

  useEffect(() => {
    return subscribeSync(() => setStatus(getSyncStatus()));
  }, []);

  const pendingFiles = useLiveQuery(
    () => db.files.filter(f => Boolean(f.pending || f.dirty)).toArray(),
    [],
    [] as CachedFile[],
  );

  const triggerSync = useCallback(() => syncNow({ force: true }), []);

  const pendingCount = status.pendingMutations + status.pendingUploads + status.pendingConflicts;

  return {
    online: status.online,
    syncing: status.syncing,
    pendingMutations: status.pendingMutations,
    pendingUploads: status.pendingUploads,
    pendingConflicts: status.pendingConflicts,
    pendingCount,
    lastSyncedAt: status.lastSyncedAt,
    lastError: status.lastError,
    pendingFiles,
    triggerSync,
  };
}
