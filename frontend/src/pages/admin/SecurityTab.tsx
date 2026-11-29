import { useState, useEffect, useCallback, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { FiUsers, FiFile, FiHardDrive, FiActivity, FiFileText, FiSearch, FiPlus, FiEdit2, FiTrash2, FiX, FiChevronLeft, FiChevronRight, FiRefreshCw, FiServer, FiDatabase, FiCpu, FiClock, FiMonitor, FiCheckCircle, FiAlertCircle, FiSave, FiUserCheck, FiUserX, FiArrowUp, FiArrowDown, FiFolder, FiSliders } from 'react-icons/fi';
import toast from 'react-hot-toast';
import { adminApi } from '../../services/api';
import { UserPublic, FileItem, SystemHealth, AdminSettings, ActivityLogEntry, AdminStats } from '../../types';
import { formatBytes, formatDate, formatDateTime, formatUptime, PIE_COLORS, Pagination, DeleteConfirmModal, containerVariants, itemVariants } from './shared';

export default function SecurityTab() {
  const [logs, setLogs] = useState<ActivityLogEntry[]>([]);
  const [logsTotal, setLogsTotal] = useState(0);
  const [logsPage, setLogsPage] = useState(1);
  const [logsLoading, setLogsLoading] = useState(true);
  const [logAction, setLogAction] = useState('');
  const [logUserSearch, setLogUserSearch] = useState('');
  const [logStartDate, setLogStartDate] = useState('');
  const [logEndDate, setLogEndDate] = useState('');
  const loadLogs = useCallback(async () => {
    setLogsLoading(true);
    try {
      const data = await adminApi.logs({
        page: logsPage, limit: 15,
        action: logAction || undefined,
        search: logUserSearch || undefined,
        startDate: logStartDate || undefined,
        endDate: logEndDate || undefined,
      });
      setLogs(data.logs);
      setLogsTotal(data.total);
    } catch {
      toast.error('Failed to load logs');
    }
    setLogsLoading(false);
  }, [logsPage, logAction, logUserSearch, logStartDate, logEndDate]);
  useEffect(() => { loadLogs(); }, [loadLogs]);


  return (
    <>
          <motion.div key="security" initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-4">
            <div className="flex flex-col sm:flex-row gap-3 items-start sm:items-end">
              <div>
                <label className="block text-xs text-fg-subtle mb-1">Action</label>
                <select
                  value={logAction}
                  onChange={e => { setLogAction(e.target.value); setLogsPage(1); }}
                  className="px-3 py-2.5 rounded-xl glass text-sm text-white outline-none focus:border-cyan/30 transition-colors"
                >
                  <option value="">All Actions</option>
                  {['upload', 'download', 'delete', 'restore', 'rename', 'move', 'create', 'share_create', 'share_access', 'login', 'permanent_delete'].map(a => (
                    <option key={a} value={a}>{a.replace(/_/g, ' ')}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs text-fg-subtle mb-1">User</label>
                <input
                  value={logUserSearch}
                  onChange={e => { setLogUserSearch(e.target.value); setLogsPage(1); }}
                  placeholder="Username or email..."
                  className="px-3 py-2.5 rounded-xl glass text-sm text-white placeholder-fg-subtle outline-none focus:border-cyan/30 transition-colors"
                />
              </div>
              <div>
                <label className="block text-xs text-fg-subtle mb-1">Start Date</label>
                <input
                  type="date"
                  value={logStartDate}
                  onChange={e => { setLogStartDate(e.target.value); setLogsPage(1); }}
                  className="px-3 py-2.5 rounded-xl glass text-sm text-white outline-none focus:border-cyan/30 transition-colors"
                />
              </div>
              <div>
                <label className="block text-xs text-fg-subtle mb-1">End Date</label>
                <input
                  type="date"
                  value={logEndDate}
                  onChange={e => { setLogEndDate(e.target.value); setLogsPage(1); }}
                  className="px-3 py-2.5 rounded-xl glass text-sm text-white outline-none focus:border-cyan/30 transition-colors"
                />
              </div>
            </div>

            {logsLoading ? (
              <div className="glass-card rounded-2xl overflow-hidden divide-y divide-white/5">
                {Array.from({ length: 5 }).map((_, i) => (
                  <div key={i} className="p-4 space-y-2">
                    <div className="h-4 rounded shimmer w-1/2" />
                    <div className="h-3 rounded shimmer w-1/3" />
                  </div>
                ))}
              </div>
            ) : logs.length === 0 ? (
              <div className="glass-card rounded-2xl p-12 text-center">
                <FiActivity className="mx-auto mb-3 text-fg-subtle" size={48} />
                <p className="text-lg font-medium text-fg-muted">No log entries found</p>
                <p className="text-sm text-fg-subtle mt-1">Try adjusting your filters</p>
              </div>
            ) : (
              <div className="glass-card rounded-2xl overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-white/5 text-fg-subtle text-xs uppercase tracking-wider">
                        <th className="text-left p-4 font-medium">Action</th>
                        <th className="text-left p-4 font-medium">User</th>
                        <th className="text-left p-4 font-medium">Item</th>
                        <th className="text-left p-4 font-medium">IP Address</th>
                        <th className="text-left p-4 font-medium">Timestamp</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/5">
                      {logs.map(log => (
                        <tr key={log.id} className="hover:bg-white/[0.02] transition-colors">
                          <td className="p-4">
                            <span className="px-2 py-0.5 rounded-lg text-xs font-medium capitalize bg-white/5 text-fg-muted">
                              {log.action.replace(/_/g, ' ')}
                            </span>
                          </td>
                          <td className="p-4 text-fg-muted text-xs">{log.userId || '—'}</td>
                          <td className="p-4 text-white text-xs truncate max-w-[200px]">{log.itemName || '—'}</td>
                          <td className="p-4 text-fg-subtle text-xs font-mono">{log.ipAddress || '—'}</td>
                          <td className="p-4 text-fg-subtle text-xs">{formatDateTime(log.createdAt)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
            <Pagination page={logsPage} total={logsTotal} limit={15} onChange={setLogsPage} />
          </motion.div>

    </>
  );
}
