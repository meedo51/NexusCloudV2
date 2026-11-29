/**
 * Write-back offloader: pushes staged uploads (uploads/staging/...) to Object
 * Storage in the background, then switches the database references to the S3
 * object and removes the local copy.
 *
 * Safety rules:
 *  - a staged file is only switched after the uploaded object's size is verified;
 *  - if the file changed while uploading (e.g. edited in the code editor) it is
 *    re-queued instead of switching to a stale object;
 *  - files being transcoded are skipped (the transcoder replaces them);
 *  - DB rows are updated only if they still point at the staged path;
 *  - unreferenced staged files are only deleted after a grace period, because
 *    the upload route stages the file just before inserting its row.
 * A sweep at startup and every few minutes resumes work after restarts.
 */
import fs from 'fs';
import path from 'path';
import { prepare } from '../database';
import * as storage from './storage';

const CONCURRENCY = Math.max(1, parseInt(process.env.S3_OFFLOAD_CONCURRENCY || '2', 10));
const SWEEP_INTERVAL_MS = 5 * 60 * 1000;
const RETRY_DELAY_MS = 30 * 1000;
const FIRST_ATTEMPT_DELAY_MS = 2 * 1000;
const ORPHAN_AFTER_MS = 6 * 60 * 60 * 1000;

const queued = new Set<string>();
const waiting: string[] = [];
let running = 0;
let started = false;
let stats = { pushed: 0, failed: 0, lastError: '' as string };

export function offloaderStatus() {
  return { enabled: storage.S3_ASYNC_UPLOADS, queued: queued.size, running, ...stats };
}

function schedule(localPath: string, delayMs = 0): void {
  if (queued.has(localPath)) return;
  queued.add(localPath);
  const t = setTimeout(() => { waiting.push(localPath); pump(); }, delayMs);
  t.unref?.();
}

function pump(): void {
  while (running < CONCURRENCY && waiting.length) {
    const p = waiting.shift()!;
    running++;
    offloadOne(p)
      .catch((err) => {
        stats.failed++;
        stats.lastError = `${path.basename(p)}: ${err?.message || err}`;
        console.warn(`[offloader] ${stats.lastError}; retrying later`);
        queued.delete(p);
        schedule(p, RETRY_DELAY_MS * 4);
      })
      .finally(() => { running--; pump(); });
  }
}

interface RefRow { table: 'files' | 'file_versions'; column: 'path' | 'thumbnail_path' | 'storagePath'; id: string; mimeType?: string; transcodeStatus?: string }

async function referencesTo(localPath: string): Promise<RefRow[]> {
  const out: RefRow[] = [];
  const files = await prepare('SELECT id, mimeType, transcode_status FROM files WHERE path = $1').all(localPath) as any[];
  for (const f of files) out.push({ table: 'files', column: 'path', id: f.id, mimeType: f.mimeType, transcodeStatus: f.transcodeStatus });
  const thumbs = await prepare('SELECT id FROM files WHERE thumbnail_path = $1').all(localPath) as any[];
  for (const t of thumbs) out.push({ table: 'files', column: 'thumbnail_path', id: t.id, mimeType: 'image/jpeg' });
  const versions = await prepare('SELECT id FROM file_versions WHERE storagePath = $1').all(localPath) as any[];
  for (const v of versions) out.push({ table: 'file_versions', column: 'storagePath', id: v.id });
  return out;
}

/** Object ref a staged file is pushed to: same "<userId>/<name>" layout as direct uploads. */
export function targetRefFor(localPath: string): string {
  const rel = path.relative(storage.STAGING_DIR, path.resolve(localPath)).split(path.sep).join('/');
  return storage.s3RefForRelativeKey(rel);
}

async function offloadOne(localPath: string): Promise<void> {
  queued.delete(localPath);
  const before = await fs.promises.stat(localPath).catch(() => null);
  if (!before?.isFile()) return;

  const refs = await referencesTo(localPath);
  if (refs.length === 0) {
    if (Date.now() - before.mtimeMs > ORPHAN_AFTER_MS) {
      await fs.promises.unlink(localPath).catch(() => {});
      console.warn(`[offloader] removed orphaned staged file ${path.basename(localPath)}`);
    } else {
      schedule(localPath, RETRY_DELAY_MS); // row not inserted yet
    }
    return;
  }
  if (refs.some(r => r.transcodeStatus === 'pending' || r.transcodeStatus === 'processing')) {
    schedule(localPath, RETRY_DELAY_MS * 2);
    return;
  }

  const target = targetRefFor(localPath);
  await storage.put(target, localPath, refs.find(r => r.mimeType)?.mimeType || 'application/octet-stream');

  const after = await fs.promises.stat(localPath).catch(() => null);
  if (!after || after.size !== before.size || after.mtimeMs !== before.mtimeMs) {
    schedule(localPath); // changed while uploading: push again
    return;
  }
  const remote = await storage.stat(target);
  if (!remote || remote.size !== before.size) throw new Error(`size mismatch after upload (local ${before.size}, remote ${remote?.size ?? 'missing'})`);

  let switched = 0;
  for (const r of refs) {
    const res = await prepare(`UPDATE ${r.table} SET ${r.column} = $1 WHERE id = $2 AND ${r.column} = $3`).run(target, r.id, localPath);
    switched += res.rowCount || 0;
  }
  const remaining = (await referencesTo(localPath)).length;
  if (remaining === 0) await fs.promises.unlink(localPath).catch(() => {});
  else schedule(localPath); // new reference appeared meanwhile; handle it next round
  if (switched > 0) stats.pushed++;
}

async function walk(dir: string, depth = 0): Promise<string[]> {
  if (depth > 3) return [];
  const out: string[] = [];
  for (const ent of await fs.promises.readdir(dir, { withFileTypes: true }).catch(() => [])) {
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) out.push(...await walk(full, depth + 1));
    else if (ent.isFile()) out.push(full);
  }
  return out;
}

export async function sweep(): Promise<number> {
  const files = await walk(storage.STAGING_DIR);
  for (const f of files) schedule(f);
  return files.length;
}

export function startOffloader(): void {
  if (!storage.S3_ASYNC_UPLOADS || started) return;
  started = true;
  storage.onFileStaged((p) => schedule(p, FIRST_ATTEMPT_DELAY_MS));
  sweep().then(n => { if (n) console.log(`[offloader] resuming ${n} staged upload(s)`); }).catch(() => {});
  setInterval(() => { sweep().catch(() => {}); }, SWEEP_INTERVAL_MS).unref();
  console.log(`[offloader] background uploads to Object Storage enabled (concurrency ${CONCURRENCY})`);
}

/** Wait until nothing is queued or running (tests / graceful shutdown). */
export async function drain(timeoutMs = 60000): Promise<boolean> {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    if (queued.size === 0 && running === 0 && waiting.length === 0) return true;
    await new Promise(r => setTimeout(r, 200));
  }
  return false;
}
