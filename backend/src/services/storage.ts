/**
 * Storage abstraction for user file content.
 *
 * Every stored object is identified by a *storage ref* (the value kept in
 * `files.path`, `file_versions.storagePath` and `files.thumbnail_path`):
 *   - `s3://<bucket>/<key>`  -> object in S3-compatible storage (e.g. Contabo Object Storage)
 *   - anything else          -> absolute path on the local disk (legacy / STORAGE_DRIVER=local)
 *
 * Reads dispatch on the ref, so local and S3 files can coexist while existing
 * files are migrated. New writes go to the driver selected by STORAGE_DRIVER.
 */
import fs from 'fs';
import path from 'path';
import { Readable } from 'stream';
import { pipeline } from 'stream/promises';
import { v4 as uuidv4 } from 'uuid';
import type { Request, Response } from 'express';
import {
  S3Client, GetObjectCommand, HeadObjectCommand, DeleteObjectCommand, CopyObjectCommand,
  HeadBucketCommand,
} from '@aws-sdk/client-s3';
import { Upload } from '@aws-sdk/lib-storage';

export const UPLOAD_DIR = path.resolve(process.env.UPLOAD_DIR || path.join(process.cwd(), 'uploads'));
export const TEMP_DIR = path.join(UPLOAD_DIR, 'temp');
/** Write-back staging area: uploads wait here until the offloader pushes them to S3. */
export const STAGING_DIR = path.join(UPLOAD_DIR, 'staging');

export type StorageDriver = 'local' | 's3';
export const STORAGE_DRIVER: StorageDriver = process.env.STORAGE_DRIVER === 's3' ? 's3' : 'local';
/**
 * With S3, uploads are acknowledged as soon as they are on local disk (staging)
 * and pushed to the bucket in the background (services/offloader.ts).
 * Set S3_ASYNC_UPLOADS=false to upload synchronously before responding.
 */
export const S3_ASYNC_UPLOADS = STORAGE_DRIVER === 's3' && process.env.S3_ASYNC_UPLOADS !== 'false';

type StagedListener = (localPath: string) => void;
let stagedListener: StagedListener | null = null;
/** The offloader registers here to be told about freshly staged files. */
export function onFileStaged(listener: StagedListener | null): void { stagedListener = listener; }

export const isStagedRef = (ref: string | null | undefined): boolean =>
  !!ref && !ref.startsWith(S3_PREFIX) && path.resolve(ref).startsWith(STAGING_DIR + path.sep);

const S3_PREFIX = 's3://';

interface S3Config {
  endpoint: string;
  region: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
  forcePathStyle: boolean;
  keyPrefix: string;
}

function readS3Config(): S3Config | null {
  const cfg = {
    endpoint: process.env.S3_ENDPOINT || '',
    region: process.env.S3_REGION || 'default',
    bucket: process.env.S3_BUCKET || '',
    accessKeyId: process.env.S3_ACCESS_KEY_ID || '',
    secretAccessKey: process.env.S3_SECRET_ACCESS_KEY || '',
    forcePathStyle: process.env.S3_FORCE_PATH_STYLE !== 'false',
    keyPrefix: (process.env.S3_KEY_PREFIX || '').replace(/^\/+/, ''),
  };
  if (!cfg.endpoint || !cfg.bucket || !cfg.accessKeyId || !cfg.secretAccessKey) return null;
  if (cfg.keyPrefix && !cfg.keyPrefix.endsWith('/')) cfg.keyPrefix += '/';
  return cfg;
}

const s3Config = readS3Config();
let s3Client: S3Client | null = null;

function s3(): S3Client {
  if (!s3Config) throw new Error('S3 storage is not configured (S3_ENDPOINT, S3_BUCKET, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY)');
  if (!s3Client) {
    s3Client = new S3Client({
      endpoint: s3Config.endpoint,
      region: s3Config.region,
      forcePathStyle: s3Config.forcePathStyle,
      credentials: { accessKeyId: s3Config.accessKeyId, secretAccessKey: s3Config.secretAccessKey },
      maxAttempts: 4,
      // S3-compatible providers (Contabo, MinIO, ...) do not all support the
      // newer default CRC32 integrity headers; only send them when required.
      requestChecksumCalculation: 'WHEN_REQUIRED',
      responseChecksumValidation: 'WHEN_REQUIRED',
    });
  }
  return s3Client;
}

