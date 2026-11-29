import 'express-async-errors';
import dotenv from 'dotenv';
dotenv.config();

import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import path from 'path';
import fs from 'fs';
import http from 'http';
import cookieParser from 'cookie-parser';

import { prepare, initializeDatabase, logFileDeletion } from './database';
import { setupYjsWebSocket } from './services/yjs-ws';
import { setupTranscodeWebSocket } from './services/transcode-events';
import { authenticateToken } from './middleware/auth';
import { shareLimiter, redactUrl, trustProxySetting } from './middleware/security';
import { getAccessibleFile } from './services/access';
import * as storage from './services/storage';
import authRoutes from './routes/auth';
import pushRoutes from './routes/push';
import webauthnRoutes from './routes/webauthn';
import fileRoutes from './routes/files';
import shareRoutes from './routes/share';
import versionRoutes from './routes/versions';
import activityRoutes from './routes/activities';
import uploadRequestRoutes from './routes/upload-requests';
import thumbnailRoutes from './routes/thumbnails';
import workspaceRoutes from './routes/workspaces';
import webdavRoutes from './routes/webdav';
import searchRoutes from './routes/search';
import documentRoutes from './routes/documents';
import pdfRoutes from './routes/pdf';
import adminRoutes from './routes/admin';
import mediaRoutes from './routes/media';
import canvasRoutes from './routes/canvas';
import teamsRoutes from './routes/teams';
import annotationRoutes from './routes/annotations';
import aiRoutes from './routes/ai';
import vaultRoutes from './routes/vault';
import automationRoutes from './routes/automations';
import backupRoutes from './routes/backup';
import { jobQueue } from './services/queue';
import { extractText, shouldExtract } from './services/text-extractor';

const app = express();
const PORT = parseInt(process.env.PORT || '4000', 10);

app.set('trust proxy', trustProxySetting());

app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
app.use(cookieParser());
const allowedOrigins = (process.env.CORS_ORIGIN || 'http://localhost:9000,http://localhost:3000').split(',').map(s => s.trim());
app.use(cors({
  origin: (origin, cb) => {
    if (!origin || allowedOrigins.includes(origin)) return cb(null, true);
    return cb(null, false);
  },
  credentials: true,
}));
// Never write bearer tokens or share passwords from query strings to the logs.
morgan.token('url', (req: any) => redactUrl(req.originalUrl || req.url || ''));
app.use(morgan('short'));
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));


const ENABLE_WEBDAV = process.env.ENABLE_WEBDAV !== 'false';
const ENABLE_FULLTEXT_SEARCH = process.env.ENABLE_FULLTEXT_SEARCH !== 'false';

