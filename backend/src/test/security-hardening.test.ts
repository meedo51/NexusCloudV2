/**
 * Regression tests for the November 2026 security hardening.
 * Each block maps to a finding in SECURITY.md.
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import request from 'supertest';
import http from 'http';
import { AddressInfo } from 'net';
import WebSocket from 'ws';
import jwt from 'jsonwebtoken';
import speakeasy from 'speakeasy';
import app from '../index';
import { getTable } from './mock-db';
import { generateToken, generateRefreshToken, MEDIA_COOKIE_NAME } from '../middleware/auth';
import { redactUrl, validatePasswordPolicy, ipKeyGenerator } from '../middleware/security';
import { setupYjsWebSocket } from '../services/yjs-ws';

const PASSWORD = 'correct-horse-9';

async function registerAndLogin(username: string) {
  await request(app).post('/api/auth/register').send({ username, email: `${username}@test.com`, password: PASSWORD });
  const login = await request(app).post('/api/auth/login').send({ username, password: PASSWORD });
  const user = getTable('users').find((u: any) => u.username === username)!;
  return { token: login.body.token as string, userId: user.id as string, cookies: login.headers['set-cookie'] as unknown as string[] };
}

async function enable2FA(token: string): Promise<string> {
  const setup = await request(app).post('/api/auth/2fa/setup').set('Authorization', `Bearer ${token}`);
  const code = speakeasy.totp({ secret: setup.body.secret, encoding: 'base32' });
  await request(app).post('/api/auth/2fa/verify').set('Authorization', `Bearer ${token}`).send({ token: code });
  return setup.body.secret;
}

describe('#1 2FA cannot be bypassed with the password alone', () => {
  it('the tempToken returned after the password step is not an access token', async () => {
    const { token } = await registerAndLogin('mfa_user');
    const secret = await enable2FA(token);

    const step1 = await request(app).post('/api/auth/login').send({ username: 'mfa_user', password: PASSWORD });
    expect(step1.body.require2FA).toBe(true);
    expect(step1.body.token).toBeUndefined();
    expect(step1.headers['set-cookie']).toBeUndefined();

    const me = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${step1.body.tempToken}`);
    expect(me.status).toBe(401);
    const files = await request(app).get('/api/files').set('Authorization', `Bearer ${step1.body.tempToken}`);
    expect(files.status).toBe(401);

    const step2 = await request(app).post('/api/auth/login').send({
      username: 'mfa_user', password: PASSWORD, totpCode: speakeasy.totp({ secret, encoding: 'base32' }),
    });
    expect(step2.status).toBe(200);
    const ok = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${step2.body.token}`);
    expect(ok.status).toBe(200);
  });

  it('2FA setup cannot silently replace an active authenticator', async () => {
    const { token } = await registerAndLogin('mfa_user2');
    await enable2FA(token);
    const again = await request(app).post('/api/auth/2fa/setup').set('Authorization', `Bearer ${token}`);
    expect(again.status).toBe(409);
  });
});

describe('#5 token types and transports', () => {
  it('rejects a refresh token used as a bearer token', async () => {
    const { userId } = await registerAndLogin('tok_user');
    const refresh = generateRefreshToken({ userId, username: 'tok_user', isAdmin: false });
    const res = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${refresh}`);
    expect(res.status).toBe(401);
  });

  it('accepts ?token= only on GET, never on state-changing requests', async () => {
    const { token } = await registerAndLogin('tok_user2');
    const get = await request(app).get(`/api/auth/me?token=${token}`);
    expect(get.status).toBe(200);
    const post = await request(app).post(`/api/workspaces?token=${token}`).send({ name: 'x' });
    expect(post.status).toBe(401);
  });

  it('a valid bearer request no longer plants long-lived cookies', async () => {
    const { token } = await registerAndLogin('tok_user3');
    const res = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${token}`);
    expect(res.headers['set-cookie']).toBeUndefined();
  });

  it('the media cookie authenticates GET only', async () => {
    const { cookies } = await registerAndLogin('tok_user4');
    const media = (cookies || []).find(c => c.startsWith(`${MEDIA_COOKIE_NAME}=`))!;
    expect(media).toBeTruthy();
    expect(media.toLowerCase()).toContain('httponly');
    const cookie = media.split(';')[0];
    expect((await request(app).get('/api/auth/me').set('Cookie', cookie)).status).toBe(200);
    expect((await request(app).post('/api/workspaces').set('Cookie', cookie).send({ name: 'x' })).status).toBe(401);
  });

  it('rejects tokens signed with another secret', async () => {
    const forged = jwt.sign({ userId: 'x', username: 'x', isAdmin: true }, 'not-the-secret');
    expect((await request(app).get('/api/auth/me').set('Authorization', `Bearer ${forged}`)).status).toBe(401);
  });

  it('redacts credentials from logged URLs', () => {
    expect(redactUrl('/api/thumbnail/1?token=abc.def&size=small')).toBe('/api/thumbnail/1?token=[REDACTED]&size=small');
    expect(redactUrl('/x?password=hunter2')).toBe('/x?password=[REDACTED]');
  });
});

describe('#3 seed-admin bootstrap', () => {
  afterEach(() => { delete process.env.ADMIN_SEED_TOKEN; });

  it('is disabled unless ADMIN_SEED_TOKEN is configured', async () => {
    const res = await request(app).post('/api/admin/seed-admin').send({});
    expect(res.status).toBe(404);
    expect(getTable('users').some((u: any) => u.username === 'admin')).toBe(false);
  });

  it('requires the matching seed token and a strong password', async () => {
    process.env.ADMIN_SEED_TOKEN = 'a'.repeat(40);
    const wrong = await request(app).post('/api/admin/seed-admin').set('X-Admin-Seed-Token', 'b'.repeat(40)).send({});
    expect(wrong.status).toBe(403);
    const weak = await request(app).post('/api/admin/seed-admin').set('X-Admin-Seed-Token', 'a'.repeat(40))
      .send({ email: 'root@test.com', password: 'admin123' });
    expect(weak.status).toBe(400);
    const ok = await request(app).post('/api/admin/seed-admin').set('X-Admin-Seed-Token', 'a'.repeat(40))
      .send({ email: 'root@test.com', password: 'a-very-long-admin-pass' });
    expect(ok.status).toBe(201);
    const again = await request(app).post('/api/admin/seed-admin').set('X-Admin-Seed-Token', 'a'.repeat(40))
      .send({ username: 'admin2', email: 'r2@test.com', password: 'a-very-long-admin-pass' });
    expect(again.status).toBe(409);
  });
});

describe('#6 authorization (IDOR) checks', () => {
  it('activity logs: ?admin=true is refused for non-admins', async () => {
    const { token } = await registerAndLogin('plain_user');
    const res = await request(app).get('/api/activities?admin=true').set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(403);
  });

  it('AI conversations: another user cannot delete my messages', async () => {
    const alice = await registerAndLogin('ai_alice');
    const bob = await registerAndLogin('ai_bob');
    const conv = await request(app).post('/api/ai/conversations').set('Authorization', `Bearer ${alice.token}`).send({ title: 'mine' });
    getTable('ai_messages').push({ id: 'm1', conversationid: conv.body.id, role: 'user', content: 'secret', createdat: new Date() });
    const del = await request(app).delete(`/api/ai/conversations/${conv.body.id}`).set('Authorization', `Bearer ${bob.token}`);
    expect(del.status).toBe(404);
    expect(getTable('ai_messages').length).toBe(1);
  });

  it('documents: version history of another user\'s document is hidden', async () => {
    const alice = await registerAndLogin('doc_alice');
    const bob = await registerAndLogin('doc_bob');
    const docId = '33333333-3333-4333-8333-333333333333';
    getTable('documents').push({ id: docId, name: 'd', content: '', ownerid: alice.userId, createdat: new Date(), updatedat: new Date() });
    getTable('document_versions').push({ id: 'v1', documentid: docId, content: 'secret', versionnumber: 1 });
    const res = await request(app).get(`/api/documents/${docId}/versions`).set('Authorization', `Bearer ${bob.token}`);
    expect(res.status).toBe(404);
    const own = await request(app).get(`/api/documents/${docId}/versions`).set('Authorization', `Bearer ${alice.token}`);
    expect(own.status).toBe(200);
  });

  it('annotations: cannot read annotations on a file I cannot access', async () => {
    const alice = await registerAndLogin('ann_alice');
    const bob = await registerAndLogin('ann_bob');
    getTable('files').push({ id: 'f-alice', name: 'a.png', originalname: 'a.png', mimetype: 'image/png', size: 1, path: '/x', folderid: null, userid: alice.userId, isfolder: false, deletedat: null });
    const res = await request(app).get('/api/annotations/file/f-alice').set('Authorization', `Bearer ${bob.token}`);
    expect(res.status).toBe(404);
  });
});

describe('#7 / #10 brute-force limits and password policy', () => {
  it('enforces the minimum password length on registration', async () => {
    const res = await request(app).post('/api/auth/register').send({ username: 'short', email: 's@test.com', password: 'abc1234' });
    expect(res.status).toBe(400);
    expect(validatePasswordPolicy('aaaaaaaaaa')).toBeTruthy();
    expect(validatePasswordPolicy('long-enough-1')).toBeNull();
  });

  it('groups IPv6 clients by /64 for rate limiting', () => {
    expect(ipKeyGenerator('2001:db8:1:2:aaaa::1')).toBe(ipKeyGenerator('2001:db8:1:2:bbbb::9'));
    expect(ipKeyGenerator('::ffff:10.0.0.1')).toBe('10.0.0.1');
  });
});

describe('#10 share passwords are not accepted from the URL', () => {
  it('requires the X-Share-Password header', async () => {
    const { token } = await registerAndLogin('share_owner');
    const owner = getTable('users').find((u: any) => u.username === 'share_owner')!;
    getTable('files').push({ id: 'f-share', name: 'f.txt', originalname: 'f.txt', mimetype: 'text/plain', size: 1, path: '/nonexistent', folderid: null, userid: owner.id, isfolder: false, deletedat: null });
    const share = await request(app).post('/api/shares').set('Authorization', `Bearer ${token}`).send({ fileId: 'f-share', password: 'sharepass' });
    expect(share.status).toBe(201);
    const t = share.body.token;
    const viaQuery = await request(app).get(`/api/shares/access/${t}?password=sharepass`);
    expect(viaQuery.body.protected).toBe(true);
    const viaHeader = await request(app).get(`/api/shares/access/${t}`).set('X-Share-Password', 'sharepass');
    expect(viaHeader.body.protected).toBeUndefined();
  });
});

describe('#2 collaborative editing WebSocket', () => {
  let server: http.Server;
  let port: number;

  beforeEach(async () => {
    server = http.createServer(app);
    setupYjsWebSocket(server);
    await new Promise<void>(r => server.listen(0, '127.0.0.1', () => r()));
    port = (server.address() as AddressInfo).port;
  });
  afterEach(async () => { await new Promise<void>(r => server.close(() => r())); });

  const connect = (query: string) => new Promise<number>((resolve) => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}/api/documents-ws/nexusdoc-x?${query}`);
    ws.on('open', () => { ws.close(); resolve(101); });
    ws.on('unexpected-response', (_req, res) => resolve(res.statusCode || 0));
    ws.on('error', () => resolve(-1));
  });

  it('rejects anonymous, foreign and refresh-token connections; accepts the owner', async () => {
    const alice = await registerAndLogin('ws_alice');
    const bob = await registerAndLogin('ws_bob');
    const docId = '44444444-4444-4444-8444-444444444444';
    getTable('documents').push({ id: docId, name: 'd', content: '', ownerid: alice.userId, createdat: new Date(), updatedat: new Date() });

    expect(await connect(`docId=${docId}`)).toBe(401);
    expect(await connect(`docId=${docId}&token=garbage`)).toBe(401);
    const refresh = generateRefreshToken({ userId: alice.userId, username: 'ws_alice', isAdmin: false });
    expect(await connect(`docId=${docId}&token=${refresh}`)).toBe(401);
    expect(await connect(`docId=${docId}&token=${bob.token}`)).toBe(403);
    expect(await connect(`docId=${docId}&token=${generateToken({ userId: alice.userId, username: 'ws_alice', isAdmin: false })}`)).toBe(101);
  });
});

describe('cross-account parent folders are rejected', () => {
  it('cannot create folders, files or uploads inside another user\'s folder', async () => {
    const alice = await registerAndLogin('parent_alice');
    const bob = await registerAndLogin('parent_bob');
    const folder = await request(app).post('/api/files/folder').set('Authorization', `Bearer ${alice.token}`).send({ name: 'Alice private' });
    expect(folder.status).toBe(201);

    const f = await request(app).post('/api/files/folder').set('Authorization', `Bearer ${bob.token}`).send({ name: 'x', parentId: folder.body.id });
    expect(f.status).toBe(404);
    const c = await request(app).post('/api/files/create').set('Authorization', `Bearer ${bob.token}`).send({ name: 'x.txt', content: 'x', parentId: folder.body.id });
    expect(c.status).toBe(404);
    const u = await request(app).post('/api/files/upload').set('Authorization', `Bearer ${bob.token}`)
      .field('parentId', folder.body.id).attach('file', Buffer.from('hello'), 'x.txt');
    expect(u.status).toBe(404);

    // Own folder still works
    const own = await request(app).post('/api/files/folder').set('Authorization', `Bearer ${alice.token}`).send({ name: 'sub', parentId: folder.body.id });
    expect(own.status).toBe(201);
  });
});
