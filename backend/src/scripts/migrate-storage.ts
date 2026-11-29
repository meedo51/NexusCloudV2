/**
 * Migrate existing local uploads into Object Storage (S3 / Contabo).
 *
 *   docker exec nexuscloud-backend node dist/scripts/migrate-storage.js --dry-run --relink-missing
 *   docker exec nexuscloud-backend node dist/scripts/migrate-storage.js
 *   docker exec nexuscloud-backend node dist/scripts/migrate-storage.js --delete-local   (after verifying)
 *
 * Covers files.path, files.thumbnail_path and file_versions.storagePath.
 * Safe to re-run: objects use deterministic keys (<prefix><userId>/<name>,
 * mirroring the local layout), each upload is verified by size before the
 * database row is switched, and rows are only updated if they still point at
 * the old path. Local files are kept unless --delete-local is given, and even
 * then only once nothing in the database references them any more.
 */
import fs from 'fs';
import path from 'path';
import { prepare, pool } from '../database';
import * as storage from '../services/storage';

interface Options { dryRun: boolean; deleteLocal: boolean; relinkMissing: boolean; concurrency: number; limit: number }

function parseArgs(argv: string[]): Options {
  const opts: Options = { dryRun: false, deleteLocal: false, relinkMissing: false, concurrency: 4, limit: Infinity };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--dry-run') opts.dryRun = true;
    else if (a === '--delete-local') opts.deleteLocal = true;
    else if (a === '--relink-missing') opts.relinkMissing = true;
    else if (a === '--concurrency') opts.concurrency = Math.max(1, Math.min(16, parseInt(argv[++i], 10) || 4));
    else if (a === '--limit') opts.limit = Math.max(1, parseInt(argv[++i], 10) || Infinity);
    else if (a === '--help' || a === '-h') {
      console.log('Usage: migrate-storage [--dry-run] [--relink-missing] [--delete-local] [--concurrency N] [--limit N]');
      process.exit(0);
    } else { console.error(`Unknown option: ${a}`); process.exit(2); }
  }
  return opts;
}

interface Ref { table: 'files' | 'file_versions'; column: 'path' | 'thumbnail_path' | 'storagePath'; id: string; localPath: string; mimeType?: string }

/** Deterministic object key for a local path: its location relative to UPLOAD_DIR. */
function relativeKeyFor(localPath: string): string {
  const abs = path.resolve(localPath);
  // Staged uploads (write-back area) map to the same key they get from the offloader.
  const staged = path.relative(storage.STAGING_DIR, abs);
  if (!staged.startsWith('..') && !path.isAbsolute(staged)) return staged.split(path.sep).join('/');
  const rel = path.relative(storage.UPLOAD_DIR, abs);
  if (!rel.startsWith('..') && !path.isAbsolute(rel)) return rel.split(path.sep).join('/');
  // Outside UPLOAD_DIR (very old rows): keep them grouped and collision-free.
  return `legacy/${abs.replace(/^\/+/, '').replace(/[^A-Za-z0-9._/-]/g, '_')}`;
}

function humanBytes(n: number): string {
  const u = ['B', 'KB', 'MB', 'GB', 'TB'];
  let i = 0; let v = n;
  while (v >= 1024 && i < u.length - 1) { v /= 1024; i++; }
  return `${v.toFixed(i ? 1 : 0)} ${u[i]}`;
}

async function collectRefs(): Promise<Ref[]> {
  const refs: Ref[] = [];
  const files = await prepare(`SELECT id, path, thumbnail_path, mimeType FROM files WHERE isFolder = FALSE`).all() as any[];
  for (const f of files) {
    if (f.path && !storage.isS3Ref(f.path)) refs.push({ table: 'files', column: 'path', id: f.id, localPath: f.path, mimeType: f.mimeType });
    if (f.thumbnailPath && !storage.isS3Ref(f.thumbnailPath)) refs.push({ table: 'files', column: 'thumbnail_path', id: f.id, localPath: f.thumbnailPath, mimeType: 'image/jpeg' });
  }
  const versions = await prepare(`SELECT v.id, v.storagePath, f.mimeType FROM file_versions v LEFT JOIN files f ON f.id = v.fileId`).all() as any[];
  for (const v of versions) {
    if (v.storagePath && !storage.isS3Ref(v.storagePath)) refs.push({ table: 'file_versions', column: 'storagePath', id: v.id, localPath: v.storagePath, mimeType: v.mimeType });
  }
  return refs;
}

