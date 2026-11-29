import axios, { AxiosProgressEvent, AxiosRequestConfig, InternalAxiosRequestConfig } from 'axios';
import { setAccessToken, getAccessToken, setCurrentUser, clearAuth, getCsrfToken } from './tokenStore';
import {
  AuthResponse, FileItem, ShareLink, ShareAccessResponse, FileContent,
  QuotaInfo, FavoriteEntry, BreadcrumbItem, FileVersion, ActivityLogEntry,
  UploadRequest, Workspace, WorkspaceMember, WorkspaceInvite, WorkspaceItem,
  TwoFactorSetup, WebDAVInfo, SearchResponse, FileInfo, NexusDocument,
  DocumentVersion, DocumentTemplate, AdminStats, AdminUserListResponse,
  AdminFileListResponse, AdminDocumentListResponse, AdminSettings,
  AdminLogListResponse, SystemHealth, UserPublic, FileTypeConfig,
  MediaPlaylist, MediaPlaylistItem, VideoBookmark, CanvasDocument,
  KanbanBoard, KanbanColumn, KanbanCard, FileAnnotation, AnnotationReply,
  AIConversation, AIMessage, EncryptedVault, VaultItem,
  AutomationRule, AutomationLog, BackupEntry, DatabaseBackupSettings, AppPassword,
} from '../types';

const api = axios.create({
  baseURL: '/api',
  headers: { 'Content-Type': 'application/json' },
  withCredentials: true,
});

interface RetriableConfig extends AxiosRequestConfig {
  _retry?: boolean;
}

api.interceptors.request.use((config) => {
  const token = getAccessToken();
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

let refreshPromise: Promise<boolean> | null = null;

function tryRefresh(): Promise<boolean> {
  if (!refreshPromise) {
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      return Promise.resolve(true);
    }
    refreshPromise = axios
      .post('/api/auth/refresh', {}, {
        headers: { 'X-CSRF-Token': getCsrfToken() },
        withCredentials: true,
      })
      .then((r) => {
        if (r.data?.token) setAccessToken(r.data.token as string);
        if (r.data?.user) setCurrentUser(r.data.user);
        return true;
      })
      .catch((err) => {
        const status = err.response?.status;
        if (status === 401 || status === 403) {
          clearAuth();
          return false;
        }
        // Network errors or offline shouldn't clear the cached session
        return true;
      })
      .finally(() => { refreshPromise = null; });
  }
  return refreshPromise;
}

function handleAuthFailure(config: InternalAxiosRequestConfig): Promise<unknown> | void {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return;
  }
  const cfg = config as unknown as RetriableConfig;
  if (!cfg._retry) {
    cfg._retry = true;
    return tryRefresh().then((ok) => {
      if (ok) {
        const token = getAccessToken();
        if (token) {
          cfg.headers = cfg.headers || {};
          cfg.headers.Authorization = `Bearer ${token}`;
        }
        return api(cfg);
      }
      clearAuth();
      if (typeof window !== 'undefined' && window.location.pathname !== '/login') {
        window.location.href = '/login';
      }
      throw new Error('Session expired');
    });
  }
  clearAuth();
  if (typeof window !== 'undefined' && window.location.pathname !== '/login') {
    window.location.href = '/login';
  }
}

api.interceptors.response.use(
  (res) => res,
  async (err) => {
    const status = err.response?.status;
    const errorMsg = err.response?.data?.error;
    // On sign-in endpoints a 401 means "wrong credentials", not an expired session:
    // pass the server's message through instead of refreshing / redirecting.
    const isSignIn = /\/(auth\/(login|register|refresh|2fa\/[^/]+)|webauthn\/(auth-options|authenticate))$/.test(String(err.config?.url || '').split('?')[0]);
    if (isSignIn) return Promise.reject(err);
    if (status === 401 || (status === 403 && (errorMsg === 'Invalid or expired token' || !errorMsg))) {
      if (!err.config) return Promise.reject(err);
      try {
        const handled = handleAuthFailure(err.config);
        if (handled) return handled;
      } catch (e) {
        return Promise.reject(e);
      }
      return Promise.reject(err);
    }
    return Promise.reject(err);
  }
);

