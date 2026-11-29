import { Router, Request, Response } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { prepare } from '../database';
import { authenticateToken } from '../middleware/auth';
import { getAccessibleFile } from '../services/access';

const router = Router();
router.use(authenticateToken);

// 1. Playlists CRUD
router.get('/playlists', async (req: Request, res: Response) => {
  const userId = req.user!.userId;
  const playlists = await prepare(`
    SELECT p.*, COUNT(pi.id)::int as itemCount
    FROM media_playlists p
    LEFT JOIN media_playlist_items pi ON p.id = pi.playlistId
    WHERE p.userId = $1
    GROUP BY p.id
    ORDER BY p.updatedAt DESC
  `).all(userId);
  res.json(playlists);
});

router.post('/playlists', async (req: Request, res: Response) => {
  const userId = req.user!.userId;
  const { name, description } = req.body;
  if (!name?.trim()) return res.status(400).json({ error: 'Playlist name is required' });

  const id = uuidv4();
  const created = await prepare(`
    INSERT INTO media_playlists (id, userId, name, description)
    VALUES ($1, $2, $3, $4)
    RETURNING *
  `).get(id, userId, name.trim(), description || '');
  res.status(201).json(created);
});

router.get('/playlists/:id', async (req: Request, res: Response) => {
  const userId = req.user!.userId;
  const { id } = req.params;

  const playlist = await prepare(`
    SELECT * FROM media_playlists WHERE id = $1 AND userId = $2
  `).get(id, userId);
  if (!playlist) return res.status(404).json({ error: 'Playlist not found' });

  const items = await prepare(`
    SELECT pi.id as itemId, pi.position, pi.addedAt, f.id as fileId, f.name, f.originalName, f.size, f.mimeType, f.path
    FROM media_playlist_items pi
    JOIN files f ON pi.fileId = f.id
    WHERE pi.playlistId = $1 AND f.deletedAt IS NULL
    ORDER BY pi.position ASC, pi.addedAt ASC
  `).all(id);

  res.json({ ...playlist, items });
});

router.put('/playlists/:id', async (req: Request, res: Response) => {
  const userId = req.user!.userId;
  const { id } = req.params;
  const { name, description } = req.body;

  const updated = await prepare(`
    UPDATE media_playlists
    SET name = COALESCE($1, name),
        description = COALESCE($2, description),
        updatedAt = NOW()
    WHERE id = $3 AND userId = $4
    RETURNING *
  `).get(name?.trim() || null, description ?? null, id, userId);

  if (!updated) return res.status(404).json({ error: 'Playlist not found' });
  res.json(updated);
});

router.delete('/playlists/:id', async (req: Request, res: Response) => {
  const userId = req.user!.userId;
  const { id } = req.params;

  const playlist = await prepare('SELECT id FROM media_playlists WHERE id = $1 AND userId = $2').get(id, userId);
  if (!playlist) return res.status(404).json({ error: 'Playlist not found' });
  await prepare('DELETE FROM media_playlist_items WHERE playlistId = $1').run(id);
  await prepare('DELETE FROM media_playlists WHERE id = $1 AND userId = $2').run(id, userId);
  res.json({ success: true });
});

// Playlist Items
router.post('/playlists/:id/items', async (req: Request, res: Response) => {
  const userId = req.user!.userId;
  const { id } = req.params;
  const { fileId } = req.body;

  const playlist = await prepare('SELECT id FROM media_playlists WHERE id = $1 AND userId = $2').get(id, userId);
  if (!playlist) return res.status(404).json({ error: 'Playlist not found' });
  if (!(await getAccessibleFile(userId, fileId))) return res.status(404).json({ error: 'File not found' });

  const maxPos = await prepare('SELECT COALESCE(MAX(position), -1)::int as maxp FROM media_playlist_items WHERE playlistId = $1').get(id) as any;
  const pos = (maxPos?.maxp ?? -1) + 1;

  const item = await prepare(`
    INSERT INTO media_playlist_items (id, playlistId, fileId, position)
    VALUES ($1, $2, $3, $4)
    RETURNING *
  `).get(uuidv4(), id, fileId, pos);

  res.status(201).json(item);
});

router.delete('/playlists/:id/items/:itemId', async (req: Request, res: Response) => {
  const userId = req.user!.userId;
  const { id, itemId } = req.params;

  const playlist = await prepare('SELECT id FROM media_playlists WHERE id = $1 AND userId = $2').get(id, userId);
  if (!playlist) return res.status(404).json({ error: 'Playlist not found' });

  await prepare('DELETE FROM media_playlist_items WHERE id = $1 AND playlistId = $2').run(itemId, id);
  res.json({ success: true });
});

// 2. Video Bookmarks
router.get('/bookmarks/:fileId', async (req: Request, res: Response) => {
  const userId = req.user!.userId;
  const { fileId } = req.params;

  const bookmarks = await prepare(`
    SELECT * FROM video_bookmarks
    WHERE fileId = $1 AND userId = $2
    ORDER BY timestamp ASC
  `).all(fileId, userId);

  res.json(bookmarks);
});

router.post('/bookmarks/:fileId', async (req: Request, res: Response) => {
  const userId = req.user!.userId;
  const { fileId } = req.params;
  const { timestamp, label } = req.body;

  if (typeof timestamp !== 'number') return res.status(400).json({ error: 'Timestamp is required' });

  const bookmark = await prepare(`
    INSERT INTO video_bookmarks (id, fileId, userId, timestamp, label)
    VALUES ($1, $2, $3, $4, $5)
    RETURNING *
  `).get(uuidv4(), fileId, userId, timestamp, label || '');

  res.status(201).json(bookmark);
});

router.delete('/bookmarks/:id', async (req: Request, res: Response) => {
  const userId = req.user!.userId;
  const { id } = req.params;

  await prepare('DELETE FROM video_bookmarks WHERE id = $1 AND userId = $2').run(id, userId);
  res.json({ success: true });
});

// 3. Audio / Video library query helper
router.get('/library', async (req: Request, res: Response) => {
  const userId = req.user!.userId;
  const { type = 'audio' } = req.query; // 'audio' | 'video' | 'image'

  const mimePrefix = type === 'video' ? 'video/' : type === 'image' ? 'image/' : 'audio/';
  const files = await prepare(`
    SELECT id, name, originalName, size, mimeType, path, createdAt, updatedAt
    FROM files
    WHERE userId = $1 AND deletedAt IS NULL AND isFolder = FALSE AND mimeType LIKE $2
    ORDER BY createdAt DESC
  `).all(userId, `${mimePrefix}%`);

  res.json(files);
});

export default router;
