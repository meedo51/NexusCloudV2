import rateLimit from 'express-rate-limit';
import net from 'net';
import type { Request } from 'express';

/** Normalise an IP for rate-limit keys; IPv6 clients are grouped by /64 so they cannot rotate addresses. */
export function ipKeyGenerator(ip: string): string {
  const v = (ip || '').replace(/^::ffff:/, '');
  if (net.isIPv6(v)) {
    const full = v.includes('::')
      ? (() => { const [a, b] = v.split('::'); const ha = a ? a.split(':') : []; const hb = b ? b.split(':') : []; return [...ha, ...Array(8 - ha.length - hb.length).fill('0'), ...hb]; })()
      : v.split(':');
    return full.slice(0, 4).join(':') + '::/64';
  }
  return v || 'unknown';
}

const testMode = !!process.env.VITEST;
const max = (n: number) => (testMode ? Number(process.env.TEST_RATE_LIMIT_MAX || 10000) : n);

function usernameKey(req: Request): string {
  const ip = ipKeyGenerator(req.ip || '');
  const u = typeof req.body?.username === 'string' ? req.body.username.toLowerCase().slice(0, 128) : '';
  return `${ip}|${u}`;
}

/** Failed login attempts per IP+username (successful logins are not counted). */
export const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: max(10),
  skipSuccessfulRequests: true,
  keyGenerator: usernameKey,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: 'Too many login attempts. Please wait 15 minutes and try again.' },
});

/** Overall auth traffic per IP (login, register, refresh, passkeys, 2FA). */
export const authIpLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: max(100),
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: 'Too many requests. Please try again later.' },
});

/** Sensitive authenticated actions that verify a password or TOTP code. */
export const sensitiveActionLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: max(10),
  skipSuccessfulRequests: true,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: 'Too many attempts. Please wait and try again.' },
});

export const registerLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: max(10),
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: 'Too many accounts created from this address. Please try again later.' },
});

export const shareLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: max(300),
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: 'Too many requests, please try again later' },
});

/** Wrong share passwords per IP+share token. */
export const sharePasswordLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: max(20),
  skipSuccessfulRequests: true,
  keyGenerator: (req) => `${ipKeyGenerator(req.ip || '')}|${req.params?.token || ''}`,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: 'Too many password attempts for this share. Please wait and try again.' },
});

export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_LENGTH = 256;

/** Returns an error message, or null when the password meets policy. */
export function validatePasswordPolicy(password: unknown): string | null {
  if (typeof password !== 'string') return 'Password is required';
  if (password.length < PASSWORD_MIN_LENGTH) return `Password must be at least ${PASSWORD_MIN_LENGTH} characters`;
  if (password.length > PASSWORD_MAX_LENGTH) return `Password must be at most ${PASSWORD_MAX_LENGTH} characters`;
  if (/^(.)\1+$/.test(password)) return 'Password is too simple';
  return null;
}

const SENSITIVE_QUERY_PARAMS = /([?&](?:token|password|access|access_token|sharePassword)=)[^&#\s]*/gi;

/** Strip credentials from a URL before logging it. */
export function redactUrl(url: string): string {
  return url.replace(SENSITIVE_QUERY_PARAMS, '$1[REDACTED]');
}

/**
 * `trust proxy` setting. Trust only loopback / private-network hops (host
 * nginx -> frontend nginx container -> backend), so a client cannot spoof its
 * IP via X-Forwarded-For. Override with TRUST_PROXY (e.g. a hop count).
 */
export function trustProxySetting(): string | number | boolean {
  const v = process.env.TRUST_PROXY;
  if (!v) return 'loopback, linklocal, uniquelocal';
  if (/^\d+$/.test(v)) return parseInt(v, 10);
  if (v === 'true') return true;
  if (v === 'false') return false;
  return v;
}
