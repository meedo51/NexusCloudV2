import { db, getLocalUserId, makeClientId, type CachedFile, type QueuedMutation, type SyncState } from './db';
import { writeOPFSFile, readOPFSFile, deleteOPFSFile, initStoragePersistence } from './opfs';
import api from './api';

export interface SyncStatus {
  online: boolean;
  syncing: boolean;
  pendingMutations: number;
  pendingUploads: number;
  pendingConflicts: number;
  lastSyncedAt: string | null;
  lastError: string | null;
  uploadQueuePaused?: boolean;
}

let uploadQueuePaused = false;

export function pauseUploadQueue(): void {
  uploadQueuePaused = true;
  console.warn('[Sync] Dexie offline upload queue paused due to storage quota exhaustion.');
  setStatus({ uploadQueuePaused: true });
}

export function resumeUploadQueue(): void {
  uploadQueuePaused = false;
  console.info('[Sync] Dexie offline upload queue resumed.');
  setStatus({ uploadQueuePaused: false });
  if (navigator.onLine) {
    syncNow();
  }
}

export function isUploadQueuePaused(): boolean {
  return uploadQueuePaused;
}

const listeners = new Set<() => void>();

let status: SyncStatus = {
  online: typeof navigator !== 'undefined' ? navigator.onLine : true,
  syncing: false,
  pendingMutations: 0,
  pendingUploads: 0,
  pendingConflicts: 0,
  lastSyncedAt: null,
  lastError: null,
};

function emit() {
  listeners.forEach(l => l());
}

function setStatus(partial: Partial<SyncStatus>) {
  status = { ...status, ...partial };
  emit();
}

export function getSyncStatus(): SyncStatus {
  return { ...status };
}

