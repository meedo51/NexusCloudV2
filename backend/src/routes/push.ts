import { Router, Request, Response } from 'express';
import { authenticateToken } from '../middleware/auth';
import { authIpLimiter, sensitiveActionLimiter } from '../middleware/security';
import {
  pushEnabled, vapidPublicKey, parseSubscription, saveSubscription, replaceSubscription, hasSubscription,
  countSubscriptions, deleteSubscription, getNotificationPreferences, setNotificationPreferences,
  sendTestPush, NotificationPreferences, isAllowedPushEndpoint,
} from '../services/push';

const router = Router();

router.get('/config', (_req: Request, res: Response) => {
  res.json({ enabled: pushEnabled, vapidPublicKey });
});

/** Is this device (endpoint) subscribed for the signed-in user? */
router.get('/status', authenticateToken, async (req: Request, res: Response) => {
  const endpoint = typeof req.query.endpoint === 'string' ? req.query.endpoint : '';
  const [subscribed, devices] = await Promise.all([
    endpoint ? hasSubscription(req.user!.userId, endpoint) : Promise.resolve(false),
    countSubscriptions(req.user!.userId),
  ]);
  res.json({ subscribed, devices });
});

router.post('/subscribe', authenticateToken, async (req: Request, res: Response) => {
  if (!pushEnabled) { res.status(503).json({ error: 'Push notifications are not configured on the server' }); return; }
  const sub = parseSubscription(req.body);
  if (!sub) { res.status(400).json({ error: 'Invalid push subscription' }); return; }
  try {
    await saveSubscription(req.user!.userId, sub, String(req.headers['user-agent'] || ''));
    res.json({ message: 'Subscribed' });
  } catch {
    res.status(500).json({ error: 'Failed to save subscription' });
  }
});

/*
 * Called by the service worker when the browser rotates the subscription
 * (`pushsubscriptionchange`). There is no login token in the worker, so the old
 * endpoint (an unguessable URL only this browser and the server know) proves ownership.
 */
router.post('/resubscribe', authIpLimiter, async (req: Request, res: Response) => {
  const oldEndpoint = req.body?.oldEndpoint;
  const sub = parseSubscription(req.body?.subscription);
  if (!pushEnabled || !isAllowedPushEndpoint(oldEndpoint) || !sub) { res.status(400).json({ error: 'Invalid request' }); return; }
  const ok = await replaceSubscription(oldEndpoint, sub).catch(() => false);
  res.status(ok ? 200 : 404).json({ ok });
});

router.delete('/subscribe', authenticateToken, async (req: Request, res: Response) => {
  const endpoint = typeof req.query.endpoint === 'string' ? req.query.endpoint : '';
  if (!endpoint) { res.status(400).json({ error: 'endpoint is required' }); return; }
  try {
    await deleteSubscription(req.user!.userId, endpoint);
    res.json({ message: 'Unsubscribed' });
  } catch {
    res.status(500).json({ error: 'Failed to unsubscribe' });
  }
});

router.get('/preferences', authenticateToken, async (req: Request, res: Response) => {
  res.json(await getNotificationPreferences(req.user!.userId));
});

router.put('/preferences', authenticateToken, async (req: Request, res: Response) => {
  const body = (req.body || {}) as Partial<NotificationPreferences>;
  const sanitized: Partial<NotificationPreferences> = {};
  for (const key of ['enabled', 'shareActivity', 'shareExpiration', 'uploadComplete', 'weeklySummary'] as const) {
    if (typeof body[key] === 'boolean') sanitized[key] = body[key];
  }
  res.json(await setNotificationPreferences(req.user!.userId, sanitized));
});

router.post('/test', authenticateToken, sensitiveActionLimiter, async (req: Request, res: Response) => {
  try {
    const r = await sendTestPush(req.user!.userId);
    if (r.skipped === 'disabled') { res.status(503).json({ error: 'Push notifications are not configured on the server' }); return; }
    if (r.sent === 0) {
      res.status(409).json({ error: r.skipped === 'no-devices' ? 'No device is subscribed yet' : 'The notification could not be delivered', ...r });
      return;
    }
    res.json({ message: `Sent to ${r.sent} device${r.sent === 1 ? '' : 's'}`, ...r });
  } catch {
    res.status(500).json({ error: 'Failed to send test notification' });
  }
});

export default router;