/**
 * Repair rows whose file was renamed on disk by the old rename handler while
 * the database update failed (missing `files.version` column): the row points
 * at "<uuid>.ext" but the bytes live in the same folder under the new name.
 * A row is relinked only when exactly one unreferenced file in that folder has
 * the same size and extension.
 */
async function relinkMissing(dryRun: boolean): Promise<void> {
  const rows = await prepare(`SELECT id, path, size, originalName FROM files WHERE isFolder = FALSE AND path NOT LIKE 's3://%' AND path <> ''`).all() as any[];
  const allPaths = await prepare(`SELECT path, thumbnail_path FROM files WHERE isFolder = FALSE`).all() as any[];
  const versionPaths = await prepare(`SELECT storagePath FROM file_versions`).all() as any[];
  const referencedKeys = new Set<string>();
  const addRef = (ref?: string | null) => {
    if (!ref) return;
    referencedKeys.add(storage.isS3Ref(ref) ? storage.s3RelativeKey(ref) : relativeKeyFor(ref));
  };
  for (const r of allPaths) { addRef(r.path); addRef(r.thumbnailPath); }
  for (const v of versionPaths) addRef(v.storagePath);

  let relinked = 0;
  for (const row of rows) {
    if (fs.existsSync(row.path)) continue;
    const dir = path.dirname(row.path);
    const ext = path.extname(row.path).toLowerCase();
    const candidates: string[] = [];
    for (const name of await fs.promises.readdir(dir).catch(() => [] as string[])) {
      const full = path.join(dir, name);
      if (path.extname(name).toLowerCase() !== ext || referencedKeys.has(relativeKeyFor(full))) continue;
      const st = await fs.promises.stat(full).catch(() => null);
      if (st?.isFile() && st.size === Number(row.size)) candidates.push(full);
    }
    if (candidates.length !== 1) {
      console.log(`  relink: ${row.path} -> ${candidates.length ? `ambiguous (${candidates.length} candidates)` : 'no candidate'}, left unchanged`);
      continue;
    }
    const found = candidates[0];
    console.log(`  relink${dryRun ? ' (dry run)' : ''}: "${row.originalName}" ${row.path} -> ${found}`);
    if (!dryRun) {
      await prepare('UPDATE files SET path = $1, name = $2, originalName = $3 WHERE id = $4 AND path = $5')
        .run(found, path.basename(found), path.basename(found), row.id, row.path);
      referencedKeys.add(relativeKeyFor(found));
      relinked++;
    }
  }
  console.log(`Relinked rows:           ${relinked}${dryRun ? ' (dry run)' : ''}\n`);
}

