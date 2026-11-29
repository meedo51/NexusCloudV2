import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import app from '../index';
import { resetTables, getTable } from './mock-db';
import { generateToken } from '../middleware/auth';
import { validateUploadFileType } from '../middleware/upload';

describe('Dynamic Upload Middleware Validation & CSV MIME Quirks', () => {
  const userId = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';
  let authToken: string;

  beforeEach(() => {
    resetTables();
    authToken = generateToken({
      userId,
      username: 'uploaduser',
      isAdmin: false,
    });

    // Seed mock user
    getTable('users').push({
      id: userId,
      username: 'uploaduser',
      email: 'uploaduser@example.com',
      passwordHash: 'hash',
      storageQuotaBytes: 10 * 1024 * 1024 * 1024,
      usedStorageBytes: 0,
    });

    // Seed mock file_type_config table
    const fileTypeConfig = getTable('file_type_config');
    fileTypeConfig.push(
      { extension: 'csv', mimeType: 'text/csv', name: 'CSV Spreadsheet', category: 'document', enabled: true },
      { extension: 'png', mimeType: 'image/png', name: 'PNG Image', category: 'image', enabled: true },
      { extension: 'pdf', mimeType: 'application/pdf', name: 'PDF Document', category: 'document', enabled: true },
      { extension: 'txt', mimeType: 'text/plain', name: 'Text Document', category: 'document', enabled: true }
    );
  });

  describe('CSV MIME Type Fallback & Normalization', () => {
    it('should normalize application/vnd.ms-excel to text/csv for .csv files', async () => {
      const result = await validateUploadFileType('data_export.csv', 'application/vnd.ms-excel');
      expect(result.allowed).toBe(true);
      expect(result.effectiveMimeType).toBe('text/csv');
      expect(result.extension).toBe('csv');
    });

    it('should normalize text/plain to text/csv for .csv files', async () => {
      const result = await validateUploadFileType('metrics.csv', 'text/plain');
      expect(result.allowed).toBe(true);
      expect(result.effectiveMimeType).toBe('text/csv');
    });

    it('should normalize application/octet-stream to text/csv for .csv files', async () => {
      const result = await validateUploadFileType('users.csv', 'application/octet-stream');
      expect(result.allowed).toBe(true);
      expect(result.effectiveMimeType).toBe('text/csv');
    });

    it('should normalize empty or omitted MIME type to text/csv for .csv files', async () => {
      const result = await validateUploadFileType('numbers.csv', '');
      expect(result.allowed).toBe(true);
      expect(result.effectiveMimeType).toBe('text/csv');
    });
  });

  describe('Dynamic file_type_config Validation (No Server Restart)', () => {
    it('should allow file upload when extension is enabled in file_type_config', async () => {
      const result = await validateUploadFileType('report.csv', 'text/csv');
      expect(result.allowed).toBe(true);
    });

    it('should immediately reject upload when extension is toggled to enabled=false in file_type_config', async () => {
      // Toggle csv to disabled
      const csvConfig = getTable('file_type_config').find(r => r.extension === 'csv');
      expect(csvConfig).toBeDefined();
      csvConfig!.enabled = false;

      const result = await validateUploadFileType('report.csv', 'text/csv');
      expect(result.allowed).toBe(false);
      expect(result.reason).toContain('File type .csv is disabled');
    });

    it('should immediately re-allow upload when extension is toggled back to enabled=true', async () => {
      const csvConfig = getTable('file_type_config').find(r => r.extension === 'csv');
      csvConfig!.enabled = false;
      let result = await validateUploadFileType('report.csv', 'text/csv');
      expect(result.allowed).toBe(false);

      // Re-enable
      csvConfig!.enabled = true;
      result = await validateUploadFileType('report.csv', 'text/csv');
      expect(result.allowed).toBe(true);
    });
  });

  describe('Allowed Types Endpoints', () => {
    it('GET /api/files/allowed-types should return enabled file types', async () => {
      const res = await request(app)
        .get('/api/files/allowed-types')
        .set('Authorization', `Bearer ${authToken}`);

      expect(res.status).toBe(200);
      expect(Array.isArray(res.body)).toBe(true);
      const extensions = res.body.map((t: any) => t.extension);
      expect(extensions).toContain('csv');
      expect(extensions).toContain('png');
    });

    it('GET /api/file-types should return enabled file types publicly', async () => {
      const res = await request(app)
        .get('/api/file-types');

      expect(res.status).toBe(200);
      expect(Array.isArray(res.body)).toBe(true);
      const extensions = res.body.map((t: any) => t.extension);
      expect(extensions).toContain('csv');
    });
  });

  describe('End-to-End File Upload Integration', () => {
    it('should accept .csv uploaded with application/vnd.ms-excel', async () => {
      const csvContent = 'id,name,email\n1,Alice,alice@example.com\n2,Bob,bob@example.com';
      const res = await request(app)
        .post('/api/files/upload')
        .set('Authorization', `Bearer ${authToken}`)
        .attach('file', Buffer.from(csvContent), {
          filename: 'contacts.csv',
          contentType: 'application/vnd.ms-excel',
        });

      expect(res.status).toBe(201);
      expect(res.body).toHaveProperty('id');
      expect(res.body.mimeType).toBe('text/csv');
    });

    it('should immediately reject upload when extension is disabled in database without restart', async () => {
      // Disable png
      const pngConfig = getTable('file_type_config').find(r => r.extension === 'png');
      pngConfig!.enabled = false;

      const res = await request(app)
        .post('/api/files/upload')
        .set('Authorization', `Bearer ${authToken}`)
        .attach('file', Buffer.from('fake png content'), {
          filename: 'avatar.png',
          contentType: 'image/png',
        });

      expect(res.status).toBe(400);
      expect(res.body.error).toContain('disabled by administrator');

      // Re-enable png in database and immediately try again
      pngConfig!.enabled = true;

      const res2 = await request(app)
        .post('/api/files/upload')
        .set('Authorization', `Bearer ${authToken}`)
        .attach('file', Buffer.from('fake png content'), {
          filename: 'avatar.png',
          contentType: 'image/png',
        });

      expect(res2.status).toBe(201);
      expect(res2.body.originalName).toBe('avatar.png');
    });
  });
});
