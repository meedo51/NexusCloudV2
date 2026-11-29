import webpush from 'web-push';
import { prepare } from '../database';

const VAPID_PUBLIC_KEY = (process.env.VAPID_PUBLIC_KEY || '').trim();
const VAPID_PRIVATE_KEY = (process.env.VAPID_PRIVATE_KEY || '').trim();
const VAPID_SUBJECT = (process.env.VAPID_SUBJECT || 'mailto:admin@example.com').trim();

function initVapid(): boolean {
  if (!VAPID_PUBLIC_KEY || !VAPID_PRIVATE_KEY) return false;
  try {
    webpush.setVapidDetails(VAPID_SUBJECT, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY);
    return true;
  } catch (err: any) {
    console.error('[push] Invalid VAPID configuration, push disabled:', err?.message);
    return false;
  }
}

export const pushEnabled = initVapid();
export const vapidPublicKey = pushEnabled ? VAPID_PUBLIC_KEY : '';

export interface PushNotificationPayload {
  title: string;
  body: string;
  url?: string;
  tag?: string;
  icon?: string;
}

export interface NotificationPreferences {
  enabled: boolean;
  shareActivity: boolean;
  shareExpiration: boolean;
  uploadComplete: boolean;
  weeklySummary: boolean;
}

export type PushCategory = 'shareActivity' | 'shareExpiration' | 'uploadComplete' | 'weeklySummary';

const DEFAULT_PREFS: NotificationPreferences = {
  enabled: true,
  shareActivity: true,
  shareExpiration: true,
  uploadComplete: true,
  weeklySummary: false,
};

/** How long the push service should keep trying to deliver each kind of alert. */
const TTL_SECONDS: Record<PushCategory | 'test', number> = {
  shareActivity: 6 * 3600,
  shareExpiration: 12 * 3600,
  uploadComplete: 6 * 3600,
  weeklySummary: 2 * 86400,
  test: 600,
};

const MAX_SUBSCRIPTIONS_PER_USER = 20;

/*
 * Browsers hand out endpoints on their vendor's push service. Only those hosts are
 * accepted, so a user cannot make the server send requests to arbitrary or internal
 * addresses (SSRF). Extra hosts can be allowed with PUSH_ALLOWED_HOSTS (comma list).
 */
const DEFAULT_PUSH_HOSTS = [
  'fcm.googleapis.com',            // Chrome, Edge (Chromium), Opera, Brave, Samsung
  'android.googleapis.com',
  'updates.push.services.mozilla.com', // Firefox
  'push.services.mozilla.com',
  '.push.apple.com',               // Safari / iOS (web.push.apple.com)
  '.notify.windows.com',           // legacy Edge / Windows
];
const PUSH_HOSTS = [
  ...DEFAULT_PUSH_HOSTS,
  ...(process.env.PUSH_ALLOWED_HOSTS || '').split(',').map(h => h.trim().toLowerCase()).filter(Boolean),
];

export function isAllowedPushEndpoint(endpoint: unknown): endpoint is string {
  if (typeof endpoint !== 'string' || endpoint.length > 2048) return false;
  let url: URL;
  try { url = new URL(endpoint); } catch { return false; }
  if (url.protocol !== 'https:' || url.username || url.password || (url.port && url.port !== '443')) return false;
  const host = url.hostname.toLowerCase();
  return PUSH_HOSTS.some(h => (h.startsWith('.') ? host.endsWith(h) && host.length > h.length : host === h));
}

const B64URL = /^[A-Za-z0-9_-]+={0,2}$/;
function b64Len(s: string): number {
  return Buffer.from(s.replace(/=+$/, ''), 'base64url').length;
}
/** p256dh is an uncompressed P-256 public key (65 bytes); auth is a 16-byte secret. */
export function isValidSubscriptionKeys(p256dh: unknown, auth: unknown): boolean {
  return typeof p256dh === 'string' && typeof auth === 'string'
    && B64URL.test(p256dh) && B64URL.test(auth)
    && b64Len(p256dh) === 65 && b64Len(auth) === 16;
}

