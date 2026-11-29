import Fuse, { type IFuseOptions } from 'fuse.js';

export interface IndexedSearchItem {
  id: string;
  file_id: string;
  fileId: string;
  name: string;
  originalName: string;
  mimeType: string;
  size: number;
  folderId?: string | null;
  isFolder: boolean;
  contentText?: string;
  createdAt?: string;
  updatedAt?: string;
  source: 'local';
  snippet?: string | null;
  rank?: number;
  parentPath?: { id: string; name: string }[];
}

let items: IndexedSearchItem[] = [];
let fuseIndex: Fuse<IndexedSearchItem> | null = null;
let isIndexing = false;

const FUSE_OPTIONS: IFuseOptions<IndexedSearchItem> = {
  keys: [
    { name: 'originalName', weight: 0.5 },
    { name: 'name', weight: 0.3 },
    { name: 'contentText', weight: 0.35 },
    { name: 'mimeType', weight: 0.05 },
  ],
  threshold: 0.3,
  distance: 100,
  includeScore: true,
  includeMatches: true,
  ignoreLocation: true,
  minMatchCharLength: 2,
};

function readIndexedDB(): Promise<{ files: any[]; docs: any[] }> {
  return new Promise((resolve) => {
    if (typeof indexedDB === 'undefined') {
      resolve({ files: [], docs: [] });
      return;
    }

    try {
      const request = indexedDB.open('nexuscloud-offline');

      request.onerror = () => {
        resolve({ files: [], docs: [] });
      };

      request.onsuccess = () => {
        const db = request.result;
        // Never hold the connection open: it would block upgrades/clears from the app.
        db.onversionchange = () => db.close();
        const done = resolve;
        resolve = ((v: { files: any[]; docs: any[] }) => { try { db.close(); } catch {} done(v); }) as typeof resolve;
        const result: { files: any[]; docs: any[] } = { files: [], docs: [] };
        const availableStores = Array.from(db.objectStoreNames);
        const storesToRead = availableStores.filter(
          (name) => name === 'files' || name === 'offlineDocuments'
        );

        if (storesToRead.length === 0) {
          resolve(result);
          return;
        }

        try {
          const tx = db.transaction(storesToRead, 'readonly');
          let pending = storesToRead.length;

          const finish = () => {
            pending--;
            if (pending <= 0) {
              resolve(result);
            }
          };

          if (availableStores.includes('files')) {
            const filesStore = tx.objectStore('files');
            const req = filesStore.getAll();
            req.onsuccess = () => {
              result.files = (req.result || []).filter((f: any) => !f.deletedAt);
              finish();
            };
            req.onerror = () => finish();
          }

          if (availableStores.includes('offlineDocuments')) {
            const docsStore = tx.objectStore('offlineDocuments');
            const req = docsStore.getAll();
            req.onsuccess = () => {
              result.docs = req.result || [];
              finish();
            };
            req.onerror = () => finish();
          }
        } catch {
          resolve(result);
        }
      };
    } catch {
      resolve({ files: [], docs: [] });
    }
  });
}

function buildIndex(files: any[], docs: any[]) {
  const docMap = new Map<string, string>();
  for (const doc of docs) {
    if (doc.id && doc.content) {
      docMap.set(doc.id, doc.content);
    }
    if (doc.title && doc.content) {
      docMap.set(doc.title.toLowerCase(), doc.content);
    }
  }

  const newItems: IndexedSearchItem[] = [];

  for (const f of files) {
    const textContent =
      docMap.get(f.id) ||
      docMap.get((f.originalName || '').toLowerCase()) ||
      docMap.get((f.name || '').toLowerCase()) ||
      '';

    newItems.push({
      id: f.id,
      file_id: f.id,
      fileId: f.id,
      name: f.name || '',
      originalName: f.originalName || f.name || '',
      mimeType: f.mimeType || 'application/octet-stream',
      size: Number(f.size || 0),
      folderId: f.folderId || null,
      isFolder: !!f.isFolder,
      contentText: textContent,
      createdAt: f.createdAt,
      updatedAt: f.updatedAt,
      source: 'local',
      rank: 1,
    });
  }

  // Also include standalone offline documents not in files table
  const existingIds = new Set(files.map((f: any) => f.id));
  for (const doc of docs) {
    if (!existingIds.has(doc.id)) {
      newItems.push({
        id: doc.id,
        file_id: doc.id,
        fileId: doc.id,
        name: doc.title || 'Untitled Document',
        originalName: `${doc.title || 'Untitled Document'}.docx`,
        mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        size: (doc.content || '').length,
        isFolder: false,
        contentText: doc.content || '',
        updatedAt: doc.updatedAt,
        source: 'local',
        rank: 1,
      });
    }
  }

  items = newItems;
  fuseIndex = new Fuse(items, FUSE_OPTIONS);
}

