/**
 * OPFS Worker Client
 * High-level bridge to dedicated OPFS worker with request correlation,
 * zero-copy Transferable memory, Safari quota resilience, and direct Google Drive sync.
 */

import { requestGoogleAccessToken } from './googleAuth';
import { pauseUploadQueue } from './sync';
import { showQuotaExceededModal } from '../components/QuotaExceededModal';

interface PendingRequest {
  resolve: (val: any) => void;
  reject: (err: any) => void;
  onProgress?: (progress: number) => void;
}

function isQuotaExceededError(err: any): boolean {
  if (!err) return false;
  if (typeof DOMException !== 'undefined' && err instanceof DOMException) {
    return err.name === 'QuotaExceededError' || err.code === 22;
  }
  return (
    err.name === 'QuotaExceededError' ||
    err.code === 22 ||
    err.isQuota === true ||
    (typeof err.message === 'string' && (
      err.message.includes('QuotaExceededError') ||
      err.message.includes('quota exceeded') ||
      err.message.includes('exceeded the quota')
    ))
  );
}

class OPFSWorkerClient {
  private worker: Worker | null = null;
  private requests = new Map<string, PendingRequest>();
  private supported: boolean | null = null;

  constructor() {
    this.initWorker();
  }

  private initWorker() {
    if (typeof window === 'undefined' || typeof Worker === 'undefined') {
      this.supported = false;
      return;
    }

    try {
      this.worker = new Worker(new URL('../workers/opfs.worker.ts', import.meta.url), {
        type: 'module',
      });

      this.worker.onmessage = (e: MessageEvent) => {
        const { id, type, payload } = e.data || {};
        if (!id || !this.requests.has(id)) return;

        const req = this.requests.get(id)!;

        if (type === 'PROGRESS') {
          if (req.onProgress && typeof payload?.progress === 'number') {
            req.onProgress(payload.progress);
          }
          return;
        }

        this.requests.delete(id);

        if (type === 'SUCCESS') {
          req.resolve(payload);
        } else {
          const isQuota = payload?.isQuota || payload?.name === 'QuotaExceededError';
          if (isQuota) {
            this.notifyQuotaExceeded(payload?.error);
            const domErr = new DOMException(payload?.error || 'Storage quota exceeded', 'QuotaExceededError');
            req.reject(domErr);
          } else {
            req.reject(new Error(payload?.error || 'Worker operation failed'));
          }
        }
      };

      this.worker.onerror = (err) => {
        console.warn('[OPFSWorker] Worker encountered error:', err);
      };

      this.supported = true;
    } catch (err) {
      console.warn('[OPFSWorker] Failed to initialize worker, falling back:', err);
      this.supported = false;
    }
  }

