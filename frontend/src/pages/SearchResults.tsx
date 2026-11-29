import { useState, useEffect, useCallback } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { FiSearch, FiChevronRight, FiFileText, FiWifiOff } from 'react-icons/fi';
import { searchApi } from '../services/api';
import searchWorkerClient from '../services/searchWorkerClient';
import { SearchResult, FileItem } from '../types';
import FileIcon from '../components/Icons/FileIcon';
import FolderIcon from '../components/Icons/FolderIcon';
import useFileActions from '../hooks/useFileActions';
import SearchBar from '../components/SearchBar';

function formatSize(bytes: number): string {
  if (bytes === 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + ' ' + sizes[i];
}

function highlightText(text: string, query: string): React.ReactNode {
  if (!query.trim()) return text;
  const parts = text.split(new RegExp(`(${query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'gi'));
  return parts.map((part, i) =>
    part.toLowerCase() === query.toLowerCase()
      ? <span key={i} className="text-cyan font-semibold">{part}</span>
      : part
  );
}

export default function SearchResults() {
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const query = searchParams.get('q') || '';
  const typeFilter = searchParams.get('type') || '';

  const [results, setResults] = useState<SearchResult[]>([]);
  const [loading, setLoading] = useState(true);
  const [isScanningContent, setIsScanningContent] = useState(false);
  const { handleDoubleClick } = useFileActions();

  const mergeResults = useCallback((local: SearchResult[], remote: SearchResult[]): SearchResult[] => {
    const map = new Map<string, SearchResult>();

    const getFileId = (item: SearchResult): string => {
      return (item as any).file_id || item.id || (item as any).fileId || '';
    };

    // 1. Add local results first
    for (const item of local) {
      const fileId = getFileId(item);
      if (fileId) {
        map.set(fileId, item);
      }
    }

    // 2. Merge in remote results: deduplicate by file_id and prioritize backend results
    for (const item of remote) {
      const fileId = getFileId(item);
      if (!fileId) continue;

      const existing = map.get(fileId);
      if (existing) {
        map.set(fileId, {
          ...existing,
          ...item,
          snippet: item.snippet || existing.snippet,
          rank: (item.rank ?? 1) + (item.snippet ? 10 : 2),
          source: 'remote',
        });
      } else {
        map.set(fileId, {
          ...item,
          rank: (item.rank ?? 1) + (item.snippet ? 10 : 2),
          source: 'remote',
        });
      }
    }

    const merged = Array.from(map.values());
    merged.sort((a, b) => {
      if (a.snippet && !b.snippet) return -1;
      if (!a.snippet && b.snippet) return 1;

      const rankDiff = (b.rank || 0) - (a.rank || 0);
      if (Math.abs(rankDiff) > 0.05) return rankDiff;
      if (a.isFolder && !b.isFolder) return -1;
      if (!a.isFolder && b.isFolder) return 1;
      return (a.originalName || a.name || '').localeCompare(b.originalName || b.name || '');
    });
    return merged;
  }, []);

  const doSearch = useCallback(async () => {
    const q = query.trim();
    if (!q) {
      setResults([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    let localHits: SearchResult[] = [];

    // 1. Instant local worker search
    try {
      const local = await searchWorkerClient.search(q, typeFilter || undefined);
      localHits = local.map(l => ({ ...l, source: 'local' }));
      setResults(localHits);
      setLoading(false);
    } catch (err) {
      console.warn('Local worker search error:', err);
      setLoading(false);
    }

    // 2. Concurrently fetch deep PostgreSQL backend results with ts_headline snippets
    if (typeof navigator !== 'undefined' && navigator.onLine) {
      setIsScanningContent(true);
      try {
        const res = await searchApi.search(q, typeFilter || undefined, 1, 50);
        const remoteHits: SearchResult[] = (res.results || []).map(r => ({ ...r, source: 'remote' }));
        setResults(prev => mergeResults(localHits.length > 0 ? localHits : prev, remoteHits));
      } catch (err) {
        console.warn('Backend search error:', err);
      } finally {
        setIsScanningContent(false);
      }
    }
  }, [query, typeFilter, mergeResults]);

  useEffect(() => {
    doSearch();
  }, [doSearch]);

  const handleClick = (file: SearchResult) => {
    const fileItem: FileItem = {
      id: file.id,
      name: file.name,
      originalName: file.originalName,
      mimeType: file.mimeType,
      size: file.size,
      path: '',
      folderId: file.folderId || null,
      userId: '',
      isFolder: file.isFolder,
      deletedAt: null,
      createdAt: file.createdAt || new Date().toISOString(),
      updatedAt: file.updatedAt || new Date().toISOString(),
      version: 1,
      parentPath: file.parentPath,
    };

    if (file.isFolder) {
      navigate(`/folder/${file.id}`);
    } else {
      handleDoubleClick(fileItem);
    }
  };

  const fileTypes = [
    { label: 'All', value: '' },
    { label: 'Images', value: 'image' },
    { label: 'Documents', value: 'application' },
    { label: 'Text', value: 'text' },
  ];

  return (
    <div className="max-w-6xl mx-auto w-full space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white leading-tight flex items-center gap-2">
            <span>Search Results</span>
            {!navigator.onLine && (
              <span className="text-xs px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/30 flex items-center gap-1 font-normal">
                <FiWifiOff size={11} /> Offline
              </span>
            )}
          </h1>
          <p className="text-sm text-fg-muted mt-1">
            {query ? `Results for "${query}"` : 'Enter a search term'}
            {results.length > 0 && ` — ${results.length} result(s)`}
            {isScanningContent && (
              <span className="text-cyan text-xs ml-2 animate-pulse">
                (Scanning document contents...)
              </span>
            )}
          </p>
        </div>

        <div className="w-full sm:w-72">
          <SearchBar
            value={query}
            placeholder="Search files..."
            showDropdown={false}
            onEnter={(newQ) => {
              const params = new URLSearchParams(searchParams);
              params.set('q', newQ);
              setSearchParams(params);
            }}
          />
        </div>
      </div>

      <div className="flex gap-2 overflow-x-auto pb-1">
        {fileTypes.map(ft => (
          <button
            key={ft.value}
            onClick={() => {
              const params = new URLSearchParams(searchParams);
              if (ft.value) params.set('type', ft.value);
              else params.delete('type');
              navigate(`/search?${params.toString()}`);
            }}
            className={`px-3 py-2 rounded-xl text-xs font-medium whitespace-nowrap transition-all ${
              typeFilter === ft.value
                ? 'glass text-cyan'
                : 'text-fg-subtle hover:text-white hover:bg-white/5'
            }`}
          >
            {ft.label}
          </button>
        ))}
      </div>

      {loading && results.length === 0 ? (
        <div className="space-y-2">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="glass rounded-xl p-4 shimmer" />
          ))}
        </div>
      ) : results.length === 0 ? (
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="glass rounded-2xl p-12 text-center">
          <FiSearch className="mx-auto mb-3 text-fg-subtle" size={48} />
          <p className="text-lg font-medium text-white/60">No results found</p>
          <p className="text-sm text-fg-subtle mt-1">Try a different search term or check spelling</p>
        </motion.div>
      ) : (
        <div className="glass rounded-2xl overflow-hidden divide-y divide-white/5">
          <AnimatePresence>
            {results.map((file, i) => {
              return (
                <motion.div
                  key={file.id}
                  initial={{ opacity: 0, y: -10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: i * 0.02 }}
                  className="px-4 py-3 hover:bg-white/5 transition-colors group cursor-pointer"
                  onClick={() => handleClick(file)}
                  onDoubleClick={(e) => {
                    const fileItem: FileItem = {
                      id: file.id,
                      name: file.name,
                      originalName: file.originalName,
                      mimeType: file.mimeType,
                      size: file.size,
                      path: '',
                      folderId: file.folderId || null,
                      userId: '',
                      isFolder: file.isFolder,
                      deletedAt: null,
                      createdAt: file.createdAt || new Date().toISOString(),
                      updatedAt: file.updatedAt || new Date().toISOString(),
                      version: 1,
                      parentPath: file.parentPath,
                    };
                    handleDoubleClick(fileItem, e);
                  }}
                >
                  <div className="flex items-start gap-4">
                    <div className="w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0 mt-0.5">
                      {file.isFolder ? (
                        <FolderIcon size="md" color="default" />
                      ) : (
                        <FileIcon filename={file.originalName} mime={file.mimeType} size="md" />
                      )}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-sm font-medium truncate text-white group-hover:text-cyan transition-colors">
                          {highlightText(file.originalName, query)}
                        </p>
                        {file.snippet && (
                          <span className="text-[11px] px-2 py-0.5 rounded-full bg-cyan/10 text-cyan border border-cyan/20 whitespace-nowrap font-medium flex items-center gap-1">
                            <FiFileText size={10} />
                            Document Match
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-2 text-xs text-fg-subtle mt-0.5 flex-wrap">
                        {file.parentPath && file.parentPath.length > 0 && (
                          <span className="flex items-center gap-1 text-fg-subtle">
                            {file.parentPath.map((p, idx) => (
                              <span key={p.id} className="flex items-center gap-1">
                                {idx > 0 && <FiChevronRight size={10} />}
                                <span>{p.name}</span>
                              </span>
                            ))}
                            <FiChevronRight size={10} className="ml-1" />
                          </span>
                        )}
                        <span>{file.isFolder ? 'Folder' : formatSize(file.size)}</span>
                        <span>•</span>
                        <span>{new Date(file.createdAt || Date.now()).toLocaleDateString()}</span>
                      </div>

                      {/* Snippet with PostgreSQL ts_headline <mark> / <b> tags highlighted */}
                      {file.snippet && (
                        <div
                          className="text-xs text-white/70 mt-2 p-2.5 rounded-xl bg-white/[0.03] border border-white/5 font-mono leading-relaxed [&>mark]:text-cyan [&>mark]:bg-cyan/15 [&>mark]:px-1 [&>mark]:py-0.5 [&>mark]:rounded [&>mark]:font-semibold [&>b]:text-cyan [&>b]:bg-cyan/15 [&>b]:px-1 [&>b]:py-0.5 [&>b]:rounded [&>b]:font-semibold"
                          dangerouslySetInnerHTML={{ __html: file.snippet }}
                        />
                      )}
                    </div>
                  </div>
                </motion.div>
              );
            })}
          </AnimatePresence>
        </div>
      )}
    </div>
  );
}
