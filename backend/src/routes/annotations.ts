import { Router, Request, Response } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { prepare } from '../database';
import { authenticateToken } from '../middleware/auth';

const router = Router();
router.use(authenticateToken);

// Get all annotations for a file
router.get('/file/:fileId', async (req: Request, res: Response) => {
  const { fileId } = req.params;

  const annotations = await prepare(`
    SELECT a.*, u.displayName, u.username
    FROM file_annotations a
    JOIN users u ON a.userId = u.id
    WHERE a.fileId = $1
    ORDER BY a.createdAt ASC
  `).all(fileId) as any[];

  // Fetch replies for each annotation
  for (const ann of annotations) {
    ann.replies = await prepare(`
      SELECT r.*, u.displayName, u.username
      FROM annotation_replies r
      JOIN users u ON r.userId = u.id
      WHERE r.annotationId = $1
      ORDER BY r.createdAt ASC
    `).all(ann.id);
  }

  res.json(annotations);
});

// Create new pinpoint annotation
router.post('/file/:fileId', async (req: Request, res: Response) => {
  const userId = req.user!.userId;
  const { fileId } = req.params;
  const { targetType = 'image', position = {}, content } = req.body;

  if (!content?.trim()) return res.status(400).json({ error: 'Annotation content is required' });

  const id = uuidv4();
  const ann = await prepare(`
    INSERT INTO file_annotations (id, fileId, userId, targetType, position, content)
    VALUES ($1, $2, $3, $4, $5, $6)
    RETURNING *
  `).get(id, fileId, userId, targetType, JSON.stringify(position), content.trim()) as any;

  const user = await prepare('SELECT displayName, username FROM users WHERE id = $1').get(userId) as any;
  res.status(201).json({ ...ann, displayName: user?.displayName || user?.username, username: user?.username, replies: [] });
});

// Update annotation (resolve or edit content)
router.put('/:id', async (req: Request, res: Response) => {
  const userId = req.user!.userId;
  const { id } = req.params;
  const { content, resolved } = req.body;

  const updated = await prepare(`
    UPDATE file_annotations
    SET content = COALESCE($1, content),
        resolved = COALESCE($2, resolved),
        updatedAt = NOW()
    WHERE id = $3 AND (userId = $4 OR EXISTS(SELECT 1 FROM files f WHERE f.id = file_annotations.fileId AND f.userId = $4))
    RETURNING *
  `).get(content?.trim() || null, resolved !== undefined ? resolved : null, id, userId);

  if (!updated) return res.status(404).json({ error: 'Annotation not found or permission denied' });
  res.json(updated);
});

// Delete annotation
router.delete('/:id', async (req: Request, res: Response) => {
  const userId = req.user!.userId;
  const { id } = req.params;

  await prepare('DELETE FROM annotation_replies WHERE annotationId = $1').run(id);
  const result = await prepare(`
    DELETE FROM file_annotations
    WHERE id = $1 AND (userId = $2 OR EXISTS(SELECT 1 FROM files f WHERE f.id = file_annotations.fileId AND f.userId = $2))
  `).run(id, userId);

  res.json({ success: true });
});

// Add reply to annotation
router.post('/:id/replies', async (req: Request, res: Response) => {
  const userId = req.user!.userId;
  const { id } = req.params;
  const { content } = req.body;

  if (!content?.trim()) return res.status(400).json({ error: 'Reply content is required' });

  const ann = await prepare('SELECT id FROM file_annotations WHERE id = $1').get(id);
  if (!ann) return res.status(404).json({ error: 'Annotation not found' });

  const replyId = uuidv4();
  const reply = await prepare(`
    INSERT INTO annotation_replies (id, annotationId, userId, content)
    VALUES ($1, $2, $3, $4)
    RETURNING *
  `).get(replyId, id, userId, content.trim()) as any;

  const user = await prepare('SELECT displayName, username FROM users WHERE id = $1').get(userId) as any;
  res.status(201).json({ ...reply, displayName: user?.displayName || user?.username, username: user?.username });
});

export default router;
