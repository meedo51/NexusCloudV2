import { Router, Request, Response } from 'express';
import { v4 as uuidv4 } from 'uuid';
import path from 'path';
import fs from 'fs';
import archiver from 'archiver';
import AdmZip from 'adm-zip';
import zlib from 'zlib';
import { prepare, checkQuota, recalculateUsedStorage, logActivity, logFileDeletion, pruneFileDeletions, isFileTypeAllowed } from '../database';
import { authenticateToken } from '../middleware/auth';
import { upload, fixOriginalName } from '../middleware/upload';
import * as storage from '../services/storage';
import { getAccessibleFile } from '../services/access';
import { jobQueue } from '../services/queue';
import { shouldExtract } from '../services/text-extractor';
import { triggerAutomations } from './automations';
import { FileEntry } from '../types';
import { queueVideoTranscode } from '../services/video-transcode-queue';
import { transcodeEvents } from '../services/transcode-events';

/** A parent folder id is acceptable only if it is null or a live folder owned by the user. */
async function ownsParent(userId: string, folderId: string | null | undefined): Promise<boolean> {
  if (!folderId) return true;
  const f = await prepare('SELECT id FROM files WHERE id = $? AND userId = $? AND isFolder = TRUE AND deletedAt IS NULL').get(folderId, userId);
  return !!f;
}

/**
 * Delete everything stored for a file row: content, poster thumbnail and
 * version snapshots (never throws). Used by permanent delete / trash purge.
 */
async function removeContent(entry: { id?: string; isFolder?: boolean; path?: string | null; thumbnailPath?: string | null }): Promise<void> {
  if (entry.isFolder) return;
  await storage.removeQuietly(entry.path);
  await storage.removeQuietly(entry.thumbnailPath);
  if (entry.id) {
    const versions = await prepare('SELECT storagePath FROM file_versions WHERE fileId = $?').all(entry.id) as any[];
    for (const v of versions) if (v.storagePath && v.storagePath !== entry.path) await storage.removeQuietly(v.storagePath);
  }
}

const router = Router();
router.use(authenticateToken);

const UUID_REGEX = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;
function isUUID(str: string): boolean {
  return typeof str === 'string' && UUID_REGEX.test(str);
}

router.param('id', (req: Request, res: Response, next, id) => {
  if (!isUUID(id)) {
    if (req.method === 'DELETE') {
      res.json({ message: 'File deleted' });
      return;
    }
    res.status(404).json({ error: 'File not found' });
    return;
  }
  next();
});

async function checkConflict(id: string, userId: string, clientVersion?: number): Promise<{ conflict: false } | { conflict: true; serverFile: FileEntry }> {
  if (clientVersion === undefined || clientVersion === null) return { conflict: false };
  const file = await prepare('SELECT * FROM files WHERE id = $? AND userId = $?').get(id, userId) as FileEntry | undefined;
  if (!file) return { conflict: false };
  if (file.version !== clientVersion) return { conflict: true, serverFile: file };
  return { conflict: false };
}

router.get('/allowed-types', async (_req: Request, res: Response) => {
  try {
    const types = await prepare(
      'SELECT id, extension, mimeType, name, category, enabled, isCustom, icon FROM file_type_config WHERE enabled = TRUE ORDER BY category, extension'
    ).all() as any[];
    res.json(types);
  } catch (err: any) {
    console.error('Fetch allowed types error:', err);
    res.status(500).json({ error: 'Failed to fetch allowed file types' });
  }
});

router.get('/sync', async (req: Request, res: Response) => {
  const userId = req.user!.userId;
  const sinceRaw = typeof req.query.since === 'string' && req.query.since ? req.query.since : null;
  const since = sinceRaw ? new Date(sinceRaw) : null;
  const hasSince = since && !isNaN(since.getTime());
  const changed = await prepare(
    hasSince
      ? 'SELECT * FROM files WHERE userId = $1 AND (updatedAt > $2 OR (deletedAt IS NOT NULL AND deletedAt > $2))'
      : 'SELECT * FROM files WHERE userId = $1'
  ).all(...(hasSince ? [userId, since] : [userId])) as FileEntry[];
  const deletions = await prepare(
    hasSince
      ? 'SELECT fileId FROM file_deletions WHERE userId = $1 AND deletedAt > $2'
      : 'SELECT fileId FROM file_deletions WHERE userId = $1'
  ).all(...(hasSince ? [userId, since] : [userId])) as any[];
  await pruneFileDeletions(userId);
  const truncated = changed.map(({ path: _path, ...rest }) => rest);
  res.json({
    changed: truncated,
    deletedIds: deletions.map((d: any) => d.fileId),
    serverTime: new Date().toISOString(),
  });
});

router.get('/', async (req: Request, res: Response) => {
  const { folderId, search, type, sortBy = 'createdAt', sortOrder = 'desc' } = req.query;
  const userId = req.user!.userId;
  let sql = 'SELECT * FROM files WHERE userId = $? AND deletedAt IS NULL';
  const params: any[] = [userId];
  if (folderId) { sql += ' AND folderId = $?'; params.push(folderId); }
  else { sql += ' AND folderId IS NULL'; }
  if (search) { sql += ' AND (name ILIKE $? OR originalName ILIKE $?)'; params.push(`%${search}%`, `%${search}%`); }
  if (type) { sql += ' AND mimeType LIKE $?'; params.push(`${type}%`); }
  const allowedSortFields = ['name', 'size', 'createdAt', 'updatedAt'];
  const sortField = allowedSortFields.includes(sortBy as string) ? sortBy : 'createdAt';
  const order = sortOrder === 'asc' ? 'ASC' : 'DESC';
  sql += ` ORDER BY isFolder DESC, ${sortField} ${order}`;
  const files = await prepare(sql).all(...params);
  res.json(files);
});

router.get('/trash', async (req: Request, res: Response) => {
  const { sortBy = 'deletedAt', sortOrder = 'desc' } = req.query;
  const userId = req.user!.userId;
  const allowedSortFields = ['name', 'size', 'deletedAt', 'createdAt'];
  const sortField = allowedSortFields.includes(sortBy as string) ? sortBy : 'deletedAt';
  const order = sortOrder === 'asc' ? 'ASC' : 'DESC';
  const files = await prepare(
    `SELECT * FROM files WHERE userId = $? AND deletedAt IS NOT NULL ORDER BY isFolder DESC, ${sortField} ${order}`
  ).all(userId);
  res.json(files);
});

router.post('/trash/purge-old', async (req: Request, res: Response) => {
  const userId = req.user!.userId;
  const cutoff = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
  const oldFiles = await prepare(
    'SELECT * FROM files WHERE userId = $? AND deletedAt IS NOT NULL AND deletedAt < $?'
  ).all(userId, cutoff) as FileEntry[];
  for (const file of oldFiles) {
    await removeContent(file);
    if (file.isFolder) {
      const descendants = await prepare("SELECT * FROM files WHERE folderId = $? AND userId = $?").all(file.id, userId) as FileEntry[];
      for (const d of descendants) { await removeContent(d); await logFileDeletion(userId, d.id); }
      await prepare("DELETE FROM files WHERE folderId = $? AND userId = $?").run(file.id, userId);
    }
    await logFileDeletion(userId, file.id);
    await prepare('DELETE FROM files WHERE id = $? AND userId = $?').run(file.id, userId);
  }
  await recalculateUsedStorage(userId);
  res.json({ message: `Purged ${oldFiles.length} old items from trash` });
});

