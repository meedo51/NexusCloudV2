import { Router, Request, Response } from 'express';
import { v4 as uuidv4 } from 'uuid';
import bcrypt from 'bcryptjs';
import path from 'path';
import fs from 'fs';
import { prepare, logActivity, isFileTypeAllowed, checkQuota, recalculateUsedStorage } from '../database';
import { sharePasswordLimiter } from '../middleware/security';
import * as storage from '../services/storage';
import archiver from 'archiver';
import { authenticateToken } from '../middleware/auth';
import { fixOriginalName, fileFilter } from '../middleware/upload';
import { triggerAutomations } from './automations';
import { FileEntry, ShareLink } from '../types';

const router = Router();
const UPLOAD_DIR_PATH = process.env.UPLOAD_DIR || path.join(process.cwd(), 'uploads');

function generateToken(): string {
  return uuidv4().replace(/-/g, '') + uuidv4().replace(/-/g, '');
}


/**
 * Share passwords travel in the `X-Share-Password` header (never the URL, so
 * they do not end up in proxy/access logs or browser history).
 */
function sharePasswordFrom(req: Request): string | undefined {
  const h = req.headers['x-share-password'];
  const v = Array.isArray(h) ? h[0] : h;
  if (!v) return undefined;
  try { return decodeURIComponent(String(v)); } catch { return String(v); }
}

async function verifyShareAccess(token: string, password: string | undefined): Promise<{ share: ShareLink; error?: { status: number; message: string } }> {
  const share = await prepare('SELECT * FROM share_links WHERE token = $?').get(token) as any;
  if (!share) return { share: null!, error: { status: 404, message: 'Share link not found' } };
  if (share.expiresAt && new Date(share.expiresAt) < new Date()) return { share, error: { status: 410, message: 'Share link has expired' } };
  if (share.maxDownloads && share.maxDownloads > 0 && share.downloads >= share.maxDownloads) {
    return { share, error: { status: 410, message: 'Share link download limit reached' } };
  }
  if (share.passwordHash) {
    if (!password) return { share, error: { status: 403, message: 'Password required' } };
    if (!await bcrypt.compare(password, share.passwordHash)) return { share, error: { status: 403, message: 'Invalid password' } };
  }
  return { share };
}

router.post('/', authenticateToken, async (req: Request, res: Response) => {
  const {
    fileId, password, expiresInDays, expiresAt: inputExpiresAt, expires_at: inputExpires_at,
    neverExpire, permission = 'download', allowUpload = false,
    customLogo, customTitle, customTheme, maxDownloads = 0, watermarkEnabled = false
  } = req.body;
  const userId = req.user!.userId;

  if (!fileId) {
    res.status(400).json({ error: 'fileId is required' });
    return;
  }

  const file = await prepare('SELECT * FROM files WHERE id = $? AND userId = $?').get(fileId, userId) as FileEntry | undefined;
  if (!file) {
    res.status(404).json({ error: 'File not found' });
    return;
  }

  const isFolder = file.isFolder;
  if (!isFolder && allowUpload) {
    res.status(400).json({ error: 'allowUpload can only be set for folders' });
    return;
  }

  const id = uuidv4();
  const token = generateToken();

  let finalExpiresAt: string | null = null;
  if (neverExpire === true || inputExpiresAt === null || inputExpires_at === null || expiresInDays === null || expiresInDays === 'never') {
    finalExpiresAt = null;
  } else if (inputExpiresAt) {
    finalExpiresAt = new Date(inputExpiresAt).toISOString();
  } else if (inputExpires_at) {
    finalExpiresAt = new Date(inputExpires_at).toISOString();
  } else if (expiresInDays !== undefined) {
    const days = parseInt(expiresInDays, 10);
    if (days > 0) {
      const d = new Date();
      d.setDate(d.getDate() + days);
      finalExpiresAt = d.toISOString();
    } else {
      finalExpiresAt = null;
    }
  } else {
    // If expiration is omitted or not provided, allow null (permanent)
    finalExpiresAt = null;
  }

  let passwordHash: string | null = null;
  if (password) {
    passwordHash = await bcrypt.hash(password, 10);
  }

  await prepare(`
    INSERT INTO share_links (
      id, fileId, token, passwordHash, expiresAt, createdAt, downloads,
      isFolder, permission, allowUpload, customLogo, customTitle, customTheme, maxDownloads, watermarkEnabled
    )
    VALUES ($?, $?, $?, $?, $?, NOW(), 0, $?, $?, $?, $?, $?, $?, $?, $?)
  `).run(
    id, fileId, token, passwordHash, finalExpiresAt,
    isFolder, permission, allowUpload,
    customLogo || null, customTitle || null, customTheme || null,
    parseInt(maxDownloads, 10) || 0, !!watermarkEnabled
  );

  const share = await prepare('SELECT * FROM share_links WHERE id = $?').get(id);
  await logActivity({ userId, action: 'share_create', itemType: isFolder ? 'folder' : 'file', itemId: fileId, itemName: file.originalName, details: { shareId: id, expiresAt: finalExpiresAt, permission, allowUpload }, ipAddress: String(req.ip || ''), userAgent: String(req.headers['user-agent'] || '') });
  triggerAutomations(userId, 'share_create', { file, share }).catch(() => {});
  res.status(201).json(share);
});

