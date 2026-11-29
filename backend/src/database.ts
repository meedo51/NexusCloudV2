import { Pool } from 'pg';
import path from 'path';
import fs from 'fs';
import { removeQuietly as removeStoredObject } from './services/storage';

const pool = new Pool({
  host: process.env.DB_HOST || 'localhost',
  port: parseInt(process.env.DB_PORT || '5432', 10),
  database: process.env.DB_NAME || 'nexuscloud',
  user: process.env.DB_USER || 'nexuscloud',
  password: process.env.DB_PASSWORD || 'nexuscloud_dev_pass',
  ssl: process.env.DB_SSL === 'true' ? { rejectUnauthorized: false } : false,
  max: 20,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 5000,
});

pool.on('error', (err: any) => {
  console.error('PostgreSQL pool error:', err);
});

function convertParams(sql: string): string {
  let idx = 0;
  return sql.replace(/\$?\?/g, () => `$${++idx}`);
}

const COLUMN_ALIASES: Record<string, string> = {
  transcode_status: 'transcodeStatus',
  thumbnail_path: 'thumbnailPath',
  tokenhash: 'tokenHash',
  lastusedat: 'lastUsedAt',
  // push notifications + passkeys (Postgres folds unquoted names to lower case)
  shareactivity: 'shareActivity',
  shareexpiration: 'shareExpiration',
  uploadcomplete: 'uploadComplete',
  weeklysummary: 'weeklySummary',
  lastweeklysummaryat: 'lastWeeklySummaryAt',
  expirynotifiedat: 'expiryNotifiedAt',
  credentialid: 'credentialID',
  publickey: 'publicKey',
  devicename: 'deviceName',
  devicetype: 'deviceType',
  backedup: 'backedUp',
  lastsuccessat: 'lastSuccessAt',
  currentjti: 'currentJti',
  previousjti: 'previousJti',
  rotatedat: 'rotatedAt',
  revokedat: 'revokedAt',
  completedat: 'completedAt',
  updatevector: 'updateVector',
  passwordhash: 'passwordHash',
  displayname: 'displayName',
  storagequotabytes: 'storageQuotaBytes',
  usedstoragebytes: 'usedStorageBytes',
  preferredview: 'preferredView',
  mimetype: 'mimeType',
  folderid: 'folderId',
  userid: 'userId',
  isadmin: 'isAdmin',
  isfolder: 'isFolder',
  deletedat: 'deletedAt',
  createdat: 'createdAt',
  updatedat: 'updatedAt',
  fileid: 'fileId',
  filename: 'fileName',
  versionnumber: 'versionNumber',
  storagepath: 'storagePath',
  createdby: 'createdBy',
  itemtype: 'itemType',
  itemid: 'itemId',
  itemname: 'itemName',
  originalname: 'originalName',
  ipaddress: 'ipAddress',
  useragent: 'userAgent',
  maxsizebytes: 'maxSizeBytes',
  allowedtypes: 'allowedTypes',
  expiresat: 'expiresAt',
  allowupload: 'allowUpload',
  ownerid: 'ownerId',
  membercount: 'memberCount',
  workspaceid: 'workspaceId',
  invitedby: 'invitedBy',
  joinedat: 'joinedAt',
  searchvector: 'searchVector',
  extractedat: 'extractedAt',
  contenttext: 'contentText',
  backupcodes: 'backupCodes',
  twofactorsecret: 'twoFactorSecret',
  twofactorenabled: 'twoFactorEnabled',
  foldername: 'folderName',
  parentid: 'parentId',
  storageschemaversion: 'storageSchemaVersion',
  iscustom: 'isCustom',
  pagecount: 'pageCount',
  currentpage: 'currentPage',
  lastreadat: 'lastReadAt',
  pagenumber: 'pageNumber',
  scrollposition: 'scrollPosition',
  readingmode: 'readingMode',
  sidebaropen: 'sidebarOpen',
  playlistid: 'playlistId',
  boardid: 'boardId',
  columnid: 'columnId',
  targettype: 'targetType',
  annotationid: 'annotationId',
  conversationid: 'conversationId',
  contextfileid: 'contextFileId',
  vaultid: 'vaultId',
  encryptedname: 'encryptedName',
  encrypteddata: 'encryptedData',
  triggertype: 'triggerType',
  triggerconfig: 'triggerConfig',
  lastrunat: 'lastRunAt',
  runcount: 'runCount',
  ruleid: 'ruleId',
  executedat: 'executedAt',
  customlogo: 'customLogo',
  customtitle: 'customTitle',
  customtheme: 'customTheme',
  maxdownloads: 'maxDownloads',
  watermarkenabled: 'watermarkEnabled',
  appstate: 'appState',
  duedate: 'dueDate',
  fileids: 'fileIds',
  assignedto: 'assignedTo',
  addedat: 'addedAt',
};

function toCamelCase(rows: any[]): any[] {
  return rows.map(row => {
    const result: any = {};
    for (const key of Object.keys(row)) {
      result[COLUMN_ALIASES[key] || key] = row[key];
    }
    return result;
  });
}

export function prepare(sql: string) {
  const pgSql = convertParams(sql);
  return {
    run: (...params: any[]) => pool.query(pgSql, params),
    get: async (...params: any[]) => {
      const result = await pool.query(pgSql, params);
      const rows = toCamelCase(result.rows);
      return rows[0] || undefined;
    },
    all: async (...params: any[]) => {
      const result = await pool.query(pgSql, params);
      return toCamelCase(result.rows);
    },
  };
}