export interface AuthSession {
  id: string;
  current: boolean;
  createdAt: string;
  lastUsedAt: string;
  expiresAt: string;
  userAgent: string | null;
  ipAddress: string | null;
}

export const authApi = {
  listSessions: () => api.get<AuthSession[]>('/auth/sessions').then(r => r.data),
  revokeSession: (id: string) => api.delete(`/auth/sessions/${id}`).then(r => r.data),
  revokeOtherSessions: () => api.post<{ message: string; revoked: number }>('/auth/sessions/revoke-others').then(r => r.data),
  login: (username: string, password: string, totpCode?: string, backupCode?: string) =>
    api.post<AuthResponse>('/auth/login', { username, password, totpCode, backupCode }).then(r => r.data),
  register: (username: string, email: string, password: string) =>
    api.post<AuthResponse>('/auth/register', { username, email, password }).then(r => r.data),
  me: () => api.get('/auth/me').then(r => r.data),
  updateProfile: (data: { username?: string; email?: string; displayName?: string }) =>
    api.put('/auth/profile', data).then(r => r.data),
  changePassword: (currentPassword: string, newPassword: string) =>
    api.put('/auth/password', { currentPassword, newPassword }).then(r => r.data),
  setup2FA: () => api.post<TwoFactorSetup>('/auth/2fa/setup').then(r => r.data),
  verify2FA: (token: string) => api.post('/auth/2fa/verify', { token }).then(r => r.data),
  disable2FA: (password: string) => api.post('/auth/2fa/disable', { password }).then(r => r.data),
  getBackupCodes: () => api.get<{ backupCodes: string[] }>('/auth/2fa/backup-codes').then(r => r.data),
  regenerateBackupCodes: (password: string) => api.post<{ backupCodes: string[] }>('/auth/2fa/regenerate-backup-codes', { password }).then(r => r.data),
  preferredView: (view: string) => api.put('/auth/preferred-view', { view }).then(r => r.data),
  refresh: () => api.post<AuthResponse>('/auth/refresh', {}, { headers: { 'X-CSRF-Token': getCsrfToken() } }).then(r => r.data),
  logout: () => api.post('/auth/logout').then(r => r.data),
};