router.put('/:id', authenticateToken, async (req: Request, res: Response) => {
  const { id } = req.params;
  const userId = req.user!.userId;
  const {
    password, expiresInDays, expiresAt: inputExpiresAt, expires_at: inputExpires_at,
    neverExpire, permission, allowUpload,
    customLogo, customTitle, customTheme, maxDownloads, watermarkEnabled
  } = req.body;

  const share = await prepare(`
    SELECT sl.*, f.userId as fileOwnerId
    FROM share_links sl
    JOIN files f ON sl.fileId = f.id
    WHERE sl.id = $? AND f.userId = $?
  `).get(id, userId) as any;

  if (!share) {
    res.status(404).json({ error: 'Share link not found' });
    return;
  }

  // Calculate new expiresAt if provided
  let newExpiresAt: string | null = share.expiresAt;
  if (neverExpire === true || inputExpiresAt === null || inputExpires_at === null || expiresInDays === null || expiresInDays === 'never') {
    newExpiresAt = null;
  } else if (inputExpiresAt !== undefined) {
    newExpiresAt = inputExpiresAt ? new Date(inputExpiresAt).toISOString() : null;
  } else if (inputExpires_at !== undefined) {
    newExpiresAt = inputExpires_at ? new Date(inputExpires_at).toISOString() : null;
  } else if (expiresInDays !== undefined) {
    const days = parseInt(expiresInDays, 10);
    if (days > 0) {
      const d = new Date();
      d.setDate(d.getDate() + days);
      newExpiresAt = d.toISOString();
    } else {
      newExpiresAt = null;
    }
  }

  let newPasswordHash: string | null = share.passwordHash;
  if (password !== undefined) {
    if (password && typeof password === 'string' && password.trim()) {
      newPasswordHash = await bcrypt.hash(password.trim(), 10);
    } else {
      newPasswordHash = null;
    }
  }

  const newPermission = permission !== undefined ? permission : share.permission;
  const newAllowUpload = allowUpload !== undefined ? !!allowUpload : share.allowUpload;
  const newCustomLogo = customLogo !== undefined ? (customLogo || null) : share.customLogo;
  const newCustomTitle = customTitle !== undefined ? (customTitle || null) : share.customTitle;
  const newCustomTheme = customTheme !== undefined ? (customTheme || null) : share.customTheme;
  const newMaxDownloads = maxDownloads !== undefined ? (parseInt(maxDownloads, 10) || 0) : share.maxDownloads;
  const newWatermark = watermarkEnabled !== undefined ? !!watermarkEnabled : share.watermarkEnabled;

  await prepare(`
    UPDATE share_links
    SET expiresAt = $?, passwordHash = $?, permission = $?, allowUpload = $?,
        customLogo = $?, customTitle = $?, customTheme = $?, maxDownloads = $?,
        watermarkEnabled = $?
    WHERE id = $?
  `).run(
    newExpiresAt, newPasswordHash, newPermission, newAllowUpload,
    newCustomLogo, newCustomTitle, newCustomTheme, newMaxDownloads,
    newWatermark, id
  );

  const updatedShare = await prepare('SELECT * FROM share_links WHERE id = $?').get(id);
  res.json(updatedShare);
});

