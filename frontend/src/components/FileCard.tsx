import { useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { createPortal } from 'react-dom';
import { motion } from 'framer-motion';
import {
  FiDownload, FiTrash2, FiEdit2, FiShare2, FiInfo, FiMove, FiEye,
  FiArchive, FiCheckSquare, FiSquare, FiUnlock, FiStar, FiCode, FiEdit3,
  FiRefreshCw,
} from 'react-icons/fi';
import { FileItem } from '../types';
import type { CachedFile } from '../services/db';
import * as offline from '../services/offlineOps';
import { filesApi } from '../services/api';
import toast from 'react-hot-toast';
import ContextMenu, { MenuItem } from './ContextMenu';
import ShareDialog from './ShareDialog';
import FilePreview from './FilePreview';
import MoveDialog from './MoveDialog';
import DetailsDialog from './DetailsDialog';
import FileIcon from './Icons/FileIcon';
import FolderIcon from './Icons/FolderIcon';

function formatSize(bytes: number): string {
  if (bytes === 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + ' ' + sizes[i];
}

function formatDate(dateStr: string): string {
  return new Date(dateStr).toLocaleDateString('en-US', {
    month: 'short', day: 'numeric', year: 'numeric',
  });
}

function getFileIcon(mimeType: string | undefined) {
  return null;
}

function isArchive(mimeType: string | undefined, name: string): boolean {
  return mimeType?.startsWith('application/zip') ||
    name.endsWith('.zip') || name.endsWith('.rar') ||
    name.endsWith('.tar') || name.endsWith('.gz') ||
    name.endsWith('.7z');
}

interface FileCardProps {
  file: FileItem;
  viewMode: 'grid' | 'list';
  onRefresh: () => void;
  onClick: () => void;
  selected?: boolean;
  onSelect?: (id: string, ctrl?: boolean) => void;
  selectionMode?: boolean;
  favorited?: boolean;
}

export default function FileCard({ file, viewMode, onRefresh, onClick, selected, onSelect, selectionMode, favorited }: FileCardProps) {
  const navigate = useNavigate();
  const cached = file as FileItem & Partial<CachedFile>;
  const syncPending = Boolean(cached.pending || cached.dirty);
  const [showShare, setShowShare] = useState(false);
  const [showPreview, setShowPreview] = useState(false);
  const [showMove, setShowMove] = useState(false);
  const [showDetails, setShowDetails] = useState(false);
  const [isRenaming, setIsRenaming] = useState(false);
  const [newName, setNewName] = useState(file.originalName || file.name);
  const [isDeleting, setIsDeleting] = useState(false);
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number } | null>(null);
  const [isExtracting, setIsExtracting] = useState(false);
  const [isFav, setIsFav] = useState(favorited || false);

  const isImage = file.mimeType?.startsWith('image/');
  const isPreviewable = file.mimeType?.startsWith('image/') ||
    file.mimeType === 'application/pdf' ||
    file.mimeType?.startsWith('text/');
  const isArchiveFile = isArchive(file.mimeType, file.name);
  const isEditable = !file.isFolder && (
    file.mimeType?.startsWith('text/') ||
    ['application/json', 'application/xml', 'application/javascript',
     'application/typescript', 'application/x-yaml', 'application/x-sh',
     'application/x-httpd-php', 'application/x-python'].includes(file.mimeType || '') ||
    /\.(js|ts|jsx|tsx|mjs|cjs|mts|cts|html|htm|css|scss|less|py|rb|go|rs|java|cpp|c|cs|php|md|json|xml|yaml|yml|sql|sh|bash|zsh|env|gitignore|svg|toml|ini|cfg|vue|svelte|tf|dockerfile|makefile|graphql|gql)$/i.test(file.name)
  );

  const isDocument = !file.isFolder && /\.(txt)$/i.test(file.name);

  const handleRename = async () => {
    if (!newName.trim() || newName === (file.originalName || file.name)) {
      setIsRenaming(false);
      return;
    }
    try {
      await offline.rename(file.id, newName.trim());
      toast.success(syncPending ? 'Rename queued for sync' : 'Renamed');
      setIsRenaming(false);
      onRefresh();
    } catch {
      toast.error('Failed to rename');
    }
  };

  const handleDelete = async () => {
    setIsDeleting(true);
    try {
      await offline.softDelete(file.id);
      toast.success('Moved to trash');
      onRefresh();
    } catch {
      toast.error('Failed to delete');
    }
    setIsDeleting(false);
  };

  const handleDownload = async () => {
    try {
      const blob = await filesApi.download(file.id);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = file.originalName;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      toast.error('Download failed');
    }
  };

  const handleDownloadZip = async () => {
    try {
      const blob = await filesApi.downloadZip(file.id);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${file.name}.zip`;
      a.click();
      URL.revokeObjectURL(url);
      toast.success('Folder downloaded as zip');
    } catch {
      toast.error('Failed to create zip');
    }
  };

  const handleExtract = async () => {
    setIsExtracting(true);
    try {
      const res = await filesApi.extract(file.id, file.folderId || undefined);
      toast.success(`Extracted ${res.files?.length || 0} entries`);
      onRefresh();
    } catch (err: any) {
      toast.error(err.response?.data?.error || 'Extraction failed');
    }
    setIsExtracting(false);
  };

  const handleToggleFavorite = async (e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      const res = await filesApi.toggleFavorite(file.id);
      setIsFav(res.favorited);
      toast.success(res.favorited ? 'Added to favorites' : 'Removed from favorites');
    } catch {
      toast.error('Failed to update favorite');
    }
  };

  const handleClick = () => {
    if (selectionMode && onSelect) {
      onSelect(file.id);
    } else if (file.isFolder) {
      onClick();
    }
  };

  const onContextMenu = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setContextMenu({ x: e.clientX, y: e.clientY });
  }, []);

  const menuItems: MenuItem[] = file.isFolder
    ? [
        { id: 'rename', label: 'Rename', icon: <FiEdit2 size={14} />, shortcut: 'F2', onClick: () => { setNewName(file.originalName || file.name); setIsRenaming(true); } },
        { id: 'download-zip', label: 'Download as ZIP', icon: <FiArchive size={14} />, disabled: !offline.isOnline(), onClick: handleDownloadZip },
        { id: 'move', label: 'Move to...', icon: <FiMove size={14} />, onClick: () => setShowMove(true) },
        { id: 'share', label: 'Share', icon: <FiShare2 size={14} />, onClick: () => setShowShare(true) },
        { id: 'divider-1', label: '', icon: <></>, divider: true, onClick: () => {} },
        { id: 'details', label: 'Details', icon: <FiInfo size={14} />, onClick: () => setShowDetails(true) },
        { id: 'divider-2', label: '', icon: <></>, divider: true, onClick: () => {} },
        { id: 'delete', label: 'Delete', icon: <FiTrash2 size={14} />, danger: true, onClick: handleDelete },
      ]
    : [
        { id: 'preview', label: 'Preview', icon: <FiEye size={14} />, shortcut: 'Space', disabled: !offline.isOnline(), onClick: () => setShowPreview(true) },
        { id: 'download', label: 'Download', icon: <FiDownload size={14} />, disabled: !offline.isOnline(), onClick: handleDownload },
        ...(isEditable ? [{ id: 'edit', label: 'Open in Editor', icon: <FiCode size={14} />, onClick: () => navigate(`/editor/${file.id}`) }] : []),
        ...(isDocument ? [{ id: 'doc-edit', label: 'Open in Document Editor', icon: <FiEdit3 size={14} />, onClick: () => navigate(`/document-editor/${file.id}`) }] : []),
        { id: 'rename', label: 'Rename', icon: <FiEdit2 size={14} />, shortcut: 'F2', onClick: () => { setNewName(file.originalName || file.name); setIsRenaming(true); } },
        { id: 'move', label: 'Move to...', icon: <FiMove size={14} />, onClick: () => setShowMove(true) },
        { id: 'share', label: 'Share', icon: <FiShare2 size={14} />, onClick: () => setShowShare(true) },
        ...(isArchiveFile ? [
          { id: 'extract', label: 'Extract here', icon: <FiUnlock size={14} />, disabled: !offline.isOnline(), onClick: handleExtract } as MenuItem,
        ] : []),
        { id: 'divider-1', label: '', icon: <></>, divider: true, onClick: () => {} },
        { id: 'details', label: 'Details', icon: <FiInfo size={14} />, onClick: () => setShowDetails(true) },
        { id: 'divider-2', label: '', icon: <></>, divider: true, onClick: () => {} },
        { id: 'delete', label: 'Delete', icon: <FiTrash2 size={14} />, danger: true, onClick: handleDelete },
      ];

  const cardContent = (
    <>
      <div className={`relative aspect-[4/3] flex items-center justify-center
        ${file.isFolder ? 'bg-cyan/5' : isImage ? 'bg-space' : 'bg-white/5'}`}>
        {isImage && file.path ? (
          <img src={`/uploads/${file.path.split('uploads/')[1] || file.name}`} alt="" className="w-full h-full object-cover" />
        ) : file.isFolder ? (
          <FolderIcon size="xl" color="code" />
        ) : (
          <FileIcon filename={file.originalName || file.name} mime={file.mimeType} size="xl" />
        )}

        <button
          onClick={handleToggleFavorite}
          className="absolute top-2 left-2 z-10 p-1.5 rounded-lg bg-space/60 hover:bg-space/80 transition-colors"
        >
          <FiStar size={14} className={isFav ? 'text-yellow fill-yellow' : 'text-white/40'} />
        </button>

        {selectionMode && (
          <div className="absolute top-2 right-2 z-10" onClick={e => e.stopPropagation()}>
            {selected ? <FiCheckSquare size={20} className="text-cyan" /> : <FiSquare size={20} className="text-white/40" />}
          </div>
        )}

        {!selectionMode && (
          <div className="absolute top-2 right-2 flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity" onClick={e => e.stopPropagation()}>
            {file.isFolder ? (
              <button onClick={handleDownloadZip} className="p-2 rounded-lg bg-space/80 hover:bg-space text-cyan/80 hover:text-cyan transition-colors" title="Download as ZIP">
                <FiArchive size={14} />
              </button>
            ) : (
              <>
                {isDocument && (
                  <button onClick={() => navigate(`/document-editor/${file.id}`)} className="p-2 rounded-lg bg-space/80 hover:bg-space text-cyan/80 hover:text-cyan transition-colors" title="Open in Document Editor">
                    <FiEdit3 size={14} />
                  </button>
                )}
                {isEditable && !isDocument && (
                  <button onClick={() => navigate(`/editor/${file.id}`)} className="p-2 rounded-lg bg-space/80 hover:bg-space text-cyan/80 hover:text-cyan transition-colors" title="Open in Editor">
                    <FiCode size={14} />
                  </button>
                )}
                <button onClick={handleDownload} className="p-2 rounded-lg bg-space/80 hover:bg-space text-cyan/80 hover:text-cyan transition-colors" title="Download">
                  <FiDownload size={14} />
                </button>
              </>
            )}
            <button onClick={() => setShowShare(true)} className="p-2 rounded-lg bg-space/80 hover:bg-space text-cyan/80 hover:text-cyan transition-colors" title="Share">
              <FiShare2 size={14} />
            </button>
            <button onClick={handleDelete} disabled={isDeleting} className="p-2 rounded-lg bg-space/80 hover:bg-space text-coral/80 hover:text-coral transition-colors" title="Delete">
              <FiTrash2 size={14} />
            </button>
          </div>
        )}
      </div>

      <div className="p-3">
        {isRenaming ? (
          <input
            autoFocus
            value={newName}
            onChange={e => setNewName(e.target.value)}
            onBlur={handleRename}
            onKeyDown={e => e.key === 'Enter' && handleRename()}
            className="bg-white/5 rounded px-2 py-1 text-sm w-full outline-none border border-cyan/30"
            onClick={e => e.stopPropagation()}
          />
        ) : (
          <p className="text-sm font-medium truncate" onDoubleClick={() => { if (!selectionMode) { setIsRenaming(true); setNewName(file.originalName || file.name); } }}>
            {file.originalName || file.name}
          </p>
        )}
        <p className="text-xs text-white/40 mt-1">
          {file.isFolder ? 'Folder' : formatSize(file.size)}
        </p>
        <p className="text-xs text-white/30 flex items-center gap-1">
          {formatDate(file.createdAt)}
          {syncPending && (
            <span className="inline-flex items-center gap-1 ml-1 px-1.5 py-0.5 rounded-full bg-cyan/15 text-cyan/90">
              <FiRefreshCw size={9} /> pending
            </span>
          )}
        </p>
      </div>
    </>
  );

  if (viewMode === 'list') {
    return (
      <>
        <motion.div
          layout
          initial={{ opacity: 0, x: -10 }}
          animate={{ opacity: 1, x: 0 }}
          className={`glass-card rounded-xl px-4 py-3 flex items-center gap-4 group cursor-pointer select-none transition-all ${
            selected ? 'ring-1 ring-cyan/40 bg-cyan/5' : ''
          }`}
          onClick={handleClick}
          onContextMenu={onContextMenu}
        >
          {selectionMode && (
            <div onClick={e => e.stopPropagation()} className="flex-shrink-0">
              {selected ? <FiCheckSquare size={18} className="text-cyan" /> : <FiSquare size={18} className="text-white/30" />}
            </div>
          )}
          <button onClick={handleToggleFavorite} className="p-1 flex-shrink-0">
            <FiStar size={14} className={isFav ? 'text-yellow fill-yellow' : 'text-white/20 hover:text-white/40'} />
          </button>
          <div className={`w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0
            ${file.isFolder ? 'bg-cyan/10' : isImage ? 'bg-coral/10' : 'bg-white/5'}`}>
            {isImage && file.path ? (
              <img src={`/uploads/${file.path.split('uploads/')[1] || file.name}`} alt="" className="w-full h-full object-cover rounded-xl" />
            ) : file.isFolder ? (
              <FolderIcon size="md" color="code" />
            ) : (
              <FileIcon filename={file.originalName || file.name} mime={file.mimeType} size="md" />
            )}
          </div>
          <div className="flex-1 min-w-0">
            {isRenaming ? (
              <input
                autoFocus
                value={newName}
                onChange={e => setNewName(e.target.value)}
                onBlur={handleRename}
                onKeyDown={e => e.key === 'Enter' && handleRename()}
                className="bg-white/5 rounded px-2 py-1 text-sm w-full outline-none border border-cyan/30"
                onClick={e => e.stopPropagation()}
              />
            ) : (
              <p className="text-sm font-medium truncate">{file.originalName || file.name}</p>
            )}
            <p className="text-xs text-white/40 mt-0.5 flex items-center gap-1">
              {file.isFolder ? 'Folder' : formatSize(file.size)} &middot; {formatDate(file.createdAt)}
              {syncPending && (
                <span className="inline-flex items-center gap-1 ml-1 px-1.5 py-0.5 rounded-full bg-cyan/15 text-cyan/90">
                  <FiRefreshCw size={9} /> pending
                </span>
              )}
            </p>
          </div>
          {!selectionMode && (
            <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity" onClick={e => e.stopPropagation()}>
              {file.isFolder ? (
                <button onClick={handleDownloadZip} className="p-2 rounded-lg hover:bg-white/5 text-white/40 hover:text-cyan transition-colors" title="Download as ZIP">
                  <FiArchive size={16} />
                </button>
              ) : (
                <>
                  {isDocument && (
                    <button onClick={() => navigate(`/document-editor/${file.id}`)} className="p-2 rounded-lg hover:bg-white/5 text-white/40 hover:text-cyan transition-colors" title="Open in Document Editor">
                      <FiEdit3 size={16} />
                    </button>
                  )}
                  {isEditable && !isDocument && (
                    <button onClick={() => navigate(`/editor/${file.id}`)} className="p-2 rounded-lg hover:bg-white/5 text-white/40 hover:text-cyan transition-colors" title="Open in Editor">
                      <FiCode size={16} />
                    </button>
                  )}
                  <button onClick={handleDownload} className="p-2 rounded-lg hover:bg-white/5 text-white/40 hover:text-cyan transition-colors" title="Download">
                    <FiDownload size={16} />
                  </button>
                </>
              )}
              {!file.isFolder && (
                <button onClick={() => setShowShare(true)} className="p-2 rounded-lg hover:bg-white/5 text-white/40 hover:text-cyan transition-colors" title="Share">
                  <FiShare2 size={16} />
                </button>
              )}
              <button onClick={() => { setShowMove(true); }} className="p-2 rounded-lg hover:bg-white/5 text-white/40 hover:text-cyan transition-colors" title="Move">
                <FiMove size={16} />
              </button>
              <button onClick={() => { setIsRenaming(true); setNewName(file.originalName || file.name); }} className="p-2 rounded-lg hover:bg-white/5 text-white/40 hover:text-cyan transition-colors" title="Rename">
                <FiEdit2 size={16} />
              </button>
              <button onClick={handleDelete} disabled={isDeleting} className="p-2 rounded-lg hover:bg-white/5 text-white/40 hover:text-coral transition-colors" title="Delete">
                <FiTrash2 size={16} />
              </button>
            </div>
          )}
        </motion.div>
        {showShare && <ShareDialog fileId={file.id} fileName={file.originalName || file.name} isFolder={file.isFolder} onClose={() => setShowShare(false)} />}
        {showPreview && createPortal(<FilePreview file={file} onClose={() => setShowPreview(false)} />, document.body)}
        {showMove && <MoveDialog fileId={file.id} fileName={file.originalName || file.name} currentFolderId={file.folderId} onClose={() => setShowMove(false)} onMoved={onRefresh} />}
        {showDetails && <DetailsDialog fileId={file.id} onClose={() => setShowDetails(false)} />}
        {contextMenu && <ContextMenu x={contextMenu.x} y={contextMenu.y} items={menuItems} onClose={() => setContextMenu(null)} />}
      </>
    );
  }

  return (
    <>
      <motion.div
        layout
        initial={{ opacity: 0, scale: 0.9 }}
        animate={{ opacity: 1, scale: 1 }}
        whileHover={{ y: -4 }}
        className={`glass-card rounded-2xl overflow-hidden group cursor-pointer select-none transition-all ${
          selected ? 'ring-1 ring-cyan/40 bg-cyan/5' : ''
        }`}
        onClick={handleClick}
        onContextMenu={onContextMenu}
      >
        {cardContent}
      </motion.div>
      {showShare && <ShareDialog fileId={file.id} fileName={file.originalName || file.name} isFolder={file.isFolder} onClose={() => setShowShare(false)} />}
      {showPreview && createPortal(<FilePreview file={file} onClose={() => setShowPreview(false)} />, document.body)}
      {showMove && <MoveDialog fileId={file.id} fileName={file.originalName || file.name} currentFolderId={file.folderId} onClose={() => setShowMove(false)} onMoved={onRefresh} />}
      {showDetails && <DetailsDialog fileId={file.id} onClose={() => setShowDetails(false)} />}
      {contextMenu && <ContextMenu x={contextMenu.x} y={contextMenu.y} items={menuItems} onClose={() => setContextMenu(null)} />}
    </>
  );
}
