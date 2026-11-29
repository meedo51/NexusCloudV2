import http from 'http';
import { WebSocketServer, WebSocket } from 'ws';
import * as Y from 'yjs';
import * as syncProtocol from 'y-protocols/sync';
import * as awarenessProtocol from 'y-protocols/awareness';
import * as encoding from 'lib0/encoding';
import * as decoding from 'lib0/decoding';
import { prepare } from '../database';
import { authenticateUpgradeRequest } from '../middleware/auth';
import { getOwnedDocument } from './access';

const messageSync = 0;
const messageAwareness = 1;
const messageAuth = 2;
const messageQueryAwareness = 3;

interface DocRoom {
  doc: Y.Doc;
  awareness: awarenessProtocol.Awareness;
  conns: Set<WebSocket>;
  saveTimeout: NodeJS.Timeout | null;
  lastSavedVector: Uint8Array | null;
}

const rooms = new Map<string, DocRoom>();

/**
 * Persist the current Yjs document state as a binary update vector into PostgreSQL
 */
async function saveDocState(docId: string, room: DocRoom) {
  try {
    const state = Y.encodeStateAsUpdate(room.doc);
    const buffer = Buffer.from(state);

    // Update the document record with the latest updateVector
    await prepare(`
      UPDATE documents 
      SET updateVector = $1, updatedAt = NOW()
      WHERE id = $2
    `).run(buffer, docId);

    // Also snapshot into document_versions if substantial changes occurred
    const docRow = await prepare('SELECT version, ownerId, wordCount FROM documents WHERE id = $1').get(docId) as any;
    if (docRow) {
      await prepare(`
        INSERT INTO document_versions (documentId, content, updateVector, versionNumber, wordCount, savedBy, changeSummary)
        VALUES ($1, '', $2, $3, $4, $5, 'Yjs Collaborative Sync')
      `).run(docId, buffer, (docRow.version || 1), (docRow.wordCount || 0), docRow.ownerId);
    }

    room.lastSavedVector = state;
  } catch (err: any) {
    console.error(`[Yjs-WS] Error saving document ${docId}:`, err.message);
  }
}

/**
 * Get or create a Yjs collaborative room for a document
 */
async function getOrCreateRoom(docId: string): Promise<DocRoom> {
  let room = rooms.get(docId);
  if (!room) {
    const doc = new Y.Doc();
    const awareness = new awarenessProtocol.Awareness(doc);

    room = {
      doc,
      awareness,
      conns: new Set<WebSocket>(),
      saveTimeout: null,
      lastSavedVector: null,
    };

    // Load initial binary vector or content from PostgreSQL
    try {
      const row = await prepare('SELECT updateVector, content FROM documents WHERE id = $1').get(docId) as any;
      if (row?.updateVector && Buffer.isBuffer(row.updateVector) && row.updateVector.length > 0) {
        Y.applyUpdate(doc, new Uint8Array(row.updateVector));
      } else if (row?.content) {
        // If no binary update vector exists yet, initialize from existing content
        const fragment = doc.getXmlFragment('default');
        if (fragment.length === 0) {
          // TipTap will bind or populate the XML fragment on client connect
        }
      }
    } catch (err: any) {
      console.warn(`[Yjs-WS] Could not load initial state for ${docId}:`, err.message);
    }

    // Broadcast document updates to all connected peers and debounce persistence
    doc.on('update', (update: Uint8Array, origin: any) => {
      const encoder = encoding.createEncoder();
      encoding.writeVarUint(encoder, messageSync);
      syncProtocol.writeUpdate(encoder, update);
      const message = encoding.toUint8Array(encoder);

      for (const conn of room!.conns) {
        if (conn !== origin && conn.readyState === WebSocket.OPEN) {
          conn.send(message);
        }
      }

      // Debounce saving full state vector to PostgreSQL
      if (room!.saveTimeout) clearTimeout(room!.saveTimeout);
      room!.saveTimeout = setTimeout(() => {
        saveDocState(docId, room!);
      }, 2000);
    });

    // Broadcast awareness updates to peers
    awareness.on('update', ({ added, updated, removed }: any, origin: any) => {
      const changedClients = added.concat(updated, removed);
      const encoder = encoding.createEncoder();
      encoding.writeVarUint(encoder, messageAwareness);
      encoding.writeVarUint8Array(encoder, awarenessProtocol.encodeAwarenessUpdate(awareness, changedClients));
      const message = encoding.toUint8Array(encoder);

      for (const conn of room!.conns) {
        if (conn !== origin && conn.readyState === WebSocket.OPEN) {
          conn.send(message);
        }
      }
    });

    rooms.set(docId, room);
  }
  return room;
}

