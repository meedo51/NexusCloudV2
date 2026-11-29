export interface User {
  id: string;
  username: string;
  email: string;
  displayName: string;
  storageQuotaBytes: number;
  usedStorageBytes: number;
  preferredView?: string;
  two_factor_enabled?: boolean;
  isAdmin: boolean;
  createdAt: string;
}

export interface AdminStats {
  totalUsers: number;
  totalFiles: number;
  totalFolders: number;
  totalStorage: number;
  totalDocuments: number;
  activeUsers24h: number;
  recentRegistrations: number;
  storageByType: { mimeType: string; count: number; totalSize: number }[];
  storageGrowth: { date: string; total: number }[];
  topUsers: { id: string; username: string; email: string; storageQuotaBytes: number; usedStorageBytes: number; fileCount: number }[];
}

export interface AdminUserListResponse {
  users: UserPublic[];
  total: number;
  page: number;
}

export interface UserPublic {
  id: string;
  username: string;
  email: string;
  displayName: string;
  storageQuotaBytes: number;
  usedStorageBytes: number;
  preferredView: string;
  two_factor_enabled: boolean;
  isAdmin: boolean;
  createdAt: string;
}

export interface AdminFileListResponse {
  files: FileItem[];
  total: number;
  page: number;
}

export interface AdminDocumentListResponse {
  documents: any[];
  total: number;
  page: number;
}

export interface AdminSettings {
  CORS_ORIGIN: string;
  MAX_FILE_SIZE: string;
  ENABLE_2FA: string;
  ENABLE_WEBDAV: string;
  ENABLE_FULLTEXT_SEARCH: string;
  MAX_FILE_VERSIONS: string;
  nodeVersion: string;
  platform: string;
  uptime: number;
}

export interface AdminLogListResponse {
  logs: ActivityLogEntry[];
  total: number;
  page: number;
}

export interface SystemHealth {
  database: { connected: boolean; latencyMs: number };
  disk: { total: number; free: number; usedPercent: number };
  memory: { rss: number; heapTotal: number; heapUsed: number; external: number };
  cpu: { loadAvg: number[] };
  uptime: number;
}

export interface FileItem {
  id: string;
  name: string;
  originalName: string;
  mimeType: string;
  size: number;
  path: string;
  folderId: string | null;
  parentId?: string | null;
  userId: string;
  isFolder: boolean;
  deletedAt: string | null;
  createdAt: string;
  updatedAt: string;
  version: number;
  parentPath?: { id: string; name: string }[];
  itemCount?: number;
  transcodeStatus?: 'pending' | 'processing' | 'ready';
  thumbnailPath?: string | null;
}

export interface FileContent {
  content: string;
  mimeType: string;
  name: string;
}

export interface FavoriteEntry {
  id: string;
  userId: string;
  itemId: string;
  createdAt: string;
  item: FileItem | null;
}

export interface BreadcrumbItem {
  id: string;
  name: string;
}

export interface ShareLink {
  id: string;
  fileId: string;
  token: string;
  passwordHash: string | null;
  expiresAt: string | null;
  expires_at?: Date | string | null;
  createdAt: string;
  downloads: number;
  fileName?: string;
  originalName?: string;
  mimeType?: string;
  size?: number;
  isFolder: boolean;
  permission: 'view' | 'download' | 'upload';
  allowUpload: boolean;
  customLogo?: string | null;
  customTitle?: string | null;
  customTheme?: string | null;
  maxDownloads?: number;
  watermarkEnabled?: boolean;
}

export interface SharedFolderFile {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  isFolder: boolean;
  folderId: string | null;
}

export interface ShareAccessResponse {
  protected?: boolean;
  file?: { id: string; name: string; mimeType: string; size: number; };
  downloadUrl?: string;
  expiresAt?: string;
  isFolder?: boolean;
  folder?: { id: string; name: string; };
  permission?: 'view' | 'download' | 'upload';
  allowUpload?: boolean;
  files?: SharedFolderFile[];
  customLogo?: string | null;
  customTitle?: string | null;
  customTheme?: string | null;
  watermarkEnabled?: boolean;
  maxDownloads?: number;
  downloads?: number;
}