router.get('/my', authenticateToken, async (req: Request, res: Response) => {
  const userId = req.user!.userId;

  const shares = await prepare(`
    SELECT sl.*, f.name as fileName, f.originalName, f.mimeType, f.size
    FROM share_links sl
    JOIN files f ON sl.fileId = f.id
    WHERE f.userId = $?
    ORDER BY sl.createdAt DESC
  `).all(userId);

  res.json(shares);
});

router.delete('/:id', authenticateToken, async (req: Request, res: Response) => {
  const { id } = req.params;
  const userId = req.user!.userId;

  const share = await prepare(`
    SELECT sl.* FROM share_links sl
    JOIN files f ON sl.fileId = f.id
    WHERE sl.id = $? AND f.userId = $?
  `).get(id, userId) as ShareLink | undefined;

  if (!share) {
    res.status(404).json({ error: 'Share link not found' });
    return;
  }

  await prepare('DELETE FROM share_links WHERE id = $?').run(id);
  res.json({ message: 'Share link deleted' });
});

router.get('/access/:token', sharePasswordLimiter, async (req: Request, res: Response) => {
  const token = req.params.token as string;
  const password = sharePasswordFrom(req);

  const { share, error } = await verifyShareAccess(token, password);
  if (error) {
    if (error.status === 403 && !password) {
      res.json({ protected: true });
      return;
    }
    res.status(error.status).json({ error: error.message });
    return;
  }

  const file = await prepare('SELECT * FROM files WHERE id = $?').get(share.fileId) as FileEntry | undefined;
  if (!file) {
    res.status(404).json({ error: 'File not found' });
    return;
  }

  await prepare('UPDATE share_links SET downloads = downloads + 1 WHERE id = $?').run(share.id);

  try {
    const owner = await prepare('SELECT userId FROM files WHERE id = $?').get(share.fileId) as any;
    if (owner) {
      await logActivity({ userId: owner.userId, action: 'share_access', itemType: file.isFolder ? 'folder' : 'file', itemId: share.fileId, itemName: file.originalName, details: { shareId: share.id }, ipAddress: String(req.ip || ''), userAgent: String(req.headers['user-agent'] || '') });
    }
  } catch {}

  if (file.isFolder) {
    const children = await prepare('SELECT id, name, originalName, mimeType, size, isFolder, folderId, createdAt FROM files WHERE folderId = $? AND deletedAt IS NULL ORDER BY isFolder DESC, name ASC').all(file.id) as FileEntry[];
    res.json({
      isFolder: true,
      folder: {
        id: file.id,
        name: file.originalName,
      },
      permission: share.permission,
      allowUpload: share.allowUpload,
      customLogo: share.customLogo || null,
      customTitle: share.customTitle || null,
      customTheme: share.customTheme || null,
      watermarkEnabled: !!share.watermarkEnabled,
      maxDownloads: share.maxDownloads || 0,
      downloads: share.downloads || 0,
      files: children.map(c => ({
        id: c.id,
        name: c.originalName,
        mimeType: c.mimeType,
        size: c.size,
        isFolder: c.isFolder,
        folderId: c.folderId,
      })),
      expiresAt: share.expiresAt,
    });
    return;
  }

  if (!(await storage.exists(file.path))) {
    res.status(404).json({ error: 'File not found' });
    return;
  }

  res.json({
    file: {
      id: file.id,
      name: file.originalName,
      mimeType: file.mimeType,
      size: file.size,
    },
    downloadUrl: `/api/share/download/${token}`,
    expiresAt: share.expiresAt,
    customLogo: share.customLogo || null,
    customTitle: share.customTitle || null,
    customTheme: share.customTheme || null,
    watermarkEnabled: !!share.watermarkEnabled,
    maxDownloads: share.maxDownloads || 0,
    downloads: share.downloads || 0,
  });
});