/** Accepts the browser's PushSubscription.toJSON() shape or a flat { endpoint, p256dh, auth }. */
export function parseSubscription(body: any): { endpoint: string; p256dh: string; auth: string } | null {
  const src = body?.subscription ?? body ?? {};
  const endpoint = src.endpoint;
  const p256dh = src.keys?.p256dh ?? src.p256dh;
  const auth = src.keys?.auth ?? src.auth;
  if (!isAllowedPushEndpoint(endpoint) || !isValidSubscriptionKeys(p256dh, auth)) return null;
  return { endpoint, p256dh, auth };
}

export async function getNotificationPreferences(userId: string): Promise<NotificationPreferences> {
  const row = await prepare('SELECT * FROM notification_preferences WHERE userId = $?').get(userId) as any;
  if (!row) return { ...DEFAULT_PREFS };
  const pick = (k: keyof NotificationPreferences) => {
    const v = row[k] ?? row[k.toLowerCase()];
    return typeof v === 'boolean' ? v : DEFAULT_PREFS[k];
  };
  return {
    enabled: pick('enabled'),
    shareActivity: pick('shareActivity'),
    shareExpiration: pick('shareExpiration'),
    uploadComplete: pick('uploadComplete'),
    weeklySummary: pick('weeklySummary'),
  };
}

export async function setNotificationPreferences(userId: string, prefs: Partial<NotificationPreferences>): Promise<NotificationPreferences> {
  const current = await getNotificationPreferences(userId);
  const merged = { ...current, ...prefs };
  await prepare(`
    INSERT INTO notification_preferences (userId, enabled, shareActivity, shareExpiration, uploadComplete, weeklySummary, updatedAt)
    VALUES ($?, $?, $?, $?, $?, $?, NOW())
    ON CONFLICT (userId) DO UPDATE SET
      enabled = $?, shareActivity = $?, shareExpiration = $?, uploadComplete = $?, weeklySummary = $?, updatedAt = NOW()
  `).run(
    userId, merged.enabled, merged.shareActivity, merged.shareExpiration, merged.uploadComplete, merged.weeklySummary,
    merged.enabled, merged.shareActivity, merged.shareExpiration, merged.uploadComplete, merged.weeklySummary
  );
  return merged;
}

export async function saveSubscription(userId: string, subscription: { endpoint: string; p256dh: string; auth: string }, userAgent = ''): Promise<void> {
  // A browser has one endpoint. If another account signed in on this device before,
  // its subscription must go, or that account's alerts would show up here.
  await prepare('DELETE FROM push_subscriptions WHERE endpoint = $? AND userId <> $?').run(subscription.endpoint, userId);
  await prepare(`
    INSERT INTO push_subscriptions (userId, endpoint, p256dh, auth, userAgent)
    VALUES ($?, $?, $?, $?, $?)
    ON CONFLICT (userId, endpoint) DO UPDATE SET p256dh = $?, auth = $?, userAgent = $?
  `).run(userId, subscription.endpoint, subscription.p256dh, subscription.auth, userAgent.slice(0, 512), subscription.p256dh, subscription.auth, userAgent.slice(0, 512));
  // Keep the newest devices only.
  await prepare(`
    DELETE FROM push_subscriptions WHERE userId = $? AND id NOT IN (
      SELECT id FROM push_subscriptions WHERE userId = $? ORDER BY createdAt DESC LIMIT ${MAX_SUBSCRIPTIONS_PER_USER}
    )`).run(userId, userId);
}

/** Swap an endpoint the browser rotated (service worker `pushsubscriptionchange`). */
export async function replaceSubscription(oldEndpoint: string, sub: { endpoint: string; p256dh: string; auth: string }): Promise<boolean> {
  const row = await prepare('SELECT userId FROM push_subscriptions WHERE endpoint = $?').get(oldEndpoint) as { userId: string } | undefined;
  if (!row) return false;
  await prepare('DELETE FROM push_subscriptions WHERE endpoint = $?').run(oldEndpoint);
  await saveSubscription(row.userId, sub, 'renewed by service worker');
  return true;
}

export async function hasSubscription(userId: string, endpoint: string): Promise<boolean> {
  return Boolean(await prepare('SELECT 1 FROM push_subscriptions WHERE userId = $? AND endpoint = $?').get(userId, endpoint));
}

export async function countSubscriptions(userId: string): Promise<number> {
  const row = await prepare('SELECT COUNT(*)::int AS c FROM push_subscriptions WHERE userId = $?').get(userId) as any;
  return Number(row?.c) || 0;
}

