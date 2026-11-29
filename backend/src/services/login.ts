/**
 * Issue / rotate / end login sessions and their cookies + access tokens.
 * All login paths (password, 2FA, passkey, registration, refresh) go through here.
 */
import type { Request, Response } from 'express';
import { generateToken, setAuthCookies, clearAuthCookies, getRefreshTokenCookie, verifyRefreshToken } from '../middleware/auth';
import { createSession, rotateSession, revokeSession, revokeAllSessions } from './sessions';
import type { JwtPayload } from '../types';

interface LoginUser { id: string; username: string; isAdmin?: boolean }

/** Start a new session after a fully successful login; returns the access token. */
export async function startLoginSession(req: Request, res: Response, user: LoginUser): Promise<string> {
  const { sid, jti } = await createSession(user.id, req);
  const payload: JwtPayload = { userId: user.id, username: user.username, isAdmin: !!user.isAdmin, sid };
  setAuthCookies(res, payload, jti);
  return generateToken(payload);
}

export type RefreshOutcome = { ok: true; token: string; userId: string } | { ok: false; reason: string };

/**
 * Rotate the refresh cookie. `loadUser` returns fresh user data (role changes
 * apply on refresh). Legacy refresh tokens without a session are migrated once.
 */
export async function refreshLoginSession(
  req: Request,
  res: Response,
  loadUser: (userId: string) => Promise<LoginUser | undefined>,
): Promise<RefreshOutcome> {
  const raw = getRefreshTokenCookie(req);
  const payload = raw ? verifyRefreshToken(raw) : null;
  if (!payload) return { ok: false, reason: 'invalid' };

  if (!payload.sid || !payload.jti) {
    // Issued before server-side sessions existed: upgrade to a tracked session.
    const user = await loadUser(payload.userId);
    if (!user) return { ok: false, reason: 'user_not_found' };
    return { ok: true, token: await startLoginSession(req, res, user), userId: user.id };
  }

  const rotated = await rotateSession(payload.sid, payload.jti);
  if (!rotated.ok) return { ok: false, reason: rotated.reason };
  const user = await loadUser(rotated.userId);
  if (!user) { await revokeSession(payload.sid); return { ok: false, reason: 'user_not_found' }; }
  const fresh: JwtPayload = { userId: user.id, username: user.username, isAdmin: !!user.isAdmin, sid: payload.sid };
  setAuthCookies(res, fresh, rotated.jti);
  return { ok: true, token: generateToken(fresh), userId: user.id };
}

/** Log out: revoke the session behind the refresh cookie (or the caller's sid) and clear cookies. */
export async function endLoginSession(req: Request, res: Response): Promise<void> {
  const raw = getRefreshTokenCookie(req);
  const payload = raw ? verifyRefreshToken(raw) : null;
  const sid = payload?.sid || req.user?.sid;
  if (sid) await revokeSession(sid).catch(() => {});
  clearAuthCookies(res);
}

/** After a credential change: end all sessions, then start a fresh one for this device. */
export async function rotateAllSessions(req: Request, res: Response, user: LoginUser): Promise<string> {
  await revokeAllSessions(user.id);
  return startLoginSession(req, res, user);
}