/** Test hook: inject a client (e.g. pointed at a local MinIO). */
export function __setS3ClientForTests(client: S3Client | null): void { s3Client = client; }

if (STORAGE_DRIVER === 's3' && !s3Config) {
  const msg = 'FATAL: STORAGE_DRIVER=s3 but S3_ENDPOINT / S3_BUCKET / S3_ACCESS_KEY_ID / S3_SECRET_ACCESS_KEY are not all set.';
  if (process.env.NODE_ENV === 'production' && !process.env.VITEST) { console.error(msg); process.exit(1); }
  else console.warn(msg);
}

// ---------------------------------------------------------------------------
// Refs
// ---------------------------------------------------------------------------

export const isS3Ref = (ref: string | null | undefined): boolean => !!ref && ref.startsWith(S3_PREFIX);

export function parseS3Ref(ref: string): { bucket: string; key: string } {
  const rest = ref.slice(S3_PREFIX.length);
  const slash = rest.indexOf('/');
  if (slash <= 0) throw new Error(`Invalid S3 ref: ${ref}`);
  return { bucket: rest.slice(0, slash), key: rest.slice(slash + 1) };
}

export const s3Ref = (key: string, bucket = s3Config?.bucket || ''): string => `${S3_PREFIX}${bucket}/${key}`;

/** Key of an S3 ref relative to the configured key prefix (inverse of s3RefForRelativeKey). */
export function s3RelativeKey(ref: string): string {
  const { key } = parseS3Ref(ref);
  const prefix = s3Config?.keyPrefix || '';
  return prefix && key.startsWith(prefix) ? key.slice(prefix.length) : key;
}

/** S3 ref for a key relative to the configured key prefix (used by the migration). */
export function s3RefForRelativeKey(relKey: string): string {
  if (!s3Config) throw new Error('S3 storage is not configured');
  return s3Ref(`${s3Config.keyPrefix}${relKey.replace(/^\/+/, '')}`);
}

function safeSegment(s: string): string {
  // No path separators, and no leading dots (".." / hidden files).
  return s.replace(/[^A-Za-z0-9._-]/g, '_').replace(/^\.+/, '_').slice(0, 200) || 'x';
}

/**
 * Where to store a new object for `userId`, under the active driver.
 * `kind` separates live files from version snapshots and generated posters.
 */
export function newObjectRef(userId: string, ext = '', kind: 'files' | 'versions' | 'thumbnails' = 'files', name?: string): string {
  const cleanExt = ext ? `.${ext.replace(/^\./, '').replace(/[^A-Za-z0-9]/g, '').slice(0, 16)}` : '';
  const fileName = name ? safeSegment(name) : `${uuidv4()}${cleanExt === '.' ? '' : cleanExt.toLowerCase()}`;
  const owner = safeSegment(userId || 'anonymous');
  if (STORAGE_DRIVER === 's3') {
    const sub = kind === 'files' ? '' : `${kind}/`;
    return s3Ref(`${s3Config?.keyPrefix || ''}${owner}/${sub}${fileName}`);
  }
  const dir = kind === 'files' ? path.join(UPLOAD_DIR, owner) : path.join(UPLOAD_DIR, owner, kind);
  return path.join(dir, fileName).replace(/\\/g, '/');
}

// ---------------------------------------------------------------------------
// Basic operations
// ---------------------------------------------------------------------------

export interface ObjectStat { size: number; lastModified?: Date; etag?: string; contentType?: string }

function isNotFound(err: any): boolean {
  return err?.name === 'NotFound' || err?.name === 'NoSuchKey' || err?.$metadata?.httpStatusCode === 404;
}

export async function stat(ref: string | null | undefined): Promise<ObjectStat | null> {
  if (!ref) return null;
  if (isS3Ref(ref)) {
    const { bucket, key } = parseS3Ref(ref);
    try {
      const h = await s3().send(new HeadObjectCommand({ Bucket: bucket, Key: key }));
      return { size: Number(h.ContentLength || 0), lastModified: h.LastModified, etag: h.ETag, contentType: h.ContentType };
    } catch (err) {
      if (isNotFound(err)) return null;
      throw err;
    }
  }
  try {
    const s = await fs.promises.stat(ref);
    if (!s.isFile()) return null;
    return { size: s.size, lastModified: s.mtime, etag: `"${s.size.toString(16)}-${s.mtimeMs.toString(16)}"` };
  } catch { return null; }
}

