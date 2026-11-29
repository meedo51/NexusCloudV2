import { getAccessToken } from './tokenStore';

export interface TranscodeEvent {
  type: string;
  fileId: string;
  userId?: string;
  percent: number;
  status: 'pending' | 'processing' | 'ready' | 'failed';
  thumbnailUrl?: string;
  error?: string;
}

type Listener = (...args: any[]) => void;

class SimpleEventEmitter {
  private events: Record<string, Listener[]> = {};

  public on(event: string, listener: Listener) {
    if (!this.events[event]) this.events[event] = [];
    this.events[event].push(listener);
  }

  public off(event: string, listener: Listener) {
    if (!this.events[event]) return;
    this.events[event] = this.events[event].filter((l) => l !== listener);
  }

  public emit(event: string, ...args: any[]) {
    if (!this.events[event]) return;
    for (const listener of this.events[event]) {
      try {
        listener(...args);
      } catch (err) {
        console.error(err);
      }
    }
  }
}

class TranscodeClient extends SimpleEventEmitter {
  private ws: WebSocket | null = null;
  private sse: EventSource | null = null;
  private isConnecting = false;
  private retryMs = 5000;
  private fileProgressMap = new Map<string, { percent: number; status: string }>();

  constructor() {
    super();
    this.init();
  }

  public init() {
    if (typeof window === 'undefined') return;
    this.connect();
  }

  private connect() {
    if (this.isConnecting || (this.ws && this.ws.readyState === WebSocket.OPEN)) return;
    const token = getAccessToken();
    if (!token) {
      // Not signed in yet: check again shortly without opening a connection.
      setTimeout(() => this.connect(), 3000);
      return;
    }
    this.isConnecting = true;

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${protocol}//${window.location.host}/api/transcode-ws?token=${encodeURIComponent(token || '')}`;

    try {
      this.ws = new WebSocket(wsUrl);

      this.ws.onopen = () => {
        this.isConnecting = false;
        this.retryMs = 5000;
      };

      this.ws.onmessage = (event) => {
        try {
          const data: TranscodeEvent = JSON.parse(event.data);
          if (data.fileId) {
            this.fileProgressMap.set(data.fileId, { percent: data.percent, status: data.status });
            this.emit(`progress:${data.fileId}`, data);
            this.emit('progress', data);
          }
        } catch {}
      };

      this.ws.onerror = () => {
        this.isConnecting = false;
        this.fallbackToSSE();
      };

      this.ws.onclose = () => {
        this.isConnecting = false;
        setTimeout(() => this.connect(), this.retryMs);
        this.retryMs = Math.min(this.retryMs * 2, 60000);
      };
    } catch {
      this.isConnecting = false;
      this.fallbackToSSE();
    }
  }

  private fallbackToSSE() {
    if (this.sse) return;
    const token = getAccessToken();
    if (!token) return;
    try {
      this.sse = new EventSource(`/api/files/transcode/events?token=${encodeURIComponent(token || '')}`);
      this.sse.onmessage = (e) => {
        try {
          const data: TranscodeEvent = JSON.parse(e.data);
          if (data.fileId) {
            this.fileProgressMap.set(data.fileId, { percent: data.percent, status: data.status });
            this.emit(`progress:${data.fileId}`, data);
            this.emit('progress', data);
          }
        } catch {}
      };
      this.sse.onerror = () => {
        this.sse?.close();
        this.sse = null;
      };
    } catch {}
  }

  public getProgress(fileId: string) {
    return this.fileProgressMap.get(fileId);
  }
}

export const transcodeClient = new TranscodeClient();
export default transcodeClient;
