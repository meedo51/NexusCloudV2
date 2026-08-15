import { AnimatePresence, motion } from 'framer-motion';
import { FiRefreshCw, FiX } from 'react-icons/fi';
import { usePWA } from '../contexts/PWAContext';

export default function PWAUpdatePrompt() {
  const { needsRefresh, updateSW } = usePWA();

  return (
    <AnimatePresence>
      {needsRefresh && (
        <motion.div
          initial={{ opacity: 0, y: 40 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 40 }}
          className="fixed bottom-20 md:bottom-6 right-4 left-4 md:left-auto md:right-6 z-[60] max-w-sm glass-strong rounded-2xl border border-cyan/20 shadow-2xl p-4"
        >
          <div className="flex items-start gap-3">
            <div className="w-11 h-11 rounded-xl bg-cyan/15 border border-cyan/20 flex items-center justify-center flex-shrink-0">
              <FiRefreshCw size={18} className="text-cyan" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold text-white">Update available</p>
              <p className="text-xs text-white/50 mt-0.5">A new version of NexusCloud is ready. Refresh to apply it.</p>
              <div className="flex items-center gap-3 mt-3">
                <button
                  onClick={() => updateSW(true)}
                  className="px-4 py-1.5 rounded-lg bg-gradient-to-r from-cyan to-cyan/80 text-space text-xs font-semibold hover:opacity-90 transition-opacity"
                >
                  Refresh now
                </button>
              </div>
            </div>
            <button
              onClick={() => updateSW(false)}
              className="text-white/40 hover:text-white transition-colors flex-shrink-0"
              aria-label="Dismiss update prompt"
            >
              <FiX size={16} />
            </button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