async function countReferences(localPath: string): Promise<number> {
  const a = await prepare('SELECT COUNT(*)::int AS c FROM files WHERE path = $1 OR thumbnail_path = $1').get(localPath) as any;
  const b = await prepare('SELECT COUNT(*)::int AS c FROM file_versions WHERE storagePath = $1').get(localPath) as any;
  return Number(a?.c || 0) + Number(b?.c || 0);
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const info = storage.describeStorage();
  if (info.driver !== 's3') {
    console.error('STORAGE_DRIVER must be "s3" (with S3_* settings) to migrate. Nothing done.');
    process.exit(2);
  }
  const check = await storage.checkStorage();
  if (!check.ok) { console.error(`Cannot reach bucket "${info.bucket}": ${check.error}`); process.exit(1); }
  console.log(`Target: bucket "${info.bucket}" at ${info.endpoint}${info.keyPrefix ? ` (prefix ${info.keyPrefix})` : ''}`);
  console.log(opts.dryRun ? 'DRY RUN: nothing will be uploaded or changed.\n' : '');

  if (opts.relinkMissing) await relinkMissing(opts.dryRun);

  const refs = await collectRefs();
  // Several rows can point at the same local file (legacy versions shared paths): upload each file once.
  const byPath = new Map<string, Ref[]>();
  for (const r of refs) {
    const list = byPath.get(r.localPath) || [];
    list.push(r);
    byPath.set(r.localPath, list);
  }
  const paths = [...byPath.keys()].slice(0, opts.limit);

  let uploaded = 0; let skippedExisting = 0; let missing = 0; let failed = 0; let rowsUpdated = 0; let deleted = 0; let bytes = 0;
  const missingList: string[] = [];
  const failures: string[] = [];
  let done = 0;

  const work = async (localPath: string) => {
    const rows = byPath.get(localPath)!;
    try {
      const st = await fs.promises.stat(localPath).catch(() => null);
      if (!st || !st.isFile()) { missing++; missingList.push(`${localPath} (${rows.map(r => `${r.table}.${r.column}=${r.id}`).join(', ')})`); return; }
      const target = storage.s3RefForRelativeKey(relativeKeyFor(localPath));

      if (opts.dryRun) { uploaded++; bytes += st.size; return; }

      const existing = await storage.stat(target);
      if (existing && existing.size === st.size) skippedExisting++;
      else {
        await storage.put(target, localPath, rows[0].mimeType || 'application/octet-stream');
        const verify = await storage.stat(target);
        if (!verify || verify.size !== st.size) throw new Error(`size mismatch after upload (local ${st.size}, remote ${verify?.size ?? 'missing'})`);
        uploaded++; bytes += st.size;
      }

      for (const r of rows) {
        const idCol = 'id';
        const res = await prepare(`UPDATE ${r.table} SET ${r.column} = $1 WHERE ${idCol} = $2 AND ${r.column} = $3`).run(target, r.id, localPath);
        rowsUpdated += res.rowCount || 0;
      }

      if (opts.deleteLocal && (await countReferences(localPath)) === 0) {
        await fs.promises.unlink(localPath);
        deleted++;
      }
    } catch (err: any) {
      failed++;
      failures.push(`${localPath}: ${err?.message || err}`);
    } finally {
      done++;
      if (done % 25 === 0 || done === paths.length) process.stdout.write(`  progress: ${done}/${paths.length}\r`);
    }
  };

  // Simple worker pool
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(opts.concurrency, paths.length || 1) }, async () => {
    while (next < paths.length) await work(paths[next++]);
  }));

  // Cleanup pass for --delete-local: files migrated by an EARLIER run are no
  // longer referenced by any row, so walk the upload directory and delete a
  // local file only if nothing references it AND an identical-size copy exists
  // at its deterministic key in the bucket. Everything else is kept.
  let keptNotInBucket = 0;
  if (opts.deleteLocal && !opts.dryRun) {
    const skipTop = new Set(['temp', 'staging']); // staging is handled by the offloader
    const walk = async (dir: string, depth: number): Promise<string[]> => {
      if (depth > 6) return [];
      const out: string[] = [];
      for (const ent of await fs.promises.readdir(dir, { withFileTypes: true }).catch(() => [])) {
        const full = path.join(dir, ent.name);
        if (ent.isDirectory()) {
          if (depth === 0 && skipTop.has(ent.name)) continue;
          out.push(...await walk(full, depth + 1));
        } else if (ent.isFile()) out.push(full);
      }
      return out;
    };
    for (const localPath of await walk(storage.UPLOAD_DIR, 0)) {
      try {
        if ((await countReferences(localPath)) > 0) continue;
        const st = await fs.promises.stat(localPath);
        const remote = await storage.stat(storage.s3RefForRelativeKey(relativeKeyFor(localPath)));
        if (remote && remote.size === st.size) { await fs.promises.unlink(localPath); deleted++; }
        else keptNotInBucket++;
      } catch (err: any) {
        failures.push(`${localPath}: ${err?.message || err}`); failed++;
      }
    }
  }

  console.log('\n');
  console.log(`Local objects found:     ${paths.length} (referenced by ${refs.length} database rows)`);
  if (opts.deleteLocal && !opts.dryRun) console.log(`Local files kept:        ${keptNotInBucket} (not in the bucket, e.g. thumbnail cache or orphans)`);
  console.log(`${opts.dryRun ? 'Would upload' : 'Uploaded'}:${' '.repeat(opts.dryRun ? 11 : 15)}${uploaded} (${humanBytes(bytes)})`);
  if (!opts.dryRun) {
    console.log(`Already in bucket:       ${skippedExisting}`);
    console.log(`Database rows switched:  ${rowsUpdated}`);
    console.log(`Local files deleted:     ${deleted}${opts.deleteLocal ? '' : ' (run again with --delete-local after verifying)'}`);
  }
  console.log(`Missing on disk:         ${missing}`);
  console.log(`Failed:                  ${failed}`);
  if (missingList.length) console.log(`\nMissing files (rows left unchanged):\n  ${missingList.slice(0, 50).join('\n  ')}${missingList.length > 50 ? `\n  ... and ${missingList.length - 50} more` : ''}`);
  if (failures.length) console.log(`\nFailures (safe to re-run):\n  ${failures.slice(0, 50).join('\n  ')}`);
  await pool.end().catch(() => {});
  process.exit(failed ? 1 : 0);
}

main().catch(async (err) => {
  console.error('Migration aborted:', err);
  await pool.end().catch(() => {});
  process.exit(1);
});
