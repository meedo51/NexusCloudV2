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

import { writeOPFSFile, readOPFSFile, readOPFSText, deleteOPFSFile, exportOPFSFile } from './opfs';

export async function createFolder(name: string, parentId?: string): Promise<CachedFile> {
  const clientId = makeClientId();
  const record = baseRecord({ id: clientId, name, originalName: name, mimeType: 'application/folder', isFolder: true, folderId: parentId || null, pending: true });
  await db.files.put(record);
  enqueueMutation({ type: 'file.createFolder', clientId, payload: { name, parentId: parentId || null } });
  syncNow();
  return record;
}

export async function createFile(name: string, content: string, parentId?: string | null): Promise<CachedFile> {
  const clientId = makeClientId();
  const normalizedParentId = parentId !== undefined ? parentId : null;
  const record = baseRecord({
    id: clientId,
    name,
    originalName: name,
    mimeType: guessMime(name),
    size: new TextEncoder().encode(content || '').length,
    folderId: normalizedParentId,
    parentId: normalizedParentId,
    pending: true,
  });
  await db.files.add(record);
  await writeOPFSFile(clientId, content || '');
  await db.cachedBlobs.put({
    fileId: clientId,
    size: record.size,
    mimeType: record.mimeType,
    updatedAt: new Date().toISOString(),
  });
  enqueueMutation({
    type: 'file.create',
    clientId,
    payload: {
      name,
      content: content || '',
      parentId: normalizedParentId,
      folderId: normalizedParentId,
    },
  });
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
  await deleteOPFSFile(id);
  await db.cachedBlobs.delete(id);
  enqueueMutation({ type: 'file.permanentDelete', entityId: id, payload: { clientVersion: existing?.version } });
  syncNow();
}

export async function saveContent(id: string, content: string): Promise<void> {
  const existing = await db.files.get(id);
  const size = new TextEncoder().encode(content || '').length;
  if (existing) {
    await db.files.update(id, {
      size,
      updatedAt: new Date().toISOString(),
      dirty: true,
    });
  }
  await writeOPFSFile(id, content || '');
  await db.cachedBlobs.put({
    fileId: id,
    size,
    mimeType: existing?.mimeType || guessMime(existing?.name || 'file.txt'),
    updatedAt: new Date().toISOString(),
  });
  enqueueMutation({ type: 'file.saveContent', entityId: id, payload: { content: content || '', clientVersion: existing?.version } });
  syncNow();
}

export async function readFileContent(fileId: string): Promise<string> {
  // 1. Check local OPFS
  const opfsText = await readOPFSText(fileId);
  if (opfsText !== null) return opfsText;

  // 2. Fetch from server if online and cache to OPFS
  if (isOnline()) {
    const res = await filesApi.getContent(fileId);
    await writeOPFSFile(fileId, res.content || '');
    return res.content;
  }

  throw new Error('File not cached locally for offline viewing');
}

export async function readFileBlob(fileId: string, mimeType = 'application/octet-stream'): Promise<Blob> {
  // 1. Check local OPFS
  const opfsBlob = await readOPFSFile(fileId, mimeType);
  if (opfsBlob !== null) return opfsBlob;

  // 2. Fetch from server if online and cache to OPFS
  if (isOnline()) {
    const blob = await filesApi.download(fileId);
    await writeOPFSFile(fileId, blob);
    return blob;
  }

  throw new Error('File not cached locally for offline viewing');
}

export async function downloadLocalFile(fileId: string, filename: string, mimeType?: string): Promise<boolean> {
  // Try OPFS first
  const exported = await exportOPFSFile(fileId, filename, mimeType);
  if (exported) return true;

  // Otherwise download via network and cache
  if (isOnline()) {
    const blob = await filesApi.download(fileId);
    await writeOPFSFile(fileId, blob);
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return true;
  }

  return false;
}

export async function upload(file: File, folderId?: string, onProgress?: (pct: number) => void): Promise<FileItem | null> {
  const clientId = makeClientId();
  // Write to local OPFS immediately so file is available instantly
  await writeOPFSFile(clientId, file);

  const localRecord = baseRecord({
    id: clientId,
    name: file.name,
    originalName: file.name,
    mimeType: file.type || guessMime(file.name),
    size: file.size,
    folderId: folderId || null,
    pending: true,
  });
  await db.files.put(localRecord);

  if (isOnline()) {
    try {
      const result = await filesApi.upload(file, folderId, onProgress);
      // Migrate OPFS entry from clientId to server result.id
      await writeOPFSFile(result.id, file);
      await deleteOPFSFile(clientId);
      await db.files.delete(clientId);
      await cacheFile({ ...result, pending: false, dirty: false }, file);
      return result;
    } catch (err: any) {
      const offline = !navigator.onLine || !err?.response;
      if (!offline) throw err;
    }
  }
  enqueueUpload({ name: file.name, size: file.size, type: file.type, folderId, file });
  return localRecord;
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

export interface ShareOptions {
  password?: string;
  expiresInDays?: number | null;
  neverExpire?: boolean;
  expiresAt?: string | null;
  permission?: string;
  allowUpload?: boolean;
  customLogo?: string;
  customTitle?: string;
  customTheme?: string;
  maxDownloads?: number;
  watermarkEnabled?: boolean;
}

export async function createShare(fileId: string, opts: ShareOptions = {}): Promise<unknown> {
  const finalExpiresInDays = opts.neverExpire ? null : (opts.expiresInDays !== undefined ? opts.expiresInDays : 7);
  if (isOnline()) {
    try {
      return await shareApi.create(
        fileId,
        opts.password,
        finalExpiresInDays,
        opts.permission ?? 'download',
        opts.allowUpload,
        opts.customLogo,
        opts.customTitle,
        opts.customTheme,
        opts.maxDownloads,
        opts.watermarkEnabled,
        opts.neverExpire,
        opts.expiresAt
      );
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
      expiresInDays: finalExpiresInDays,
      neverExpire: opts.neverExpire,
      expiresAt: opts.expiresAt,
      permission: opts.permission ?? 'download',
      allowUpload: opts.allowUpload ?? false,
      customLogo: opts.customLogo,
      customTitle: opts.customTitle,
      customTheme: opts.customTheme,
      maxDownloads: opts.maxDownloads,
      watermarkEnabled: opts.watermarkEnabled,
    },
  });
  syncNow();
  return null;
}