export async function exists(ref: string | null | undefined): Promise<boolean> {
  return (await stat(ref)) !== null;
}

type PutSource = string | Buffer | Readable; // string = local file path

/** Write `source` to `ref`. A string source is a local file path (it is NOT deleted). */
export async function put(ref: string, source: PutSource, contentType?: string): Promise<void> {
  if (isS3Ref(ref)) {
    const { bucket, key } = parseS3Ref(ref);
    const body = typeof source === 'string' ? fs.createReadStream(source) : source;
    const upload = new Upload({
      client: s3(),
      params: { Bucket: bucket, Key: key, Body: body, ContentType: contentType || 'application/octet-stream' },
      queueSize: 4,
      partSize: 16 * 1024 * 1024,
      leavePartsOnError: false,
    });
    await upload.done();
    return;
  }
  await fs.promises.mkdir(path.dirname(ref), { recursive: true });
  if (typeof source === 'string') {
    if (path.resolve(source) !== path.resolve(ref)) await fs.promises.copyFile(source, ref);
  } else if (Buffer.isBuffer(source)) {
    await fs.promises.writeFile(ref, source);
  } else {
    await pipeline(source, fs.createWriteStream(ref));
  }
}

/**
 * Move a freshly uploaded temp file into storage under a new ref for `userId`.
 * Returns the ref. The temp file is always removed (or renamed) afterwards.
 */
export async function storeUploadedFile(tempPath: string, userId: string, ext: string, contentType?: string): Promise<string> {
  if (S3_ASYNC_UPLOADS) {
    // Same object name it will get in the bucket, so /uploads/<user>/<name> stays stable.
    const name = path.basename(newObjectRef(userId, ext));
    const staged = path.join(STAGING_DIR, safeSegment(userId || 'anonymous'), name);
    try {
      await fs.promises.mkdir(path.dirname(staged), { recursive: true });
      await fs.promises.rename(tempPath, staged).catch(async () => {
        await fs.promises.copyFile(tempPath, staged);
        await fs.promises.unlink(tempPath).catch(() => {});
      });
    } catch (err) {
      await fs.promises.unlink(tempPath).catch(() => {});
      throw err;
    }
    stagedListener?.(staged);
    return staged;
  }
  const ref = newObjectRef(userId, ext);
  try {
    if (isS3Ref(ref)) {
      await put(ref, tempPath, contentType);
      await fs.promises.unlink(tempPath).catch(() => {});
    } else {
      await fs.promises.mkdir(path.dirname(ref), { recursive: true });
      await fs.promises.rename(tempPath, ref).catch(async () => {
        await fs.promises.copyFile(tempPath, ref);
        await fs.promises.unlink(tempPath).catch(() => {});
      });
    }
    return ref;
  } catch (err) {
    await fs.promises.unlink(tempPath).catch(() => {});
    throw err;
  }
}

/** Delete an object; missing objects are ignored. */
export async function remove(ref: string | null | undefined): Promise<void> {
  if (!ref) return;
  if (isS3Ref(ref)) {
    const { bucket, key } = parseS3Ref(ref);
    try { await s3().send(new DeleteObjectCommand({ Bucket: bucket, Key: key })); }
    catch (err) { if (!isNotFound(err)) throw err; }
    return;
  }
  await fs.promises.unlink(ref).catch((err: any) => { if (err?.code !== 'ENOENT') throw err; });
}

/** Best-effort delete that never throws (for cleanup paths). */
export function removeQuietly(ref: string | null | undefined): Promise<void> {
  return remove(ref).catch((err) => { console.warn(`[storage] failed to delete ${ref}:`, err?.message || err); });
}

