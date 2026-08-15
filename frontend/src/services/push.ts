import api from './api';
import { PushConfig, NotificationPreferences } from '../types';

async function getRegistration(): Promise<ServiceWorkerRegistration | undefined> {
  if (!('serviceWorker' in navigator)) return undefined;
  return navigator.serviceWorker.ready;
}

export async function getPushConfig(): Promise<PushConfig> {
  const { data } = await api.get('/push/config');
  return data;
}

export async function subscribePush(): Promise<boolean> {
  const reg = await getRegistration();
  if (!reg || !('PushManager' in window)) return false;
  const config = await getPushConfig();
  if (!config.enabled || !config.vapidPublicKey) return false;
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') return false;
  const sub = await reg.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: urlBase64ToUint8Array(config.vapidPublicKey) as any,
  });
  await api.post('/push/subscribe', { subscription: sub.toJSON() });
  return true;
}

export async function unsubscribePush(): Promise<void> {
  const reg = await getRegistration();
  const sub = await reg?.pushManager.getSubscription();
  if (sub) {
    await api.delete('/push/subscribe', { params: { endpoint: sub.endpoint } });
    await sub.unsubscribe();
  }
}

export async function getNotificationPreferences(): Promise<NotificationPreferences> {
  const { data } = await api.get('/push/preferences');
  return data;
}

export async function updateNotificationPreferences(prefs: Partial<NotificationPreferences>): Promise<NotificationPreferences> {
  const { data } = await api.put('/push/preferences', prefs);
  return data;
}

export async function sendTestNotification(): Promise<void> {
  await api.post('/push/test');
}

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = window.atob(base64);
  return Uint8Array.from(raw.split('').map(c => c.charCodeAt(0)));
}
