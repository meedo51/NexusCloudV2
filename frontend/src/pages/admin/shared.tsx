import { motion } from 'framer-motion';
import { FiTrash2, FiChevronLeft, FiChevronRight, FiMonitor, FiUsers, FiFile, FiFileText, FiSliders, FiServer, FiActivity, FiCpu } from 'react-icons/fi';

export function formatBytes(input: number | string): string {
  const bytes = Number(input) || 0;
  if (bytes <= 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
}

export function formatDate(dateStr: string): string {
  return new Date(dateStr).toLocaleDateString('en-US', {
    year: 'numeric', month: 'short', day: 'numeric',
  });
}

export function formatDateTime(dateStr: string): string {
  return new Date(dateStr).toLocaleString('en-US', {
    year: 'numeric', month: 'short', day: 'numeric',
    hour: '2-digit', minute: '2-digit',
  });
}

export function formatUptime(seconds: number): string {
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const parts: string[] = [];
  if (days > 0) parts.push(`${days}d`);
  if (hours > 0) parts.push(`${hours}h`);
  if (minutes > 0) parts.push(`${minutes}m`);
  return parts.join(' ') || '< 1m';
}

export const PIE_COLORS = ['#00E5FF', '#A78BFA', '#F472B6', '#FBBF24', '#34D399', '#6B7280'];

export const ADMIN_TABS = [
  { id: 'overview', label: 'Overview', icon: FiMonitor },
  { id: 'users', label: 'Users', icon: FiUsers },
  { id: 'files', label: 'Files', icon: FiFile },
  { id: 'documents', label: 'Documents', icon: FiFileText },
  { id: 'filetypes', label: 'File types', icon: FiSliders },
  { id: 'settings', label: 'Settings', icon: FiServer },
  { id: 'security', label: 'Audit log', icon: FiActivity },
  { id: 'health', label: 'Health', icon: FiCpu },
] as const;

export const containerVariants = {
  hidden: { opacity: 0 },
  visible: { opacity: 1, transition: { staggerChildren: 0.06 } },
};

export const itemVariants = {
  hidden: { opacity: 0, y: 20 },
  visible: { opacity: 1, y: 0 },
};

interface PaginationProps {
  page: number;
  total: number;
  limit: number;
  onChange: (page: number) => void;
}

export function Pagination({ page, total, limit, onChange }: PaginationProps) {
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const pages: number[] = [];
  const start = Math.max(1, page - 2);
  const end = Math.min(totalPages, page + 2);
  for (let i = start; i <= end; i++) pages.push(i);

  return (
    <div className="flex items-center justify-center gap-2 pt-4">
      <button aria-label="Previous" title="Previous"
        onClick={() => onChange(page - 1)}
        disabled={page <= 1}
        className="p-2 rounded-xl glass hover:bg-white/5 disabled:opacity-30 disabled:cursor-not-allowed text-fg-muted"
      >
        <FiChevronLeft size={16} />
      </button>
      {start > 1 && (
        <>
          <button onClick={() => onChange(1)} className="px-3 py-1.5 rounded-xl text-sm text-fg-subtle hover:text-white glass hover:bg-white/5">
            1
          </button>
          {start > 2 && <span className="text-fg-subtle px-1">...</span>}
        </>
      )}
      {pages.map(p => (
        <button
          key={p}
          onClick={() => onChange(p)}
          className={`px-3 py-1.5 rounded-xl text-sm font-medium transition-all ${
            p === page
              ? 'bg-cyan/20 text-cyan'
              : 'text-fg-subtle hover:text-white glass hover:bg-white/5'
          }`}
        >
          {p}
        </button>
      ))}
      {end < totalPages && (
        <>
          {end < totalPages - 1 && <span className="text-fg-subtle px-1">...</span>}
          <button onClick={() => onChange(totalPages)} className="px-3 py-1.5 rounded-xl text-sm text-fg-subtle hover:text-white glass hover:bg-white/5">
            {totalPages}
          </button>
        </>
      )}
      <button aria-label="Next" title="Next"
        onClick={() => onChange(page + 1)}
        disabled={page >= totalPages}
        className="p-2 rounded-xl glass hover:bg-white/5 disabled:opacity-30 disabled:cursor-not-allowed text-fg-muted"
      >
        <FiChevronRight size={16} />
      </button>
    </div>
  );
}

interface DeleteConfirmProps {
  title: string;
  message: string;
  onConfirm: () => void;
  onCancel: () => void;
  loading?: boolean;
}

export function DeleteConfirmModal({ title, message, onConfirm, onCancel, loading }: DeleteConfirmProps) {
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm"
      onClick={onCancel}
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
        <h3 className="text-lg font-semibold mb-2">{title}</h3>
        <p className="text-sm text-fg-muted mb-6">{message}</p>
        <div className="flex gap-2">
          <button onClick={onCancel} className="flex-1 py-2.5 rounded-xl glass hover:bg-white/5 text-sm">
            Cancel
          </button>
          <button onClick={onConfirm} disabled={loading} className="flex-1 py-2.5 rounded-xl bg-gradient-to-r from-coral to-coral/80 text-snow text-sm font-semibold disabled:opacity-50">
            {loading ? 'Deleting...' : 'Delete'}
          </button>
        </div>
      </motion.div>
    </motion.div>
  );
}
