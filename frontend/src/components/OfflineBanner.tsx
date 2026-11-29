import { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { FiWifiOff, FiUploadCloud, FiAlertTriangle } from 'react-icons/fi';
import { usePWA } from '../contexts/PWAContext';
import { useSync } from '../hooks/useSync';
import ConflictsDialog from './ConflictsDialog';

/**
 * Connection / sync notices. Shown at the bottom (never over the header), only
 * when something needs attention: offline, or sync conflicts to review.
 * Pending changes and "synced" state are shown by the sync badge in the top bar.
 */
export default function OfflineBanner() {
  const { online } = usePWA();
  const { pendingCount, pendingConflicts } = useSync();
  const [conflictsOpen, setConflictsOpen] = useState(false);

  return (
    <>
      <div aria-live="polite" className="fixed bottom-20 md:bottom-6 left-1/2 -translate-x-1/2 z-[65] flex flex-col items-center gap-2 pointer-events-none">
        <AnimatePresence>
          {!online && (
            <motion.div
              key="offline"
              initial={{ y: 20, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: 20, opacity: 0 }}
              className="pointer-events-auto flex items-center gap-2 px-4 py-2 rounded-full glass-strong border border-coral/30 text-sm text-coral shadow-lg"
            >
              <FiWifiOff size={14} aria-hidden />
              You are offline. Changes will sync when you reconnect.
              {pendingCount > 0 && (
                <span className="ml-1 px-2 py-0.5 rounded-full bg-coral/20 flex items-center gap-1 text-xs">
                  <FiUploadCloud size={11} aria-hidden /> {pendingCount} pending
                </span>
              )}
            </motion.div>
          )}
          {online && pendingConflicts > 0 && (
            <motion.button
              key="conflicts"
              initial={{ y: 20, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: 20, opacity: 0 }}
              onClick={() => setConflictsOpen(true)}
              className="pointer-events-auto flex items-center gap-2 px-4 py-2 rounded-full glass-strong border border-amber-400/40 text-sm text-amber-300 shadow-lg hover:bg-white/5"
            >
              <FiAlertTriangle size={14} aria-hidden />
              {pendingConflicts} sync conflict{pendingConflicts === 1 ? '' : 's'}: review
            </motion.button>
          )}
        </AnimatePresence>
      </div>
      <ConflictsDialog open={conflictsOpen} onClose={() => setConflictsOpen(false)} />
    </>
  );
}
