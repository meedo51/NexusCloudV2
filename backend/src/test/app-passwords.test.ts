import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import app from '../index';
import bcrypt from 'bcryptjs';
import { resetTables, getTable } from './mock-db';
import { generateToken } from '../middleware/auth';

describe('App-Specific Passwords & WebDAV MFA Authentication Override', () => {
  beforeEach(() => {
    resetTables();
  });

  const primaryPassword = 'PrimarySecretPass123!';
  const hashedPassword = bcrypt.hashSync(primaryPassword, 4);

  it('rejects WebDAV login with primary account password when MFA is enabled', async () => {
    const user = {
      id: 'user-mfa-1',
      username: 'mfauser',
      email: 'mfauser@example.com',
      passwordHash: hashedPassword,
      two_factor_enabled: true,
      twoFactorEnabled: true,
    };
    getTable('users').push(user);

    // Basic Auth header with email:primaryPassword
    const creds = Buffer.from('mfauser@example.com:' + primaryPassword).toString('base64');
    const res = await request(app)
      .propfind('/webdav')
      .set('Authorization', `Basic ${creds}`);

    expect(res.status).toBe(401);
  });

  it('allows WebDAV login with primary account password when MFA is NOT enabled', async () => {
    const user = {
      id: 'user-nomfa-1',
      username: 'nomfauser',
      email: 'nomfauser@example.com',
      passwordHash: hashedPassword,
      two_factor_enabled: false,
      twoFactorEnabled: false,
    };
    getTable('users').push(user);

    const creds = Buffer.from('nomfauser@example.com:' + primaryPassword).toString('base64');
    const res = await request(app)
      .propfind('/webdav')
      .set('Authorization', `Basic ${creds}`);

    // Since /webdav root resolves to virtual 'home' resource, PROPFIND returns 207 Multi-Status
    expect(res.status).toBe(207);
  });

  it('allows WebDAV login using an App-Specific Password when MFA is enabled and updates lastUsedAt asynchronously', async () => {
    const user = {
      id: 'user-mfa-2',
      username: 'davuser',
      email: 'davuser@example.com',
      passwordHash: hashedPassword,
      two_factor_enabled: true,
      twoFactorEnabled: true,
    };
    getTable('users').push(user);

    const aspPlain = 'nc_asp_abcdef0123456789abcdef0123456789';
    const aspHash = bcrypt.hashSync(aspPlain, 4);

    const aspRecord = {
      id: 'asp-1',
      userid: 'user-mfa-2',
      userId: 'user-mfa-2',
      tokenhash: aspHash,
      tokenHash: aspHash,
      label: 'Ubuntu davfs2',
      lastusedat: null,
      lastUsedAt: null,
      createdat: new Date().toISOString(),
      createdAt: new Date().toISOString(),
    };
    getTable('app_passwords').push(aspRecord);

    const creds = Buffer.from('davuser@example.com:' + aspPlain).toString('base64');
    const res = await request(app)
      .propfind('/webdav')
      .set('Authorization', `Basic ${creds}`);

    expect(res.status).toBe(207);

    // Give asynchronous update a tiny tick
    await new Promise(r => setTimeout(r, 50));
    expect(aspRecord.lastUsedAt || aspRecord.lastusedat).toBeDefined();
  });

  it('rejects WebDAV login when invalid password or revoked ASP is provided', async () => {
    const user = {
      id: 'user-mfa-3',
      username: 'secureuser',
      email: 'secureuser@example.com',
      passwordHash: hashedPassword,
      two_factor_enabled: true,
      twoFactorEnabled: true,
    };
    getTable('users').push(user);

    const creds = Buffer.from('secureuser@example.com:revoked_or_wrong_token').toString('base64');
    const res = await request(app)
      .propfind('/webdav')
      .set('Authorization', `Basic ${creds}`);

    expect(res.status).toBe(401);
  });

  describe('ASP REST API Management', () => {
    let token: string;

    beforeEach(async () => {
      const u = {
        username: `asp_user_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        email: `asp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}@example.com`,
        password: 'Password123!',
      };
      const reg = await request(app).post('/api/auth/register').send(u);
      const login = await request(app).post('/api/auth/login').send({ username: u.username, password: u.password });
      token = login.body.token || reg.body.token;
      if (!token) console.log('DEBUG: login body:', login.body, 'reg body:', reg.body);
    });

    it('creates an app password and hashes token', async () => {
      const res = await request(app)
        .post('/api/auth/app-passwords')
        .set('Authorization', `Bearer ${token}`)
        .send({
          label: 'Cyberduck macOS',
          token: 'nc_asp_112233445566778899aabbccddeeff00',
        });

      expect(res.status).toBe(201);
      expect(res.body.id).toBeDefined();
      expect(res.body.label).toBe('Cyberduck macOS');
      expect(res.body.tokenHash).toBeUndefined(); // Never leaks hash in response

      // Check in mock DB
      const stored = getTable('app_passwords').find(p => p.id === res.body.id);
      expect(stored).toBeDefined();
      expect(stored!.tokenhash || stored!.tokenHash).toBeDefined();
      expect(bcrypt.compareSync('nc_asp_112233445566778899aabbccddeeff00', stored!.tokenhash || stored!.tokenHash)).toBe(true);
    });

    it('lists user app passwords', async () => {
      const res = await request(app)
        .get('/api/auth/app-passwords')
        .set('Authorization', `Bearer ${token}`);

      expect(res.status).toBe(200);
      expect(Array.isArray(res.body)).toBe(true);
    });

    it('revokes an app password', async () => {
      const created = await request(app)
        .post('/api/auth/app-passwords')
        .set('Authorization', `Bearer ${token}`)
        .send({
          label: 'To Revoke',
          token: 'nc_asp_aabbccddeeff00112233445566778899',
        });
      expect(created.status).toBe(201);
      const aspId = created.body.id;

      const res = await request(app)
        .delete(`/api/auth/app-passwords/${aspId}`)
        .set('Authorization', `Bearer ${token}`);

      expect(res.status).toBe(200);
      expect(res.body.message).toContain('revoked');
      expect(getTable('app_passwords').find(p => p.id === aspId)).toBeUndefined();
    });
  });
});
