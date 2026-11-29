/**
 * Google Drive Studio & Cloud Commander
 * Dual-Pane Cloud Peer, full Google Drive file system CRUD, in-app preview/editing,
 * permissions management, and zero-RAM bidirectional streaming synchronization.
 */

import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  FiHardDrive,
  FiFolder,
  FiFolderPlus,
  FiFilePlus,
  FiUploadCloud,
  FiDownloadCloud,
  FiSearch,
  FiGrid,
  FiList,
  FiStar,
  FiTrash2,
  FiMove,
  FiShare2,
  FiEdit3,
  FiEye,
  FiRefreshCw,
  FiChevronRight,
  FiExternalLink,
  FiLogOut,
  FiSettings,
  FiColumns,
  FiCheckSquare,
  FiSquare,
  FiX,
  FiAlertCircle,
  FiFileText,
  FiImage,
  FiVideo,
  FiMusic,
  FiCode,
} from 'react-icons/fi';
import toast from 'react-hot-toast';
import {
  isGoogleDriveConnected,
  requestGoogleAccessToken,
  revokeGoogleAccessToken,
  getGoogleClientId,
  fetchGoogleClientId,
} from '../services/googleAuth';
import {
  googleDriveApi,
  GoogleDriveItem,
  GoogleDriveQuota,
} from '../services/googleDriveApi';
import { opfsWorkerClient } from '../services/opfsWorkerClient';
import { db, getLocalUserId, makeClientId } from '../services/db';
import { readOPFSFile } from '../services/opfs';
import { filesApi } from '../services/api';
import { FileItem } from '../types';
import GoogleDriveShareDialog from '../components/GoogleDriveShareDialog';
import GoogleDriveMoveDialog from '../components/GoogleDriveMoveDialog';
import GoogleDrivePreviewModal from '../components/GoogleDrivePreviewModal';

interface BreadcrumbFolder {
  id: string;
  name: string;
}

