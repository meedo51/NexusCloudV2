/**
 * Google Drive REST v3 Client
 * Comprehensive file system CRUD, permissions, storage quota, and hierarchy operations.
 */

import { getStoredGoogleToken, requestGoogleAccessToken } from './googleAuth';

export interface GoogleDriveItem {
  id: string;
  name: string;
  mimeType: string;
  size?: string;
  modifiedTime?: string;
  createdTime?: string;
  starred?: boolean;
  trashed?: boolean;
  iconLink?: string;
  thumbnailLink?: string;
  webViewLink?: string;
  webContentLink?: string;
  parents?: string[];
  capabilities?: {
    canEdit?: boolean;
    canShare?: boolean;
    canDelete?: boolean;
  };
  shared?: boolean;
  owners?: { displayName: string; emailAddress: string; photoLink?: string }[];
}

export interface GoogleDriveQuota {
  user: {
    displayName: string;
    emailAddress: string;
    photoLink?: string;
  };
  storageQuota: {
    limit?: string;
    usage?: string;
    usageInDrive?: string;
    usageInDriveTrash?: string;
  };
}

export interface GoogleDrivePermission {
  id: string;
  type: 'user' | 'group' | 'domain' | 'anyone';
  role: 'owner' | 'organizer' | 'fileOrganizer' | 'writer' | 'commenter' | 'reader';
  emailAddress?: string;
  displayName?: string;
  photoLink?: string;
}

class GoogleDriveApi {
  private async getValidToken(): Promise<string> {
    let token = getStoredGoogleToken();
    if (!token) {
      token = await requestGoogleAccessToken(true);
    }
    return token;
  }

  private async request<T>(endpoint: string, options: RequestInit = {}): Promise<T> {
    let token = await this.getValidToken();

    const headers = new Headers(options.headers || {});
    headers.set('Authorization', `Bearer ${token}`);
    if (!headers.has('Content-Type') && !(options.body instanceof FormData)) {
      headers.set('Content-Type', 'application/json');
    }

    let url = endpoint.startsWith('http') ? endpoint : `https://www.googleapis.com/drive/v3${endpoint}`;
    let res = await fetch(url, { ...options, headers });

    if (res.status === 401) {
      // Token expired, refresh and retry once
      token = await requestGoogleAccessToken(true);
      headers.set('Authorization', `Bearer ${token}`);
      res = await fetch(url, { ...options, headers });
    }

    if (!res.ok) {
      const errJson = await res.json().catch(() => ({}));
      const errMessage = errJson?.error?.message || errJson?.error?.errors?.[0]?.message || `HTTP ${res.status}`;
      throw new Error(errMessage);
    }

    if (res.status === 204) {
      return null as any;
    }

    const contentType = res.headers.get('Content-Type') || '';
    if (contentType.includes('application/json')) {
      return await res.json();
    }
    return (await res.text()) as any;
  }

  /**
   * Get Drive Storage Quota and User Profile
   */
  public async getStorageQuota(): Promise<GoogleDriveQuota> {
    const data = await this.request<any>('/about?fields=user(displayName,emailAddress,photoLink),storageQuota');
    return data;
  }

  /**
   * List files and folders in a specific folder or root
   */
  public async listFiles(
    folderId: string | null = null,
    query = '',
    mimeTypeFilter = '',
    orderBy = 'folder,modifiedTime desc'
  ): Promise<GoogleDriveItem[]> {
    let q = 'trashed = false';

    if (folderId) {
      q += ` and '${folderId}' in parents`;
    } else if (!query) {
      q += ` and 'root' in parents`;
    }

    if (query.trim()) {
      q += ` and name contains '${query.trim().replace(/'/g, "\\'")}'`;
    }

    if (mimeTypeFilter) {
      if (mimeTypeFilter === 'folder') {
        q += ` and mimeType = 'application/vnd.google-apps.folder'`;
      } else if (mimeTypeFilter === 'document') {
        q += ` and (mimeType contains 'document' or mimeType contains 'text' or mimeType contains 'word')`;
      } else if (mimeTypeFilter === 'image') {
        q += ` and mimeType contains 'image/'`;
      } else if (mimeTypeFilter === 'video') {
        q += ` and mimeType contains 'video/'`;
      } else if (mimeTypeFilter === 'audio') {
        q += ` and mimeType contains 'audio/'`;
      } else if (mimeTypeFilter === 'pdf') {
        q += ` and mimeType = 'application/pdf'`;
      }
    }

    const fields = 'files(id,name,mimeType,size,modifiedTime,createdTime,starred,iconLink,thumbnailLink,webViewLink,webContentLink,parents,capabilities,shared,owners)';
    const data = await this.request<{ files: GoogleDriveItem[] }>(
      `/files?pageSize=100&fields=${encodeURIComponent(fields)}&q=${encodeURIComponent(q)}&orderBy=${encodeURIComponent(orderBy)}`
    );

    return data.files || [];
  }

