/**
 * Server-side login sessions (refresh-token families).
 *
 * Every login creates a session row. The refresh token carries the session id
 * (`sid`) and a one-time token id (`jti`). Each refresh rotates the jti; if an
 * already-rotated jti is presented again (outside a short grace window for
 * concurrent tabs), the token was stolen/replayed and the whole session is
 * revoked. Logout, password changes, 2FA changes and admin actions revoke
 * sessions, which immediately invalidates the refresh and media cookies and,
 * within SESSION_CACHE_MS, the short-lived access tokens bound to them.
 */
import crypto from 'crypto';
import type { Request } from 'express';
import { prepare } from '../database';

export const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
/** A refresh racing in another tab may reuse the previous jti for this long. */
const ROTATION_GRACE_MS = 30 * 1000;
/** How long an "active" answer is cached (revocations in this process clear it at once). */
const SESSION_CACHE_MS = 30 * 1000;

const activeCache = new Map<string, { active: boolean; until: number }>();

export interface SessionRow {
  id: string;
  userId: string;
  currentJti: string;
  previousJti: string | null;
  rotatedAt: string | Date | null;
  createdAt: string | Date;
  lastUsedAt: string | Date;
  expiresAt: string | Date;
  revokedAt: string | Date | null;
  userAgent: string | null;
  ipAddress: string | null;
}

const ts = (v: string | Date | null | undefined) => (v ? new Date(v).getTime() : 0);

export async function createSession(userId: string, req?: Request): Promise<{ sid: string; jti: string }> {
  const sid = crypto.randomUUID();
  const jti = crypto.randomUUID();
  const now = new Date();
  await prepare(`
    INSERT INTO auth_sessions (id, userId, currentJti, previousJti, rotatedAt, createdAt, lastUsedAt, expiresAt, revokedAt, userAgent, ipAddress)
    VALUES ($1, $2, $3, NULL, NULL, $4, $4, $5, NULL, $6, $7)
  `).run(sid, userId, jti, now.toISOString(), new Date(now.getTime() + SESSION_TTL_MS).toISOString(),
    String(req?.headers['user-agent'] || '').slice(0, 300), String(req?.ip || '').slice(0, 64));
  activeCache.set(sid, { active: true, until: Date.now() + SESSION_CACHE_MS });
  return { sid, jti };
}

export async function getSession(sid: string): Promise<SessionRow | undefined> {
  return await prepare('SELECT * FROM auth_sessions WHERE id = $1').get(sid) as SessionRow | undefined;
}

export type RotateResult =
  | { ok: true; jti: string; userId: string }
  | { ok: false; reason: 'not_found' | 'revoked' | 'expired' | 'reuse' };

/** Exchange the presented jti for a new one. Detects replay of rotated tokens. */
export async function rotateSession(sid: string, presentedJti: string): Promise<RotateResult> {
  const s = await getSession(sid);
  if (!s) return { ok: false, reason: 'not_found' };
  if (s.revokedAt) return { ok: false, reason: 'revoked' };
  if (ts(s.expiresAt) <= Date.now()) return { ok: false, reason: 'expired' };

  if (s.currentJti === presentedJti) {
    const newJti = crypto.randomUUID();
    const now = new Date();
    const res = await prepare(`
      UPDATE auth_sessions SET previousJti = $1, currentJti = $2, rotatedAt = $3, lastUsedAt = $3, expiresAt = $4
      WHERE id = $5 AND currentJti = $1 AND revokedAt IS NULL
    `).run(presentedJti, newJti, now.toISOString(), new Date(now.getTime() + SESSION_TTL_MS).toISOString(), sid);
    if (res.rowCount) return { ok: true, jti: newJti, userId: s.userId };
    // Lost a race with another refresh: fall through to the grace check below.
    const again = await getSession(sid);
    if (again && !again.revokedAt && again.previousJti === presentedJti && Date.now() - ts(again.rotatedAt) < ROTATION_GRACE_MS) {
      return { ok: true, jti: again.currentJti, userId: again.userId };
    }
    return { ok: false, reason: 'reuse' };
  }

  if (s.previousJti === presentedJti && Date.now() - ts(s.rotatedAt) < ROTATION_GRACE_MS) {
    // Concurrent refresh from another tab: hand out the current token again.
    return { ok: true, jti: s.currentJti, userId: s.userId };
  }

  // A rotated-away token was replayed: assume theft and kill the whole session.
  await revokeSession(sid);
  console.warn(`[sessions] refresh token reuse detected; session ${sid} for user ${s.userId} revoked`);
  return { ok: false, reason: 'reuse' };
}

export async function revokeSession(sid: string, userId?: string): Promise<boolean> {
  const res = userId
    ? await prepare('UPDATE auth_sessions SET revokedAt = $1 WHERE id = $2 AND userId = $3 AND revokedAt IS NULL').run(new Date().toISOString(), sid, userId)
    : await prepare('UPDATE auth_sessions SET revokedAt = $1 WHERE id = $2 AND revokedAt IS NULL').run(new Date().toISOString(), sid);
  activeCache.set(sid, { active: false, until: Date.now() + SESSION_TTL_MS });
  return !!res.rowCount;
}

/** Revoke every session of a user, optionally keeping one (the caller's). */
export async function revokeAllSessions(userId: string, exceptSid?: string): Promise<number> {
  const rows = await prepare('SELECT id FROM auth_sessions WHERE userId = $1 AND revokedAt IS NULL').all(userId) as { id: string }[];
  let n = 0;
  for (const r of rows) {
    if (r.id === exceptSid) continue;
    if (await revokeSession(r.id)) n++;
  }
  return n;
}

export async function isSessionActive(sid: string): Promise<boolean> {
  const cached = activeCache.get(sid);
  if (cached && cached.until > Date.now()) return cached.active;
  const s = await getSession(sid);
  const active = !!s && !s.revokedAt && ts(s.expiresAt) > Date.now();
  activeCache.set(sid, { active, until: Date.now() + (active ? SESSION_CACHE_MS : SESSION_TTL_MS) });
  if (activeCache.size > 50000) activeCache.clear();
  return active;
}

export async function listSessions(userId: string): Promise<SessionRow[]> {
  const rows = await prepare('SELECT * FROM auth_sessions WHERE userId = $1 AND revokedAt IS NULL ORDER BY lastUsedAt DESC').all(userId) as SessionRow[];
  return rows.filter(r => ts(r.expiresAt) > Date.now());
}

/** Housekeeping: drop long-dead sessions. */
export async function pruneSessions(): Promise<void> {
  const cutoff = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
  await prepare('DELETE FROM auth_sessions WHERE (revokedAt IS NOT NULL AND revokedAt < $1) OR expiresAt < $1').run(cutoff);
}

export function __clearSessionCacheForTests(): void { activeCache.clear(); }
