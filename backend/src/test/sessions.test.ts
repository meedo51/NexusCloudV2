/**
 * Server-side sessions: refresh rotation, replay detection, logout and
 * credential-change revocation, session listing, and mandatory admin 2FA.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import app from '../index';
import { getTable } from './mock-db';
import { __clearSessionCacheForTests } from '../services/sessions';

const PASSWORD = 'session-test-pass-1';

function cookieJar(setCookie: string[] | undefined) {
  const jar: Record<string, string> = {};
  for (const c of setCookie || []) {
    const [pair] = c.split(';');
    const i = pair.indexOf('=');
    jar[pair.slice(0, i)] = pair.slice(i + 1);
  }
  return jar;
}
const cookieHeader = (jar: Record<string, string>) => Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; ');

async function login(username: string) {
  await request(app).post('/api/auth/register').send({ username, email: `${username}@test.com`, password: PASSWORD });
  const res = await request(app).post('/api/auth/login').send({ username, password: PASSWORD });
  return { token: res.body.token as string, jar: cookieJar(res.headers['set-cookie'] as unknown as string[]) };
}

async function refresh(jar: Record<string, string>) {
  return request(app).post('/api/auth/refresh')
    .set('Cookie', cookieHeader(jar))
    .set('X-CSRF-Token', decodeURIComponent(jar.nexuscloud_csrf || ''));
}

beforeEach(() => __clearSessionCacheForTests());

describe('refresh token rotation', () => {
  it('rotates the refresh cookie and keeps the session usable', async () => {
    const { jar } = await login('rot_user');
    const r1 = await refresh(jar);
    expect(r1.status).toBe(200);
    const jar2 = cookieJar(r1.headers['set-cookie'] as unknown as string[]);
    expect(jar2.nexuscloud_refresh).toBeTruthy();
    expect(jar2.nexuscloud_refresh).not.toBe(jar.nexuscloud_refresh);
    expect((await request(app).get('/api/auth/me').set('Authorization', `Bearer ${r1.body.token}`)).status).toBe(200);
    expect((await refresh(jar2)).status).toBe(200);
  });

  it('replaying a rotated refresh token (outside the grace window) revokes the whole session', async () => {
    const { jar } = await login('replay_user');
    const r1 = await refresh(jar);
    const jar2 = cookieJar(r1.headers['set-cookie'] as unknown as string[]);
    // Age the rotation beyond the 30 s grace window
    const uid = getTable('users').find((u: any) => u.username === 'replay_user')!.id;
    for (const sess of getTable('auth_sessions').filter((x: any) => x.userId === uid)) {
      if (sess.rotatedAt) sess.rotatedAt = new Date(Date.now() - 60_000).toISOString();
    }

    const replay = await refresh(jar); // old token
    expect(replay.status).toBe(403);
    __clearSessionCacheForTests();
    // The legitimate (newer) token is now dead too, and so is its access token.
    expect((await refresh(jar2)).status).toBe(403);
    expect((await request(app).get('/api/auth/me').set('Authorization', `Bearer ${r1.body.token}`)).status).toBe(401);
  });

  it('tolerates a concurrent refresh from another tab within the grace window', async () => {
    const { jar } = await login('tabs_user');
    const a = await refresh(jar);
    const b = await refresh(jar); // same old token, immediately
    expect(a.status).toBe(200);
    expect(b.status).toBe(200);
  });
});

describe('revocation', () => {
  it('logout revokes the refresh cookie, media cookie and bound access token', async () => {
    const { token, jar } = await login('logout_user');
    const media = `nexuscloud_media=${jar.nexuscloud_media}`;
    expect((await request(app).get('/api/auth/me').set('Cookie', media)).status).toBe(200);
    await request(app).post('/api/auth/logout').set('Cookie', cookieHeader(jar));
    __clearSessionCacheForTests();
    expect((await refresh(jar)).status).toBe(403);
    expect((await request(app).get('/api/auth/me').set('Cookie', media)).status).toBe(401);
    expect((await request(app).get('/api/auth/me').set('Authorization', `Bearer ${token}`)).status).toBe(401);
  });

  it('changing the password signs out other devices but keeps this one', async () => {
    const deviceA = await login('pw_user');
    const deviceB = await request(app).post('/api/auth/login').send({ username: 'pw_user', password: PASSWORD });
    const res = await request(app).put('/api/auth/password').set('Authorization', `Bearer ${deviceA.token}`)
      .send({ currentPassword: PASSWORD, newPassword: 'brand-new-pass-2' });
    expect(res.status).toBe(200);
    __clearSessionCacheForTests();
    expect((await request(app).get('/api/auth/me').set('Authorization', `Bearer ${deviceB.body.token}`)).status).toBe(401);
    expect((await request(app).get('/api/auth/me').set('Authorization', `Bearer ${res.body.token}`)).status).toBe(200);
  });

  it('lists sessions and can sign out other devices', async () => {
    const a = await login('list_user');
    const b = await request(app).post('/api/auth/login').send({ username: 'list_user', password: PASSWORD });
    const list = await request(app).get('/api/auth/sessions').set('Authorization', `Bearer ${a.token}`);
    expect(list.status).toBe(200);
    // registration + two logins = 3 sessions
    expect(list.body.length).toBe(3);
    expect(list.body.filter((s: any) => s.current).length).toBe(1);
    const others = await request(app).post('/api/auth/sessions/revoke-others').set('Authorization', `Bearer ${a.token}`);
    expect(others.body.revoked).toBe(2);
    __clearSessionCacheForTests();
    expect((await request(app).get('/api/auth/me').set('Authorization', `Bearer ${b.body.token}`)).status).toBe(401);
    expect((await request(app).get('/api/auth/me').set('Authorization', `Bearer ${a.token}`)).status).toBe(200);
  });

  it('cannot revoke another user\'s session', async () => {
    const a = await login('own_a');
    const b = await login('own_b');
    const bList = await request(app).get('/api/auth/sessions').set('Authorization', `Bearer ${b.token}`);
    const res = await request(app).delete(`/api/auth/sessions/${bList.body[0].id}`).set('Authorization', `Bearer ${a.token}`);
    expect(res.status).toBe(404);
  });
});

describe('admin requires 2FA', () => {
  it('refuses the admin API to an admin without 2FA', async () => {
    const { token } = await login('admin_no2fa');
    const u = getTable('users').find((x: any) => x.username === 'admin_no2fa')!;
    u.isAdmin = true;
    // Admin flag is read from the token on login, so log in again
    const relog = await request(app).post('/api/auth/login').send({ username: 'admin_no2fa', password: PASSWORD });
    const res = await request(app).get('/api/admin/stats').set('Authorization', `Bearer ${relog.body.token || token}`);
    expect(res.status).toBe(403);
    expect(res.body.require2FA).toBe(true);
  });
});
