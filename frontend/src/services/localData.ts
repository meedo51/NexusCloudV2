/**
 * Per-account isolation of the browser's offline data.
 *
 * The local-first cache (IndexedDB "nexuscloud-offline": file list, upload and
 * mutation queues, search index source), cached file bytes (OPFS), offline
 * NexusDocs copies (y-indexeddb "nexusdoc-*") and service-worker runtime caches
 * are shared by everything running on this origin. They must belong to exactly
 * one account: when a different account signs in, or on logout, they are wiped.
 */
import { db } from './db';

const OWNER_KEY = 'nexuscloud_local_owner';
const RUNTIME_CACHES = ['uploads', 'api-files', 'api-share', 'api-misc'];

function readOwner(): string | null {
  try { return localStorage.getItem(OWNER_KEY); } catch { return null; }
}
function writeOwner(userId: string | null): void {
  try { if (userId) localStorage.setItem(OWNER_KEY, userId); else localStorage.removeItem(OWNER_KEY); } catch {}
}

async function wipeOPFS(): Promise<void> {
  try {
    const getDir = (navigator as any)?.storage?.getDirectory;
    if (!getDir) return;
    const root: any = await (navigator as any).storage.getDirectory();
    const names: string[] = [];
    for await (const [name] of root.entries()) names.push(name);
    for (const name of names) { try { await root.removeEntry(name, { recursive: true }); } catch {} }
  } catch {}
}

async function wipeIndexedDb(): Promise<void> {
  // Clear every table instead of deleting the database: deletion would block while
  // other connections (e.g. the search worker, other tabs) are open; clearing does not.
  try {
    if (!db.isOpen()) await db.open();
    await db.transaction('rw', db.tables, async () => {
      for (const table of db.tables) await table.clear();
    });
  } catch (err) {
    console.warn('[localData] could not clear offline database', err);
  }
  try {
    const list = await (indexedDB as any).databases?.();
    for (const d of list || []) {
      if (d?.name && String(d.name).startsWith('nexusdoc-')) indexedDB.deleteDatabase(d.name);
    }
  } catch {}
}

async function wipeCaches(): Promise<void> {
  if (typeof caches === 'undefined') return;
  for (const name of RUNTIME_CACHES) { try { await caches.delete(name); } catch {} }
}

/** Remove all of this browser's offline data for NexusCloud. */
export async function wipeLocalData(): Promise<void> {
  await Promise.all([wipeIndexedDb(), wipeOPFS(), wipeCaches()]);
  writeOwner(null);
}

/**
 * Make the local data belong to `userId`. Returns true when data from another
 * account (or of unknown ownership, from older app versions) had to be wiped.
 * Call this BEFORE the sync engine starts for the signed-in user.
 */
export async function claimLocalData(userId: string): Promise<boolean> {
  const owner = readOwner();
  if (owner === userId) return false;
  await wipeLocalData();
  writeOwner(userId);
  return true;
}

export function localDataOwner(): string | null {
  return readOwner();
}