router.get('/access/:token/files', sharePasswordLimiter, async (req: Request, res: Response) => {
  const token = req.params.token as string;
  const query = req.query as { folderId?: string };
  const password = sharePasswordFrom(req);
  const folderId = query.folderId;

  const { share, error } = await verifyShareAccess(token, password);
  if (error) {
    res.status(error.status).json({ error: error.message });
    return;
  }

  const file = await prepare('SELECT * FROM files WHERE id = $?').get(share.fileId) as FileEntry | undefined;
  if (!file || !file.isFolder) {
    res.status(400).json({ error: 'Not a shared folder' });
    return;
  }

  const parentId = folderId ? folderId as string : share.fileId;
  const children = await prepare('SELECT id, name, originalName, mimeType, size, isFolder, folderId, createdAt FROM files WHERE folderId = $? AND deletedAt IS NULL ORDER BY isFolder DESC, name ASC').all(parentId) as FileEntry[];

  res.json({
    permission: share.permission,
    allowUpload: share.allowUpload,
    files: children.map(c => ({
      id: c.id,
      name: c.originalName,
      mimeType: c.mimeType,
      size: c.size,
      isFolder: c.isFolder,
      folderId: c.folderId,
    })),
  });
});

router.get('/download/:token', sharePasswordLimiter, async (req: Request, res: Response) => {
  const token = req.params.token as string;
  const password = sharePasswordFrom(req);

  const { share, error } = await verifyShareAccess(token, password);
  if (error) {
    res.status(error.status).json({ error: error.message });
    return;
  }

  if (share.permission === 'view') {
    res.status(403).json({ error: 'Download not allowed' });
    return;
  }

  const file = await prepare('SELECT * FROM files WHERE id = $?').get(share.fileId) as FileEntry | undefined;
  if (!file || (!file.isFolder && !(await storage.exists(file.path)))) {
    res.status(404).json({ error: 'File not found' });
    return;
  }

  const ownerId = file.userId;
  if (storage.isInitialRequest(req)) {
    await prepare('UPDATE share_links SET downloads = downloads + 1 WHERE id = $?').run(share.id);
    // One alert per real download (not per video range request), at most every 15 min per link.
    const { sendPushThrottled } = await import('../services/push');
    void sendPushThrottled(`dl:${share.id}`, 15 * 60_000, ownerId, 'shareActivity', {
      title: 'Your shared file was opened',
      body: `Someone downloaded "${file.originalName || file.name}" from your share link.`,
      url: '/shares',
      tag: `share-download-${share.id}`,
    }).catch(() => {});
  }

  if (file.isFolder) {
    // Stream the zip (the old code built it in memory and named entries after
    // their random storage file names instead of the real names).
    const archive = archiver('zip', { zlib: { level: 6 } });
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', storage.contentDisposition('attachment', `${file.originalName}.zip`));
    archive.on('error', () => res.destroy());
    archive.pipe(res);
    const addFolder = async (folderId: string, prefix: string, depth: number): Promise<void> => {
      if (depth > 64) return;
      const entries = await prepare('SELECT * FROM files WHERE folderId = $? AND deletedAt IS NULL ORDER BY isFolder DESC, name ASC').all(folderId) as any[];
      for (const entry of entries) {
        if (entry.isFolder) await addFolder(entry.id, `${prefix}${entry.originalName}/`, depth + 1);
        else await storage.appendObjectToArchive(archive, entry.path, `${prefix}${entry.originalName}`);
      }
    };
    await addFolder(file.id, '', 0);
    await archive.finalize();
    return;
  }

  await storage.sendObject(req, res, file.path, { filename: file.originalName, contentType: file.mimeType, disposition: 'attachment' });
});

