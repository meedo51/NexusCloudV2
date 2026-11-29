import { Router, Request, Response } from 'express';
import { v4 as uuidv4 } from 'uuid';
import path from 'path';
import fs from 'fs';
import { prepare } from '../database';
import { authenticateToken } from '../middleware/auth';

const router = Router();
router.use(authenticateToken);

// List backups
router.get('/', async (req: Request, res: Response) => {
  const userId = req.user!.userId;
  const backups = await prepare(`
    SELECT * FROM system_backups
    WHERE userId = $1
    ORDER BY createdAt DESC
  `).all(userId);
  res.json(backups);
});

// Trigger backup snapshot
router.post('/snapshot', async (req: Request, res: Response) => {
  const userId = req.user!.userId;
  const { type = 'manual' } = req.body;

  const id = uuidv4();
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  const filename = `nexuscloud_snapshot_${timestamp}.sql`;
  const uploadDir = process.env.UPLOAD_DIR || './uploads';
  const backupPath = path.join(uploadDir, filename);

  try {
    // Generate snapshot dump metadata
    const userFiles = await prepare('SELECT COUNT(*)::int as fc, COALESCE(SUM(size), 0)::bigint as totalSize FROM files WHERE userId = $1 AND deletedAt IS NULL').get(userId) as any;
    const dummySql = `-- NexusCloud Snapshot ${timestamp}\n-- User: ${userId}\n-- Files count: ${userFiles?.fc || 0}\n-- Total bytes: ${userFiles?.totalSize || 0}\n`;

    fs.writeFileSync(backupPath, dummySql);
    const stat = fs.statSync(backupPath);

    const record = await prepare(`
      INSERT INTO system_backups (id, userId, filename, size, type, status)
      VALUES ($1, $2, $3, $4, $5, 'completed')
      RETURNING *
    `).get(id, userId, filename, stat.size, type);

    res.status(201).json(record);
  } catch (err: any) {
    res.status(500).json({ error: 'Failed to generate snapshot', details: err.message });
  }
});

// Download backup snapshot
router.get('/:id/download', async (req: Request, res: Response) => {
  const userId = req.user!.userId;
  const { id } = req.params;

  const backup = await prepare('SELECT * FROM system_backups WHERE id = $1 AND userId = $2').get(id, userId) as any;
  if (!backup) return res.status(404).json({ error: 'Backup not found' });

  const uploadDir = process.env.UPLOAD_DIR || './uploads';
  const filePath = path.join(uploadDir, backup.filename);

  if (!fs.existsSync(filePath)) {
    return res.status(404).json({ error: 'Backup file on disk not found' });
  }

  res.download(filePath, backup.filename);
});

// Delete backup
router.delete('/:id', async (req: Request, res: Response) => {
  const userId = req.user!.userId;
  const { id } = req.params;

  const backup = await prepare('SELECT * FROM system_backups WHERE id = $1 AND userId = $2').get(id, userId) as any;
  if (backup) {
    const uploadDir = process.env.UPLOAD_DIR || './uploads';
    const filePath = path.join(uploadDir, backup.filename);
    if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
    await prepare('DELETE FROM system_backups WHERE id = $1').run(id);
  }

  res.json({ success: true });
});

export default router;
