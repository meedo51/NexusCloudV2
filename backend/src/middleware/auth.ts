import { Request, Response, NextFunction } from 'express';
import type { IncomingMessage } from 'http';
import jwt from 'jsonwebtoken';
import crypto from 'crypto';
import { JwtPayload } from '../types';
import { isSessionActive } from '../services/sessions';

const DEV_FALLBACK_SECRET = 'nexuscloud-dev-secret-change-in-production';
export const JWT_SECRET = process.env.JWT_SECRET || DEV_FALLBACK_SECRET;
export const JWT_ACCESS_EXPIRES_IN = process.env.JWT_ACCESS_EXPIRES_IN || '15m';
export const JWT_REFRESH_EXPIRES_IN = process.env.JWT_REFRESH_EXPIRES_IN || '30d';
export const TWO_FACTOR_PENDING_EXPIRES_IN = '5m';
export const REFRESH_COOKIE_NAME = 'nexuscloud_refresh';
export const CSRF_COOKIE_NAME = 'nexuscloud_csrf';
/**
 * Read-only "media" session cookie. httpOnly, SameSite=Lax, and only honoured
 * on GET/HEAD requests. It lets <img>/<video>/<a download> tags fetch the
 * signed-in user's own files without putting a bearer token in the URL.
 */
export const MEDIA_COOKIE_NAME = 'nexuscloud_media';
const COOKIE_SECURE = process.env.COOKIE_SECURE === 'true';
const COOKIE_MAX_AGE_MS = 1000 * 60 * 60 * 24 * 30;

/** Token types. Access tokens issued before this change have no `type` claim. */
export type TokenType = 'access' | 'refresh' | 'media' | '2fa_pending';

declare global {
  namespace Express {
    interface Request {
      user?: JwtPayload;
      /** How the current request was authenticated. */
      authVia?: 'bearer' | 'query' | 'media-cookie';
    }
  }
}

const configuredSecret = process.env.JWT_SECRET || '';
if (configuredSecret.length < 32 || configuredSecret === DEV_FALLBACK_SECRET
  || configuredSecret.startsWith('change-this') || configuredSecret.startsWith('generate-with')) {
  if (process.env.NODE_ENV === 'production' && !process.env.VITEST) {
    // Forging tokens is trivial with a known secret, so never run production like this.
    console.error('FATAL: JWT_SECRET is missing or set to a default value. Set a random 64+ character secret.');
    process.exit(1);
  } else {
    console.warn('WARNING: JWT_SECRET is not set to a strong random value (acceptable only for development).');
  }
}

function cleanPayload(payload: any): JwtPayload {
  const p = payload || {};
  const out: JwtPayload = { userId: p.userId, username: p.username, isAdmin: !!p.isAdmin };
  if (p.sid) out.sid = String(p.sid);
  return out;
}

/** Verified payload including the one-time `jti` (refresh tokens). */
export function verifyRefreshToken(token: string): (JwtPayload & { jti?: string }) | null {
  try {
    const decoded = jwt.verify(token, JWT_SECRET) as any;
    if (decoded?.type !== 'refresh' || !decoded.userId) return null;
    return { ...cleanPayload(decoded), jti: decoded.jti ? String(decoded.jti) : undefined };
  } catch {
    return null;
  }
}

/** Tokens bound to a session are rejected once it is revoked. Media tokens must be bound. */
async function sessionAllows(user: JwtPayload, type: TokenType): Promise<boolean> {
  if (!user.sid) return type === 'access'; // legacy access tokens expire within minutes
  return isSessionActive(user.sid);
}

/**
 * Verify a JWT and require it to be of the expected type.
 * Legacy tokens without a `type` claim are treated as access tokens.
 */
export function verifyTokenOfType(token: string, expected: TokenType): JwtPayload | null {
  try {
    const decoded = jwt.verify(token, JWT_SECRET) as any;
    const actual: TokenType = decoded?.type || 'access';
    if (actual !== expected) return null;
    if (!decoded.userId) return null;
    return cleanPayload(decoded);
  } catch {
    return null;
  }
}

export const verifyAccessToken = (token: string) => verifyTokenOfType(token, 'access');

function readCookie(cookieHeader: string | undefined, name: string): string {
  const raw = cookieHeader || '';
  const match = raw.split(';').map(s => s.trim()).find(c => c.startsWith(`${name}=`));
  return match ? decodeURIComponent(match.split('=').slice(1).join('=')) : '';
}

function bearerFrom(header: string | string[] | undefined): string {
  const h = Array.isArray(header) ? header[0] : header;
  if (!h) return '';
  const [scheme, value] = h.split(' ');
  return scheme && /^bearer$/i.test(scheme) && value ? value : '';
}

const isSafeMethod = (method?: string) => method === 'GET' || method === 'HEAD';

/**
 * Authenticate an Express request.
 *  - `Authorization: Bearer <access token>`: any method.
 *  - `?token=<access token>`: GET/HEAD only (needed by EventSource/<img>); redacted from logs.
 *  - media cookie: GET/HEAD only.
 * Refresh tokens and 2FA-pending tokens are never accepted here.
 */