export interface PushConfig {
  enabled: boolean;
  vapidPublicKey: string;
}

export interface NotificationPreferences {
  enabled: boolean;
  shareActivity: boolean;
  shareExpiration: boolean;
  uploadComplete: boolean;
  weeklySummary: boolean;
}

export interface MediaPlaylist {
  id: string;
  userId: string;
  name: string;
  description: string;
  itemCount?: number;
  items?: MediaPlaylistItem[];
  createdAt: string;
  updatedAt: string;
}

export interface MediaPlaylistItem {
  itemId: string;
  position: number;
  addedAt: string;
  fileId: string;
  name: string;
  originalName: string;
  size: number;
  mimeType: string;
  path: string;
}

export interface VideoBookmark {
  id: string;
  fileId: string;
  userId: string;
  timestamp: number;
  label?: string;
  createdAt: string;
}

export interface CanvasDocument {
  id: string;
  fileId?: string | null;
  name: string;
  userId: string;
  elements: any[];
  appState: any;
  version: number;
  createdAt: string;
  updatedAt: string;
}

export interface KanbanBoard {
  id: string;
  workspaceId?: string | null;
  userId: string;
  title: string;
  description?: string;
  columns?: KanbanColumn[];
  cards?: KanbanCard[];
  createdAt: string;
  updatedAt: string;
}

export interface KanbanColumn {
  id: string;
  boardId: string;
  title: string;
  position: number;
  color: string;
  createdAt: string;
}

