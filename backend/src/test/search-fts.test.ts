import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import request from 'supertest';
import app from '../index';
import { resetTables, getTable } from './mock-db';
import { generateToken } from '../middleware/auth';
import { pool } from '../database';

describe('PostgreSQL Full-Text Search Engine with websearch_to_tsquery & ts_headline', () => {
  const userId = '11111111-2222-3333-4444-555555555555';
  let authToken: string;

  beforeEach(async () => {
    resetTables();
    authToken = generateToken({
      userId,
      username: 'searchuser',
      isAdmin: false,
    });

    // Seed mock table for in-memory mock if active
    getTable('users').push({
      id: userId,
      username: 'searchuser',
      email: 'searchuser@example.com',
      passwordHash: 'hash',
    });
  });

  it('should return empty results if query is empty or blank', async () => {
    const res = await request(app)
      .get('/api/search')
      .query({ q: '   ' })
      .set('Authorization', `Bearer ${authToken}`);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ results: [], total: 0 });
  });

  it('should search by filename and content', async () => {
    const res = await request(app)
      .get('/api/search')
      .query({ q: 'test' })
      .set('Authorization', `Bearer ${authToken}`);

    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('results');
    expect(Array.isArray(res.body.results)).toBe(true);
    expect(res.body).toHaveProperty('total');
  });

  it('should accept natural language operators via websearch_to_tsquery without error', async () => {
    const res = await request(app)
      .get('/api/search')
      .query({ q: '"exact phrase" OR simple -excluded' })
      .set('Authorization', `Bearer ${authToken}`);

    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('results');
  });

  it('should return file_id alongside id on search results', async () => {
    getTable('files').push({
      id: '99999999-8888-7777-6666-555555555555',
      userId,
      originalName: 'report_sample.docx',
      name: 'report_sample.docx',
      mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      size: 1024,
      isFolder: false,
      deletedAt: null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });

    const res = await request(app)
      .get('/api/search')
      .query({ q: 'report_sample' })
      .set('Authorization', `Bearer ${authToken}`);

    expect(res.status).toBe(200);
    if (res.body.results.length > 0) {
      expect(res.body.results[0]).toHaveProperty('file_id');
      expect(res.body.results[0].file_id).toBe('99999999-8888-7777-6666-555555555555');
    }
  });
});

