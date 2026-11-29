import { Router, Request, Response, NextFunction } from 'express';
import { prepare } from '../database';
import { authenticateToken } from '../middleware/auth';
import * as storage from '../services/storage';
import { startDatabaseBackup, startUserExport, deleteBackup, backupSettings, BackupRow } from '../services/backups';

const router = Router();
router.use(authenticateToken);

const ADMIN_REQUIRE_MFA = process.env.ADMIN_REQUIRE_MFA !== 'false';

/** Same rule as the admin panel: admin in the database, and 2FA when required. */
async function requireAdmin(req: Request, res: Response, next: NextFunction): Promise<void> {
  const u = await prepare('SELECT isAdmin, two_factor_enabled FROM users WHERE id = $1').get(req.user!.userId) as any;
  if (!u?.isAdmin) { res.status(403).json({ error: 'Admin access required' }); return; }
  if (ADMIN_REQUIRE_MFA && !u.two_factor_enabled) { res.status(403).json({ error: 'Two-factor authentication must be enabled to access admin features', require2FA: true }); return; }
  next();
}

const toClient = (r: BackupRow) => ({
  id: r.id, filename: r.filename, size: Number(r.size || 0), type: r.type, status: r.status, scope: r.scope,
  fileId: r.fileId, error: r.error, createdAt: r.createdAt, completedAt: r.completedAt,
  downloadable: r.status === 'completed' && !!r.storagePath,
});

// ---------------- User data exports ----------------

router.get('/exports', async (req: Request, res: Response) => {
  const rows = await prepare(`SELECT * FROM system_backups WHERE userId = $1 AND scope = 'user_export' ORDER BY createdAt DESC LIMIT 50`).all(req.user!.userId) as BackupRow[];
  res.json(rows.map(toClient));
});

router.post('/exports', async (req: Request, res: Response) => {
  try {
    const { id } = await startUserExport(req.user!.userId);
    const row = await prepare('SELECT * FROM system_backups WHERE id = $1').get(id) as BackupRow;
    res.status(202).json(toClient(row));
  } catch (err: any) {
    res.status(err.status || 500).json({ error: err.message || 'Failed to start export' });
  }
});

router.get('/exports/:id/download', async (req: Request, res: Response) => {
  const row = await prepare(`SELECT * FROM system_backups WHERE id = $1 AND userId = $2 AND scope = 'user_export'`).get(req.params.id, req.user!.userId) as BackupRow | undefined;
  if (!row || !row.storagePath) { res.status(404).json({ error: 'Export not found' }); return; }
  const sent = await storage.sendObject(req, res, row.storagePath, { filename: row.filename, contentType: 'application/zip', disposition: 'attachment' });
  if (!sent) res.status(404).json({ error: 'Export file is no longer available' });
});

router.delete('/exports/:id', async (req: Request, res: Response) => {
  const row = await prepare(`SELECT * FROM system_backups WHERE id = $1 AND userId = $2 AND scope = 'user_export'`).get(req.params.id, req.user!.userId) as BackupRow | undefined;
  if (!row) { res.status(404).json({ error: 'Export not found' }); return; }
  if (row.status === 'running') { res.status(409).json({ error: 'Export is still running' }); return; }
  await deleteBackup(row); // a copy saved into the drive stays there as a normal file
  res.json({ success: true });
});

// ---------------- Database backups (admins) ----------------

router.get('/database', requireAdmin, async (_req: Request, res: Response) => {
  const rows = await prepare(`SELECT * FROM system_backups WHERE scope IN ('database', 'legacy') ORDER BY createdAt DESC LIMIT 100`).all() as BackupRow[];
  res.json({ settings: { ...backupSettings(), storage: storage.describeStorage().driver }, backups: rows.map(toClient) });
});

router.post('/database', requireAdmin, async (req: Request, res: Response) => {
  try {
    const { id } = await startDatabaseBackup(req.user!.userId, 'manual');
    const row = await prepare('SELECT * FROM system_backups WHERE id = $1').get(id) as BackupRow;
    res.status(202).json(toClient(row));
  } catch (err: any) {
    res.status(err.status || 500).json({ error: err.message || 'Failed to start backup' });
  }
});

router.get('/database/:id/download', requireAdmin, async (req: Request, res: Response) => {
  const row = await prepare(`SELECT * FROM system_backups WHERE id = $1 AND scope = 'database'`).get(req.params.id) as BackupRow | undefined;
  if (!row || !row.storagePath) { res.status(404).json({ error: 'Backup not found' }); return; }
  const sent = await storage.sendObject(req, res, row.storagePath, { filename: row.filename, contentType: 'application/octet-stream', disposition: 'attachment' });
  if (!sent) res.status(404).json({ error: 'Backup file is no longer available' });
});

router.delete('/database/:id', requireAdmin, async (req: Request, res: Response) => {
  const row = await prepare(`SELECT * FROM system_backups WHERE id = $1 AND scope IN ('database', 'legacy')`).get(req.params.id) as BackupRow | undefined;
  if (!row) { res.status(404).json({ error: 'Backup not found' }); return; }
  if (row.status === 'running') { res.status(409).json({ error: 'Backup is still running' }); return; }
  await deleteBackup(row);
  res.json({ success: true });
});

export default router;
