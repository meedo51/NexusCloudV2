import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import app from '../index';
import { resetTables, getTable } from './mock-db';
import { generateToken } from '../middleware/auth';

// Regression: the batch move query passed its values in the wrong order (500 error),
// which broke "select several, then Move" and drag-and-drop moves.
describe('POST /api/files/batch/move', () => {
  const userId = '12345678-1234-1234-1234-123456789abc';
  const folderA = 'aaaaaaaa-0000-0000-0000-00000000000a';
  const folderB = 'bbbbbbbb-0000-0000-0000-00000000000b';
  const fileId = 'cccccccc-0000-0000-0000-00000000000c';
  let token: string;

  const row = (id: string, name: string, isFolder: boolean, folderId: string | null) => ({
    id, name, originalName: name, mimeType: isFolder ? 'application/folder' : 'text/plain', size: isFolder ? 0 : 5,
    path: '', folderId, userId, isFolder, deletedAt: null,
    createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), version: 1,
  });

  beforeEach(() => {
    resetTables();
    token = generateToken({ userId, username: 'mover', isAdmin: false });
    getTable('users').push({ id: userId, username: 'mover', email: 'mover@example.com', passwordHash: 'hash', storageQuotaBytes: 1e9, usedStorageBytes: 0 });
    getTable('files').push(row(folderA, 'A', true, null), row(folderB, 'B', true, folderA), row(fileId, 'note.txt', false, null));
  });

  it('moves the items into the target folder', async () => {
    const res = await request(app).post('/api/files/batch/move').set('Authorization', `Bearer ${token}`)
      .send({ ids: [fileId], folderId: folderA });
    expect(res.status).toBe(200);
    expect(getTable('files').find((f: any) => f.id === fileId)?.folderId).toBe(folderA);
  });

  it('refuses to move a folder into its own subfolder', async () => {
    const res = await request(app).post('/api/files/batch/move').set('Authorization', `Bearer ${token}`)
      .send({ ids: [folderA], folderId: folderB });
    expect(res.status).toBe(400);
    expect(getTable('files').find((f: any) => f.id === folderA)?.folderId).toBeNull();
  });
});
