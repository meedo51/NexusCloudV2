import { Router, Request, Response } from 'express';
import { authenticateToken } from '../middleware/auth';
import {
  generateRegistrationOptions, verifyRegistration, getCredentials, deleteCredential, renameCredential,
  generateAuthenticationOptions, verifyAuthentication, isPasskeyEnabled, passkeyRpId, PasskeyError,
} from '../services/webauthn';
import { startLoginSession } from '../services/login';
import { authIpLimiter, loginLimiter, sensitiveActionLimiter } from '../middleware/security';
import { prepare, logActivity } from '../database';

const router = Router();

const fail = (res: Response, err: any, fallback: string) => {
  const status = err instanceof PasskeyError ? err.status : 500;
  if (!(err instanceof PasskeyError)) console.error('[passkey]', err);
  res.status(status).json({ error: err instanceof PasskeyError ? err.message : fallback });
};
const meta = (req: Request) => ({ ipAddress: String(req.ip || ''), userAgent: String(req.headers['user-agent'] || '') });

router.get('/config', (_req: Request, res: Response) => {
  res.json({ enabled: isPasskeyEnabled(), rpId: passkeyRpId });
});

router.post('/register-options', authenticateToken, sensitiveActionLimiter, async (req: Request, res: Response) => {
  try {
    const u = await prepare('SELECT username, displayName FROM users WHERE id = $?').get(req.user!.userId) as any;
    res.json(await generateRegistrationOptions(req.user!.userId, u?.username || req.user!.username, u?.displayName));
  } catch (err) { fail(res, err, 'Could not start passkey setup'); }
});

router.post('/register', authenticateToken, sensitiveActionLimiter, async (req: Request, res: Response) => {
  try {
    const result = await verifyRegistration(req.user!.userId, req.body?.challengeId, req.body?.response, String(req.headers['user-agent'] || ''));
    await logActivity({ userId: req.user!.userId, action: 'passkey_added', itemName: result.deviceName, ...meta(req) }).catch(() => {});
    res.json(result);
  } catch (err) { fail(res, err, 'Could not save the passkey'); }
});

router.get('/credentials', authenticateToken, async (req: Request, res: Response) => {
  try { res.json(await getCredentials(req.user!.userId)); } catch (err) { fail(res, err, 'Could not list passkeys'); }
});

router.patch('/credentials/:id', authenticateToken, async (req: Request, res: Response) => {
  try {
    const ok = await renameCredential(req.user!.userId, String(req.params.id), String(req.body?.name || ''));
    if (!ok) { res.status(404).json({ error: 'Passkey not found' }); return; }
    res.json({ message: 'Renamed' });
  } catch (err) { fail(res, err, 'Could not rename the passkey'); }
});

router.delete('/credentials/:id', authenticateToken, async (req: Request, res: Response) => {
  try {
    const ok = await deleteCredential(req.user!.userId, String(req.params.id));
    if (!ok) { res.status(404).json({ error: 'Passkey not found' }); return; }
    await logActivity({ userId: req.user!.userId, action: 'passkey_removed', ...meta(req) }).catch(() => {});
    res.json({ message: 'Passkey removed' });
  } catch (err) { fail(res, err, 'Could not remove the passkey'); }
});

router.post('/auth-options', authIpLimiter, async (_req: Request, res: Response) => {
  try { res.json(await generateAuthenticationOptions()); } catch (err) { fail(res, err, 'Could not start passkey sign-in'); }
});

router.post('/authenticate', authIpLimiter, loginLimiter, async (req: Request, res: Response) => {
  try {
    const { user } = await verifyAuthentication(req.body?.challengeId, req.body?.response);
    const token = await startLoginSession(req, res, user);
    await logActivity({ userId: user.id, action: 'login', details: { method: 'passkey' }, ...meta(req) }).catch(() => {});
    res.json({ token, user });
  } catch (err) { fail(res, err, 'Passkey sign-in failed'); }
});

export default router;
