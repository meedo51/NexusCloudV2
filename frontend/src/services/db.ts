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

export interface ConflictRecord {
  id: string;
  type: string;
  entityId: string;
  clientId?: string;
  payload: Record<string, unknown>;
  serverVersion: number;
  serverFile?: CachedFile;
  createdAt: number;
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

export interface CachedBlob {
  fileId: string;
  size: number;
  mimeType: string;
  updatedAt: string;
}

export interface OfflineDocument {
  id: string;
  title: string;
  content: string;
  updatedAt: string;
  pending?: boolean;
}

export interface OfflineCanvas {
  id: string;
  title: string;
  data: string;
  updatedAt: string;
  pending?: boolean;
}

class NexusCloudDB extends Dexie {
  files!: Table<CachedFile, string>;
  shares!: Table<ShareLink, string>;
  mutationQueue!: Table<QueuedMutation, string>;
  uploadQueue!: Table<QueuedUpload, string>;
  syncState!: Table<SyncState, string>;
  settings!: Table<{ key: string; value: unknown }, string>;
  conflicts!: Table<ConflictRecord, string>;
  cachedBlobs!: Table<CachedBlob, string>;
  offlineDocuments!: Table<OfflineDocument, string>;
  offlineCanvases!: Table<OfflineCanvas, string>;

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
    this.version(2).stores({
      conflicts: '++id, entityId, createdAt',
    });
    this.version(3).stores({
      cachedBlobs: 'fileId, size, mimeType, updatedAt',
      offlineDocuments: 'id, title, updatedAt',
      offlineCanvases: 'id, title, updatedAt',
    });
    this.version(4).stores({
      files: 'id, folderId, parentId, isFolder, updatedAt, deletedAt, name',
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

import { getCurrentUser } from './tokenStore';

export function getLocalUserId(): string | null {
  try {
    return getCurrentUser()?.id || null;
  } catch {
    return null;
  }
}