router.get('/download/:token/file/:fileId', sharePasswordLimiter, async (req: Request, res: Response) => {
  const token = req.params.token as string;
  const fileId = req.params.fileId as string;
  const password = sharePasswordFrom(req);

  const { share, error } = await verifyShareAccess(token, password);
  if (error) {
    res.status(error.status).json({ error: error.message });
    return;
  }

  if (share.permission === 'view') {
    res.status(403).json({ error: 'Download not allowed' });
    return;
  }

  const file = await prepare('SELECT * FROM files WHERE id = $?').get(fileId) as FileEntry | undefined;
  if (!file || file.isFolder || !(await storage.exists(file.path))) {
    res.status(404).json({ error: 'File not found' });
    return;
  }

  const sharedFolder = await prepare('SELECT * FROM files WHERE id = $?').get(share.fileId) as FileEntry | undefined;
  if (!sharedFolder || !sharedFolder.isFolder) {
    res.status(400).json({ error: 'Share is not a folder' });
    return;
  }

  let current = file;
  let inFolder = false;
  while (current.folderId) {
    if (current.folderId === share.fileId) {
      inFolder = true;
      break;
    }
    const parent = await prepare('SELECT * FROM files WHERE id = $?').get(current.folderId) as FileEntry | undefined;
    if (!parent) break;
    current = parent;
  }

  if (!inFolder) {
    res.status(403).json({ error: 'File not in shared folder' });
    return;
  }

  if (storage.isInitialRequest(req)) await prepare('UPDATE share_links SET downloads = downloads + 1 WHERE id = $?').run(share.id);
  await storage.sendObject(req, res, file.path, { filename: file.originalName, contentType: file.mimeType, disposition: 'attachment' });
});

router.post('/upload/:token', sharePasswordLimiter, async (req: Request, res: Response) => {
  const token = req.params.token as string;
  const password = sharePasswordFrom(req);

  const { share, error } = await verifyShareAccess(token, password);
  if (error) {
    res.status(error.status).json({ error: error.message });
    return;
  }

  if (!share.isFolder || !share.allowUpload) {
    res.status(403).json({ error: 'Upload not allowed' });
    return;
  }

  const file = await prepare('SELECT * FROM files WHERE id = $?').get(share.fileId) as FileEntry | undefined;
  if (!file || !file.isFolder) {
    res.status(404).json({ error: 'Folder not found' });
    return;
  }

  const multer = require('multer');
  const upload = multer({
    dest: path.join(UPLOAD_DIR_PATH, 'temp'),
    limits: { fileSize: 500 * 1024 * 1024 },
    fileFilter,
  }).single('file');

  upload(req, res, async (err: any) => {
    if (err) { res.status(400).json({ error: 'Upload failed' }); return; }
    const uploadedFile = req.file;
    if (!uploadedFile) { res.status(400).json({ error: 'No file provided' }); return; }

    const ownerId = file.userId;
    const quota = await checkQuota(ownerId, uploadedFile.size);
    if (!quota.allowed) {
      fs.unlinkSync(uploadedFile.path);
      res.status(403).json({ error: 'Owner storage quota exceeded' });
      return;
    }

    const originalName = fixOriginalName(uploadedFile.originalname);
    const newId = uuidv4();
    const ext = path.extname(originalName).toLowerCase();
    if (ext && !(await isFileTypeAllowed(ext))) {
      fs.unlinkSync(uploadedFile.path);
      res.status(403).json({ error: `Upload of ${ext} files is disabled by administrator` });
      return;
    }
    const newPath = await storage.storeUploadedFile(uploadedFile.path, ownerId, ext, uploadedFile.mimetype);
    const safeName = path.basename(newPath);

    const now = new Date().toISOString();
    await prepare(`
      INSERT INTO files (id, name, originalName, mimeType, size, path, folderId, userId, isFolder, createdAt, updatedAt)
      VALUES ($?, $?, $?, $?, $?, $?, $?, $?, $?, NOW(), NOW())
    `).run(newId, safeName, originalName, uploadedFile.mimetype || 'application/octet-stream', uploadedFile.size, newPath, share.fileId, ownerId, false);
    await recalculateUsedStorage(ownerId).catch(() => {});

    try {
      await logActivity({ userId: ownerId, action: 'share_upload', itemType: 'file', itemId: newId, itemName: originalName, details: { shareId: share.id }, ipAddress: String(req.ip || ''), userAgent: String(req.headers['user-agent'] || '') });
    } catch {}

    const { sendPushThrottled } = await import('../services/push');
    void sendPushThrottled(`share-up:${share.id}`, 10 * 60_000, ownerId, 'shareActivity', {
      title: 'New file in your shared folder',
      body: `Someone uploaded "${originalName}" to "${file.originalName || file.name}".`,
      url: `/folder/${share.fileId}`,
      tag: `share-upload-${share.id}`,
    }).catch(() => {});

    res.status(201).json({ message: 'File uploaded', id: newId, name: originalName });
  });
});

export default router;