export interface KanbanCard {
  id: string;
  columnId: string;
  boardId: string;
  title: string;
  description?: string;
  position: number;
  priority: 'low' | 'medium' | 'high' | 'urgent';
  dueDate?: string | null;
  tags?: string[];
  checklists?: { id: string; text: string; done: boolean }[];
  fileIds?: string[];
  assignedTo?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface FileAnnotation {
  id: string;
  fileId: string;
  userId: string;
  targetType: 'image' | 'video' | 'code' | 'pdf' | 'general';
  position: any;
  content: string;
  resolved: boolean;
  displayName?: string;
  username?: string;
  replies?: AnnotationReply[];
  createdAt: string;
  updatedAt: string;
}

export interface AnnotationReply {
  id: string;
  annotationId: string;
  userId: string;
  content: string;
  displayName?: string;
  username?: string;
  createdAt: string;
}

export interface AIConversation {
  id: string;
  userId: string;
  title: string;
  scope: 'drive' | 'file';
  contextFileId?: string | null;
  messages?: AIMessage[];
  createdAt: string;
  updatedAt: string;
}

export interface AIMessage {
  id: string;
  conversationId: string;
  role: 'user' | 'assistant';
  content: string;
  sources?: { fileId: string; fileName: string; snippet: string }[];
  createdAt: string;
}

export interface EncryptedVault {
  id: string;
  userId: string;
  name: string;
  salt: string;
  verifier?: string;
  itemCount?: number;
  createdAt: string;
  updatedAt: string;
}

export interface VaultItem {
  id: string;
  vaultId: string;
  userId: string;
  encryptedName: string;
  encryptedData: string;
  iv: string;
  mimeType: string;
  size: number;
  createdAt: string;
  updatedAt: string;
}

export interface AutomationRule {
  id: string;
  userId: string;
  name: string;
  description: string;
  triggerType: string;
  triggerConfig: any;
  conditions: any[];
  actions: any[];
  enabled: boolean;
  lastRunAt?: string | null;
  runCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface AutomationLog {
  id: string;
  ruleId: string;
  userId: string;
  ruleName?: string;
  triggerType?: string;
  status: string;
  details: any;
  executedAt: string;
}

export interface BackupEntry {
  id: string;
  filename: string;
  size: number;
  type: string;
  status: 'running' | 'completed' | 'failed' | string;
  scope: 'database' | 'user_export' | 'legacy' | string;
  fileId: string | null;
  error: string | null;
  createdAt: string;
  completedAt: string | null;
  downloadable: boolean;
}

export interface DatabaseBackupSettings {
  intervalHours: number;
  retention: number;
  running: boolean;
  storage: 'local' | 's3' | string;
}

/** @deprecated use BackupEntry */
export type SystemBackup = BackupEntry;

export interface AuthResponse {
  token: string;
  user: User;
  require2FA?: boolean;
  tempToken?: string;
}

export interface FolderTreeItem {
  id: string;
  name: string;
  parentId: string | null;
  children: FolderTreeItem[];
}

export interface QuotaInfo {
  used: number;
  quota: number;
  remaining: number;
  percent: number;
}

export interface FileVersion {
  id: string;
  fileId: string;
  versionNumber: number;
  size: number;
  storagePath: string;
  createdBy: string;
  createdAt: string;
}

export interface ActivityLogEntry {
  id: string;
  userId: string;
  action: string;
  itemType: string;
  itemId: string | null;
  itemName: string;
  details: string;
  ipAddress: string;
  userAgent: string;
  createdAt: string;
}

export interface UploadRequest {
  id: string;
  createdBy: string;
  folderId: string;
  token: string;
  expiresAt: string;
  maxSizeBytes: number;
  allowedTypes: string;
  createdAt: string;
}

// Tier 3 types
export interface Workspace {
  id: string;
  name: string;
  description: string;
  ownerId: string;
  storageQuotaBytes: number;
  usedStorageBytes: number;
  createdAt: string;
  updatedAt: string;
  memberCount?: number;
  role?: string;
  members?: WorkspaceMember[];
}

export interface WorkspaceMember {
  workspaceId: string;
  userId: string;
  role: 'admin' | 'member' | 'viewer';
  invitedBy: string | null;
  joinedAt: string;
  username?: string;
  email?: string;
}

export interface WorkspaceInvite {
  id: string;
  workspaceId: string;
  email: string;
  token: string;
  role: string;
  invitedBy: string;
  expiresAt: string;
  accepted: boolean;
  createdAt: string;
}

export interface WorkspaceItem {
  id: string;
  workspaceId: string;
  itemId: string;
  itemType: string;
  addedBy: string;
  addedAt: string;
  name?: string;
  originalName?: string;
  mimeType?: string;
  size?: number;
  isFolder?: boolean;
  folderId?: string | null;
}

export interface TwoFactorSetup {
  secret: string;
  qrCode: string;
  backupCodes: string[];
}

export interface WebDAVInfo {
  url: string;
  username: string;
  instructions: {
    windows: string;
    mac: string;
    linux: string;
  };
}

export interface SearchResult {
  id: string;
  file_id?: string;
  fileId?: string;
  name: string;
  originalName: string;
  mimeType: string;
  size: number;
  folderId: string | null;
  isFolder: boolean;
  snippet?: string | null;
  rank?: number;
  createdAt?: string;
  updatedAt?: string;
  parentPath?: { id: string; name: string }[];
  source?: 'local' | 'remote';
}

export interface SearchResponse {
  results: SearchResult[];
  total: number;
}

export interface NexusDocument {
  id: string;
  name: string;
  content: string;
  updateVector?: string | Uint8Array | null;
  ownerId: string;
  folderId: string | null;
  templateId: string | null;
  wordCount: number;
  characterCount: number;
  version: number;
  isLocked: boolean;
  lockedBy: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface DocumentVersion {
  id: string;
  documentId: string;
  content: string;
  updateVector?: string | Uint8Array | null;
  versionNumber: number;
  wordCount: number;
  savedBy: string;
  changeSummary: string;
  createdAt: string;
}

export interface DocumentComment {
  id: string;
  documentId: string;
  userId: string;
  content: string;
  selectionStart: number | null;
  selectionEnd: number | null;
  resolved: boolean;
  createdAt: string;
}

export interface DocumentTemplate {
  id: string;
  name: string;
  category: string;
  content: string;
}

export interface FileInfo {
  id: string;
  name: string;
  originalName: string;
  mimeType: string;
  size: number;
  lineCount: number;
  encoding: string;
  createdAt: string;
  updatedAt: string;
}

export interface FileTypeConfig {
  id: string;
  extension: string;
  mimeType: string;
  name: string;
  category: string;
  enabled: boolean;
  isCustom: boolean;
  icon: string;
  createdAt: string;
}

export interface AppPassword {
  id: string;
  label: string;
  lastUsedAt: string | null;
  createdAt: string;
}


