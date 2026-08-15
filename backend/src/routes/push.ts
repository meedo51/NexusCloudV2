import { Router, Request, Response } from 'express';
import { authenticateToken } from '../middleware/auth';
import {
  pushEnabled, saveSubscription, deleteSubscription, deleteAllSubscriptions,
  getNotificationPreferences, setNotificationPreferences, sendPush, NotificationPreferences,
} from '../services/push';

const router = Router();

router.get('/config', (_req: Request, res: Response) => {
  res.json({ enabled: pushEnabled, vapidPublicKey: process.env.VAPID_PUBLIC_KEY || '' });
});

router.post('/subscribe', authenticateToken, async (req: Request, res: Response) => {
  const { endpoint, p256dh, auth } = req.body?.subscription || req.body || {};
  if (!endpoint || !p256dh || !auth) {
    res.status(400).json({ error: 'Invalid push subscription' });
    return;
  }
  try {
    await saveSubscription(req.user!.userId, { endpoint, p256dh, auth }, String(req.headers['user-agent'] || ''));
    res.json({ message: 'Subscribed' });
  } catch (err) {
    res.status(500).json({ error: 'Failed to save subscription' });
  }
});

router.delete('/subscribe', authenticateToken, async (req: Request, res: Response) => {
  const { endpoint } = req.query as { endpoint?: string };
  try {
    if (endpoint) {
      await deleteSubscription(req.user!.userId, endpoint);
    } else {
      await deleteAllSubscriptions(req.user!.userId);
    }
    res.json({ message: 'Unsubscribed' });
  } catch (err) {
    res.status(500).json({ error: 'Failed to unsubscribe' });
  }
});

router.get('/preferences', authenticateToken, async (req: Request, res: Response) => {
  const prefs = await getNotificationPreferences(req.user!.userId);
  res.json(prefs);
});

router.put('/preferences', authenticateToken, async (req: Request, res: Response) => {
  const body = (req.body || {}) as Partial<NotificationPreferences>;
  const sanitized: Partial<NotificationPreferences> = {};
  for (const key of ['enabled', 'shareActivity', 'shareExpiration', 'uploadComplete', 'weeklySummary'] as const) {
    if (typeof body[key] === 'boolean') sanitized[key] = body[key];
  }
  const prefs = await setNotificationPreferences(req.user!.userId, sanitized);
  res.json(prefs);
});

router.post('/test', authenticateToken, async (req: Request, res: Response) => {
  try {
    await sendPush(req.user!.userId, 'shareActivity', {
      title: 'NexusCloud Push Test',
      body: 'Notifications are working!',
      url: '/',
      tag: 'test',
    });
    res.json({ message: 'Test notification sent' });
  } catch (err) {
    res.status(500).json({ error: 'Failed to send test notification' });
  }
});

export default router;