export async function copy(srcRef: string, dstRef: string): Promise<void> {
  if (isS3Ref(srcRef) && isS3Ref(dstRef)) {
    const src = parseS3Ref(srcRef);
    const dst = parseS3Ref(dstRef);
    const copySource = `${src.bucket}/${src.key.split('/').map(encodeURIComponent).join('/')}`;
    await s3().send(new CopyObjectCommand({ Bucket: dst.bucket, Key: dst.key, CopySource: copySource }));
    return;
  }
  if (!isS3Ref(srcRef)) { await put(dstRef, srcRef); return; }
  await put(dstRef, await openReadStream(srcRef));
}

export async function openReadStream(ref: string, range?: { start: number; end: number }): Promise<Readable> {
  if (isS3Ref(ref)) {
    const { bucket, key } = parseS3Ref(ref);
    const out = await s3().send(new GetObjectCommand({
      Bucket: bucket, Key: key, Range: range ? `bytes=${range.start}-${range.end}` : undefined,
    }));
    return out.Body as Readable;
  }
  return fs.createReadStream(ref, range ? { start: range.start, end: range.end } : undefined);
}

export async function readBuffer(ref: string, maxBytes = 512 * 1024 * 1024): Promise<Buffer> {
  const st = await stat(ref);
  if (!st) throw Object.assign(new Error('Object not found'), { status: 404 });
  if (st.size > maxBytes) throw Object.assign(new Error('Object too large to load into memory'), { status: 413 });
  if (!isS3Ref(ref)) return fs.promises.readFile(ref);
  const chunks: Buffer[] = [];
  for await (const chunk of await openReadStream(ref)) chunks.push(Buffer.from(chunk));
  return Buffer.concat(chunks);
}

export async function readText(ref: string, maxBytes = 50 * 1024 * 1024): Promise<string> {
  return (await readBuffer(ref, maxBytes)).toString('utf-8');
}

/**
 * Run `fn` with a local filesystem path for `ref` (needed by ffmpeg, pdf-parse,
 * adm-zip, sharp...). S3 objects are downloaded to a temp file that is removed
 * afterwards; local refs are used in place.
 */
export async function withLocalFile<T>(ref: string, fn: (localPath: string) => Promise<T>): Promise<T> {
  if (!isS3Ref(ref)) return fn(ref);
  await fs.promises.mkdir(TEMP_DIR, { recursive: true });
  const ext = path.extname(parseS3Ref(ref).key).slice(0, 16);
  const tmp = path.join(TEMP_DIR, `s3-${uuidv4()}${ext}`);
  try {
    await pipeline(await openReadStream(ref), fs.createWriteStream(tmp));
    return await fn(tmp);
  } finally {
    await fs.promises.unlink(tmp).catch(() => {});
  }
}

// ---------------------------------------------------------------------------
// HTTP delivery (Range-aware, so video seeking works from S3 as well)
// ---------------------------------------------------------------------------

export function contentDisposition(type: 'inline' | 'attachment', filename: string): string {
  const encoded = encodeURIComponent(filename);
  return `${type}; filename="${encoded}"; filename*=UTF-8''${encoded}`;
}

function parseRange(header: string | undefined, size: number): { start: number; end: number } | 'invalid' | null {
  if (!header) return null;
  const m = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (!m || (m[1] === '' && m[2] === '')) return null; // unsupported (e.g. multi-range): send whole body
  let start: number; let end: number;
  if (m[1] === '') { // suffix: last N bytes
    const n = parseInt(m[2], 10);
    if (n === 0) return 'invalid';
    start = Math.max(0, size - n); end = size - 1;
  } else {
    start = parseInt(m[1], 10);
    end = m[2] === '' ? size - 1 : Math.min(parseInt(m[2], 10), size - 1);
  }
  if (start >= size || start > end) return 'invalid';
  return { start, end };
}

/** True for a full download or the first chunk of a ranged one (count it once). */
export function isInitialRequest(req: Request): boolean {
  const r = req.headers.range;
  return req.method !== 'HEAD' && (!r || /^bytes=0-/.test(String(r)));
}

export const USER_CONTENT_CSP = "default-src 'none'; img-src 'self' data: blob:; media-src 'self' blob:; style-src 'unsafe-inline'; sandbox";

export interface SendOptions {
  filename?: string;
  contentType?: string;
  disposition?: 'inline' | 'attachment';
  cacheControl?: string;
}