app.use('/api/auth', authRoutes);
app.use('/api/push', pushRoutes);
app.use('/api/webauthn', webauthnRoutes);
app.use('/api/files', fileRoutes);
app.use('/api/documents', documentRoutes);
app.use('/api/pdf', pdfRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/media', mediaRoutes);
app.use('/api/canvas', canvasRoutes);
app.use('/api/teams', teamsRoutes);
app.use('/api/annotations', annotationRoutes);
app.use('/api/ai', aiRoutes);
app.use('/api/vault', vaultRoutes);
app.use('/api/automations', automationRoutes);
app.use('/api/backup', backupRoutes);
app.use('/api/versions', versionRoutes);
app.use('/api/activities', activityRoutes);
app.use('/api/upload-requests', uploadRequestRoutes);
app.use('/api/thumbnail', thumbnailRoutes);
app.use('/api/thumbnails', thumbnailRoutes);
app.get('/api/transcode-ws', authenticateToken, (_req, res) => {
  res.status(426).json({ error: 'Upgrade Required: WebSocket connection expected' });
});
app.use('/api/share', shareLimiter, shareRoutes);
app.use('/api/shares', shareLimiter, shareRoutes);
app.use('/api/workspaces', workspaceRoutes);
app.use('/api/search', searchRoutes);
if (ENABLE_WEBDAV) app.use('/webdav', webdavRoutes);

// Background job: text extraction on file upload
if (ENABLE_FULLTEXT_SEARCH) {
  jobQueue.register('extract-text', async (job: any) => {
    const { fileId, filePath, mimeType, fileName } = job.data;
    const { prepare } = await import('./database');
    const text = await extractText(filePath, mimeType, fileName);
    if (text) {
      await prepare(
        'INSERT INTO file_contents (fileId, contentText, searchVector, extractedAt) VALUES ($?, $?, to_tsvector(\'english\', $?), NOW()) ON CONFLICT (fileId) DO UPDATE SET contentText = $?, searchVector = to_tsvector(\'english\', $?), extractedAt = NOW()'
      ).run(fileId, text, text, text, text);
    }
  });
  console.log('Full-text search enabled');
}

// Schedule: auto-purge old trash (daily)
const PURGE_INTERVAL_MS = parseInt(process.env.PURGE_INTERVAL_MS || '86400000', 10);
setInterval(async () => {
  try {
    const cutoff = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const oldFiles = await prepare(
      'SELECT * FROM files WHERE deletedAt IS NOT NULL AND deletedAt < $?'
    ).all(cutoff) as any[];
    for (const file of oldFiles) {
      if (!file.isFolder) await storage.removeQuietly(file.path);
      if (file.isFolder) {
        const descendants = await prepare("SELECT * FROM files WHERE folderId = $?").all(file.id) as any[];
        for (const d of descendants) { if (!d.isFolder) await storage.removeQuietly(d.path); await logFileDeletion(file.userId, d.id); }
        await prepare("DELETE FROM files WHERE folderId = $?").run(file.id);
      }
      await logFileDeletion(file.userId, file.id);
      await prepare('DELETE FROM files WHERE id = $?').run(file.id);
    }
    if (oldFiles.length > 0) {
      for (const file of oldFiles) {
        await prepare('UPDATE users SET usedStorageBytes = (SELECT COALESCE(SUM(size), 0)::BIGINT FROM files WHERE userId = $? AND isFolder = FALSE AND deletedAt IS NULL) WHERE id = $?').run(file.userId, file.userId);
      }
      console.log(`Auto-purged ${oldFiles.length} expired trash items`);
    }
  } catch (err) { console.error('Purge error:', err); }
}, PURGE_INTERVAL_MS);

// Schedule: version pruning (hourly)
const VERSION_PURGE_INTERVAL_MS = parseInt(process.env.VERSION_PURGE_INTERVAL_MS || '3600000', 10);
setInterval(async () => {
  try {
    const MAX_VERSIONS = parseInt(process.env.MAX_FILE_VERSIONS || '5', 10);
    const allFileIds = await prepare('SELECT DISTINCT fileId FROM file_versions').all() as any[];
    for (const row of allFileIds) {
      const versions = await prepare('SELECT id, storagePath FROM file_versions WHERE fileId = $? ORDER BY versionNumber DESC').all(row.fileId) as any[];
      if (versions.length > MAX_VERSIONS) {
        const toDelete = versions.slice(MAX_VERSIONS);
        for (const v of toDelete) {
          // Only delete the object if no live file still points at it (legacy versions shared paths).
          const inUse = v.storagePath ? await prepare('SELECT id FROM files WHERE path = $?').get(v.storagePath) : null;
          if (!inUse) await storage.removeQuietly(v.storagePath);
          await prepare('DELETE FROM file_versions WHERE id = $?').run(v.id);
        }
      }
    }
  } catch (err) { console.error('Version purge error:', err); }
}, VERSION_PURGE_INTERVAL_MS);

// Schedule: prune dead login sessions (daily)
setInterval(() => {
  import('./services/sessions').then(m => m.pruneSessions()).catch(err => console.error('Session prune error:', err));
}, 24 * 60 * 60 * 1000).unref();

// Schedule: share expiry push notifications (daily)
const EXPIRY_NOTIFY_INTERVAL_MS = parseInt(process.env.EXPIRY_NOTIFY_INTERVAL_MS || '43200000', 10);
setInterval(async () => {
  try {
    const { sendPush } = await import('./services/push');
    const expiring = await prepare(`
      SELECT sl.id, sl.token, sl.expiresAt, f.originalName, f.userId
      FROM share_links sl
      JOIN files f ON sl.fileId = f.id
      WHERE sl.expiresAt IS NOT NULL
        AND sl.expiresAt BETWEEN NOW() AND NOW() + INTERVAL '24 hours'
        AND sl.expiryNotifiedAt IS NULL
      LIMIT 100
    `).all() as any[];
    for (const row of expiring) {
      if (!row.expiresAt) continue;
      const hours = Math.max(1, Math.ceil((new Date(row.expiresAt).getTime() - Date.now()) / 3600000));
      await sendPush(row.userId, 'shareExpiration', {
        title: 'Share expiring soon',
        body: `Your share "${row.originalName || row.name}" expires in ${hours} hour(s).`,
        url: '/shares',
        tag: 'share-expiry',
      }).catch(() => {});
      await prepare('UPDATE share_links SET expiryNotifiedAt = NOW() WHERE id = $?').run(row.id);
    }
    if (expiring.length > 0) console.log(`Sent ${expiring.length} share expiry notification(s)`);
  } catch (err) { console.error('Share expiry notify error:', err); }
}, EXPIRY_NOTIFY_INTERVAL_MS);

// Schedule: weekly summary push (every 7 days)
const WEEKLY_SUMMARY_INTERVAL_MS = parseInt(process.env.WEEKLY_SUMMARY_INTERVAL_MS || '604800000', 10);
setInterval(async () => {
  try {
    const { sendPush, getNotificationPreferences } = await import('./services/push');
    const users = await prepare('SELECT id FROM users').all() as any[];
    for (const user of users) {
      const prefs = await getNotificationPreferences(user.id);
      if (!prefs.enabled || !prefs.weeklySummary) continue;
      const [filesRow, downloadsRow] = await Promise.all([
        prepare("SELECT COUNT(*)::bigint as c, COALESCE(SUM(size),0)::bigint as s FROM files WHERE userId = $? AND isFolder = FALSE AND deletedAt IS NULL AND createdAt > NOW() - INTERVAL '7 days'").get(user.id),
        prepare("SELECT COALESCE(SUM(downloads),0)::bigint as d FROM share_links sl JOIN files f ON sl.fileId = f.id WHERE f.userId = $? AND sl.createdAt > NOW() - INTERVAL '7 days'").get(user.id),
      ]);
      const fileCount = Number(filesRow?.c || 0);
      const storage = Number(filesRow?.s || 0);
      const downloads = Number(downloadsRow?.d || 0);
      if (fileCount === 0 && downloads === 0) continue;
      const size = storage >= 1048576 ? `${(storage / 1048576).toFixed(1)} MB` : `${(storage / 1024).toFixed(1)} KB`;
      await sendPush(user.id, 'weeklySummary', {
        title: 'Your NexusCloud weekly summary',
        body: `${fileCount} file(s) added (${size}), ${downloads} share download(s).`,
        url: '/',
        tag: 'weekly-summary',
      }).catch(() => {});
    }
    console.log('Weekly summary notifications sent');
  } catch (err) { console.error('Weekly summary error:', err); }
}, WEEKLY_SUMMARY_INTERVAL_MS);

// Uploaded files: authenticated, and only the owner (or a workspace member with
// access to the file) may read them. Never served as a public static directory.
const uploadDir = path.resolve(process.env.UPLOAD_DIR || path.join(process.cwd(), 'uploads'));
if (!fs.existsSync(uploadDir)) {
  try { fs.mkdirSync(uploadDir, { recursive: true }); } catch {}
}
app.get('/uploads/*', authenticateToken, async (req, res) => {
  let rel: string;
  try { rel = decodeURIComponent(req.path.replace(/^\/uploads\//, '')); } catch { res.status(400).end(); return; }
  const segments = rel.split('/').filter(Boolean);
  // Only "<ownerId>/<storedName>" is valid; internal directories are never served.
  if (segments.length !== 2 || segments.some(seg => seg === '.' || seg === '..' || seg.includes('\\'))
    || ['temp', 'thumbnails', 'anonymous'].includes(segments[0])) {
    res.status(404).json({ error: 'Not found' }); return;
  }
  const [ownerId, storedName] = segments;
  const row = await prepare('SELECT id, path, mimeType FROM files WHERE userId = $? AND name = $? AND isFolder = FALSE').get(ownerId, storedName) as any;
  const userId = req.user!.userId;
  const allowed = !!row && (ownerId === userId || !!(await getAccessibleFile(userId, row.id)));
  if (!allowed) { res.status(404).json({ error: 'Not found' }); return; }
  const sent = await storage.sendObject(req, res, row.path, { contentType: row.mimeType, cacheControl: 'private, max-age=3600' });
  if (!sent) res.status(404).json({ error: 'Not found' });
});

app.get('/api/health', (_req, res) => { res.json({ status: 'ok', timestamp: new Date().toISOString() }); });

const APP_VERSION = process.env.npm_package_version || '1.0.0';
const BUILD_TIME = fs.existsSync(path.join(process.cwd(), 'build-time.txt'))
  ? fs.readFileSync(path.join(process.cwd(), 'build-time.txt'), 'utf8').trim()
  : new Date().toISOString();

app.get('/api/pwa/version', (_req, res) => {
  res.json({ version: APP_VERSION, buildTime: BUILD_TIME, serviceWorker: true });
});

app.get('/api/pwa/manifest', (_req, res) => {
  res.json({
    name: 'NexusCloud',
    short_name: 'Nexus',
    description: 'NexusCloud - Modern file management and sharing platform',
    theme_color: '#00F0FF',
    background_color: '#0B0F19',
    display: 'standalone',
    start_url: '/',
  });
});

app.get('/api/file-types', async (_req, res) => {
  try {
    const types = await prepare(
      'SELECT id, extension, mimeType, name, category, enabled, isCustom, icon FROM file_type_config WHERE enabled = TRUE ORDER BY category, extension'
    ).all() as any[];
    res.json(types);
  } catch (err: any) {
    res.status(500).json({ error: 'Failed to fetch file types' });
  }
});

app.use((_req, res) => { res.status(404).json({ error: 'Not found' }); });

app.use((err: any, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error(err.stack);
  const status = err.status || (err.name === 'MulterError' || err.message?.includes('not allowed') || err.message?.includes('disabled') ? 400 : 500);
  res.status(status).json({ error: err.message || 'Internal server error' });
});

/** Loudly report insecure defaults at boot (does not stop the server). */
async function runSecuritySelfCheck() {
  const weakDbPasswords = ['changeme', 'nexuscloud_dev_pass', 'password', 'postgres', ''];
  if (weakDbPasswords.includes(process.env.DB_PASSWORD || '')) {
    console.error('SECURITY WARNING: DB_PASSWORD is a default/weak value. Rotate it (see SECURITY.md).');
  }
  if (process.env.ADMIN_SEED_TOKEN) {
    console.warn('SECURITY WARNING: ADMIN_SEED_TOKEN is set. Remove it once the first admin exists.');
  }
  try {
    const bcrypt = await import('bcryptjs');
    const admins = await prepare('SELECT username, passwordHash FROM users WHERE isAdmin = TRUE').all() as any[];
    for (const a of admins) {
      if (a.passwordHash && await bcrypt.compare('admin123', a.passwordHash)) {
        console.error(`SECURITY WARNING: admin account "${a.username}" still uses the default password. Change it immediately.`);
      }
    }
  } catch (err) {
    console.warn('Security self-check skipped:', (err as Error).message);
  }
}

async function start() {
  try {
    await initializeDatabase();
    console.log('Database connected and initialized');
    await runSecuritySelfCheck();
    const storageInfo = storage.describeStorage();
    if (storageInfo.driver === 's3') {
      const check = await storage.checkStorage();
      if (check.ok) console.log(`Storage: Object Storage bucket "${storageInfo.bucket}" at ${storageInfo.endpoint} (reachable)`);
      else console.error(`STORAGE ERROR: cannot reach bucket "${storageInfo.bucket}" at ${storageInfo.endpoint}: ${check.error}`);
      // Background push of staged uploads (retries on its own if the bucket is briefly unreachable).
      (await import('./services/offloader')).startOffloader();
    } else {
      console.log(`Storage: local disk (${storage.UPLOAD_DIR})`);
    }
    (await import('./services/backups')).startBackupScheduler();
    // Keep the full-text index (search + AI) in sync, including files from before indexing existed.
    if (ENABLE_FULLTEXT_SEARCH) (await import('./services/indexer')).startIndexer();
    const server = http.createServer(app);
    setupYjsWebSocket(server);
    setupTranscodeWebSocket(server);
    server.listen(PORT, '0.0.0.0', () => {
      console.log(`NexusCloud API running on port ${PORT}`);
    });
  } catch (err) {
    console.error('Failed to start server:', err);
    process.exit(1);
  }
}

if (!process.env.VITEST) {
  start();
}

export default app;