  /**
   * Get single file metadata
   */
  public async getFile(fileId: string): Promise<GoogleDriveItem> {
    const fields = 'id,name,mimeType,size,modifiedTime,createdTime,starred,iconLink,thumbnailLink,webViewLink,webContentLink,parents,capabilities,shared,owners';
    return await this.request<GoogleDriveItem>(`/files/${fileId}?fields=${encodeURIComponent(fields)}`);
  }

  /**
   * Create a new folder
   */
  public async createFolder(name: string, parentId: string | null = null): Promise<GoogleDriveItem> {
    const body: any = {
      name,
      mimeType: 'application/vnd.google-apps.folder',
    };
    if (parentId) {
      body.parents = [parentId];
    }
    return await this.request<GoogleDriveItem>('/files', {
      method: 'POST',
      body: JSON.stringify(body),
    });
  }

  /**
   * Create a new file (e.g. Google Doc, Sheet, Slide, or Text/Code file)
   */
  public async createFile(
    name: string,
    mimeType = 'application/vnd.google-apps.document',
    content = '',
    parentId: string | null = null
  ): Promise<GoogleDriveItem> {
    const metadata: any = {
      name,
      mimeType,
    };
    if (parentId) {
      metadata.parents = [parentId];
    }

    if (content) {
      // Multipart upload for files with initial content
      const boundary = '-------314159265358979323846';
      const delimiter = `\r\n--${boundary}\r\n`;
      const closeDelimiter = `\r\n--${boundary}--`;

      const multipartRequestBody =
        delimiter +
        'Content-Type: application/json\r\n\r\n' +
        JSON.stringify(metadata) +
        delimiter +
        `Content-Type: ${mimeType}\r\n\r\n` +
        content +
        closeDelimiter;

      const token = await this.getValidToken();
      const res = await fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': `multipart/related; boundary=${boundary}`,
        },
        body: multipartRequestBody,
      });

      if (!res.ok) {
        throw new Error(`Failed to create file: HTTP ${res.status}`);
      }
      return await res.json();
    }

    return await this.request<GoogleDriveItem>('/files', {
      method: 'POST',
      body: JSON.stringify(metadata),
    });
  }

  /**
   * Rename a file or folder
   */
  public async renameFile(fileId: string, newName: string): Promise<GoogleDriveItem> {
    return await this.request<GoogleDriveItem>(`/files/${fileId}`, {
      method: 'PATCH',
      body: JSON.stringify({ name: newName }),
    });
  }

  /**
   * Move a file or folder to a different directory
   */
  public async moveFile(fileId: string, newFolderId: string, previousFolderId?: string): Promise<GoogleDriveItem> {
    let endpoint = `/files/${fileId}?addParents=${newFolderId}`;
    if (previousFolderId) {
      endpoint += `&removeParents=${previousFolderId}`;
    }
    return await this.request<GoogleDriveItem>(endpoint, {
      method: 'PATCH',
      body: JSON.stringify({}),
    });
  }

  /**
   * Toggle star/favorite status
   */
  public async toggleStar(fileId: string, starred: boolean): Promise<GoogleDriveItem> {
    return await this.request<GoogleDriveItem>(`/files/${fileId}`, {
      method: 'PATCH',
      body: JSON.stringify({ starred }),
    });
  }

  /**
   * Move file to Google Drive trash
   */
  public async trashFile(fileId: string): Promise<GoogleDriveItem> {
    return await this.request<GoogleDriveItem>(`/files/${fileId}`, {
      method: 'PATCH',
      body: JSON.stringify({ trashed: true }),
    });
  }

  /**
   * Restore file from trash
   */
  public async restoreFile(fileId: string): Promise<GoogleDriveItem> {
    return await this.request<GoogleDriveItem>(`/files/${fileId}`, {
      method: 'PATCH',
      body: JSON.stringify({ trashed: false }),
    });
  }

  /**
   * Permanently delete file
   */
  public async deletePermanently(fileId: string): Promise<void> {
    await this.request<void>(`/files/${fileId}`, {
      method: 'DELETE',
    });
  }

  /**
   * Get file content as text (with automatic export for Google Docs/Sheets)
   */
  public async getFileContent(fileId: string, mimeType?: string): Promise<string> {
    const token = await this.getValidToken();

    let url = `https://www.googleapis.com/drive/v3/files/${fileId}?alt=media`;
    if (mimeType?.includes('application/vnd.google-apps.document')) {
      url = `https://www.googleapis.com/drive/v3/files/${fileId}/export?mimeType=text/plain`;
    } else if (mimeType?.includes('application/vnd.google-apps.spreadsheet')) {
      url = `https://www.googleapis.com/drive/v3/files/${fileId}/export?mimeType=text/csv`;
    } else if (mimeType?.includes('application/vnd.google-apps.presentation')) {
      url = `https://www.googleapis.com/drive/v3/files/${fileId}/export?mimeType=text/plain`;
    }

    let res = await fetch(url, {
      headers: { Authorization: `Bearer ${token}` },
    });

    if (!res.ok) {
      // Fallback: If 403 on alt=media, try exporting as text/plain
      if (res.status === 403) {
        const exportRes = await fetch(
          `https://www.googleapis.com/drive/v3/files/${fileId}/export?mimeType=text/plain`,
          { headers: { Authorization: `Bearer ${token}` } }
        );
        if (exportRes.ok) {
          return await exportRes.text();
        }
      }
      throw new Error(`Failed to read file content: HTTP ${res.status}`);
    }

    return await res.text();
  }

  /**
   * Save / overwrite text file content
   */
  public async saveFileContent(fileId: string, content: string, mimeType = 'text/plain'): Promise<void> {
    if (mimeType?.includes('application/vnd.google-apps')) {
      throw new Error('Google Workspace documents (Docs/Sheets/Slides) cannot be overwritten with raw text. Please open and edit them directly in Google Docs.');
    }

    const token = await this.getValidToken();
    const res = await fetch(`https://www.googleapis.com/upload/drive/v3/files/${fileId}?uploadType=media`, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': mimeType,
      },
      body: content,
    });
    if (!res.ok) {
      throw new Error(`Failed to save file content: HTTP ${res.status}`);
    }
  }

  /**
   * Get permissions for a file
   */
  public async getPermissions(fileId: string): Promise<GoogleDrivePermission[]> {
    const fields = 'permissions(id,type,role,emailAddress,displayName,photoLink)';
    const data = await this.request<{ permissions: GoogleDrivePermission[] }>(
      `/files/${fileId}/permissions?fields=${encodeURIComponent(fields)}`
    );
    return data.permissions || [];
  }

  /**
   * Share file (Link sharing or invite email)
   */
  public async createPermission(
    fileId: string,
    role: 'reader' | 'commenter' | 'writer' = 'reader',
    type: 'anyone' | 'user' = 'anyone',
    emailAddress?: string
  ): Promise<GoogleDrivePermission> {
    const body: any = { role, type };
    if (type === 'user' && emailAddress) {
      body.emailAddress = emailAddress;
    }
    return await this.request<GoogleDrivePermission>(`/files/${fileId}/permissions`, {
      method: 'POST',
      body: JSON.stringify(body),
    });
  }

  /**
   * Delete permission
   */
  public async deletePermission(fileId: string, permissionId: string): Promise<void> {
    await this.request<void>(`/files/${fileId}/permissions/${permissionId}`, {
      method: 'DELETE',
    });
  }
}

export const googleDriveApi = new GoogleDriveApi();