export const filesApi = {
  getAllowedTypes: () => api.get<FileTypeConfig[]>('/files/allowed-types').then(r => r.data),
  list: (params?: { folderId?: string; search?: string; type?: string; sortBy?: string; sortOrder?: string }) =>
    api.get<FileItem[]>('/files', { params }).then(r => r.data),
  upload: (file: File, folderId?: string, onProgress?: (pct: number) => void) => {
    const form = new FormData();
    form.append('file', file);
    if (folderId) form.append('folderId', folderId);
    return api.post<FileItem>('/files/upload', form, {
      headers: { 'Content-Type': 'multipart/form-data' },
      onUploadProgress: (e: AxiosProgressEvent) => {
        if (e.total && onProgress) onProgress(Math.round((e.loaded * 100) / e.total));
      },
    }).then(r => r.data);
  },
  createFolder: (name: string, parentId?: string) =>
    api.post<FileItem>('/files/folder', { name, parentId }).then(r => r.data),
  createFile: (name: string, content: string, parentId?: string | null) =>
    api.post<FileItem>('/files', { name, content, parentId: parentId ?? null, folderId: parentId ?? null }).then(r => r.data),
  rename: (id: string, name: string) =>
    api.put<FileItem>(`/files/${id}/rename`, { name }).then(r => r.data),
  delete: (id: string) =>
    api.delete(`/files/${id}`).then(r => r.data),
  move: (id: string, folderId: string | null) =>
    api.put<FileItem>(`/files/${id}/move`, { folderId }).then(r => r.data),
  download: (id: string) =>
    api.get(`/files/${id}/download`, { responseType: 'blob' }).then(r => r.data),
  downloadZip: (id: string) =>
    api.get(`/files/${id}/download-zip`, { responseType: 'blob' }).then(r => r.data),
  preview: (id: string) =>
    api.get(`/files/${id}/preview`).then(r => r.data),
  details: (id: string) =>
    api.get(`/files/${id}/details`).then(r => r.data),
  allFolders: () =>
    api.get('/files/all-folders').then(r => r.data),
  getContent: (id: string) =>
    api.get<FileContent>(`/files/${id}/content`).then(r => r.data),
  getFileInfo: (id: string) =>
    api.get<FileInfo>(`/files/${id}/info`).then(r => r.data),
  saveContent: (id: string, content: string) =>
    api.put(`/files/${id}/content`, { content }).then(r => r.data),
  extract: (id: string, destFolderId?: string) =>
    api.post(`/files/${id}/extract`, { destFolderId }).then(r => r.data),
  batchZip: (ids: string[], zipName?: string) =>
    api.post('/files/batch/zip', { ids, zipName }, { responseType: 'blob' }).then(r => r.data),
  batchSaveZip: (ids: string[], zipName: string, folderId?: string) =>
    api.post('/files/batch/save-zip', { ids, zipName, folderId }).then(r => r.data),
  batchDelete: (ids: string[]) =>
    api.post('/files/batch/delete', { ids }).then(r => r.data),
  batchMove: (ids: string[], folderId: string | null) =>
    api.post('/files/batch/move', { ids, folderId }).then(r => r.data),
  batchCopy: (ids: string[], folderId: string | null) =>
    api.post('/files/batch/copy', { ids, folderId }).then(r => r.data),
  trash: (params?: { sortBy?: string; sortOrder?: string }) =>
    api.get<FileItem[]>('/files/trash', { params }).then(r => r.data),
  restore: (id: string) =>
    api.post(`/files/${id}/restore`).then(r => r.data),
  batchRestore: () =>
    api.post<{ message: string }>('/files/trash/restore-all').then(r => r.data),
  deletePermanent: (id: string) =>
    api.delete(`/files/${id}/permanent`).then(r => r.data),
  purgeTrash: () =>
    api.post('/files/trash/purge').then(r => r.data),
  purgeOldTrash: () =>
    api.post('/files/trash/purge-old').then(r => r.data),
  search: (q: string, type?: string) =>
    api.get<FileItem[]>('/files/search', { params: { q, type } }).then(r => r.data),
  breadcrumb: (folderId?: string) =>
    api.get<BreadcrumbItem[]>('/files/breadcrumb', { params: { folderId } }).then(r => r.data),
  favorites: () =>
    api.get<FavoriteEntry[]>('/files/favorites').then(r => r.data),
  toggleFavorite: (id: string) =>
    api.post<{ favorited: boolean }>(`/files/${id}/favorite`).then(r => r.data),
  getQuota: () =>
    api.get<QuotaInfo>('/files/quota').then(r => r.data),
  uploadFolder: (folderId: string, formData: FormData, onProgress?: (pct: number) => void) =>
    api.post(`/files/upload-folder?folderId=${folderId}`, formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
      onUploadProgress: (e: AxiosProgressEvent) => {
        if (e.total && onProgress) onProgress(Math.round((e.loaded * 100) / e.total));
      },
    }).then(r => r.data),
};

export const versionsApi = {
  list: (fileId: string) => api.get<FileVersion[]>(`/versions/${fileId}`).then(r => r.data),
  replace: (fileId: string, file: File, onProgress?: (pct: number) => void) => {
    const form = new FormData();
    form.append('file', file);
    return api.post(`/versions/replace/${fileId}`, form, {
      headers: { 'Content-Type': 'multipart/form-data' },
      onUploadProgress: (e: AxiosProgressEvent) => {
        if (e.total && onProgress) onProgress(Math.round((e.loaded * 100) / e.total));
      },
    }).then(r => r.data);
  },
  restore: (fileId: string, versionId: string) =>
    api.post(`/versions/${fileId}/restore/${versionId}`).then(r => r.data),
};

