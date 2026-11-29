import api from './api';
import { PushConfig, NotificationPreferences } from '../types';

export type PushSupport =
  | 'supported'
  | 'unsupported'      // browser has no Web Push
  | 'ios-needs-install' // iPhone/iPad: works only from the Home Screen app (iOS 16.4+)
  | 'insecure';        // not HTTPS

const isIOS = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isStandalone = () => window.matchMedia?.('(display-mode: standalone)').matches || (navigator as any).standalone === true;

export function getPushSupport(): PushSupport {
  if (typeof window === 'undefined') return 'unsupported';
  if (!window.isSecureContext) return 'insecure';
  if ('serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window) return 'supported';
  if (isIOS() && !isStandalone()) return 'ios-needs-install';
  return 'unsupported';
}

async function getRegistration(timeoutMs = 8000): Promise<ServiceWorkerRegistration | undefined> {
  if (!('serviceWorker' in navigator)) return undefined;
  // `ready` never settles when no service worker is registered (e.g. dev mode).
  return Promise.race([
    navigator.serviceWorker.ready,
    new Promise<undefined>(resolve => setTimeout(() => resolve(undefined), timeoutMs)),
  ]);
}

let configCache: Promise<PushConfig> | null = null;
export function getPushConfig(): Promise<PushConfig> {
  if (!configCache) configCache = api.get('/push/config').then(r => r.data).catch(err => { configCache = null; throw err; });
  return configCache;
}

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = window.atob(base64);
  return Uint8Array.from(raw, c => c.charCodeAt(0));
}

function sameKey(sub: PushSubscription, vapidKey: string): boolean {
  const current = sub.options?.applicationServerKey;
  if (!current) return true; // older browsers do not expose it
  const a = new Uint8Array(current);
  const b = urlBase64ToUint8Array(vapidKey);
  return a.length === b.length && a.every((v, i) => v === b[i]);
}

async function sendToServer(sub: PushSubscription): Promise<void> {
  // toJSON() gives { endpoint, keys: { p256dh, auth } }, which the server expects.
  await api.post('/push/subscribe', { subscription: sub.toJSON() });
}

export interface DevicePushState {
  support: PushSupport;
  serverEnabled: boolean;
  permission: NotificationPermission | 'unsupported';
  /** This browser has a push subscription that the server knows for this account. */
  subscribed: boolean;
  devices: number;
}

export async function getDevicePushState(): Promise<DevicePushState> {
  const support = getPushSupport();
  const base: DevicePushState = { support, serverEnabled: false, permission: 'unsupported', subscribed: false, devices: 0 };
  const config = await getPushConfig().catch(() => null);
  base.serverEnabled = Boolean(config?.enabled && config.vapidPublicKey);
  if (support !== 'supported') return base;
  base.permission = Notification.permission;
  const reg = await getRegistration();
  const sub = await reg?.pushManager.getSubscription().catch(() => null);
  const { data } = await api.get('/push/status', { params: sub ? { endpoint: sub.endpoint } : {} });
  return { ...base, subscribed: Boolean(sub && data.subscribed && base.permission === 'granted'), devices: Number(data.devices) || 0 };
}

export class PushError extends Error {}

/** Ask for permission (must run from a click) and register this device. */
export async function subscribePush(): Promise<void> {
  const support = getPushSupport();
  if (support === 'ios-needs-install') throw new PushError('On iPhone and iPad, add NexusCloud to your Home Screen first (Share → Add to Home Screen), then turn notifications on from there.');
  if (support !== 'supported') throw new PushError('This browser does not support push notifications.');
  const config = await getPushConfig();
  if (!config.enabled || !config.vapidPublicKey) throw new PushError('Push notifications are not set up on the server.');

  const perm = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
  if (perm === 'denied') throw new PushError('Notifications are blocked for this site. Allow them in your browser\'s site settings, then try again.');
  if (perm !== 'granted') throw new PushError('Notification permission was not granted.');

  const reg = await getRegistration();
  if (!reg) throw new PushError('The app\'s background service is not running yet. Reload the page and try again.');

  let sub = await reg.pushManager.getSubscription();
  if (sub && !sameKey(sub, config.vapidPublicKey)) { await sub.unsubscribe().catch(() => {}); sub = null; }
  if (!sub) {
    try {
      sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(config.vapidPublicKey) as BufferSource });
    } catch (err: any) {
      throw new PushError(`Your browser could not register for notifications${err?.message ? ` (${err.message})` : ''}.`);
    }
  }
  await sendToServer(sub);
}

