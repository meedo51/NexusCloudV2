import { Router, Request, Response } from 'express';
import { prepare } from '../database';
import { authenticateToken } from '../middleware/auth';
import { FileEntry } from '../types';

const router = Router();
const ENABLE_FTS = process.env.ENABLE_FULLTEXT_SEARCH !== 'false';

router.use(authenticateToken);

// Full-text search across file names + contents
router.get('/', async (req: Request, res: Response) => {
  const { q, type, page = '1', limit = '50' } = req.query;
  const userId = req.user!.userId;

  if (!q || typeof q !== 'string' || !q.trim()) {
    res.json({ results: [], total: 0 });
    return;
  }

  const queryStr = q.trim();
  const pageNum = Math.max(1, parseInt(page as string, 10) || 1);
  const limitNum = Math.min(100, Math.max(1, parseInt(limit as string, 10) || 50));
  const offset = (pageNum - 1) * limitNum;
  const searchQ = `%${queryStr}%`;

  if (ENABLE_FTS) {
    try {
      let ftsSql = `
        SELECT f.*,
          (
            COALESCE(ts_rank(fc.searchVector, websearch_to_tsquery('english', $?)), 0) * 1.5 +
            COALESCE(ts_rank(to_tsvector('english', COALESCE(f.originalName, '') || ' ' || COALESCE(f.name, '')), websearch_to_tsquery('english', $?)), 0) * 2.0 +
            CASE WHEN f.originalName ILIKE $? OR f.name ILIKE $? THEN 1.0 ELSE 0.0 END
          ) AS rank,
          CASE 
            WHEN fc.searchVector IS NOT NULL AND fc.searchVector @@ websearch_to_tsquery('english', $?)
            THEN ts_headline('english', fc.contentText, websearch_to_tsquery('english', $?), 'StartSel=<mark>, StopSel=</mark>, MaxFragments=2')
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
      const ftsParams: any[] = [
        queryStr, queryStr, searchQ, searchQ, // ranking params
        queryStr, queryStr,                   // snippet params
        userId,                               // WHERE userId
        queryStr, searchQ, searchQ, queryStr  // WHERE matching params
      ];

      if (type) {
        ftsSql += ' AND f.mimeType LIKE $?';
        ftsParams.push(`${type}%`);
      }

      ftsSql += ' ORDER BY rank DESC, f.createdAt DESC LIMIT $? OFFSET $?';
      ftsParams.push(limitNum, offset);

      const results = await prepare(ftsSql).all(...ftsParams) as any[];

      // Count query
      let countSql = `
        SELECT COUNT(*)::int AS total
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
      const countParams: any[] = [userId, queryStr, searchQ, searchQ, queryStr];
      if (type) {
        countSql += ' AND f.mimeType LIKE $?';
        countParams.push(`${type}%`);
      }
      const countResult = await prepare(countSql).get(...countParams) as any;
      const total = countResult?.total || 0;

      const mapped = await Promise.all(results.map(async (r: any) => {
        const breadcrumb: { id: string; name: string }[] = [];
        let current = r.folderId;
        let depth = 0;
        while (current && depth < 5) {
          const parent = await prepare('SELECT id, name, folderId FROM files WHERE id = $? AND userId = $?').get(current, userId) as any;
          if (!parent) break;
          breadcrumb.unshift({ id: parent.id, name: parent.name });
          current = parent.folderId;
          depth++;
        }
        return {
          id: r.id,
          file_id: r.id,
          fileId: r.id,
          name: r.name,
          originalName: r.originalName,
          mimeType: r.mimeType,
          size: Number(r.size || 0),
          folderId: r.folderId,
          isFolder: r.isFolder,
          snippet: r.snippet || null,
          rank: Number(r.rank || 1),
          createdAt: r.createdAt,
          updatedAt: r.updatedAt,
          parentPath: breadcrumb,
        };
      }));

      res.json({ results: mapped, total });
      return;
    } catch (err: any) {
      console.warn('FTS search error, falling back to name search:', err);
    }
  }

  // Fallback name search
  let nameSql = `
    SELECT f.*, 1 as rank FROM files f
    WHERE f.userId = $? AND f.deletedAt IS NULL AND (f.name ILIKE $? OR f.originalName ILIKE $?)
  `;
  const nameParams: any[] = [userId, searchQ, searchQ];
  if (type) { nameSql += ' AND f.mimeType LIKE $?'; nameParams.push(`${type}%`); }
  nameSql += ' ORDER BY f.createdAt DESC LIMIT $? OFFSET $?';
  nameParams.push(limitNum, offset);

  try {
    const results = await prepare(nameSql).all(...nameParams) as any[];
    let countSql = `SELECT COUNT(*)::int as total FROM files WHERE userId = $? AND deletedAt IS NULL AND (name ILIKE $? OR originalName ILIKE $?)`;
    const countParams: any[] = [userId, searchQ, searchQ];
    if (type) { countSql += ' AND mimeType LIKE $?'; countParams.push(`${type}%`); }
    const countResult = await prepare(countSql).get(...countParams) as any;
    const total = countResult?.total || 0;

    const mapped = results.map((r: any) => ({
      id: r.id,
      file_id: r.id,
      fileId: r.id,
      name: r.name,
      originalName: r.originalName,
      mimeType: r.mimeType,
      size: Number(r.size || 0),
      folderId: r.folderId,
      isFolder: r.isFolder,
      snippet: null,
      rank: 1,
      createdAt: r.createdAt,
      updatedAt: r.updatedAt,
    }));

    res.json({ results: mapped, total });
  } catch (err: any) {
    console.error('Search error:', err);
    res.status(500).json({ error: 'Search failed', results: [], total: 0 });
  }
});

// Re-index endpoint for existing files
router.post('/reindex', async (req: Request, res: Response) => {
  const userId = req.user!.userId;
  const files = await prepare(
    'SELECT f.id, f.path, f.mimeType, f.originalName FROM files f LEFT JOIN file_contents fc ON f.id = fc.fileId WHERE f.userId = $? AND f.deletedAt IS NULL AND f.isFolder = FALSE AND fc.fileId IS NULL'
  ).all(userId) as any[];

  const { extractText } = await import('../services/text-extractor');
  let indexed = 0;

  for (const file of files) {
    try {
      const extracted = await extractText(file.path, file.mimeType, file.originalName);
      if (extracted) {
        await prepare(
          'INSERT INTO file_contents (fileId, contentText, searchVector, extractedAt) VALUES ($?, $?, to_tsvector(\'english\', $?), NOW()) ON CONFLICT (fileId) DO UPDATE SET contentText = $?, searchVector = to_tsvector(\'english\', $?), extractedAt = NOW()'
        ).run(file.id, extracted, extracted, extracted, extracted);
        indexed++;
      }
    } catch {}
  }

  res.json({ message: `Re-indexed ${indexed} files` });
});

export default router;