export default function GoogleDrivePage() {
  const { folderId: routeFolderId } = useParams();
  const navigate = useNavigate();

  // Auth & Connection State
  const [isConnected, setIsConnected] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [quota, setQuota] = useState<GoogleDriveQuota | null>(null);

  // Dual-Pane Commander
  const [dualPane, setDualPane] = useState(false);
  const [localFiles, setLocalFiles] = useState<FileItem[]>([]);
  const [localLoading, setLocalLoading] = useState(false);

  // Drive Navigation & Files
  const [currentFolderId, setCurrentFolderId] = useState<string | null>(routeFolderId || null);
  const [breadcrumbs, setBreadcrumbs] = useState<BreadcrumbFolder[]>([{ id: 'root', name: 'My Drive' }]);
  const [driveFiles, setDriveFiles] = useState<GoogleDriveItem[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [apiError, setApiError] = useState<string | null>(null);

  // Selection & Batch Operations
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  // Creation & Renaming Modals
  const [showNewFolderModal, setShowNewFolderModal] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [showNewFileModal, setShowNewFileModal] = useState(false);
  const [newFileName, setNewFileName] = useState('');
  const [newFileType, setNewFileType] = useState('doc');
  const [renamingItem, setRenamingItem] = useState<GoogleDriveItem | null>(null);
  const [renameValue, setRenameValue] = useState('');

  // Active Dialogs
  const [shareItem, setShareItem] = useState<GoogleDriveItem | null>(null);
  const [moveItem, setMoveItem] = useState<GoogleDriveItem | null>(null);
  const [previewItem, setPreviewItem] = useState<GoogleDriveItem | null>(null);

  // Transfer Progress State
  const [transferringId, setTransferringId] = useState<string | null>(null);
  const [transferProgress, setTransferProgress] = useState(0);
  const [transferStatus, setTransferStatus] = useState('');

  // Initial Load
  useEffect(() => {
    fetchGoogleClientId().catch(() => {});
    const connected = isGoogleDriveConnected();
    setIsConnected(connected);

    if (connected) {
      loadDriveData(currentFolderId);
    } else {
      setIsLoading(false);
    }

    loadLocalFiles();
  }, [currentFolderId]);

  const loadLocalFiles = async () => {
    setLocalLoading(true);
    try {
      const items = await db.files.filter((f) => !f.deletedAt).toArray();
      setLocalFiles(items);
    } catch {}
    setLocalLoading(false);
  };

  const loadDriveData = async (folderId: string | null) => {
    setIsLoading(true);
    setApiError(null);
    try {
      const [files, quotaData] = await Promise.allSettled([
        googleDriveApi.listFiles(folderId, searchQuery, typeFilter),
        googleDriveApi.getStorageQuota(),
      ]);

      if (files.status === 'fulfilled') {
        setDriveFiles(files.value);
      } else {
        const err = files.reason;
        const msg = err?.message || 'Failed to load Google Drive files';
        setApiError(msg);
      }

      if (quotaData.status === 'fulfilled') {
        setQuota(quotaData.value);
      }
    } catch (err: any) {
      setApiError(err?.message || 'Failed to connect to Google Drive');
    } finally {
      setIsLoading(false);
    }
  };

  const handleConnect = async () => {
    setIsLoading(true);
    try {
      const cid = await fetchGoogleClientId();
      if (!cid) {
        toast.error('Google OAuth Client ID is not configured on the server. Please set GOOGLE_CLIENT_ID in your .env file.');
        setIsLoading(false);
        return;
      }

      await requestGoogleAccessToken(true);
      setIsConnected(true);
      toast.success('Connected to Google Drive');
      loadDriveData(currentFolderId);
    } catch (err: any) {
      toast.error(err?.message || 'Google Drive connection failed');
    } finally {
      setIsLoading(false);
    }
  };

  const handleDisconnect = async () => {
    await revokeGoogleAccessToken();
    setIsConnected(false);
    setDriveFiles([]);
    setQuota(null);
    toast.success('Disconnected from Google Drive');
  };

  const handleFolderClick = (folder: GoogleDriveItem) => {
    setCurrentFolderId(folder.id);
    setBreadcrumbs((prev) => [...prev, { id: folder.id, name: folder.name }]);
    setSelectedIds(new Set());
  };

  const handleBreadcrumbClick = (idx: number) => {
    const target = breadcrumbs[idx];
    setBreadcrumbs((prev) => prev.slice(0, idx + 1));
    setCurrentFolderId(target.id === 'root' ? null : target.id);
    setSelectedIds(new Set());
  };

  // CRUD Operations
  const handleCreateFolder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newFolderName.trim()) return;
    try {
      await googleDriveApi.createFolder(newFolderName.trim(), currentFolderId);
      toast.success('Folder created');
      setNewFolderName('');
      setShowNewFolderModal(false);
      loadDriveData(currentFolderId);
    } catch (err: any) {
      toast.error(err?.message || 'Failed to create folder');
    }
  };

  const handleCreateFile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newFileName.trim()) return;

    let mimeType = 'text/plain';
    let extension = '';
    if (newFileType === 'doc') {
      mimeType = 'application/vnd.google-apps.document';
    } else if (newFileType === 'sheet') {
      mimeType = 'application/vnd.google-apps.spreadsheet';
    } else if (newFileType === 'slide') {
      mimeType = 'application/vnd.google-apps.presentation';
    } else if (newFileType === 'code') {
      mimeType = 'text/plain';
      if (!newFileName.includes('.')) extension = '.js';
    } else if (newFileType === 'markdown') {
      mimeType = 'text/markdown';
      if (!newFileName.includes('.')) extension = '.md';
    }

    try {
      await googleDriveApi.createFile(newFileName.trim() + extension, mimeType, '', currentFolderId);
      toast.success('File created');
      setNewFileName('');
      setShowNewFileModal(false);
      loadDriveData(currentFolderId);
    } catch (err: any) {
      toast.error(err?.message || 'Failed to create file');
    }
  };

  const handleRename = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!renamingItem || !renameValue.trim()) return;
    try {
      await googleDriveApi.renameFile(renamingItem.id, renameValue.trim());
      toast.success('Renamed');
      setRenamingItem(null);
      loadDriveData(currentFolderId);
    } catch (err: any) {
      toast.error(err?.message || 'Failed to rename');
    }
  };

  const handleToggleStar = async (item: GoogleDriveItem) => {
    try {
      await googleDriveApi.toggleStar(item.id, !item.starred);
      setDriveFiles((prev) =>
        prev.map((f) => (f.id === item.id ? { ...f, starred: !f.starred } : f))
      );
      toast.success(item.starred ? 'Removed from Starred' : 'Starred');
    } catch {
      toast.error('Failed to update star');
    }
  };

  const handleTrash = async (item: GoogleDriveItem) => {
    try {
      await googleDriveApi.trashFile(item.id);
      toast.success(`Moved "${item.name}" to Trash`);
      setDriveFiles((prev) => prev.filter((f) => f.id !== item.id));
    } catch (err: any) {
      toast.error(err?.message || 'Failed to delete');
    }
  };

  // Streaming OPFS Transfers
  const handleImportToOPFS = async (item: GoogleDriveItem) => {
    const destFileId = makeClientId();
    setTransferringId(item.id);
    setTransferProgress(0);
    setTransferStatus(`Streaming ${item.name} from Google Drive...`);

    try {
      const res = await opfsWorkerClient.importFromDrive(item.id, destFileId, (pct) => {
        setTransferProgress(Math.round(pct * 0.7));
      });

      // Also upload to server so it becomes available in all folders & server file lists
      let serverFile: FileItem | null = null;
      try {
        const blob = await readOPFSFile(destFileId, item.mimeType);
        if (blob && navigator.onLine) {
          setTransferStatus(`Syncing ${item.name} with NexusCloud...`);
          const fileObj = new File([blob], item.name, { type: item.mimeType || 'application/octet-stream' });
          serverFile = await filesApi.upload(fileObj, undefined, (pct) => {
            setTransferProgress(70 + Math.round(pct * 0.3));
          });
        }
      } catch (uploadErr) {
        console.warn('[GDrive Import] Server upload failed, preserved in local OPFS:', uploadErr);
      }

      const newFile: FileItem = serverFile || {
        id: destFileId,
        name: item.name,
        originalName: item.name,
        mimeType: item.mimeType,
        size: res.size || Number(item.size || 0),
        path: item.name,
        folderId: null,
        userId: getLocalUserId() || 'local',
        isFolder: false,
        deletedAt: null,
        version: 1,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };

      await db.files.put(newFile);
      toast.success(`Successfully imported "${item.name}" into NexusCloud!`);
      loadLocalFiles();
    } catch (err: any) {
      toast.error(`Import failed: ${err?.message || 'Unknown error'}`);
    } finally {
      setTransferringId(null);
      setTransferProgress(0);
      setTransferStatus('');
    }
  };

  const handleExportLocalToDrive = async (file: FileItem) => {
    setTransferringId(file.id);
    setTransferProgress(0);
    setTransferStatus(`Streaming ${file.name} to Google Drive...`);

    try {
      await opfsWorkerClient.exportToDrive(
        file.id,
        file.originalName || file.name,
        file.mimeType || 'application/octet-stream',
        currentFolderId || undefined,
        (pct) => setTransferProgress(pct)
      );

      toast.success(`Exported "${file.name}" to Google Drive!`);
      loadDriveData(currentFolderId);
    } catch (err: any) {
      toast.error(`Export failed: ${err?.message || 'Unknown error'}`);
    } finally {
      setTransferringId(null);
      setTransferProgress(0);
      setTransferStatus('');
    }
  };

  // Batch Operations
  const handleBatchImport = async () => {
    const itemsToImport = driveFiles.filter(
      (f) => selectedIds.has(f.id) && f.mimeType !== 'application/vnd.google-apps.folder'
    );
    if (itemsToImport.length === 0) return;

    for (const item of itemsToImport) {
      await handleImportToOPFS(item);
    }
    setSelectedIds(new Set());
  };

  const handleBatchTrash = async () => {
    const ids = Array.from(selectedIds);
    for (const id of ids) {
      try {
        await googleDriveApi.trashFile(id);
      } catch {}
    }
    toast.success(`Moved ${ids.length} items to Trash`);
    setSelectedIds(new Set());
    loadDriveData(currentFolderId);
  };

  const formatBytes = (bytesStr?: string | number) => {
    const bytes = Number(bytesStr || 0);
    if (!bytes) return '0 B';
    if (bytes >= 1073741824) return (bytes / 1073741824).toFixed(1) + ' GB';
    if (bytes >= 1048576) return (bytes / 1048576).toFixed(1) + ' MB';
    if (bytes >= 1024) return (bytes / 1024).toFixed(1) + ' KB';
    return bytes + ' B';
  };

  const calculateQuotaPercent = () => {
    if (!quota?.storageQuota?.limit || !quota?.storageQuota?.usage) return 0;
    const limit = Number(quota.storageQuota.limit);
    const usage = Number(quota.storageQuota.usage);
    if (limit === 0) return 0;
    return Math.min(100, Math.round((usage / limit) * 100));
  };

  const getFileIcon = (mimeType: string) => {
    if (mimeType === 'application/vnd.google-apps.folder') return <FiFolder className="text-yellow" size={18} />;
    if (mimeType.includes('document')) return <FiFileText className="text-blue-400" size={18} />;
    if (mimeType.includes('spreadsheet')) return <FiFileText className="text-emerald-400" size={18} />;
    if (mimeType.includes('presentation')) return <FiFileText className="text-amber-400" size={18} />;
    if (mimeType.startsWith('image/')) return <FiImage className="text-purple-400" size={18} />;
    if (mimeType.startsWith('video/')) return <FiVideo className="text-coral" size={18} />;
    if (mimeType.startsWith('audio/')) return <FiMusic className="text-pink-400" size={18} />;
    if (mimeType.includes('javascript') || mimeType.includes('typescript') || mimeType.includes('json'))
      return <FiCode className="text-cyan" size={18} />;
    return <FiFileText className="text-white/60" size={18} />;
  };

  return (
    <div className="flex-1 flex flex-col h-full overflow-hidden bg-space">
      {/* Top Header & Storage Gauge Banner */}
      <div className="p-4 md:px-8 border-b border-white/5 bg-gradient-to-r from-blue-500/10 via-transparent to-cyan/10 flex flex-wrap items-center justify-between gap-4 shrink-0">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-white/10 flex items-center justify-center border border-white/10 text-xl shadow-inner">
            <svg className="w-6 h-6" viewBox="0 0 87.3 78" xmlns="http://www.w3.org/2000/svg">
              <path d="m6.6 66.85 3.85 6.65c.8 1.4 1.95 2.5 3.3 3.3l13.75-23.8h-27.5c0 1.55.4 3.1 1.2 4.5z" fill="#0066da"/>
              <path d="m43.65 25-13.75-23.8c-1.35.8-2.5 1.9-3.3 3.3l-25.4 44c-.8 1.4-1.2 2.95-1.2 4.5h27.5z" fill="#00ac47"/>
              <path d="m73.55 76.8c1.35-.8 2.5-1.9 3.3-3.3l1.6-2.75 7.65-13.25c.8-1.4 1.2-2.95 1.2-4.5h-27.502l5.852 11.5z" fill="#ea4335"/>
              <path d="m43.65 25 13.75-23.8c-1.35-.8-2.9-1.2-4.5-1.2h-18.5c-1.6 0-3.15.45-4.5 1.25z" fill="#00832d"/>
              <path d="m59.8 53h-32.3l-13.75 23.8c1.35.8 2.9 1.2 4.5 1.2h50.8c1.6 0 3.15-.45 4.5-1.25z" fill="#2684fc"/>
              <path d="m73.4 26.5-12.7-22c-.8-1.4-1.95-2.5-3.3-3.3l-13.75 23.8 16.15 28h27.45c0-1.55-.4-3.1-1.2-4.5z" fill="#ffba00"/>
            </svg>
          </div>
          <div>
            <h1 className="font-bold text-lg text-white flex items-center gap-2">
              Google Drive
              {isConnected && (
                <span className="text-[11px] px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">
                  Connected
                </span>
              )}
            </h1>
            <p className="text-xs text-fg-subtle">Zero-RAM High Performance Remote Cloud Peer</p>
          </div>
        </div>

        {/* Connected Account & Quota Widget */}
        {isConnected && quota && (
          <div className="flex items-center gap-4">
            <div className="hidden lg:flex flex-col items-end gap-1">
              <div className="flex items-center gap-2 text-xs">
                <span className="text-fg-subtle">Storage:</span>
                <span className="font-semibold text-white">
                  {formatBytes(quota.storageQuota.usage)} / {formatBytes(quota.storageQuota.limit)}
                </span>
                <span className="font-mono text-cyan text-[11px] font-bold">({calculateQuotaPercent()}%)</span>
              </div>
              <div className="w-40 h-1.5 rounded-full bg-white/10 overflow-hidden">
                <div
                  className={`h-full transition-all ${
                    calculateQuotaPercent() > 90 ? 'bg-coral' : calculateQuotaPercent() > 75 ? 'bg-amber-400' : 'bg-gradient-to-r from-cyan to-blue-500'
                  }`}
                  style={{ width: `${calculateQuotaPercent()}%` }}
                />
              </div>
            </div>

            {quota.user && (
              <div className="flex items-center gap-2.5 pl-3 border-l border-white/10">
                {quota.user.photoLink ? (
                  <img src={quota.user.photoLink} alt="" className="w-8 h-8 rounded-full border border-white/20" />
                ) : (
                  <div className="w-8 h-8 rounded-full bg-cyan/20 text-cyan flex items-center justify-center font-bold text-xs">
                    {quota.user.displayName?.charAt(0) || 'G'}
                  </div>
                )}
                <div className="hidden sm:block text-left">
                  <p className="text-xs font-semibold text-white/90 truncate max-w-[140px]">{quota.user.displayName}</p>
                  <p className="text-[11px] text-fg-subtle truncate max-w-[140px]">{quota.user.emailAddress}</p>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Header Action Buttons */}
        <div className="flex items-center gap-2">
          {isConnected && (
            <button
              onClick={() => setDualPane(!dualPane)}
              className={`px-3 py-2 rounded-xl text-xs font-semibold flex items-center gap-2 transition-all shadow-sm ${
                dualPane
                  ? 'bg-cyan text-space shadow-cyan/20'
                  : 'glass hover:bg-white/10 text-white/80 border border-white/10'
              }`}
              title="Toggle Split-Screen Cloud Commander"
            >
              <FiColumns size={14} />
              <span className="hidden sm:inline">{dualPane ? 'Single View' : 'Dual Commander'}</span>
            </button>
          )}

          {isConnected ? (
            <button
              onClick={handleDisconnect}
              className="p-2 rounded-xl glass hover:bg-red-500/20 text-white/50 hover:text-red-400 transition-colors"
              title="Disconnect Account"
            >
              <FiLogOut size={16} />
            </button>
          ) : (
            <button
              onClick={handleConnect}
              className="px-4 py-2 rounded-xl bg-cyan text-space font-semibold text-xs hover:bg-cyan/90 transition-all shadow-sm"
            >
              Connect Google Drive
            </button>
          )}
        </div>
      </div>

      {/* Live Streaming Transfer Progress Overlay */}
      {transferringId && (
        <div className="p-3 px-8 bg-cyan/10 border-b border-cyan/20 flex items-center justify-between text-xs shrink-0">
          <div className="flex items-center gap-2.5 text-cyan font-medium">
            <FiRefreshCw className="animate-spin" size={14} />
            <span>{transferStatus}</span>
          </div>
          <div className="flex items-center gap-3">
            <div className="w-32 sm:w-48 h-1.5 rounded-full bg-white/10 overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-cyan to-blue-500 transition-all duration-300"
                style={{ width: `${transferProgress}%` }}
              />
            </div>
            <span className="font-mono font-bold text-cyan text-xs">{transferProgress}%</span>
          </div>
        </div>
      )}

      {/* API Error / 403 Alert */}
      {apiError && (
        <div className="m-4 mx-8 p-4 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-amber-200 text-xs flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3">
            <FiAlertCircle size={20} className="text-amber-400 shrink-0" />
            <div>
              <p className="font-semibold text-white">Google Drive API Access Notice</p>
              <p className="text-white/70">{apiError}</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <a
              href="https://console.cloud.google.com/apis/library/drive.googleapis.com"
              target="_blank"
              rel="noopener noreferrer"
              className="px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-black font-semibold text-xs flex items-center gap-1.5 transition-colors"
            >
              Enable Drive API <FiExternalLink size={12} />
            </a>
            <button
              onClick={() => loadDriveData(currentFolderId)}
              className="px-3 py-1.5 rounded-xl glass hover:bg-white/10 text-white text-xs"
            >
              Retry
            </button>
          </div>
        </div>
      )}

      {/* Main Content Area */}
      {!isConnected ? (
        <div className="flex-1 flex flex-col items-center justify-center p-8 text-center space-y-6">
          <div className="w-24 h-24 rounded-3xl bg-gradient-to-tr from-blue-500/20 to-cyan/20 border border-white/10 flex items-center justify-center text-5xl shadow-2xl">
            <FiHardDrive className="text-cyan animate-pulse" />
          </div>
          <div className="max-w-md space-y-2">
            <h2 className="text-xl font-bold text-white">Connect Your Google Drive</h2>
            <p className="text-xs text-white/50 leading-relaxed">
              Experience seamless dual-pane cloud synchronization. Stream multi-gigabyte files between Google Drive and local OPFS with 0MB main-thread RAM and instant offline access.
            </p>
          </div>
          <button
            onClick={handleConnect}
            className="px-8 py-3.5 rounded-2xl bg-white text-gray-900 font-bold text-sm hover:bg-gray-100 transition-all flex items-center gap-3 shadow-xl active:scale-95"
          >
            <svg className="w-5 h-5" viewBox="0 0 24 24">
              <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
              <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
              <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"/>
              <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"/>
            </svg>
            Connect with Google Identity
          </button>
        </div>
      ) : (
        <div className="flex-1 flex overflow-hidden">
          {/* LEFT PANE: Local NexusCloud (Visible in Dual-Pane Mode) */}
          {dualPane && (
            <div className="w-1/2 border-r border-white/5 flex flex-col overflow-hidden bg-space/40">
              <div className="p-3 px-6 border-b border-white/5 flex items-center justify-between bg-white/[0.01]">
                <span className="text-xs font-bold text-white flex items-center gap-2">
                  <FiHardDrive className="text-cyan" /> Local NexusCloud (OPFS)
                </span>
                <span className="text-[11px] text-fg-subtle">{localFiles.length} files</span>
              </div>

              <div className="flex-1 overflow-y-auto p-4 space-y-1.5 custom-scrollbar">
                {localLoading ? (
                  <div className="py-12 text-center text-fg-subtle text-xs">Loading local files...</div>
                ) : localFiles.length === 0 ? (
                  <div className="py-12 text-center text-fg-subtle text-xs">No local files in OPFS.</div>
                ) : (
                  localFiles.map((file) => (
                    <div
                      key={file.id}
                      className="p-3 rounded-2xl glass hover:bg-white/10 transition-all flex items-center justify-between group"
                    >
                      <div className="flex items-center gap-3 overflow-hidden">
                        <div className="w-8 h-8 rounded-xl bg-white/5 flex items-center justify-center text-cyan shrink-0">
                          {file.isFolder ? <FiFolder /> : <FiFileText />}
                        </div>
                        <div className="overflow-hidden">
                          <p className="text-xs font-medium text-white/90 truncate">{file.originalName || file.name}</p>
                          <p className="text-[11px] text-fg-subtle">{formatBytes(file.size)}</p>
                        </div>
                      </div>

                      <button
                        onClick={() => handleExportLocalToDrive(file)}
                        disabled={Boolean(transferringId)}
                        className="px-3 py-1.5 rounded-xl bg-cyan hover:bg-cyan/85 text-space font-semibold text-xs opacity-0 group-hover:opacity-100 transition-all flex items-center gap-1.5 shadow-sm"
                        title="Upload to Google Drive"
                      >
                        <FiUploadCloud size={13} /> Export
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {/* RIGHT PANE: Google Drive Explorer */}
          <div className={`${dualPane ? 'w-1/2' : 'w-full'} flex flex-col overflow-hidden`}>
            {/* Action Bar */}
            <div className="p-4 px-6 border-b border-white/5 flex flex-wrap items-center justify-between gap-3 bg-white/[0.01]">
              {/* Breadcrumb Navigation */}
              <div className="flex items-center gap-1.5 text-xs overflow-x-auto custom-scrollbar">
                {breadcrumbs.map((crumb, idx) => (
                  <React.Fragment key={crumb.id}>
                    {idx > 0 && <FiChevronRight size={13} className="text-fg-subtle shrink-0" />}
                    <button
                      onClick={() => handleBreadcrumbClick(idx)}
                      className={`hover:text-cyan transition-colors truncate max-w-[140px] ${
                        idx === breadcrumbs.length - 1 ? 'font-bold text-cyan' : 'text-white/60'
                      }`}
                    >
                      {crumb.name}
                    </button>
                  </React.Fragment>
                ))}
              </div>

              {/* Actions & Creation Hub */}
              <div className="flex items-center gap-2">
                <button
                  onClick={() => setShowNewFolderModal(true)}
                  className="px-3 py-1.5 rounded-xl glass hover:bg-white/10 text-white/90 text-xs font-semibold flex items-center gap-1.5 transition-colors border border-white/10"
                >
                  <FiFolderPlus size={14} className="text-yellow" />
                  <span className="hidden sm:inline">New Folder</span>
                </button>

                <button
                  onClick={() => setShowNewFileModal(true)}
                  className="px-3 py-1.5 rounded-xl glass hover:bg-white/10 text-white/90 text-xs font-semibold flex items-center gap-1.5 transition-colors border border-white/10"
                >
                  <FiFilePlus size={14} className="text-cyan" />
                  <span className="hidden sm:inline">New Document</span>
                </button>

                <div className="flex items-center gap-1 border-l border-white/10 pl-2">
                  <button
                    onClick={() => setViewMode(viewMode === 'grid' ? 'list' : 'grid')}
                    className="p-2 rounded-xl glass hover:bg-white/10 text-white/60 hover:text-white transition-colors"
                    title={viewMode === 'grid' ? 'Switch to List' : 'Switch to Grid'}
                  >
                    {viewMode === 'grid' ? <FiList size={16} /> : <FiGrid size={16} />}
                  </button>
                  <button
                    onClick={() => loadDriveData(currentFolderId)}
                    disabled={isLoading}
                    className="p-2 rounded-xl glass hover:bg-white/10 text-white/60 hover:text-white transition-colors"
                    title="Refresh"
                  >
                    <FiRefreshCw size={15} className={isLoading ? 'animate-spin' : ''} />
                  </button>
                </div>
              </div>
            </div>

            {/* Search & Filter Bar */}
            <div className="p-3 px-6 border-b border-white/5 flex items-center gap-3">
              <div className="relative flex-1">
                <FiSearch className="absolute left-3.5 top-1/2 -translate-y-1/2 text-fg-subtle" size={14} />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && loadDriveData(currentFolderId)}
                  placeholder="Search in this folder... (Press Enter)"
                  className="w-full pl-9 pr-4 py-2 rounded-2xl glass text-xs text-white placeholder-white/50 outline-none focus:border-cyan/40"
                />
              </div>

              <div className="flex gap-1.5 overflow-x-auto text-xs">
                {['', 'folder', 'document', 'image', 'video', 'pdf'].map((t) => (
                  <button
                    key={t}
                    onClick={() => {
                      setTypeFilter(t);
                      loadDriveData(currentFolderId);
                    }}
                    className={`px-2.5 py-1 rounded-xl text-[11px] font-medium capitalize transition-all ${
                      typeFilter === t ? 'bg-cyan text-space font-bold' : 'glass text-white/50 hover:text-white'
                    }`}
                  >
                    {t || 'All'}
                  </button>
                ))}
              </div>
            </div>

            {/* Batch Operations Bar */}
            {selectedIds.size > 0 && (
              <div className="p-3 px-6 bg-cyan/10 border-b border-cyan/20 flex items-center justify-between text-xs animate-in">
                <div className="flex items-center gap-3">
                  <button aria-label="Close" title="Close"
                    onClick={() => setSelectedIds(new Set())}
                    className="p-1 rounded-lg hover:bg-white/10 text-white/50"
                  >
                    <FiX size={14} />
                  </button>
                  <span className="font-semibold text-cyan">{selectedIds.size} selected</span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={handleBatchImport}
                    className="px-3 py-1.5 rounded-xl bg-cyan text-space font-semibold text-xs flex items-center gap-1.5 shadow-sm"
                  >
                    <FiDownloadCloud size={13} /> Import to OPFS
                  </button>
                  <button
                    onClick={handleBatchTrash}
                    className="px-3 py-1.5 rounded-xl glass hover:bg-red-500/20 text-coral text-xs flex items-center gap-1.5"
                  >
                    <FiTrash2 size={13} /> Delete
                  </button>
                </div>
              </div>
            )}

            {/* Files Grid / List */}
            <div className="flex-1 overflow-y-auto p-6 custom-scrollbar">
              {isLoading && driveFiles.length === 0 ? (
                <div className="py-20 flex flex-col items-center justify-center text-fg-subtle text-xs gap-2">
                  <FiRefreshCw className="animate-spin text-cyan" size={24} />
                  Loading Google Drive...
                </div>
              ) : driveFiles.length === 0 ? (
                <div className="py-20 text-center text-fg-subtle text-xs space-y-2">
                  <p>This folder is empty.</p>
                  <p className="text-[11px] text-fg-subtle">Create a folder or document above.</p>
                </div>
              ) : viewMode === 'grid' ? (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-3">
                  {driveFiles.map((file) => {
                    const isFolder = file.mimeType === 'application/vnd.google-apps.folder';
                    const isSelected = selectedIds.has(file.id);

                    return (
                      <div
                        key={file.id}
                        onClick={() => (isFolder ? handleFolderClick(file) : setPreviewItem(file))}
                        className={`group relative p-3 rounded-2xl glass hover:bg-white/10 transition-all flex flex-col justify-between aspect-square cursor-pointer border ${
                          isSelected ? 'border-cyan bg-cyan/10' : 'border-white/5'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedIds((prev) => {
                                const next = new Set(prev);
                                if (next.has(file.id)) next.delete(file.id);
                                else next.add(file.id);
                                return next;
                              });
                            }}
                            className="p-1 text-fg-subtle hover:text-white"
                          >
                            {isSelected ? <FiCheckSquare className="text-cyan" size={16} /> : <FiSquare size={16} />}
                          </button>

                          <button aria-label="Favorite" title="Favorite"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleToggleStar(file);
                            }}
                            className="p-1 text-fg-subtle hover:text-yellow transition-colors"
                          >
                            <FiStar size={15} className={file.starred ? 'text-yellow fill-yellow' : ''} />
                          </button>
                        </div>

                        <div className="flex flex-col items-center justify-center my-auto text-center space-y-2">
                          <div className="w-12 h-12 rounded-2xl bg-white/5 flex items-center justify-center group-hover:scale-110 transition-transform">
                            {getFileIcon(file.mimeType)}
                          </div>
                          <p className="text-xs font-semibold text-white/90 line-clamp-2 px-1 break-words w-full">
                            {file.name}
                          </p>
                        </div>

                        <div className="flex items-center justify-between text-[11px] text-fg-subtle pt-1">
                          <span>{isFolder ? 'Folder' : formatBytes(file.size)}</span>
                          <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                            {!isFolder && (
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleImportToOPFS(file);
                                }}
                                className="p-1 hover:text-cyan transition-colors"
                                title="Import to OPFS"
                              >
                                <FiDownloadCloud size={13} />
                              </button>
                            )}
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                setShareItem(file);
                              }}
                              className="p-1 hover:text-white transition-colors"
                              title="Share"
                            >
                              <FiShare2 size={13} />
                            </button>
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                setMoveItem(file);
                              }}
                              className="p-1 hover:text-white transition-colors"
                              title="Move"
                            >
                              <FiMove size={13} />
                            </button>
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                handleTrash(file);
                              }}
                              className="p-1 hover:text-coral transition-colors"
                              title="Delete"
                            >
                              <FiTrash2 size={13} />
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="space-y-1.5">
                  {driveFiles.map((file) => {
                    const isFolder = file.mimeType === 'application/vnd.google-apps.folder';
                    const isSelected = selectedIds.has(file.id);

                    return (
                      <div
                        key={file.id}
                        onClick={() => (isFolder ? handleFolderClick(file) : setPreviewItem(file))}
                        className={`p-3 rounded-2xl glass hover:bg-white/10 transition-all flex items-center justify-between cursor-pointer group border ${
                          isSelected ? 'border-cyan bg-cyan/10' : 'border-white/5'
                        }`}
                      >
                        <div className="flex items-center gap-3 overflow-hidden">
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedIds((prev) => {
                                const next = new Set(prev);
                                if (next.has(file.id)) next.delete(file.id);
                                else next.add(file.id);
                                return next;
                              });
                            }}
                            className="text-fg-subtle hover:text-white shrink-0"
                          >
                            {isSelected ? <FiCheckSquare className="text-cyan" size={16} /> : <FiSquare size={16} />}
                          </button>
                          <div className="w-8 h-8 rounded-xl bg-white/5 flex items-center justify-center shrink-0">
                            {getFileIcon(file.mimeType)}
                          </div>
                          <div className="overflow-hidden">
                            <p className="text-xs font-semibold text-white/90 truncate">{file.name}</p>
                            <p className="text-[11px] text-fg-subtle">
                              {isFolder ? 'Folder' : formatBytes(file.size)} •{' '}
                              {file.modifiedTime ? new Date(file.modifiedTime).toLocaleDateString() : ''}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <button aria-label="Favorite" title="Favorite"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleToggleStar(file);
                            }}
                            className="p-1.5 rounded-lg text-fg-subtle hover:text-yellow transition-colors"
                          >
                            <FiStar size={15} className={file.starred ? 'text-yellow fill-yellow' : ''} />
                          </button>

                          {!isFolder && (
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                handleImportToOPFS(file);
                              }}
                              className="px-3 py-1.5 rounded-xl bg-cyan text-space font-semibold text-xs flex items-center gap-1.5 shadow-sm hover:bg-cyan/90 transition-all"
                            >
                              <FiDownloadCloud size={13} /> Import
                            </button>
                          )}

                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              setShareItem(file);
                            }}
                            className="p-2 rounded-xl glass hover:bg-white/10 text-white/50 hover:text-white transition-colors"
                            title="Share"
                          >
                            <FiShare2 size={14} />
                          </button>

                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              setMoveItem(file);
                            }}
                            className="p-2 rounded-xl glass hover:bg-white/10 text-white/50 hover:text-white transition-colors"
                            title="Move"
                          >
                            <FiMove size={14} />
                          </button>

                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              setRenamingItem(file);
                              setRenameValue(file.name);
                            }}
                            className="p-2 rounded-xl glass hover:bg-white/10 text-white/50 hover:text-white transition-colors"
                            title="Rename"
                          >
                            <FiEdit3 size={14} />
                          </button>

                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              handleTrash(file);
                            }}
                            className="p-2 rounded-xl glass hover:bg-red-500/20 text-fg-subtle hover:text-coral transition-colors"
                            title="Delete"
                          >
                            <FiTrash2 size={14} />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* New Folder Modal */}
      {showNewFolderModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
          <form
            onSubmit={handleCreateFolder}
            className="glass-strong rounded-3xl p-6 w-full max-w-sm border border-white/10 shadow-2xl space-y-4"
          >
            <h3 className="font-bold text-base text-white">Create New Folder</h3>
            <input
              type="text"
              value={newFolderName}
              onChange={(e) => setNewFolderName(e.target.value)}
              placeholder="Folder Name"
              autoFocus
              className="w-full px-4 py-2.5 rounded-2xl glass text-xs text-white placeholder-white/50 outline-none focus:border-cyan/40"
            />
            <div className="flex gap-2 justify-end">
              <button
                type="button"
                onClick={() => setShowNewFolderModal(false)}
                className="px-4 py-2 rounded-xl glass text-xs text-white/60 hover:text-white"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={!newFolderName.trim()}
                className="px-4 py-2 rounded-xl bg-cyan text-space font-semibold text-xs hover:bg-cyan/90 transition-all"
              >
                Create
              </button>
            </div>
          </form>
        </div>
      )}

      {/* New File Modal */}
      {showNewFileModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
          <form
            onSubmit={handleCreateFile}
            className="glass-strong rounded-3xl p-6 w-full max-w-sm border border-white/10 shadow-2xl space-y-4"
          >
            <h3 className="font-bold text-base text-white">Create New File</h3>
            <input
              type="text"
              value={newFileName}
              onChange={(e) => setNewFileName(e.target.value)}
              placeholder="File Name (e.g. Project Plan)"
              autoFocus
              className="w-full px-4 py-2.5 rounded-2xl glass text-xs text-white placeholder-white/50 outline-none focus:border-cyan/40"
            />
            <div className="space-y-1">
              <label className="text-[11px] text-white/50">File Type</label>
              <select
                value={newFileType}
                onChange={(e) => setNewFileType(e.target.value)}
                className="w-full px-3 py-2 rounded-xl glass text-xs text-white bg-space outline-none border border-white/10"
              >
                <option value="doc">Google Doc</option>
                <option value="sheet">Google Sheet</option>
                <option value="slide">Google Slide</option>
                <option value="markdown">Markdown File (.md)</option>
                <option value="code">Code / Script File (.js)</option>
              </select>
            </div>
            <div className="flex gap-2 justify-end">
              <button
                type="button"
                onClick={() => setShowNewFileModal(false)}
                className="px-4 py-2 rounded-xl glass text-xs text-white/60 hover:text-white"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={!newFileName.trim()}
                className="px-4 py-2 rounded-xl bg-cyan text-space font-semibold text-xs hover:bg-cyan/90 transition-all"
              >
                Create
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Rename Modal */}
      {renamingItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
          <form
            onSubmit={handleRename}
            className="glass-strong rounded-3xl p-6 w-full max-w-sm border border-white/10 shadow-2xl space-y-4"
          >
            <h3 className="font-bold text-base text-white">Rename "{renamingItem.name}"</h3>
            <input
              type="text"
              value={renameValue}
              onChange={(e) => setRenameValue(e.target.value)}
              placeholder="New Name"
              autoFocus
              className="w-full px-4 py-2.5 rounded-2xl glass text-xs text-white placeholder-white/50 outline-none focus:border-cyan/40"
            />
            <div className="flex gap-2 justify-end">
              <button
                type="button"
                onClick={() => setRenamingItem(null)}
                className="px-4 py-2 rounded-xl glass text-xs text-white/60 hover:text-white"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={!renameValue.trim()}
                className="px-4 py-2 rounded-xl bg-cyan text-space font-semibold text-xs hover:bg-cyan/90 transition-all"
              >
                Save
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Active Dialogs */}
      <GoogleDriveShareDialog
        file={shareItem}
        isOpen={Boolean(shareItem)}
        onClose={() => setShareItem(null)}
      />

      <GoogleDriveMoveDialog
        item={moveItem}
        isOpen={Boolean(moveItem)}
        onClose={() => setMoveItem(null)}
        onMoved={() => loadDriveData(currentFolderId)}
      />

      <GoogleDrivePreviewModal
        item={previewItem}
        isOpen={Boolean(previewItem)}
        onClose={() => setPreviewItem(null)}
        onShare={(item) => {
          setPreviewItem(null);
          setShareItem(item);
        }}
      />
    </div>
  );
}
