import { Router, Request, Response } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { prepare } from '../database';
import { authenticateToken } from '../middleware/auth';

const router = Router();
router.use(authenticateToken);

// List canvas documents
router.get('/', async (req: Request, res: Response) => {
  const userId = req.user!.userId;
  const docs = await prepare(`
    SELECT id, name, fileId, version, createdAt, updatedAt
    FROM canvas_documents
    WHERE userId = $1
    ORDER BY updatedAt DESC
  `).all(userId);
  res.json(docs);
});

// Create new canvas document
router.post('/', async (req: Request, res: Response) => {
  const userId = req.user!.userId;
  const { name, elements = [], appState = {}, fileId } = req.body;

  const docName = name?.trim() || 'Untitled Canvas';
  const id = uuidv4();

  const doc = await prepare(`
    INSERT INTO canvas_documents (id, name, userId, elements, appState, fileId, version)
    VALUES ($1, $2, $3, $4, $5, $6, 1)
    RETURNING *
  `).get(id, docName, userId, JSON.stringify(elements), JSON.stringify(appState), fileId || null);

  res.status(201).json(doc);
});

// Get single canvas document
router.get('/:id', async (req: Request, res: Response) => {
  const userId = req.user!.userId;
  const { id } = req.params;

  const doc = await prepare(`
    SELECT * FROM canvas_documents WHERE id = $1 AND userId = $2
  `).get(id, userId);

  if (!doc) return res.status(404).json({ error: 'Canvas document not found' });
  res.json(doc);
});

// Update canvas document
router.put('/:id', async (req: Request, res: Response) => {
  const userId = req.user!.userId;
  const { id } = req.params;
  const { name, elements, appState } = req.body;

  const existing = await prepare('SELECT * FROM canvas_documents WHERE id = $1 AND userId = $2').get(id, userId) as any;
  if (!existing) return res.status(404).json({ error: 'Canvas document not found' });

  const updated = await prepare(`
    UPDATE canvas_documents
    SET name = COALESCE($1, name),
        elements = COALESCE($2, elements),
        appState = COALESCE($3, appState),
        version = version + 1,
        updatedAt = NOW()
    WHERE id = $4 AND userId = $5
    RETURNING *
  `).get(
    name?.trim() || null,
    elements !== undefined ? JSON.stringify(elements) : null,
    appState !== undefined ? JSON.stringify(appState) : null,
    id,
    userId
  );

  res.json(updated);
});

// Delete canvas document
router.delete('/:id', async (req: Request, res: Response) => {
  const userId = req.user!.userId;
  const { id } = req.params;

  await prepare('DELETE FROM canvas_documents WHERE id = $1 AND userId = $2').run(id, userId);
  res.json({ success: true });
});

export default router;
