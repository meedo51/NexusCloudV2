import { useState, useCallback, KeyboardEvent, MouseEvent as ReactMouseEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { createPortal } from 'react-dom';
import {
  FiDownload, FiTrash2, FiEdit2, FiShare2, FiInfo, FiMove, FiEye,
  FiArchive, FiCheckSquare, FiSquare, FiUnlock, FiStar, FiCode, FiEdit3,
  FiRefreshCw, FiFilm, FiMoreVertical,
} from 'react-icons/fi';
import { FileItem } from '../types';
import type { CachedFile } from '../services/db';
import * as offline from '../services/offlineOps';
import { filesApi } from '../services/api';
import toast from 'react-hot-toast';
import useFileActions from '../hooks/useFileActions';
import useTranscodeProgress from '../hooks/useTranscodeProgress';
import ContextMenu, { MenuItem } from './ContextMenu';
import ShareDialog from './ShareDialog';
import FilePreview from './FilePreview';
import MoveDialog from './MoveDialog';
import DetailsDialog from './DetailsDialog';
import FileIcon from './Icons/FileIcon';
import FolderIcon from './Icons/FolderIcon';
import { formatBytes } from './QuotaMeter';

export function formatFileDate(dateStr?: string): string {
  if (!dateStr) return '—';
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return '—';
  const sameYear = d.getFullYear() === new Date().getFullYear();
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', ...(sameYear ? {} : { year: 'numeric' }) });
}

function isArchive(mimeType: string | undefined, name: string): boolean {
  return Boolean(mimeType?.startsWith('application/zip')) || /\.(zip|rar|tar|gz|7z)$/i.test(name);
}

/** Column widths shared by the list header (Dashboard) and the list rows. */
export const LIST_COLS = {
  modified: 'w-28 hidden md:block',
  size: 'w-20 hidden sm:block text-right',
  actions: 'w-24 flex justify-end',
};

/* Hover-only controls stay visible on touch screens and when focused. */
const REVEAL = 'opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 [@media(hover:none)]:opacity-100';

interface FileCardProps {
  file: FileItem;
  /** grid = file card, tile = compact folder card, list = table row. */
  viewMode: 'grid' | 'list' | 'tile';
  onRefresh: () => void;
  onClick: () => void;
  selected?: boolean;
  onSelect?: (id: string, ctrl?: boolean) => void;
  selectionMode?: boolean;
  favorited?: boolean;
  /** Item shown in the details panel. */
  active?: boolean;
  onFocusItem?: (file: FileItem) => void;
}

export default function FileCard({ file, viewMode, onRefresh, onClick, selected, onSelect, selectionMode, favorited, active, onFocusItem }: FileCardProps) {
  const navigate = useNavigate();
  const cached = file as FileItem & Partial<CachedFile>;
  const syncPending = Boolean(cached.pending || cached.dirty);
  const displayName = file.originalName || file.name;
  const [showShare, setShowShare] = useState(false);
  const [showPreview, setShowPreview] = useState(false);
  const [showMove, setShowMove] = useState(false);
  const [showDetails, setShowDetails] = useState(false);
  const [isRenaming, setIsRenaming] = useState(false);
  const [newName, setNewName] = useState(displayName);
  const [isDeleting, setIsDeleting] = useState(false);
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number } | null>(null);
  const [isFav, setIsFav] = useState(favorited || false);
  const [imgError, setImgError] = useState(false);

  const { handleDoubleClick, openFile, handleDownload } = useFileActions({
    onFolderOpen: () => onClick(),
    onPreview: () => setShowPreview(true),
    onRefresh,
  });

  const isImage = file.mimeType?.startsWith('image/');
  const isVideo = file.mimeType?.startsWith('video/') ||
    Boolean(file.originalName && /\.(mkv|mov|avi|wmv|flv|webm|mp4|m4v)$/i.test(file.originalName));

  const { status: transcodeStatus, percent: transcodePercent } = useTranscodeProgress(file.id, file.transcodeStatus, onRefresh);
  const isTranscoding = isVideo && (transcodeStatus === 'pending' || transcodeStatus === 'processing');
  const isArchiveFile = isArchive(file.mimeType, file.name);
  const isEditable = !file.isFolder && (
    file.mimeType?.startsWith('text/') ||
    ['application/json', 'application/xml', 'application/javascript',
     'application/typescript', 'application/x-yaml', 'application/x-sh',
     'application/x-httpd-php', 'application/x-python'].includes(file.mimeType || '') ||
    /\.(js|ts|jsx|tsx|mjs|cjs|mts|cts|html|htm|css|scss|less|py|rb|go|rs|java|cpp|c|cs|php|md|json|xml|yaml|yml|sql|sh|bash|zsh|env|gitignore|svg|toml|ini|cfg|vue|svelte|tf|dockerfile|makefile|graphql|gql)$/i.test(file.name)
  );
  const isDocument = !file.isFolder && /\.(txt)$/i.test(file.name);
  const modified = file.updatedAt || file.createdAt;

  const startRename = () => { setNewName(displayName); setIsRenaming(true); };

  const handleRename = async () => {
    if (!newName.trim() || newName === displayName) { setIsRenaming(false); return; }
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

  const handleDownloadFile = () => handleDownload(file);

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
    try {
      const res = await filesApi.extract(file.id, file.folderId || undefined);
      toast.success(`Extracted ${res.files?.length || 0} entries`);
      onRefresh();
    } catch (err: any) {
      toast.error(err.response?.data?.error || 'Extraction failed');
    }
  };

  const handleToggleFavorite = async (e: ReactMouseEvent) => {
    e.stopPropagation();
    try {
      const res = await filesApi.toggleFavorite(file.id);
      setIsFav(res.favorited);
      toast.success(res.favorited ? 'Added to favorites' : 'Removed from favorites');
    } catch {
      toast.error('Failed to update favorite');
    }
  };

  const handleClick = (e: ReactMouseEvent) => {
    if (isRenaming) return;
    if (onSelect && (selectionMode || e.ctrlKey || e.metaKey)) {
      e.stopPropagation();
      onSelect(file.id, e.ctrlKey || e.metaKey);
    } else if (file.isFolder) {
      onClick();
    } else {
      onFocusItem?.(file);
    }
  };

  const onContextMenu = useCallback((e: ReactMouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setContextMenu({ x: e.clientX, y: e.clientY });
  }, []);

  const openMenuAt = (el: HTMLElement) => {
    const r = el.getBoundingClientRect();
    setContextMenu({ x: Math.max(8, r.right - 200), y: r.bottom + 4 });
  };

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.target !== e.currentTarget || isRenaming) return;
    if (e.key === 'Enter') { e.preventDefault(); openFile(file); }
    else if (e.key === ' ') { e.preventDefault(); if (selectionMode && onSelect) onSelect(file.id); else onFocusItem?.(file); }
    else if (e.key === 'F2') { e.preventDefault(); startRename(); }
    else if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) { e.preventDefault(); openMenuAt(e.currentTarget); }
  };

  const menuItems: MenuItem[] = file.isFolder
    ? [
        { id: 'open', label: 'Open folder', icon: <FolderIcon size="sm" />, onClick: () => openFile(file) },
        { id: 'rename', label: 'Rename', icon: <FiEdit2 size={14} />, shortcut: 'F2', onClick: startRename },
        { id: 'download-zip', label: 'Download as ZIP', icon: <FiArchive size={14} />, disabled: !offline.isOnline(), onClick: handleDownloadZip },
        { id: 'move', label: 'Move to…', icon: <FiMove size={14} />, onClick: () => setShowMove(true) },
        { id: 'share', label: 'Share', icon: <FiShare2 size={14} />, onClick: () => setShowShare(true) },
        { id: 'divider-1', label: '', icon: <></>, divider: true, onClick: () => {} },
        { id: 'details', label: 'Details', icon: <FiInfo size={14} />, onClick: () => setShowDetails(true) },
        { id: 'divider-2', label: '', icon: <></>, divider: true, onClick: () => {} },
        { id: 'delete', label: 'Delete', icon: <FiTrash2 size={14} />, danger: true, onClick: handleDelete },
      ]
    : [
        { id: 'open', label: 'Open', icon: <FiEye size={14} />, onClick: () => openFile(file) },
        { id: 'preview', label: 'Preview', icon: <FiEye size={14} />, shortcut: 'Space', disabled: !offline.isOnline(), onClick: () => setShowPreview(true) },
        { id: 'download', label: 'Download', icon: <FiDownload size={14} />, disabled: !offline.isOnline(), onClick: handleDownloadFile },
        ...(isEditable ? [{ id: 'edit', label: 'Open in editor', icon: <FiCode size={14} />, onClick: () => navigate(`/editor/${file.id}`) }] : []),
        ...(isDocument ? [{ id: 'doc-edit', label: 'Open in document editor', icon: <FiEdit3 size={14} />, onClick: () => navigate(`/document-editor/${file.id}`) }] : []),
        { id: 'rename', label: 'Rename', icon: <FiEdit2 size={14} />, shortcut: 'F2', onClick: startRename },
        { id: 'move', label: 'Move to…', icon: <FiMove size={14} />, onClick: () => setShowMove(true) },
        { id: 'share', label: 'Share', icon: <FiShare2 size={14} />, onClick: () => setShowShare(true) },
        ...(isArchiveFile ? [
          { id: 'extract', label: 'Extract here', icon: <FiUnlock size={14} />, disabled: !offline.isOnline(), onClick: handleExtract } as MenuItem,
        ] : []),
        { id: 'divider-1', label: '', icon: <></>, divider: true, onClick: () => {} },
        { id: 'details', label: 'Details', icon: <FiInfo size={14} />, onClick: () => setShowDetails(true) },
        { id: 'divider-2', label: '', icon: <></>, divider: true, onClick: () => {} },
        { id: 'delete', label: 'Delete', icon: <FiTrash2 size={14} />, danger: true, onClick: handleDelete },
      ];

  const renameInput = (
    <input
      autoFocus
      value={newName}
      aria-label="New name"
      onChange={e => setNewName(e.target.value)}
      onBlur={handleRename}
      onKeyDown={e => { if (e.key === 'Enter') handleRename(); if (e.key === 'Escape') setIsRenaming(false); }}
      className="bg-white/5 rounded px-2 py-1 text-sm w-full outline-none border border-cyan/30"
      onClick={e => e.stopPropagation()}
      onDoubleClick={e => e.stopPropagation()}
    />
  );

  const pendingBadge = syncPending && !isTranscoding && (
    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-cyan/15 text-cyan text-[11px]">
      <FiRefreshCw size={9} aria-hidden /> pending
    </span>
  );

  const starButton = (extra = '') => (
    <button
      type="button"
      aria-label={isFav ? 'Remove from favorites' : 'Add to favorites'}
      aria-pressed={isFav}
      title={isFav ? 'Remove from favorites' : 'Add to favorites'}
      onClick={handleToggleFavorite}
      className={`p-1.5 rounded-lg transition-colors hover:bg-white/10 ${isFav ? '' : REVEAL} ${extra}`}
    >
      <FiStar size={14} className={isFav ? 'text-yellow fill-yellow' : 'text-fg-muted'} />
    </button>
  );

  const moreButton = (extra = '') => (
    <button
      type="button"
      aria-label={`More actions for ${displayName}`}
      aria-haspopup="menu"
      title="More actions"
      onClick={e => { e.stopPropagation(); openMenuAt(e.currentTarget); }}
      onDoubleClick={e => e.stopPropagation()}
      className={`p-1.5 rounded-lg text-fg-muted hover:text-white hover:bg-white/10 transition-colors ${extra}`}
    >
      <FiMoreVertical size={16} />
    </button>
  );

  const checkbox = selectionMode && (
    <span className="flex-shrink-0" aria-hidden>
      {selected ? <FiCheckSquare size={18} className="text-cyan" /> : <FiSquare size={18} className="text-fg-subtle" />}
    </span>
  );

  const thumb = (small: boolean) => {
    const cls = small ? 'w-full h-full object-cover rounded-lg' : 'w-full h-full object-cover';
    if (isImage && file.path && !imgError) {
      return (
        <img
          // Small server-made thumbnail; falls back to the full image, then the offline copy.
          src={`/api/thumbnail/${file.id}?size=small`}
          alt=""
          loading="lazy"
          decoding="async"
          className={cls}
          onError={(e) => {
            const target = e.currentTarget;
            if (target.src.includes('/api/thumbnail/')) target.src = `/api/files/${file.id}/raw`;
            else if (!target.src.includes('/_opfs_stream/')) target.src = `/_opfs_stream/${file.id}`;
            else setImgError(true);
          }}
        />
      );
    }
    if (isVideo && (file.thumbnailPath || transcodeStatus === 'ready') && !imgError) {
      return <img src={`/api/thumbnail/${file.id}`} alt="" loading="lazy" className={cls} onError={() => setImgError(true)} />;
    }
    if (file.isFolder) return <FolderIcon size={small ? 'md' : 'xl'} color="code" />;
    return <FileIcon filename={displayName} mime={file.mimeType} size={small ? 'md' : 'xl'} />;
  };

  const ring = selected ? 'ring-2 ring-cyan/60 bg-cyan/5' : active ? 'ring-1 ring-cyan/40' : '';
  const common = {
    tabIndex: 0,
    'aria-label': `${displayName}${file.isFolder ? ', folder' : ''}${selected ? ', selected' : ''}`,
    onClick: handleClick,
    onDoubleClick: (e: ReactMouseEvent) => { if (!isRenaming) handleDoubleClick(file, e); },
    onContextMenu,
    onKeyDown,
  };

  let body: JSX.Element;
  if (viewMode === 'list') {
    body = (
      <div {...common} className={`group flex items-center gap-3 px-3 sm:px-4 py-2 cursor-pointer select-none transition-colors hover:bg-white/[0.04] focus-visible:bg-white/[0.06] ${ring}`}>
        {checkbox}
        <div className="w-9 h-9 rounded-lg flex items-center justify-center flex-shrink-0 overflow-hidden bg-white/5">{thumb(true)}</div>
        <div className="flex-1 min-w-0">
          {isRenaming ? renameInput : (
            <p className="text-sm font-medium text-fg truncate flex items-center gap-2">
              <span className="truncate">{displayName}</span>
              {isFav && <FiStar size={12} className="text-yellow fill-yellow flex-shrink-0" aria-label="Favorite" />}
            </p>
          )}
          <p className="text-xs text-fg-subtle flex items-center gap-2 sm:hidden">
            {file.isFolder ? 'Folder' : formatBytes(file.size)} · {formatFileDate(modified)} {pendingBadge}
          </p>
          {isTranscoding && (
            <p className="text-[11px] text-cyan flex items-center gap-1.5 mt-0.5">
              <FiFilm size={10} className="animate-spin" aria-hidden />
              {transcodeStatus === 'pending' ? 'Queued for optimisation' : `Optimising ${transcodePercent}%`}
            </p>
          )}
        </div>
        <span className="hidden sm:inline-flex">{pendingBadge}</span>
        <span className={`${LIST_COLS.modified} text-xs text-fg-muted`}>{formatFileDate(modified)}</span>
        <span className={`${LIST_COLS.size} text-xs text-fg-muted`}>{file.isFolder ? '—' : formatBytes(file.size)}</span>
        <div className={LIST_COLS.actions} onClick={e => e.stopPropagation()}>
          {!selectionMode && (
            <>
              {!file.isFolder && (
                <button type="button" onClick={handleDownloadFile} className={`p-1.5 rounded-lg text-fg-muted hover:text-white hover:bg-white/10 ${REVEAL}`} aria-label={`Download ${displayName}`} title="Download">
                  <FiDownload size={15} />
                </button>
              )}
              <button type="button" onClick={() => setShowShare(true)} className={`p-1.5 rounded-lg text-fg-muted hover:text-white hover:bg-white/10 ${REVEAL}`} aria-label={`Share ${displayName}`} title="Share">
                <FiShare2 size={15} />
              </button>
              {moreButton()}
            </>
          )}
        </div>
      </div>
    );
  } else if (viewMode === 'tile') {
    body = (
      <div {...common} className={`group glass-card rounded-xl pl-3 pr-1.5 py-2.5 flex items-center gap-3 cursor-pointer select-none transition-colors ${ring}`}>
        {checkbox}
        <FolderIcon size="md" color="code" />
        <div className="flex-1 min-w-0">
          {isRenaming ? renameInput : <p className="text-sm font-medium text-fg truncate">{displayName}</p>}
          {pendingBadge}
        </div>
        {!selectionMode && (
          <div className="flex items-center" onClick={e => e.stopPropagation()}>
            {starButton()}
            {moreButton()}
          </div>
        )}
      </div>
    );
  } else {
    body = (
      <div {...common} className={`group glass-card rounded-2xl overflow-hidden cursor-pointer select-none transition-all hover:-translate-y-0.5 ${ring}`}>
        <div className={`relative aspect-[4/3] flex items-center justify-center ${isImage ? 'bg-space' : 'bg-white/[0.03]'}`}>
          {isTranscoding && (
            <div className="absolute inset-0 bg-space/90 backdrop-blur-sm z-20 flex flex-col items-center justify-center p-3 text-center">
              <div className="w-8 h-8 mb-2 rounded-full border-2 border-cyan/20 border-t-cyan animate-spin" />
              <span className="text-[11px] font-semibold text-cyan">
                {transcodeStatus === 'pending' ? 'Queued for optimisation' : `Optimising… ${transcodePercent}%`}
              </span>
              <div className="w-full bg-white/10 rounded-full h-1.5 mt-2.5 overflow-hidden">
                <div className="bg-cyan h-full transition-all duration-300 rounded-full" style={{ width: `${Math.max(5, transcodePercent)}%` }} />
              </div>
            </div>
          )}
          {thumb(false)}
          <div className="absolute top-1.5 left-1.5 z-10 rounded-lg bg-space/70" onClick={e => e.stopPropagation()}>
            {!selectionMode && starButton()}
          </div>
          <div className="absolute top-1.5 right-1.5 z-10">
            {selectionMode
              ? <span className="block p-1 rounded-md bg-space/70">{checkbox}</span>
              : <div className="rounded-lg bg-space/70" onClick={e => e.stopPropagation()}>{moreButton(REVEAL)}</div>}
          </div>
        </div>
        <div className="px-3 py-2.5">
          {isRenaming ? renameInput : <p className="text-sm font-medium text-fg truncate" title={displayName}>{displayName}</p>}
          <p className="text-xs text-fg-subtle mt-0.5 flex items-center gap-1.5">
            <span>{formatBytes(file.size)}</span><span aria-hidden>·</span><span>{formatFileDate(modified)}</span>
            {pendingBadge}
          </p>
        </div>
      </div>
    );
  }

  return (
    <>
      {body}
      {isDeleting && <span className="sr-only" role="status">Deleting…</span>}
      {showShare && <ShareDialog fileId={file.id} fileName={displayName} isFolder={file.isFolder} onClose={() => setShowShare(false)} />}
      {showPreview && createPortal(<FilePreview file={file} onClose={() => setShowPreview(false)} />, document.body)}
      {showMove && <MoveDialog fileId={file.id} fileName={displayName} currentFolderId={file.folderId} onClose={() => setShowMove(false)} onMoved={onRefresh} />}
      {showDetails && <DetailsDialog fileId={file.id} onClose={() => setShowDetails(false)} />}
      {contextMenu && <ContextMenu x={contextMenu.x} y={contextMenu.y} items={menuItems} onClose={() => setContextMenu(null)} />}
    </>
  );
}
