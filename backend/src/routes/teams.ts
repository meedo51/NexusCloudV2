import { Router, Request, Response } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { prepare } from '../database';
import { authenticateToken } from '../middleware/auth';

const router = Router();
router.use(authenticateToken);

// 1. Kanban Boards
router.get('/boards', async (req: Request, res: Response) => {
  const userId = req.user!.userId;
  const { workspaceId } = req.query;

  let sql = 'SELECT * FROM kanban_boards WHERE userId = $1';
  const params: any[] = [userId];

  if (workspaceId) {
    sql += ' AND workspaceId = $2';
    params.push(workspaceId);
  }
  sql += ' ORDER BY updatedAt DESC';

  const boards = await prepare(sql).all(...params);
  res.json(boards);
});

router.post('/boards', async (req: Request, res: Response) => {
  const userId = req.user!.userId;
  const { title, description, workspaceId } = req.body;
  if (!title?.trim()) return res.status(400).json({ error: 'Board title is required' });

  const boardId = uuidv4();
  const board = await prepare(`
    INSERT INTO kanban_boards (id, userId, workspaceId, title, description)
    VALUES ($1, $2, $3, $4, $5)
    RETURNING *
  `).get(boardId, userId, workspaceId || null, title.trim(), description || '');

  // Auto-seed default columns (To Do, In Progress, Review, Done)
  const defaultCols = [
    { title: 'To Do', color: '#64748B', pos: 0 },
    { title: 'In Progress', color: '#00F0FF', pos: 1 },
    { title: 'Review', color: '#A78BFA', pos: 2 },
    { title: 'Done', color: '#4ADE80', pos: 3 },
  ];

  for (const col of defaultCols) {
    await prepare(`
      INSERT INTO kanban_columns (id, boardId, title, position, color)
      VALUES ($1, $2, $3, $4, $5)
    `).run(uuidv4(), boardId, col.title, col.pos, col.color);
  }

  res.status(201).json(board);
});

router.get('/boards/:id', async (req: Request, res: Response) => {
  const userId = req.user!.userId;
  const { id } = req.params;

  const board = await prepare('SELECT * FROM kanban_boards WHERE id = $1 AND userId = $2').get(id, userId);
  if (!board) return res.status(404).json({ error: 'Board not found' });

  const columns = await prepare('SELECT * FROM kanban_columns WHERE boardId = $1 ORDER BY position ASC').all(id);
  const cards = await prepare('SELECT * FROM kanban_cards WHERE boardId = $1 ORDER BY position ASC').all(id);

  res.json({ ...board, columns, cards });
});

router.put('/boards/:id', async (req: Request, res: Response) => {
  const userId = req.user!.userId;
  const { id } = req.params;
  const { title, description } = req.body;

  const updated = await prepare(`
    UPDATE kanban_boards
    SET title = COALESCE($1, title),
        description = COALESCE($2, description),
        updatedAt = NOW()
    WHERE id = $3 AND userId = $4
    RETURNING *
  `).get(title?.trim() || null, description ?? null, id, userId);

  if (!updated) return res.status(404).json({ error: 'Board not found' });
  res.json(updated);
});

router.delete('/boards/:id', async (req: Request, res: Response) => {
  const userId = req.user!.userId;
  const { id } = req.params;

  const board = await prepare('SELECT id FROM kanban_boards WHERE id = $1 AND userId = $2').get(id, userId);
  if (!board) return res.status(404).json({ error: 'Board not found' });
  await prepare('DELETE FROM kanban_cards WHERE boardId = $1').run(id);
  await prepare('DELETE FROM kanban_columns WHERE boardId = $1').run(id);
  await prepare('DELETE FROM kanban_boards WHERE id = $1 AND userId = $2').run(id, userId);
  res.json({ success: true });
});

// 2. Columns
router.post('/boards/:boardId/columns', async (req: Request, res: Response) => {
  const userId = req.user!.userId;
  const { boardId } = req.params;
  const { title, color = '#00F0FF' } = req.body;
  if (!title?.trim()) return res.status(400).json({ error: 'Column title is required' });

  const board = await prepare('SELECT id FROM kanban_boards WHERE id = $1 AND userId = $2').get(boardId, userId);
  if (!board) return res.status(404).json({ error: 'Board not found' });

  const maxPos = await prepare('SELECT COALESCE(MAX(position), -1)::int as maxp FROM kanban_columns WHERE boardId = $1').get(boardId) as any;
  const pos = (maxPos?.maxp ?? -1) + 1;

  const col = await prepare(`
    INSERT INTO kanban_columns (id, boardId, title, position, color)
    VALUES ($1, $2, $3, $4, $5)
    RETURNING *
  `).get(uuidv4(), boardId, title.trim(), pos, color);

  res.status(201).json(col);
});

