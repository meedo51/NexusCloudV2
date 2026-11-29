/**
 * Real backups:
 *  - Database backups (admins): pg_dump custom-format archives stored via the
 *    storage layer (Object Storage when enabled), manual or scheduled, with retention.
 *  - User data exports (every user): a zip of all their files (real folder
 *    structure), their NexusDocs documents and a metadata.json. Saved into the
 *    user's drive when quota allows, otherwise kept as a downloadable export for 7 days.
 */
import fs from 'fs';
import path from 'path';
import { spawn } from 'child_process';
import archiver from 'archiver';
import { v4 as uuidv4 } from 'uuid';
import { prepare, checkQuota, recalculateUsedStorage, logActivity } from '../database';
import * as storage from './storage';

export const SYSTEM_USER_ID = '00000000-0000-0000-0000-000000000000';
const BACKUP_INTERVAL_HOURS = Number(process.env.BACKUP_INTERVAL_HOURS ?? 24);
const BACKUP_RETENTION = Math.max(1, Number(process.env.BACKUP_RETENTION ?? 14));
const EXPORT_TTL_MS = 7 * 24 * 60 * 60 * 1000;

let dbBackupRunning = false;
const exportsRunning = new Set<string>();

export interface BackupRow {
  id: string; userId: string; filename: string; size: number; type: string; status: string;
  scope: string; storagePath: string | null; fileId: string | null; error: string | null;
  createdAt: string; completedAt: string | null;
}

export function backupSettings() {
  return { intervalHours: BACKUP_INTERVAL_HOURS, retention: BACKUP_RETENTION, running: dbBackupRunning };
}

function stamp(d = new Date()): string {
  return d.toISOString().replace(/[:.]/g, '-').replace('T', '_').slice(0, 19);
}

async function finish(id: string, fields: { status: string; size?: number; storagePath?: string | null; fileId?: string | null; error?: string | null }) {
  await prepare(`UPDATE system_backups SET status = $1, size = $2, storagePath = $3, fileId = $4, error = $5, completedAt = $6 WHERE id = $7`)
    .run(fields.status, fields.size ?? 0, fields.storagePath ?? null, fields.fileId ?? null, fields.error ?? null, new Date().toISOString(), id);
}

// ---------------------------------------------------------------------------
// Database backups
// ---------------------------------------------------------------------------

function runPgDump(outFile: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const args = ['-Fc', '--no-owner', '-h', process.env.DB_HOST || 'localhost', '-p', String(process.env.DB_PORT || '5432'),
      '-U', process.env.DB_USER || 'nexuscloud', '-d', process.env.DB_NAME || 'nexuscloud', '-f', outFile];
    const child = spawn('pg_dump', args, { env: { ...process.env, PGPASSWORD: process.env.DB_PASSWORD || '' } });
    let stderr = '';
    child.stderr.on('data', (d) => { stderr += d.toString(); if (stderr.length > 4000) stderr = stderr.slice(-4000); });
    child.on('error', (err) => reject(new Error(`pg_dump could not start: ${err.message}`)));
    child.on('close', (code) => code === 0 ? resolve() : reject(new Error(`pg_dump exited with ${code}: ${stderr.trim().slice(-500)}`)));
  });
}

/** Create a database backup now. Returns the backup row id (work continues in the background unless awaited). */
export async function startDatabaseBackup(triggeredBy: string | null, type: 'manual' | 'scheduled'): Promise<{ id: string; done: Promise<void> }> {
  if (dbBackupRunning) throw Object.assign(new Error('A database backup is already running'), { status: 409 });
  dbBackupRunning = true;
  const id = uuidv4();
  const filename = `nexuscloud-db-${stamp()}.dump`;
  await prepare(`INSERT INTO system_backups (id, userId, filename, size, type, status, scope, createdAt) VALUES ($1, $2, $3, 0, $4, 'running', 'database', $5)`)
    .run(id, triggeredBy || SYSTEM_USER_ID, filename, type, new Date().toISOString());

  const done = (async () => {
    fs.mkdirSync(storage.TEMP_DIR, { recursive: true });
    const tmp = path.join(storage.TEMP_DIR, `${id}.dump`);
    try {
      await runPgDump(tmp);
      const size = fs.statSync(tmp).size;
      if (size === 0) throw new Error('pg_dump produced an empty file');
      const ref = storage.newObjectRef('_system', '.dump', 'files', `backups-${filename}`);
      await storage.put(ref, tmp, 'application/octet-stream');
      await finish(id, { status: 'completed', size, storagePath: ref });
      console.log(`[backups] database backup ${filename} completed (${size} bytes)`);
      await pruneDatabaseBackups();
    } catch (err: any) {
      console.error('[backups] database backup failed:', err?.message || err);
      await finish(id, { status: 'failed', error: String(err?.message || err).slice(0, 1000) }).catch(() => {});
    } finally {
      fs.unlink(tmp, () => {});
      dbBackupRunning = false;
    }
  })();
  return { id, done };
}

