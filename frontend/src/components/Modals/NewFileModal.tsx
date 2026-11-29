import { useState, useRef, useEffect } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { FiFilePlus, FiX } from 'react-icons/fi';
import * as offline from '../../services/offlineOps';
import toast from 'react-hot-toast';

export interface NewFileModalProps {
  open: boolean;
  parentId?: string | null;
  onConfirm?: (payload: { name: string; parentId: string | null; content?: string }) => void | Promise<void>;
  onCancel: () => void;
  loading?: boolean;
}

export default function NewFileModal({
  open,
  parentId: explicitParentId,
  onConfirm,
  onCancel,
  loading: externalLoading,
}: NewFileModalProps) {
  const { folderId, parentId: paramParentId } = useParams<{ folderId?: string; parentId?: string }>();
  const [searchParams] = useSearchParams();

  // Read current directory ID from React Router URL parameters or props
  const activeDirectoryId = explicitParentId !== undefined
    ? explicitParentId
    : (folderId || paramParentId || searchParams.get('folderId') || searchParams.get('parentId') || null);

  const [name, setName] = useState('');
  const [content, setContent] = useState('');
  const [internalLoading, setInternalLoading] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setName('');
      setContent('');
      setTimeout(() => inputRef.current?.focus(), 50);
    }
  }, [open]);

  const handleCreate = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      toast.error('File name is required');
      return;
    }

    const payload = {
      name: trimmed,
      parentId: activeDirectoryId,
    };

    // Verification requirement: clicking "Create" while inside a folder outputs payload in browser console
    console.log('Create file payload:', payload);
    console.log(payload);

    if (onConfirm) {
      await onConfirm({ ...payload, content });
      return;
    }

    setInternalLoading(true);
    try {
      const rec = await offline.createFile(payload.name, content, payload.parentId);
      toast.success(rec.pending ? 'File created (pending sync)' : 'File created');
      setName('');
      setContent('');
      onCancel();
    } catch (err: any) {
      toast.error(err.response?.data?.error || 'Failed to create file');
    } finally {
      setInternalLoading(false);
    }
  };

  const isLoading = externalLoading || internalLoading;

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-[99999] flex items-center justify-center p-4"
        >
          <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onCancel} />
          <motion.div
            initial={{ scale: 0.95, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.95, opacity: 0 }}
            className="relative w-full max-w-sm glass-strong rounded-2xl border border-white/10 overflow-hidden"
          >
            <form onSubmit={handleCreate} className="p-6">
              <div className="flex items-center gap-3 mb-4">
                <div className="w-10 h-10 rounded-xl bg-cyan/10 flex items-center justify-center">
                  <FiFilePlus size={20} className="text-cyan" />
                </div>
                <div>
                  <h3 className="text-white font-semibold text-lg">New File</h3>
                  <p className="text-fg-subtle text-sm">
                    {activeDirectoryId ? 'Create a file in current folder' : 'Create a file in root directory'}
                  </p>
                </div>
                <button aria-label="Close" title="Close"
                  type="button"
                  onClick={onCancel}
                  className="ml-auto p-1.5 rounded-lg hover:bg-white/5 text-fg-subtle hover:text-fg-muted transition-all"
                >
                  <FiX size={18} />
                </button>
              </div>

              <input
                ref={inputRef}
                type="text"
                value={name}
                onChange={e => setName(e.target.value)}
                className="w-full bg-white/5 border border-white/10 rounded-xl px-4 py-3 text-white text-sm outline-none focus:border-cyan/40 transition-all placeholder:text-fg-subtle mb-3"
                placeholder="filename.ext (e.g. notes.md, data.json)"
                autoFocus
                maxLength={255}
              />

              <textarea
                value={content}
                onChange={e => setContent(e.target.value)}
                className="w-full bg-white/5 border border-white/10 rounded-xl px-4 py-3 text-white text-sm outline-none focus:border-cyan/40 transition-all placeholder:text-fg-subtle mb-6 resize-none font-mono"
                placeholder="File content (optional)..."
                rows={3}
              />

              <div className="flex gap-3">
                <button
                  type="button"
                  onClick={onCancel}
                  className="flex-1 py-2.5 rounded-xl border border-white/10 text-fg-muted hover:text-white text-sm font-medium hover:bg-white/5 transition-all"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isLoading || !name.trim()}
                  className="flex-1 py-2.5 rounded-xl bg-gradient-to-r from-cyan to-cyan/80 text-space font-semibold text-sm hover:opacity-90 transition-opacity disabled:opacity-40"
                >
                  {isLoading ? 'Creating...' : 'Create'}
                </button>
              </div>
            </form>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

