import { FileItem } from '../types';

export interface LocalSearchResult extends FileItem {
  snippet?: string | null;
  rank?: number;
  source?: 'local' | 'remote';
}

class SearchWorkerClient {
  private worker: Worker | null = null;
  private pendingRequests = new Map<
    string,
    { resolve: (val: any) => void; reject: (err: any) => void; timer: ReturnType<typeof setTimeout> }
  >();
  private isReady = false;
  private readyCallbacks: Array<() => void> = [];

  constructor() {
    this.initWorker();
  }

  private initWorker() {
    if (typeof window === 'undefined' || typeof Worker === 'undefined') {
      console.warn('[SearchWorkerClient] Web Workers not supported in this environment');
      return;
    }

    try {
      this.worker = new Worker(new URL('../workers/searchWorker.ts', import.meta.url), {
        type: 'module',
      });

      this.worker.onmessage = (e: MessageEvent) => {
        const { type, id, results, count } = e.data || {};

        if (type === 'READY') {
          this.isReady = true;
          this.readyCallbacks.forEach((cb) => cb());
          this.readyCallbacks = [];
          return;
        }

        if (id && this.pendingRequests.has(id)) {
          const req = this.pendingRequests.get(id)!;
          clearTimeout(req.timer);
          this.pendingRequests.delete(id);

          if (type === 'SEARCH_RESULTS') {
            req.resolve(results || []);
          } else if (type === 'SYNCED') {
            req.resolve(count ?? 0);
          } else {
            req.resolve(results || count);
          }
        }
      };

      this.worker.onerror = (err) => {
        console.warn('[SearchWorkerClient] Worker error:', err);
      };
    } catch (err) {
      console.warn('[SearchWorkerClient] Failed to initialize search worker:', err);
    }
  }

  public async waitUntilReady(): Promise<void> {
    if (this.isReady) return;
    return new Promise((resolve) => {
      this.readyCallbacks.push(resolve);
      // Timeout fallback in case worker takes too long
      setTimeout(resolve, 2000);
    });
  }

  public async search(query: string, typeFilter?: string): Promise<LocalSearchResult[]> {
    if (!query || !query.trim()) return [];
    if (!this.worker) return [];

    const id = `search_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`;

    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        if (this.pendingRequests.has(id)) {
          this.pendingRequests.delete(id);
          resolve([]); // Timeout fallback returns empty results instead of crashing
        }
      }, 3000);

      this.pendingRequests.set(id, { resolve, reject, timer });

      this.worker?.postMessage({
        type: 'SEARCH',
        id,
        query: query.trim(),
        typeFilter,
      });
    });
  }

  public async syncIndex(payload?: { files?: any[]; docs?: any[] }): Promise<number> {
    if (!this.worker) return 0;

    const id = `sync_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`;

    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        if (this.pendingRequests.has(id)) {
          this.pendingRequests.delete(id);
          resolve(0);
        }
      }, 5000);

      this.pendingRequests.set(id, { resolve, reject, timer });

      this.worker?.postMessage({
        type: 'SYNC',
        id,
        payload,
      });
    });
  }
}

export const searchWorkerClient = new SearchWorkerClient();
export default searchWorkerClient;

