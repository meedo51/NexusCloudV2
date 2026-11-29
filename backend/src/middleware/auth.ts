import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import crypto from 'crypto';
import { JwtPayload } from '../types';

const JWT_SECRET = process.env.JWT_SECRET || 'nexuscloud-dev-secret-change-in-production';
export const JWT_ACCESS_EXPIRES_IN = process.env.JWT_ACCESS_EXPIRES_IN || '1h';
export const JWT_REFRESH_EXPIRES_IN = process.env.JWT_REFRESH_EXPIRES_IN || '30d';
export const REFRESH_COOKIE_NAME = 'nexuscloud_refresh';
export const CSRF_COOKIE_NAME = 'nexuscloud_csrf';
const COOKIE_SECURE = process.env.COOKIE_SECURE === 'true';

declare global {
  namespace Express {
    interface Request {
      user?: JwtPayload;
    }
  }
}

export function authenticateToken(req: Request, res: Response, next: NextFunction): void {
  const authHeader = req.headers['authorization'];
  let token = authHeader && authHeader.split(' ')[1];

  // If Authorization header is undefined, check query string for token
  if (!token && req.query?.token) {
    token = Array.isArray(req.query.token)
      ? String(req.query.token[0])
      : String(req.query.token);
  }

  if (!token) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }

  try {
    const decoded = jwt.verify(token, JWT_SECRET) as JwtPayload;
    req.user = decoded;
    // Migration/compatibility: if a valid bearer token arrives without the
    // new httpOnly refresh cookie, plant cookies now so the SPA can refresh
    // on subsequent requests instead of being forced to log in again.
    if (!req.cookies || !req.cookies[REFRESH_COOKIE_NAME]) {
      setAuthCookies(res, decoded);
    }
    next();
  } catch {
    res.status(401).json({ error: 'Invalid or expired token' });
  }
}

export const requireAuth = authenticateToken;
export const verifyToken = authenticateToken;

export function generateToken(payload: JwtPayload): string {
  const { exp, iat, ...clean } = payload as any;
  return jwt.sign(clean, JWT_SECRET, { expiresIn: JWT_ACCESS_EXPIRES_IN as any });
}

export function generateRefreshToken(payload: JwtPayload): string {
  const { exp, iat, ...clean } = payload as any;
  return jwt.sign({ ...clean, type: 'refresh', jti: crypto.randomUUID() }, JWT_SECRET, { expiresIn: JWT_REFRESH_EXPIRES_IN as any });
}

export function setAuthCookies(res: Response, payload: JwtPayload): void {
  const { exp, iat, ...clean } = payload as any;
  const refreshToken = generateRefreshToken(clean);
  const csrfToken = crypto.randomBytes(32).toString('hex');
  const cookieBase = {
    secure: COOKIE_SECURE,
    sameSite: 'lax' as const,
    path: '/',
  };
  res.cookie(REFRESH_COOKIE_NAME, refreshToken, { ...cookieBase, httpOnly: true, maxAge: 1000 * 60 * 60 * 24 * 30 });
  res.cookie(CSRF_COOKIE_NAME, csrfToken, { ...cookieBase, httpOnly: false, maxAge: 1000 * 60 * 60 * 24 * 30 });
}

export function clearAuthCookies(res: Response): void {
  res.clearCookie(REFRESH_COOKIE_NAME, { path: '/' });
  res.clearCookie(CSRF_COOKIE_NAME, { path: '/' });
}

export function getCsrfCookie(req: Request): string {
  const raw = req.headers['cookie'] || '';
  const match = raw.split(';').map(s => s.trim()).find(c => c.startsWith(`${CSRF_COOKIE_NAME}=`));
  return match ? decodeURIComponent(match.split('=').slice(1).join('=')) : '';
}

export function getRefreshTokenCookie(req: Request): string {
  const raw = req.headers['cookie'] || '';
  const match = raw.split(';').map(s => s.trim()).find(c => c.startsWith(`${REFRESH_COOKIE_NAME}=`));
  return match ? decodeURIComponent(match.split('=').slice(1).join('=')) : '';
}

export function csrfProtect(req: Request, res: Response, next: NextFunction): void {
  const cookieToken = getCsrfCookie(req);
  const headerToken = req.headers['x-csrf-token'] as string | undefined;
  if (!cookieToken || !headerToken || cookieToken !== headerToken) {
    res.status(403).json({ error: 'Invalid CSRF token' });
    return;
  }
  next();
}