router.post('/trash/purge', async (req: Request, res: Response) => {
  const userId = req.user!.userId;
  const trashFiles = await prepare('SELECT * FROM files WHERE userId = $? AND deletedAt IS NOT NULL').all(userId) as FileEntry[];
  for (const file of trashFiles) {
    await removeContent(file);
    if (file.isFolder) {
      const descendants = await prepare("SELECT * FROM files WHERE folderId = $? AND userId = $?").all(file.id, userId) as FileEntry[];
      for (const d of descendants) { await removeContent(d); await logFileDeletion(userId, d.id); }
      await prepare("DELETE FROM files WHERE folderId = $? AND userId = $?").run(file.id, userId);
    }
    await logFileDeletion(userId, file.id);
    await prepare('DELETE FROM files WHERE id = $? AND userId = $?').run(file.id, userId);
  }
  await recalculateUsedStorage(userId);
  res.json({ message: `Trash emptied (${trashFiles.length} items)` });
});

router.get('/search', async (req: Request, res: Response) => {
  const { q, type } = req.query;
  const userId = req.user!.userId;
  if (!q || typeof q !== 'string' || !q.trim()) { res.json([]); return; }
  const queryStr = q.trim();
  const searchQ = `%${queryStr}%`;

  try {
    let sql = `
      SELECT f.*,
        (
          COALESCE(ts_rank(fc.searchVector, websearch_to_tsquery('english', $?)), 0) * 1.5 +
          COALESCE(ts_rank(to_tsvector('english', COALESCE(f.originalName, '') || ' ' || COALESCE(f.name, '')), websearch_to_tsquery('english', $?)), 0) * 2.0 +
          CASE WHEN f.originalName ILIKE $? OR f.name ILIKE $? THEN 1.0 ELSE 0.0 END
        ) AS rank,
        CASE 
          WHEN fc.searchVector IS NOT NULL AND fc.searchVector @@ websearch_to_tsquery('english', $?)
          THEN ts_headline('english', fc.contentText, websearch_to_tsquery('english', $?), 'StartSel=<b>, StopSel=</b>, MaxWords=30, MinWords=15, ShortWord=3, HighlightAll=FALSE')
          ELSE NULL
        END AS snippet
      FROM files f
      LEFT JOIN file_contents fc ON f.id = fc.fileId
      WHERE f.userId = $? AND f.deletedAt IS NULL
        AND (
          to_tsvector('english', COALESCE(f.originalName, '') || ' ' || COALESCE(f.name, '')) @@ websearch_to_tsquery('english', $?)
          OR f.originalName ILIKE $?
          OR f.name ILIKE $?
          OR (fc.searchVector IS NOT NULL AND fc.searchVector @@ websearch_to_tsquery('english', $?))
        )
    `;
    const params: any[] = [
      queryStr, queryStr, searchQ, searchQ,
      queryStr, queryStr,
      userId,
      queryStr, searchQ, searchQ, queryStr
    ];
    if (type) { sql += ' AND f.mimeType LIKE $?'; params.push(`${type}%`); }
    sql += ' ORDER BY rank DESC, f.isFolder DESC, f.createdAt DESC LIMIT 100';

    const files = await prepare(sql).all(...params) as any[];
    const results = [];
    for (const f of files) {
      const breadcrumb: { id: string; name: string }[] = [];
      let current = f.folderId;
      while (current) {
        const parent = await prepare('SELECT id, name FROM files WHERE id = $? AND userId = $?').get(current, userId) as any;
        if (!parent) break;
        breadcrumb.unshift({ id: parent.id, name: parent.name });
        current = parent.folderId;
      }
      results.push({ ...f, parentPath: breadcrumb });
    }
    res.json(results);
    return;
  } catch (err) {
    console.warn('Files search fallback:', err);
  }

  let sql = 'SELECT * FROM files WHERE userId = $? AND deletedAt IS NULL AND (name ILIKE $? OR originalName ILIKE $?)';
  const params: any[] = [userId, searchQ, searchQ];
  if (type) { sql += ' AND mimeType LIKE $?'; params.push(`${type}%`); }
  sql += ' ORDER BY isFolder DESC, createdAt DESC LIMIT 100';
  const files = await prepare(sql).all(...params) as FileEntry[];
  const results = [];
  for (const f of files) {
    const breadcrumb: { id: string; name: string }[] = [];
    let current = f.folderId;
    while (current) {
      const parent = await prepare('SELECT id, name FROM files WHERE id = $? AND userId = $?').get(current, userId) as any;
      if (!parent) break;
      breadcrumb.unshift({ id: parent.id, name: parent.name });
      current = parent.folderId;
    }
    results.push({ ...f, parentPath: breadcrumb });
  }
  res.json(results);
});

router.get('/breadcrumb', async (req: Request, res: Response) => {
  const { folderId } = req.query;
  const userId = req.user!.userId;
  const breadcrumb: { id: string; name: string }[] = [];
  let current = folderId as string | null;
  while (current) {
    const folder = await prepare('SELECT id, name FROM files WHERE id = $? AND userId = $? AND isFolder = TRUE').get(current, userId) as any;
    if (!folder) break;
    breadcrumb.unshift({ id: folder.id, name: folder.name });
    current = folder.folderId;
  }
  res.json(breadcrumb);
});

router.get('/favorites', async (req: Request, res: Response) => {
  const userId = req.user!.userId;
  const favorites = await prepare(`
    SELECT f.* FROM favorites f JOIN files fi ON f.itemId = fi.id
    WHERE f.userId = $? AND fi.deletedAt IS NULL ORDER BY f.createdAt DESC
  `).all(userId) as any[];
  const items = [];
  for (const fav of favorites) {
    const item = await prepare('SELECT * FROM files WHERE id = $?').get(fav.itemId) as FileEntry | undefined;
    if (item) items.push({ ...fav, item });
  }
  res.json(items);
});

router.get('/quota', async (req: Request, res: Response) => {
  const userId = req.user!.userId;
  const q = await checkQuota(userId, 0);
  res.json({ used: q.used, quota: q.quota, remaining: q.remaining, percent: Math.round((q.used / q.quota) * 100) });
});

router.get('/all-folders', async (req: Request, res: Response) => {
  const userId = req.user!.userId;
  const folders = await prepare(
    "SELECT id, name, folderId as \"parentId\" FROM files WHERE userId = $? AND isFolder = TRUE AND deletedAt IS NULL ORDER BY name"
  ).all(userId);
  res.json(folders);
});

