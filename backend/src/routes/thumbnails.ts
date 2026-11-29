import { Router, Request, Response } from 'express';
import path from 'path';
import fs from 'fs';
import { prepare } from '../database';
import { authenticateToken } from '../middleware/auth';
import { FileEntry } from '../types';
import * as storage from '../services/storage';

const router = Router();
router.use(authenticateToken);

const UPLOAD_DIR = process.env.UPLOAD_DIR || path.join(process.cwd(), 'uploads');
const THUMB_DIR = process.env.THUMBNAIL_DIR || path.join(UPLOAD_DIR, 'thumbnails');
if (!fs.existsSync(THUMB_DIR)) {
  try {
    fs.mkdirSync(THUMB_DIR, { recursive: true });
  } catch {}
}

router.get('/:fileId', async (req: Request, res: Response) => {
  const { fileId } = req.params;
  const size = (req.query.size as string) || 'small';
  const userId = req.user!.userId;

  const file = await prepare('SELECT * FROM files WHERE id = $? AND userId = $?').get(fileId, userId) as FileEntry | undefined;
  if (!file || file.isFolder) {
    res.status(404).json({ error: 'File not found' });
    return;
  }

  // Poster stored in Object Storage (videos transcoded with STORAGE_DRIVER=s3)
  if (file.thumbnailPath && storage.isS3Ref(file.thumbnailPath)) {
    if (await storage.sendObject(req, res, file.thumbnailPath, { contentType: 'image/jpeg', cacheControl: 'private, max-age=86400' })) return;
  }

  // Candidate locations for custom or video poster thumbnails
  const candidatePosterPaths: string[] = [
    file.thumbnailPath && !storage.isS3Ref(file.thumbnailPath) ? file.thumbnailPath : '',
    file.thumbnailPath && !storage.isS3Ref(file.thumbnailPath) ? path.resolve(file.thumbnailPath) : '',
    path.join(THUMB_DIR, `${fileId}_poster.jpg`),
    path.join(UPLOAD_DIR, 'thumbnails', `${fileId}_poster.jpg`),
    path.join(process.cwd(), 'data', 'thumbnails', `${fileId}_poster.jpg`),
    path.join(__dirname, '../uploads', 'thumbnails', `${fileId}_poster.jpg`),
  ].filter(Boolean);

  for (const candidate of candidatePosterPaths) {
    if (fs.existsSync(candidate)) {
      const ext = path.extname(candidate).toLowerCase();
      const contentType = ext === '.webp' ? 'image/webp' : ext === '.png' ? 'image/png' : 'image/jpeg';
      res.setHeader('Content-Type', contentType);
      res.setHeader('Cache-Control', 'private, max-age=86400');
      res.sendFile(path.resolve(candidate));
      return;
    }
  }

  const thumbSuffix = size === 'small' ? '200' : '800';
  const thumbPath = path.join(THUMB_DIR, `${fileId}_${thumbSuffix}.webp`);

  if (fs.existsSync(thumbPath)) {
    res.setHeader('Content-Type', 'image/webp');
    res.setHeader('Cache-Control', 'private, max-age=86400');
    res.sendFile(thumbPath);
    return;
  }

  if (file.mimeType.startsWith('image/') && await storage.exists(file.path)) {
    const sharpPath = path.join(__dirname, '..', '..', 'node_modules', 'sharp', 'build', 'Release', 'sharp.node');
    try {
      const sharp = require('sharp');
      const width = size === 'small' ? 200 : 800;
      // Generated thumbnails are a local cache; the source may live in Object Storage.
      const source = storage.isS3Ref(file.path) ? await storage.readBuffer(file.path, 100 * 1024 * 1024) : file.path;
      sharp(source)
        .resize(width, width, { fit: 'inside', withoutEnlargement: true })
        .webp({ quality: 80 })
        .toFile(thumbPath)
        .then(() => {
          res.setHeader('Content-Type', 'image/webp');
          res.setHeader('Cache-Control', 'private, max-age=86400');
          res.sendFile(thumbPath);
        })
        .catch(() => res.status(500).json({ error: 'Thumbnail generation failed' }));
      return;
    } catch {}
  }

  res.status(404).json({ error: 'No thumbnail available' });
});

export default router;
