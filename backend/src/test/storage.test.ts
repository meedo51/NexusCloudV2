/**
 * Storage service tests.
 *  - Local driver: always run.
 *  - S3 driver: run only when S3_TEST_ENDPOINT (+ S3_TEST_BUCKET, S3_TEST_ACCESS_KEY_ID,
 *    S3_TEST_SECRET_ACCESS_KEY) point at a disposable S3-compatible server (e.g. MinIO).
 */
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import express from 'express';
import request from 'supertest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import archiver from 'archiver';
import AdmZip from 'adm-zip';

type StorageModule = typeof import('../services/storage');

function rawBody(req: request.Test) {
  return req.buffer(true).parse((r, cb) => {
    const chunks: Buffer[] = [];
    r.on('data', (c: Buffer) => chunks.push(c));
    r.on('end', () => cb(null, Buffer.concat(chunks)));
  });
}

function appFor(storage: StorageModule, ref: string) {
  const app = express();
  app.all('/obj', async (req, res) => {
    const ok = await storage.sendObject(req, res, ref, { contentType: 'application/octet-stream', filename: 'f.bin', disposition: 'inline' });
    if (!ok) res.status(404).end();
  });
  return app;
}

async function exerciseDriver(storage: StorageModule, makeRef: () => string) {
  const payload = Buffer.from(Array.from({ length: 1000 }, (_, i) => i % 256));
  const ref = makeRef();
  await storage.put(ref, payload, 'application/octet-stream');
  expect((await storage.stat(ref))?.size).toBe(1000);
  expect(Buffer.compare(await storage.readBuffer(ref), payload)).toBe(0);

  const app = appFor(storage, ref);
  const full = await rawBody(request(app).get('/obj'));
  expect(full.status).toBe(200);
  expect(full.headers['accept-ranges']).toBe('bytes');
  expect(Buffer.compare(full.body, payload)).toBe(0);

  const part = await rawBody(request(app).get('/obj').set('Range', 'bytes=10-19'));
  expect(part.status).toBe(206);
  expect(part.headers['content-range']).toBe('bytes 10-19/1000');
  expect(Buffer.compare(part.body, payload.subarray(10, 20))).toBe(0);

  const suffix = await rawBody(request(app).get('/obj').set('Range', 'bytes=-5'));
  expect(suffix.status).toBe(206);
  expect(Buffer.compare(suffix.body, payload.subarray(995))).toBe(0);

  expect((await request(app).get('/obj').set('Range', 'bytes=5000-')).status).toBe(416);
  const head = await request(app).head('/obj');
  expect(head.status).toBe(200);
  expect(head.headers['content-length']).toBe('1000');

  const copyRef = makeRef();
  await storage.copy(ref, copyRef);
  expect(await storage.readText(copyRef)).toBe(payload.toString('utf-8'));

  // Local path available for tools like ffmpeg / adm-zip
  const seen = await storage.withLocalFile(ref, async (p) => fs.readFileSync(p).length);
  expect(seen).toBe(1000);

  // Streaming into an archive
  const zipPath = path.join(os.tmpdir(), `st-${Date.now()}.zip`);
  const out = fs.createWriteStream(zipPath);
  const archive = archiver('zip');
  archive.pipe(out);
  expect(await storage.appendObjectToArchive(archive, ref, 'dir/a.bin')).toBe(true);
  expect(await storage.appendObjectToArchive(archive, makeRef(), 'missing.bin')).toBe(false);
  await archive.finalize();
  await new Promise<void>(r => out.on('close', () => r()));
  const entries = new AdmZip(zipPath).getEntries().map(e => e.entryName);
  expect(entries).toEqual(['dir/a.bin']);
  fs.unlinkSync(zipPath);

  await storage.remove(ref);
  await storage.remove(copyRef);
  await storage.remove(ref); // deleting twice is fine
  expect(await storage.exists(ref)).toBe(false);
  expect((await request(app).get('/obj')).status).toBe(404);
}