router.post('/upload', upload.single('file'), async (req: Request, res: Response) => {
  if (!req.file) { res.status(400).json({ error: 'No file uploaded' }); return; }
  const originalName = fixOriginalName(req.file.originalname);
  const ext = path.extname(originalName).toLowerCase();
  if (ext && !(await isFileTypeAllowed(ext))) {
    fs.unlink(req.file.path, () => {});
    res.status(403).json({ error: `Upload of ${ext} files is disabled by administrator` });
    return;
  }
  const { folderId, parentId } = req.body;
  const effectiveFolderId = parentId !== undefined
    ? (typeof parentId === 'string' && parentId.trim() ? parentId.trim() : null)
    : (folderId || null);
  const userId = req.user!.userId;
  if (!(await ownsParent(userId, effectiveFolderId))) { fs.unlink(req.file.path, () => {}); res.status(404).json({ error: 'Target folder not found' }); return; }
  const q = await checkQuota(userId, req.file.size);
  if (!q.allowed) { fs.unlink(req.file.path, () => {}); res.status(403).json({ error: `Storage quota exceeded. ${q.remaining} bytes remaining` }); return; }
  const id = uuidv4();
  const file = req.file;
  // Move the temp upload into the configured storage (Object Storage or local disk).
  const storedRef = await storage.storeUploadedFile(file.path, userId, ext, file.mimetype);
  const isVideo = file.mimetype.startsWith('video/') ||
    ['.mkv', '.mov', '.avi', '.wmv', '.flv', '.webm', '.mp4', '.m4v'].includes(ext);
  const transcodeStatus = isVideo ? 'pending' : 'ready';

  const fileEntry: FileEntry = {
    id,
    name: path.basename(storedRef),
    originalName,
    mimeType: file.mimetype,
    size: file.size,
    path: storedRef,
    folderId: effectiveFolderId,
    userId,
    isFolder: false,
    deletedAt: null,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    version: 1,
    transcodeStatus,
  };

  await prepare(`
    INSERT INTO files (id, name, originalName, mimeType, size, path, folderId, userId, isFolder, transcode_status, createdAt, updatedAt) 
    VALUES ($?, $?, $?, $?, $?, $?, $?, $?, $?, $?, $?, $?)
  `).run(id, fileEntry.name, fileEntry.originalName, fileEntry.mimeType, fileEntry.size, fileEntry.path, fileEntry.folderId, fileEntry.userId, false, transcodeStatus, fileEntry.createdAt, fileEntry.updatedAt);
  await recalculateUsedStorage(userId);
  await logActivity({ userId, action: 'upload', itemType: 'file', itemId: String(id), itemName: fileEntry.originalName, details: { size: fileEntry.size, mimeType: fileEntry.mimeType }, ipAddress: String(req.ip || ''), userAgent: String(req.headers['user-agent'] || '') });
  triggerAutomations(userId, 'file_upload', { file: fileEntry }).catch(() => {});
  // Index text content for full-text search (PDF, DOCX, text files...).
  if (process.env.ENABLE_FULLTEXT_SEARCH !== 'false' && shouldExtract(fileEntry.mimeType, originalName)) {
    jobQueue.add('extract-text', { fileId: id, filePath: fileEntry.path, mimeType: fileEntry.mimeType, fileName: originalName });
  }

  if (isVideo) {
    queueVideoTranscode({
      fileId: id,
      userId,
      inputPath: fileEntry.path,
      originalName: fileEntry.originalName,
    }).catch(err => console.warn('[Upload] Failed to queue video transcode:', err));
  }

  res.status(201).json(fileEntry);
});

router.post('/folder', async (req: Request, res: Response) => {
  const { name, parentId, clientId } = req.body;
  const userId = req.user!.userId;
  if (!name) { res.status(400).json({ error: 'Folder name is required' }); return; }
  if (!(await ownsParent(userId, parentId))) { res.status(404).json({ error: 'Target folder not found' }); return; }
  const id = clientId && /^[0-9a-fA-F-]{36}$/.test(clientId) ? clientId : uuidv4();
  const now = new Date().toISOString();
  await prepare(`INSERT INTO files (id, name, originalName, mimeType, size, path, folderId, userId, isFolder, createdAt, updatedAt) VALUES ($?, $?, $?, $?, $?, $?, $?, $?, $?, $?, $?)`).run(id, name, name, 'application/folder', 0, '', parentId || null, userId, true, now, now);
  const folder = await prepare('SELECT * FROM files WHERE id = $?').get(id);
  res.status(201).json(folder);
});

const handleCreateFile = async (req: Request, res: Response) => {
  const { name, content, parentId, folderId, clientId } = req.body;
  const userId = req.user!.userId;
  if (!name) { res.status(400).json({ error: 'File name is required' }); return; }

  // Validation: ensure parentId is an optional string or null if provided
  if (parentId !== undefined && parentId !== null && typeof parentId !== 'string') {
    res.status(400).json({ error: 'parentId must be a string or null' });
    return;
  }

  const ext = path.extname(name).toLowerCase();
  if (ext && !(await isFileTypeAllowed(ext))) {
    res.status(403).json({ error: `Creation of ${ext} files is disabled by administrator` });
    return;
  }
  const byteLen = Buffer.byteLength(content || '', 'utf-8');
  const q = await checkQuota(userId, byteLen);
  if (!q.allowed) { res.status(403).json({ error: `Storage quota exceeded. ${q.remaining} bytes remaining` }); return; }
  const id = clientId && /^[0-9a-fA-F-]{36}$/.test(clientId) ? clientId : uuidv4();
  {
    const rawParent = parentId !== undefined ? parentId : folderId;
    const parent = typeof rawParent === 'string' && rawParent.trim() ? rawParent.trim() : null;
    if (!(await ownsParent(userId, parent))) { res.status(404).json({ error: 'Target folder not found' }); return; }
  }
  const filePath = storage.newObjectRef(userId, path.extname(name) || '.txt');
  const safeName = path.basename(filePath);
  await storage.put(filePath, Buffer.from(content || '', 'utf-8'), 'text/plain; charset=utf-8');
  const mimeType = name.endsWith('.md') ? 'text/markdown' : name.endsWith('.html') ? 'text/html' : name.endsWith('.css') ? 'text/css' : name.endsWith('.js') ? 'text/javascript' : name.endsWith('.json') ? 'application/json' : name.endsWith('.py') ? 'text/x-python' : name.endsWith('.ts') || name.endsWith('.tsx') ? 'text/typescript' : name.endsWith('.jsx') ? 'text/javascript' : name.endsWith('.yaml') || name.endsWith('.yml') ? 'text/yaml' : name.endsWith('.xml') ? 'text/xml' : name.endsWith('.sql') ? 'text/sql' : name.endsWith('.sh') ? 'text/x-shellscript' : 'text/plain';
  const now = new Date().toISOString();

  // Resolve target directory ID from parentId (preferred) or folderId
  const rawParentId = parentId !== undefined ? parentId : folderId;
  const effectiveParentId = typeof rawParentId === 'string' && rawParentId.trim() ? rawParentId.trim() : null;

  await prepare(`INSERT INTO files (id, name, originalName, mimeType, size, path, folderId, userId, isFolder, createdAt, updatedAt) VALUES ($?, $?, $?, $?, $?, $?, $?, $?, $?, $?, $?)`).run(id, safeName, name, mimeType, byteLen, filePath, effectiveParentId, userId, false, now, now);
  await recalculateUsedStorage(userId);
  const created = await prepare('SELECT * FROM files WHERE id = $?').get(id) as FileEntry;
  await logActivity({ userId, action: 'create', itemType: 'file', itemId: id, itemName: name, details: { folderId: effectiveParentId, parentId: effectiveParentId }, ipAddress: String(req.ip || ''), userAgent: String(req.headers['user-agent'] || '') });
  triggerAutomations(userId, 'file_upload', { file: created }).catch(() => {});
  res.status(201).json({
    ...created,
    folderId: created.folderId || effectiveParentId,
    parentId: created.folderId || effectiveParentId,
  });
};

router.post('/', handleCreateFile);
router.post('/create', handleCreateFile);

// SSE endpoint for live video transcode progress updates
router.get('/transcode/events', (req: Request, res: Response) => {
  const userId = req.user!.userId;
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  res.write(`data: ${JSON.stringify({ type: 'connected', userId })}\n\n`);

  transcodeEvents.addSSEClient(userId, res);
});