async function pruneDatabaseBackups(): Promise<void> {
  const rows = await prepare(`SELECT id, storagePath FROM system_backups WHERE scope = 'database' AND status = 'completed' ORDER BY createdAt DESC`).all() as BackupRow[];
  for (const r of rows.slice(BACKUP_RETENTION)) {
    await storage.removeQuietly(r.storagePath);
    await prepare('DELETE FROM system_backups WHERE id = $1').run(r.id);
  }
}

export async function deleteBackup(row: BackupRow): Promise<void> {
  if (row.storagePath) await storage.removeQuietly(row.storagePath);
  else if (row.scope === 'legacy') {
    // Old placeholder "snapshots" were plain files in the upload directory root.
    const legacy = path.join(storage.UPLOAD_DIR, path.basename(row.filename));
    fs.unlink(legacy, () => {});
  }
  await prepare('DELETE FROM system_backups WHERE id = $1').run(row.id);
}

// ---------------------------------------------------------------------------
// User data export
// ---------------------------------------------------------------------------

const safeName = (s: string) => (s || 'unnamed').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').slice(0, 200) || 'unnamed';

export async function startUserExport(userId: string): Promise<{ id: string; done: Promise<void> }> {
  if (exportsRunning.has(userId)) throw Object.assign(new Error('An export is already running for this account'), { status: 409 });
  exportsRunning.add(userId);
  const id = uuidv4();
  const filename = `NexusCloud-export-${stamp().slice(0, 10)}.zip`;
  await prepare(`INSERT INTO system_backups (id, userId, filename, size, type, status, scope, createdAt) VALUES ($1, $2, $3, 0, 'manual', 'running', 'user_export', $4)`)
    .run(id, userId, filename, new Date().toISOString());

  const done = (async () => {
    fs.mkdirSync(storage.TEMP_DIR, { recursive: true });
    const tmp = path.join(storage.TEMP_DIR, `export-${id}.zip`);
    try {
      const output = fs.createWriteStream(tmp);
      const archive = archiver('zip', { zlib: { level: 6 } });
      const closed = new Promise<void>((resolve, reject) => { output.on('close', () => resolve()); archive.on('error', reject); output.on('error', reject); });
      archive.pipe(output);

      const manifest: any[] = [];
      const missing: string[] = [];
      const used = new Set<string>();
      const unique = (p: string) => {
        let candidate = p; let n = 1;
        const ext = path.posix.extname(p); const base = p.slice(0, p.length - ext.length);
        while (used.has(candidate.toLowerCase())) candidate = `${base} (${n++})${ext}`;
        used.add(candidate.toLowerCase());
        return candidate;
      };
      const walk = async (folderId: string | null, prefix: string, depth: number): Promise<void> => {
        if (depth > 64) return;
        const rows = folderId
          ? await prepare('SELECT * FROM files WHERE userId = $1 AND folderId = $2 AND deletedAt IS NULL ORDER BY isFolder DESC, originalName ASC').all(userId, folderId) as any[]
          : await prepare('SELECT * FROM files WHERE userId = $1 AND folderId IS NULL AND deletedAt IS NULL ORDER BY isFolder DESC, originalName ASC').all(userId) as any[];
        for (const f of rows) {
          const entryPath = unique(`${prefix}${safeName(f.originalName || f.name)}`);
          if (f.isFolder) { await walk(f.id, `${entryPath}/`, depth + 1); continue; }
          const ok = await storage.appendObjectToArchive(archive, f.path, `files/${entryPath}`);
          if (!ok) missing.push(entryPath);
          manifest.push({ id: f.id, path: entryPath, size: Number(f.size), mimeType: f.mimeType, createdAt: f.createdAt, updatedAt: f.updatedAt, included: ok });
        }
      };
      await walk(null, '', 0);

      const docs = await prepare('SELECT id, name, content, createdAt, updatedAt FROM documents WHERE ownerId = $1 ORDER BY updatedAt DESC').all(userId) as any[];
      const docNames = new Set<string>();
      for (const d of docs) {
        let n = `${safeName(d.name)}.html`; let i = 1;
        while (docNames.has(n.toLowerCase())) n = `${safeName(d.name)} (${i++}).html`;
        docNames.add(n.toLowerCase());
        archive.append(`<!doctype html><meta charset="utf-8"><title>${safeName(d.name)}</title>\n${d.content || ''}`, { name: `nexusdocs/${n}` });
      }

      const user = await prepare('SELECT id, username, email, displayName, createdAt FROM users WHERE id = $1').get(userId) as any;
      archive.append(JSON.stringify({
        exportedAt: new Date().toISOString(),
        account: user,
        files: manifest,
        missingFiles: missing,
        documents: docs.map(d => ({ id: d.id, name: d.name, createdAt: d.createdAt, updatedAt: d.updatedAt })),
      }, null, 2), { name: 'metadata.json' });
      await archive.finalize();
      await closed;

      const size = fs.statSync(tmp).size;
      const quota = await checkQuota(userId, size);
      if (quota.allowed) {
        // Save into the user's drive (root folder) like any other file.
        const ref = await storage.storeUploadedFile(tmp, userId, '.zip', 'application/zip');
        const fileId = uuidv4();
        const now = new Date().toISOString();
        await prepare(`INSERT INTO files (id, name, originalName, mimeType, size, path, folderId, userId, isFolder, createdAt, updatedAt) VALUES ($1, $2, $3, $4, $5, $6, NULL, $7, FALSE, $8, $8)`)
          .run(fileId, path.basename(ref), filename, 'application/zip', size, ref, userId, now);
        await recalculateUsedStorage(userId);
        await finish(id, { status: 'completed', size, fileId });
      } else {
        // Not enough quota: keep it as a temporary download instead.
        const ref = storage.newObjectRef('_system', '.zip', 'files', `exports-${id}.zip`);
        await storage.put(ref, tmp, 'application/zip');
        await finish(id, { status: 'completed', size, storagePath: ref, error: 'Not enough storage quota to save the export in your drive; it is available to download for 7 days.' });
      }
      await logActivity({ userId, action: 'data_export', details: { size, files: manifest.length, missing: missing.length } }).catch(() => {});
    } catch (err: any) {
      console.error('[backups] user export failed:', err?.message || err);
      await finish(id, { status: 'failed', error: String(err?.message || err).slice(0, 1000) }).catch(() => {});
    } finally {
      fs.unlink(tmp, () => {});
      exportsRunning.delete(userId);
    }
  })();
  return { id, done };
}

