import { prepare } from '../database';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (v: unknown): v is string => typeof v === 'string' && UUID_RE.test(v);

const MAX_ANCESTOR_DEPTH = 64;

/**
 * Can `userId` see the file/folder `fileId`?
 * Allowed when the user owns it, or when it (or any ancestor folder) has been
 * added to a workspace the user owns or is a member of.
 * Returns the file row, or null when access is denied / file does not exist.
 */
export async function getAccessibleFile(userId: string, fileId: string): Promise<any | null> {
  if (!fileId) return null;
  const file = await prepare('SELECT * FROM files WHERE id = $1').get(fileId) as any;
  if (!file) return null;
  if (file.userId === userId) return file;

  let current: any = file;
  for (let depth = 0; current && depth < MAX_ANCESTOR_DEPTH; depth++) {
    const viaMembership = await prepare(
      `SELECT wi.workspaceId FROM workspace_items wi
       JOIN workspace_members wm ON wm.workspaceId = wi.workspaceId
       WHERE wi.itemId = $1 AND wm.userId = $2`
    ).get(current.id, userId);
    if (viaMembership) return file;
    const viaOwnership = await prepare(
      `SELECT wi.workspaceId FROM workspace_items wi
       JOIN workspaces w ON w.id = wi.workspaceId
       WHERE wi.itemId = $1 AND w.ownerId = $2`
    ).get(current.id, userId);
    if (viaOwnership) return file;
    if (!current.folderId) break;
    current = await prepare('SELECT id, folderId FROM files WHERE id = $1').get(current.folderId) as any;
  }
  return null;
}

/** Owner-only document access (NexusDocs has no sharing model yet). */
export async function getOwnedDocument(userId: string, docId: string): Promise<any | null> {
  if (!isUuid(docId)) return null;
  const doc = await prepare('SELECT id, ownerId FROM documents WHERE id = $1 AND ownerId = $2').get(docId, userId) as any;
  return doc || null;
}

/** Folder that `userId` owns and that is not in the trash. */
export async function getOwnedFolder(userId: string, folderId: string): Promise<any | null> {
  if (!folderId) return null;
  const folder = await prepare(
    'SELECT * FROM files WHERE id = $1 AND userId = $2 AND isFolder = TRUE AND deletedAt IS NULL'
  ).get(folderId, userId) as any;
  return folder || null;
}
