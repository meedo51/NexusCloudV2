import { useState, useEffect, useCallback, useRef, useMemo, DragEvent } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  FiGrid, FiList, FiSearch, FiArrowLeft, FiFolderPlus, FiFilter,
  FiFilePlus, FiUpload, FiInfo, FiCheckSquare, FiSquare,
  FiArchive, FiTrash2, FiMove, FiX, FiCopy, FiClipboard, FiArrowUp, FiArrowDown, FiSidebar,
} from 'react-icons/fi';
import { filesApi } from '../services/api';
import * as offline from '../services/offlineOps';
import { getCachedFiles } from '../services/sync';
import { useSync } from '../hooks/useSync';
import { FileItem } from '../types';
import FileCard, { LIST_COLS } from '../components/FileCard';
import DetailsPanel from '../components/DetailsPanel';
import UploadZone from '../components/UploadZone';
import ContextMenu, { MenuItem } from '../components/ContextMenu';
import DetailsDialog from '../components/DetailsDialog';
import MoveDialog from '../components/MoveDialog';
import Breadcrumbs from '../components/Breadcrumbs';
import PullToRefresh from '../components/PullToRefresh';
import GoogleDriveModal from '../components/GoogleDriveModal';
import StorageCapacityIndicator from '../components/StorageCapacityIndicator';
import { useStorageQuota } from '../hooks/useStorageQuota';
import NewMenu from '../components/NewMenu';
import { Page, PageHeader, IconButton, Button } from '../components/ui';
import { FOCUS_SEARCH_EVENT } from '../components/TopBar';
import toast from 'react-hot-toast';

type SortKey = 'name' | 'modified' | 'size';
const DRAG_TYPE = 'application/x-nexuscloud-ids';
const pref = {
  get<T extends string>(k: string, fallback: T): T { try { return (localStorage.getItem(`nc.files.${k}`) as T) || fallback; } catch { return fallback; } },
  set(k: string, v: string) { try { localStorage.setItem(`nc.files.${k}`, v); } catch { /* private mode */ } },
};
const nameOf = (f: FileItem) => f.originalName || f.name || '';

