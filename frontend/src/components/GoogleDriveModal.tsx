/**
 * Google Drive Remote Sync Peer Modal
 * Browse, Import, and Export multi-gigabyte files directly between Google Drive and OPFS
 * with 0MB main-thread RAM usage, real-time streaming progress, and OAuth Client ID configuration.
 */

import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  FiX,
  FiSearch,
  FiDownloadCloud,
  FiUploadCloud,
  FiCheckCircle,
  FiRefreshCw,
  FiFile,
  FiFolder,
  FiExternalLink,
  FiLogOut,
  FiHardDrive,
  FiAlertCircle,
} from 'react-icons/fi';
import toast from 'react-hot-toast';
import {
  isGoogleDriveConnected,
  requestGoogleAccessToken,
  revokeGoogleAccessToken,
  getStoredGoogleToken,
  getGoogleClientId,
  fetchGoogleClientId,
} from '../services/googleAuth';
import { opfsWorkerClient } from '../services/opfsWorkerClient';
import { db, getLocalUserId, makeClientId } from '../services/db';
import { readOPFSFile } from '../services/opfs';
import { filesApi } from '../services/api';
import { FileItem } from '../types';

interface DriveFile {
  id: string;
  name: string;
  mimeType: string;
  size?: string;
  modifiedTime?: string;
  iconLink?: string;
  webViewLink?: string;
}

interface GoogleDriveModalProps {
  isOpen: boolean;
  onClose: () => void;
  onImportComplete?: () => void;
}

