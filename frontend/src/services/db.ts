import Dexie, { type Table } from 'dexie';
import type { FileItem, ShareLink } from '../types';

export interface CachedFile extends FileItem {
  pending?: boolean;
  dirty?: boolean;
}

export interface QueuedMutation {
  id: string;
  type: string;
  payload: Record<string, unknown>;
  entityId?: string;
  clientId?: string;
  createdAt: number;
  attempts: number;
  error?: string;
}

export interface QueuedUpload {
  id: string;
  name: string;
  size: number;
  type: string;
  folderId?: string;
  file: Blob;
  createdAt: number;
  attempts: number;
  status: 'pending' | 'uploading' | 'failed';
  error?: string;
}

export interface SyncState {
  key: string;
  lastSyncedAt: string | null;
  lastSyncAttempt: string | null;
  syncing: boolean;
  pendingMutations: number;
  pendingUploads: number;
  error: string | null;
}

class NexusCloudDB extends Dexie {
  files!: Table<CachedFile, string>;
  shares!: Table<ShareLink, string>;
  mutationQueue!: Table<QueuedMutation, string>;
  uploadQueue!: Table<QueuedUpload, string>;
  syncState!: Table<SyncState, string>;
  settings!: Table<{ key: string; value: unknown }, string>;

  constructor() {
    super('nexuscloud-offline');
    this.version(1).stores({
      files: 'id, folderId, isFolder, updatedAt, deletedAt, name',
      shares: 'id, fileId',
      mutationQueue: 'id, createdAt',
      uploadQueue: 'id, createdAt, status',
      syncState: 'key',
      settings: 'key',
    });
  }
}

export const db = new NexusCloudDB();

export function makeClientId(): string {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID();
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
    const r = (Math.random() * 16) | 0;
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
}

export function getLocalUserId(): string | null {
  try {
    const raw = localStorage.getItem('user');
    if (!raw) return null;
    const user = JSON.parse(raw);
    return user?.id || null;
  } catch {
    return null;
  }
}