/** Stop notifications on this device. */
export async function unsubscribePush(): Promise<void> {
  const reg = await getRegistration();
  const sub = await reg?.pushManager.getSubscription().catch(() => null);
  if (!sub) return;
  await api.delete('/push/subscribe', { params: { endpoint: sub.endpoint } }).catch(() => {});
  await sub.unsubscribe().catch(() => {});
}

/**
 * After sign-in / app start: if this browser already has permission and a
 * subscription, make sure the server has it for the current account (renews keys
 * that changed, recovers subscriptions lost on the server). Never prompts.
 */
export async function syncPushSubscription(): Promise<void> {
  try {
    if (getPushSupport() !== 'supported' || Notification.permission !== 'granted') return;
    const config = await getPushConfig();
    if (!config.enabled || !config.vapidPublicKey) return;
    const reg = await getRegistration(4000);
    let sub = await reg?.pushManager.getSubscription();
    if (!reg || !sub) return;
    if (!sameKey(sub, config.vapidPublicKey)) {
      await sub.unsubscribe().catch(() => {});
      sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(config.vapidPublicKey) as BufferSource });
    }
    await sendToServer(sub);
  } catch { /* best effort */ }
}

/** Sign-out: this browser must not keep receiving the previous account's alerts. */
export async function unsubscribePushOnLogout(): Promise<void> {
  try {
    if (getPushSupport() !== 'supported') return;
    await Promise.race([unsubscribePush(), new Promise(r => setTimeout(r, 3000))]);
  } catch { /* best effort */ }
}

export async function getNotificationPreferences(): Promise<NotificationPreferences> {
  const { data } = await api.get('/push/preferences');
  return data;
}

export async function updateNotificationPreferences(prefs: Partial<NotificationPreferences>): Promise<NotificationPreferences> {
  const { data } = await api.put('/push/preferences', prefs);
  return data;
}

export interface PushReceipt { tag: string | null; shown: boolean; error: string | null; permission: string }

/** Resolves when the service worker reports a received push (optionally with a tag), or null after the timeout. */
export function waitForPushReceipt(tag: string | null, timeoutMs = 12000): Promise<PushReceipt | null> {
  return new Promise(resolve => {
    if (!('serviceWorker' in navigator)) { resolve(null); return; }
    const onMessage = (e: MessageEvent) => {
      const d = e.data;
      if (d?.type === 'PUSH_RECEIVED' && (!tag || d.tag === tag)) { cleanup(); resolve(d as PushReceipt); }
    };
    const timer = setTimeout(() => { cleanup(); resolve(null); }, timeoutMs);
    const cleanup = () => { clearTimeout(timer); navigator.serviceWorker.removeEventListener('message', onMessage); };
    navigator.serviceWorker.addEventListener('message', onMessage);
  });
}

export type DeviceOS = 'windows' | 'mac' | 'android' | 'ios' | 'linux' | 'other';
export function detectOS(): DeviceOS {
  const ua = navigator.userAgent;
  if (/Android/.test(ua)) return 'android';
  if (/iPhone|iPad|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) return 'ios';
  if (/Windows/.test(ua)) return 'windows';
  if (/Mac OS X|Macintosh/.test(ua)) return 'mac';
  if (/Linux|CrOS/.test(ua)) return 'linux';
  return 'other';
}

export async function sendTestNotification(): Promise<string> {
  const { data } = await api.post('/push/test');
  return data.message as string;
}
