import { useState, useEffect, useCallback, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { FiUsers, FiFile, FiHardDrive, FiActivity, FiFileText, FiSearch, FiPlus, FiEdit2, FiTrash2, FiX, FiChevronLeft, FiChevronRight, FiRefreshCw, FiServer, FiDatabase, FiCpu, FiClock, FiMonitor, FiCheckCircle, FiAlertCircle, FiSave, FiUserCheck, FiUserX, FiArrowUp, FiArrowDown, FiFolder, FiSliders } from 'react-icons/fi';
import toast from 'react-hot-toast';
import { adminApi } from '../../services/api';
import { UserPublic, FileItem, SystemHealth, AdminSettings, ActivityLogEntry, AdminStats } from '../../types';
import { formatBytes, formatDate, formatDateTime, formatUptime, PIE_COLORS, Pagination, DeleteConfirmModal, containerVariants, itemVariants } from './shared';

export default function HealthTab() {
  const [health, setHealth] = useState<SystemHealth | null>(null);
  const [healthLoading, setHealthLoading] = useState(true);
  const loadHealth = useCallback(async () => {
    try {
      const data = await adminApi.health();
      setHealth(data);
    } catch {
      toast.error('Failed to load health');
    }
    setHealthLoading(false);
  }, []);
  useEffect(() => {
    loadHealth();
    const t = setInterval(loadHealth, 30000);
    return () => clearInterval(t);
  }, [loadHealth]);


  return (
    <>
          <motion.div key="health" initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-6">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-semibold text-white">System Health</h3>
              <button
                onClick={() => { setHealthLoading(true); loadHealth(); }}
                className="p-2 rounded-xl glass hover:bg-white/5 text-cyan transition-colors"
                title="Refresh"
              >
                <FiRefreshCw size={16} className={healthLoading ? 'animate-spin' : ''} />
              </button>
            </div>

            {healthLoading && !health ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {Array.from({ length: 5 }).map((_, i) => (
                  <div key={i} className="glass-card rounded-2xl p-5 space-y-3">
                    <div className="h-4 rounded shimmer w-1/3" />
                    <div className="h-6 rounded shimmer w-1/2" />
                    <div className="h-3 rounded shimmer w-2/3" />
                  </div>
                ))}
              </div>
            ) : health ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                <motion.div whileHover={{ y: -2 }} className="glass-card rounded-2xl p-5">
                  <div className="flex items-center justify-between mb-3">
                    <span className="text-sm text-fg-subtle flex items-center gap-2">
                      <FiDatabase className="text-cyan" size={16} />
                      Database
                    </span>
                    {health.database.connected ? (
                      <FiCheckCircle className="text-green" size={18} />
                    ) : (
                      <FiAlertCircle className="text-coral" size={18} />
                    )}
                  </div>
                  <div className="text-lg font-bold text-white mb-1">
                    {health.database.connected ? 'Connected' : 'Disconnected'}
                  </div>
                  <div className="text-xs text-fg-subtle">
                    Latency: {health.database.latencyMs.toFixed(1)}ms
                  </div>
                </motion.div>

                <motion.div whileHover={{ y: -2 }} className="glass-card rounded-2xl p-5">
                  <div className="flex items-center justify-between mb-3">
                    <span className="text-sm text-fg-subtle flex items-center gap-2">
                      <FiHardDrive className="text-purple" size={16} />
                      Disk
                    </span>
                    <FiServer className="text-fg-subtle" size={16} />
                  </div>
                  <div className="text-lg font-bold text-white mb-2">
                    {formatBytes(health.disk.free)} free
                  </div>
                  <div className="w-full h-2 rounded-full bg-white/10 overflow-hidden mb-1">
                    <div
                      className={`h-full rounded-full transition-all ${
                        health.disk.usedPercent > 90 ? 'bg-coral' : health.disk.usedPercent > 70 ? 'bg-yellow' : 'bg-cyan'
                      }`}
                      style={{ width: `${health.disk.usedPercent}%` }}
                    />
                  </div>
                  <div className="text-xs text-fg-subtle">
                    {formatBytes(health.disk.total - health.disk.free)} used of {formatBytes(health.disk.total)} ({health.disk.usedPercent.toFixed(1)}%)
                  </div>
                </motion.div>

                <motion.div whileHover={{ y: -2 }} className="glass-card rounded-2xl p-5">
                  <div className="flex items-center justify-between mb-3">
                    <span className="text-sm text-fg-subtle flex items-center gap-2">
                      <FiMonitor className="text-pink" size={16} />
                      Memory
                    </span>
                    <FiServer className="text-fg-subtle" size={16} />
                  </div>
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-fg-subtle">RSS</span>
                      <span className="text-white font-medium">{formatBytes(health.memory.rss)}</span>
                    </div>
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-fg-subtle">Heap</span>
                      <span className="text-white font-medium">{formatBytes(health.memory.heapUsed)} / {formatBytes(health.memory.heapTotal)}</span>
                    </div>
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-fg-subtle">External</span>
                      <span className="text-white font-medium">{formatBytes(health.memory.external)}</span>
                    </div>
                  </div>
                </motion.div>

                <motion.div whileHover={{ y: -2 }} className="glass-card rounded-2xl p-5">
                  <div className="flex items-center justify-between mb-3">
                    <span className="text-sm text-fg-subtle flex items-center gap-2">
                      <FiCpu className="text-yellow" size={16} />
                      CPU
                    </span>
                    <FiServer className="text-fg-subtle" size={16} />
                  </div>
                  <div className="space-y-2">
                    {health.cpu.loadAvg.map((load, idx) => (
                      <div key={idx} className="flex items-center justify-between text-xs">
                        <span className="text-fg-subtle">Load ({(idx + 1) * 1}m)</span>
                        <span className="text-white font-medium">{load.toFixed(2)}</span>
                      </div>
                    ))}
                  </div>
                </motion.div>

                <motion.div whileHover={{ y: -2 }} className="glass-card rounded-2xl p-5">
                  <div className="flex items-center justify-between mb-3">
                    <span className="text-sm text-fg-subtle flex items-center gap-2">
                      <FiClock className="text-green" size={16} />
                      Uptime
                    </span>
                    <FiServer className="text-fg-subtle" size={16} />
                  </div>
                  <div className="text-lg font-bold text-white mb-1">{formatUptime(health.uptime)}</div>
                  <div className="text-xs text-fg-subtle">System running since last restart</div>
                </motion.div>
              </div>
            ) : (
              <div className="glass-card rounded-2xl p-12 text-center">
                <FiServer className="mx-auto mb-3 text-fg-subtle" size={48} />
                <p className="text-lg font-medium text-fg-muted">Health data unavailable</p>
                <p className="text-sm text-fg-subtle mt-1">The health endpoint may not be reachable</p>
              </div>
            )}
          </motion.div>

    </>
  );
}
