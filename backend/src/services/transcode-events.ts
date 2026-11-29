import { EventEmitter } from 'events';
import { Response } from 'express';
import { WebSocket, WebSocketServer } from 'ws';
import http from 'http';
import { authenticateUpgradeRequest } from '../middleware/auth';

export interface TranscodeProgressPayload {
  fileId: string;
  userId: string;
  percent: number;
  status: 'pending' | 'processing' | 'ready' | 'failed';
  error?: string;
  thumbnailUrl?: string;
}

class TranscodeEventsHub extends EventEmitter {
  private sseClients = new Map<string, Set<Response>>();
  private wsClients = new Map<string, Set<WebSocket>>();

  public addSSEClient(userId: string, res: Response) {
    if (!this.sseClients.has(userId)) {
      this.sseClients.set(userId, new Set());
    }
    this.sseClients.get(userId)!.add(res);

    res.on('close', () => {
      const set = this.sseClients.get(userId);
      if (set) {
        set.delete(res);
        if (set.size === 0) this.sseClients.delete(userId);
      }
    });
  }

  public addWSClient(userId: string, ws: WebSocket) {
    if (!this.wsClients.has(userId)) {
      this.wsClients.set(userId, new Set());
    }
    this.wsClients.get(userId)!.add(ws);

    ws.on('close', () => {
      const set = this.wsClients.get(userId);
      if (set) {
        set.delete(ws);
        if (set.size === 0) this.wsClients.delete(userId);
      }
    });
  }

  public broadcast(payload: TranscodeProgressPayload) {
    this.emit('progress', payload);

    const message = JSON.stringify({
      type: 'transcode_progress',
      ...payload,
    });

    // 1. SSE broadcast to all listening HTTP response streams for this user
    const sseSet = this.sseClients.get(payload.userId);
    if (sseSet) {
      for (const res of sseSet) {
        try {
          res.write(`data: ${message}\n\n`);
        } catch {}
      }
    }

    // 2. WebSocket broadcast to all connected WebSocket clients for this user
    const wsSet = this.wsClients.get(payload.userId);
    if (wsSet) {
      for (const ws of wsSet) {
        if (ws.readyState === WebSocket.OPEN) {
          try {
            ws.send(message);
          } catch {}
        }
      }
    }
  }
}

export const transcodeEvents = new TranscodeEventsHub();

export function setupTranscodeWebSocket(server: http.Server) {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 16 * 1024 * 1024 });

  server.on('upgrade', (request, socket, head) => {
    const url = new URL(request.url || '', `http://${request.headers.host || 'localhost'}`);
    if (!url.pathname.startsWith('/api/transcode-ws')) return;

    authenticateUpgradeRequest(request).then((user) => {
      if (!user) {
        socket.write('HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n');
        socket.destroy();
        return;
      }
      wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit('connection', ws, request, user.userId);
      });
    }).catch(() => socket.destroy());
  });

  wss.on('connection', (ws: WebSocket, _req: http.IncomingMessage, userId: string) => {
    transcodeEvents.addWSClient(userId, ws);
    ws.send(JSON.stringify({ type: 'connected', userId }));
  });

  console.log('[Transcode] WebSocket events initialized on /api/transcode-ws');
}

export default transcodeEvents;
