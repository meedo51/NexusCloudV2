import { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { FiAlertTriangle, FiX, FiServer, FiUser } from 'react-icons/fi';
import { getConflicts, resolveConflict, dismissAllConflicts } from '../services/sync';
import { type ConflictRecord } from '../services/db';

interface ConflictsDialogProps {
  open: boolean;
  onClose: () => void;
}

function formatType(type: string): string {
  return type.replace(/^file\./, '').replace(/([A-Z])/g, ' $1').trim();
}

export default function ConflictsDialog({ open, onClose }: ConflictsDialogProps) {
  const [conflicts, setConflicts] = useState<ConflictRecord[]>([]);
  const [loading, setLoading] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    getConflicts().then(setConflicts);
  }, [open]);

  const handleResolve = async (id: string, strategy: 'server' | 'mine') => {
    setLoading(id);
    await resolveConflict(id, strategy);
    setConflicts(await getConflicts());
    setLoading(null);
  };

  const handleDismissAll = async () => {
    await dismissAllConflicts();
    setConflicts([]);
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-[80] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm"
          onClick={onClose}
        >
          <motion.div
            initial={{ scale: 0.95, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.95, opacity: 0 }}
            onClick={e => e.stopPropagation()}
            className="w-full max-w-lg max-h-[80vh] overflow-y-auto glass-strong rounded-2xl border border-white/10 p-6"
          >
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2 text-coral">
                <FiAlertTriangle size={18} />
                <h3 className="text-lg font-semibold text-white">Sync conflicts</h3>
              </div>
              <button aria-label="Close" title="Close" onClick={onClose} className="text-fg-subtle hover:text-white transition">
                <FiX size={20} />
              </button>
            </div>

            {conflicts.length === 0 ? (
              <p className="text-sm text-white/50">No unresolved conflicts.</p>
            ) : (
              <>
                <p className="text-sm text-white/60 mb-4">
                  The server has a newer version of these items. Choose which version to keep.
                </p>
                <div className="space-y-3 mb-4">
                  {conflicts.map(c => (
                    <div key={c.id} className="p-3 rounded-xl bg-white/5 border border-white/5">
                      <div className="flex items-center justify-between mb-2">
                        <span className="text-sm font-medium text-white">{c.serverFile?.originalName || c.serverFile?.name || c.entityId}</span>
                        <span className="text-[11px] uppercase tracking-wide text-fg-subtle">{formatType(c.type)}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          disabled={loading === c.id}
                          onClick={() => handleResolve(c.id, 'server')}
                          className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-white/10 text-white/80 text-xs hover:bg-white/20 transition disabled:opacity-50"
                        >
                          <FiServer size={12} /> Use server
                        </button>
                        <button
                          disabled={loading === c.id}
                          onClick={() => handleResolve(c.id, 'mine')}
                          className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-cyan/20 text-cyan text-xs hover:bg-cyan/30 transition disabled:opacity-50"
                        >
                          <FiUser size={12} /> Keep mine
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
                <button
                  onClick={handleDismissAll}
                  className="text-xs text-fg-subtle hover:text-white underline"
                >
                  Dismiss all (keep server versions)
                </button>
              </>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