// ---------------------------------------------------------------------------
// Scheduler
// ---------------------------------------------------------------------------

export async function runScheduledWork(): Promise<void> {
  // Expire temporary export downloads
  const expired = await prepare(`SELECT * FROM system_backups WHERE scope = 'user_export' AND storagePath IS NOT NULL AND createdAt < $1`)
    .all(new Date(Date.now() - EXPORT_TTL_MS).toISOString()) as BackupRow[];
  for (const r of expired) await deleteBackup(r);

  // Rows stuck in "running" after a restart
  await prepare(`UPDATE system_backups SET status = 'failed', error = 'Interrupted by a server restart' WHERE status = 'running' AND createdAt < $1`)
    .run(new Date(Date.now() - 6 * 60 * 60 * 1000).toISOString());

  if (!(BACKUP_INTERVAL_HOURS > 0) || dbBackupRunning) return;
  const last = await prepare(`SELECT createdAt FROM system_backups WHERE scope = 'database' AND status = 'completed' ORDER BY createdAt DESC LIMIT 1`).get() as any;
  const due = !last || Date.now() - new Date(last.createdAt).getTime() >= BACKUP_INTERVAL_HOURS * 3600 * 1000;
  if (due) await (await startDatabaseBackup(null, 'scheduled')).done;
}

export function startBackupScheduler(): void {
  const tick = () => runScheduledWork().catch(err => console.error('[backups] scheduler error:', err?.message || err));
  setTimeout(tick, 60 * 1000).unref();
  setInterval(tick, 30 * 60 * 1000).unref();
  console.log(`[backups] scheduled database backups ${BACKUP_INTERVAL_HOURS > 0 ? `every ${BACKUP_INTERVAL_HOURS}h, keeping ${BACKUP_RETENTION}` : 'disabled'}`);
}
