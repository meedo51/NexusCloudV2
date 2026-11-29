import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { FiSearch, FiX, FiCornerDownLeft, FiFolder, FiFileText, FiWifiOff } from 'react-icons/fi';
import useDebounce from '../hooks/useDebounce';
import searchWorkerClient from '../services/searchWorkerClient';
import { searchApi } from '../services/api';
import { SearchResult, FileItem } from '../types';
import FileIcon from './Icons/FileIcon';
import FolderIcon from './Icons/FolderIcon';
import useFileActions from '../hooks/useFileActions';

interface SearchBarProps {
  value?: string;
  onChange?: (val: string) => void;
  placeholder?: string;
  typeFilter?: string;
  className?: string;
  inputRef?: React.RefObject<HTMLInputElement>;
  onEnter?: (query: string) => void;
  showDropdown?: boolean;
}

export default function SearchBar({
  value: controlledValue,
  onChange: onControlledChange,
  placeholder = 'Search files & document contents... (Enter for all)',
  typeFilter = '',
  className = '',
  inputRef: externalInputRef,
  onEnter,
  showDropdown = true,
}: SearchBarProps) {
  const navigate = useNavigate();
  const internalInputRef = useRef<HTMLInputElement>(null);
  const inputRef = externalInputRef || internalInputRef;
  const containerRef = useRef<HTMLDivElement>(null);

  const [rawQuery, setRawQuery] = useState(controlledValue || '');
  const debouncedQuery = useDebounce(rawQuery, 300);

  const [results, setResults] = useState<SearchResult[]>([]);
  const [loadingLocal, setLoadingLocal] = useState(false);
  const [loadingRemote, setLoadingRemote] = useState(false);
  const [isOpen, setIsOpen] = useState(false);
  const [selectedIndex, setSelectedIndex] = useState<number>(-1);

  const { handleDoubleClick } = useFileActions();

  // Sync external controlled value
  useEffect(() => {
    if (controlledValue !== undefined && controlledValue !== rawQuery) {
      setRawQuery(controlledValue);
    }
  }, [controlledValue]);

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const newVal = e.target.value;
    setRawQuery(newVal);
    if (onControlledChange) {
      onControlledChange(newVal);
    }
    if (!isOpen && newVal.trim()) {
      setIsOpen(true);
    }
  };

  const clearInput = () => {
    setRawQuery('');
    if (onControlledChange) onControlledChange('');
    setResults([]);
    setIsOpen(false);
    inputRef.current?.focus();
  };

  // Hybrid Search Execution
  useEffect(() => {
    const q = debouncedQuery.trim();
    if (!q) {
      setResults([]);
      setLoadingLocal(false);
      setLoadingRemote(false);
      return;
    }

    let isSubscribed = true;

    // 1. Immediate Local Web Worker Query (Fuse.js)
    setLoadingLocal(true);
    searchWorkerClient
      .search(q, typeFilter)
      .then((localHits) => {
        if (!isSubscribed) return;
        setLoadingLocal(false);
        const mappedLocal: SearchResult[] = localHits.map((h) => ({
          ...h,
          source: 'local',
        }));

        setResults((prev) => {
          // Merge keeping any remote deep matches with snippets
          const remoteMatches = prev.filter((p) => p.source === 'remote');
          const merged = mergeResults(mappedLocal, remoteMatches);
          return merged;
        });
      })
      .catch((err) => {
        console.warn('Local search worker error:', err);
        if (isSubscribed) setLoadingLocal(false);
      });

    // 2. Concurrent PostgreSQL Backend Search (if online)
    if (typeof navigator !== 'undefined' && navigator.onLine) {
      setLoadingRemote(true);
      searchApi
        .search(q, typeFilter, 1, 25)
        .then((res) => {
          if (!isSubscribed) return;
          setLoadingRemote(false);
          const remoteHits: SearchResult[] = (res.results || []).map((r) => ({
            ...r,
            source: 'remote',
          }));

          setResults((prev) => {
            const localMatches = prev.filter((p) => p.source === 'local');
            return mergeResults(localMatches, remoteHits);
          });
        })
        .catch((err) => {
          console.warn('Backend search error:', err);
          if (isSubscribed) setLoadingRemote(false);
        });
    }

    return () => {
      isSubscribed = false;
    };
  }, [debouncedQuery, typeFilter]);

  // Helper to deduplicate by file_id and rank-sort merged search results
  const mergeResults = (local: SearchResult[], remote: SearchResult[]): SearchResult[] => {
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
    // so ts_headline deep-text snippets and server rank take visual precedence
    for (const item of remote) {
      const fileId = getFileId(item);
      if (!fileId) continue;

      const existing = map.get(fileId);
      if (existing) {
        map.set(fileId, {
          ...existing,
          ...item,
          // Prioritize backend ts_headline snippet over local text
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
    // Sort prioritizing backend deep matches with snippets, rank, folders, then alphabetical
    merged.sort((a, b) => {
      // Items with snippets (ts_headline matches) take visual precedence
      if (a.snippet && !b.snippet) return -1;
      if (!a.snippet && b.snippet) return 1;

      const rankDiff = (b.rank || 0) - (a.rank || 0);
      if (Math.abs(rankDiff) > 0.05) return rankDiff;
      if (a.isFolder && !b.isFolder) return -1;
      if (!a.isFolder && b.isFolder) return 1;
      return (a.originalName || a.name || '').localeCompare(b.originalName || b.name || '');
    });

    return merged.slice(0, 15);
  };

  // Keyboard navigation & dismissal
  useEffect(() => {
    const handleOutsideClick = (e: MouseEvent | TouchEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };

    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('touchstart', handleOutsideClick);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('touchstart', handleOutsideClick);
    };
  }, []);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!isOpen && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
      setIsOpen(true);
      return;
    }

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIndex((prev) => (prev < results.length - 1 ? prev + 1 : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIndex((prev) => (prev > 0 ? prev - 1 : results.length - 1));
    } else if (e.key === 'Escape') {
      setIsOpen(false);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (selectedIndex >= 0 && selectedIndex < results.length) {
        handleItemClick(results[selectedIndex]);
      } else if (rawQuery.trim()) {
        setIsOpen(false);
        if (onEnter) {
          onEnter(rawQuery.trim());
        } else {
          navigate(
            `/search?q=${encodeURIComponent(rawQuery.trim())}${
              typeFilter ? `&type=${typeFilter}` : ''
            }`
          );
        }
      }
    }
  };

  const handleItemClick = (item: SearchResult) => {
    setIsOpen(false);
    const fileItem: FileItem = {
      id: item.id,
      name: item.name,
      originalName: item.originalName,
      mimeType: item.mimeType,
      size: item.size,
      path: '',
      folderId: item.folderId || null,
      userId: '',
      isFolder: item.isFolder,
      deletedAt: null,
      createdAt: item.createdAt || new Date().toISOString(),
      updatedAt: item.updatedAt || new Date().toISOString(),
      version: 1,
      parentPath: item.parentPath,
    };

    handleDoubleClick(fileItem);
  };

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      <div className="relative w-full">
        <FiSearch
          className={`absolute left-3.5 top-1/2 -translate-y-1/2 transition-colors ${
            loadingLocal || loadingRemote ? 'text-cyan animate-pulse' : 'text-fg-subtle'
          }`}
          size={16}
        />
        <input
          ref={inputRef}
          value={rawQuery}
          onChange={handleInputChange}
          onFocus={() => {
            if (rawQuery.trim()) setIsOpen(true);
          }}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          className="w-full pl-10 pr-9 py-2.5 rounded-xl glass text-sm text-white placeholder-fg-subtle outline-none focus:border-cyan/40 transition-colors"
        />
        {rawQuery && (
          <button aria-label="Close" title="Close"
            type="button"
            onClick={clearInput}
            className="absolute right-3 top-1/2 -translate-y-1/2 text-fg-subtle hover:text-fg-muted p-1 rounded-md transition-colors"
          >
            <FiX size={14} />
          </button>
        )}
      </div>

      {/* Hybrid Search Results Dropdown */}
      {showDropdown && (
        <AnimatePresence>
          {isOpen && rawQuery.trim().length > 0 && (
            <motion.div
              initial={{ opacity: 0, y: -4, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -4, scale: 0.98 }}
              transition={{ duration: 0.15 }}
              className="absolute left-0 right-0 top-full mt-2 z-50 glass-strong border border-white/10 rounded-2xl shadow-2xl backdrop-blur-xl overflow-hidden max-h-[460px] flex flex-col"
            >
              {/* Header Info */}
              <div className="px-4 py-2 border-b border-white/5 flex items-center justify-between text-[11px] text-fg-subtle">
                <span className="flex items-center gap-2">
                  <span>Results for "{rawQuery.trim()}"</span>
                  {loadingRemote && (
                    <span className="text-cyan animate-pulse">Scanning file contents...</span>
                  )}
                  {!navigator.onLine && (
                    <span className="flex items-center gap-1 text-amber-400">
                      <FiWifiOff size={11} /> Offline Search
                    </span>
                  )}
                </span>
                <span>{results.length} found</span>
              </div>

              {/* Items List */}
              <div className="overflow-y-auto divide-y divide-white/5 flex-1 p-1">
                {results.length === 0 ? (
                  <div className="p-8 text-center text-fg-subtle text-sm">
                    {loadingLocal || loadingRemote ? (
                      <p className="animate-pulse">Searching local and deep file indexes...</p>
                    ) : (
                      <div>
                        <p>No matching files or documents</p>
                        <p className="text-xs text-fg-subtle mt-1">Press Enter to search full database</p>
                      </div>
                    )}
                  </div>
                ) : (
                  results.map((item, index) => {
                    const isSelected = index === selectedIndex;
                    return (
                      <div
                        key={item.id}
                        onClick={() => handleItemClick(item)}
                        className={`px-3 py-2.5 rounded-xl cursor-pointer transition-colors flex items-start gap-3 group ${
                          isSelected ? 'bg-cyan/15 border border-cyan/30' : 'hover:bg-white/5'
                        }`}
                      >
                        <div className="w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0 mt-0.5">
                          {item.isFolder ? (
                            <FolderIcon size="sm" color="default" />
                          ) : (
                            <FileIcon
                              filename={item.originalName || item.name}
                              mime={item.mimeType}
                              size="sm"
                            />
                          )}
                        </div>

                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between gap-2">
                            <p className="text-sm font-medium text-white truncate group-hover:text-cyan transition-colors">
                              {item.originalName || item.name}
                            </p>
                            {item.snippet && (
                              <span className="text-[11px] px-1.5 py-0.5 rounded bg-cyan/10 text-cyan border border-cyan/20 whitespace-nowrap">
                                In Document
                              </span>
                            )}
                          </div>

                          {/* Highlighted text snippet from PostgreSQL ts_headline or local worker */}
                          {item.snippet ? (
                            <div
                              className="text-xs text-fg-muted mt-1 line-clamp-2 bg-white/5 px-2 py-1 rounded border border-white/5 font-mono [&>mark]:text-cyan [&>mark]:font-bold [&>mark]:bg-cyan/15 [&>mark]:px-1 [&>mark]:py-0.5 [&>mark]:rounded [&>b]:text-cyan [&>b]:font-bold [&>b]:bg-cyan/10 [&>b]:px-0.5 [&>b]:rounded"
                              dangerouslySetInnerHTML={{ __html: item.snippet }}
                            />
                          ) : (
                            <p className="text-[11px] text-fg-subtle truncate mt-0.5">
                              {item.isFolder ? 'Folder' : `${(item.size / 1024).toFixed(1)} KB`}
                              {item.parentPath && item.parentPath.length > 0 && (
                                <span> • in {item.parentPath[item.parentPath.length - 1].name}</span>
                              )}
                            </p>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              {/* Footer hint */}
              <div className="px-4 py-2 border-t border-white/5 bg-white/[0.02] flex items-center justify-between text-[11px] text-fg-subtle">
                <span className="flex items-center gap-1.5">
                  <kbd className="px-1.5 py-0.5 bg-white/10 rounded text-[11px]">↑↓</kbd> to navigate
                  <kbd className="px-1.5 py-0.5 bg-white/10 rounded text-[11px] ml-1">Esc</kbd> to close
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setIsOpen(false);
                    if (onEnter) onEnter(rawQuery.trim());
                    else
                      navigate(
                        `/search?q=${encodeURIComponent(rawQuery.trim())}${
                          typeFilter ? `&type=${typeFilter}` : ''
                        }`
                      );
                  }}
                  className="flex items-center gap-1 text-cyan hover:underline"
                >
                  <span>View all results</span>
                  <FiCornerDownLeft size={12} />
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      )}
    </div>
  );
}

