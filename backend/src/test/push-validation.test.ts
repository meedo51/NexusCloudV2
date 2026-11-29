import { describe, it, expect } from 'vitest';
import crypto from 'crypto';
import { isAllowedPushEndpoint, isValidSubscriptionKeys, parseSubscription } from '../services/push';

const ecdh = crypto.createECDH('prime256v1'); ecdh.generateKeys();
const keys = { p256dh: ecdh.getPublicKey().toString('base64url'), auth: crypto.randomBytes(16).toString('base64url') };

describe('push subscription validation', () => {
  it('accepts the browser PushSubscription.toJSON() shape (regression: used to 400)', () => {
    const sub = parseSubscription({ subscription: { endpoint: 'https://fcm.googleapis.com/fcm/send/abc', expirationTime: null, keys } });
    expect(sub).toEqual({ endpoint: 'https://fcm.googleapis.com/fcm/send/abc', ...keys });
  });

  it('accepts the real push services', () => {
    for (const ep of [
      'https://fcm.googleapis.com/fcm/send/x',
      'https://updates.push.services.mozilla.com/wpush/v2/x',
      'https://web.push.apple.com/QGx',
      'https://db5p.notify.windows.com/w/?token=x',
    ]) expect(isAllowedPushEndpoint(ep)).toBe(true);
  });

  it('refuses anything else (no SSRF through push endpoints)', () => {
    for (const ep of [
      'http://fcm.googleapis.com/fcm/send/x',
      'https://fcm.googleapis.com:8443/x',
      'https://user:pw@fcm.googleapis.com/x',
      'https://169.254.169.254/latest/meta-data',
      'https://localhost/x',
      'https://evil.example.com/x',
      'https://push.apple.com.evil.example/x',
      'https://push.apple.com/x', // bare suffix is not a host Apple uses
      'not a url',
      42,
    ]) expect(isAllowedPushEndpoint(ep as any)).toBe(false);
  });

  it('checks the encryption key sizes', () => {
    expect(isValidSubscriptionKeys(keys.p256dh, keys.auth)).toBe(true);
    expect(isValidSubscriptionKeys('abc', keys.auth)).toBe(false);
    expect(isValidSubscriptionKeys(keys.p256dh, 'short')).toBe(false);
    expect(isValidSubscriptionKeys(keys.p256dh + '!', keys.auth)).toBe(false);
  });
});
