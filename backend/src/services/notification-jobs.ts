/**
 * Background push notification jobs.
 *
 * Both jobs run every hour (first run one minute after start). What has been sent
 * is recorded in the database (share_links.expiryNotifiedAt,
 * notification_preferences.lastWeeklySummaryAt), so frequent restarts neither skip
 * nor duplicate notifications.
 */
import { prepare } from '../database';
import { sendPush, pushEnabled } from './push';

const HOUR = 3600_000;
const JOB_INTERVAL_MS = parseInt(process.env.NOTIFICATION_JOB_INTERVAL_MS || String(HOUR), 10);

function fmtBytes(n: number): string {
  if (n >= 1073741824) return `${(n / 1073741824).toFixed(1)} GB`;
  if (n >= 1048576) return `${(n / 1048576).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(n / 1024))} KB`;
}

/** Warn owners about share links that expire within the next 24 hours (once per link). */
export async function runShareExpiryJob(): Promise<number> {
  const rows = await prepare(`
    SELECT sl.id, sl.expiresAt, f.originalName, f.name, f.userId
    FROM share_links sl
    JOIN files f ON sl.fileId = f.id
    WHERE sl.expiresAt IS NOT NULL
      AND sl.expiresAt BETWEEN NOW() AND NOW() + INTERVAL '24 hours'
      AND sl.expiryNotifiedAt IS NULL
      AND f.deletedAt IS NULL
    ORDER BY sl.expiresAt
    LIMIT 500
  `).all() as any[];
  for (const row of rows) {
    // Mark first: a failing push service must not cause repeats every hour.
    await prepare('UPDATE share_links SET expiryNotifiedAt = NOW() WHERE id = $?').run(row.id);
    const hours = Math.max(1, Math.round((new Date(row.expiresAt).getTime() - Date.now()) / HOUR));
    await sendPush(row.userId, 'shareExpiration', {
      title: 'Share link expiring soon',
      body: `The link to "${row.originalName || row.name}" stops working in ${hours === 1 ? 'about an hour' : `${hours} hours`}.`,
      url: '/shares',
      tag: `share-expiry-${row.id}`,
    }).catch(() => {});
  }
  return rows.length;
}

/** Weekly summary for users who opted in, at most once every 7 days each. */
export async function runWeeklySummaryJob(): Promise<number> {
  const due = await prepare(`
    SELECT np.userId FROM notification_preferences np
    JOIN users u ON u.id = np.userId
    WHERE np.enabled = TRUE AND np.weeklySummary = TRUE
      AND (np.lastWeeklySummaryAt IS NULL OR np.lastWeeklySummaryAt < NOW() - INTERVAL '7 days')
      AND EXISTS (SELECT 1 FROM push_subscriptions ps WHERE ps.userId = np.userId)
    LIMIT 1000
  `).all() as { userId: string }[];
  let sent = 0;
  for (const { userId } of due) {
    await prepare('UPDATE notification_preferences SET lastWeeklySummaryAt = NOW() WHERE userId = $?').run(userId);
    const [files, downloads] = await Promise.all([
      prepare("SELECT COUNT(*)::bigint AS c, COALESCE(SUM(size),0)::bigint AS s FROM files WHERE userId = $? AND isFolder = FALSE AND deletedAt IS NULL AND createdAt > NOW() - INTERVAL '7 days'").get(userId) as Promise<any>,
      prepare("SELECT COALESCE(SUM(sl.downloads),0)::bigint AS d FROM share_links sl JOIN files f ON sl.fileId = f.id WHERE f.userId = $? AND sl.createdAt > NOW() - INTERVAL '7 days'").get(userId) as Promise<any>,
    ]);
    const count = Number(files?.c || 0);
    const size = Number(files?.s || 0);
    const dl = Number(downloads?.d || 0);
    if (count === 0 && dl === 0) continue; // nothing worth a notification this week
    const parts = [
      count ? `${count} new file${count === 1 ? '' : 's'} (${fmtBytes(size)})` : '',
      dl ? `${dl} download${dl === 1 ? '' : 's'} of your shared links` : '',
    ].filter(Boolean);
    const r = await sendPush(userId, 'weeklySummary', {
      title: 'Your week in NexusCloud',
      body: parts.join(', ') + '.',
      url: '/',
      tag: 'weekly-summary',
    }).catch(() => null);
    if (r?.sent) sent++;
  }
  return sent;
}

async function runAll(): Promise<void> {
  if (!pushEnabled) return;
  try {
    const n = await runShareExpiryJob();
    if (n) console.log(`[notifications] share expiry warnings: ${n}`);
  } catch (err) { console.error('[notifications] share expiry job failed:', err); }
  try {
    const n = await runWeeklySummaryJob();
    if (n) console.log(`[notifications] weekly summaries sent: ${n}`);
  } catch (err) { console.error('[notifications] weekly summary job failed:', err); }
}

let started = false;
export function startNotificationJobs(): void {
  if (started || process.env.NODE_ENV === 'test') return;
  started = true;
  setTimeout(() => { void runAll(); }, 60_000).unref();
  setInterval(() => { void runAll(); }, JOB_INTERVAL_MS).unref();
}