export async function deleteSubscription(userId: string, endpoint: string): Promise<void> {
  await prepare('DELETE FROM push_subscriptions WHERE userId = $? AND endpoint = $?').run(userId, endpoint);
}

export async function deleteAllSubscriptions(userId: string): Promise<void> {
  await prepare('DELETE FROM push_subscriptions WHERE userId = $?').run(userId);
}

export interface PushResult { sent: number; failed: number; removed: number; skipped?: 'disabled' | 'preference' | 'no-devices' | 'throttled' }

/** Only same-site paths may be opened from a notification. */
function safeUrl(url?: string): string {
  return typeof url === 'string' && url.startsWith('/') && !url.startsWith('//') ? url : '/';
}

async function deliver(userId: string, ttlKey: PushCategory | 'test', payload: PushNotificationPayload, tag: string): Promise<PushResult> {
  const subs = await prepare('SELECT endpoint, p256dh, auth FROM push_subscriptions WHERE userId = $?').all(userId) as any[];
  if (subs.length === 0) return { sent: 0, failed: 0, removed: 0, skipped: 'no-devices' };

  const body = JSON.stringify({
    title: String(payload.title).slice(0, 120),
    body: String(payload.body).slice(0, 400),
    tag,
    icon: payload.icon || '/icons/icon-192.png',
    badge: '/icons/icon-192.png',
    data: { url: safeUrl(payload.url), tag },
  });

  const results = await Promise.allSettled(subs.map(sub => webpush.sendNotification(
    { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
    body,
    { TTL: TTL_SECONDS[ttlKey], urgency: ttlKey === 'weeklySummary' ? 'low' : 'normal', timeout: 10_000, topic: tag.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 32) || undefined },
  )));

  let sent = 0, failed = 0, removed = 0;
  for (let i = 0; i < subs.length; i++) {
    const r = results[i];
    if (r.status === 'fulfilled') {
      sent++;
      await prepare('UPDATE push_subscriptions SET lastSuccessAt = NOW() WHERE userId = $? AND endpoint = $?').run(userId, subs[i].endpoint).catch(() => {});
      continue;
    }
    failed++;
    const status = (r.reason as any)?.statusCode;
    // 404/410: the browser dropped the subscription. 403/401: it was created with other VAPID keys.
    if ([401, 403, 404, 410].includes(status)) {
      await prepare('DELETE FROM push_subscriptions WHERE userId = $? AND endpoint = $?').run(userId, subs[i].endpoint);
      removed++;
    } else {
      console.warn(`[push] delivery failed (${status ?? 'network'}):`, String((r.reason as any)?.body || (r.reason as any)?.message || '').slice(0, 200));
    }
  }
  return { sent, failed, removed };
}

/** Send an alert to every device of the user, respecting their notification settings. */
export async function sendPush(userId: string, category: PushCategory, payload: PushNotificationPayload): Promise<PushResult> {
  if (!pushEnabled) return { sent: 0, failed: 0, removed: 0, skipped: 'disabled' };
  const prefs = await getNotificationPreferences(userId);
  if (!prefs.enabled || !prefs[category]) return { sent: 0, failed: 0, removed: 0, skipped: 'preference' };
  return deliver(userId, category, payload, payload.tag || category);
}

/** Test alert from the settings page: ignores category settings, reports what happened. */
export async function sendTestPush(userId: string): Promise<PushResult> {
  if (!pushEnabled) return { sent: 0, failed: 0, removed: 0, skipped: 'disabled' };
  return deliver(userId, 'test', { title: 'NexusCloud', body: 'Notifications are working on this device.', url: '/profile' }, 'test');
}

// At most one alert per key in the window (e.g. one "someone downloaded" per share
// every 15 minutes), so a streamed video or a big batch does not flood the user.
const recent = new Map<string, number>();
export async function sendPushThrottled(key: string, windowMs: number, userId: string, category: PushCategory, payload: PushNotificationPayload): Promise<PushResult> {
  const now = Date.now();
  const last = recent.get(key);
  if (last && now - last < windowMs) return { sent: 0, failed: 0, removed: 0, skipped: 'throttled' };
  recent.set(key, now);
  if (recent.size > 5000) {
    for (const [k, t] of recent) if (now - t > 3600_000) recent.delete(k);
  }
  return sendPush(userId, category, payload);
}