  public notifyQuotaExceeded(customMessage?: string): void {
    // 1. Immediately pause the Dexie offline upload queue
    pauseUploadQueue();

    // 2. Dispatch event on window for main thread telemetry
    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('nexuscloud:storage-quota-exceeded', {
          detail: { message: customMessage, timestamp: Date.now() },
        })
      );
    }

    // 3. Render actionable error modal via react-hot-toast
    showQuotaExceededModal(customMessage);
  }

  public isSupported(): boolean {
    return this.supported === true && Boolean(this.worker);
  }

  public getMediaStreamUrl(fileId: string): string {
    return `/_opfs_stream/${encodeURIComponent(fileId)}`;
  }

  public async writeLargeBlob(
    fileId: string,
    file: Blob | File,
    onProgress?: (pct: number) => void
  ): Promise<{ hash: string; size: number }> {
    if (!this.worker) {
      throw new Error('OPFS Worker is not available');
    }

    const id = `req_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;

    try {
      return await new Promise<{ hash: string; size: number }>((resolve, reject) => {
        this.requests.set(id, { resolve, reject, onProgress });
        try {
          // In modern browsers, File/Blob references are passed directly without memory cloning
          this.worker!.postMessage({
            id,
            type: 'WRITE_STREAM',
            payload: { fileId, file },
          });
        } catch (postErr) {
          this.requests.delete(id);
          reject(postErr);
        }
      });
    } catch (err: any) {
      if (isQuotaExceededError(err)) {
        this.notifyQuotaExceeded(err?.message || 'OPFS write stream exceeded quota');
        throw new DOMException('Storage quota exceeded', 'QuotaExceededError');
      }
      if (typeof DOMException !== 'undefined' && err instanceof DOMException) {
        if (err.name === 'QuotaExceededError' || err.code === 22) {
          this.notifyQuotaExceeded(err.message);
        }
        throw err;
      }
      throw err;
    }
  }

  public async readByteRange(fileId: string, start: number, length: number): Promise<ArrayBuffer> {
    if (!this.worker) {
      throw new Error('OPFS Worker is not available');
    }

    const id = `req_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
    return new Promise((resolve, reject) => {
      this.requests.set(id, {
        resolve: (payload) => resolve(payload.buffer),
        reject,
      });
      this.worker!.postMessage({
        id,
        type: 'READ_RANGE',
        payload: { fileId, start, length },
      });
    });
  }

  public async deleteFile(fileId: string): Promise<boolean> {
    if (!this.worker) return false;
    const id = `req_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
    return new Promise((resolve, reject) => {
      this.requests.set(id, {
        resolve: () => resolve(true),
        reject,
      });
      this.worker!.postMessage({
        id,
        type: 'DELETE',
        payload: { fileId },
      });
    });
  }

  /**
   * Stream a file directly from Google Drive into OPFS with 0MB main-thread RAM
   */
  public async importFromDrive(
    driveFileId: string,
    destFileId: string,
    onProgress?: (pct: number) => void
  ): Promise<{ fileId: string; size: number; hash: string }> {
    if (!this.worker) {
      throw new Error('OPFS Worker is not available');
    }

    let accessToken = await requestGoogleAccessToken();
    const id = `req_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;

    try {
      try {
        return await new Promise((resolve, reject) => {
          this.requests.set(id, { resolve, reject, onProgress });
          try {
            this.worker!.postMessage({
              id,
              type: 'DRIVE_DOWNLOAD',
              payload: { driveFileId, destFileId, accessToken },
            });
          } catch (postErr) {
            this.requests.delete(id);
            reject(postErr);
          }
        });
      } catch (err: any) {
        if (err?.message?.includes('[AUTH_EXPIRED]')) {
          accessToken = await requestGoogleAccessToken(true);
          const retryId = `req_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
          return await new Promise((resolve, reject) => {
            this.requests.set(retryId, { resolve, reject, onProgress });
            try {
              this.worker!.postMessage({
                id: retryId,
                type: 'DRIVE_DOWNLOAD',
                payload: { driveFileId, destFileId, accessToken },
              });
            } catch (postErr) {
              this.requests.delete(retryId);
              reject(postErr);
            }
          });
        }
        throw err;
      }
    } catch (err: any) {
      if (isQuotaExceededError(err)) {
        this.notifyQuotaExceeded(err?.message || 'Google Drive OPFS stream exceeded storage quota');
        throw new DOMException('Storage quota exceeded', 'QuotaExceededError');
      }
      if (typeof DOMException !== 'undefined' && err instanceof DOMException) {
        if (err.name === 'QuotaExceededError' || err.code === 22) {
          this.notifyQuotaExceeded(err.message);
        }
        throw err;
      }
      throw err;
    }
  }

  /**
   * Stream a local OPFS file directly to Google Drive via Resumable Upload with 0MB main-thread RAM
   */
  public async exportToDrive(
    localFileId: string,
    fileName?: string,
    mimeType?: string,
    driveFolderId?: string,
    onProgress?: (pct: number) => void
  ): Promise<{ driveFileId: string; name: string; webViewLink?: string; size: number }> {
    if (!this.worker) {
      throw new Error('OPFS Worker is not available');
    }

    let accessToken = await requestGoogleAccessToken();
    const id = `req_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;

    try {
      try {
        return await new Promise((resolve, reject) => {
          this.requests.set(id, { resolve, reject, onProgress });
          try {
            this.worker!.postMessage({
              id,
              type: 'DRIVE_UPLOAD',
              payload: { localFileId, fileName, mimeType, accessToken, driveFolderId },
            });
          } catch (postErr) {
            this.requests.delete(id);
            reject(postErr);
          }
        });
      } catch (err: any) {
        if (err?.message?.includes('[AUTH_EXPIRED]')) {
          accessToken = await requestGoogleAccessToken(true);
          const retryId = `req_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
          return await new Promise((resolve, reject) => {
            this.requests.set(retryId, { resolve, reject, onProgress });
            try {
              this.worker!.postMessage({
                id: retryId,
                type: 'DRIVE_UPLOAD',
                payload: { localFileId, fileName, mimeType, accessToken, driveFolderId },
              });
            } catch (postErr) {
              this.requests.delete(retryId);
              reject(postErr);
            }
          });
        }
        throw err;
      }
    } catch (err: any) {
      if (isQuotaExceededError(err)) {
        this.notifyQuotaExceeded(err?.message || 'Google Drive upload stream exceeded storage quota');
        throw new DOMException('Storage quota exceeded', 'QuotaExceededError');
      }
      if (typeof DOMException !== 'undefined' && err instanceof DOMException) {
        if (err.name === 'QuotaExceededError' || err.code === 22) {
          this.notifyQuotaExceeded(err.message);
        }
        throw err;
      }
      throw err;
    }
  }
}

export const opfsWorkerClient = new OPFSWorkerClient();