export const activitiesApi = {
  list: (params?: { action?: string; startDate?: string; endDate?: string; page?: number; limit?: number }) =>
    api.get<{ logs: ActivityLogEntry[]; total: number }>('/activities', { params }).then(r => r.data),
  exportCSV: () => api.get('/activities/export', { responseType: 'blob' }).then(r => r.data),
};

export const uploadRequestsApi = {
  create: (data: { folderId: string; expiresInHours?: number; maxSizeBytes?: number; allowedTypes?: string[] }) =>
    api.post<UploadRequest>('/upload-requests', data).then(r => r.data),
  list: () =>
    api.get<UploadRequest[]>('/upload-requests').then(r => r.data),
  delete: (id: string) => api.delete(`/upload-requests/${id}`).then(r => r.data),
  access: (token: string) =>
    api.get(`/upload-requests/access/${token}`).then(r => r.data),
  upload: (token: string, file: File) => {
    const form = new FormData();
    form.append('file', file);
    return api.post(`/upload-requests/upload/${token}`, form, {
      headers: { 'Content-Type': 'multipart/form-data' },
    }).then(r => r.data);
  },
};

export const workspacesApi = {
  list: () => api.get<Workspace[]>('/workspaces').then(r => r.data),
  create: (data: { name: string; description?: string }) =>
    api.post<Workspace>('/workspaces', data).then(r => r.data),
  get: (id: string) => api.get<Workspace>(`/workspaces/${id}`).then(r => r.data),
  update: (id: string, data: { name?: string; description?: string }) =>
    api.put<Workspace>(`/workspaces/${id}`, data).then(r => r.data),
  delete: (id: string) => api.delete(`/workspaces/${id}`).then(r => r.data),
  invite: (id: string, email: string, role?: string) =>
    api.post<{ message: string; token: string; email: string }>(`/workspaces/${id}/invite`, { email, role }).then(r => r.data),
  acceptInvite: (token: string) =>
    api.post(`/workspaces/invite/${token}/accept`).then(r => r.data),
  invites: (id: string) => api.get<WorkspaceInvite[]>(`/workspaces/${id}/invites`).then(r => r.data),
  listItems: (id: string) => api.get<WorkspaceItem[]>(`/workspaces/${id}/items`).then(r => r.data),
  addItem: (id: string, itemId: string, itemType?: string) =>
    api.post(`/workspaces/${id}/items`, { itemId, itemType }).then(r => r.data),
  removeItem: (id: string, itemId: string) =>
    api.delete(`/workspaces/${id}/items/${itemId}`).then(r => r.data),
  removeMember: (id: string, memberId: string) =>
    api.delete(`/workspaces/${id}/members/${memberId}`).then(r => r.data),
  updateMemberRole: (id: string, memberId: string, role: string) =>
    api.put(`/workspaces/${id}/members/${memberId}/role`, { role }).then(r => r.data),
  leave: (id: string) => api.post(`/workspaces/${id}/leave`).then(r => r.data),
};

const plainApi = axios.create({ baseURL: '', withCredentials: true });
plainApi.interceptors.request.use((config) => {
  const token = getAccessToken();
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});
export const webdavApi = {
  info: () => plainApi.get<WebDAVInfo>('/webdav/info').then(r => r.data),
};

export const appPasswordsApi = {
  list: () => api.get<AppPassword[]>('/auth/app-passwords').then(r => r.data),
  create: (data: { label: string; token: string }) => api.post<AppPassword>('/auth/app-passwords', data).then(r => r.data),
  revoke: (id: string) => api.delete<{ message: string }>(`/auth/app-passwords/${id}`).then(r => r.data),
};

