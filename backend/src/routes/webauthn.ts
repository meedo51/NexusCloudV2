import { Router, Request, Response } from 'express';
import { authenticateToken } from '../middleware/auth';
import {
  generateRegistrationOptions, verifyRegistration, getCredentials, deleteCredential,
  generateAuthenticationOptions, verifyAuthentication, isPasskeyEnabled,
} from '../services/webauthn';
import { setAuthCookies } from '../middleware/auth';
import { authIpLimiter, loginLimiter } from '../middleware/security';

const router = Router();

router.get('/config', (_req: Request, res: Response) => {
  res.json({ enabled: isPasskeyEnabled(), rpId: process.env.WEBAUTHN_RP_ID || 'cloud.s2u.me' });
});

router.post('/register-options', authenticateToken, async (req: Request, res: Response) => {
  try {
    const options = await generateRegistrationOptions(req.user!.userId, req.user!.username);
    res.json(options);
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Failed to generate registration options' });
  }
});

router.post('/register', authenticateToken, async (req: Request, res: Response) => {
  try {
    const result = await verifyRegistration(req.user!.userId, req.body);
    res.json(result);
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Failed to verify registration' });
  }
});

router.get('/credentials', authenticateToken, async (req: Request, res: Response) => {
  try {
    const creds = await getCredentials(req.user!.userId);
    res.json(creds);
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Failed to list credentials' });
  }
});

router.delete('/credentials/:id', authenticateToken, async (req: Request, res: Response) => {
  try {
    await deleteCredential(req.user!.userId, req.params.id as string);
    res.json({ message: 'Credential removed' });
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Failed to delete credential' });
  }
});

router.post('/auth-options', authIpLimiter, async (req: Request, res: Response) => {
  try {
    const { username } = req.body;
    if (!username) { res.status(400).json({ error: 'Username required' }); return; }
    const options = await generateAuthenticationOptions(username);
    res.json(options);
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Failed to generate authentication options' });
  }
});

router.post('/authenticate', authIpLimiter, loginLimiter, async (req: Request, res: Response) => {
  try {
    const { token, user } = await verifyAuthentication(req.body);
    setAuthCookies(res, { userId: user.id, username: user.username, isAdmin: user.isAdmin });
    res.json({ token, user });
  } catch (err: any) {
    res.status(401).json({ error: err.message || 'Authentication failed' });
  }
});

export default router;