export function subscribeSync(cb: () => void): () => void {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

async function refreshCounts(): Promise<void> {
  try {
    const [mut, up, conflicts] = await Promise.all([
      db.mutationQueue.count(),
      db.uploadQueue.where('status').anyOf('pending', 'failed').count(),
      db.conflicts.count(),
    ]);
    setStatus({ pendingMutations: mut, pendingUploads: up, pendingConflicts: conflicts });
  } catch {
    // IndexedDB unavailable
  }
}

async function loadPersistedState(): Promise<void> {
  try {
    const state = await db.syncState.get('main');
    if (state) {
      setStatus({
        lastSyncedAt: state.lastSyncedAt,
        lastError: state.error,
        syncing: state.syncing,
      });
    }
  } catch {
    // ignore
  }
}

async function persistState(partial: Partial<Pick<SyncState, 'lastSyncedAt' | 'syncing' | 'error'>>): Promise<void> {
  try {
    const current = await db.syncState.get('main');
    await db.syncState.put({
      key: 'main',
      lastSyncedAt: partial.lastSyncedAt ?? current?.lastSyncedAt ?? null,
      lastSyncAttempt: new Date().toISOString(),
      syncing: partial.syncing ?? current?.syncing ?? false,
      pendingMutations: status.pendingMutations,
      pendingUploads: status.pendingUploads,
      error: partial.error ?? current?.error ?? null,
    });
  } catch {
    // ignore
  }
}

const mutationHandlers: Record<string, (m: QueuedMutation) => Promise<unknown>> = {
  'file.createFolder': (m) =>
    api.post('/files/folder', { name: m.payload.name, parentId: m.payload.parentId ?? null, clientId: m.clientId ?? m.entityId }),
  'file.create': (m) =>
    api.post('/files', {
      name: m.payload.name,
      content: m.payload.content ?? '',
      parentId: m.payload.parentId ?? m.payload.folderId ?? null,
      folderId: m.payload.parentId ?? m.payload.folderId ?? null,
      clientId: m.clientId ?? m.entityId,
    }),
  'file.saveContent': (m) =>
    api.put(`/files/${m.entityId}/content`, { content: m.payload.content ?? '', clientVersion: m.payload.clientVersion }),
  'file.rename': (m) =>
    api.put(`/files/${m.entityId}/rename`, { name: m.payload.name, clientVersion: m.payload.clientVersion }),
  'file.move': (m) =>
    api.put(`/files/${m.entityId}/move`, { folderId: m.payload.folderId ?? null, clientVersion: m.payload.clientVersion }),
  'file.delete': (m) =>
    api.delete(`/files/${m.entityId}`, { params: { clientVersion: m.payload.clientVersion } }),
  'file.restore': (m) =>
    api.post(`/files/${m.entityId}/restore`, { clientVersion: m.payload.clientVersion }),
  'file.permanentDelete': (m) =>
    api.delete(`/files/${m.entityId}/permanent`, { params: { clientVersion: m.payload.clientVersion } }),
  'file.favorite': (m) =>
    api.post(`/files/${m.entityId}/favorite`),
  'file.batchMove': (m) =>
    api.post('/files/batch/move', { ids: m.payload.ids, folderId: m.payload.folderId ?? null, clientVersions: m.payload.clientVersions }),
  'file.batchDelete': (m) =>
    api.post('/files/batch/delete', { ids: m.payload.ids, clientVersions: m.payload.clientVersions }),
  'share.create': (m) =>
    api.post('/share', {
      fileId: m.payload.fileId,
      password: m.payload.password ?? undefined,
      expiresInDays: m.payload.expiresInDays ?? 7,
      permission: m.payload.permission ?? 'download',
      allowUpload: m.payload.allowUpload ?? false,
    }),
  'document.create': (m) =>
    api.post('/documents', m.payload),
  'document.save': (m) =>
    api.put(`/documents/${m.entityId}`, m.payload),
  'canvas.create': (m) =>
    api.post('/canvas', m.payload),
  'canvas.save': (m) =>
    api.put(`/canvas/${m.entityId}`, m.payload),
};

function applyServerResponse(m: QueuedMutation, response: unknown): Promise<unknown> {
  const data = (response as { data?: unknown })?.data;
  if (!data || typeof data !== 'object') return Promise.resolve();
  const record = data as Partial<CachedFile>;
  if (m.type === 'file.createFolder' || m.type === 'file.create') {
    if (record.id && (m.clientId || m.entityId)) {
      const localId = m.clientId || m.entityId;
      return db.transaction('rw', db.files, db.mutationQueue, async () => {
        await db.files.delete(localId as string);
        if (record.id) await db.files.put({ ...record, pending: false, dirty: false } as CachedFile);
      });
    }
  }
  if (record.id && (m.type === 'file.rename' || m.type === 'file.move' || m.type === 'file.saveContent')) {
    return db.files.put({ ...record, pending: false, dirty: false } as CachedFile);
  }
  return Promise.resolve();
}

export async function flushMutations(): Promise<void> {
  const queue = await db.mutationQueue.orderBy('createdAt').toArray();
  for (const m of queue) {
    const handler = mutationHandlers[m.type];
    if (!handler) continue;
    try {
      const res = await handler(m);
      await applyServerResponse(m, res);
      await db.mutationQueue.delete(m.id);
    } catch (err: any) {
      const isOffline = !navigator.onLine;
      const statusCode = err?.response?.status;
      if (statusCode === 409) {
        const serverFile = err.response?.data?.serverFile as CachedFile | undefined;
        await db.conflicts.put({
          id: m.id,
          type: m.type,
          entityId: m.entityId || m.clientId || m.id,
          clientId: m.clientId,
          payload: m.payload,
          serverVersion: serverFile?.version ?? 0,
          serverFile,
          createdAt: Date.now(),
        });
        await db.mutationQueue.delete(m.id);
        continue;
      }
      const permanent = !isOffline && statusCode && statusCode < 500 && statusCode !== 429;
      await db.mutationQueue.update(m.id, {
        attempts: m.attempts + 1,
        error: permanent ? (err?.response?.data?.error || err.message || 'Failed') : (isOffline ? 'offline' : err.message),
      });
      if (permanent) {
        const optimisticId = m.clientId || m.entityId;
        if (optimisticId) await db.files.delete(optimisticId).catch(() => { });
      } else if (!isOffline) {
        setStatus({ lastError: err?.response?.data?.error || err.message || 'Sync failed' });
      }
    }
  }
  await refreshCounts();
}

export async function flushUploads(): Promise<void> {
  if (uploadQueuePaused) {
    console.warn('[Sync] Dexie upload queue is paused; skipping upload processing.');
    return;
  }
  const uploads = await db.uploadQueue.where('status').anyOf('pending', 'failed').toArray();
  for (const u of uploads) {
    try {
      await db.uploadQueue.update(u.id, { status: 'uploading', attempts: u.attempts + 1 });
      const form = new FormData();
      form.append('file', u.file, u.name);
      if (u.folderId) form.append('folderId', u.folderId);
      await api.post('/files/upload', form, { headers: { 'Content-Type': 'multipart/form-data' } });
      await db.uploadQueue.delete(u.id);
    } catch (err: any) {
      const permanent = !navigator.onLine ? false : (err?.response?.status || 0) < 500;
      await db.uploadQueue.update(u.id, {
        status: permanent ? 'failed' : 'pending',
        attempts: u.attempts + 1,
        error: err?.response?.data?.error || err?.message || 'Upload failed',
      });
      if (!navigator.onLine) break;
    }
  }
  await refreshCounts();
}

export async function pullChanges(force = false): Promise<void> {
  const state = await db.syncState.get('main');
  const since = force ? undefined : state?.lastSyncedAt || undefined;
  const res = await api.get<{ changed: CachedFile[]; deletedIds: string[]; serverTime: string }>('/files/sync', {
    params: since ? { since } : undefined,
  });
  const { changed, deletedIds, serverTime } = res.data;

  await db.transaction('rw', db.files, db.syncState, async () => {
    for (const record of changed) {
      const existing = await db.files.get(record.id);
      if (existing && (existing.pending || existing.dirty)) continue;
      await db.files.put({ ...record, pending: false, dirty: false });
    }
    for (const id of deletedIds) {
      await db.files.delete(id);
    }
    await db.syncState.put({
      key: 'main',
      lastSyncedAt: serverTime,
      lastSyncAttempt: new Date().toISOString(),
      syncing: false,
      pendingMutations: 0,
      pendingUploads: 0,
      error: null,
    });
  });

  setStatus({ lastSyncedAt: serverTime, syncing: false, lastError: null });
  await refreshCounts();
}

let syncRunning = false;

export async function syncNow(opts: { force?: boolean } = {}): Promise<void> {
  if (syncRunning) return;
  const userId = getLocalUserId();
  if (!userId || !navigator.onLine) return;
  syncRunning = true;
  setStatus({ syncing: true, lastError: null });
  try {
    await flushMutations();
    if (navigator.onLine) {
      if (!uploadQueuePaused) {
        await flushUploads();
      }
      await pullChanges(opts.force);
    }
  } catch (err: any) {
    setStatus({ lastError: err?.response?.data?.error || err?.message || 'Sync failed', syncing: false });
  } finally {
    syncRunning = false;
    setStatus({ syncing: false });
  }
}

export async function hydrate(): Promise<void> {
  const userId = getLocalUserId();
  if (!userId) return;
  const state = await db.syncState.get('main');
  if (state?.lastSyncedAt) {
    syncNow({ force: false });
    return;
  }
  if (!navigator.onLine) return;
  try {
    const res = await api.get<{ changed: CachedFile[]; deletedIds: string[]; serverTime: string }>('/files/sync');
    await db.transaction('rw', db.files, db.syncState, async () => {
      await db.files.clear();
      const records = res.data.changed.map(r => ({ ...r, pending: false, dirty: false }));
      await db.files.bulkPut(records);
      await db.syncState.put({
        key: 'main',
        lastSyncedAt: res.data.serverTime,
        lastSyncAttempt: new Date().toISOString(),
        syncing: false,
        pendingMutations: 0,
        pendingUploads: 0,
        error: null,
      });
    });
    setStatus({ lastSyncedAt: res.data.serverTime, lastError: null });
  } catch (err: any) {
    setStatus({ lastError: err?.message || 'Hydration failed' });
  }
  await refreshCounts();
}

export function enqueueMutation(m: Omit<QueuedMutation, 'id' | 'createdAt' | 'attempts'>): string {
  const id = makeClientId();
  const record: QueuedMutation = { ...m, id, createdAt: Date.now(), attempts: 0 };
  db.mutationQueue.put(record).then(() => {
    refreshCounts();
    if (!navigator.onLine) registerBackgroundSync();
  });
  return id;
}

export function enqueueUpload(upload: {
  name: string;
  size: number;
  type: string;
  folderId?: string;
  file: Blob;
}): string {
  const id = makeClientId();
  db.uploadQueue.put({ ...upload, id, createdAt: Date.now(), attempts: 0, status: 'pending' }).then(() => {
    refreshCounts();
    if (!navigator.onLine) registerBackgroundSync();
  });
  return id;
}

export async function registerBackgroundSync(): Promise<void> {
  if (!('serviceWorker' in navigator) || !('SyncManager' in window)) return;
  try {
    const reg = await navigator.serviceWorker.ready;
    await (reg as any).sync.register('nexuscloud-sync');
  } catch {
    // ignore
  }
}

export async function getConflicts() {
  try {
    return await db.conflicts.orderBy('createdAt').reverse().toArray();
  } catch {
    return [];
  }
}

export async function resolveConflict(id: string, strategy: 'server' | 'mine'): Promise<void> {
  const conflict = await db.conflicts.get(id);
  if (!conflict) return;
  if (strategy === 'server') {
    await db.conflicts.delete(id);
    if (conflict.clientId) await db.files.delete(conflict.clientId).catch(() => { });
  } else {
    const serverVersion = conflict.serverVersion || 0;
    await db.mutationQueue.add({
      id: makeClientId(),
      type: conflict.type,
      entityId: conflict.entityId,
      clientId: conflict.clientId,
      payload: { ...conflict.payload, clientVersion: serverVersion },
      createdAt: Date.now(),
      attempts: 0,
    });
    await db.conflicts.delete(id);
  }
  await refreshCounts();
  syncNow();
}

export async function dismissAllConflicts(): Promise<void> {
  await db.conflicts.clear();
  await refreshCounts();
}

export async function getCachedFiles(folderId?: string): Promise<CachedFile[]> {
  try {
    if (folderId) {
      return await db.files.where('folderId').equals(folderId).and(f => !f.deletedAt).toArray();
    }
    return await db.files.filter(f => !f.folderId || f.folderId === 'null' || f.folderId === '').and(f => !f.deletedAt).toArray();
  } catch {
    return [];
  }
}

export async function getCachedFile(id: string): Promise<CachedFile | undefined> {
  try {
    return await db.files.get(id);
  } catch {
    return undefined;
  }
}

export async function cacheFile(file: Partial<CachedFile>, data?: Blob | string | ArrayBuffer): Promise<void> {
  try {
    if (file.id) {
      await db.files.put(file as CachedFile);
      if (data) {
        await writeOPFSFile(file.id, data);
        await db.cachedBlobs.put({
          fileId: file.id,
          size: file.size || 0,
          mimeType: file.mimeType || 'application/octet-stream',
          updatedAt: new Date().toISOString(),
        });
      }
    }
  } catch {
    // ignore
  }
}

export function startSyncEngine(): () => void {
  // Request durable storage permission to prevent eviction under disk pressure
  initStoragePersistence().catch(() => { });

  const online = () => {
    setStatus({ online: true });
    syncNow();
  };
  const offline = () => setStatus({ online: false });
  const onMessage = (event: MessageEvent) => {
    if (event.data?.type === 'BACKGROUND_SYNC' && navigator.onLine) {
      syncNow();
    }
  };

  window.addEventListener('online', online);
  window.addEventListener('offline', offline);
  navigator.serviceWorker?.addEventListener('message', onMessage);

  loadPersistedState().then(() => {
    setStatus({ online: navigator.onLine });
    refreshCounts();
    hydrate();
  });

  const interval = setInterval(() => {
    if (navigator.onLine) syncNow();
  }, 60_000);

  return () => {
    window.removeEventListener('online', online);
    window.removeEventListener('offline', offline);
    navigator.serviceWorker?.removeEventListener('message', onMessage);
    clearInterval(interval);
  };
}

export { getLocalUserId };
