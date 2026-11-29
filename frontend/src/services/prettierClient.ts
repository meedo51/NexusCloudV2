import type { PrettierWorkerRequest, PrettierWorkerResponse } from '../workers/prettier.worker';

let prettierWorker: Worker | null = null;
const pendingRequests = new Map<string, { resolve: (val: string) => void; reject: (err: any) => void }>();

export function getPrettierWorker(): Worker {
  if (!prettierWorker) {
    prettierWorker = new Worker(
      new URL('../workers/prettier.worker.ts', import.meta.url),
      { type: 'module' }
    );

    prettierWorker.onmessage = (e: MessageEvent<PrettierWorkerResponse>) => {
      const { id, formatted, error } = e.data || {};
      const key = String(id);
      const pending = pendingRequests.get(key);
      if (pending) {
        pendingRequests.delete(key);
        if (error) {
          pending.reject(new Error(error));
        } else {
          pending.resolve(formatted ?? '');
        }
      }
    };

    prettierWorker.onerror = (err) => {
      console.error('[Prettier Worker] Runtime Error:', err);
    };
  }
  return prettierWorker;
}

export function formatCodeWithPrettier(
  text: string,
  language: string,
  options?: Record<string, any>
): Promise<string> {
  return new Promise((resolve, reject) => {
    const worker = getPrettierWorker();
    const id = `${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
    pendingRequests.set(id, { resolve, reject });

    worker.postMessage({
      id,
      text,
      language,
      options,
    } as PrettierWorkerRequest);

    // Timeout guard so the editor never hangs
    setTimeout(() => {
      if (pendingRequests.has(id)) {
        pendingRequests.delete(id);
        resolve(text);
      }
    }, 12000);
  });
}