export const searchApi = {
  search: (q: string, type?: string, page?: number, limit?: number) =>
    api.get<SearchResponse>('/search', { params: { q, type, page, limit } }).then(r => r.data),
  reindex: () => api.post('/search/reindex').then(r => r.data),
};

const publicApi = axios.create({
  baseURL: '/api',
  headers: { 'Content-Type': 'application/json' },
});
publicApi.interceptors.response.use((res) => res, (err) => Promise.reject(err));

export const documentsApi = {
  list: () => api.get<NexusDocument[]>('/documents').then(r => r.data),
  create: (data: { name?: string; content?: string; templateId?: string; folderId?: string }) =>
    api.post<NexusDocument>('/documents', data).then(r => r.data),
  get: (id: string) => api.get<NexusDocument>(`/documents/${id}`).then(r => r.data),
  update: (id: string, data: { content?: string; name?: string; wordCount?: number; characterCount?: number; updateVector?: string }) =>
    api.put<NexusDocument>(`/documents/${id}`, data).then(r => r.data),
  delete: (id: string) => api.delete(`/documents/${id}`).then(r => r.data),
  versions: (id: string) => api.get<DocumentVersion[]>(`/documents/${id}/versions`).then(r => r.data),
  restore: (id: string, versionId: string) =>
    api.post<NexusDocument>(`/documents/${id}/restore`, { versionId }).then(r => r.data),
  export: (id: string, format: string) =>
    api.post<{ message: string; path: string; format: string }>(`/documents/${id}/export`, { format }).then(r => r.data),
  templates: () => api.get<DocumentTemplate[]>('/documents/templates').then(r => r.data),
};

/** Share passwords go in a header (URI-encoded so non-Latin passwords work), never in the URL. */
function sharePasswordHeader(password?: string): Record<string, string> {
  return password ? { 'X-Share-Password': encodeURIComponent(password) } : {};
}

export const shareApi = {
  create: (fileId: string, password?: string, expiresInDays?: number | null, permission?: string, allowUpload?: boolean, customLogo?: string, customTitle?: string, customTheme?: string, maxDownloads?: number, watermarkEnabled?: boolean, neverExpire?: boolean, expiresAt?: string | null) =>
    api.post<ShareLink>('/shares', { fileId, password, expiresInDays, permission, allowUpload, customLogo, customTitle, customTheme, maxDownloads, watermarkEnabled, neverExpire, expiresAt }).then(r => r.data),
  update: (id: string, data: Partial<ShareLink> & { password?: string; expiresInDays?: number | null; neverExpire?: boolean; expiresAt?: string | null }) =>
    api.put<ShareLink>(`/shares/${id}`, data).then(r => r.data),
  list: () => api.get<ShareLink[]>('/shares/my').then(r => r.data),
  delete: (id: string) => api.delete(`/shares/${id}`).then(r => r.data),
  access: (token: string, password?: string) =>
    publicApi.get<ShareAccessResponse>(`/shares/access/${token}`, { headers: sharePasswordHeader(password) }).then(r => r.data),
  accessFolder: (token: string, password?: string, folderId?: string) =>
    publicApi.get<{ permission: string; allowUpload: boolean; files: any[] }>(`/shares/access/${token}/files`, { params: { folderId }, headers: sharePasswordHeader(password) }).then(r => r.data),
  download: (token: string, password?: string) =>
    publicApi.get(`/shares/download/${token}`, { headers: sharePasswordHeader(password), responseType: 'blob' }).then(r => r.data),
  downloadFile: (token: string, fileId: string, password?: string) =>
    publicApi.get(`/shares/download/${token}/file/${fileId}`, { headers: sharePasswordHeader(password), responseType: 'blob' }).then(r => r.data),
  upload: (token: string, file: File, password?: string) => {
    const form = new FormData();
    form.append('file', file);
    return publicApi.post(`/shares/upload/${token}`, form, {
      headers: { 'Content-Type': 'multipart/form-data', ...sharePasswordHeader(password) },
    }).then(r => r.data);
  },
};

