/**
 * Full-text indexer: keeps file_contents in sync with file content so search
 * and the AI assistant can read files.
 *
 * Covers files from every path (uploads, editor saves, WebDAV, upload links,
 * extracted archives, older files from before indexing existed) by
 * periodically indexing files that are unindexed or changed since their last
 * extraction. Files can also be indexed on demand (indexFileNow).
 */
import { prepare } from '../database';
import { extractText, shouldExtract } from './text-extractor';

const BATCH = 25;
const INTERVAL_MS = 5 * 60 * 1000;
let running = false;

async function saveContent(fileId: string, text: string): Promise<void> {
  await prepare(
    "INSERT INTO file_contents (fileId, contentText, searchVector, extractedAt) VALUES ($1, $2, to_tsvector('english', $3), NOW()) " +
    "ON CONFLICT (fileId) DO UPDATE SET contentText = $2, searchVector = to_tsvector('english', $3), extractedAt = NOW()"
  ).run(fileId, text, text);
}

/**
 * Extract and store a file's text now. Returns the text ('' when the file has
 * no extractable text, null when the type is not supported).
 */
export async function indexFileNow(file: { id: string; path: string; mimeType: string; originalName?: string; name?: string }): Promise<string | null> {
  const name = file.originalName || file.name || '';
  if (!shouldExtract(file.mimeType || '', name)) return null;
  const text = (await extractText(file.path, file.mimeType || '', name).catch(() => null)) || '';
  // Store even empty results so the file is not retried every cycle (it is re-tried when it changes).
  await saveContent(file.id, text);
  return text;
}

/** Index up to `limit` files that were never indexed or changed since their last extraction. */
export async function indexPending(limit = BATCH): Promise<number> {
  const rows = await prepare(`
    SELECT f.id, f.path, f.mimeType, f.originalName, f.name
    FROM files f
    LEFT JOIN file_contents fc ON fc.fileId = f.id
    WHERE f.isFolder = FALSE AND f.deletedAt IS NULL AND f.path <> ''
      AND (fc.fileId IS NULL OR fc.extractedAt < f.updatedAt)
      AND (f.mimeType LIKE 'text/%' OR f.mimeType IN ('application/pdf', 'application/json',
           'application/vnd.openxmlformats-officedocument.wordprocessingml.document')
           OR f.originalName ~* '\\.(txt|md|csv|json|xml|ya?ml|log|pdf|docx|html?)$')
    ORDER BY f.updatedAt DESC
    LIMIT $1
  `).all(limit) as any[];
  let n = 0;
  for (const f of rows) {
    try { if ((await indexFileNow(f)) !== null) n++; }
    catch (err: any) { console.warn(`[indexer] ${f.originalName || f.id}: ${err?.message || err}`); }
  }
  return n;
}

/** Drain the backlog in batches (used at startup and on a timer). */
export async function runIndexer(): Promise<void> {
  if (running) return;
  running = true;
  try {
    let total = 0;
    for (let i = 0; i < 40; i++) { // at most 1000 files per run
      const n = await indexPending(BATCH);
      total += n;
      if (n < BATCH) break;
    }
    if (total) console.log(`[indexer] indexed ${total} file(s) for search`);
  } catch (err: any) {
    console.warn('[indexer] run failed:', err?.message || err);
  } finally {
    running = false;
  }
}

export function startIndexer(): void {
  setTimeout(() => { runIndexer(); }, 20 * 1000).unref();
  setInterval(() => { runIndexer(); }, INTERVAL_MS).unref();
}
