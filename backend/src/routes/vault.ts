import { Router, Request, Response } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { prepare } from '../database';
import { authenticateToken } from '../middleware/auth';

const router = Router();
router.use(authenticateToken);

// 1. List user vaults
router.get('/', async (req: Request, res: Response) => {
  const userId = req.user!.userId;
  const vaults = await prepare(`
    SELECT v.id, v.name, v.salt, v.createdAt, v.updatedAt, COUNT(vi.id)::int as itemCount
    FROM encrypted_vaults v
    LEFT JOIN vault_items vi ON v.id = vi.vaultId
    WHERE v.userId = $1
    GROUP BY v.id
    ORDER BY v.createdAt ASC
  `).all(userId);
  res.json(vaults);
});

// Create new vault
router.post('/', async (req: Request, res: Response) => {
  const userId = req.user!.userId;
  const { name = 'Private Vault', salt, verifier } = req.body;

  if (!salt || !verifier) {
    return res.status(400).json({ error: 'Salt and Verifier are required for zero-knowledge vault creation' });
  }

  const id = uuidv4();
  const vault = await prepare(`
    INSERT INTO encrypted_vaults (id, userId, name, salt, verifier)
    VALUES ($1, $2, $3, $4, $5)
    RETURNING id, name, salt, createdAt, updatedAt
  `).get(id, userId, name.trim(), salt, verifier);

  res.status(201).json(vault);
});

// Unlock / Verify vault access
router.post('/:id/unlock', async (req: Request, res: Response) => {
  const userId = req.user!.userId;
  const { id } = req.params;
  const { verifier } = req.body;

  const vault = await prepare('SELECT * FROM encrypted_vaults WHERE id = $1 AND userId = $2').get(id, userId) as any;
  if (!vault) return res.status(404).json({ error: 'Vault not found' });

  if (vault.verifier !== verifier) {
    return res.status(401).json({ error: 'Invalid master passphrase verifier' });
  }

  res.json({ success: true, vaultId: vault.id, name: vault.name, salt: vault.salt });
});

// 2. Vault Items (Encrypted Blobs)
router.get('/:id/items', async (req: Request, res: Response) => {
  const userId = req.user!.userId;
  const { id } = req.params;

  const vault = await prepare('SELECT id FROM encrypted_vaults WHERE id = $1 AND userId = $2').get(id, userId);
  if (!vault) return res.status(404).json({ error: 'Vault not found' });

  const items = await prepare(`
    SELECT id, encryptedName, encryptedData, iv, mimeType, size, createdAt, updatedAt
    FROM vault_items
    WHERE vaultId = $1 AND userId = $2
    ORDER BY createdAt DESC
  `).all(id, userId);

  res.json(items);
});

// Add encrypted item to vault
router.post('/:id/items', async (req: Request, res: Response) => {
  const userId = req.user!.userId;
  const { id } = req.params;
  const { encryptedName, encryptedData, iv, mimeType = 'text/plain', size = 0 } = req.body;

  if (!encryptedName || !encryptedData || !iv) {
    return res.status(400).json({ error: 'encryptedName, encryptedData, and iv are required' });
  }

  const vault = await prepare('SELECT id FROM encrypted_vaults WHERE id = $1 AND userId = $2').get(id, userId);
  if (!vault) return res.status(404).json({ error: 'Vault not found' });

  const itemId = uuidv4();
  const item = await prepare(`
    INSERT INTO vault_items (id, vaultId, userId, encryptedName, encryptedData, iv, mimeType, size)
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
    RETURNING *
  `).get(itemId, id, userId, encryptedName, encryptedData, iv, mimeType, size);

  res.status(201).json(item);
});

// Delete item from vault
router.delete('/:id/items/:itemId', async (req: Request, res: Response) => {
  const userId = req.user!.userId;
  const { id, itemId } = req.params;

  await prepare('DELETE FROM vault_items WHERE id = $1 AND vaultId = $2 AND userId = $3').run(itemId, id, userId);
  res.json({ success: true });
});

// Delete entire vault
router.delete('/:id', async (req: Request, res: Response) => {
  const userId = req.user!.userId;
  const { id } = req.params;

  const vault = await prepare('SELECT id FROM encrypted_vaults WHERE id = $1 AND userId = $2').get(id, userId);
  if (!vault) return res.status(404).json({ error: 'Vault not found' });
  await prepare('DELETE FROM vault_items WHERE vaultId = $1 AND userId = $2').run(id, userId);
  await prepare('DELETE FROM encrypted_vaults WHERE id = $1 AND userId = $2').run(id, userId);
  res.json({ success: true });
});

export default router;