const NEXUSURL_API_URL = import.meta.env.VITE_NEXUSURL_API_URL || 'https://s2u.me/api/public/create';

export interface NexusUrlShortenResponse {
  success: boolean;
  data?: {
    short_url: string;
    short_code: string;
    long_url: string;
    qr_code_url?: string;
    created_at?: string;
  };
  error?: {
    code: string;
    message: string;
  };
}

export const nexusUrlApi = {
  shorten: async (longUrl: string): Promise<NexusUrlShortenResponse> => {
    const res = await axios.post<NexusUrlShortenResponse>(NEXUSURL_API_URL, { longUrl });
    return res.data;
  },
};

export const adminApi = {
  stats: () => api.get<AdminStats>('/admin/stats').then(r => r.data),
  users: (params?: { page?: number; limit?: number; search?: string; isAdmin?: boolean; sortBy?: string; sortOrder?: string }) =>
    api.get<AdminUserListResponse>('/admin/users', { params }).then(r => r.data),
  createUser: (data: { username: string; email: string; password: string; displayName?: string; storageQuotaBytes?: number; isAdmin?: boolean }) =>
    api.post<UserPublic>('/admin/users', data).then(r => r.data),
  updateUser: (id: string, data: { username?: string; email?: string; password?: string; displayName?: string; storageQuotaBytes?: number; isAdmin?: boolean }) =>
    api.put<UserPublic>(`/admin/users/${id}`, data).then(r => r.data),
  deleteUser: (id: string) => api.delete(`/admin/users/${id}`).then(r => r.data),
  files: (params?: { page?: number; limit?: number; search?: string; type?: string; userId?: string; sortBy?: string; sortOrder?: string }) =>
    api.get<AdminFileListResponse>('/admin/files', { params }).then(r => r.data),
  deleteFile: (id: string) => api.delete(`/admin/files/${id}`).then(r => r.data),
  transferFile: (id: string, userId: string) =>
    api.put<FileItem>(`/admin/files/${id}/transfer`, { userId }).then(r => r.data),
  documents: (params?: { page?: number; limit?: number; search?: string; sortBy?: string; sortOrder?: string }) =>
    api.get<AdminDocumentListResponse>('/admin/documents', { params }).then(r => r.data),
  deleteDocument: (id: string) => api.delete(`/admin/documents/${id}`).then(r => r.data),
  settings: () => api.get<AdminSettings>('/admin/settings').then(r => r.data),
  updateSettings: (settings: Record<string, string>) =>
    api.put<{ message: string; settings: Record<string, string> }>('/admin/settings', { settings }).then(r => r.data),
  logs: (params?: { page?: number; limit?: number; action?: string; userId?: string; startDate?: string; endDate?: string; search?: string }) =>
    api.get<AdminLogListResponse>('/admin/logs', { params }).then(r => r.data),
  health: () => api.get<SystemHealth>('/admin/health').then(r => r.data),
  seedAdmin: () => api.post<{ message: string; created: boolean }>('/admin/seed-admin').then(r => r.data),
  // File Type Management
  fileTypes: () => api.get<FileTypeConfig[]>('/admin/file-types').then(r => r.data),
  updateFileType: (id: string, data: { enabled?: boolean }) =>
    api.put<FileTypeConfig>(`/admin/file-types/${id}`, data).then(r => r.data),
  createFileType: (data: { extension: string; mimeType?: string; name?: string; category?: string }) =>
    api.post<FileTypeConfig>('/admin/file-types', data).then(r => r.data),
  deleteFileType: (id: string) => api.delete(`/admin/file-types/${id}`).then(r => r.data),
  bulkUpdateFileTypes: (data: { category?: string; ids?: string[]; enabled?: boolean; preset?: string }) =>
    api.post<FileTypeConfig[]>('/admin/file-types/bulk', data).then(r => r.data),
};

