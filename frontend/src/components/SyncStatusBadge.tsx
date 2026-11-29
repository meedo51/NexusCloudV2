import { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { FiCheckCircle, FiWifiOff, FiRefreshCw, FiAlertTriangle, FiHardDrive, FiShield, FiDatabase } from 'react-icons/fi';
import { useSync } from '../hooks/useSync';
import { getOPFSStorageEstimate } from '../services/opfs';

function formatBytes(bytes: number): string {
  if (bytes === 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + ' ' + sizes[i];
}

export default function SyncStatusBadge() {
  const { online, syncing, pendingCount, pendingConflicts, lastSyncedAt, lastError, triggerSync } = useSync();
  const [showDetails, setShowDetails] = useState(false);
  const [storageInfo, setStorageInfo] = useState<{
    usedBytes: number;
    totalBytes: number;
    percentUsed: number;
    persisted: boolean;
  }>({
    usedBytes: 0,
    totalBytes: 0,
    percentUsed: 0,
    persisted: false,
  });

  const loadStorage = async () => {
    const est = await getOPFSStorageEstimate();
    setStorageInfo(est);
  };

  useEffect(() => {
    loadStorage();
    const interval = setInterval(loadStorage, 15_000);
    return () => clearInterval(interval);
  }, []);

  return (
    <div className="relative">
      {/* Interactive Status Pill */}
      <button
        onClick={() => {
          setShowDetails(v => !v);
          loadStorage();
        }}
        className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-medium transition-all backdrop-blur-md border ${
          !online
            ? 'bg-amber-500/10 text-amber-300 border-amber-500/30 hover:bg-amber-500/20'
            : pendingConflicts > 0
            ? 'bg-red-500/10 text-red-300 border-red-500/30 hover:bg-red-500/20'
            : syncing
            ? 'bg-cyan-500/10 text-cyan-300 border-cyan-500/30 hover:bg-cyan-500/20 animate-pulse'
            : pendingCount > 0
            ? 'bg-blue-500/10 text-blue-300 border-blue-500/30 hover:bg-blue-500/20'
            : 'bg-emerald-500/10 text-emerald-300 border-emerald-500/30 hover:bg-emerald-500/20'
        }`}
        title="Click to view local-first storage and sync status"
      >
        {!online ? (
          <>
            <FiWifiOff className="text-amber-400" size={12} />
            <span>Local-First (Offline)</span>
          </>
        ) : pendingConflicts > 0 ? (
          <>
            <FiAlertTriangle className="text-red-400" size={12} />
            <span>{pendingConflicts} Conflict{pendingConflicts > 1 ? 's' : ''}</span>
          </>
        ) : syncing ? (
          <>
            <FiRefreshCw className="animate-spin text-cyan-400" size={12} />
            <span>Syncing{pendingCount > 0 ? ` (${pendingCount})` : ''}</span>
          </>
        ) : pendingCount > 0 ? (
          <>
            <FiRefreshCw className="text-blue-400" size={12} />
            <span>{pendingCount} Pending</span>
          </>
        ) : (
          <>
            <FiCheckCircle className="text-emerald-400" size={12} />
            <span>Synced</span>
          </>
        )}
      </button>

      {/* Storage & Sync Breakdown Popover */}
      <AnimatePresence>
        {showDetails && (
          <>
            <div className="fixed inset-0 z-40" onClick={() => setShowDetails(false)} />
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: -4 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: -4 }}
              className="absolute right-0 mt-2 w-72 p-4 rounded-2xl glass-strong border border-cyan/20 shadow-2xl z-50 text-white flex flex-col gap-3"
            >
              <div className="flex items-center justify-between border-b border-white/10 pb-2.5">
                <div className="flex items-center gap-2">
                  <FiHardDrive className="text-cyan" size={16} />
                  <h4 className="text-xs font-bold uppercase tracking-wider text-white">Local-First Storage</h4>
                </div>
                <span className="text-[11px] px-1.5 py-0.5 rounded bg-cyan/20 text-cyan font-mono font-semibold">
                  OPFS + IndexedDB
                </span>
              </div>

              {/* Disk Quota Bar */}
              <div className="flex flex-col gap-1.5">
                <div className="flex justify-between text-[11px] text-fg-muted">
                  <span>Browser Storage Used:</span>
                  <span className="font-semibold text-white">
                    {formatBytes(storageInfo.usedBytes)} / {formatBytes(storageInfo.totalBytes)}
                  </span>
                </div>
                <div className="w-full h-1.5 bg-white/10 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-cyan to-blue-500 transition-all duration-500 rounded-full"
                    style={{ width: `${Math.max(2, storageInfo.percentUsed)}%` }}
                  />
                </div>
                <div className="flex items-center justify-between text-[11px] text-fg-subtle">
                  <span>{storageInfo.percentUsed}% Allocated</span>
                  <div className="flex items-center gap-1 text-emerald-400">
                    <FiShield size={11} />
                    <span>Durable Storage: {storageInfo.persisted ? 'Active' : 'Standard'}</span>
                  </div>
                </div>
              </div>

              {/* Sync Metrics */}
              <div className="p-2.5 rounded-xl bg-white/5 border border-white/5 flex flex-col gap-1.5 text-xs">
                <div className="flex items-center justify-between text-fg-muted">
                  <span className="flex items-center gap-1.5">
                    <FiDatabase size={13} className="text-cyan" />
                    <span>Pending Outbox:</span>
                  </span>
                  <span className="font-mono font-semibold text-white">{pendingCount} actions</span>
                </div>
                <div className="flex items-center justify-between text-fg-muted">
                  <span>Connectivity:</span>
                  <span className={`font-semibold ${online ? 'text-emerald-400' : 'text-amber-400'}`}>
                    {online ? 'Online' : 'Offline (Local-First)'}
                  </span>
                </div>
                {lastSyncedAt && (
                  <div className="flex items-center justify-between text-fg-subtle text-[11px]">
                    <span>Last Cloud Sync:</span>
                    <span>{new Date(lastSyncedAt).toLocaleTimeString()}</span>
                  </div>
                )}
                {lastError && (
                  <div className="text-[11px] text-red-400 bg-red-500/10 p-1.5 rounded border border-red-500/20">
                    ⚠️ {lastError}
                  </div>
                )}
              </div>

              {/* Manual Action Button */}
              <button
                onClick={() => {
                  triggerSync();
                  loadStorage();
                }}
                disabled={syncing || !online}
                className="w-full py-1.5 rounded-xl bg-cyan/20 hover:bg-cyan/30 text-cyan text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <FiRefreshCw className={syncing ? 'animate-spin' : ''} size={12} />
                <span>{syncing ? 'Syncing...' : 'Sync Cloud Now'}</span>
              </button>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </div>
  );
}
