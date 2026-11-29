import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import request from 'supertest';
import app from '../index';
import { resetTables, getTable } from './mock-db';
import { generateToken } from '../middleware/auth';
import fs from 'fs';
import path from 'path';
import os from 'os';

describe('Permanent Share Links & Expiry Handling', () => {
  const userId = 'user-share-test-1';
  const fileId = 'file-share-test-1';
  let authToken: string;
  let tmpPath: string;

  beforeEach(() => {
    resetTables();
    authToken = generateToken({
      userId,
      username: 'shareuser',
      isAdmin: false,
    });

    tmpPath = path.join(os.tmpdir(), `test-file-${fileId}.txt`);
    fs.writeFileSync(tmpPath, 'Test file content for share link');

    // Seed user
    getTable('users').push({
      id: userId,
      username: 'shareuser',
      email: 'shareuser@example.com',
      passwordHash: 'hash',
    });

    // Seed file
    getTable('files').push({
      id: fileId,
      userId,
      originalName: 'report.pdf',
      name: 'report.pdf',
      size: 1024,
      isFolder: false,
      deletedAt: null,
      path: tmpPath,
      createdAt: new Date().toISOString(),
    });
  });

  afterEach(() => {
    if (tmpPath && fs.existsSync(tmpPath)) {
      try { fs.unlinkSync(tmpPath); } catch {}
    }
  });

  it('creates permanent share link when neverExpire is true', async () => {
    const res = await request(app)
      .post('/api/shares')
      .set('Authorization', `Bearer ${authToken}`)
      .send({
        fileId,
        neverExpire: true,
      });

    expect(res.status).toBe(201);
    expect(res.body.expiresAt).toBeNull();

    // Verify access
    const accessRes = await request(app).get(`/api/shares/access/${res.body.token}`);
    expect(accessRes.status).toBe(200);
    expect(accessRes.body.expiresAt).toBeNull();
  });

  it('creates permanent share link when expiresInDays is null', async () => {
    const res = await request(app)
      .post('/api/shares')
      .set('Authorization', `Bearer ${authToken}`)
      .send({
        fileId,
        expiresInDays: null,
      });

    expect(res.status).toBe(201);
    expect(res.body.expiresAt).toBeNull();
  });

  it('creates permanent share link when expiresAt is explicitly null', async () => {
    const res = await request(app)
      .post('/api/shares')
      .set('Authorization', `Bearer ${authToken}`)
      .send({
        fileId,
        expiresAt: null,
      });

    expect(res.status).toBe(201);
    expect(res.body.expiresAt).toBeNull();
  });

  it('allows access via /api/share and /api/shares endpoints interchangeably', async () => {
    const createRes = await request(app)
      .post('/api/share')
      .set('Authorization', `Bearer ${authToken}`)
      .send({
        fileId,
        neverExpire: true,
      });

    expect(createRes.status).toBe(201);
    expect(createRes.body.expiresAt).toBeNull();

    const accessViaShare = await request(app).get(`/api/share/access/${createRes.body.token}`);
    expect(accessViaShare.status).toBe(200);

    const accessViaShares = await request(app).get(`/api/shares/access/${createRes.body.token}`);
    expect(accessViaShares.status).toBe(200);
  });

  it('updates an existing expiring share link to permanent via PUT /api/shares/:id', async () => {
    // 1. Create a share with 7 days expiration
    const createRes = await request(app)
      .post('/api/shares')
      .set('Authorization', `Bearer ${authToken}`)
      .send({
        fileId,
        expiresInDays: 7,
      });

    expect(createRes.status).toBe(201);
    expect(createRes.body.expiresAt).not.toBeNull();

    // 2. Update to permanent via PUT /api/shares/:id
    const putRes = await request(app)
      .put(`/api/shares/${createRes.body.id}`)
      .set('Authorization', `Bearer ${authToken}`)
      .send({
        neverExpire: true,
      });

    expect(putRes.status).toBe(200);
    expect(putRes.body.expiresAt).toBeNull();

    // 3. Verify access succeeds without expiration
    const accessRes = await request(app).get(`/api/shares/access/${createRes.body.token}`);
    expect(accessRes.status).toBe(200);
    expect(accessRes.body.expiresAt).toBeNull();
  });

  it('updates an existing permanent share to expire via PUT /api/shares/:id', async () => {
    // 1. Create permanent share
    const createRes = await request(app)
      .post('/api/shares')
      .set('Authorization', `Bearer ${authToken}`)
      .send({
        fileId,
        neverExpire: true,
      });

    expect(createRes.status).toBe(201);
    expect(createRes.body.expiresAt).toBeNull();

    // 2. Update to expire in 3 days
    const putRes = await request(app)
      .put(`/api/shares/${createRes.body.id}`)
      .set('Authorization', `Bearer ${authToken}`)
      .send({
        expiresInDays: 3,
      });

    expect(putRes.status).toBe(200);
    expect(putRes.body.expiresAt).not.toBeNull();
    const expiry = new Date(putRes.body.expiresAt);
    expect(expiry.getTime()).toBeGreaterThan(Date.now());
  });

  it('cron job filter: ensures shares where expiresAt is null are not treated as expiring', () => {
    // Simulate share links in database
    const permanentShare = {
      id: 'sl-perm-1',
      token: 'token-perm-1',
      expiresAt: null,
      fileId,
    };
    const expiringSoonShare = {
      id: 'sl-soon-1',
      token: 'token-soon-1',
      expiresAt: new Date(Date.now() + 12 * 3600000).toISOString(),
      fileId,
    };

    const shares = [permanentShare, expiringSoonShare];

    // Mirroring query condition: WHERE sl.expiresAt IS NOT NULL AND sl.expiresAt BETWEEN NOW() AND NOW() + 24 hours
    const now = Date.now();
    const in24h = now + 24 * 3600000;

    const filtered = shares.filter(sl => {
      if (!sl.expiresAt) return false;
      const t = new Date(sl.expiresAt).getTime();
      return t >= now && t <= in24h;
    });

    expect(filtered).toHaveLength(1);
    expect(filtered[0].id).toBe('sl-soon-1');
  });
});