export const mediaApi = {
  getPlaylists: () => api.get<MediaPlaylist[]>('/media/playlists').then(r => r.data),
  createPlaylist: (name: string, description?: string) =>
    api.post<MediaPlaylist>('/media/playlists', { name, description }).then(r => r.data),
  getPlaylist: (id: string) => api.get<MediaPlaylist>(`/media/playlists/${id}`).then(r => r.data),
  updatePlaylist: (id: string, data: { name?: string; description?: string }) =>
    api.put<MediaPlaylist>(`/media/playlists/${id}`, data).then(r => r.data),
  deletePlaylist: (id: string) => api.delete(`/media/playlists/${id}`).then(r => r.data),
  addItem: (playlistId: string, fileId: string) =>
    api.post<MediaPlaylistItem>(`/media/playlists/${playlistId}/items`, { fileId }).then(r => r.data),
  removeItem: (playlistId: string, itemId: string) =>
    api.delete(`/media/playlists/${playlistId}/items/${itemId}`).then(r => r.data),
  getBookmarks: (fileId: string) => api.get<VideoBookmark[]>(`/media/bookmarks/${fileId}`).then(r => r.data),
  createBookmark: (fileId: string, data: { timestamp: number; label?: string }) =>
    api.post<VideoBookmark>(`/media/bookmarks/${fileId}`, data).then(r => r.data),
  deleteBookmark: (id: string) => api.delete(`/media/bookmarks/${id}`).then(r => r.data),
  getLibrary: (type: 'audio' | 'video' | 'image' = 'audio') =>
    api.get<FileItem[]>('/media/library', { params: { type } }).then(r => r.data),
};

export const canvasApi = {
  list: () => api.get<CanvasDocument[]>('/canvas').then(r => r.data),
  create: (data: { name: string; elements?: any[]; appState?: any; fileId?: string }) =>
    api.post<CanvasDocument>('/canvas', data).then(r => r.data),
  get: (id: string) => api.get<CanvasDocument>(`/canvas/${id}`).then(r => r.data),
  update: (id: string, data: { name?: string; elements?: any[]; appState?: any }) =>
    api.put<CanvasDocument>(`/canvas/${id}`, data).then(r => r.data),
  delete: (id: string) => api.delete(`/canvas/${id}`).then(r => r.data),
};

export const teamsApi = {
  getBoards: (workspaceId?: string) =>
    api.get<KanbanBoard[]>('/teams/boards', { params: { workspaceId } }).then(r => r.data),
  createBoard: (data: { title: string; description?: string; workspaceId?: string }) =>
    api.post<KanbanBoard>('/teams/boards', data).then(r => r.data),
  getBoard: (id: string) => api.get<KanbanBoard>(`/teams/boards/${id}`).then(r => r.data),
  updateBoard: (id: string, data: { title?: string; description?: string }) =>
    api.put<KanbanBoard>(`/teams/boards/${id}`, data).then(r => r.data),
  deleteBoard: (id: string) => api.delete(`/teams/boards/${id}`).then(r => r.data),
  createColumn: (boardId: string, data: { title: string; color?: string }) =>
    api.post<KanbanColumn>(`/teams/boards/${boardId}/columns`, data).then(r => r.data),
  deleteColumn: (id: string) => api.delete(`/teams/columns/${id}`).then(r => r.data),
  createCard: (boardId: string, data: Partial<KanbanCard>) =>
    api.post<KanbanCard>(`/teams/boards/${boardId}/cards`, data).then(r => r.data),
  updateCard: (id: string, data: Partial<KanbanCard>) =>
    api.put<KanbanCard>(`/teams/cards/${id}`, data).then(r => r.data),
  deleteCard: (id: string) => api.delete(`/teams/cards/${id}`).then(r => r.data),
};