// Endpoint to query current transcode status
router.get('/:id/transcode-status', async (req: Request, res: Response) => {
  const id = req.params.id as string;
  const userId = req.user!.userId;
  const file = await prepare('SELECT id, transcode_status, thumbnail_path FROM files WHERE id = $? AND userId = $?').get(id, userId) as any;
  if (!file) {
    res.status(404).json({ error: 'File not found' });
    return;
  }
  res.json({
    fileId: file.id,
    status: file.transcodeStatus || 'ready',
    thumbnailUrl: file.thumbnailPath ? `/api/thumbnail/${file.id}` : null,
  });
});

router.get('/:id/content', async (req: Request, res: Response) => {
  const id = req.params.id as string;
  const userId = req.user!.userId;
  const file = await prepare('SELECT * FROM files WHERE id = $? AND userId = $? AND deletedAt IS NULL').get(id, userId) as FileEntry | undefined;
  if (!file || file.isFolder) { res.status(404).json({ error: 'File not found' }); return; }
  if (!(await storage.exists(file.path))) { res.status(404).json({ error: 'File not found in storage' }); return; }
  const content = await storage.readText(file.path);
  res.json({ content, mimeType: file.mimeType, name: file.originalName });
});

router.get('/:id/info', async (req: Request, res: Response) => {
  const id = req.params.id as string;
  const userId = req.user!.userId;
  const file = await prepare('SELECT * FROM files WHERE id = $? AND userId = $? AND deletedAt IS NULL').get(id, userId) as FileEntry | undefined;
  if (!file || file.isFolder) { res.status(404).json({ error: 'File not found' }); return; }
  if (!(await storage.exists(file.path))) { res.status(404).json({ error: 'File not found in storage' }); return; }
  const content = await storage.readText(file.path);
  const lineCount = content.split('\n').length;
  res.json({
    id: file.id, name: file.name, originalName: file.originalName,
    mimeType: file.mimeType, size: file.size, lineCount,
    encoding: 'UTF-8', createdAt: file.createdAt, updatedAt: file.updatedAt,
  });
});

router.put('/:id/content', async (req: Request, res: Response) => {
  const id = req.params.id as string;
  const { content, clientVersion } = req.body;
  const userId = req.user!.userId;
  if (content === undefined) { res.status(400).json({ error: 'Content is required' }); return; }
  const file = await prepare('SELECT * FROM files WHERE id = $? AND userId = $? AND deletedAt IS NULL').get(id, userId) as FileEntry | undefined;
  if (!file || file.isFolder) { res.status(404).json({ error: 'File not found' }); return; }
  const conflict = await checkConflict(id, userId, clientVersion);
  if (conflict.conflict) {
    res.status(409).json({ error: 'Conflict', serverFile: { ...conflict.serverFile, path: undefined } });
    return;
  }
  const newSize = Buffer.byteLength(content, 'utf-8');
  if (newSize > 5 * 1024 * 1024) { res.status(413).json({ error: 'File exceeds 5MB editing limit' }); return; }
  const sizeDiff = newSize - file.size;
  if (sizeDiff > 0) { const q = await checkQuota(userId, sizeDiff); if (!q.allowed) { res.status(403).json({ error: `Storage quota exceeded. ${q.remaining} bytes remaining` }); return; } }
  const maxVer = await prepare('SELECT MAX(versionNumber) as v FROM file_versions WHERE fileId = $?').get(id) as any;
  const nextVer = (maxVer?.v || 0) + 1;
  const versionId = uuidv4();
  // Snapshot the current content as its own object (previously every version
  // pointed at the live file, so all "versions" showed the latest content).
  const versionRef = storage.newObjectRef(userId, path.extname(file.name), 'versions');
  if (await storage.exists(file.path)) {
    await storage.copy(file.path, versionRef);
    await prepare('INSERT INTO file_versions (id, fileId, versionNumber, size, storagePath, createdBy, createdAt) VALUES ($?, $?, $?, $?, $?, $?, $?)').run(versionId, id, nextVer, file.size, versionRef, userId, new Date().toISOString());
  }
  await storage.put(file.path, Buffer.from(content, 'utf-8'), file.mimeType);
  const updatedAt = new Date().toISOString();
  await prepare('UPDATE files SET size = $?, version = version + 1, updatedAt = $? WHERE id = $?').run(newSize, updatedAt, id);
  await recalculateUsedStorage(userId);
  const updated = await prepare('SELECT * FROM files WHERE id = $?').get(id);
  res.json(updated);
});

router.put('/:id/rename', async (req: Request, res: Response) => {
  const id = req.params.id as string;
  const { name, clientVersion } = req.body;
  const userId = req.user!.userId;
  if (!name) { res.status(400).json({ error: 'New name is required' }); return; }
  const file = await prepare('SELECT * FROM files WHERE id = $? AND userId = $? AND deletedAt IS NULL').get(id, userId) as FileEntry | undefined;
  if (!file) { res.status(404).json({ error: 'File not found' }); return; }
  const conflict = await checkConflict(id, userId, clientVersion);
  if (conflict.conflict) {
    res.status(409).json({ error: 'Conflict', serverFile: { ...conflict.serverFile, path: undefined } });
    return;
  }
  const updatedAt = new Date().toISOString();
  if (file.isFolder) {
    await prepare('UPDATE files SET name = $?, originalName = $?, version = version + 1, updatedAt = $? WHERE id = $?').run(name, name, updatedAt, id);
  } else {
    // Rename is metadata-only: stored object names are random and never derived
    // from user input (the old on-disk rename allowed path traversal).
    const ext = path.extname(file.originalName || file.name);
    const newName = ext && !name.endsWith(ext) ? `${name}${ext}` : name;
    await prepare('UPDATE files SET originalName = $?, version = version + 1, updatedAt = $? WHERE id = $?').run(newName, updatedAt, id);
  }
  const updated = await prepare('SELECT * FROM files WHERE id = $?').get(id);
  await logActivity({ userId, action: 'rename', itemType: file.isFolder ? 'folder' : 'file', itemId: id, itemName: name, details: { oldName: file.originalName || file.name }, ipAddress: String(req.ip || ''), userAgent: String(req.headers['user-agent'] || '') });
  res.json(updated);
});

async function softDeleteEntry(id: string, userId: string, deletedAt: string): Promise<void> {
  const file = await prepare('SELECT * FROM files WHERE id = $? AND userId = $?').get(id, userId) as FileEntry | undefined;
  if (!file) return;
  await prepare('UPDATE files SET deletedAt = $? WHERE id = $? AND userId = $?').run(deletedAt, id, userId);
  if (file.isFolder) {
    const children = await prepare('SELECT * FROM files WHERE folderId = $? AND userId = $?').all(id, userId) as FileEntry[];
    for (const child of children) await softDeleteEntry(child.id, userId, deletedAt);
  }
}

async function restoreEntry(id: string, userId: string): Promise<void> {
  const file = await prepare('SELECT * FROM files WHERE id = $? AND userId = $?').get(id, userId) as FileEntry | undefined;
  if (!file) return;
  await prepare('UPDATE files SET deletedAt = NULL WHERE id = $? AND userId = $?').run(id, userId);
  if (file.isFolder) {
    const children = await prepare('SELECT * FROM files WHERE folderId = $? AND userId = $?').all(id, userId) as FileEntry[];
    for (const child of children) await restoreEntry(child.id, userId);
  }
}

