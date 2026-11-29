/**
 * Google Drive Move Dialog
 * Interactive folder tree browser for moving files across Google Drive directories.
 */

import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  FiX,
  FiFolder,
  FiFolderPlus,
  FiChevronRight,
  FiMove,
  FiRefreshCw,
  FiArrowLeft,
  FiCheck,
} from 'react-icons/fi';
import toast from 'react-hot-toast';
import { googleDriveApi, GoogleDriveItem } from '../services/googleDriveApi';

interface GoogleDriveMoveDialogProps {
  item: GoogleDriveItem | null;
  isOpen: boolean;
  onClose: () => void;
  onMoved: () => void;
}

interface BreadcrumbFolder {
  id: string;
  name: string;
}

export default function GoogleDriveMoveDialog({ item, isOpen, onClose, onMoved }: GoogleDriveMoveDialogProps) {
  const [currentFolderId, setCurrentFolderId] = useState<string | null>(null);
  const [breadcrumbs, setBreadcrumbs] = useState<BreadcrumbFolder[]>([{ id: 'root', name: 'My Drive' }]);
  const [folders, setFolders] = useState<GoogleDriveItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [isMoving, setIsMoving] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [showNewFolder, setShowNewFolder] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setCurrentFolderId('root');
      setBreadcrumbs([{ id: 'root', name: 'My Drive' }]);
      loadFolders('root');
    }
  }, [isOpen]);

  const loadFolders = async (folderId: string) => {
    setLoading(true);
    try {
      const items = await googleDriveApi.listFiles(folderId === 'root' ? null : folderId, '', 'folder');
      // Filter out the item itself if it's a folder
      setFolders(items.filter((f) => f.id !== item?.id));
    } catch (err: any) {
      toast.error('Failed to load folders');
    } finally {
      setLoading(false);
    }
  };

  const handleNavigate = (folder: GoogleDriveItem) => {
    setCurrentFolderId(folder.id);
    setBreadcrumbs((prev) => [...prev, { id: folder.id, name: folder.name }]);
    loadFolders(folder.id);
  };

  const handleBreadcrumbClick = (index: number) => {
    const target = breadcrumbs[index];
    setBreadcrumbs((prev) => prev.slice(0, index + 1));
    setCurrentFolderId(target.id);
    loadFolders(target.id);
  };

  const handleCreateFolder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newFolderName.trim()) return;
    try {
      const parentId = currentFolderId === 'root' ? null : currentFolderId;
      await googleDriveApi.createFolder(newFolderName.trim(), parentId);
      toast.success('Folder created');
      setNewFolderName('');
      setShowNewFolder(false);
      loadFolders(currentFolderId || 'root');
    } catch (err: any) {
      toast.error(err?.message || 'Failed to create folder');
    }
  };

  const handleMove = async () => {
    if (!item) return;
    setIsMoving(true);
    try {
      const targetFolderId = currentFolderId === 'root' ? 'root' : currentFolderId;
      const previousFolderId = item.parents?.[0];
      await googleDriveApi.moveFile(item.id, targetFolderId!, previousFolderId);
      toast.success(`Moved "${item.name}"`);
      onMoved();
      onClose();
    } catch (err: any) {
      toast.error(err?.message || 'Failed to move item');
    } finally {
      setIsMoving(false);
    }
  };

  if (!isOpen || !item) return null;

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-md">
        <motion.div
          initial={{ opacity: 0, scale: 0.95, y: 10 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 10 }}
          className="glass-strong border border-white/10 rounded-3xl w-full max-w-md overflow-hidden shadow-2xl flex flex-col"
        >
          {/* Header */}
          <div className="p-6 border-b border-white/5 flex items-center justify-between bg-gradient-to-r from-blue-500/10 via-transparent to-cyan/10">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-cyan/20 flex items-center justify-center text-cyan">
                <FiMove size={18} />
              </div>
              <div className="overflow-hidden">
                <h3 className="font-bold text-base text-white truncate">
                  Move "{item.name}"
                </h3>
                <p className="text-xs text-fg-subtle">Select destination folder</p>
              </div>
            </div>
            <button aria-label="Close" title="Close"
              onClick={onClose}
              className="p-2 rounded-xl glass hover:bg-white/10 text-white/50 hover:text-white transition-colors"
            >
              <FiX size={18} />
            </button>
          </div>

          {/* Breadcrumbs */}
          <div className="px-6 py-3 border-b border-white/5 bg-white/[0.02] flex items-center gap-1.5 overflow-x-auto custom-scrollbar text-xs">
            {breadcrumbs.map((crumb, idx) => (
              <React.Fragment key={crumb.id}>
                {idx > 0 && <FiChevronRight size={12} className="text-fg-subtle shrink-0" />}
                <button
                  onClick={() => handleBreadcrumbClick(idx)}
                  className={`hover:text-cyan transition-colors truncate max-w-[120px] ${
                    idx === breadcrumbs.length - 1 ? 'font-semibold text-cyan' : 'text-white/60'
                  }`}
                >
                  {crumb.name}
                </button>
              </React.Fragment>
            ))}
          </div>

          {/* Folder List */}
          <div className="p-4 flex-1 max-h-64 overflow-y-auto space-y-1 custom-scrollbar">
            {loading ? (
              <div className="py-12 flex flex-col items-center justify-center text-fg-subtle text-xs gap-2">
                <FiRefreshCw className="animate-spin text-cyan" size={18} />
                Loading folders...
              </div>
            ) : folders.length === 0 ? (
              <div className="py-10 text-center text-fg-subtle text-xs">
                No subfolders in this directory.
              </div>
            ) : (
              folders.map((folder) => (
                <div
                  key={folder.id}
                  onClick={() => handleNavigate(folder)}
                  className="p-2.5 rounded-xl glass hover:bg-white/10 cursor-pointer flex items-center justify-between group transition-all"
                >
                  <div className="flex items-center gap-2.5">
                    <FiFolder className="text-cyan group-hover:scale-110 transition-transform" size={16} />
                    <span className="text-xs font-medium text-white/90 truncate">{folder.name}</span>
                  </div>
                  <FiChevronRight size={14} className="text-fg-subtle group-hover:text-white transition-colors" />
                </div>
              ))
            )}
          </div>

          {/* New Folder Accordion */}
          {showNewFolder ? (
            <form onSubmit={handleCreateFolder} className="p-4 border-t border-white/5 flex gap-2 bg-white/[0.02]">
              <input
                type="text"
                value={newFolderName}
                onChange={(e) => setNewFolderName(e.target.value)}
                placeholder="New folder name..."
                autoFocus
                className="flex-1 px-3 py-1.5 rounded-xl glass text-xs text-white placeholder-white/50 outline-none focus:border-cyan/40"
              />
              <button
                type="submit"
                disabled={!newFolderName.trim()}
                className="px-3 py-1.5 rounded-xl bg-cyan text-space font-semibold text-xs hover:bg-cyan/90 transition-all"
              >
                Create
              </button>
              <button aria-label="Close" title="Close"
                type="button"
                onClick={() => setShowNewFolder(false)}
                className="p-1.5 rounded-xl glass text-fg-subtle hover:text-white"
              >
                <FiX size={14} />
              </button>
            </form>
          ) : (
            <div className="px-6 py-2 border-t border-white/5 flex justify-between items-center bg-white/[0.01]">
              <button
                onClick={() => setShowNewFolder(true)}
                className="text-xs text-cyan hover:underline flex items-center gap-1.5 font-medium"
              >
                <FiFolderPlus size={13} /> New Folder Here
              </button>
            </div>
          )}

          {/* Footer */}
          <div className="p-4 border-t border-white/5 bg-white/[0.02] flex items-center justify-between">
            <button
              onClick={onClose}
              className="px-4 py-2 rounded-xl glass hover:bg-white/10 text-white/50 hover:text-white text-xs transition-colors"
            >
              Cancel
            </button>
            <button
              onClick={handleMove}
              disabled={isMoving}
              className="px-5 py-2 rounded-xl bg-cyan text-space font-semibold text-xs hover:bg-cyan/90 transition-all flex items-center gap-1.5 shadow-sm"
            >
              {isMoving ? <FiRefreshCw className="animate-spin" size={13} /> : <FiCheck size={13} />}
              Move to "{breadcrumbs[breadcrumbs.length - 1].name}"
            </button>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
}