export const annotationsApi = {
  getByFile: (fileId: string) => api.get<FileAnnotation[]>(`/annotations/file/${fileId}`).then(r => r.data),
  create: (fileId: string, data: { targetType?: string; position?: any; content: string }) =>
    api.post<FileAnnotation>(`/annotations/file/${fileId}`, data).then(r => r.data),
  update: (id: string, data: { content?: string; resolved?: boolean }) =>
    api.put<FileAnnotation>(`/annotations/${id}`, data).then(r => r.data),
  delete: (id: string) => api.delete(`/annotations/${id}`).then(r => r.data),
  addReply: (id: string, content: string) =>
    api.post<AnnotationReply>(`/annotations/${id}/replies`, { content }).then(r => r.data),
};

export const aiApi = {
  getConversations: () => api.get<AIConversation[]>('/ai/conversations').then(r => r.data),
  createConversation: (data: { title?: string; scope?: string; contextFileId?: string }) =>
    api.post<AIConversation>('/ai/conversations', data).then(r => r.data),
  getConversation: (id: string) => api.get<AIConversation>(`/ai/conversations/${id}`).then(r => r.data),
  deleteConversation: (id: string) => api.delete(`/ai/conversations/${id}`).then(r => r.data),
  chat: (data: { conversationId?: string; message: string; contextFileId?: string; scope?: string }) =>
    api.post<{ conversationId: string; message: AIMessage; sources: any[] }>('/ai/chat', data).then(r => r.data),
  copilot: (data: { action: string; text: string; targetLang?: string; tone?: string }) =>
    api.post<{ result: string; action: string }>('/ai/copilot', data).then(r => r.data),
};

export const vaultApi = {
  list: () => api.get<EncryptedVault[]>('/vault').then(r => r.data),
  create: (data: { name: string; salt: string; verifier: string }) =>
    api.post<EncryptedVault>('/vault', data).then(r => r.data),
  unlock: (id: string, verifier: string) =>
    api.post<{ success: boolean; vaultId: string; name: string; salt: string }>(`/vault/${id}/unlock`, { verifier }).then(r => r.data),
  getItems: (vaultId: string) => api.get<VaultItem[]>(`/vault/${vaultId}/items`).then(r => r.data),
  addItem: (vaultId: string, data: { encryptedName: string; encryptedData: string; iv: string; mimeType?: string; size?: number }) =>
    api.post<VaultItem>(`/vault/${vaultId}/items`, data).then(r => r.data),
  deleteItem: (vaultId: string, itemId: string) =>
    api.delete(`/vault/${vaultId}/items/${itemId}`).then(r => r.data),
  deleteVault: (id: string) => api.delete(`/vault/${id}`).then(r => r.data),
};

export const automationsApi = {
  getRules: () => api.get<AutomationRule[]>('/automations/rules').then(r => r.data),
  createRule: (data: Partial<AutomationRule>) =>
    api.post<AutomationRule>('/automations/rules', data).then(r => r.data),
  updateRule: (id: string, data: Partial<AutomationRule>) =>
    api.put<AutomationRule>(`/automations/rules/${id}`, data).then(r => r.data),
  deleteRule: (id: string) => api.delete(`/automations/rules/${id}`).then(r => r.data),
  testRule: (id: string) => api.post<{ success: boolean; log: AutomationLog }>(`/automations/rules/${id}/test`).then(r => r.data),
  getLogs: (ruleId?: string) => api.get<AutomationLog[]>('/automations/logs', { params: { ruleId } }).then(r => r.data),
};

export const backupApi = {
  listExports: () => api.get<BackupEntry[]>('/backup/exports').then(r => r.data),
  startExport: () => api.post<BackupEntry>('/backup/exports').then(r => r.data),
  deleteExport: (id: string) => api.delete(`/backup/exports/${id}`).then(r => r.data),
  listDatabase: () => api.get<{ settings: DatabaseBackupSettings; backups: BackupEntry[] }>('/backup/database').then(r => r.data),
  startDatabase: () => api.post<BackupEntry>('/backup/database').then(r => r.data),
  deleteDatabase: (id: string) => api.delete(`/backup/database/${id}`).then(r => r.data),
  download: (path: string) => api.get(path, { responseType: 'blob' }).then(r => r.data as Blob),
};

export default api;