router.delete('/:id', async (req: Request, res: Response) => {
  const id = req.params.id as string;
  const userId = req.user!.userId;
  const { clientVersion } = req.query as { clientVersion?: string };
  const file = await prepare('SELECT * FROM files WHERE id = $? AND userId = $? AND deletedAt IS NULL').get(id, userId) as FileEntry | undefined;
  if (!file) { res.status(404).json({ error: 'File not found' }); return; }
  const cv = clientVersion ? parseInt(clientVersion, 10) : undefined;
  const conflict = await checkConflict(id, userId, cv);
  if (conflict.conflict) {
    res.status(409).json({ error: 'Conflict', serverFile: { ...conflict.serverFile, path: undefined } });
    return;
  }
  const deletedAt = new Date().toISOString();
  await softDeleteEntry(id, userId, deletedAt);
  await recalculateUsedStorage(userId);
  await logActivity({ userId, action: 'delete', itemType: 'file', itemId: id, itemName: file.originalName || file.name, ipAddress: String(req.ip || ''), userAgent: String(req.headers['user-agent'] || '') });
  triggerAutomations(userId, 'file_delete', { fileId: id, file }).catch(() => {});
  res.json({ message: 'File moved to trash', deletedAt });
});

router.post('/:id/restore', async (req: Request, res: Response) => {
  const id = req.params.id as string;
  const userId = req.user!.userId;
  const { clientVersion } = req.body as { clientVersion?: number };
  const file = await prepare('SELECT * FROM files WHERE id = $? AND userId = $? AND deletedAt IS NOT NULL').get(id, userId) as FileEntry | undefined;
  if (!file) { res.status(404).json({ error: 'File not found in trash' }); return; }
  const conflict = await checkConflict(id, userId, clientVersion);
  if (conflict.conflict) {
    res.status(409).json({ error: 'Conflict', serverFile: { ...conflict.serverFile, path: undefined } });
    return;
  }
  await restoreEntry(id, userId);
  await recalculateUsedStorage(userId);
  await logActivity({ userId, action: 'restore', itemType: 'file', itemId: id, itemName: file.originalName || file.name, ipAddress: String(req.ip || ''), userAgent: String(req.headers['user-agent'] || '') });
  res.json({ message: 'File restored' });
});

router.post('/trash/restore-all', async (req: Request, res: Response) => {
  const userId = req.user!.userId;
  const files = await prepare('SELECT * FROM files WHERE userId = $? AND deletedAt IS NOT NULL').all(userId) as FileEntry[];
  for (const file of files) {
    await restoreEntry(file.id, userId);
  }
  await recalculateUsedStorage(userId);
  res.json({ message: `${files.length} items restored` });
});

router.delete('/:id/permanent', async (req: Request, res: Response) => {
  const id = req.params.id as string;
  const userId = req.user!.userId;
  const { clientVersion } = req.query as { clientVersion?: string };
  const file = await prepare('SELECT * FROM files WHERE id = $? AND userId = $? AND deletedAt IS NOT NULL').get(id, userId) as FileEntry | undefined;
  if (!file) { res.status(404).json({ error: 'File not found in trash' }); return; }
  const cv = clientVersion ? parseInt(clientVersion, 10) : undefined;
  const conflict = await checkConflict(id, userId, cv);
  if (conflict.conflict) {
    res.status(409).json({ error: 'Conflict', serverFile: { ...conflict.serverFile, path: undefined } });
    return;
  }
  if (file.isFolder) {
    const descendants = await prepare('SELECT * FROM files WHERE folderId = $? AND userId = $?').all(id, userId) as FileEntry[];
    for (const d of descendants) { await removeContent(d); await logFileDeletion(userId, d.id); }
    await prepare("DELETE FROM files WHERE folderId = $? AND userId = $?").run(id, userId);
  }
  await removeContent(file);
  await logFileDeletion(userId, id);
  await prepare('DELETE FROM files WHERE id = $? AND userId = $?').run(id, userId);
  await recalculateUsedStorage(userId);
  await logActivity({ userId, action: 'permanent_delete', itemType: 'file', itemId: id, itemName: file.originalName || file.name, ipAddress: String(req.ip || ''), userAgent: String(req.headers['user-agent'] || '') });
  res.json({ message: 'File permanently deleted' });
});

router.post('/:id/favorite', async (req: Request, res: Response) => {
  const id = req.params.id as string;
  const userId = req.user!.userId;
  const file = await prepare('SELECT * FROM files WHERE id = $? AND userId = $?').get(id, userId) as FileEntry | undefined;
  if (!file) { res.status(404).json({ error: 'File not found' }); return; }
  const existing = await prepare('SELECT id FROM favorites WHERE userId = $? AND itemId = $?').get(userId, id);
  if (existing) {
    await prepare('DELETE FROM favorites WHERE userId = $? AND itemId = $?').run(userId, id);
    res.json({ favorited: false });
  } else {
    const favId = uuidv4();
    await prepare('INSERT INTO favorites (id, userId, itemId) VALUES ($?, $?, $?)').run(favId, userId, id);
    res.json({ favorited: true });
  }
});

/**
 * Inline content for <img>/<video>/<audio> (Range-aware, works for local and
 * Object Storage files). Accessible to the owner and to workspace members.
 * Auth: bearer, GET ?token=, or the httpOnly media cookie.
 */
router.get('/:id/raw', async (req: Request, res: Response) => {
  const id = req.params.id as string;
  const file = await getAccessibleFile(req.user!.userId, id);
  if (!file || file.isFolder || file.deletedAt) { res.status(404).json({ error: 'File not found' }); return; }
  const sent = await storage.sendObject(req, res, file.path, { contentType: file.mimeType, disposition: 'inline', filename: file.originalName });
  if (!sent) res.status(404).json({ error: 'File not found in storage' });
});

router.get('/:id/download', async (req: Request, res: Response) => {
  const id = req.params.id as string;
  const userId = req.user!.userId;
  const file = await prepare('SELECT * FROM files WHERE id = $? AND userId = $? AND deletedAt IS NULL').get(id, userId) as FileEntry | undefined;
  if (!file || file.isFolder) { res.status(404).json({ error: 'File not found' }); return; }
  if (!(await storage.exists(file.path))) { res.status(404).json({ error: 'File not found in storage' }); return; }
  if (storage.isInitialRequest(req)) await logActivity({ userId, action: 'download', itemType: 'file', itemId: id, itemName: file.originalName, details: { size: file.size }, ipAddress: String(req.ip || ''), userAgent: String(req.headers['user-agent'] || '') });
  await storage.sendObject(req, res, file.path, { filename: file.originalName, contentType: file.mimeType, disposition: 'attachment' });
});

router.get('/:id/download-zip', async (req: Request, res: Response) => {
  const id = req.params.id as string;
  const userId = req.user!.userId;
  const folder = await prepare('SELECT * FROM files WHERE id = $? AND userId = $? AND isFolder = TRUE AND deletedAt IS NULL').get(id, userId) as FileEntry | undefined;
  if (!folder) { res.status(404).json({ error: 'Folder not found' }); return; }
  const archive = archiver('zip', { zlib: { level: 9 } });
  res.setHeader('Content-Type', 'application/zip');
  const zipName = `${folder.originalName || folder.name}.zip`;
  const encoded = encodeURIComponent(zipName);
  res.setHeader('Content-Disposition', `attachment; filename="${encoded}"; filename*=UTF-8''${encoded}`);
  archive.pipe(res);
  const rootEntries = await prepare('SELECT * FROM files WHERE folderId = $? AND userId = $? AND deletedAt IS NULL').all(id, userId) as FileEntry[];
  for (const entry of rootEntries) {
    if (entry.isFolder) await addFilesToArchive(entry.id, entry.originalName || entry.name, userId, archive);
    else await storage.appendObjectToArchive(archive, entry.path, entry.originalName);
  }
  archive.finalize();
});

