import webpush from 'web-push';
import { prepare } from '../database';

const VAPID_PUBLIC_KEY = process.env.VAPID_PUBLIC_KEY || '';
const VAPID_PRIVATE_KEY = process.env.VAPID_PRIVATE_KEY || '';
const VAPID_SUBJECT = process.env.VAPID_SUBJECT || 'mailto:admin@s2u.me';

export const pushEnabled = Boolean(VAPID_PUBLIC_KEY && VAPID_PRIVATE_KEY);

if (pushEnabled) {
  webpush.setVapidDetails(VAPID_SUBJECT, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY);
}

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

const DEFAULT_PREFS: NotificationPreferences = {
  enabled: true,
  shareActivity: true,
  shareExpiration: true,
  uploadComplete: true,
  weeklySummary: false,
};

export async function getNotificationPreferences(userId: string): Promise<NotificationPreferences> {
  const row = await prepare('SELECT * FROM notification_preferences WHERE userId = $?').get(userId) as any;
  if (!row) return { ...DEFAULT_PREFS };
  return {
    enabled: row.enabled,
    shareActivity: row.shareActivity,
    shareExpiration: row.shareExpiration,
    uploadComplete: row.uploadComplete,
    weeklySummary: row.weeklySummary,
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
  await prepare(`
    INSERT INTO push_subscriptions (userId, endpoint, p256dh, auth, userAgent)
    VALUES ($?, $?, $?, $?, $?)
    ON CONFLICT (userId, endpoint) DO UPDATE SET p256dh = $?, auth = $?, userAgent = $?
  `).run(userId, subscription.endpoint, subscription.p256dh, subscription.auth, userAgent, subscription.p256dh, subscription.auth, userAgent);
}

export async function deleteSubscription(userId: string, endpoint: string): Promise<void> {
  await prepare('DELETE FROM push_subscriptions WHERE userId = $? AND endpoint = $?').run(userId, endpoint);
}

export async function deleteAllSubscriptions(userId: string): Promise<void> {
  await prepare('DELETE FROM push_subscriptions WHERE userId = $?').run(userId);
}

export type PushCategory = 'shareActivity' | 'shareExpiration' | 'uploadComplete' | 'weeklySummary';

export async function sendPush(userId: string, category: PushCategory, payload: PushNotificationPayload): Promise<void> {
  if (!pushEnabled) return;
  const prefs = await getNotificationPreferences(userId);
  if (!prefs.enabled || !prefs[category]) return;

  const subs = await prepare('SELECT endpoint, p256dh, auth FROM push_subscriptions WHERE userId = $?').all(userId) as any[];
  if (subs.length === 0) return;

  const notification = {
    title: payload.title,
    body: payload.body,
    data: { url: payload.url || '/', tag: payload.tag || category },
    tag: payload.tag || category,
    icon: payload.icon || '/icons/icon-192.png',
    badge: '/icons/icon-192.png',
    renotify: true,
  };

  const results = await Promise.allSettled(
    subs.map(sub => webpush.sendNotification(
      { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
      JSON.stringify(notification)
    ))
  );

  // Clean up stale subscriptions (410 Gone / 404 Not Found)
  const staleEndpoints: string[] = [];
  subs.forEach((sub, i) => {
    const r = results[i];
    if (r.status === 'rejected') {
      const status = (r.reason as any)?.statusCode;
      if (status === 410 || status === 404) staleEndpoints.push(sub.endpoint);
    }
  });
  if (staleEndpoints.length > 0) {
    for (const ep of staleEndpoints) {
      await prepare('DELETE FROM push_subscriptions WHERE userId = $? AND endpoint = $?').run(userId, ep);
    }
  }
}
