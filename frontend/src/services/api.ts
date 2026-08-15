import axios, { AxiosProgressEvent, AxiosRequestConfig, InternalAxiosRequestConfig } from 'axios';
import { setAccessToken, getAccessToken, clearAuth, getCsrfToken } from './tokenStore';
import {
  AuthResponse, FileItem, ShareLink, ShareAccessResponse, FileContent,
  QuotaInfo, FavoriteEntry, BreadcrumbItem, FileVersion, ActivityLogEntry,
  UploadRequest, Workspace, WorkspaceMember, WorkspaceInvite, WorkspaceItem,
  TwoFactorSetup, WebDAVInfo, SearchResponse, FileInfo, NexusDocument,
  DocumentVersion, DocumentTemplate, AdminStats, AdminUserListResponse,
  AdminFileListResponse, AdminDocumentListResponse, AdminSettings,
  AdminLogListResponse, SystemHealth, UserPublic, FileTypeConfig,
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
    refreshPromise = axios
      .post('/api/auth/refresh', {}, {
        headers: { 'X-CSRF-Token': getCsrfToken() },
        withCredentials: true,
      })
      .then((r) => { setAccessToken(r.data.token as string); return true; })
      .catch(() => { clearAuth(); return false; })
      .finally(() => { refreshPromise = null; });
  }
  return refreshPromise;
}

function handleAuthFailure(config: InternalAxiosRequestConfig): Promise<unknown> | void {
  const cfg = config as unknown as RetriableConfig;
  if (!cfg._retry && getCsrfToken()) {
    cfg._retry = true;
    return tryRefresh().then((ok) => {
      if (ok) return api(cfg);
      clearAuth();
      if (window.location.pathname !== '/login') window.location.href = '/login';
      throw new Error('Session expired');
    });
  }
  clearAuth();
  if (window.location.pathname !== '/login') window.location.href = '/login';
}

api.interceptors.response.use(
  (res) => res,
  async (err) => {
    const status = err.response?.status;
    const errorMsg = err.response?.data?.error;
    if (status === 401 || (status === 403 && errorMsg === 'Invalid or expired token')) {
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

export const authApi = {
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
  createFile: (name: string, content: string, folderId?: string) =>
    api.post<FileItem>('/files/create', { name, content, folderId }).then(r => r.data),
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
  update: (id: string, data: { content?: string; name?: string; wordCount?: number; characterCount?: number }) =>
    api.put<NexusDocument>(`/documents/${id}`, data).then(r => r.data),
  delete: (id: string) => api.delete(`/documents/${id}`).then(r => r.data),
  versions: (id: string) => api.get<DocumentVersion[]>(`/documents/${id}/versions`).then(r => r.data),
  restore: (id: string, versionId: string) =>
    api.post<NexusDocument>(`/documents/${id}/restore`, { versionId }).then(r => r.data),
  export: (id: string, format: string) =>
    api.post<{ message: string; path: string; format: string }>(`/documents/${id}/export`, { format }).then(r => r.data),
  templates: () => api.get<DocumentTemplate[]>('/documents/templates').then(r => r.data),
};

export const shareApi = {
  create: (fileId: string, password?: string, expiresInDays?: number, permission?: string, allowUpload?: boolean) =>
    api.post<ShareLink>('/share', { fileId, password, expiresInDays, permission, allowUpload }).then(r => r.data),
  list: () => api.get<ShareLink[]>('/share/my').then(r => r.data),
  delete: (id: string) => api.delete(`/share/${id}`).then(r => r.data),
  access: (token: string, password?: string) =>
    publicApi.get<ShareAccessResponse>(`/share/access/${token}`, { params: { password } }).then(r => r.data),
  accessFolder: (token: string, password?: string, folderId?: string) =>
    publicApi.get<{ permission: string; allowUpload: boolean; files: any[] }>(`/share/access/${token}/files`, { params: { password, folderId } }).then(r => r.data),
  download: (token: string, password?: string) =>
    publicApi.get(`/share/download/${token}`, { params: { password }, responseType: 'blob' }).then(r => r.data),
  downloadFile: (token: string, fileId: string, password?: string) =>
    publicApi.get(`/share/download/${token}/file/${fileId}`, { params: { password }, responseType: 'blob' }).then(r => r.data),
  upload: (token: string, file: File, password?: string) => {
    const form = new FormData();
    form.append('file', file);
    return publicApi.post(`/share/upload/${token}`, form, {
      params: { password },
      headers: { 'Content-Type': 'multipart/form-data' },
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

export default api;