router.get('/:id/preview', async (req: Request, res: Response) => {
  const id = req.params.id as string;
  const userId = req.user!.userId;
  const file = await prepare('SELECT * FROM files WHERE id = $? AND userId = $? AND deletedAt IS NULL').get(id, userId) as FileEntry | undefined;
  if (!file || file.isFolder) { res.status(404).json({ error: 'File not found' }); return; }
  if (!(await storage.exists(file.path))) { res.status(404).json({ error: 'File not found in storage' }); return; }
  const previewableTypes = ['image/', 'application/pdf', 'text/', 'application/json'];
  const canPreview = previewableTypes.some(t => file.mimeType.startsWith(t));
  if (!canPreview) { res.status(400).json({ error: 'File type not previewable' }); return; }
  if (file.mimeType.startsWith('image/') || file.mimeType === 'application/pdf') {
    await storage.sendObject(req, res, file.path, { contentType: file.mimeType });
  } else {
    const content = await storage.readText(file.path);
    res.json({ content, mimeType: file.mimeType, name: file.originalName });
  }
});

/** True when `targetId` is one of `ids` or sits somewhere inside one of them. */
async function isInsideAny(targetId: string, ids: string[], userId: string): Promise<boolean> {
  const moving = new Set(ids);
  let current: string | null = targetId;
  for (let depth = 0; current && depth < 256; depth++) {
    if (moving.has(current)) return true;
    const row = await prepare('SELECT folderId FROM files WHERE id = $? AND userId = $?').get(current, userId) as { folderId: string | null } | undefined;
    current = row?.folderId ?? null;
  }
  return false;
}

router.put('/:id/move', async (req: Request, res: Response) => {
  const id = req.params.id as string;
  const { folderId, clientVersion } = req.body;
  const userId = req.user!.userId;
  const file = await prepare('SELECT * FROM files WHERE id = $? AND userId = $? AND deletedAt IS NULL').get(id, userId) as FileEntry | undefined;
  if (!file) { res.status(404).json({ error: 'File not found' }); return; }
  const conflict = await checkConflict(id, userId, clientVersion);
  if (conflict.conflict) {
    res.status(409).json({ error: 'Conflict', serverFile: { ...conflict.serverFile, path: undefined } });
    return;
  }
  if (folderId) {
    if (await isInsideAny(folderId, [id], userId)) { res.status(400).json({ error: 'Cannot move a folder into itself' }); return; }
    const targetFolder = await prepare('SELECT * FROM files WHERE id = $? AND userId = $? AND isFolder = TRUE AND deletedAt IS NULL').get(folderId, userId);
    if (!targetFolder) { res.status(404).json({ error: 'Target folder not found' }); return; }
  }
  const updatedAt = new Date().toISOString();
  await prepare('UPDATE files SET folderId = $?, version = version + 1, updatedAt = $? WHERE id = $?').run(folderId || null, updatedAt, id);
  const updated = await prepare('SELECT * FROM files WHERE id = $?').get(id);
  await logActivity({ userId, action: 'move', itemType: file.isFolder ? 'folder' : 'file', itemId: id, itemName: file.originalName || file.name, details: { from: file.folderId, to: folderId || null }, ipAddress: String(req.ip || ''), userAgent: String(req.headers['user-agent'] || '') });
  res.json(updated);
});

router.get('/:id/details', async (req: Request, res: Response) => {
  const id = req.params.id as string;
  const userId = req.user!.userId;
  const file = await prepare('SELECT * FROM files WHERE id = $? AND userId = $? AND deletedAt IS NULL').get(id, userId) as FileEntry | undefined;
  if (!file) { res.status(404).json({ error: 'File or folder not found' }); return; }
  let itemCount = 0;
  if (file.isFolder) {
    const result = await prepare('SELECT COUNT(*)::int as count FROM files WHERE folderId = $? AND deletedAt IS NULL').get(id) as any;
    itemCount = result.count;
  }
  res.json({ ...file, itemCount });
});

async function addFilesToArchive(folderId: string, archivePath: string, userId: string, archive: archiver.Archiver) {
  const entries = await prepare('SELECT * FROM files WHERE folderId = $? AND userId = $? AND deletedAt IS NULL').all(folderId, userId) as FileEntry[];
  for (const entry of entries) {
    if (entry.isFolder) await addFilesToArchive(entry.id, path.posix.join(archivePath, entry.originalName || entry.name), userId, archive);
    else await storage.appendObjectToArchive(archive, entry.path, path.posix.join(archivePath, entry.originalName));
  }
}

router.post('/batch/zip', async (req: Request, res: Response) => {
  const { ids, zipName } = req.body;
  const userId = req.user!.userId;
  if (!ids || !Array.isArray(ids) || ids.length === 0) { res.status(400).json({ error: 'File IDs are required' }); return; }
  const placeholders = ids.map((_: any, i: number) => `$${i + 1}`).join(',');
  const entries = await prepare(`SELECT * FROM files WHERE id IN (${placeholders}) AND userId = $${ids.length + 1} AND deletedAt IS NULL`).all(...ids, userId) as FileEntry[];
  const archive = archiver('zip', { zlib: { level: 9 } });
  const zipBaseName = (zipName || 'batch-export').replace(/[^a-zA-Z0-9_-]/g, '_');
  res.setHeader('Content-Type', 'application/zip');
  const zipFilename = `${zipBaseName}.zip`;
  const encoded = encodeURIComponent(zipFilename);
  res.setHeader('Content-Disposition', `attachment; filename="${encoded}"; filename*=UTF-8''${encoded}`);
  archive.pipe(res);
  for (const entry of entries) {
    if (entry.isFolder) await addFilesToArchive(entry.id, entry.originalName || entry.name, userId, archive);
    else await storage.appendObjectToArchive(archive, entry.path, entry.originalName);
  }
  archive.finalize();
});