export default function Dashboard() {
  const { folderId } = useParams();
  const navigate = useNavigate();
  const { pendingCount, syncing } = useSync();
  const [files, setFiles] = useState<FileItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [viewMode, setViewModeState] = useState<'grid' | 'list'>(() => pref.get('view', 'grid'));
  const setViewMode = (v: 'grid' | 'list') => { setViewModeState(v); pref.set('view', v); };
  const [sortKey, setSortKey] = useState<SortKey>(() => pref.get('sort', 'name'));
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>(() => pref.get('dir', 'asc'));
  const [showPanel, setShowPanel] = useState(() => pref.get<string>('panel', 'off') === 'on');
  const [focusedId, setFocusedId] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<string | null>(null);
  const [folderName, setFolderName] = useState('My Files');
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [showUpload, setShowUpload] = useState(false);
  const [showNewFolderInput, setShowNewFolderInput] = useState(false);
  const [showNewFileInput, setShowNewFileInput] = useState(false);
  const [showNewFileEditor, setShowNewFileEditor] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [newFileName, setNewFileName] = useState('');
  const [newFileContent, setNewFileContent] = useState('');
  const [showFolderDetails, setShowFolderDetails] = useState(false);
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number } | null>(null);
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [batchZipName, setBatchZipName] = useState('');
  const [showBatchZip, setShowBatchZip] = useState(false);
  const [showBatchDeleteConfirm, setShowBatchDeleteConfirm] = useState(false);
  const [showBatchMove, setShowBatchMove] = useState(false);
  const [showGoogleDrive, setShowGoogleDrive] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [selRect, setSelRect] = useState<{ left: number; top: number; width: number; height: number } | null>(null);
  const [favIds, setFavIds] = useState<Set<string>>(new Set());
  const { isWarning: isStorageWarning } = useStorageQuota(20_000);

  const copiedIds = useRef<Set<string>>(new Set());
  const containerRef = useRef<HTMLDivElement>(null);
  const selStart = useRef<{ x: number; y: number } | null>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const loadFiles = useCallback(async () => {
    // 1. Instant 0ms local-first load from Dexie / OPFS metadata
    try {
      const cached = await getCachedFiles(folderId);
      const localSearch = search ? cached.filter(f => (f.name + f.originalName).toLowerCase().includes(search.toLowerCase())) : cached;
      const localType = typeFilter ? localSearch.filter(f => f.mimeType.startsWith(typeFilter)) : localSearch;
      setFiles(localType);
      setLoading(false);
    } catch {}

    // 2. Background cloud synchronization if online
    if (navigator.onLine) {
      try {
        const params: any = {};
        if (folderId) params.folderId = folderId;
        if (search) params.search = search;
        if (typeFilter) params.type = typeFilter;
        const [data, favEntries] = await Promise.all([
          filesApi.list(params),
          filesApi.favorites().catch(() => []),
        ]);

        // Merge local/OPFS cached files not yet synced to server
        const localCached = await getCachedFiles(folderId);
        const serverIds = new Set(data.map(d => d.id));
        const localOnly = localCached.filter(f => !serverIds.has(f.id));
        const merged = [...data, ...localOnly];

        const filtered = search ? merged.filter(f => (f.name + (f.originalName || '')).toLowerCase().includes(search.toLowerCase())) : merged;
        const typeFiltered = typeFilter ? filtered.filter(f => f.mimeType?.startsWith(typeFilter)) : filtered;

        setFiles(typeFiltered);
        setFavIds(new Set(favEntries.map(f => f.itemId)));
      } catch (err: any) {
        if (err?.response && navigator.onLine) {
          toast.error('Failed to sync files from server');
        }
      }
    }
    setLoading(false);
  }, [folderId, search, typeFilter]);

  useEffect(() => {
    loadFiles();
  }, [loadFiles]);

  // Reload when queued changes (moves, renames, uploads) finish syncing.
  const prevPending = useRef(pendingCount);
  useEffect(() => {
    if (prevPending.current > 0 && pendingCount === 0) loadFiles();
    prevPending.current = pendingCount;
  }, [pendingCount, loadFiles]);

  useEffect(() => {
    setSelectedIds(new Set());
    setFocusedId(null);
    setFolderName('My Files');
    if (folderId) {
      filesApi.breadcrumb(folderId).then((c: { name: string }[]) => { if (c?.length) setFolderName(c[c.length - 1].name); }).catch(() => {});
    }
  }, [folderId]);

  const changeSort = (key: SortKey) => {
    const dir = key === sortKey ? (sortDir === 'asc' ? 'desc' : 'asc') : (key === 'name' ? 'asc' : 'desc');
    setSortKey(key); setSortDir(dir); pref.set('sort', key); pref.set('dir', dir);
  };
  const togglePanel = () => setShowPanel(v => { pref.set('panel', v ? 'off' : 'on'); return !v; });

  const { folders, plainFiles } = useMemo(() => {
    const m = sortDir === 'asc' ? 1 : -1;
    const cmp = (a: FileItem, b: FileItem) => {
      let r = 0;
      if (sortKey === 'size') r = (Number(a.size) || 0) - (Number(b.size) || 0);
      else if (sortKey === 'modified') r = new Date(a.updatedAt || a.createdAt).getTime() - new Date(b.updatedAt || b.createdAt).getTime();
      // Ties (and the Name sort itself) fall back to A-Z by name.
      if (r !== 0) return r * m;
      const byName = nameOf(a).localeCompare(nameOf(b), undefined, { numeric: true, sensitivity: 'base' });
      return sortKey === 'name' ? byName * m : byName;
    };
    return {
      folders: files.filter(f => f.isFolder).sort(cmp),
      plainFiles: files.filter(f => !f.isFolder).sort(cmp),
    };
  }, [files, sortKey, sortDir]);
  const focusedFile = files.find(f => f.id === focusedId) || null;

  // Drag files onto a folder to move them (drags the whole selection if the item is selected).
  const onItemDragStart = (e: DragEvent, file: FileItem) => {
    const ids = selectedIds.has(file.id) && selectedIds.size > 1 ? Array.from(selectedIds) : [file.id];
    e.dataTransfer.setData(DRAG_TYPE, JSON.stringify(ids));
    e.dataTransfer.effectAllowed = 'move';
  };
  const onFolderDragOver = (e: DragEvent, folder: FileItem) => {
    if (!e.dataTransfer.types.includes(DRAG_TYPE)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    if (dropTarget !== folder.id) setDropTarget(folder.id);
  };
  const onFolderDrop = async (e: DragEvent, folder: FileItem) => {
    setDropTarget(null);
    const raw = e.dataTransfer.getData(DRAG_TYPE);
    if (!raw) return;
    e.preventDefault();
    let ids: string[] = [];
    try { ids = (JSON.parse(raw) as string[]).filter(id => id !== folder.id); } catch { return; }
    if (ids.length === 0) return;
    try {
      await offline.batchMove(ids, folder.id);
      toast.success(`Moved ${ids.length === 1 ? '1 item' : `${ids.length} items`} to ${nameOf(folder)}`);
      setSelectedIds(new Set());
      setSelectionMode(false);
      // Hide them right away; the list refreshes again once the move has synced.
      setFiles(prev => prev.filter(f => !ids.includes(f.id)));
    } catch {
      toast.error('Could not move the items');
    }
  };

  useEffect(() => {
    const handleAction = (e: Event) => {
      const detail = (e as CustomEvent).detail as { action?: string; title?: string; content?: string } | undefined;
      if (!detail) return;
      if (detail.action === 'upload') {
        setShowUpload(true);
        setShowNewFolderInput(false);
        setShowNewFileInput(false);
      } else if (detail.action === 'new-folder') {
        setShowUpload(false);
        setShowNewFileInput(false);
        setShowNewFolderInput(true);
      } else if (detail.action === 'newfile') {
        setNewFileName(detail.title || '');
        setNewFileContent(detail.content || '');
        setShowNewFileInput(true);
        setShowUpload(false);
        setShowNewFolderInput(false);
      }
    };
    window.addEventListener('nexuscloud:action', handleAction);
    return () => window.removeEventListener('nexuscloud:action', handleAction);
  }, []);

  const createFolder = async () => {
    if (!newFolderName.trim()) return;
    try {
      const rec = await offline.createFolder(newFolderName.trim(), folderId);
      toast.success(rec.pending ? 'Folder created (pending sync)' : 'Folder created');
      setNewFolderName('');
      setShowNewFolderInput(false);
      loadFiles();
    } catch {
      toast.error('Failed to create folder');
    }
  };

  const createFile = async (overrideParentId?: string | null) => {
    if (!newFileName.trim()) return;
    const parentId = overrideParentId !== undefined ? overrideParentId : (folderId || null);
    const payload = { name: newFileName.trim(), parentId };
    try {
      const rec = await offline.createFile(payload.name, newFileContent, payload.parentId);
      toast.success(rec.pending ? 'File created (pending sync)' : 'File created');
      setNewFileName('');
      setNewFileContent('');
      setShowNewFileInput(false);
      loadFiles();
    } catch (err: any) {
      toast.error(err.response?.data?.error || 'Failed to create file');
    }
  };

  const handleFileClick = (file: FileItem) => {
    if (file.isFolder) {
      navigate(`/folder/${file.id}`);
    }
  };

  const handleSelect = (id: string, ctrl?: boolean) => {
    if (ctrl) setSelectionMode(true);
    setSelectedIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const getGridItemRects = useCallback((): { id: string; rect: DOMRect }[] => {
    const container = containerRef.current;
    if (!container) return [];
    const items = container.querySelectorAll('[data-file-id]');
    return Array.from(items).map(el => ({
      id: el.getAttribute('data-file-id') || '',
      rect: el.getBoundingClientRect(),
    }));
  }, []);

  const toggleSelectionMode = () => {
    if (selectionMode) {
      setSelectionMode(false);
      setSelectedIds(new Set());
    } else {
      setSelectionMode(true);
    }
  };

  const clearSelection = () => {
    setSelectedIds(new Set());
    setSelectionMode(false);
  };

  const handleBatchZip = async () => {
    if (selectedIds.size === 0) return;
    setIsProcessing(true);
    try {
      const name = batchZipName.trim() || 'batch-export';
      const blob = await filesApi.batchZip(Array.from(selectedIds), name);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${name}.zip`;
      a.click();
      URL.revokeObjectURL(url);
      toast.success('Zip downloaded');
      setShowBatchZip(false);
      setBatchZipName('');
    } catch {
      toast.error('Failed to create zip');
    }
    setIsProcessing(false);
  };

  const handleBatchSaveZip = async () => {
    if (selectedIds.size === 0) return;
    setIsProcessing(true);
    try {
      const name = batchZipName.trim() || 'batch-export';
      await filesApi.batchSaveZip(Array.from(selectedIds), name, folderId);
      toast.success('Zip saved to current folder');
      setShowBatchZip(false);
      setBatchZipName('');
      loadFiles();
    } catch {
      toast.error('Failed to save zip');
    }
    setIsProcessing(false);
  };

  const handleBatchDelete = async () => {
    if (selectedIds.size === 0) return;
    setIsProcessing(true);
    try {
      await offline.batchDelete(Array.from(selectedIds));
      toast.success('Items deleted');
      setShowBatchDeleteConfirm(false);
      clearSelection();
      loadFiles();
    } catch {
      toast.error('Failed to delete');
    }
    setIsProcessing(false);
  };

  const handleBatchMoved = () => {
    clearSelection();
    loadFiles();
  };

  const handleContextMenuAction = (action: string) => {
    switch (action) {
      case 'details':
        setShowFolderDetails(true);
        break;
      case 'new-folder':
        setShowNewFolderInput(true);
        setShowNewFileInput(false);
        setShowUpload(false);
        break;
      case 'new-file':
        setShowNewFileInput(true);
        setShowNewFolderInput(false);
        setShowUpload(false);
        break;
      case 'upload':
        setShowUpload(true);
        setShowNewFolderInput(false);
        setShowNewFileInput(false);
        break;
    }
  };

  const onContextMenu = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    if (selectionMode) return;
    setContextMenu({ x: e.clientX, y: e.clientY });
  }, [selectionMode]);

  const emptyMenuItems: MenuItem[] = [
    { id: 'details', label: 'Folder Details', icon: <FiInfo size={14} />, onClick: () => setShowFolderDetails(true) },
    { id: 'divider-1', label: '', icon: <></>, divider: true, onClick: () => {} },
    { id: 'new-folder', label: 'Create New Folder', icon: <FiFolderPlus size={14} />, onClick: () => handleContextMenuAction('new-folder') },
    { id: 'new-file', label: 'Create New File', icon: <FiFilePlus size={14} />, onClick: () => handleContextMenuAction('new-file') },
    { id: 'upload', label: 'Upload File', icon: <FiUpload size={14} />, onClick: () => handleContextMenuAction('upload') },
  ];

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;

      if ((e.ctrlKey || e.metaKey) && e.key === 'f') {
        e.preventDefault();
        window.dispatchEvent(new Event(FOCUS_SEARCH_EVENT));
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key === 'N') {
        e.preventDefault();
        setShowNewFolderInput(true);
        setShowNewFileInput(false);
        setShowUpload(false);
        return;
      }
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key === 'n') {
        e.preventDefault();
        setShowNewFileInput(true);
        setShowNewFolderInput(false);
        setShowUpload(false);
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key === 'u') {
        e.preventDefault();
        setShowUpload(true);
        setShowNewFolderInput(false);
        setShowNewFileInput(false);
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key === 'a') {
        if (selectionMode || selectedIds.size > 0 || files.length > 0) {
          e.preventDefault();
          if (selectedIds.size === files.length) {
            setSelectedIds(new Set());
          } else {
            setSelectedIds(new Set(files.map(f => f.id)));
            setSelectionMode(true);
          }
          return;
        }
      }
      if ((e.ctrlKey || e.metaKey) && e.key === 'c') {
        if (selectedIds.size > 0) {
          e.preventDefault();
          copiedIds.current = new Set(selectedIds);
          toast.success(`${selectedIds.size} item(s) copied`);
          return;
        }
      }
      if ((e.ctrlKey || e.metaKey) && e.key === 'v') {
        if (copiedIds.current.size > 0) {
          e.preventDefault();
          filesApi.batchCopy(Array.from(copiedIds.current), folderId || null).then(() => {
            toast.success('Items pasted');
            loadFiles();
          }).catch(() => toast.error('Failed to paste'));
          return;
        }
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [selectedIds, files, folderId, selectionMode, navigate, loadFiles]);

  const handleMouseDown = (e: React.MouseEvent) => {
    if (e.button !== 0) return;
    if (contextMenu) return;
    if (!selectionMode) return;

    const container = containerRef.current;
    if (!container) return;

    const target = e.target as HTMLElement;
    if (target.closest('[data-file-id]') || target.closest('button') || target.closest('input') || target.closest('textarea')) return;

    selStart.current = { x: e.clientX, y: e.clientY };
    setSelRect({ left: e.clientX, top: e.clientY, width: 0, height: 0 });
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (!selStart.current) return;

    const left = Math.min(selStart.current.x, e.clientX);
    const top = Math.min(selStart.current.y, e.clientY);
    const width = Math.abs(e.clientX - selStart.current.x);
    const height = Math.abs(e.clientY - selStart.current.y);
    setSelRect({ left, top, width, height });

    const selBox = new DOMRect(left, top, width, height);
    const itemRects = getGridItemRects();
    const hitIds = itemRects.filter(({ rect }) => {
      if (rect.width === 0 || rect.height === 0) return false;
      return !(rect.right < selBox.left || rect.left > selBox.right ||
               rect.bottom < selBox.top || rect.top > selBox.bottom);
    }).map(({ id }) => id);

    setSelectedIds(new Set(hitIds));
  };

  const handleMouseUp = () => {
    selStart.current = null;
    setSelRect(null);
  };

  const sortHeader = (key: SortKey, label: string, cls: string, alignRight = false) => (
    <span className={cls}>
      <button
        type="button"
        onClick={() => changeSort(key)}
        aria-label={`Sort by ${label}${sortKey === key ? (sortDir === 'asc' ? ', currently ascending' : ', currently descending') : ''}`}
        className={`inline-flex items-center gap-1 hover:text-white transition-colors ${alignRight ? 'flex-row-reverse' : ''} ${sortKey === key ? 'text-fg' : ''}`}
      >
        {label}
        {sortKey === key && (sortDir === 'asc' ? <FiArrowUp size={12} aria-hidden /> : <FiArrowDown size={12} aria-hidden />)}
      </button>
    </span>
  );

  const itemWrapper = (file: FileItem, mode: 'grid' | 'list' | 'tile') => (
    <div
      key={file.id}
      data-file-id={file.id}
      draggable
      onDragStart={e => onItemDragStart(e, file)}
      onDragEnd={() => setDropTarget(null)}
      {...(file.isFolder ? {
        onDragOver: (e: DragEvent) => onFolderDragOver(e, file),
        onDragLeave: (e: DragEvent) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setDropTarget(null); },
        onDrop: (e: DragEvent) => onFolderDrop(e, file),
      } : {})}
      className={`rounded-2xl transition-shadow ${dropTarget === file.id ? 'ring-2 ring-cyan shadow-lg shadow-cyan/20' : ''}`}
    >
      <FileCard
        file={file}
        viewMode={mode}
        onRefresh={loadFiles}
        onClick={() => handleFileClick(file)}
        selected={selectedIds.has(file.id)}
        onSelect={handleSelect}
        selectionMode={selectionMode}
        favorited={favIds.has(file.id)}
        active={showPanel && focusedId === file.id}
        onFocusItem={f => setFocusedId(f.id)}
      />
    </div>
  );

  const fileTypes = [
    { label: 'All', value: '' },
    { label: 'Images', value: 'image' },
    { label: 'Documents', value: 'application' },
    { label: 'Text', value: 'text' },
    { label: 'Video', value: 'video' },
    { label: 'Audio', value: 'audio' },
  ];

  return (
    <div
      ref={containerRef}
      className="relative select-none"
      onContextMenu={onContextMenu}
      onMouseDown={handleMouseDown}
      onMouseMove={handleMouseMove}
      onMouseUp={handleMouseUp}
    >
      {selRect && (
        <div
          className="fixed z-30 pointer-events-none border border-cyan/50 bg-cyan/10 rounded-lg"
          style={{
            left: selRect.left,
            top: selRect.top,
            width: selRect.width,
            height: selRect.height,
          }}
        />
      )}

      <Page width={showPanel ? 'wide' : 'default'}>
      <PageHeader
        back={!!folderId}
        title={
          <span className="flex items-center gap-2">
            {folderId ? <Breadcrumbs folderId={folderId} /> : 'My Files'}
            {pendingCount > 0 && (
              <span className={`text-xs px-2 py-0.5 rounded-full bg-cyan/15 text-cyan font-medium ${syncing ? 'opacity-70' : ''}`}>
                {syncing ? 'Syncing…' : `${pendingCount} pending`}
              </span>
            )}
          </span>
        }
        actions={
          <>
            <IconButton
              label={selectionMode ? 'Exit selection mode' : 'Select items (Ctrl+A)'}
              icon={<FiCheckSquare size={18} />}
              active={selectionMode}
              onClick={toggleSelectionMode}
            />
            <IconButton
              className="hidden xl:inline-flex"
              label={showPanel ? 'Hide details panel' : 'Show details panel'}
              icon={<FiSidebar size={18} />}
              active={showPanel}
              onClick={togglePanel}
            />
            <div className="flex rounded-xl border border-line-strong p-0.5" role="group" aria-label="View">
              <IconButton size="sm" label="Grid view" icon={<FiGrid size={16} />} active={viewMode === 'grid'} onClick={() => setViewMode('grid')} />
              <IconButton size="sm" label="List view" icon={<FiList size={16} />} active={viewMode === 'list'} onClick={() => setViewMode('list')} />
            </div>
            <NewMenu
              onNewFolder={() => { setShowNewFolderInput(true); setShowNewFileInput(false); setShowUpload(false); }}
              onNewFile={() => { setShowNewFileInput(true); setShowNewFolderInput(false); setShowUpload(false); }}
              onUpload={() => { setShowUpload(true); setShowNewFolderInput(false); setShowNewFileInput(false); }}
              onImportDrive={() => setShowGoogleDrive(true)}
            />
            <Button
              variant="primary"
              icon={<FiUpload size={16} />}
              onClick={() => { setShowUpload(!showUpload); setShowNewFolderInput(false); setShowNewFileInput(false); }}
              title="Upload (Ctrl+U)"
            >
              <span className="hidden sm:inline">Upload</span>
              <span className="sm:hidden sr-only">Upload</span>
            </Button>
          </>
        }
      />

      {isStorageWarning && (
        <StorageCapacityIndicator className="mb-2" />
      )}

      {selectionMode && selectedIds.size > 0 && (
        <motion.div
          initial={{ opacity: 0, y: -10 }}
          animate={{ opacity: 1, y: 0 }}
          className="glass rounded-2xl p-3 flex items-center justify-between"
        >
          <div className="flex items-center gap-3">
            <button aria-label="Close" title="Close" onClick={clearSelection} className="p-1.5 rounded-lg hover:bg-white/5 text-fg-subtle">
              <FiX size={16} />
            </button>
            <span className="text-sm font-medium">{selectedIds.size} selected</span>
            <span className="text-xs text-fg-subtle hidden sm:inline">
              <FiCopy size={12} className="inline mr-1" />
              Ctrl+C to copy
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => { setShowBatchZip(true); setBatchZipName(''); }}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl glass hover:bg-white/5 text-cyan text-xs"
            >
              <FiArchive size={14} />
              Zip
            </button>
            <button
              onClick={() => setShowBatchMove(true)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl glass hover:bg-white/5 text-cyan text-xs"
            >
              <FiMove size={14} />
              Move
            </button>
            <button
              onClick={() => setShowBatchDeleteConfirm(true)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl glass hover:bg-white/5 text-coral text-xs"
            >
              <FiTrash2 size={14} />
              Delete
            </button>
          </div>
        </motion.div>
      )}

      <div className="flex gap-2 overflow-x-auto pb-1 -mx-1 px-1" role="group" aria-label="Filter by type">
        {fileTypes.map(ft => (
          <button
            key={ft.value}
            onClick={() => setTypeFilter(ft.value)}
            aria-pressed={typeFilter === ft.value}
            className={`h-9 px-4 rounded-full text-sm font-medium whitespace-nowrap transition-colors border ${
              typeFilter === ft.value
                ? 'bg-cyan/15 text-cyan border-cyan/30'
                : 'text-fg-muted border-line hover:text-white hover:bg-white/5'
            }`}
          >
            {ft.label}
          </button>
        ))}
      </div>

      <AnimatePresence>
        {showNewFolderInput && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            className="overflow-hidden"
          >
            <div className="glass rounded-2xl p-4 flex items-center gap-3">
              <input
                autoFocus
                value={newFolderName}
                onChange={e => setNewFolderName(e.target.value)}
                onKeyDown={e => e.key === 'Enter' && createFolder()}
                placeholder="Folder name..."
                className="flex-1 px-3 py-2 rounded-xl glass text-sm text-white placeholder-fg-subtle outline-none focus:border-cyan/30 transition-colors"
              />
              <button onClick={createFolder} className="px-4 py-2 rounded-xl bg-cyan text-space text-sm font-semibold">
                Create
              </button>
              <button onClick={() => setShowNewFolderInput(false)} className="px-3 py-2 rounded-xl text-fg-subtle hover:text-white text-sm">
                Cancel
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {showNewFileInput && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            className="overflow-hidden"
          >
            <div className="glass rounded-2xl p-4 space-y-3">
              <input
                autoFocus
                value={newFileName}
                onChange={e => setNewFileName(e.target.value)}
                onKeyDown={e => e.key === 'Enter' && createFile()}
                placeholder="filename.ext (e.g. notes.md, script.py)"
                className="w-full px-3 py-2 rounded-xl glass text-sm text-white placeholder-fg-subtle outline-none focus:border-cyan/30 transition-colors"
              />
              <textarea
                value={newFileContent}
                onChange={e => setNewFileContent(e.target.value)}
                placeholder="File content (optional)..."
                rows={4}
                className="w-full px-3 py-2 rounded-xl glass text-sm text-white placeholder-fg-subtle outline-none focus:border-cyan/30 transition-colors resize-none font-mono"
              />
              <div className="flex gap-2">
                <button
                  onClick={() => createFile()}
                  className="px-4 py-2 rounded-xl bg-cyan hover:bg-cyan/85 text-space text-sm font-semibold"
                  title="Create"
                  aria-label="Create"
                >
                  Create
                </button>
                <button onClick={() => setShowNewFileInput(false)} className="px-3 py-2 rounded-xl text-fg-subtle hover:text-white text-sm">
                  Cancel
                </button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {showUpload && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            className="overflow-hidden"
          >
            <UploadZone folderId={folderId} onUploadComplete={loadFiles} />
          </motion.div>
        )}
      </AnimatePresence>

      <div className="flex gap-6 items-start">
      <div className="flex-1 min-w-0 space-y-6">
      <PullToRefresh onRefresh={loadFiles}>
        {loading ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
            {Array.from({ length: 8 }).map((_, i) => (
              <div key={i} className="glass-card rounded-2xl overflow-hidden">
                <div className="aspect-[4/3] shimmer" />
                <div className="p-3 space-y-2">
                  <div className="h-3 rounded shimmer w-3/4" />
                  <div className="h-2 rounded shimmer w-1/2" />
                </div>
              </div>
            ))}
          </div>
        ) : files.length === 0 ? (
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            onClick={() => setContextMenu(null)}
            className="glass rounded-2xl p-12 text-center"
          >
            <FiSearch className="mx-auto mb-3 text-fg-subtle" size={48} />
            <p className="text-lg font-medium text-fg-muted">
              {search || typeFilter ? 'No files match your search' : 'This folder is empty'}
            </p>
            <p className="text-sm text-fg-subtle mt-1">
              {search || typeFilter
                ? 'Try different search terms or filters'
                : 'Upload files or create a folder with the buttons above'}
            </p>
          </motion.div>
        ) : viewMode === 'grid' ? (
          <div className="space-y-6">
            <div className="flex items-center justify-end gap-2 text-xs text-fg-subtle">
              <label htmlFor="files-sort">Sort by</label>
              <select
                id="files-sort"
                value={sortKey}
                onChange={e => changeSort(e.target.value as SortKey)}
                className="h-8 rounded-lg bg-white/5 border border-line px-2 text-fg-muted text-xs outline-none focus:border-cyan/50"
              >
                <option value="name">Name</option>
                <option value="modified">Last modified</option>
                <option value="size">Size</option>
              </select>
              <IconButton
                size="sm"
                label={sortDir === 'asc' ? 'Ascending (click for descending)' : 'Descending (click for ascending)'}
                icon={sortDir === 'asc' ? <FiArrowUp size={14} /> : <FiArrowDown size={14} />}
                onClick={() => changeSort(sortKey)}
              />
            </div>
            {folders.length > 0 && (
              <section aria-label="Folders">
                <h2 className="text-xs font-semibold uppercase tracking-wider text-fg-subtle mb-3">Folders</h2>
                <div className={`grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 ${showPanel ? '' : 'lg:grid-cols-4'} gap-3`}>
                  {folders.map(file => itemWrapper(file, 'tile'))}
                </div>
              </section>
            )}
            {plainFiles.length > 0 && (
              <section aria-label="Files">
                <h2 className="text-xs font-semibold uppercase tracking-wider text-fg-subtle mb-3">Files</h2>
                <div className={`grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 ${showPanel ? '' : 'lg:grid-cols-5'} gap-4`}>
                  {plainFiles.map(file => itemWrapper(file, 'grid'))}
                </div>
              </section>
            )}
          </div>
        ) : (
          <div className="glass rounded-2xl overflow-hidden">
            <div className="flex items-center gap-3 px-3 sm:px-4 h-10 border-b border-line text-xs font-medium text-fg-subtle">
              {selectionMode && <span className="w-[18px]" aria-hidden />}
              <span className="w-9" aria-hidden />
              {sortHeader('name', 'Name', 'flex-1 min-w-0')}
              {sortHeader('modified', 'Modified', LIST_COLS.modified)}
              {sortHeader('size', 'Size', LIST_COLS.size, true)}
              <span className={LIST_COLS.actions}><span className="sr-only">Actions</span></span>
            </div>
            <div className="divide-y divide-white/5">
              {[...folders, ...plainFiles].map(file => itemWrapper(file, 'list'))}
            </div>
          </div>
        )}
      </PullToRefresh>
      </div>
      {showPanel && (
        <div className="hidden xl:block w-72 shrink-0">
          <DetailsPanel file={focusedFile} folderName={folderName} onClose={togglePanel} />
        </div>
      )}
      </div>

      {contextMenu && (
        <ContextMenu x={contextMenu.x} y={contextMenu.y} items={emptyMenuItems} onClose={() => setContextMenu(null)} />
      )}

      {showFolderDetails && folderId && (
        <DetailsDialog fileId={folderId} onClose={() => setShowFolderDetails(false)} />
      )}

      {showFolderDetails && !folderId && (
        <DetailsDialog fileId="" onClose={() => setShowFolderDetails(false)} rootMode={true} />
      )}

      {showBatchZip && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm"
          onClick={() => setShowBatchZip(false)}
        >
          <motion.div
            initial={{ scale: 0.9, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            onClick={e => e.stopPropagation()}
            className="glass-strong rounded-2xl p-6 w-full max-w-sm"
          >
            <h3 className="text-lg font-semibold mb-2">Compress to ZIP</h3>
            <p className="text-sm text-fg-muted mb-4">{selectedIds.size} items selected</p>
            <input
              autoFocus
              value={batchZipName}
              onChange={e => setBatchZipName(e.target.value)}
              placeholder="Archive name (optional)"
              className="w-full px-3 py-2.5 rounded-xl glass text-sm text-white placeholder-fg-subtle outline-none focus:border-cyan/30 transition-colors mb-4"
            />
            <div className="flex flex-col gap-2">
              <button onClick={handleBatchSaveZip} disabled={isProcessing} className="w-full py-2.5 rounded-xl bg-gradient-to-r from-cyan to-cyan/80 text-space text-sm font-semibold disabled:opacity-50">
                {isProcessing ? 'Creating...' : 'Save to current folder'}
              </button>
              <button onClick={handleBatchZip} disabled={isProcessing} className="w-full py-2.5 rounded-xl glass hover:bg-white/5 text-sm">
                Download ZIP
              </button>
              <button onClick={() => setShowBatchZip(false)} className="w-full py-2 rounded-xl text-fg-subtle hover:text-white text-xs">
                Cancel
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}

      {showBatchDeleteConfirm && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm"
          onClick={() => setShowBatchDeleteConfirm(false)}
        >
          <motion.div
            initial={{ scale: 0.9, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            onClick={e => e.stopPropagation()}
            className="glass-strong rounded-2xl p-6 w-full max-w-sm text-center"
          >
            <div className="w-14 h-14 rounded-2xl bg-coral/10 flex items-center justify-center mx-auto mb-4">
              <FiTrash2 size={24} className="text-coral" />
            </div>
            <h3 className="text-lg font-semibold mb-2">Delete {selectedIds.size} item(s)?</h3>
            <p className="text-sm text-fg-muted mb-6">This action cannot be undone</p>
            <div className="flex gap-2">
              <button onClick={() => setShowBatchDeleteConfirm(false)} className="flex-1 py-2.5 rounded-xl glass hover:bg-white/5 text-sm">
                Cancel
              </button>
              <button onClick={handleBatchDelete} disabled={isProcessing} className="flex-1 py-2.5 rounded-xl bg-gradient-to-r from-coral to-coral/80 text-snow text-sm font-semibold disabled:opacity-50">
                {isProcessing ? 'Deleting...' : 'Delete'}
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}

      {showBatchMove && (
        <MoveDialog
          fileId={null}
          fileName={`${selectedIds.size} item(s)`}
          currentFolderId={null}
          onClose={() => setShowBatchMove(false)}
          onMoved={handleBatchMoved}
          batchIds={Array.from(selectedIds)}
        />
      )}

      <GoogleDriveModal
        isOpen={showGoogleDrive}
        onClose={() => setShowGoogleDrive(false)}
        onImportComplete={loadFiles}
      />
      </Page>
    </div>
  );
}
