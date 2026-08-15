import { filesApi, shareApi } from './api';
import { db, makeClientId, getLocalUserId, type CachedFile } from './db';
import { enqueueMutation, enqueueUpload, syncNow, cacheFile } from './sync';
import type { FileItem } from '../types';

export function isOnline(): boolean {
  return typeof navigator !== 'undefined' ? navigator.onLine : true;
}

function guessMime(name: string): string {
  const ext = name.split('.').pop()?.toLowerCase() || '';
  const map: Record<string, string> = {
    md: 'text/markdown', html: 'text/html', htm: 'text/html', css: 'text/css',
    js: 'text/javascript', mjs: 'text/javascript', json: 'application/json',
    py: 'text/x-python', ts: 'text/typescript', tsx: 'text/typescript',
    jsx: 'text/javascript', yaml: 'text/yaml', yml: 'text/yaml', xml: 'text/xml',
    sql: 'text/sql', sh: 'text/x-shellscript', txt: 'text/plain', csv: 'text/csv',
    pdf: 'application/pdf', zip: 'application/zip', png: 'image/png', jpg: 'image/jpeg',
    jpeg: 'image/jpeg', gif: 'image/gif', svg: 'image/svg+xml', webp: 'image/webp',
  };
  return map[ext] || 'application/octet-stream';
}

function baseRecord(partial: Partial<CachedFile>): CachedFile {
  const now = new Date().toISOString();
  return {
    id: makeClientId(),
    name: '',
    originalName: '',
    mimeType: 'application/octet-stream',
    size: 0,
    path: '',
    folderId: null,
    userId: getLocalUserId() || '',
    isFolder: false,
    deletedAt: null,
    createdAt: now,
    updatedAt: now,
    version: 0,
    pending: true,
    dirty: false,
    ...partial,
  };
}

export async function createFolder(name: string, parentId?: string): Promise<CachedFile> {
  const clientId = makeClientId();
  const record = baseRecord({ id: clientId, name, originalName: name, mimeType: 'application/folder', isFolder: true, folderId: parentId || null, pending: true });
  await db.files.put(record);
  enqueueMutation({ type: 'file.createFolder', clientId, payload: { name, parentId: parentId || null } });
  syncNow();
  return record;
}

export async function createFile(name: string, content: string, folderId?: string): Promise<CachedFile> {
  const clientId = makeClientId();
  const record = baseRecord({
    id: clientId, name, originalName: name, mimeType: guessMime(name),
    size: new TextEncoder().encode(content || '').length, folderId: folderId || null,
    pending: true,
  });
  await db.files.put(record);
  enqueueMutation({ type: 'file.create', clientId, payload: { name, content: content || '', folderId: folderId || null } });
  syncNow();
  return record;
}

export async function rename(id: string, name: string): Promise<void> {
  const existing = await db.files.get(id);
  if (existing) {
    await db.files.update(id, { name, originalName: name, updatedAt: new Date().toISOString(), dirty: true });
  }
  enqueueMutation({ type: 'file.rename', entityId: id, payload: { name, clientVersion: existing?.version } });
  syncNow();
}

export async function move(id: string, folderId: string | null): Promise<void> {
  const existing = await db.files.get(id);
  if (existing) {
    await db.files.update(id, { folderId, updatedAt: new Date().toISOString(), dirty: true });
  }
  enqueueMutation({ type: 'file.move', entityId: id, payload: { folderId, clientVersion: existing?.version } });
  syncNow();
}

export async function softDelete(id: string): Promise<void> {
  const deletedAt = new Date().toISOString();
  const existing = await db.files.get(id);
  if (existing) {
    await db.files.update(id, { deletedAt, updatedAt: deletedAt, dirty: true });
  }
  enqueueMutation({ type: 'file.delete', entityId: id, payload: { clientVersion: existing?.version } });
  syncNow();
}

export async function restore(id: string): Promise<void> {
  const existing = await db.files.get(id);
  if (existing) {
    await db.files.update(id, { deletedAt: null, updatedAt: new Date().toISOString(), dirty: true });
  }
  enqueueMutation({ type: 'file.restore', entityId: id, payload: { clientVersion: existing?.version } });
  syncNow();
}

export async function permanentDelete(id: string): Promise<void> {
  const existing = await db.files.get(id);
  await db.files.delete(id);
  enqueueMutation({ type: 'file.permanentDelete', entityId: id, payload: { clientVersion: existing?.version } });
  syncNow();
}

export async function saveContent(id: string, content: string): Promise<void> {
  const existing = await db.files.get(id);
  if (existing) {
    await db.files.update(id, {
      size: new TextEncoder().encode(content || '').length,
      updatedAt: new Date().toISOString(),
      dirty: true,
    });
  }
  enqueueMutation({ type: 'file.saveContent', entityId: id, payload: { content: content || '', clientVersion: existing?.version } });
  syncNow();
}

export async function batchMove(ids: string[], folderId: string | null): Promise<void> {
  const now = new Date().toISOString();
  const versions: Record<string, number> = {};
  for (const id of ids) {
    const existing = await db.files.get(id);
    if (existing) {
      versions[id] = existing.version;
      await db.files.update(id, { folderId, updatedAt: now, dirty: true });
    }
  }
  enqueueMutation({ type: 'file.batchMove', payload: { ids, folderId, clientVersions: versions } });
  syncNow();
}

export async function batchDelete(ids: string[]): Promise<void> {
  const now = new Date().toISOString();
  const versions: Record<string, number> = {};
  for (const id of ids) {
    const existing = await db.files.get(id);
    if (existing) {
      versions[id] = existing.version;
      await db.files.update(id, { deletedAt: now, updatedAt: now, dirty: true });
    }
  }
  enqueueMutation({ type: 'file.batchDelete', payload: { ids, clientVersions: versions } });
  syncNow();
}

export async function upload(file: File, folderId?: string, onProgress?: (pct: number) => void): Promise<FileItem | null> {
  if (isOnline()) {
    try {
      const result = await filesApi.upload(file, folderId, onProgress);
      await cacheFile({ ...result, pending: false, dirty: false });
      return result;
    } catch (err: any) {
      const offline = !navigator.onLine || !err?.response;
      if (!offline) throw err;
    }
  }
  enqueueUpload({ name: file.name, size: file.size, type: file.type, folderId, file });
  return null;
}

export interface ShareOptions {
  password?: string;
  expiresInDays?: number;
  permission?: string;
  allowUpload?: boolean;
}

export async function createShare(fileId: string, opts: ShareOptions = {}): Promise<unknown> {
  if (isOnline()) {
    try {
      return await shareApi.create(fileId, opts.password, opts.expiresInDays ?? 7, opts.permission ?? 'download', opts.allowUpload);
    } catch (err: any) {
      const offline = !navigator.onLine || !err?.response;
      if (!offline) throw err;
    }
  }
  enqueueMutation({
    type: 'share.create',
    payload: {
      fileId,
      password: opts.password,
      expiresInDays: opts.expiresInDays ?? 7,
      permission: opts.permission ?? 'download',
      allowUpload: opts.allowUpload ?? false,
    },
  });
  syncNow();
  return null;
}
