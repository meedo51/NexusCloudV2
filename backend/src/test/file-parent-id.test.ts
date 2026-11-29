import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import app from '../index';
import { resetTables, getTable } from './mock-db';
import { generateToken } from '../middleware/auth';
import { v4 as uuidv4 } from 'uuid';

describe('Map parentId Payload to PostgreSQL / Files Storage', () => {
  const userId = '12345678-1234-1234-1234-123456789abc';
  let authToken: string;
  const currentFolderUuid = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';

  beforeEach(() => {
    resetTables();
    authToken = generateToken({
      userId,
      username: 'folderuser',
      isAdmin: false,
    });

    // Seed test user
    getTable('users').push({
      id: userId,
      username: 'folderuser',
      email: 'folderuser@example.com',
      passwordHash: 'hash',
      storageQuotaBytes: 10 * 1024 * 1024 * 1024,
      usedStorageBytes: 0,
    });

    // Seed parent folder in files table
    getTable('files').push({
      id: currentFolderUuid,
      name: 'Project Docs',
      originalName: 'Project Docs',
      mimeType: 'application/folder',
      size: 0,
      path: '',
      folderId: null,
      parentId: null,
      userId,
      isFolder: true,
      deletedAt: null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      version: 1,
    });
  });

  it('POST /api/files should accept parentId in request body and persist relationship', async () => {
    const payload = {
      name: 'notes.txt',
      content: 'Hello inside folder',
      parentId: currentFolderUuid,
    };

    const res = await request(app)
      .post('/api/files')
      .set('Authorization', `Bearer ${authToken}`)
      .send(payload);

    expect(res.status).toBe(201);
    expect(res.body).toHaveProperty('id');
    expect(res.body.folderId).toBe(currentFolderUuid);
    expect(res.body.parentId).toBe(currentFolderUuid);

    // Verify stored record in database
    const savedFile = getTable('files').find(f => f.id === res.body.id);
    expect(savedFile).toBeDefined();
    expect(savedFile?.folderId || savedFile?.folderid).toBe(currentFolderUuid);
  });

  it('POST /api/files/create should also accept parentId in request body', async () => {
    const payload = {
      name: 'nested-script.py',
      content: 'print("inside folder")',
      parentId: currentFolderUuid,
    };

    const res = await request(app)
      .post('/api/files/create')
      .set('Authorization', `Bearer ${authToken}`)
      .send(payload);

    expect(res.status).toBe(201);
    expect(res.body.folderId).toBe(currentFolderUuid);
    expect(res.body.parentId).toBe(currentFolderUuid);
  });

  it('should allow parentId to be null or omitted for root directory creation', async () => {
    const res = await request(app)
      .post('/api/files')
      .set('Authorization', `Bearer ${authToken}`)
      .send({
        name: 'root-file.txt',
        content: 'Root level',
        parentId: null,
      });

    expect(res.status).toBe(201);
    expect(res.body.folderId).toBeNull();
    expect(res.body.parentId).toBeNull();
  });

  it('should reject non-string/non-null parentId with 400', async () => {
    const res = await request(app)
      .post('/api/files')
      .set('Authorization', `Bearer ${authToken}`)
      .send({
        name: 'bad-payload.txt',
        content: 'data',
        parentId: 12345, // invalid type
      });

    expect(res.status).toBe(400);
    expect(res.body.error).toContain('parentId must be a string or null');
  });

  it('files created with parentId should be retrieved inside the parent folder', async () => {
    const fileId = uuidv4();
    getTable('files').push({
      id: fileId,
      name: 'retrievable.txt',
      originalName: 'retrievable.txt',
      mimeType: 'text/plain',
      size: 100,
      path: '/tmp/test.txt',
      folderId: currentFolderUuid,
      parentId: currentFolderUuid,
      userId,
      isFolder: false,
      deletedAt: null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      version: 1,
    });

    const res = await request(app)
      .get('/api/files')
      .query({ folderId: currentFolderUuid })
      .set('Authorization', `Bearer ${authToken}`);

    expect(res.status).toBe(200);
    const item = res.body.find((f: any) => f.id === fileId);
    expect(item).toBeDefined();
    expect(item.name).toBe('retrievable.txt');
  });
});