/**
 * Initialize WebSocket Server for collaborative Yjs document editing
 */
export function setupYjsWebSocket(server: http.Server) {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 16 * 1024 * 1024 });

  server.on('upgrade', (request, socket, head) => {
    const url = new URL(request.url || '', `http://${request.headers.host || 'localhost'}`);
    
    // Intercept /api/documents-ws or /api/documents-ws/:docId
    if (!url.pathname.startsWith('/api/documents-ws')) return;

    const reject = (status: string) => {
      socket.write(`HTTP/1.1 ${status}\r\nConnection: close\r\n\r\n`);
      socket.destroy();
    };

    // Parse docId from pathname (/api/documents-ws/nexusdoc-<id>) or ?docId=
    let docId = url.searchParams.get('docId') || '';
    if (!docId) {
      const pathParts = url.pathname.split('/').filter(Boolean);
      const lastPart = pathParts[pathParts.length - 1];
      if (lastPart && lastPart !== 'documents-ws') docId = lastPart.replace(/^nexusdoc-/, '');
    }

    // Authenticate and authorise BEFORE completing the upgrade.
    authenticateUpgradeRequest(request)
      .then(async (user) => {
        if (!user) return reject('401 Unauthorized');
        if (!docId) return reject('400 Bad Request');
        const doc = await getOwnedDocument(user.userId, docId);
        if (!doc) return reject('403 Forbidden');
        wss.handleUpgrade(request, socket, head, (ws) => {
          wss.emit('connection', ws, request, doc.id as string);
        });
      })
      .catch(() => reject('500 Internal Server Error'));
  });

  wss.on('connection', async (ws: WebSocket, _req: http.IncomingMessage, docId: string) => {
    const room = await getOrCreateRoom(docId);
    room.conns.add(ws);

    // 1. Initial Sync: send SyncStep1
    const encoder = encoding.createEncoder();
    encoding.writeVarUint(encoder, messageSync);
    syncProtocol.writeSyncStep1(encoder, room.doc);
    ws.send(encoding.toUint8Array(encoder));

    // 2. Initial Awareness: send current awareness states
    const awarenessStates = room.awareness.getStates();
    if (awarenessStates.size > 0) {
      const awarenessEncoder = encoding.createEncoder();
      encoding.writeVarUint(awarenessEncoder, messageAwareness);
      encoding.writeVarUint8Array(
        awarenessEncoder,
        awarenessProtocol.encodeAwarenessUpdate(room.awareness, Array.from(awarenessStates.keys()))
      );
      ws.send(encoding.toUint8Array(awarenessEncoder));
    }

    // 3. Handle incoming binary messages from client
    ws.on('message', (data: any, isBinary: boolean) => {
      try {
        const uint8Array = isBinary ? new Uint8Array(data) : new Uint8Array(Buffer.from(data));
        const decoder = decoding.createDecoder(uint8Array);
        const msgType = decoding.readVarUint(decoder);

        switch (msgType) {
          case messageSync: {
            const replyEncoder = encoding.createEncoder();
            encoding.writeVarUint(replyEncoder, messageSync);
            syncProtocol.readSyncMessage(decoder, replyEncoder, room.doc, ws);
            if (encoding.length(replyEncoder) > 1) {
              ws.send(encoding.toUint8Array(replyEncoder));
            }
            break;
          }
          case messageAwareness: {
            awarenessProtocol.applyAwarenessUpdate(
              room.awareness,
              decoding.readVarUint8Array(decoder),
              ws
            );
            break;
          }
          case messageQueryAwareness: {
            const queryEncoder = encoding.createEncoder();
            encoding.writeVarUint(queryEncoder, messageAwareness);
            encoding.writeVarUint8Array(
              queryEncoder,
              awarenessProtocol.encodeAwarenessUpdate(
                room.awareness,
                Array.from(room.awareness.getStates().keys())
              )
            );
            ws.send(encoding.toUint8Array(queryEncoder));
            break;
          }
        }
      } catch (err: any) {
        console.error('[Yjs-WS] Message processing error:', err.message);
      }
    });

    ws.on('close', () => {
      room.conns.delete(ws);
      if (room.conns.size === 0) {
        // Flush any pending document save immediately
        if (room.saveTimeout) {
          clearTimeout(room.saveTimeout);
          room.saveTimeout = null;
        }
        saveDocState(docId, room);
      }
    });

    ws.on('error', (err) => {
      console.warn('[Yjs-WS] WebSocket connection error:', err.message);
      room.conns.delete(ws);
    });
  });

  console.log('[Yjs-WS] WebSocket Sync Engine initialized on /api/documents-ws');
}

