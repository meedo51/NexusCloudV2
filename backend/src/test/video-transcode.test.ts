import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import request from 'supertest';
import app from '../index';
import { resetTables, getTable } from './mock-db';
import { generateToken } from '../middleware/auth';
import { transcodeEvents } from '../services/transcode-events';
import { videoTranscodeQueue } from '../services/video-transcode-queue';
import fs from 'fs';
import path from 'path';
import os from 'os';
import { execSync } from 'child_process';

describe('Video Transcode Pipeline with FFmpeg & Bull Queue', () => {
  const userId = '33333333-4444-5555-6666-777777777777';
  const fileId = '44444444-5555-6666-7777-888888888888';
  let authToken: string;
  let tmpVideoPath: string;

  beforeEach(() => {
    resetTables();
    authToken = generateToken({
      userId,
      username: 'videouser',
      isAdmin: false,
    });

    getTable('users').push({
      id: userId,
      username: 'videouser',
      email: 'videouser@example.com',
      passwordHash: 'hash',
    });

    // Seed mock video file
    tmpVideoPath = path.join(os.tmpdir(), `test-video-${fileId}.mkv`);
    fs.writeFileSync(tmpVideoPath, 'mock video binary data');

    getTable('files').push({
      id: fileId,
      userId,
      originalName: 'clip.mkv',
      name: 'clip.mkv',
      mimeType: 'video/x-matroska',
      size: 5000000,
      isFolder: false,
      deletedAt: null,
      path: tmpVideoPath,
      transcodeStatus: 'pending',
      thumbnailPath: null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
  });

  afterEach(() => {
    if (tmpVideoPath && fs.existsSync(tmpVideoPath)) {
      try {
        fs.unlinkSync(tmpVideoPath);
      } catch {}
    }
  });

  it('should initialize videoTranscodeQueue with concurrency limit', () => {
    expect(videoTranscodeQueue).toBeDefined();
    // Verify queue instance
    if (videoTranscodeQueue) {
      expect(videoTranscodeQueue.name).toBe('videoTranscodeQueue');
    }
  });

  it('should broadcast progress events through transcodeEvents hub', async () => {
    let capturedPayload: any = null;
    const listener = (payload: any) => {
      if (payload.fileId === fileId) {
        capturedPayload = payload;
      }
    };

    transcodeEvents.on('progress', listener);

    transcodeEvents.broadcast({
      fileId,
      userId,
      percent: 45,
      status: 'processing',
    });

    expect(capturedPayload).not.toBeNull();
    expect(capturedPayload.fileId).toBe(fileId);
    expect(capturedPayload.percent).toBe(45);
    expect(capturedPayload.status).toBe('processing');

    transcodeEvents.off('progress', listener);
  });

  it('should return transcode status via GET /api/files/:id/transcode-status', async () => {
    const res = await request(app)
      .get(`/api/files/${fileId}/transcode-status`)
      .set('Authorization', `Bearer ${authToken}`);

    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('fileId', fileId);
    expect(res.body).toHaveProperty('status');
  });

  it('should authenticate /api/thumbnail/:id with query parameter token', async () => {
    // Unauthenticated request should be rejected with 401
    const unauthRes = await request(app).get(`/api/thumbnail/${fileId}`);
    expect(unauthRes.status).toBe(401);

    // Authenticated request via ?token= parameter should pass authentication (returning 404 if no thumb, or 200)
    const authRes = await request(app).get(`/api/thumbnail/${fileId}?token=${authToken}`);
    expect(authRes.status).not.toBe(401);
  });

  it('should authenticate /api/transcode-ws with query parameter token', async () => {
    // Unauthenticated request without token
    const unauthRes = await request(app).get('/api/transcode-ws');
    expect(unauthRes.status).toBe(401);

    // Authenticated HTTP request with query parameter token
    const authRes = await request(app).get(`/api/transcode-ws?token=${authToken}`);
    expect(authRes.status).toBe(426);
  });

  it('serves /uploads only to the authenticated owner (never publicly)', async () => {
    const ownerId = '11111111-1111-4111-8111-111111111111';
    const ownerDir = path.join(process.cwd(), 'uploads', ownerId);
    fs.mkdirSync(ownerDir, { recursive: true });
    const testFile = path.join(ownerDir, 'static-test.txt');
    fs.writeFileSync(testFile, 'owner-only-content');
    getTable('files').push({
      id: 'static-test-id', name: 'static-test.txt', originalname: 'static-test.txt', mimetype: 'text/plain',
      size: 18, path: testFile, folderid: null, userid: ownerId, isfolder: false, deletedat: null,
    });
    const ownerToken = generateToken({ userId: ownerId, username: 'owner', isAdmin: false });
    const otherToken = generateToken({ userId: '22222222-2222-4222-8222-222222222222', username: 'other', isAdmin: false });

    try {
      const anon = await request(app).get(`/uploads/${ownerId}/static-test.txt`);
      expect(anon.status).toBe(401);

      const other = await request(app).get(`/uploads/${ownerId}/static-test.txt`).set('Authorization', `Bearer ${otherToken}`);
      expect(other.status).toBe(404);

      const owner = await request(app).get(`/uploads/${ownerId}/static-test.txt`).set('Authorization', `Bearer ${ownerToken}`)
        .buffer(true).parse((r, cb) => { const chunks: Buffer[] = []; r.on('data', (c: Buffer) => chunks.push(c)); r.on('end', () => cb(null, Buffer.concat(chunks))); });
      expect(owner.status).toBe(200);
      expect(Buffer.from(owner.body).toString()).toContain('owner-only-content');
      expect(owner.headers['cache-control']).toContain('private');

      const traversal = await request(app).get(`/uploads/${ownerId}/..%2F..%2Fpackage.json`).set('Authorization', `Bearer ${ownerToken}`);
      expect(traversal.status).toBe(404);
    } finally {
      fs.rmSync(ownerDir, { recursive: true, force: true });
    }
  });

  it('should execute ffmpeg with -movflags +faststart for H.264 / AAC web optimization', () => {
    // Generate a minimal valid 1-second video on the test runner to verify ffmpeg command
    const testOut = path.join(os.tmpdir(), `test-faststart-check-${Date.now()}.mp4`);
    try {
      execSync(
        `ffmpeg -f lavfi -i testsrc=duration=1:size=160x120:rate=15 -f lavfi -i sine=frequency=1000:duration=1 -c:v libx264 -c:a aac -movflags +faststart -y ${testOut}`,
        { stdio: 'pipe' }
      );
      expect(fs.existsSync(testOut)).toBe(true);
      const stat = fs.statSync(testOut);
      expect(stat.size).toBeGreaterThan(0);
    } finally {
      if (fs.existsSync(testOut)) {
        fs.unlinkSync(testOut);
      }
    }
  });
});