router.post('/batch/save-zip', async (req: Request, res: Response) => {
  const { ids, zipName, folderId } = req.body;
  const userId = req.user!.userId;
  if (!ids || !Array.isArray(ids) || ids.length === 0) { res.status(400).json({ error: 'File IDs are required' }); return; }
  if (!(await ownsParent(userId, folderId))) { res.status(404).json({ error: 'Target folder not found' }); return; }
  const placeholders = ids.map((_: any, i: number) => `$${i + 1}`).join(',');
  const entries = await prepare(`SELECT * FROM files WHERE id IN (${placeholders}) AND userId = $${ids.length + 1} AND deletedAt IS NULL`).all(...ids, userId) as FileEntry[];
  const name = (zipName || 'batch-export').replace(/[^a-zA-Z0-9_-]/g, '_');
  const zipId = uuidv4();
  fs.mkdirSync(storage.TEMP_DIR, { recursive: true });
  const tempZip = path.join(storage.TEMP_DIR, `${zipId}.zip`);
  const output = fs.createWriteStream(tempZip);
  const archive = archiver('zip', { zlib: { level: 9 } });
  archive.pipe(output);
  for (const entry of entries) {
    if (entry.isFolder) await addFilesToArchive(entry.id, entry.originalName || entry.name, userId, archive);
    else await storage.appendObjectToArchive(archive, entry.path, entry.originalName);
  }
  output.on('close', async () => {
    const size = archive.pointer();
    const q = await checkQuota(userId, size);
    if (!q.allowed) { fs.unlink(tempZip, () => {}); res.status(403).json({ error: 'Storage quota exceeded' }); return; }
    const zipPath = await storage.storeUploadedFile(tempZip, userId, '.zip', 'application/zip');
    const now = new Date().toISOString();
    const zipFile = { id: zipId, name: path.basename(zipPath), originalName: `${name}.zip`, mimeType: 'application/zip', size, path: zipPath, folderId: folderId || null, userId, isFolder: false, createdAt: now, updatedAt: now };
    await prepare(`INSERT INTO files (id, name, originalName, mimeType, size, path, folderId, userId, isFolder, createdAt, updatedAt) VALUES ($?, $?, $?, $?, $?, $?, $?, $?, $?, $?, $?)`).run(zipFile.id, zipFile.name, zipFile.originalName, zipFile.mimeType, zipFile.size, zipFile.path, zipFile.folderId, zipFile.userId, false, zipFile.createdAt, zipFile.updatedAt);
    await recalculateUsedStorage(userId);
    res.status(201).json(zipFile);
  });
  archive.on('error', (err: any) => { res.status(500).json({ error: `Failed to create zip: ${err.message}` }); });
  archive.finalize();
});

router.post('/batch/delete', async (req: Request, res: Response) => {
  const { ids } = req.body;
  const userId = req.user!.userId;
  if (!ids || !Array.isArray(ids) || ids.length === 0) { res.status(400).json({ error: 'File IDs are required' }); return; }
  const deletedAt = new Date().toISOString();
  const placeholders = ids.map((_: any, i: number) => `$${i + 1}`).join(',');
  const entries = await prepare(`SELECT * FROM files WHERE id IN (${placeholders}) AND userId = $${ids.length + 1} AND deletedAt IS NULL`).all(...ids, userId) as FileEntry[];
  for (const entry of entries) await softDeleteEntry(entry.id, userId, deletedAt);
  await recalculateUsedStorage(userId);
  res.json({ message: `${entries.length} items moved to trash` });
});

router.post('/batch/move', async (req: Request, res: Response) => {
  const { ids, folderId } = req.body;
  const userId = req.user!.userId;
  if (!ids || !Array.isArray(ids) || ids.length === 0) { res.status(400).json({ error: 'File IDs are required' }); return; }
  if (folderId) {
    const targetFolder = await prepare('SELECT * FROM files WHERE id = $? AND userId = $? AND isFolder = TRUE AND deletedAt IS NULL').get(folderId, userId);
    if (!targetFolder) { res.status(404).json({ error: 'Target folder not found' }); return; }
    if (await isInsideAny(folderId, ids, userId)) { res.status(400).json({ error: 'Cannot move a folder into itself' }); return; }
  }
  const updatedAt = new Date().toISOString();
  const placeholders = ids.map((_: any, i: number) => `$${i + 1}`).join(',');
  // Values must follow placeholder order: ids first, then folder, timestamp, owner.
  await prepare(`UPDATE files SET folderId = $${ids.length + 1}, version = version + 1, updatedAt = $${ids.length + 2} WHERE id IN (${placeholders}) AND userId = $${ids.length + 3} AND deletedAt IS NULL`).run(...ids, folderId || null, updatedAt, userId);
  res.json({ message: `${ids.length} items moved successfully` });
});

async function deepCopyEntry(entryId: string, destFolderId: string | null, userId: string): Promise<void> {
  const entry = await prepare('SELECT * FROM files WHERE id = $? AND userId = $? AND deletedAt IS NULL').get(entryId, userId) as FileEntry | undefined;
  if (!entry) return;
  const newEntrySize = entry.isFolder ? 0 : entry.size;
  const q = await checkQuota(userId, newEntrySize);
  if (!q.allowed) return;
  const newId = uuidv4();
  const now = new Date().toISOString();
  if (entry.isFolder) {
    await prepare(`INSERT INTO files (id, name, originalName, mimeType, size, path, folderId, userId, isFolder, createdAt, updatedAt) VALUES ($?, $?, $?, $?, $?, $?, $?, $?, $?, $?, $?)`).run(newId, entry.name, entry.name, 'application/folder', 0, '', destFolderId, userId, true, now, now);
    const children = await prepare('SELECT * FROM files WHERE folderId = $? AND userId = $? AND deletedAt IS NULL').all(entryId, userId) as FileEntry[];
    for (const child of children) await deepCopyEntry(child.id, newId, userId);
  } else {
    const newPath = storage.newObjectRef(userId, path.extname(entry.originalName || entry.name));
    const safeName = path.basename(newPath);
    if (await storage.exists(entry.path)) await storage.copy(entry.path, newPath);
    await prepare(`INSERT INTO files (id, name, originalName, mimeType, size, path, folderId, userId, isFolder, createdAt, updatedAt) VALUES ($?, $?, $?, $?, $?, $?, $?, $?, $?, $?, $?)`).run(newId, safeName, entry.originalName, entry.mimeType, entry.size, newPath, destFolderId, userId, false, now, now);
  }
}

router.post('/batch/copy', async (req: Request, res: Response) => {
  const { ids, folderId } = req.body;
  const userId = req.user!.userId;
  if (!ids || !Array.isArray(ids) || ids.length === 0) { res.status(400).json({ error: 'File IDs are required' }); return; }
  if (folderId) {
    const targetFolder = await prepare('SELECT * FROM files WHERE id = $? AND userId = $? AND isFolder = TRUE AND deletedAt IS NULL').get(folderId, userId);
    if (!targetFolder) { res.status(404).json({ error: 'Target folder not found' }); return; }
  }
  for (const id of ids) await deepCopyEntry(id, folderId || null, userId);
  await recalculateUsedStorage(userId);
  res.json({ message: `${ids.length} items copied successfully` });
});

const EXTRACT_MAX_ENTRIES = parseInt(process.env.EXTRACT_MAX_ENTRIES || '5000', 10);
const EXTRACT_MAX_TOTAL_BYTES = parseInt(process.env.EXTRACT_MAX_TOTAL_BYTES || String(2 * 1024 * 1024 * 1024), 10);
const EXTRACT_MAX_RATIO = 200; // uncompressed / compressed, per entry (zip-bomb guard)

/**
 * Decompress one entry with a hard output cap, so a forged size header cannot
 * make us inflate gigabytes into memory. Only stored (0) and deflate (8) are supported.
 */
function readZipEntryCapped(entry: any, maxBytes: number): Buffer {
  if (entry.header.encrypted || (entry.header.flags & 0x1)) throw Object.assign(new Error('Encrypted archives are not supported'), { status: 400 });
  const raw: Buffer = entry.getCompressedData();
  const method = entry.header.method;
  let out: Buffer;
  if (method === 0) out = raw;
  else if (method === 8) {
    try { out = zlib.inflateRawSync(raw, { maxOutputLength: Math.max(1, maxBytes) }); }
    catch { throw Object.assign(new Error('Archive entry exceeds the allowed size or is corrupt'), { status: 413 }); }
  } else throw Object.assign(new Error(`Unsupported compression method ${method}`), { status: 400 });
  if (out.length > maxBytes) throw Object.assign(new Error('Archive entry exceeds the allowed size'), { status: 413 });
  return out;
}