router.delete('/columns/:id', async (req: Request, res: Response) => {
  const { id } = req.params;
  const col = await prepare(
    'SELECT c.id FROM kanban_columns c JOIN kanban_boards b ON b.id = c.boardId WHERE c.id = $1 AND b.userId = $2'
  ).get(id, req.user!.userId);
  if (!col) return res.status(404).json({ error: 'Column not found' });
  await prepare('DELETE FROM kanban_cards WHERE columnId = $1').run(id);
  await prepare('DELETE FROM kanban_columns WHERE id = $1').run(id);
  res.json({ success: true });
});

// 3. Cards
router.post('/boards/:boardId/cards', async (req: Request, res: Response) => {
  const userId = req.user!.userId;
  const { boardId } = req.params;
  const { columnId, title, description = '', priority = 'medium', dueDate, tags = [], checklists = [], fileIds = [], assignedTo } = req.body;
  if (!title?.trim()) return res.status(400).json({ error: 'Card title is required' });

  const board = await prepare('SELECT id FROM kanban_boards WHERE id = $1 AND userId = $2').get(boardId, userId);
  if (!board) return res.status(404).json({ error: 'Board not found' });
  const column = await prepare('SELECT id FROM kanban_columns WHERE id = $1 AND boardId = $2').get(columnId, boardId);
  if (!column) return res.status(400).json({ error: 'Column does not belong to this board' });

  const maxPos = await prepare('SELECT COALESCE(MAX(position), -1)::int as maxp FROM kanban_cards WHERE columnId = $1').get(columnId) as any;
  const pos = (maxPos?.maxp ?? -1) + 1;

  const card = await prepare(`
    INSERT INTO kanban_cards (id, columnId, boardId, title, description, position, priority, dueDate, tags, checklists, fileIds, assignedTo)
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
    RETURNING *
  `).get(
    uuidv4(),
    columnId,
    boardId,
    title.trim(),
    description,
    pos,
    priority,
    dueDate || null,
    JSON.stringify(tags),
    JSON.stringify(checklists),
    JSON.stringify(fileIds),
    assignedTo || null
  );

  res.status(201).json(card);
});

router.put('/cards/:id', async (req: Request, res: Response) => {
  const { id } = req.params;
  const { columnId, title, description, position, priority, dueDate, tags, checklists, fileIds, assignedTo } = req.body;

  const card = await prepare(
    'SELECT k.id, k.boardId FROM kanban_cards k JOIN kanban_boards b ON b.id = k.boardId WHERE k.id = $1 AND b.userId = $2'
  ).get(id, req.user!.userId) as any;
  if (!card) return res.status(404).json({ error: 'Card not found' });
  if (columnId) {
    const column = await prepare('SELECT id FROM kanban_columns WHERE id = $1 AND boardId = $2').get(columnId, card.boardId);
    if (!column) return res.status(400).json({ error: 'Column does not belong to this board' });
  }

  const updated = await prepare(`
    UPDATE kanban_cards
    SET columnId = COALESCE($1, columnId),
        title = COALESCE($2, title),
        description = COALESCE($3, description),
        position = COALESCE($4, position),
        priority = COALESCE($5, priority),
        dueDate = $6,
        tags = COALESCE($7, tags),
        checklists = COALESCE($8, checklists),
        fileIds = COALESCE($9, fileIds),
        assignedTo = $10,
        updatedAt = NOW()
    WHERE id = $11
    RETURNING *
  `).get(
    columnId || null,
    title !== undefined ? title.trim() : null,
    description !== undefined ? description : null,
    position !== undefined ? position : null,
    priority || null,
    dueDate !== undefined ? (dueDate || null) : null,
    tags !== undefined ? JSON.stringify(tags) : null,
    checklists !== undefined ? JSON.stringify(checklists) : null,
    fileIds !== undefined ? JSON.stringify(fileIds) : null,
    assignedTo !== undefined ? (assignedTo || null) : null,
    id
  );

  if (!updated) return res.status(404).json({ error: 'Card not found' });
  res.json(updated);
});

router.delete('/cards/:id', async (req: Request, res: Response) => {
  const { id } = req.params;
  const card = await prepare(
    'SELECT k.id FROM kanban_cards k JOIN kanban_boards b ON b.id = k.boardId WHERE k.id = $1 AND b.userId = $2'
  ).get(id, req.user!.userId);
  if (!card) return res.status(404).json({ error: 'Card not found' });
  await prepare('DELETE FROM kanban_cards WHERE id = $1').run(id);
  res.json({ success: true });
});

export default router;
