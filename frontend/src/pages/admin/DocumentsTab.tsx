import { useState, useEffect, useCallback, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { FiUsers, FiFile, FiHardDrive, FiActivity, FiFileText, FiSearch, FiPlus, FiEdit2, FiTrash2, FiX, FiChevronLeft, FiChevronRight, FiRefreshCw, FiServer, FiDatabase, FiCpu, FiClock, FiMonitor, FiCheckCircle, FiAlertCircle, FiSave, FiUserCheck, FiUserX, FiArrowUp, FiArrowDown, FiFolder, FiSliders } from 'react-icons/fi';
import toast from 'react-hot-toast';
import { adminApi } from '../../services/api';
import { UserPublic, FileItem, SystemHealth, AdminSettings, ActivityLogEntry, AdminStats } from '../../types';
import { formatBytes, formatDate, formatDateTime, formatUptime, PIE_COLORS, Pagination, DeleteConfirmModal, containerVariants, itemVariants } from './shared';

export default function DocumentsTab() {
  const [allUsers, setAllUsers] = useState<UserPublic[]>([]);
  useEffect(() => {
    adminApi.users({ page: 1, limit: 1000 }).then((d: any) => setAllUsers(d.users)).catch(() => {});
  }, []);
  const [documents, setDocuments] = useState<any[]>([]);
  const [documentsTotal, setDocumentsTotal] = useState(0);
  const [documentsPage, setDocumentsPage] = useState(1);
  const [documentsLoading, setDocumentsLoading] = useState(true);
  const [documentsSearch, setDocumentsSearch] = useState('');
  const [deleteConfirm, setDeleteConfirm] = useState<{ type: 'user' | 'file' | 'document'; id: string; name: string } | null>(null);
  const [deleteLoading, setDeleteLoading] = useState(false);
  const loadDocuments = useCallback(async () => {
    setDocumentsLoading(true);
    try {
      const data = await adminApi.documents({
        page: documentsPage, limit: 10,
        search: documentsSearch || undefined,
      });
      setDocuments(data.documents);
      setDocumentsTotal(data.total);
    } catch {
      toast.error('Failed to load documents');
    }
    setDocumentsLoading(false);
  }, [documentsPage, documentsSearch]);
  useEffect(() => { loadDocuments(); }, [loadDocuments]);
  const handleDeleteConfirm = async () => {
    if (!deleteConfirm) return;
    setDeleteLoading(true);
    try {
      await adminApi.deleteDocument(deleteConfirm.id);
      toast.success('Document deleted');
      loadDocuments();
      setDeleteConfirm(null);
    } catch (err: any) {
      toast.error(err.response?.data?.error || 'Failed to delete');
    }
    setDeleteLoading(false);
  };


  return (
    <>
          <motion.div key="documents" initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-4">
            <div className="relative max-w-xs">
              <FiSearch className="absolute left-3 top-1/2 -translate-y-1/2 text-fg-subtle" size={16} />
              <input
                value={documentsSearch}
                onChange={e => { setDocumentsSearch(e.target.value); setDocumentsPage(1); }}
                placeholder="Search documents..."
                className="w-full pl-10 pr-4 py-2.5 rounded-xl glass text-sm text-white placeholder-fg-subtle outline-none focus:border-cyan/30 transition-colors"
              />
            </div>

            {documentsLoading ? (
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
            ) : documents.length === 0 ? (
              <div className="glass-card rounded-2xl p-12 text-center">
                <FiFileText className="mx-auto mb-3 text-fg-subtle" size={48} />
                <p className="text-lg font-medium text-fg-muted">No documents found</p>
                <p className="text-sm text-fg-subtle mt-1">
                  {documentsSearch ? 'Try a different search term' : 'No documents in the system yet'}
                </p>
              </div>
            ) : (
              <div className="glass-card rounded-2xl overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-white/5 text-fg-subtle text-xs uppercase tracking-wider">
                        <th className="text-left p-4 font-medium">Name</th>
                        <th className="text-left p-4 font-medium">Owner</th>
                        <th className="text-left p-4 font-medium">Word Count</th>
                        <th className="text-left p-4 font-medium">Version</th>
                        <th className="text-left p-4 font-medium">Created</th>
                        <th className="text-left p-4 font-medium">Updated</th>
                        <th className="text-right p-4 font-medium">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/5">
                      {documents.map((doc: any) => (
                        <tr key={doc.id} className="hover:bg-white/[0.02] transition-colors">
                          <td className="p-4 text-white font-medium truncate max-w-[200px]">{doc.name}</td>
                          <td className="p-4 text-fg-muted text-xs">
                            {doc.ownerId ? (allUsers.find(u => u.id === doc.ownerId)?.username || doc.ownerId.slice(0, 8)) : '—'}
                          </td>
                          <td className="p-4 text-fg-muted text-xs">{(doc.wordCount ?? 0).toLocaleString()}</td>
                          <td className="p-4">
                            <span className="px-2 py-0.5 rounded-lg bg-white/5 text-fg-subtle text-xs">{doc.version ?? 1}</span>
                          </td>
                          <td className="p-4 text-fg-subtle text-xs">{formatDate(doc.createdAt)}</td>
                          <td className="p-4 text-fg-subtle text-xs">{formatDate(doc.updatedAt)}</td>
                          <td className="p-4 text-right">
                            <button
                              onClick={() => setDeleteConfirm({ type: 'document', id: doc.id, name: doc.name })}
                              className="p-2 rounded-xl hover:bg-white/5 text-fg-subtle hover:text-coral transition-colors"
                              title="Delete document"
                            >
                              <FiTrash2 size={14} />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
            <Pagination page={documentsPage} total={documentsTotal} limit={10} onChange={setDocumentsPage} />
          </motion.div>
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