function generateLocalSnippet(text: string, query: string): string | null {
  if (!text || !query) return null;
  const cleanQ = query.trim().replace(/^["']|["']$/g, '');
  if (!cleanQ) return null;

  const lowerText = text.toLowerCase();
  const lowerQ = cleanQ.toLowerCase();
  let idx = lowerText.indexOf(lowerQ);
  let matchLength = cleanQ.length;

  if (idx === -1) {
    const words = cleanQ.split(/\s+/).filter((w) => w.length > 2);
    for (const w of words) {
      const wIdx = lowerText.indexOf(w.toLowerCase());
      if (wIdx !== -1) {
        idx = wIdx;
        matchLength = w.length;
        break;
      }
    }
  }

  if (idx === -1) return null;

  const windowBefore = 35;
  const windowAfter = 65;
  const start = Math.max(0, idx - windowBefore);
  const end = Math.min(text.length, idx + matchLength + windowAfter);

  const prefix = start > 0 ? '...' : '';
  const suffix = end < text.length ? '...' : '';
  const slice = text.slice(start, end);

  // Escape HTML entities to prevent injection
  const escaped = slice
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

  const matchTarget = text.substr(idx, matchLength);
  const escapedMatch = matchTarget
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

  if (!escapedMatch) return prefix + escaped + suffix;

  const regex = new RegExp(escapedMatch.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi');
  const highlighted = escaped.replace(regex, '<mark>$&</mark>');

  return prefix + highlighted + suffix;
}

async function syncAndIndex(payload?: { files?: any[]; docs?: any[] }) {
  if (isIndexing) return;
  isIndexing = true;
  try {
    if (payload && payload.files) {
      buildIndex(payload.files, payload.docs || []);
    } else {
      const data = await readIndexedDB();
      buildIndex(data.files, data.docs);
    }
  } finally {
    isIndexing = false;
  }
}

function executeSearch(query: string, typeFilter?: string): IndexedSearchItem[] {
  if (!query || !query.trim()) return [];
  const q = query.trim();
  const lowerQ = q.toLowerCase();

  let searchPool = items;
  if (typeFilter) {
    searchPool = items.filter((item) =>
      item.mimeType.toLowerCase().startsWith(typeFilter.toLowerCase())
    );
  }

  // 1. Direct exact / substring matching for immediate high-confidence hits
  const exactNameHits: IndexedSearchItem[] = [];
  const contentHits: IndexedSearchItem[] = [];
  const seenIds = new Set<string>();

  for (const item of searchPool) {
    const origLower = (item.originalName || '').toLowerCase();
    const nameLower = (item.name || '').toLowerCase();
    const contentLower = (item.contentText || '').toLowerCase();

    if (origLower.includes(lowerQ) || nameLower.includes(lowerQ)) {
      exactNameHits.push({
        ...item,
        rank: origLower === lowerQ ? 3 : 2,
        snippet: item.contentText ? generateLocalSnippet(item.contentText, q) : null,
      });
      seenIds.add(item.id);
    } else if (contentLower.includes(lowerQ)) {
      contentHits.push({
        ...item,
        rank: 1.5,
        snippet: generateLocalSnippet(item.contentText || '', q),
      });
      seenIds.add(item.id);
    }
  }

  // 2. Fuzzy search using Fuse.js for typo tolerance and partials
  const fuzzyHits: IndexedSearchItem[] = [];
  if (fuseIndex) {
    const fuseResults = fuseIndex.search(q);
    for (const res of fuseResults) {
      if (seenIds.has(res.item.id)) continue;
      if (typeFilter && !res.item.mimeType.toLowerCase().startsWith(typeFilter.toLowerCase())) {
        continue;
      }
      seenIds.add(res.item.id);
      const score = res.score ?? 1;
      const rank = Math.max(0.1, 1 - score);
      fuzzyHits.push({
        ...res.item,
        rank,
        snippet: res.item.contentText ? generateLocalSnippet(res.item.contentText, q) : null,
      });
    }
  }

  return [...exactNameHits, ...contentHits, ...fuzzyHits];
}

// Initial index load
syncAndIndex().then(() => {
  self.postMessage({ type: 'READY', count: items.length });
});

self.onmessage = async (e: MessageEvent) => {
  const { type, id, query, typeFilter, payload } = e.data || {};

  switch (type) {
    case 'INIT':
    case 'SYNC':
      await syncAndIndex(payload);
      self.postMessage({ type: 'SYNCED', id, count: items.length });
      break;

    case 'SEARCH': {
      const results = executeSearch(query || '', typeFilter);
      self.postMessage({
        type: 'SEARCH_RESULTS',
        id,
        results,
      });
      break;
    }

    default:
      break;
  }
};