export async function authenticateToken(req: Request, res: Response, next: NextFunction): Promise<void> {
  const bearer = bearerFrom(req.headers['authorization']);
  if (bearer) {
    const user = verifyAccessToken(bearer);
    if (!user || !(await sessionAllows(user, 'access'))) { res.status(401).json({ error: 'Invalid or expired token' }); return; }
    req.user = user;
    req.authVia = 'bearer';
    return next();
  }

  if (isSafeMethod(req.method)) {
    const q = req.query?.token;
    const queryToken = q ? String(Array.isArray(q) ? q[0] : q) : '';
    if (queryToken) {
      const user = verifyAccessToken(queryToken);
      if (!user || !(await sessionAllows(user, 'access'))) { res.status(401).json({ error: 'Invalid or expired token' }); return; }
      req.user = user;
      req.authVia = 'query';
      return next();
    }
    const mediaCookie = readCookie(req.headers['cookie'], MEDIA_COOKIE_NAME);
    if (mediaCookie) {
      const user = verifyTokenOfType(mediaCookie, 'media');
      if (user && await sessionAllows(user, 'media')) {
        req.user = user;
        req.authVia = 'media-cookie';
        return next();
      }
    }
  }

  res.status(401).json({ error: 'Authentication required' });
}

export const requireAuth = authenticateToken;
export const verifyToken = authenticateToken;

/**
 * Authenticate a WebSocket upgrade request (browsers cannot set headers on
 * WebSockets, so a `?token=` access token or the media cookie are accepted).
 */
export async function authenticateUpgradeRequest(req: IncomingMessage): Promise<JwtPayload | null> {
  const url = new URL(req.url || '', 'http://localhost');
  const token = bearerFrom(req.headers['authorization']) || url.searchParams.get('token') || '';
  if (token) {
    const user = verifyAccessToken(token);
    return user && await sessionAllows(user, 'access') ? user : null;
  }
  const mediaCookie = readCookie(req.headers['cookie'], MEDIA_COOKIE_NAME);
  const user = mediaCookie ? verifyTokenOfType(mediaCookie, 'media') : null;
  return user && await sessionAllows(user, 'media') ? user : null;
}

export function requireAdmin(req: Request, res: Response, next: NextFunction): void {
  if (!req.user?.isAdmin) { res.status(403).json({ error: 'Admin access required' }); return; }
  next();
}

export function generateToken(payload: JwtPayload): string {
  return jwt.sign({ ...cleanPayload(payload), type: 'access' }, JWT_SECRET, { expiresIn: JWT_ACCESS_EXPIRES_IN as any });
}

/** Short-lived token proving only that the password step of a 2FA login succeeded. */
export function generateTwoFactorPendingToken(payload: JwtPayload): string {
  return jwt.sign({ ...cleanPayload(payload), type: '2fa_pending' }, JWT_SECRET, { expiresIn: TWO_FACTOR_PENDING_EXPIRES_IN as any });
}

export function generateRefreshToken(payload: JwtPayload, jti: string = crypto.randomUUID()): string {
  return jwt.sign({ ...cleanPayload(payload), type: 'refresh', jti }, JWT_SECRET, { expiresIn: JWT_REFRESH_EXPIRES_IN as any });
}

function generateMediaToken(payload: JwtPayload): string {
  return jwt.sign({ ...cleanPayload(payload), type: 'media' }, JWT_SECRET, { expiresIn: JWT_REFRESH_EXPIRES_IN as any });
}

/**
 * Issue refresh + CSRF + media cookies for a session (payload.sid) and refresh jti.
 * Use services/login.ts (startLoginSession / refreshLoginSession) instead of calling this directly.
 */
export function setAuthCookies(res: Response, payload: JwtPayload, refreshJti: string): void {
  const clean = cleanPayload(payload);
  const csrfToken = crypto.randomBytes(32).toString('hex');
  const cookieBase = { secure: COOKIE_SECURE, sameSite: 'lax' as const, path: '/' };
  res.cookie(REFRESH_COOKIE_NAME, generateRefreshToken(clean, refreshJti), { ...cookieBase, httpOnly: true, maxAge: COOKIE_MAX_AGE_MS });
  res.cookie(MEDIA_COOKIE_NAME, generateMediaToken(clean), { ...cookieBase, httpOnly: true, maxAge: COOKIE_MAX_AGE_MS });
  res.cookie(CSRF_COOKIE_NAME, csrfToken, { ...cookieBase, httpOnly: false, maxAge: COOKIE_MAX_AGE_MS });
}

export function clearAuthCookies(res: Response): void {
  res.clearCookie(REFRESH_COOKIE_NAME, { path: '/' });
  res.clearCookie(MEDIA_COOKIE_NAME, { path: '/' });
  res.clearCookie(CSRF_COOKIE_NAME, { path: '/' });
}

export function getCsrfCookie(req: Request): string {
  return readCookie(req.headers['cookie'], CSRF_COOKIE_NAME);
}

export function getRefreshTokenCookie(req: Request): string {
  return readCookie(req.headers['cookie'], REFRESH_COOKIE_NAME);
}

export function csrfProtect(req: Request, res: Response, next: NextFunction): void {
  const cookieToken = getCsrfCookie(req);
  const headerToken = req.headers['x-csrf-token'] as string | undefined;
  if (!cookieToken || !headerToken || cookieToken.length !== headerToken.length
    || !crypto.timingSafeEqual(Buffer.from(cookieToken), Buffer.from(headerToken))) {
    res.status(403).json({ error: 'Invalid CSRF token' });
    return;
  }
  next();
}