/** Stream `ref` to the client with Range/HEAD/ETag support. Returns false if the object is missing. */
export async function sendObject(req: Request, res: Response, ref: string, opts: SendOptions = {}): Promise<boolean> {
  const st = await stat(ref);
  if (!st) return false;

  const etag = st.etag;
  if (etag && req.headers['if-none-match'] === etag) { res.status(304).end(); return true; }

  const contentType = opts.contentType || st.contentType || 'application/octet-stream';
  res.setHeader('Accept-Ranges', 'bytes');
  res.setHeader('Content-Type', contentType);
  // User-uploaded content must never execute as the app origin (HTML/SVG/XML
  // with scripts): sandbox it into an opaque origin with no script execution.
  // PDFs are exempt because browsers refuse to run their PDF viewer sandboxed.
  if (!/^application\/pdf\b/i.test(contentType)) res.setHeader('Content-Security-Policy', USER_CONTENT_CSP);
  res.setHeader('Cache-Control', opts.cacheControl || 'private, max-age=3600');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (etag) res.setHeader('ETag', etag);
  if (st.lastModified) res.setHeader('Last-Modified', st.lastModified.toUTCString());
  if (opts.filename) res.setHeader('Content-Disposition', contentDisposition(opts.disposition || 'attachment', opts.filename));

  const range = parseRange(req.headers.range, st.size);
  if (range === 'invalid') {
    res.setHeader('Content-Range', `bytes */${st.size}`);
    res.status(416).end();
    return true;
  }
  if (range) {
    res.status(206);
    res.setHeader('Content-Range', `bytes ${range.start}-${range.end}/${st.size}`);
    res.setHeader('Content-Length', String(range.end - range.start + 1));
  } else {
    res.status(200);
    res.setHeader('Content-Length', String(st.size));
  }
  if (req.method === 'HEAD') { res.end(); return true; }

  const stream = await openReadStream(ref, range || undefined);
  res.on('close', () => { if (!res.writableEnded) stream.destroy(); });
  try {
    await pipeline(stream, res);
  } catch (err: any) {
    if (err?.code !== 'ERR_STREAM_PREMATURE_CLOSE') console.warn('[storage] stream error:', err?.message || err);
  }
  return true;
}

/**
 * Append an object to an archiver/zip stream and wait until it has been
 * consumed, so large folders do not open hundreds of S3 connections at once.
 * Returns false (and adds nothing) when the object does not exist.
 */
export async function appendObjectToArchive(
  archive: { append: (src: Readable, data: { name: string }) => unknown; on: (ev: string, fn: (...a: any[]) => void) => unknown; off: (ev: string, fn: (...a: any[]) => void) => unknown },
  ref: string,
  name: string,
): Promise<boolean> {
  if (!ref || !(await exists(ref))) return false;
  const stream = await openReadStream(ref);
  await new Promise<void>((resolve, reject) => {
    const cleanup = () => { archive.off('entry', onEntry); archive.off('error', onError); };
    const onEntry = () => { cleanup(); resolve(); };
    const onError = (e: any) => { cleanup(); reject(e); };
    archive.on('entry', onEntry);
    archive.on('error', onError);
    archive.append(stream, { name });
  });
  return true;
}

// ---------------------------------------------------------------------------
// Diagnostics
// ---------------------------------------------------------------------------

export function describeStorage(): { driver: StorageDriver; endpoint?: string; bucket?: string; keyPrefix?: string } {
  return STORAGE_DRIVER === 's3'
    ? { driver: 's3', endpoint: s3Config?.endpoint, bucket: s3Config?.bucket, keyPrefix: s3Config?.keyPrefix }
    : { driver: 'local' };
}

/** Verify the bucket is reachable with the configured credentials. */
export async function checkStorage(): Promise<{ ok: boolean; error?: string }> {
  if (STORAGE_DRIVER !== 's3') return { ok: true };
  try {
    await s3().send(new HeadBucketCommand({ Bucket: s3Config!.bucket }));
    return { ok: true };
  } catch (err: any) {
    return { ok: false, error: `${err?.name || 'Error'}: ${err?.message || err} (HTTP ${err?.$metadata?.httpStatusCode ?? '?'})` };
  }
}
