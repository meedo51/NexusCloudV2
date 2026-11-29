/**
 * Origin Private File System (OPFS) Storage Engine
 * High-performance, crash-resilient local binary file storage for NexusCloud
 */

let rootDirPromise: Promise<FileSystemDirectoryHandle | null> | null = null;

/**
 * Get or initialize the root files directory handle inside OPFS
 */
export async function getOPFSRoot(): Promise<FileSystemDirectoryHandle | null> {
  if (typeof navigator === 'undefined' || !navigator.storage || !navigator.storage.getDirectory) {
    return null;
  }
  if (!rootDirPromise) {
    rootDirPromise = (async () => {
      try {
        const root = await navigator.storage.getDirectory();
        return await root.getDirectoryHandle('nexus_files', { create: true });
      } catch (err) {
        console.warn('[OPFS] Failed to initialize OPFS directory:', err);
        return null;
      }
    })();
  }
  return rootDirPromise;
}

/**
 * Ask browser for persistent storage permissions to prevent eviction under disk pressure
 */
export async function initStoragePersistence(): Promise<boolean> {
  if (typeof navigator === 'undefined' || !navigator.storage || !navigator.storage.persist) {
    return false;
  }
  try {
    const isPersisted = await navigator.storage.persisted();
    if (isPersisted) return true;
    return await navigator.storage.persist();
  } catch (err) {
    console.warn('[OPFS] Failed to request persistent storage:', err);
    return false;
  }
}

import { opfsWorkerClient } from './opfsWorkerClient';

/**
 * Write a file directly into OPFS using dedicated worker for large files or streaming writable handle
 */
export async function writeOPFSFile(
  fileId: string,
  data: Blob | string | ArrayBuffer | Uint8Array,
  onProgress?: (pct: number) => void
): Promise<boolean> {
  // If large Blob/File (>4MB) and Worker is supported, use dedicated Worker with SyncAccessHandle
  if ((data instanceof Blob || (typeof File !== 'undefined' && data instanceof File)) && data.size > 4 * 1024 * 1024 && opfsWorkerClient.isSupported()) {
    try {
      await opfsWorkerClient.writeLargeBlob(fileId, data, onProgress);
      return true;
    } catch (err: any) {
      if (err instanceof DOMException && (err.name === 'QuotaExceededError' || err.code === 22)) {
        opfsWorkerClient.notifyQuotaExceeded(err.message);
        throw err;
      }
      console.warn(`[OPFS] Worker write failed for ${fileId}, falling back to main-thread stream:`, err);
    }
  }

  try {
    const dir = await getOPFSRoot();
    if (!dir) return false;

    const fileHandle = await dir.getFileHandle(fileId, { create: true });
    const writable = await fileHandle.createWritable();

    try {
      if (typeof data === 'string') {
        await writable.write(new TextEncoder().encode(data));
      } else if (data instanceof Blob) {
        await writable.write(data);
      } else if (data instanceof ArrayBuffer) {
        await writable.write(data);
      } else {
        await writable.write(data as any);
      }

      await writable.close();
      return true;
    } catch (writeErr: any) {
      try { await writable.abort(); } catch {}
      if (writeErr instanceof DOMException && (writeErr.name === 'QuotaExceededError' || writeErr.code === 22)) {
        opfsWorkerClient.notifyQuotaExceeded(writeErr.message);
      }
      throw writeErr;
    }
  } catch (err: any) {
    if (err instanceof DOMException && (err.name === 'QuotaExceededError' || err.code === 22)) {
      opfsWorkerClient.notifyQuotaExceeded(err.message);
      throw err;
    }
    console.warn(`[OPFS] Error writing file ${fileId}:`, err);
    return false;
  }
}

/**
 * Read a file Blob directly from OPFS
 */
export async function readOPFSFile(fileId: string, mimeType = 'application/octet-stream'): Promise<Blob | null> {
  try {
    const dir = await getOPFSRoot();
    if (!dir) return null;

    const fileHandle = await dir.getFileHandle(fileId, { create: false });
    const file = await fileHandle.getFile();
    return new Blob([await file.arrayBuffer()], { type: mimeType });
  } catch {
    // File not in OPFS
    return null;
  }
}

/**
 * Read a text file directly from OPFS
 */
export async function readOPFSText(fileId: string): Promise<string | null> {
  try {
    const dir = await getOPFSRoot();
    if (!dir) return null;

    const fileHandle = await dir.getFileHandle(fileId, { create: false });
    const file = await fileHandle.getFile();
    return await file.text();
  } catch {
    return null;
  }
}

/**
 * Check if a file exists locally in OPFS
 */
export async function hasOPFSFile(fileId: string): Promise<boolean> {
  try {
    const dir = await getOPFSRoot();
    if (!dir) return false;
    await dir.getFileHandle(fileId, { create: false });
    return true;
  } catch {
    return false;
  }
}

/**
 * Delete a file from OPFS
 */
export async function deleteOPFSFile(fileId: string): Promise<boolean> {
  try {
    const dir = await getOPFSRoot();
    if (!dir) return false;
    await dir.removeEntry(fileId);
    return true;
  } catch {
    return false;
  }
}

/**
 * Stream an OPFS file directly to native browser download dialog
 */
export async function exportOPFSFile(fileId: string, filename: string, mimeType = 'application/octet-stream'): Promise<boolean> {
  try {
    const blob = await readOPFSFile(fileId, mimeType);
    if (!blob) return false;

    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename || 'download';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return true;
  } catch (err) {
    console.error('[OPFS] Export failed:', err);
    return false;
  }
}

/**
 * Query browser storage quota and return metrics
 */
export async function getOPFSStorageEstimate(): Promise<{
  usedBytes: number;
  totalBytes: number;
  percentUsed: number;
  persisted: boolean;
}> {
  let usedBytes = 0;
  let totalBytes = 0;
  let persisted = false;

  if (typeof navigator !== 'undefined' && navigator.storage) {
    try {
      if (navigator.storage.estimate) {
        const estimate = await navigator.storage.estimate();
        usedBytes = estimate.usage || 0;
        totalBytes = estimate.quota || 0;
      }
      if (navigator.storage.persisted) {
        persisted = await navigator.storage.persisted();
      }
    } catch {}
  }

  const percentUsed = totalBytes > 0 ? Math.min(100, Math.round((usedBytes / totalBytes) * 100)) : 0;
  return { usedBytes, totalBytes, percentUsed, persisted };
}
