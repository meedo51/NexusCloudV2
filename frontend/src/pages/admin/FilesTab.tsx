import { useState, useEffect, useCallback, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { FiUsers, FiFile, FiHardDrive, FiActivity, FiFileText, FiSearch, FiPlus, FiEdit2, FiTrash2, FiX, FiChevronLeft, FiChevronRight, FiRefreshCw, FiServer, FiDatabase, FiCpu, FiClock, FiMonitor, FiCheckCircle, FiAlertCircle, FiSave, FiUserCheck, FiUserX, FiArrowUp, FiArrowDown, FiFolder, FiSliders } from 'react-icons/fi';
import toast from 'react-hot-toast';
import { adminApi } from '../../services/api';
import { UserPublic, FileItem, SystemHealth, AdminSettings, ActivityLogEntry, AdminStats } from '../../types';
import { formatBytes, formatDate, formatDateTime, formatUptime, PIE_COLORS, Pagination, DeleteConfirmModal, containerVariants, itemVariants } from './shared';

export default function FilesTab() {
  const [files, setFiles] = useState<FileItem[]>([]);
  const [filesTotal, setFilesTotal] = useState(0);
  const [filesPage, setFilesPage] = useState(1);
  const [filesLoading, setFilesLoading] = useState(true);
  const [filesSearch, setFilesSearch] = useState('');
  const [filesTypeFilter, setFilesTypeFilter] = useState('');
  const [filesUserId, setFilesUserId] = useState('');
  const [deleteConfirm, setDeleteConfirm] = useState<{ type: 'user' | 'file' | 'document'; id: string; name: string } | null>(null);
  const [deleteLoading, setDeleteLoading] = useState(false);
  const [transferFile, setTransferFile] = useState<FileItem | null>(null);
  const [transferUserId, setTransferUserId] = useState('');
  const [transferLoading, setTransferLoading] = useState(false);
  const [allUsers, setAllUsers] = useState<UserPublic[]>([]);
  const loadAllUsers = useCallback(async () => {
    try {
      const data = await adminApi.users({ page: 1, limit: 1000 });
      setAllUsers(data.users);
    } catch {}
  }, []);

  const loadFiles = useCallback(async () => {
    setFilesLoading(true);
    try {
      const data = await adminApi.files({
        page: filesPage, limit: 10,
        search: filesSearch || undefined,
        type: filesTypeFilter || undefined,
        userId: filesUserId || undefined,
      });
      setFiles(data.files);
      setFilesTotal(data.total);
    } catch {
      toast.error('Failed to load files');
    }
    setFilesLoading(false);
  }, [filesPage, filesSearch, filesTypeFilter, filesUserId]);
  useEffect(() => { loadFiles(); }, [loadFiles]);
  useEffect(() => {
    loadAllUsers();
  }, [loadAllUsers]);
  const handleTransferFile = async () => {
    if (!transferFile || !transferUserId) return;
    setTransferLoading(true);
    try {
      await adminApi.transferFile(transferFile.id, transferUserId);
      toast.success('File transferred');
      setTransferFile(null);
      setTransferUserId('');
      loadFiles();
    } catch (err: any) {
      toast.error(err.response?.data?.error || 'Failed to transfer file');
    }
    setTransferLoading(false);
  };
  const handleDeleteConfirm = async () => {
    if (!deleteConfirm) return;
    setDeleteLoading(true);
    try {
      await adminApi.deleteFile(deleteConfirm.id);
      toast.success('File deleted');
      loadFiles();
      setDeleteConfirm(null);
    } catch (err: any) {
      toast.error(err.response?.data?.error || 'Failed to delete');
    }
    setDeleteLoading(false);
  };


  return (
    <>
          <motion.div key="files" initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-4">
            <div className="flex flex-col sm:flex-row gap-3">
              <div className="relative flex-1">
                <FiSearch className="absolute left-3 top-1/2 -translate-y-1/2 text-fg-subtle" size={16} />
                <input
                  value={filesSearch}
                  onChange={e => { setFilesSearch(e.target.value); setFilesPage(1); }}
                  placeholder="Search files..."
                  className="w-full pl-10 pr-4 py-2.5 rounded-xl glass text-sm text-white placeholder-fg-subtle outline-none focus:border-cyan/30 transition-colors"
                />
              </div>
              <div className="flex gap-2">
                {[
                  { label: 'All', value: '' },
                  { label: 'Files', value: 'file' },
                  { label: 'Folders', value: 'folder' },
                ].map(opt => (
                  <button
                    key={opt.value}
                    onClick={() => { setFilesTypeFilter(opt.value); setFilesPage(1); }}
                    className={`px-3 py-2 rounded-xl text-xs font-medium transition-all ${
                      filesTypeFilter === opt.value
                        ? 'glass text-cyan'
                        : 'text-fg-subtle hover:text-white hover:bg-white/5'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
              <select
                value={filesUserId}
                onChange={e => { setFilesUserId(e.target.value); setFilesPage(1); }}
                className="px-3 py-2.5 rounded-xl glass text-sm text-white outline-none focus:border-cyan/30 transition-colors"
              >
                <option value="">All Owners</option>
                {allUsers.map(u => (
                  <option key={u.id} value={u.id}>{u.username}</option>
                ))}
              </select>
            </div>

            {filesLoading ? (
              <div className="glass-card rounded-2xl overflow-hidden divide-y divide-white/5">
                {Array.from({ length: 5 }).map((_, i) => (
                  <div key={i} className="p-4 flex items-center gap-4">
                    <div className="flex-1 space-y-2">
                      <div className="h-4 rounded shimmer w-1/3" />
                      <div className="h-3 rounded shimmer w-1/4" />
                    </div>
                    <div className="h-8 w-20 rounded-xl shimmer" />
                  </div>
                ))}
              </div>
            ) : files.length === 0 ? (
              <div className="glass-card rounded-2xl p-12 text-center">
                <FiFile className="mx-auto mb-3 text-fg-subtle" size={48} />
                <p className="text-lg font-medium text-fg-muted">No files found</p>
                <p className="text-sm text-fg-subtle mt-1">
                  {filesSearch ? 'Try a different search term' : 'No files in the system yet'}
                </p>
              </div>
            ) : (
              <div className="glass-card rounded-2xl overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-white/5 text-fg-subtle text-xs uppercase tracking-wider">
                        <th className="text-left p-4 font-medium">Name</th>
                        <th className="text-left p-4 font-medium">Type</th>
                        <th className="text-left p-4 font-medium">Size</th>
                        <th className="text-left p-4 font-medium">Owner</th>
                        <th className="text-left p-4 font-medium">Created</th>
                        <th className="text-right p-4 font-medium">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/5">
                      {files.map(file => {
                        const owner = allUsers.find(u => u.id === file.userId);
                        return (
                          <tr key={file.id} className="hover:bg-white/[0.02] transition-colors">
                            <td className="p-4 text-white font-medium truncate max-w-[200px]">
                              <div className="flex items-center gap-2">
                                {file.isFolder ? <FiFolder className="text-yellow shrink-0" size={14} /> : <FiFile className="text-cyan shrink-0" size={14} />}
                                <span className="truncate">{file.originalName || file.name}</span>
                              </div>
                            </td>
                            <td className="p-4 text-fg-subtle text-xs">
                              {file.isFolder ? 'Folder' : (file.mimeType || 'Unknown')}
                            </td>
                            <td className="p-4 text-fg-muted text-xs">{file.isFolder ? '—' : formatBytes(file.size)}</td>
                            <td className="p-4 text-fg-muted text-xs">{owner?.username || file.userId.slice(0, 8)}</td>
                            <td className="p-4 text-fg-subtle text-xs">{formatDate(file.createdAt)}</td>
                            <td className="p-4 text-right">
                              <div className="flex items-center justify-end gap-1">
                                <button
                                  onClick={() => {
                                    setTransferFile(file);
                                    setTransferUserId('');
                                  }}
                                  className="p-2 rounded-xl hover:bg-white/5 text-fg-subtle hover:text-cyan transition-colors"
                                  title="Transfer ownership"
                                >
                                  <FiUsers size={14} />
                                </button>
                                <button
                                  onClick={() => setDeleteConfirm({ type: 'file', id: file.id, name: file.originalName || file.name })}
                                  className="p-2 rounded-xl hover:bg-white/5 text-fg-subtle hover:text-coral transition-colors"
                                  title="Delete file"
                                >
                                  <FiTrash2 size={14} />
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
            <Pagination page={filesPage} total={filesTotal} limit={10} onChange={setFilesPage} />
          </motion.div>
      <AnimatePresence>
        {transferFile && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm"
            onClick={() => setTransferFile(null)}
          >
            <motion.div
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.9, opacity: 0 }}
              onClick={e => e.stopPropagation()}
              className="glass-strong rounded-2xl p-6 w-full max-w-sm"
            >
              <h3 className="text-lg font-semibold text-white mb-2">Transfer File Ownership</h3>
              <p className="text-sm text-fg-muted mb-4">
                Transfer "{transferFile.originalName || transferFile.name}" to:
              </p>
              <select
                value={transferUserId}
                onChange={e => setTransferUserId(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl glass text-sm text-white outline-none focus:border-cyan/30 transition-colors mb-4"
              >
                <option value="">Select a user...</option>
                {allUsers.map(u => (
                  <option key={u.id} value={u.id}>{u.username} ({u.email})</option>
                ))}
              </select>
              <div className="flex gap-2">
                <button
                  onClick={handleTransferFile}
                  disabled={!transferUserId || transferLoading}
                  className="flex-1 py-2.5 rounded-xl bg-gradient-to-r from-cyan to-cyan/80 text-space font-semibold text-sm disabled:opacity-50"
                >
                  {transferLoading ? 'Transferring...' : 'Transfer'}
                </button>
                <button onClick={() => setTransferFile(null)} className="flex-1 py-2.5 rounded-xl glass hover:bg-white/5 text-sm">
                  Cancel
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
      <AnimatePresence>
        {deleteConfirm && (
          <DeleteConfirmModal
            title={`Delete ${deleteConfirm.type}`}
            message={`Are you sure you want to delete "${deleteConfirm.name}"? This action cannot be undone.`}
            onConfirm={handleDeleteConfirm}
            onCancel={() => setDeleteConfirm(null)}
            loading={deleteLoading}
          />
        )}
      </AnimatePresence>
    </>
  );
}