export async function initializeDatabase(): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(`
      CREATE TABLE IF NOT EXISTS users (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        username VARCHAR(255) UNIQUE NOT NULL,
        email VARCHAR(255) UNIQUE NOT NULL,
        passwordHash TEXT NOT NULL,
        displayName VARCHAR(255) NOT NULL DEFAULT '',
        storageQuotaBytes BIGINT NOT NULL DEFAULT 3221225472,
        usedStorageBytes BIGINT NOT NULL DEFAULT 0,
        preferredView VARCHAR(10) NOT NULL DEFAULT 'grid',
        two_factor_secret TEXT,
        two_factor_enabled BOOLEAN NOT NULL DEFAULT FALSE,
        backup_codes JSONB DEFAULT '[]',
        isAdmin BOOLEAN NOT NULL DEFAULT FALSE,
        createdAt TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);
    await client.query(`
      CREATE TABLE IF NOT EXISTS files (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        name TEXT NOT NULL,
        originalName TEXT NOT NULL,
        mimeType TEXT NOT NULL DEFAULT 'application/octet-stream',
        size BIGINT NOT NULL DEFAULT 0,
        path TEXT NOT NULL DEFAULT '',
        folderId UUID,
        userId UUID NOT NULL,
        isFolder BOOLEAN NOT NULL DEFAULT FALSE,
        deletedAt TIMESTAMPTZ,
        createdAt TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updatedAt TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);
    await client.query(`
      DO $$ BEGIN
        CREATE TYPE transcode_status AS ENUM ('pending', 'processing', 'ready');
      EXCEPTION WHEN duplicate_object THEN null;
      END $$;
    `);
    await client.query(`ALTER TABLE files ADD COLUMN IF NOT EXISTS transcode_status transcode_status DEFAULT 'ready'`);
    await client.query(`ALTER TABLE files ADD COLUMN IF NOT EXISTS thumbnail_path TEXT`);
    // Used by rename / move / content edits and offline-sync conflict detection; it was
    // missing from databases created by older schema versions (those requests failed with 500).
    await client.query(`ALTER TABLE files ADD COLUMN IF NOT EXISTS version INTEGER NOT NULL DEFAULT 1`);
    // Server-side login sessions (refresh-token rotation + revocation), see services/sessions.ts
    await client.query(`
      CREATE TABLE IF NOT EXISTS auth_sessions (
        id UUID PRIMARY KEY,
        userId UUID NOT NULL,
        currentJti UUID NOT NULL,
        previousJti UUID,
        rotatedAt TIMESTAMPTZ,
        createdAt TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        lastUsedAt TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        expiresAt TIMESTAMPTZ NOT NULL,
        revokedAt TIMESTAMPTZ,
        userAgent TEXT,
        ipAddress TEXT
      )
    `);
    await client.query('CREATE INDEX IF NOT EXISTS idx_auth_sessions_user ON auth_sessions (userId)');
    await client.query(`
      CREATE TABLE IF NOT EXISTS share_links (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        fileId UUID NOT NULL,
        token VARCHAR(64) UNIQUE NOT NULL,
        passwordHash TEXT,
        expiresAt TIMESTAMPTZ,
        createdAt TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        downloads INTEGER NOT NULL DEFAULT 0,
        isFolder BOOLEAN NOT NULL DEFAULT FALSE,
        permission VARCHAR(20) NOT NULL DEFAULT 'download',
        allowUpload BOOLEAN NOT NULL DEFAULT FALSE
      )
    `);
    await client.query(`ALTER TABLE share_links ADD COLUMN IF NOT EXISTS isFolder BOOLEAN NOT NULL DEFAULT FALSE`);
    await client.query(`ALTER TABLE share_links ADD COLUMN IF NOT EXISTS permission VARCHAR(20) NOT NULL DEFAULT 'download'`);
    await client.query(`ALTER TABLE share_links ADD COLUMN IF NOT EXISTS allowUpload BOOLEAN NOT NULL DEFAULT FALSE`);
    await client.query(`ALTER TABLE share_links ADD COLUMN IF NOT EXISTS expiryNotifiedAt TIMESTAMPTZ`);
    await client.query(`
      CREATE TABLE IF NOT EXISTS favorites (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        userId UUID NOT NULL,
        itemId UUID NOT NULL,
        createdAt TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        UNIQUE(userId, itemId)
      )
    `);
    await client.query(`
      CREATE TABLE IF NOT EXISTS file_deletions (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        userId UUID NOT NULL,
        fileId UUID NOT NULL,
        deletedAt TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_file_deletions_user_time ON file_deletions (userId, deletedAt)`);
    await client.query(`
      CREATE TABLE IF NOT EXISTS push_subscriptions (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        userId UUID NOT NULL,
        endpoint TEXT NOT NULL,
        p256dh TEXT NOT NULL,
        auth TEXT NOT NULL,
        userAgent TEXT DEFAULT '',
        createdAt TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        UNIQUE(userId, endpoint)
      )
    `);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_push_subscriptions_userId ON push_subscriptions (userId)`);
    await client.query(`
      CREATE TABLE IF NOT EXISTS notification_preferences (
        userId UUID PRIMARY KEY,
        enabled BOOLEAN NOT NULL DEFAULT TRUE,
        shareActivity BOOLEAN NOT NULL DEFAULT TRUE,
        shareExpiration BOOLEAN NOT NULL DEFAULT TRUE,
        uploadComplete BOOLEAN NOT NULL DEFAULT TRUE,
        weeklySummary BOOLEAN NOT NULL DEFAULT FALSE,
        updatedAt TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);
    await client.query(`
      CREATE TABLE IF NOT EXISTS webauthn_credentials (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        userId UUID NOT NULL,
        credentialID TEXT NOT NULL UNIQUE,
        publicKey TEXT NOT NULL,
        counter BIGINT NOT NULL DEFAULT 0,
        transports TEXT DEFAULT '[]',
        deviceName TEXT DEFAULT '',
        createdAt TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_webauthn_credentials_userId ON webauthn_credentials (userId)`);
    await client.query(`
      CREATE TABLE IF NOT EXISTS webauthn_challenges (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        userId UUID,
        username TEXT,
        challenge TEXT NOT NULL,
        expiresAt TIMESTAMPTZ NOT NULL DEFAULT NOW() + INTERVAL '5 minutes'
      )
    `);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_webauthn_challenges_expires ON webauthn_challenges (expiresAt)`);
    // Push / passkey hardening (2026-11)
    await client.query(`ALTER TABLE push_subscriptions ADD COLUMN IF NOT EXISTS lastSuccessAt TIMESTAMPTZ`);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_push_subscriptions_endpoint ON push_subscriptions (endpoint)`);
    await client.query(`ALTER TABLE notification_preferences ADD COLUMN IF NOT EXISTS lastWeeklySummaryAt TIMESTAMPTZ`);
    await client.query(`ALTER TABLE webauthn_credentials ADD COLUMN IF NOT EXISTS lastUsedAt TIMESTAMPTZ`);
    await client.query(`ALTER TABLE webauthn_credentials ADD COLUMN IF NOT EXISTS backedUp BOOLEAN NOT NULL DEFAULT FALSE`);
    await client.query(`ALTER TABLE webauthn_credentials ADD COLUMN IF NOT EXISTS deviceType TEXT DEFAULT ''`);
    await client.query(`ALTER TABLE webauthn_challenges ADD COLUMN IF NOT EXISTS purpose TEXT NOT NULL DEFAULT 'login'`);
    await client.query(`DELETE FROM webauthn_challenges WHERE expiresAt < NOW()`);
    await client.query(`
      CREATE TABLE IF NOT EXISTS app_passwords (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        userId UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        tokenHash TEXT NOT NULL,
        label VARCHAR(255) NOT NULL DEFAULT '',
        lastUsedAt TIMESTAMPTZ,
        createdAt TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_app_passwords_userId ON app_passwords(userId)`);
    await client.query(`
      CREATE TABLE IF NOT EXISTS file_versions (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        fileId UUID NOT NULL,
        versionNumber INTEGER NOT NULL,
        size BIGINT NOT NULL DEFAULT 0,
        storagePath TEXT NOT NULL DEFAULT '',
        createdBy UUID NOT NULL,
        createdAt TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);
    await client.query(`
      CREATE TABLE IF NOT EXISTS activity_logs (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        userId UUID NOT NULL,
        action VARCHAR(50) NOT NULL,
        itemType VARCHAR(20) NOT NULL DEFAULT 'file',
        itemId UUID,
        itemName TEXT NOT NULL DEFAULT '',
        details JSONB DEFAULT '{}',
        ipAddress VARCHAR(45) DEFAULT '',
        userAgent TEXT DEFAULT '',
        createdAt TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);
    await client.query(`
      CREATE TABLE IF NOT EXISTS upload_requests (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        createdBy UUID NOT NULL,
        folderId UUID NOT NULL,
        token VARCHAR(64) UNIQUE NOT NULL,
        expiresAt TIMESTAMPTZ NOT NULL,
        maxSizeBytes BIGINT DEFAULT 52428800,
        allowedTypes JSONB DEFAULT '[]',
        createdAt TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);
    await client.query(`
      CREATE TABLE IF NOT EXISTS workspaces (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        name VARCHAR(255) NOT NULL,
        description TEXT DEFAULT '',
        ownerId UUID NOT NULL,
        storageQuotaBytes BIGINT DEFAULT 10737418240,
        usedStorageBytes BIGINT DEFAULT 0,
        createdAt TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updatedAt TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);
    await client.query(`
      CREATE TABLE IF NOT EXISTS workspace_members (
        workspaceId UUID NOT NULL,
        userId UUID NOT NULL,
        role VARCHAR(20) NOT NULL DEFAULT 'member',
        invitedBy UUID,
        joinedAt TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        PRIMARY KEY (workspaceId, userId)
      )
    `);
    await client.query(`
      CREATE TABLE IF NOT EXISTS workspace_items (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        workspaceId UUID NOT NULL,
        itemId UUID NOT NULL,
        itemType VARCHAR(10) NOT NULL DEFAULT 'file',
        addedBy UUID NOT NULL,
        addedAt TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);
    await client.query(`
      CREATE TABLE IF NOT EXISTS workspace_invites (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        workspaceId UUID NOT NULL,
        email VARCHAR(255) NOT NULL,
        token VARCHAR(64) UNIQUE NOT NULL,
        role VARCHAR(20) NOT NULL DEFAULT 'member',
        invitedBy UUID NOT NULL,
        expiresAt TIMESTAMPTZ NOT NULL,
        accepted BOOLEAN DEFAULT FALSE,
        createdAt TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);
    await client.query(`
      CREATE TABLE IF NOT EXISTS file_contents (
        fileId UUID PRIMARY KEY,
        contentText TEXT,
        searchVector TSVECTOR,
        extractedAt TIMESTAMPTZ
      )
    `);
            await client.query(`
      CREATE TABLE IF NOT EXISTS documents (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        name TEXT NOT NULL,
        content TEXT NOT NULL DEFAULT '',
        ownerId UUID NOT NULL,
        folderId UUID,
        templateId TEXT,
        wordCount INTEGER NOT NULL DEFAULT 0,
        characterCount INTEGER NOT NULL DEFAULT 0,
        version INTEGER NOT NULL DEFAULT 1,
        isLocked BOOLEAN NOT NULL DEFAULT FALSE,
        lockedBy UUID,
        createdAt TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updatedAt TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);
    await client.query(`
      CREATE TABLE IF NOT EXISTS document_versions (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        documentId UUID NOT NULL,
        content TEXT NOT NULL DEFAULT '',
        updateVector BYTEA,
        versionNumber INTEGER NOT NULL,
        wordCount INTEGER NOT NULL DEFAULT 0,
        savedBy UUID NOT NULL,
        changeSummary TEXT DEFAULT '',
        createdAt TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);
    await client.query(`
      CREATE TABLE IF NOT EXISTS document_comments (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        documentId UUID NOT NULL,
        userId UUID NOT NULL,
        content TEXT NOT NULL,
        selectionStart INTEGER,
        selectionEnd INTEGER,
        resolved BOOLEAN NOT NULL DEFAULT FALSE,
        createdAt TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);

    // PDF reader tables
    await client.query(`
      CREATE TABLE IF NOT EXISTS pdf_metadata (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        fileId UUID NOT NULL UNIQUE,
        userId UUID NOT NULL,
        pageCount INTEGER NOT NULL DEFAULT 0,
        title TEXT DEFAULT '',
        author TEXT DEFAULT '',
        currentPage INTEGER NOT NULL DEFAULT 1,
        lastReadAt TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        createdAt TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updatedAt TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);
    await client.query(`
      CREATE TABLE IF NOT EXISTS pdf_highlights (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        fileId UUID NOT NULL,
        userId UUID NOT NULL,
        pageNumber INTEGER NOT NULL,
        color VARCHAR(20) NOT NULL DEFAULT 'yellow',
        text TEXT NOT NULL DEFAULT '',
        rects JSONB DEFAULT '[]',
        createdAt TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);
    await client.query(`
      CREATE TABLE IF NOT EXISTS pdf_bookmarks (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        fileId UUID NOT NULL,
        userId UUID NOT NULL,
        pageNumber INTEGER NOT NULL,
        label TEXT DEFAULT '',
        createdAt TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);
    await client.query(`
      CREATE TABLE IF NOT EXISTS pdf_notes (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        fileId UUID NOT NULL,
        userId UUID NOT NULL,
        pageNumber INTEGER NOT NULL,
        content TEXT NOT NULL DEFAULT '',
        x REAL DEFAULT 0,
        y REAL DEFAULT 0,
        createdAt TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updatedAt TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);
    await client.query(`
      CREATE TABLE IF NOT EXISTS pdf_drawings (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        fileId UUID NOT NULL,
        userId UUID NOT NULL,
        pageNumber INTEGER NOT NULL,
        strokes JSONB DEFAULT '[]',
        createdAt TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);
    await client.query(`
      CREATE TABLE IF NOT EXISTS pdf_preferences (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        fileId UUID NOT NULL,
        userId UUID NOT NULL,
        readingMode VARCHAR(10) NOT NULL DEFAULT 'light',
        zoom REAL NOT NULL DEFAULT 1.0,
        sidebarOpen BOOLEAN NOT NULL DEFAULT TRUE,
        createdAt TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updatedAt TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        UNIQUE(fileId, userId)
      )
    `);
    await client.query(`
      CREATE TABLE IF NOT EXISTS pdf_progress (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        fileId UUID NOT NULL,
        userId UUID NOT NULL,
        pageNumber INTEGER NOT NULL DEFAULT 1,
        scrollPosition REAL DEFAULT 0,
        percentage REAL DEFAULT 0,
        updatedAt TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        UNIQUE(fileId, userId)
      )
    `);

    // Indexes
    await client.query('CREATE INDEX IF NOT EXISTS idx_files_userId ON files(userId)');
    await client.query('CREATE INDEX IF NOT EXISTS idx_files_folderId ON files(folderId)');
    await client.query('CREATE INDEX IF NOT EXISTS idx_files_deletedAt ON files(deletedAt)');
    await client.query('CREATE INDEX IF NOT EXISTS idx_files_name ON files(name)');
    await client.query('CREATE INDEX IF NOT EXISTS idx_share_links_token ON share_links(token)');
    await client.query('CREATE INDEX IF NOT EXISTS idx_share_links_fileId ON share_links(fileId)');
    await client.query('CREATE INDEX IF NOT EXISTS idx_favorites_userId ON favorites(userId)');
    await client.query('CREATE INDEX IF NOT EXISTS idx_favorites_itemId ON favorites(itemId)');
    await client.query('CREATE INDEX IF NOT EXISTS idx_file_versions_fileId ON file_versions(fileId)');
    await client.query('CREATE INDEX IF NOT EXISTS idx_activity_logs_userId ON activity_logs(userId)');
    await client.query('CREATE INDEX IF NOT EXISTS idx_activity_logs_action ON activity_logs(action)');
    await client.query('CREATE INDEX IF NOT EXISTS idx_activity_logs_createdAt ON activity_logs(createdAt)');
    await client.query('CREATE INDEX IF NOT EXISTS idx_upload_requests_token ON upload_requests(token)');
    await client.query('CREATE INDEX IF NOT EXISTS idx_upload_requests_createdBy ON upload_requests(createdBy)');
    await client.query('CREATE INDEX IF NOT EXISTS idx_workspaces_ownerId ON workspaces(ownerId)');
    await client.query('CREATE INDEX IF NOT EXISTS idx_workspace_members_userId ON workspace_members(userId)');
    await client.query('CREATE INDEX IF NOT EXISTS idx_workspace_items_workspaceId ON workspace_items(workspaceId)');
    await client.query('CREATE INDEX IF NOT EXISTS idx_workspace_invites_token ON workspace_invites(token)');
    await client.query('CREATE INDEX IF NOT EXISTS idx_workspace_invites_email ON workspace_invites(email)');
    await client.query('CREATE INDEX IF NOT EXISTS idx_fc_search_vector ON file_contents USING GIN(searchVector)');
    await client.query('CREATE INDEX IF NOT EXISTS idx_pdf_metadata_fileId ON pdf_metadata(fileId)');
    await client.query('CREATE INDEX IF NOT EXISTS idx_pdf_metadata_userId ON pdf_metadata(userId)');
    await client.query('CREATE INDEX IF NOT EXISTS idx_pdf_highlights_fileId ON pdf_highlights(fileId)');
    await client.query('CREATE INDEX IF NOT EXISTS idx_pdf_highlights_userId ON pdf_highlights(userId)');
    await client.query('CREATE INDEX IF NOT EXISTS idx_pdf_bookmarks_fileId ON pdf_bookmarks(fileId)');
    await client.query('CREATE INDEX IF NOT EXISTS idx_pdf_bookmarks_userId ON pdf_bookmarks(userId)');
    await client.query('CREATE INDEX IF NOT EXISTS idx_pdf_notes_fileId ON pdf_notes(fileId)');
    await client.query('CREATE INDEX IF NOT EXISTS idx_pdf_notes_userId ON pdf_notes(userId)');
    await client.query('CREATE INDEX IF NOT EXISTS idx_pdf_drawings_fileId ON pdf_drawings(fileId)');
    await client.query('CREATE INDEX IF NOT EXISTS idx_pdf_drawings_userId ON pdf_drawings(userId)');
    await client.query('CREATE INDEX IF NOT EXISTS idx_pdf_preferences_fileId ON pdf_preferences(fileId)');
    await client.query('CREATE INDEX IF NOT EXISTS idx_pdf_preferences_userId ON pdf_preferences(userId)');
    await client.query('CREATE INDEX IF NOT EXISTS idx_pdf_progress_fileId ON pdf_progress(fileId)');
    await client.query('CREATE INDEX IF NOT EXISTS idx_pdf_progress_userId ON pdf_progress(userId)');

    // File type configuration table
    await client.query(`
      CREATE TABLE IF NOT EXISTS file_type_config (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        extension VARCHAR(20) NOT NULL UNIQUE,
        mimeType VARCHAR(255) NOT NULL DEFAULT '',
        name VARCHAR(255) NOT NULL DEFAULT '',
        category VARCHAR(50) NOT NULL DEFAULT 'other',
        enabled BOOLEAN NOT NULL DEFAULT TRUE,
        isCustom BOOLEAN NOT NULL DEFAULT FALSE,
        icon VARCHAR(50) NOT NULL DEFAULT 'FiFile',
        createdAt TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);

    // Seed default file types (only if table is empty)
    const existing = await client.query('SELECT COUNT(*)::bigint as count FROM file_type_config');
    if (Number(existing.rows[0]?.count || 0) === 0) {
      const defaults = [
        // Documents
        ['pdf', 'application/pdf', 'PDF Document', 'document', 'FiFileText'],
        ['doc', 'application/msword', 'Word Document', 'document', 'FiFileText'],
        ['docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'Word Document', 'document', 'FiFileText'],
        ['xls', 'application/vnd.ms-excel', 'Excel Spreadsheet', 'document', 'FiFileText'],
        ['xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'Excel Spreadsheet', 'document', 'FiFileText'],
        ['ppt', 'application/vnd.ms-powerpoint', 'PowerPoint', 'document', 'FiFileText'],
        ['pptx', 'application/vnd.openxmlformats-officedocument.presentationml.presentation', 'PowerPoint', 'document', 'FiFileText'],
        ['txt', 'text/plain', 'Text File', 'document', 'FiFileText'],
        ['rtf', 'application/rtf', 'Rich Text', 'document', 'FiFileText'],
        ['odt', 'application/vnd.oasis.opendocument.text', 'OpenDocument', 'document', 'FiFileText'],
        ['csv', 'text/csv', 'CSV File', 'data', 'FiFileText'],
        // Images
        ['jpg', 'image/jpeg', 'JPEG Image', 'image', 'FiImage'],
        ['jpeg', 'image/jpeg', 'JPEG Image', 'image', 'FiImage'],
        ['png', 'image/png', 'PNG Image', 'image', 'FiImage'],
        ['gif', 'image/gif', 'GIF Image', 'image', 'FiImage'],
        ['bmp', 'image/bmp', 'Bitmap Image', 'image', 'FiImage'],
        ['svg', 'image/svg+xml', 'SVG Image', 'image', 'FiImage'],
        ['webp', 'image/webp', 'WebP Image', 'image', 'FiImage'],
        ['ico', 'image/x-icon', 'Icon', 'image', 'FiImage'],
        ['tiff', 'image/tiff', 'TIFF Image', 'image', 'FiImage'],
        ['tif', 'image/tiff', 'TIFF Image', 'image', 'FiImage'],
        // Code
        ['js', 'application/javascript', 'JavaScript', 'code', 'FiCode'],
        ['ts', 'application/typescript', 'TypeScript', 'code', 'FiCode'],
        ['jsx', 'text/jsx', 'JSX', 'code', 'FiCode'],
        ['tsx', 'text/tsx', 'TSX', 'code', 'FiCode'],
        ['py', 'text/x-python', 'Python', 'code', 'FiCode'],
        ['java', 'text/x-java', 'Java', 'code', 'FiCode'],
        ['cpp', 'text/x-c++src', 'C++', 'code', 'FiCode'],
        ['c', 'text/x-csrc', 'C', 'code', 'FiCode'],
        ['h', 'text/x-chdr', 'Header', 'code', 'FiCode'],
        ['rs', 'text/x-rust', 'Rust', 'code', 'FiCode'],
        ['go', 'text/x-go', 'Go', 'code', 'FiCode'],
        ['rb', 'text/x-ruby', 'Ruby', 'code', 'FiCode'],
        ['php', 'text/x-php', 'PHP', 'code', 'FiCode'],
        ['html', 'text/html', 'HTML', 'code', 'FiCode'],
        ['css', 'text/css', 'CSS', 'code', 'FiCode'],
        ['scss', 'text/x-scss', 'SCSS', 'code', 'FiCode'],
        ['json', 'application/json', 'JSON', 'data', 'FiCode'],
        ['xml', 'application/xml', 'XML', 'data', 'FiCode'],
        ['yaml', 'text/yaml', 'YAML', 'data', 'FiCode'],
        ['yml', 'text/yaml', 'YAML', 'data', 'FiCode'],
        ['toml', 'text/toml', 'TOML', 'data', 'FiCode'],
        ['sh', 'text/x-shellscript', 'Shell Script', 'code', 'FiCode'],
        ['bash', 'text/x-shellscript', 'Bash Script', 'code', 'FiCode'],
        ['sql', 'text/x-sql', 'SQL', 'code', 'FiCode'],
        // Video
        ['mp4', 'video/mp4', 'MP4 Video', 'video', 'FiVideo'],
        ['avi', 'video/x-msvideo', 'AVI Video', 'video', 'FiVideo'],
        ['mkv', 'video/x-matroska', 'MKV Video', 'video', 'FiVideo'],
        ['mov', 'video/quicktime', 'QuickTime', 'video', 'FiVideo'],
        ['wmv', 'video/x-ms-wmv', 'WMV Video', 'video', 'FiVideo'],
        ['flv', 'video/x-flv', 'FLV Video', 'video', 'FiVideo'],
        ['webm', 'video/webm', 'WebM Video', 'video', 'FiVideo'],
        // Audio
        ['mp3', 'audio/mpeg', 'MP3 Audio', 'audio', 'FiMusic'],
        ['wav', 'audio/wav', 'WAV Audio', 'audio', 'FiMusic'],
        ['ogg', 'audio/ogg', 'OGG Audio', 'audio', 'FiMusic'],
        ['flac', 'audio/flac', 'FLAC Audio', 'audio', 'FiMusic'],
        ['aac', 'audio/aac', 'AAC Audio', 'audio', 'FiMusic'],
        ['wma', 'audio/x-ms-wma', 'WMA Audio', 'audio', 'FiMusic'],
        ['m4a', 'audio/mp4', 'M4A Audio', 'audio', 'FiMusic'],
        // Archives
        ['zip', 'application/zip', 'ZIP Archive', 'archive', 'FiArchive'],
        ['rar', 'application/vnd.rar', 'RAR Archive', 'archive', 'FiArchive'],
        ['tar', 'application/x-tar', 'TAR Archive', 'archive', 'FiArchive'],
        ['gz', 'application/gzip', 'GZip Archive', 'archive', 'FiArchive'],
        ['7z', 'application/x-7z-compressed', '7-Zip Archive', 'archive', 'FiArchive'],
        ['bz2', 'application/x-bzip2', 'BZip2 Archive', 'archive', 'FiArchive'],
      ];
      for (const row of defaults) {
        await client.query(
          'INSERT INTO file_type_config (extension, mimeType, name, category, enabled, isCustom, icon) VALUES ($1, $2, $3, $4, TRUE, FALSE, $5) ON CONFLICT (extension) DO NOTHING',
          row
        );
      }
    }

    // Migrations for existing tables
    await client.query('ALTER TABLE users ADD COLUMN IF NOT EXISTS isAdmin BOOLEAN NOT NULL DEFAULT FALSE');
    await client.query('ALTER TABLE share_links ALTER COLUMN expiresAt DROP NOT NULL').catch(() => client.query('ALTER TABLE share_links ALTER COLUMN "expiresAt" DROP NOT NULL')).catch(() => {});
    await client.query('ALTER TABLE share_links ADD COLUMN IF NOT EXISTS customLogo TEXT');
    await client.query('ALTER TABLE share_links ADD COLUMN IF NOT EXISTS customTitle TEXT');
    await client.query('ALTER TABLE share_links ADD COLUMN IF NOT EXISTS customTheme VARCHAR(50)');
    await client.query('ALTER TABLE share_links ADD COLUMN IF NOT EXISTS maxDownloads INTEGER DEFAULT 0');
    await client.query('ALTER TABLE share_links ADD COLUMN IF NOT EXISTS watermarkEnabled BOOLEAN DEFAULT FALSE');
    await client.query('ALTER TABLE document_versions ADD COLUMN IF NOT EXISTS updateVector BYTEA');
    await client.query('ALTER TABLE documents ADD COLUMN IF NOT EXISTS updateVector BYTEA');
    await client.query(`
      CREATE TABLE IF NOT EXISTS app_passwords (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        userId UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        tokenHash TEXT NOT NULL,
        label VARCHAR(255) NOT NULL DEFAULT '',
        lastUsedAt TIMESTAMPTZ,
        createdAt TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);
    await client.query('CREATE INDEX IF NOT EXISTS idx_app_passwords_userId ON app_passwords(userId)');

    // 1. Media Playlists & Bookmarks
    await client.query(`
      CREATE TABLE IF NOT EXISTS media_playlists (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        userId UUID NOT NULL,
        name TEXT NOT NULL,
        description TEXT DEFAULT '',
        createdAt TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updatedAt TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);
    await client.query(`
      CREATE TABLE IF NOT EXISTS media_playlist_items (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        playlistId UUID NOT NULL,
        fileId UUID NOT NULL,
        position INTEGER NOT NULL DEFAULT 0,
        addedAt TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);
    await client.query(`
      CREATE TABLE IF NOT EXISTS video_bookmarks (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        fileId UUID NOT NULL,
        userId UUID NOT NULL,
        timestamp REAL NOT NULL,
        label TEXT DEFAULT '',
        createdAt TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);

    // 2. NexusCanvas
    await client.query(`
      CREATE TABLE IF NOT EXISTS canvas_documents (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        fileId UUID,
        name TEXT NOT NULL,
        userId UUID NOT NULL,
        elements JSONB DEFAULT '[]',
        appState JSONB DEFAULT '{}',
        version INTEGER DEFAULT 1,
        createdAt TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updatedAt TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);

    // 3. NexusTeams Kanban
    await client.query(`
      CREATE TABLE IF NOT EXISTS kanban_boards (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        workspaceId UUID,
        userId UUID NOT NULL,
        title TEXT NOT NULL,
        description TEXT DEFAULT '',
        createdAt TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updatedAt TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);
    await client.query(`
      CREATE TABLE IF NOT EXISTS kanban_columns (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        boardId UUID NOT NULL,
        title TEXT NOT NULL,
        position INTEGER NOT NULL DEFAULT 0,
        color TEXT DEFAULT '#00F0FF',
        createdAt TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);
    await client.query(`
      CREATE TABLE IF NOT EXISTS kanban_cards (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        columnId UUID NOT NULL,
        boardId UUID NOT NULL,
        title TEXT NOT NULL,
        description TEXT DEFAULT '',
        position INTEGER NOT NULL DEFAULT 0,
        priority VARCHAR(20) DEFAULT 'medium',
        dueDate TIMESTAMPTZ,
        tags JSONB DEFAULT '[]',
        checklists JSONB DEFAULT '[]',
        fileIds JSONB DEFAULT '[]',
        assignedTo UUID,
        createdAt TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updatedAt TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);

    // 4. Universal Pinpoint Annotations
    await client.query(`
      CREATE TABLE IF NOT EXISTS file_annotations (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        fileId UUID NOT NULL,
        userId UUID NOT NULL,
        targetType VARCHAR(20) NOT NULL DEFAULT 'image',
        position JSONB NOT NULL DEFAULT '{}',
        content TEXT NOT NULL,
        resolved BOOLEAN DEFAULT FALSE,
        createdAt TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updatedAt TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);
    await client.query(`
      CREATE TABLE IF NOT EXISTS annotation_replies (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        annotationId UUID NOT NULL,
        userId UUID NOT NULL,
        content TEXT NOT NULL,
        createdAt TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);

    // 5. NexusAI Conversations & Messages
    await client.query(`
      CREATE TABLE IF NOT EXISTS ai_conversations (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        userId UUID NOT NULL,
        title TEXT NOT NULL,
        scope VARCHAR(20) DEFAULT 'drive',
        contextFileId UUID,
        createdAt TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updatedAt TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);
    await client.query(`
      CREATE TABLE IF NOT EXISTS ai_messages (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        conversationId UUID NOT NULL,
        role VARCHAR(20) NOT NULL,
        content TEXT NOT NULL,
        sources JSONB DEFAULT '[]',
        createdAt TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);

    // 6. Zero-Knowledge Encrypted Vaults
    await client.query(`
      CREATE TABLE IF NOT EXISTS encrypted_vaults (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        userId UUID NOT NULL,
        name TEXT NOT NULL,
        salt TEXT NOT NULL,
        verifier TEXT NOT NULL,
        createdAt TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updatedAt TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);
    await client.query(`
      CREATE TABLE IF NOT EXISTS vault_items (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        vaultId UUID NOT NULL,
        userId UUID NOT NULL,
        encryptedName TEXT NOT NULL,
        encryptedData TEXT NOT NULL,
        iv TEXT NOT NULL,
        mimeType TEXT NOT NULL DEFAULT 'application/octet-stream',
        size BIGINT DEFAULT 0,
        createdAt TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updatedAt TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);

    // 7. NexusFlow Automation Engine
    await client.query(`
      CREATE TABLE IF NOT EXISTS automation_rules (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        userId UUID NOT NULL,
        name TEXT NOT NULL,
        description TEXT DEFAULT '',
        triggerType VARCHAR(50) NOT NULL,
        triggerConfig JSONB DEFAULT '{}',
        conditions JSONB DEFAULT '[]',
        actions JSONB DEFAULT '[]',
        enabled BOOLEAN DEFAULT TRUE,
        lastRunAt TIMESTAMPTZ,
        runCount INTEGER DEFAULT 0,
        createdAt TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updatedAt TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);
    await client.query(`
      CREATE TABLE IF NOT EXISTS automation_logs (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        ruleId UUID NOT NULL,
        userId UUID NOT NULL,
        status VARCHAR(20) NOT NULL,
        details JSONB DEFAULT '{}',
        executedAt TIMESTAMPTZ DEFAULT NOW()
      )
    `);

    // 8. System Backups
    await client.query(`
      CREATE TABLE IF NOT EXISTS system_backups (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        userId UUID NOT NULL,
        filename TEXT NOT NULL,
        size BIGINT NOT NULL,
        type VARCHAR(20) DEFAULT 'manual',
        status VARCHAR(20) DEFAULT 'completed',
        createdAt TIMESTAMPTZ DEFAULT NOW()
      )
    `);

    // Real backups (services/backups.ts). Rows created before this were placeholders -> scope 'legacy'.
    await client.query('ALTER TABLE system_backups ADD COLUMN IF NOT EXISTS scope VARCHAR(20)');
    await client.query("UPDATE system_backups SET scope = 'legacy' WHERE scope IS NULL");
    await client.query('ALTER TABLE system_backups ADD COLUMN IF NOT EXISTS storagePath TEXT');
    await client.query('ALTER TABLE system_backups ADD COLUMN IF NOT EXISTS fileId UUID');
    await client.query('ALTER TABLE system_backups ADD COLUMN IF NOT EXISTS error TEXT');
    await client.query('ALTER TABLE system_backups ADD COLUMN IF NOT EXISTS completedAt TIMESTAMPTZ');

    // Additional Indexes
    await client.query('CREATE INDEX IF NOT EXISTS idx_media_playlists_userId ON media_playlists(userId)');
    await client.query('CREATE INDEX IF NOT EXISTS idx_media_playlist_items_playlistId ON media_playlist_items(playlistId)');
    await client.query('CREATE INDEX IF NOT EXISTS idx_video_bookmarks_fileId ON video_bookmarks(fileId)');
    await client.query('CREATE INDEX IF NOT EXISTS idx_canvas_documents_userId ON canvas_documents(userId)');
    await client.query('CREATE INDEX IF NOT EXISTS idx_kanban_boards_userId ON kanban_boards(userId)');
    await client.query('CREATE INDEX IF NOT EXISTS idx_kanban_cards_columnId ON kanban_cards(columnId)');
    await client.query('CREATE INDEX IF NOT EXISTS idx_file_annotations_fileId ON file_annotations(fileId)');
    await client.query('CREATE INDEX IF NOT EXISTS idx_ai_messages_convId ON ai_messages(conversationId)');
    await client.query('CREATE INDEX IF NOT EXISTS idx_vault_items_vaultId ON vault_items(vaultId)');
    await client.query('CREATE INDEX IF NOT EXISTS idx_automation_rules_userId ON automation_rules(userId)');

    await client.query('COMMIT');
    console.log('Database schema initialized');
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('Database initialization error:', err);
    throw err;
  } finally {
    client.release();
  }
}

export async function recalculateUsedStorage(userId: string): Promise<number> {
  const result = await prepare(
    "SELECT COALESCE(SUM(size), 0)::BIGINT as total FROM files WHERE userId = $1 AND isFolder = FALSE AND deletedAt IS NULL"
  ).get(userId) as any;
  const total = result ? result.total : 0;
  await prepare("UPDATE users SET usedStorageBytes = $1 WHERE id = $2").run(total, userId);
  return total;
}

export async function checkQuota(userId: string, additionalBytes: number): Promise<{ allowed: boolean; used: number; quota: number; remaining: number }> {
  const user = await prepare("SELECT storageQuotaBytes, usedStorageBytes FROM users WHERE id = $1").get(userId) as any;
  const used = user?.usedStorageBytes || 0;
  const quota = user?.storageQuotaBytes || 3221225472;
  const remaining = quota - used;
  return {
    allowed: remaining >= additionalBytes,
    used,
    quota,
    remaining,
  };
}

export async function logActivity(params: {
  userId: string;
  action: string;
  itemType?: string;
  itemId?: string;
  itemName?: string;
  details?: any;
  ipAddress?: string;
  userAgent?: string;
}): Promise<void> {
  try {
    await prepare(`
      INSERT INTO activity_logs (userId, action, itemType, itemId, itemName, details, ipAddress, userAgent, createdAt)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, NOW())
    `).run(
      params.userId, params.action, params.itemType || 'file',
      params.itemId || null, params.itemName || '',
      JSON.stringify(params.details || {}),
      params.ipAddress || '', params.userAgent || ''
    );
  } catch {}
}

export async function logFileDeletion(userId: string, fileId: string): Promise<void> {
  try {
    await prepare(
      'INSERT INTO file_deletions (userId, fileId) VALUES ($1, $2)'
    ).run(userId, fileId);
  } catch {}
}

export async function pruneFileDeletions(userId: string): Promise<void> {
  try {
    await prepare(
      'DELETE FROM file_deletions WHERE userId = $1 AND deletedAt < NOW() - INTERVAL \'7 days\''
    ).run(userId);
  } catch {}
}

const MAX_VERSIONS = parseInt(process.env.MAX_FILE_VERSIONS || '5', 10);
export async function pruneVersions(fileId: string): Promise<void> {
  const versions = await prepare(
    'SELECT id FROM file_versions WHERE fileId = $1 ORDER BY versionNumber DESC'
  ).all(fileId) as any[];
  if (versions.length > MAX_VERSIONS) {
    const toDelete = versions.slice(MAX_VERSIONS);
    for (const v of toDelete) {
      const ver = await prepare('SELECT * FROM file_versions WHERE id = $1').get(v.id) as any;
      if (ver && ver.storagePath) {
        const inUse = await prepare('SELECT id FROM files WHERE path = $1').get(ver.storagePath);
        if (!inUse) await removeStoredObject(ver.storagePath);
      }
      await prepare('DELETE FROM file_versions WHERE id = $1').run(v.id);
    }
  }
}

export async function isFileTypeAllowed(extension: string): Promise<boolean> {
  if (!extension) return true;
  const ext = extension.startsWith('.') ? extension.slice(1).toLowerCase() : extension.toLowerCase();
  if (!ext) return true;
  const entry = await prepare('SELECT enabled FROM file_type_config WHERE extension = $1').get(ext) as { enabled: boolean } | undefined;
  return !entry || entry.enabled;
}

export { pool };
export default { prepare };