describe('storage: local driver', () => {
  it('stores, streams with Range, copies, archives and deletes', async () => {
    const storage = await import('../services/storage');
    expect(storage.STORAGE_DRIVER).toBe('local');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nc-storage-'));
    let n = 0;
    await exerciseDriver(storage, () => path.join(dir, `obj-${n++}.bin`));
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('new refs never use user-supplied names unsafely', async () => {
    const storage = await import('../services/storage');
    for (const owner of ['..', '../../etc', '.hidden', 'a/b']) {
      const ref = storage.newObjectRef(owner, '../../passwd');
      const resolved = path.resolve(ref);
      expect(resolved.startsWith(storage.UPLOAD_DIR + path.sep)).toBe(true);
      expect(path.relative(storage.UPLOAD_DIR, resolved).split(path.sep)).toHaveLength(2);
    }
    expect(storage.newObjectRef('u', '.txt', 'files', '../evil')).not.toMatch(/\/\.\.(\/|$)/);
  });

  it('serves user content sandboxed (no script execution), except PDFs', async () => {
    const storage = await import('../services/storage');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nc-csp-'));
    const html = path.join(dir, 'x.html'); fs.writeFileSync(html, '<script>alert(1)</script>');
    const pdf = path.join(dir, 'x.pdf'); fs.writeFileSync(pdf, '%PDF-1.4');
    const app = express();
    app.get('/h', (req, res) => { storage.sendObject(req, res, html, { contentType: 'text/html', disposition: 'inline', filename: 'x.html' }); });
    app.get('/p', (req, res) => { storage.sendObject(req, res, pdf, { contentType: 'application/pdf' }); });
    const h = await request(app).get('/h');
    expect(h.headers['content-security-policy']).toContain('sandbox');
    expect(h.headers['content-security-policy']).toContain("default-src 'none'");
    expect(h.headers['x-content-type-options']).toBe('nosniff');
    const p = await request(app).get('/p');
    expect(p.headers['content-security-policy'] || '').not.toContain('sandbox');
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('recognises S3 refs', async () => {
    const storage = await import('../services/storage');
    expect(storage.isS3Ref('s3://bucket/a/b.txt')).toBe(true);
    expect(storage.parseS3Ref('s3://bucket/a/b.txt')).toEqual({ bucket: 'bucket', key: 'a/b.txt' });
    expect(storage.isS3Ref('/app/uploads/x')).toBe(false);
  });
});

const S3_ENDPOINT = process.env.S3_TEST_ENDPOINT;

describe.skipIf(!S3_ENDPOINT)('storage: S3 driver (integration)', () => {
  let storage: StorageModule;
  const saved: Record<string, string | undefined> = {};
  const vars = {
    STORAGE_DRIVER: 's3',
    S3_ENDPOINT: S3_ENDPOINT,
    S3_BUCKET: process.env.S3_TEST_BUCKET || 'nexuscloud-test',
    S3_ACCESS_KEY_ID: process.env.S3_TEST_ACCESS_KEY_ID,
    S3_SECRET_ACCESS_KEY: process.env.S3_TEST_SECRET_ACCESS_KEY,
    S3_REGION: process.env.S3_TEST_REGION || 'us-east-1',
    S3_KEY_PREFIX: `test-${Date.now()}/`,
    // Synchronous mode here; background (staged) uploads are covered by the end-to-end rehearsal.
    S3_ASYNC_UPLOADS: 'false',
  } as Record<string, string | undefined>;

  beforeAll(async () => {
    for (const [k, v] of Object.entries(vars)) { saved[k] = process.env[k]; process.env[k] = v; }
    vi.resetModules();
    storage = await import('../services/storage');
  });
  afterAll(() => {
    for (const [k, v] of Object.entries(saved)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
    vi.resetModules();
  });

  it('reaches the bucket', async () => {
    expect(storage.STORAGE_DRIVER).toBe('s3');
    expect(await storage.checkStorage()).toEqual({ ok: true });
  });

  it('stores, streams with Range, copies, archives and deletes', async () => {
    await exerciseDriver(storage, () => storage.newObjectRef('user-1', '.bin'));
  });

  it('moves an uploaded temp file into the bucket and removes the temp file', async () => {
    const tmp = path.join(os.tmpdir(), `up-${Date.now()}.txt`);
    fs.writeFileSync(tmp, 'hello object storage');
    const ref = await storage.storeUploadedFile(tmp, 'user-2', '.txt', 'text/plain');
    expect(storage.isS3Ref(ref)).toBe(true);
    expect(fs.existsSync(tmp)).toBe(false);
    expect(await storage.readText(ref)).toBe('hello object storage');
    await storage.remove(ref);
  });

  it('handles multipart uploads (> part size)', async () => {
    const big = Buffer.alloc(20 * 1024 * 1024, 7);
    const ref = storage.newObjectRef('user-3', '.bin');
    await storage.put(ref, big);
    expect((await storage.stat(ref))?.size).toBe(big.length);
    await storage.remove(ref);
  }, 60000);
});