/** Split a zip entry path into safe name segments, or null if it is unsafe. */
function safeZipSegments(entryName: string): string[] | null {
  const normalized = entryName.replace(/\\/g, '/');
  if (normalized.startsWith('/') || /^[a-zA-Z]:/.test(normalized)) return null;
  const parts = normalized.split('/').filter(Boolean);
  if (parts.length === 0 || parts.length > 64) return null;
  for (const p of parts) {
    if (p === '.' || p === '..' || /[\u0000-\u001f]/.test(p) || p.length > 255) return null;
  }
  return parts;
}

router.post('/:id/extract', async (req: Request, res: Response) => {
  const id = req.params.id as string;
  const { destFolderId } = req.body;
  const userId = req.user!.userId;
  const file = await prepare('SELECT * FROM files WHERE id = $? AND userId = $? AND deletedAt IS NULL').get(id, userId) as FileEntry | undefined;
  if (!file || file.isFolder) { res.status(404).json({ error: 'File not found' }); return; }
  if (!file.mimeType.startsWith('application/zip') && !file.mimeType.startsWith('application/x-zip') && !file.name.endsWith('.zip')) { res.status(400).json({ error: 'Not a supported archive file' }); return; }
  if (!(await storage.exists(file.path))) { res.status(404).json({ error: 'File not found in storage' }); return; }

  // Destination must be a folder the caller owns (or the root).
  if (destFolderId) {
    const dest = await prepare('SELECT id FROM files WHERE id = $? AND userId = $? AND isFolder = TRUE AND deletedAt IS NULL').get(destFolderId, userId);
    if (!dest) { res.status(404).json({ error: 'Destination folder not found' }); return; }
  }

  // adm-zip needs the whole archive; Object Storage files are downloaded to a temp file first.
  await storage.withLocalFile(file.path, async (localArchive) => {
  let zip: AdmZip;
  try { zip = new AdmZip(localArchive); } catch { res.status(400).json({ error: 'Archive is corrupt or unreadable' }); return; }
  const entries = zip.getEntries().filter(e => !e.entryName.startsWith('__MACOSX/'));

  // ---- Validate the whole archive BEFORE writing anything ----
  if (entries.length > EXTRACT_MAX_ENTRIES) {
    res.status(413).json({ error: `Archive has too many entries (max ${EXTRACT_MAX_ENTRIES})` }); return;
  }
  let declaredTotal = 0;
  for (const entry of entries) {
    if (!safeZipSegments(entry.entryName)) { res.status(400).json({ error: `Unsafe path in archive: ${entry.entryName.slice(0, 200)}` }); return; }
    if (entry.isDirectory) continue;
    const size = entry.header.size;
    const compressed = entry.header.compressedSize || 1;
    if (size / compressed > EXTRACT_MAX_RATIO && size > 10 * 1024 * 1024) {
      res.status(413).json({ error: 'Archive rejected: suspicious compression ratio (possible zip bomb)' }); return;
    }
    const ext = path.extname(entry.entryName).toLowerCase();
    if (ext && !(await isFileTypeAllowed(ext))) {
      res.status(403).json({ error: `Archive contains ${ext} files, which are disabled by the administrator` }); return;
    }
    declaredTotal += size;
  }
  const quota = await checkQuota(userId, declaredTotal);
  if (declaredTotal > EXTRACT_MAX_TOTAL_BYTES || !quota.allowed) {
    res.status(413).json({ error: 'Extracted contents would exceed your storage quota or the extraction size limit' }); return;
  }

  const created: any[] = [];
  const writtenPaths: string[] = [];
  const folderIds = new Map<string, string>(); // "a/b" -> folder id
  let actualTotal = 0;

  const ensureFolder = async (segments: string[]): Promise<string | null> => {
    let parent: string | null = destFolderId || null;
    for (let i = 0; i < segments.length; i++) {
      const key = segments.slice(0, i + 1).join('/');
      let fid = folderIds.get(key);
      if (!fid) {
        fid = uuidv4();
        const now = new Date().toISOString();
        await prepare(`INSERT INTO files (id, name, originalName, mimeType, size, path, folderId, userId, isFolder, createdAt, updatedAt) VALUES ($?, $?, $?, $?, $?, $?, $?, $?, $?, $?, $?)`)
          .run(fid, segments[i], segments[i], 'application/folder', 0, '', parent, userId, true, now, now);
        folderIds.set(key, fid);
        created.push({ id: fid, name: segments[i], isFolder: true });
      }
      parent = fid;
    }
    return parent;
  };

  try {
    for (const entry of entries) {
      const segments = safeZipSegments(entry.entryName)!;
      if (entry.isDirectory) { await ensureFolder(segments); continue; }
      const originalName = fixOriginalName(segments[segments.length - 1]);
      const parentId = await ensureFolder(segments.slice(0, -1));
      // Never trust the declared size by more than 1 MiB.
      const data = readZipEntryCapped(entry, Math.min(entry.header.size + 1024 * 1024, quota.remaining - actualTotal, EXTRACT_MAX_TOTAL_BYTES - actualTotal));
      // Declared sizes can lie: enforce limits on what was really decompressed.
      actualTotal += data.length;
      if (actualTotal > declaredTotal + 1024 * 1024 || actualTotal > EXTRACT_MAX_TOTAL_BYTES || actualTotal > quota.remaining) {
        throw Object.assign(new Error('Archive contents exceed the declared size or your quota'), { status: 413 });
      }
      const fileId = uuidv4();
      const ext = path.extname(originalName);
      const filePath = storage.newObjectRef(userId, ext);
      writtenPaths.push(filePath);
      await storage.put(filePath, data);
      const now = new Date().toISOString();
      const lower = ext.toLowerCase();
      const mimeType = lower === '.md' ? 'text/markdown' : lower === '.html' ? 'text/html' : lower === '.css' ? 'text/css' : lower === '.js' ? 'text/javascript' : lower === '.json' ? 'application/json' : lower === '.py' ? 'text/x-python' : lower === '.ts' || lower === '.tsx' ? 'text/typescript' : lower === '.txt' ? 'text/plain' : 'application/octet-stream';
      await prepare(`INSERT INTO files (id, name, originalName, mimeType, size, path, folderId, userId, isFolder, createdAt, updatedAt) VALUES ($?, $?, $?, $?, $?, $?, $?, $?, $?, $?, $?)`)
        .run(fileId, path.basename(filePath), originalName, mimeType, data.length, filePath, parentId, userId, false, now, now);
      created.push({ id: fileId, name: originalName, isFolder: false });
    }
  } catch (err: any) {
    // Roll back everything this request created.
    for (const p of writtenPaths) await storage.removeQuietly(p);
    for (const c of created) { await prepare('DELETE FROM files WHERE id = $? AND userId = $?').run(c.id, userId).catch(() => {}); }
    await recalculateUsedStorage(userId);
    res.status(err.status || 500).json({ error: err.status ? err.message : 'Extraction failed' });
    return;
  }
  await recalculateUsedStorage(userId);
  res.json({ message: `Extracted ${entries.length} entries`, files: created });
  });
});

export default router;