export default function GoogleDriveModal({ isOpen, onClose, onImportComplete }: GoogleDriveModalProps) {
  const [isConnected, setIsConnected] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [activeTab, setActiveTab] = useState<'import' | 'export'>('import');
  const [driveFiles, setDriveFiles] = useState<DriveFile[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [localFiles, setLocalFiles] = useState<FileItem[]>([]);
  const [transferringId, setTransferringId] = useState<string | null>(null);
  const [transferProgress, setTransferProgress] = useState<number>(0);
  const [transferStatus, setTransferStatus] = useState<string>('');
  const [apiError, setApiError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      fetchGoogleClientId().catch(() => {});
      const connected = isGoogleDriveConnected();
      setIsConnected(connected);
      if (connected) {
        loadDriveFiles();
      }
      loadLocalFiles();
    }
  }, [isOpen]);

  const loadLocalFiles = async () => {
    try {
      const files = await db.files.filter(f => !f.isFolder && !f.deletedAt).toArray();
      setLocalFiles(files);
    } catch {}
  };

  const handleConnect = async () => {
    setIsLoading(true);
    setApiError(null);
    try {
      const currentClientId = await fetchGoogleClientId();
      if (!currentClientId) {
        toast.error('Google OAuth Client ID is not configured on the server. Please set GOOGLE_CLIENT_ID in your .env file.');
        setIsLoading(false);
        return;
      }

      await requestGoogleAccessToken(true);
      setIsConnected(true);
      toast.success('Connected to Google Drive');
      loadDriveFiles();
    } catch (err: any) {
      const msg = err?.message || '';
      toast.error(msg || 'Google Drive connection failed');
    } finally {
      setIsLoading(false);
    }
  };

  const handleDisconnect = async () => {
    await revokeGoogleAccessToken();
    setIsConnected(false);
    setDriveFiles([]);
    setApiError(null);
    toast.success('Disconnected from Google Drive');
  };

  const loadDriveFiles = async (query = '') => {
    const token = getStoredGoogleToken();
    if (!token) return;

    setIsLoading(true);
    setApiError(null);
    try {
      let q = "trashed = false and mimeType != 'application/vnd.google-apps.folder'";
      if (query.trim()) {
        q += ` and name contains '${query.trim()}'`;
      }

      const res = await fetch(
        `https://www.googleapis.com/drive/v3/files?pageSize=40&fields=files(id,name,mimeType,size,modifiedTime,iconLink,webViewLink)&q=${encodeURIComponent(q)}&orderBy=modifiedTime desc`,
        {
          headers: { Authorization: `Bearer ${token}` },
        }
      );

      if (res.status === 401) {
        // Token expired, refresh
        const freshToken = await requestGoogleAccessToken(true);
        const retryRes = await fetch(
          `https://www.googleapis.com/drive/v3/files?pageSize=40&fields=files(id,name,mimeType,size,modifiedTime,iconLink,webViewLink)&q=${encodeURIComponent(q)}&orderBy=modifiedTime desc`,
          {
            headers: { Authorization: `Bearer ${freshToken}` },
          }
        );
        const data = await retryRes.json();
        setDriveFiles(data.files || []);
        return;
      }

      const data = await res.json();
      if (res.status === 403) {
        const errorMsg = data?.error?.message || 'Access denied (403). Google Drive API might need to be enabled in Google Cloud Console.';
        setApiError(errorMsg);
        toast.error(errorMsg, { duration: 6000 });
        return;
      }

      setDriveFiles(data.files || []);
    } catch (err: any) {
      console.error('[GDrive] Failed to fetch files:', err);
      const msg = err?.message || 'Failed to load files from Google Drive';
      setApiError(msg);
      toast.error(msg);
    } finally {
      setIsLoading(false);
    }
  };

  const handleImportFile = async (driveFile: DriveFile) => {
    const destFileId = makeClientId();
    setTransferringId(driveFile.id);
    setTransferProgress(0);
    setTransferStatus(`Streaming ${driveFile.name} from Google Drive...`);

    try {
      const res = await opfsWorkerClient.importFromDrive(driveFile.id, destFileId, (pct) => {
        setTransferProgress(Math.round(pct * 0.7));
      });

      // Also upload to server so it becomes available in all folders & server file lists
      let serverFile: FileItem | null = null;
      try {
        const blob = await readOPFSFile(destFileId, driveFile.mimeType);
        if (blob && navigator.onLine) {
          setTransferStatus(`Syncing ${driveFile.name} with NexusCloud...`);
          const fileObj = new File([blob], driveFile.name, { type: driveFile.mimeType || 'application/octet-stream' });
          serverFile = await filesApi.upload(fileObj, undefined, (pct) => {
            setTransferProgress(70 + Math.round(pct * 0.3));
          });
        }
      } catch (uploadErr) {
        console.warn('[GDrive Import] Server upload failed, preserved in local OPFS:', uploadErr);
      }

      // Register file record in local IndexedDB
      const newFile: FileItem = serverFile || {
        id: destFileId,
        name: driveFile.name,
        originalName: driveFile.name,
        mimeType: driveFile.mimeType,
        size: res.size || Number(driveFile.size || 0),
        path: driveFile.name,
        folderId: null,
        userId: getLocalUserId() || 'local',
        isFolder: false,
        deletedAt: null,
        version: 1,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };

      await db.files.put(newFile);
      toast.success(`Successfully imported ${driveFile.name} into NexusCloud!`);
      if (onImportComplete) onImportComplete();
    } catch (err: any) {
      toast.error(`Import failed: ${err?.message || 'Unknown error'}`);
    } finally {
      setTransferringId(null);
      setTransferProgress(0);
      setTransferStatus('');
    }
  };

  const handleExportFile = async (file: FileItem) => {
    setTransferringId(file.id);
    setTransferProgress(0);
    setTransferStatus(`Streaming ${file.name} to Google Drive (Resumable)...`);

    try {
      const result = await opfsWorkerClient.exportToDrive(
        file.id,
        file.originalName || file.name,
        file.mimeType || 'application/octet-stream',
        undefined,
        (pct) => setTransferProgress(pct)
      );

      toast.success(`Exported ${file.name} to Google Drive!`);
      if (result.webViewLink) {
        window.open(result.webViewLink, '_blank');
      }
    } catch (err: any) {
      toast.error(`Export failed: ${err?.message || 'Unknown error'}`);
    } finally {
      setTransferringId(null);
      setTransferProgress(0);
      setTransferStatus('');
    }
  };

  const formatSize = (bytesStr?: string | number) => {
    const bytes = Number(bytesStr || 0);
    if (!bytes) return '—';
    if (bytes >= 1073741824) return (bytes / 1073741824).toFixed(2) + ' GB';
    if (bytes >= 1048576) return (bytes / 1048576).toFixed(1) + ' MB';
    if (bytes >= 1024) return (bytes / 1024).toFixed(1) + ' KB';
    return bytes + ' B';
  };

  const currentOrigin = typeof window !== 'undefined' ? window.location.origin : 'https://cloud.s2u.me';

  if (!isOpen) return null;

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-md">
        <motion.div
          initial={{ opacity: 0, scale: 0.95, y: 10 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 10 }}
          className="glass-strong border border-white/10 rounded-3xl w-full max-w-3xl overflow-hidden shadow-2xl flex flex-col max-h-[88vh]"
        >
          {/* Modal Header */}
          <div className="p-6 border-b border-white/5 flex items-center justify-between bg-gradient-to-r from-blue-500/10 via-transparent to-cyan/10">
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
                <h2 className="font-bold text-lg text-white flex items-center gap-2">
                  Google Drive Remote Peer
                  {isConnected ? (
                    <span className="text-[11px] px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 flex items-center gap-1 font-normal">
                      <FiCheckCircle size={10} /> Connected
                    </span>
                  ) : (
                    <span className="text-[11px] px-2 py-0.5 rounded-full bg-white/10 text-white/50 border border-white/10 font-normal">
                      Not Connected
                    </span>
                  )}
                </h2>
                <p className="text-xs text-fg-subtle">
                  Zero-RAM direct OPFS streaming synchronization
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              {isConnected && (
                <button
                  onClick={handleDisconnect}
                  className="p-2 rounded-xl glass hover:bg-red-500/20 text-white/50 hover:text-red-400 transition-colors"
                  title="Disconnect Google Drive"
                >
                  <FiLogOut size={16} />
                </button>
              )}
              <button aria-label="Close" title="Close"
                onClick={onClose}
                className="p-2 rounded-xl glass hover:bg-white/10 text-white/50 hover:text-white transition-colors"
              >
                <FiX size={18} />
              </button>
            </div>
          </div>

          {/* Modal Body */}
          {!isConnected ? (
            <div className="p-10 flex flex-col items-center justify-center text-center space-y-5">
              <div className="w-20 h-20 rounded-3xl bg-gradient-to-tr from-blue-500/20 to-cyan/20 border border-white/10 flex items-center justify-center text-4xl shadow-inner">
                <FiHardDrive className="text-cyan animate-pulse" />
              </div>
              <div className="max-w-md space-y-1.5">
                <h3 className="text-base font-semibold text-white">Connect Google Drive</h3>
                <p className="text-xs text-white/50 leading-relaxed">
                  Stream multi-gigabyte files directly between your Google Drive and local OPFS storage. Imports and exports execute inside dedicated Web Workers without consuming main-thread memory.
                </p>
              </div>

              <button
                onClick={handleConnect}
                disabled={isLoading}
                className="px-6 py-3 rounded-2xl bg-white text-gray-900 font-semibold text-sm hover:bg-gray-100 transition-all flex items-center gap-3 shadow-lg shadow-white/10 active:scale-95"
              >
                {isLoading ? (
                  <FiRefreshCw className="animate-spin text-blue-600" size={18} />
                ) : (
                  <svg className="w-5 h-5" viewBox="0 0 24 24">
                    <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
                    <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
                    <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"/>
                    <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"/>
                  </svg>
                )}
                Connect with Google Identity
              </button>
            </div>
          ) : (
            <div className="flex-1 flex flex-col overflow-hidden">
              {/* Navigation Tabs */}
              <div className="px-6 pt-4 flex items-center justify-between border-b border-white/5 bg-white/[0.02]">
                <div className="flex gap-2">
                  <button
                    onClick={() => setActiveTab('import')}
                    className={`px-4 py-2.5 rounded-t-xl text-xs font-semibold flex items-center gap-2 border-b-2 transition-all ${
                      activeTab === 'import'
                        ? 'border-cyan text-cyan bg-cyan/10'
                        : 'border-transparent text-white/50 hover:text-white'
                    }`}
                  >
                    <FiDownloadCloud size={14} /> Import from Drive ({driveFiles.length})
                  </button>
                  <button
                    onClick={() => setActiveTab('export')}
                    className={`px-4 py-2.5 rounded-t-xl text-xs font-semibold flex items-center gap-2 border-b-2 transition-all ${
                      activeTab === 'export'
                        ? 'border-cyan text-cyan bg-cyan/10'
                        : 'border-transparent text-white/50 hover:text-white'
                    }`}
                  >
                    <FiUploadCloud size={14} /> Export Local Files ({localFiles.length})
                  </button>
                </div>

                {activeTab === 'import' && (
                  <button
                    onClick={() => loadDriveFiles(searchQuery)}
                    disabled={isLoading}
                    className="p-2 rounded-xl glass hover:bg-white/10 text-white/50 hover:text-white transition-colors text-xs flex items-center gap-1"
                  >
                    <FiRefreshCw size={13} className={isLoading ? 'animate-spin' : ''} /> Refresh
                  </button>
                )}
              </div>

              {/* Live Streaming Transfer Banner */}
              {transferringId && (
                <div className="p-4 bg-cyan/10 border-b border-cyan/20 space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-cyan flex items-center gap-2">
                      <FiRefreshCw className="animate-spin" size={13} /> {transferStatus}
                    </span>
                    <span className="font-mono font-bold text-cyan">{transferProgress}%</span>
                  </div>
                  <div className="w-full h-1.5 rounded-full bg-white/10 overflow-hidden">
                    <div
                      className="h-full bg-gradient-to-r from-cyan to-blue-500 transition-all duration-300"
                      style={{ width: `${transferProgress}%` }}
                    />
                  </div>
                </div>
              )}

              {/* Tab 1: Import from Google Drive */}
              {activeTab === 'import' && (
                <div className="flex-1 flex flex-col overflow-hidden p-6 space-y-4">
                  {/* Search Bar */}
                  <div className="relative">
                    <FiSearch className="absolute left-3.5 top-1/2 -translate-y-1/2 text-fg-subtle" size={15} />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      onKeyDown={(e) => e.key === 'Enter' && loadDriveFiles(searchQuery)}
                      placeholder="Search Google Drive files... (Press Enter)"
                      className="w-full pl-10 pr-4 py-2 rounded-2xl glass text-xs text-white placeholder-white/50 outline-none focus:border-cyan/40"
                    />
                  </div>

                  {/* API Error / 403 Disabled Alert */}
                  {apiError && (
                    <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-amber-200 text-xs space-y-3">
                      <div className="flex items-start gap-2.5">
                        <FiAlertCircle size={18} className="text-amber-400 shrink-0 mt-0.5" />
                        <div className="space-y-1">
                          <p className="font-semibold text-white">Google Drive API Access Required</p>
                          <p className="text-white/70 leading-relaxed">{apiError}</p>
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-2 pt-1">
                        <a
                          href="https://console.cloud.google.com/apis/library/drive.googleapis.com"
                          target="_blank"
                          rel="noopener noreferrer"
                          className="px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-black font-semibold text-xs flex items-center gap-1.5 transition-colors shadow-sm"
                        >
                          Enable Google Drive API <FiExternalLink size={12} />
                        </a>
                        <button
                          onClick={() => loadDriveFiles(searchQuery)}
                          className="px-3 py-1.5 rounded-xl glass hover:bg-white/10 text-white text-xs flex items-center gap-1 transition-colors"
                        >
                          <FiRefreshCw size={12} /> Retry
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Drive Files List */}
                  <div className="flex-1 overflow-y-auto space-y-1.5 custom-scrollbar pr-1">
                    {isLoading && driveFiles.length === 0 ? (
                      <div className="py-12 flex flex-col items-center justify-center text-fg-subtle text-xs gap-2">
                        <FiRefreshCw className="animate-spin text-cyan" size={20} />
                        Loading Google Drive files...
                      </div>
                    ) : !apiError && driveFiles.length === 0 ? (
                      <div className="py-12 text-center text-fg-subtle text-xs">
                        No files found in Google Drive.
                      </div>
                    ) : (
                      driveFiles.map((file) => {
                        const isTransferring = transferringId === file.id;
                        return (
                          <div
                            key={file.id}
                            className="p-3 rounded-2xl glass hover:bg-white/10 transition-all flex items-center justify-between group"
                          >
                            <div className="flex items-center gap-3 overflow-hidden">
                              <div className="w-8 h-8 rounded-xl bg-white/5 flex items-center justify-center text-white/60 shrink-0">
                                <FiFile size={16} />
                              </div>
                              <div className="overflow-hidden">
                                <p className="text-xs font-medium text-white/90 truncate">{file.name}</p>
                                <p className="text-[11px] text-fg-subtle">
                                  {formatSize(file.size)} • {file.modifiedTime ? new Date(file.modifiedTime).toLocaleDateString() : ''}
                                </p>
                              </div>
                            </div>

                            <div className="flex items-center gap-2 shrink-0">
                              {file.webViewLink && (
                                <a
                                  href={file.webViewLink}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="p-2 rounded-xl glass hover:bg-white/10 text-fg-subtle hover:text-white transition-colors"
                                  title="View on Google Drive"
                                >
                                  <FiExternalLink size={13} />
                                </a>
                              )}
                              <button
                                onClick={() => handleImportFile(file)}
                                disabled={Boolean(transferringId)}
                                className={`px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-all ${
                                  isTransferring
                                    ? 'bg-cyan/20 text-cyan animate-pulse'
                                    : 'bg-cyan hover:bg-cyan/90 text-space shadow-sm'
                                }`}
                              >
                                <FiDownloadCloud size={13} />
                                {isTransferring ? 'Importing...' : 'Import to OPFS'}
                              </button>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              )}

              {/* Tab 2: Export Local Files to Google Drive */}
              {activeTab === 'export' && (
                <div className="flex-1 flex flex-col overflow-hidden p-6 space-y-4">
                  <div className="flex-1 overflow-y-auto space-y-1.5 custom-scrollbar pr-1">
                    {localFiles.length === 0 ? (
                      <div className="py-12 text-center text-fg-subtle text-xs">
                        No local files in drive. Upload or create files to export.
                      </div>
                    ) : (
                      localFiles.map((file) => {
                        const isTransferring = transferringId === file.id;
                        return (
                          <div
                            key={file.id}
                            className="p-3 rounded-2xl glass hover:bg-white/10 transition-all flex items-center justify-between group"
                          >
                            <div className="flex items-center gap-3 overflow-hidden">
                              <div className="w-8 h-8 rounded-xl bg-white/5 flex items-center justify-center text-cyan shrink-0">
                                <FiHardDrive size={16} />
                              </div>
                              <div className="overflow-hidden">
                                <p className="text-xs font-medium text-white/90 truncate">{file.originalName || file.name}</p>
                                <p className="text-[11px] text-fg-subtle">{formatSize(file.size)}</p>
                              </div>
                            </div>

                            <button
                              onClick={() => handleExportFile(file)}
                              disabled={Boolean(transferringId)}
                              className={`px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-all ${
                                isTransferring
                                  ? 'bg-cyan/20 text-cyan animate-pulse'
                                  : 'bg-gradient-to-r from-blue-500 to-cyan text-white shadow-sm hover:opacity-90'
                              }`}
                            >
                              <FiUploadCloud size={13} />
                              {isTransferring ? 'Exporting...' : 'Export to GDrive'}
                            </button>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              )}
            </div>
          )}
        </motion.div>
      </div>
    </AnimatePresence>
  );
}
