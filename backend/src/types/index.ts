export interface User {
  id: string;
  username: string;
  email: string;
  passwordHash: string;
  displayName: string;
  storageQuotaBytes: number;
  usedStorageBytes: number;
  preferredView: string;
  two_factor_secret: string | null;
  two_factor_enabled: boolean;
  backup_codes: string;
  isAdmin: boolean;
  createdAt: string;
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

export interface FileEntry {
  id: string;
  name: string;
  originalName: string;
  mimeType: string;
  size: number;
  path: string;
  folderId: string | null;
  userId: string;
  isFolder: boolean;
  deletedAt: string | null;
  createdAt: string;
  updatedAt: string;
  version: number;
  transcodeStatus?: 'pending' | 'processing' | 'ready';
  thumbnailPath?: string | null;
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

export interface FavoriteEntry {
  id: string;
  userId: string;
  itemId: string;
  createdAt: string;
  item?: FileEntry;
}

export interface FileQuery {
  folderId?: string;
  search?: string;
  type?: string;
  sortBy?: string;
  sortOrder?: 'asc' | 'desc';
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
  isFolder: boolean;
  permission: 'view' | 'download' | 'upload';
  allowUpload: boolean;
  customLogo?: string | null;
  customTitle?: string | null;
  customTheme?: string | null;
  maxDownloads?: number;
  watermarkEnabled?: boolean;
}

export interface Folder {
  id: string;
  name: string;
  parentId: string | null;
  userId: string;
  createdAt: string;
}

export interface JwtPayload {
  userId: string;
  username: string;
  isAdmin: boolean;
  /** Server-side login session id (see services/sessions.ts). */
  sid?: string;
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

export interface MediaPlaylist {
  id: string;
  userId: string;
  name: string;
  description: string;
  itemCount?: number;
  createdAt: string;
  updatedAt: string;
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

